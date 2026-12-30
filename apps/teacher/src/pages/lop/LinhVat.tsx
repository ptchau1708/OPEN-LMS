/** Lớp học → Linh vật của một em: tên, bạn đồng hành, màu lông, đồ mặc, tặng đồ (docs/LINH_VAT.md). Cần SQL 48. */
import { useMemo, useState } from 'react';
import {
  BASE_COAT, GEAR_SLOTS, gearRows, hasItem, MASCOT_BY_ID, MASCOT_COATS, MASCOT_NAME_MAX, MASCOT_RANKS, MASCOTS, mascotNameProblem, OUTFIT_SLOTS, rankReached, rankState, shopRows, tidyMascotName,
  type MascotId, type MascotPatch, type Outfit, type OutfitSlot, type RankId, type ShopItem, type ShopState,
} from '@openedu/contracts';
import { useGiftItem, useMascotOf, useSaveMascot, useSite } from '@openedu/data';
import { DressedMascot, Icon, OutfitItemArt } from '@openedu/ui';
import { Btn, Dialog, ErrorNote, Field, Loading, Seg } from '../../components/common';
import { cx } from '../../lib/format';
import '../../styles/linh-vat.css';

type Tab = 'ban' | 'mau' | 'do' | 'cao-cap';
const RANK = Object.fromEntries(MASCOT_RANKS.map((r) => [r.id, r])) as Record<RankId, (typeof MASCOT_RANKS)[number]>;

export function RankTag({ stars, ranks }: { stars: number; ranks?: Record<RankId, number> }) {
  const r = rankState(stars, ranks).now;
  return r ? <span className="lv-rank" style={{ background: r.color }}>{r.name}</span> : null;
}

export function LinhVatDialog({ who, onClose }: { who: { id: string; name: string }; onClose: () => void }) {
  const q = useMascotOf(who.id);
  if (q.data?.pro) return <Editor who={who} s={q.data} onClose={onClose} />;
  return (
    <Dialog open onClose={onClose} title={`Linh vật của ${who.name}`} footer={<Btn onClick={onClose}>Đóng</Btn>}>
      {q.isLoading ? <Loading /> : <ErrorNote error={q.error ?? new Error('Cần chạy tệp SQL 48 trên Supabase để đổi tên, giao diện linh vật.')} onRetry={() => void q.refetch()} />}
    </Dialog>
  );
}

function Editor({ who, s, onClose }: { who: { id: string; name: string }; s: ShopState; onClose: () => void }) {
  const pro = s.pro!;
  const set = useSite().shop;
  const save = useSaveMascot();
  const gift = useGiftItem();
  const [tab, setTab] = useState<Tab>('ban');
  const [mascot, setMascot] = useState<MascotId>(s.companion);
  const [names, setNames] = useState<Partial<Record<MascotId, string>>>({});
  const [skins, setSkins] = useState<Partial<Record<MascotId, string>>>({});
  const [outfit, setOutfit] = useState<Partial<Record<OutfitSlot, string | null>>>({});
  const [locked, setLocked] = useState(pro.nameLocked);
  /** Món (chưa có) đang xem thử. */
  const [look, setLook] = useState<ShopItem | null>(null);
  const [given, setGiven] = useState<ShopItem | null>(null);

  const base = MASCOT_BY_ID[mascot]!;
  const oldName = pro.names[mascot] ?? '', name = names[mascot] ?? oldName;
  const oldSkin = pro.skins[mascot] ?? BASE_COAT, skin = skins[mascot] ?? oldSkin;
  const wearing: Outfit = useMemo(() => {
    const o: Outfit = { ...s.outfit };
    for (const [k, v] of Object.entries(outfit) as [OutfitSlot, string | null][]) if (v) o[k] = v; else delete o[k];
    return o;
  }, [s.outfit, outfit]);
  const patch: MascotPatch = {
    ...(mascot !== s.companion ? { companion: mascot } : {}),
    ...(tidyMascotName(name) !== oldName ? { name } : {}),
    ...(skin !== oldSkin ? { skin } : {}),
    ...(locked !== pro.nameLocked ? { nameLocked: locked } : {}),
  };
  const moved = Object.fromEntries((Object.entries(outfit) as [OutfitSlot, string | null][]).filter(([k, v]) => (s.outfit[k] ?? null) !== v));
  if (Object.keys(moved).length) patch.outfit = moved;
  const dirty = Object.keys(patch).length > 0;
  const problem = mascotNameProblem(name);
  const rank = rankState(pro.stars, pro.ranks);
  const busy = save.isPending || gift.isPending;

  const goods = [...shopRows(set), ...gearRows(set)].filter((i) => i.active || hasItem(s, i));
  const tap = (i: ShopItem) => {
    if (!hasItem(s, i)) { setLook(i); return; }
    setLook(null);
    setOutfit((o) => ({ ...o, [i.slot]: wearing[i.slot] === i.id ? null : i.id }));
  };
  const give = (i: ShopItem) => gift.mutate({ userId: who.id, itemId: i.id }, {
    onSuccess: () => { setGiven(i); setLook(null); setOutfit((o) => ({ ...o, [i.slot]: i.id })); },
  });
  const takeBack = (i: ShopItem) => gift.mutate({ userId: who.id, itemId: i.id, take: true }, {
    onSuccess: () => { setGiven(null); setOutfit((o) => { const n = { ...o }; delete n[i.slot]; return n; }); },
  });
  const go = () => { if (dirty && !problem && !busy) save.mutate({ userId: who.id, patch }, { onSuccess: onClose }); };
  const gifts = goods.filter((i) => pro.gifts.includes(i.id) && i.id !== given?.id);
  const need = (i: ShopItem) => (i.rank ? `Em cần hạng ${RANK[i.rank].name} (${pro.ranks[i.rank]} sao), còn thiếu ${Math.max(0, pro.ranks[i.rank] - pro.stars)} sao.` : `Em cần đổi ${i.price} bông hoa, đang có ${s.coins}.`);

  const tile = (i: ShopItem) => {
    const have = hasItem(s, i), on = wearing[i.slot] === i.id;
    return (
      <button key={i.id} type="button" className={cx('lv-tile', on && 'is-on', !have && 'is-off', look?.id === i.id && 'is-look')} aria-pressed={have ? on : undefined} onClick={() => tap(i)} data-testid={`lv-mon-${i.id}`}>
        <OutfitItemArt itemId={i.id} size={56} />
        <span>{i.name}</span>
        <small>{on ? 'Đang mặc' : pro.gifts.includes(i.id) ? 'Thầy/cô tặng' : have ? 'Có rồi' : i.rank ? `Hạng ${RANK[i.rank].name}` : `${i.price} bông hoa`}</small>
      </button>
    );
  };

  return (
    <Dialog open wide onClose={onClose} title={`Linh vật của ${who.name}`}
      footer={<><Btn onClick={onClose}>{dirty ? 'Hủy' : 'Đóng'}</Btn><Btn kind="primary" disabled={!dirty || !!problem || busy} onClick={go} data-testid="lv-save">{save.isPending ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
      <div className="lv">
        <section className="lv__me" aria-label="Xem trước">
          <DressedMascot id={mascot} coat={skin} outfit={look ? { ...wearing, [look.slot]: look.id } : wearing} size={188} title="" animate />
          <Field label="Tên linh vật" help={problem ?? `Để trống thì gọi là ${base.name}.`}>
            <input className="tc-input" value={name} maxLength={MASCOT_NAME_MAX + 10} placeholder={base.name} aria-invalid={!!problem} onChange={(e) => setNames((n) => ({ ...n, [mascot]: e.target.value }))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go(); }} data-testid="lv-name" />
          </Field>
          <label className="tc-check"><input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} data-testid="lv-lock" /> <span>Không cho em tự đổi tên</span></label>
          <p className="lv__stars"><Icon name="star" size={16} /> <strong>{pro.stars} sao</strong> <RankTag stars={pro.stars} ranks={pro.ranks} />
            <small className="tc-muted">{rank.next ? `Còn ${rank.need} sao nữa lên hạng ${rank.next.name}.` : 'Em đã lên hạng cao nhất.'}</small></p>
        </section>

        <section className="lv__racks">
          <Seg<Tab> label="Đổi gì" size="lg" value={tab} onChange={(v) => { setTab(v); setLook(null); }} options={[{ value: 'ban', label: 'Linh vật' }, { value: 'mau', label: 'Màu lông' }, { value: 'do', label: 'Đồ mặc' }, { value: 'cao-cap', label: 'Đồ cao cấp' }]} />
          <ErrorNote error={save.error ?? gift.error} />
          {given ? <div className="tc-alert tc-alert--ok lv__given" role="status"><span>Đã tặng em {given.name}. Em nhận được thông báo. {dirty ? 'Bấm Lưu để em mặc luôn.' : ''}</span><Btn size="sm" onClick={() => takeBack(given)} disabled={busy} data-testid="lv-take">Lấy lại</Btn></div> : null}
          {look ? <div className="lv__need" role="status" data-testid="lv-need"><i className="lv__mini"><DressedMascot id={mascot} coat={skin} outfit={{ ...wearing, [look.slot]: look.id }} size={72} title="" /></i><span><strong>{look.name}</strong> {need(look)}</span><Btn size="sm" kind="primary" onClick={() => give(look)} disabled={busy} data-testid="lv-gift">Tặng em món này</Btn></div> : null}

          {gifts.length && (tab === 'do' || tab === 'cao-cap') ? (
            <p className="tc-row tc-wrap tc-small lv__tip">Đã tặng em: {gifts.map((i) => <span key={i.id} className="tc-chip">{i.name} <button type="button" className="tc-linkbtn" onClick={() => takeBack(i)} disabled={busy} aria-label={`Lấy lại ${i.name}`}>Lấy lại</button></span>)}</p>
          ) : null}

          {tab === 'ban' && !pro.unlocked.includes(mascot) ? <div className="lv__need" role="status" data-testid="lv-tang-ban"><span>Bạn này cần {base.unlockStars} sao, em đang có {pro.stars}. Bấm Lưu là thầy/cô mở tặng em, em nhận được thông báo.</span></div> : null}
          {tab === 'ban' ? (
            <div className="lv__grid" role="group" aria-label="Linh vật">
              {MASCOTS.map((m) => {
                const open = pro.unlocked.includes(m.id);
                return (
                  <button key={m.id} type="button" className={cx('lv-tile', mascot === m.id && 'is-on', !open && 'is-off')} aria-pressed={mascot === m.id} onClick={() => { setMascot(m.id); setNames({}); setSkins({}); }} data-testid={`lv-ban-${m.id}`}>
                    <DressedMascot id={m.id} coat={skins[m.id] ?? pro.skins[m.id]} size={60} title="" />
                    <span>{pro.names[m.id] ?? m.name}</span>
                    <small>{open ? (mascot === m.id ? 'Đang chọn' : m.country) : mascot === m.id ? 'Mở tặng em' : `${m.unlockStars} sao`}</small>
                  </button>
                );
              })}
            </div>
          ) : null}
          {tab === 'mau' ? (
            <div className="lv__grid" role="group" aria-label="Màu lông">
              {MASCOT_COATS.map((c) => {
                const open = rankReached(pro, c.rank) || oldSkin === c.id;
                return (
                  <button key={c.id} type="button" className={cx('lv-tile', skin === c.id && 'is-on', !open && 'is-off')} aria-pressed={skin === c.id} disabled={!open} onClick={() => setSkins((x) => ({ ...x, [mascot]: c.id }))} data-testid={`lv-mau-${c.id}`}>
                    <DressedMascot id={mascot} coat={c.id} size={60} title="" />
                    <span>{c.name}</span>
                    <small>{skin === c.id ? 'Đang chọn' : c.rank ? `Hạng ${RANK[c.rank].name}` : 'Ai cũng dùng được'}</small>
                  </button>
                );
              })}
            </div>
          ) : null}
          {tab === 'do' ? OUTFIT_SLOTS.map((o) => (
            <div key={o.id}><h3 className="tc-h3">{o.name}</h3><div className="lv__grid">{goods.filter((i) => i.slot === o.id).map(tile)}</div></div>
          )) : null}
          {tab === 'cao-cap' ? (
            <>
              <p className="tc-muted tc-small lv__tip">Em đủ sao thì tự mở, không tốn hoa. Chưa đủ sao, thầy/cô vẫn tặng được để khen em.</p>
              {GEAR_SLOTS.map((o) => <div key={o.id}><h3 className="tc-h3">{o.name}</h3><div className="lv__grid">{goods.filter((i) => i.slot === o.id).map(tile)}</div></div>)}
            </>
          ) : null}
        </section>
      </div>
    </Dialog>
  );
}
