/**
 * Báo em lên hạng linh vật (mở đồ cao cấp, docs/LINH_VAT.md) và xét huy hiệu khi số sao thay đổi (và khi mở app) rồi hiện màn chúc mừng từng huy hiệu chưa xem.
 * Tải lười từ App.tsx. Chờ màn mở khóa linh vật / bài học xong mới hiện.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import { BADGE_CATEGORIES, badgeRows, MASCOT_RANKS, mascotName, rankGifts, rankMap, rankState, type MascotRank, type SiteBadgeRow, type UserBadge } from '@openedu/contracts';
import { useCurrentUser, useEvaluateBadges, useMarkBadgesSeen, useMyAccess, usePassport, useSite, useWallet } from '@openedu/data';
import { BadgeArt, Button, Confetti, DressedMascot, Icon, SpeakButton, sfx } from '@openedu/ui';
import { useUi } from '../../lib/store';
import { resolveSettings } from '../../lib/util';
import '@openedu/ui/rewards.css';
import '../../styles/rewards.css';

export function badgeView(b: UserBadge, set?: SiteBadgeRow[]) {
  const def = badgeRows(set).find((d) => d.id === b.badgeId);
  const cat = BADGE_CATEGORIES.find((c) => c.id === (def?.category ?? 'cua-co'));
  return {
    title: b.title ?? def?.title ?? 'Huy hiệu',
    glyph: b.glyph ?? def?.glyph ?? 'star',
    tier: def?.tier ?? 2,
    color: cat?.color ?? '#ff5d8f',
    catName: cat?.name ?? '',
    hint: def?.hint,
  };
}

export default function BadgeWatcher() {
  const me = useCurrentUser().data;
  const isStudent = me?.role === 'student';
  const stars = useWallet(isStudent ? me?.id : undefined).data?.stars;
  const site = useSite();
  const set = site.badges;
  const pp = usePassport(isStudent ? me?.id : undefined).data;
  const { can } = useMyAccess();
  const nav = useNavigate();
  const [rankUp, setRankUp] = useState<MascotRank | null>(null);
  const evaluate = useEvaluateBadges();
  const seen = useMarkBadgesSeen();
  const hold = useUi((s) => s.holdUnlocks);
  const mascotQueue = useUi((s) => s.unlockQueue.length);
  const [queue, setQueue] = useState<UserBadge[]>([]);
  const last = useRef<string>('');

  useEffect(() => {
    if (!isStudent || !me || stars === undefined) return;
    const key = `${me.id}:${stars}`;
    if (key === last.current) return;
    last.current = key;
    evaluate.mutate(me.id, { onSuccess: (list) => setQueue((q) => [...q, ...list.filter((b) => !q.some((x) => x.id === b.id))]) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStudent, me?.id, stars]);

  // Lên hạng: nhớ hạng đã báo theo máy. Lần đầu mở trên máy này thì chỉ ghi lại, không báo. Báo rồi (em đóng màn) mới ghi.
  const told = (rank?: MascotRank | null) => { try { if (me) localStorage.setItem(`oe.hang.${me.id}`, String(MASCOT_RANKS.findIndex((r) => r.id === rank?.id) + 1)); } catch { /* máy không cho lưu */ } };
  const closeRank = () => { told(rankUp); setRankUp(null); };
  const gearOn = isStudent && !!pp?.names && can('cua-hang');
  useEffect(() => {
    if (!gearOn || !me || stars === undefined) return;
    const now = rankState(stars, rankMap(site.ranks)).now;
    const at = now ? MASCOT_RANKS.findIndex((r) => r.id === now.id) + 1 : 0;
    try {
      const seen = localStorage.getItem(`oe.hang.${me.id}`);
      if (seen !== null && at > Number(seen) && now) setRankUp(now); else told(now);
    } catch { /* máy không cho lưu: bỏ qua màn báo */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gearOn, me?.id, stars]);

  const free = !hold && !mascotQueue;
  const cur = free ? queue[0] : undefined;
  const up = free && !cur ? rankUp : null;
  useEffect(() => { if (cur || up) sfx.fanfare(); }, [cur?.id, up?.id]);
  if (up && me && pp) {
    const g = rankGifts(up.id), still = resolveSettings(me).reducedMotion, pet = mascotName(pp.companion, pp.names);
    const text = `Bạn ${pet} có ${g.items.length} món đồ cao cấp${g.coat ? ` và màu lông ${g.coat.name}` : ''} mới.`;
    return (
      <div className={`ln-unlock ln-badge-pop ln-rank-pop${still ? ' is-still' : ''}`} role="dialog" aria-modal="true" aria-label={`Lên hạng ${up.name}`} style={{ ['--mc' as string]: up.color } as CSSProperties} data-testid="rank-up">
        {!still && <div className="ln-unlock__rays" aria-hidden="true" />}
        {!still && <Confetti show durationMs={2800} count={44} />}
        <div className="ln-unlock__card">
          <p className="ln-unlock__kicker">{stars} sao rồi!</p>
          <div className="ln-badge-pop__hero"><DressedMascot id={pp.companion} coat={g.coat?.id} outfit={Object.fromEntries(g.items.map((i) => [i.slot, i.id]))} mood="cheer" size={190} title="" /></div>
          <h2 className="ln-unlock__name">Lên hạng {up.name}</h2>
          <div className="ln-unlock__greet"><span>{text}</span><SpeakButton text={`Em lên hạng ${up.name}! ${text}`} size="sm" label="Nghe đọc" /></div>
          <div className="ln-unlock__actions">
            <Button size="lg" block onClick={() => { closeRank(); nav('/cua-hang?the=cao-cap'); }} icon={<Icon name="gift" size={24} />}>Mặc thử ngay</Button>
            <Button variant="ghost" block onClick={closeRank}>Để sau</Button>
          </div>
        </div>
      </div>
    );
  }
  if (!cur || !me) return null;
  const v = badgeView(cur, set);
  const reduced = resolveSettings(me).reducedMotion;
  const close = () => { seen.mutate({ userId: me.id, ids: [cur.id] }); setQueue((q) => q.slice(1)); };
  const teacher = cur.badgeId === 'cua-co';
  const say = teacher ? `${cur.grantedByName ?? 'Thầy/cô'} tặng em huy hiệu ${v.title}. ${cur.note ?? ''}` : `Em nhận được huy hiệu ${v.title}!`;

  return (
    <div className={`ln-unlock ln-badge-pop${reduced ? ' is-still' : ''}`} role="dialog" aria-modal="true" aria-label={`Huy hiệu mới: ${v.title}`} style={{ ['--mc' as string]: v.color } as CSSProperties}>
      {!reduced && <div className="ln-unlock__rays" aria-hidden="true" />}
      {!reduced && <Confetti show durationMs={2800} count={44} />}
      <div className="ln-unlock__card">
        <p className="ln-unlock__kicker">{teacher ? `${cur.grantedByName ?? 'Thầy/cô'} tặng em` : 'Huy hiệu mới!'}</p>
        <div className="ln-badge-pop__hero"><BadgeArt glyph={v.glyph} color={v.color} tier={v.tier} size={180} title={v.title} /></div>
        <h2 className="ln-unlock__name">{v.title}</h2>
        <div className="ln-unlock__greet">
          <span>{teacher ? (cur.note || 'Thầy/cô rất vui vì em!') : `Nhóm “${v.catName}” · ${v.hint ?? ''}`}</span>
          <SpeakButton text={say} size="sm" label="Nghe đọc" />
        </div>
        <div className="ln-unlock__actions">
          <Button size="lg" block onClick={close} icon={<Icon name="check" size={24} />}>{queue.length > 1 ? 'Xem huy hiệu tiếp' : 'Cất vào kệ huy hiệu'}</Button>
        </div>
      </div>
    </div>
  );
}
