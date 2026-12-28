import { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router';
import type { StudentSettings } from '@openedu/contracts';
import { useClass, useMyAccess, usePassport, useShop, useSignOut, useStudentWork, useSubmissions, useUpdateSettings, useWallet } from '@openedu/data';
import { Button, DressedMascot, Icon, ProgressBar, StarCount, setSoundEnabled, sfx } from '@openedu/ui';
import type { IconName } from '@openedu/ui';
import { AppTabs, Avatar } from '../components/Common';
import { LegacyAppButton } from '../components/LegacyApp';
import { WorkGallery } from '../components/WorkCards';
import { workPath, workState } from '../lib/work';
import { useUi } from '../lib/store';
import { resolveSettings, useMe } from '../lib/util';
import '../styles/rewards.css';

const SkillGarden = lazy(() => import('../components/SkillGarden'));
const BadgeShelf = lazy(() => import('./rewards/BadgeShelf'));

const TOGGLES: { key: keyof StudentSettings; label: string; desc: string; icon: IconName }[] = [
  { key: 'bigText', label: 'Chữ to', desc: 'Chữ và nút to hơn, dễ đọc hơn', icon: 'eye' },
  { key: 'autoRead', label: 'Tự đọc đề bài', desc: 'Máy đọc to đề bài khi mở câu hỏi', icon: 'speaker' },
  { key: 'sound', label: 'Âm thanh và rung', desc: 'Tiếng “ting” khi đúng, nhạc khi nhận sao, rung nhẹ trên điện thoại Android', icon: 'star' },
  { key: 'reducedMotion', label: 'Giảm chuyển động', desc: 'Ít hình động hơn cho dịu mắt', icon: 'settings' },
  { key: 'easyRead', label: 'Bài đọc dễ đọc', desc: 'Bài đọc hiểu: chữ thưa, dòng ngắn, nền dịu mắt', icon: 'book' },
  { key: 'listenAlong', label: 'Hỗ trợ nghe bài đọc', desc: 'Mở sẵn “Nghe và dò theo”: máy đọc từng câu, em nhìn chữ đọc theo', icon: 'speaker' },
  { key: 'simpleText', label: 'Đọc bản dễ trước', desc: 'Bài đọc có bản dễ (câu ngắn, từ quen) thì mở bản dễ trước', icon: 'book' },
];

/** Ba cài đặt hay dùng hiện sẵn; còn lại sau nút "Thêm … cài đặt". */
const MAIN_TOGGLES = 3;

export default function Me() {
  const me = useMe();
  const { can } = useMyAccess();
  const nav = useNavigate();
  const wallet = useWallet(me.id).data;
  const pp = usePassport(me.id).data;
  const cls = useClass(me.classId).data;
  const outfit = useShop(me.id).data?.outfit;
  const friend = pp?.companion ?? me.avatarMascot, coat = pp?.skins?.[friend];
  const update = useUpdateSettings();
  const out = useSignOut();
  const toast = useUi((s) => s.toast);
  const s = resolveSettings(me);
  const [allSettings, setAllSettings] = useState(false);
  const hiddenOn = TOGGLES.slice(MAIN_TOGGLES).filter((t) => s[t.key]).length;
  const works = useStudentWork(me.id);
  const pendingWork = (useSubmissions({ studentId: me.id }).data ?? []).filter((x, i, a) => workState(x) === 'waiting' && a.findIndex((y) => y.taskId === x.taskId) === i).length;
  const xp = wallet?.xp ?? 0;
  const level = wallet?.level ?? 1;
  const inLevel = xp % 100;

  const flip = (k: keyof StudentSettings) => {
    const v = !s[k];
    if (k === 'sound') { setSoundEnabled(v); if (v) sfx.correct(); } else sfx.tap();
    // bài đọc nhớ lựa chọn "Dễ đọc" trên máy — đổi ở đây thì bỏ lựa chọn cũ để theo cài đặt mới
    if (k === 'easyRead') { try { localStorage.removeItem('oe.reading.easy'); } catch { /* bỏ qua */ } }
    if (k === 'simpleText') { try { localStorage.removeItem('oe.reading.simple'); } catch { /* bỏ qua */ } }
    update.mutate({ userId: me.id, settings: { [k]: v } }, { onError: () => toast('Chưa lưu được, em thử lại nhé!', 'try') });
  };

  return (
    <div className="ln-page ln-me">
      <section className="ln-profile k-card">
        {((outfit && Object.keys(outfit).length) || coat) && can('cua-hang')
          ? <button type="button" className="ln-me__dressed" onClick={() => nav('/cua-hang')} aria-label="Mở tủ đồ"><DressedMascot id={friend} outfit={outfit} coat={coat} size={110} title="" /></button>
          : <Avatar mascot={friend} color={me.avatarColor} size={104} />}
        <div className="ln-profile__info">
          <h1 className="ln-h1">{me.name}</h1>
          <p className="k-muted ln-profile__sub">{cls ? `Lớp ${cls.name}` : me.grade ? `Lớp ${me.grade}` : ''}{me.username ? ` · tên đăng nhập: ${me.username}` : ''}{pp?.names?.[friend] ? ` · bạn đồng hành: ${pp.names[friend]}` : ''}</p>
          <div className="ln-profile__chips">
            <StarCount value={wallet?.stars ?? 0} size="sm" />
            <span className="ln-streak"><Icon name="flame" size={20} /> {wallet?.streakDays ?? 0} ngày</span>
            <span className="ln-mini-chip"><Icon name="passport" size={18} /> {pp?.unlocked.length ?? 1} bạn</span>
          </div>
        </div>
        <div className="ln-level">
          <span className="ln-level__badge">Cấp {level}</span>
          <ProgressBar value={inLevel / 100} color="var(--k-eng)" label="Điểm kinh nghiệm" />
          <span className="k-small k-muted">Còn {100 - inLevel} điểm kinh nghiệm nữa lên cấp {level + 1}</span>
        </div>
      </section>

      <section className="ln-settings">
        <h2 className="ln-h2">Cài đặt của em</h2>
        <div className="ln-toggle-list k-card">
          {TOGGLES.slice(0, allSettings ? TOGGLES.length : MAIN_TOGGLES).map((t) => (
            <button key={t.key} type="button" role="switch" aria-checked={!!s[t.key]} className={`ln-toggle${s[t.key] ? ' is-on' : ''}`} onClick={() => flip(t.key)} disabled={update.isPending}>
              <span className="ln-toggle__icon"><Icon name={t.icon} size={26} /></span>
              <span className="ln-toggle__text"><strong>{t.label}</strong><span>{t.desc}</span></span>
              <span className="ln-switch" aria-hidden="true"><i /></span>
            </button>
          ))}
          <button type="button" className="ln-settings__more" aria-expanded={allSettings} onClick={() => { sfx.tap(); setAllSettings((v) => !v); }} data-testid="me-more-settings">
            {allSettings ? 'Thu gọn' : `Thêm ${TOGGLES.length - MAIN_TOGGLES} cài đặt${hiddenOn ? ` (${hiddenOn} đang bật)` : ''}`} <Icon name="next" size={20} />
          </button>
        </div>
      </section>

      <section className="ln-me__garden" aria-labelledby="ln-garden-h">
        <h2 id="ln-garden-h" className="ln-h2">Kỹ năng của em</h2>
        <p className="k-muted ln-me__garden-sub">Mỗi kỹ năng là một cái cây. Em học đều, cây sẽ nở hoa!</p>
        <Suspense fallback={<div className="ln-skeleton-list"><i /><i /></div>}><SkillGarden /></Suspense>
      </section>

      <section className="ln-me__badges" aria-labelledby="ln-badges-h">
        <h2 id="ln-badges-h" className="ln-h2">Kệ huy hiệu</h2>
        <Suspense fallback={<div className="ln-skeleton-list"><i /><i /></div>}><BadgeShelf userId={me.id} /></Suspense>
        {can('cua-hang') && <Button variant="secondary" onClick={() => nav('/cua-hang')} icon={<Icon name="gift" size={24} />}>Tủ đồ của bạn đồng hành</Button>}
      </section>

      <section className="ln-me__work" aria-labelledby="ln-work-h">
        <h2 id="ln-work-h" className="ln-h2">Bài viết của em</h2>
        {works.isPending ? <div className="ln-skeleton-list"><i /></div>
          : (works.data ?? []).length === 0 && !pendingWork ? <p className="k-muted">Khi thầy/cô nhận xét bài viết của em, bài sẽ được cất vào đây.</p>
          : <WorkGallery entries={works.data ?? []} pending={pendingWork} onOpen={(id) => { sfx.tap(); nav(workPath(id)); }} />}
      </section>

      <div className="ln-me__actions">
        <Button size="lg" block variant="secondary" onClick={() => nav('/toi/tai-ve')} icon={<Icon name="upload" size={26} style={{ transform: 'rotate(180deg)' }} />}>Bài đã tải về (học không cần mạng)</Button>
        <Button size="lg" block variant="secondary" onClick={() => nav('/phu-huynh')} icon={<Icon name="parent" size={26} />}>Chế độ phụ huynh</Button>
        <LegacyAppButton block />
        <Button size="lg" block variant="ghost" onClick={() => out.mutate(undefined, { onSuccess: () => nav('/dang-nhap', { replace: true }) })} icon={<Icon name="back" size={24} />}>Đăng xuất</Button>
      </div>
      <AppTabs active="me" />
    </div>
  );
}
