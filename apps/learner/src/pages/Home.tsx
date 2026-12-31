import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import { arrangeMenu, dropTodo, type RemediationSet, type Task } from '@openedu/contracts';
import { discussionState, MAX_REMEDIATION_TASKS, remediationTask, useClass, useDiscussions, useMyAccess, useMyDrops, useOpenApps, usePassport, useRemediationSets, useSite, useTodayTasks, useWallet } from '@openedu/data';
import { Button, Card, Confetti, Icon, Mascot, ProgressBar, SpeakButton, StarCount, sfx } from '@openedu/ui';
import type { IconName } from '@openedu/ui';
import { AppTabs, Avatar, EmptyState, ErrorState } from '../components/Common';
import { dueLabel, partOfDay, subjectColor, useMe } from '../lib/util';
import { isReviewTask, remPath, remStage } from '../lib/remediation';
import { useWorkItems, WorkTaskCard } from '../components/WorkCards';
import { NotifyBell } from '../components/NotifyBell';
import { KiteSky } from '../components/KiteSky';
import { Banners, isWeb, openUrl } from '../components/SiteBits';
import { pathOpen } from '../lib/access';

const DownloadAssigned = lazy(() => import('../offline/DownloadButtons').then((m) => ({ default: m.DownloadAssignedButton })));
import { workPath } from '../lib/work';
/** Phase 6: thẻ bài kiểm tra (tải lười). */
const ExamCards = lazy(() => import('./exam/ExamCards'));
const OnThiAssignedCards = lazy(() => import('./onthi/AssignedCards'));
/** Bài giáo viên đã thu hồi, đã xóa: "Giáo viên đã thu hồi đề", không còn tên bài. */
const GoneRows = lazy(() => import('../components/Gone'));

const KIND_ICON: Record<Task['kind'], IconName> = { lesson: 'book', practice: 'pencil', arena: 'tower', package: 'puzzle', qpack: 'check' };

export function openTask(t: Task, nav: (p: string) => void) {
  sfx.tap();
  if (t.kind === 'lesson') nav(`/bai/${t.targetId}${t.assignmentId ? `?giao=${encodeURIComponent(t.assignmentId)}` : ''}`);
  else if (t.kind === 'package') nav(`/goi/${t.targetId}${t.assignmentId ? `?giao=${encodeURIComponent(t.assignmentId)}` : ''}`);
  else if (t.kind === 'qpack') nav(`/goi-cau-hoi/${encodeURIComponent(t.assignmentId ?? t.targetId)}`);
  else if (isReviewTask(t)) nav(remPath(t.targetId));
  else nav('/choi/thap');
}

export default function Home() {
  const me = useMe();
  const nav = useNavigate();
  const tasksQ = useTodayTasks(me.id);
  const wallet = useWallet(me.id).data;
  const pp = usePassport(me.id).data;
  const companion = pp?.companion ?? me.avatarMascot;
  const cls = useClass(me.classId).data;

  const remQ = useRemediationSets(me.id);
  // Phần thầy/cô chưa mở cho em thì không mời em vào.
  const { can } = useMyAccess();
  const arenaOn = can('dau-truong');
  const mapOn = can('ban-do');
  const tasks = withDueReviews(tasksQ.data ?? [], remQ.data).filter((t) => arenaOn || t.kind !== 'arena');
  const work = tasks.filter((t) => t.kind !== 'arena');
  const left = work.filter((t) => t.progress < 1).length;
  const allDone = work.length > 0 && left === 0;
  const streak = wallet?.streakDays ?? 0;
  const workQ = useWorkItems(me.id);
  const writing = workQ.items;
  const writeLeft = writing.filter((x) => x.state === 'todo' || x.state === 'redo').length;
  const apps = useOpenApps(me.classId);
  const ltiCount = apps.toolList.length + apps.pageList.length;
  const drops = useMyDrops(me.role === 'student' && !!me.classId && can('nop-bai'), false).data?.boxes ?? [];
  const openDisc = (useDiscussions(me.classId).data ?? []).filter((d) => discussionState(d) === 'open').length;

  // Các ô ở góc lớp: quản trị đổi tên, thứ tự, ẩn bớt, thêm ô mở trang khác (docs/QUAN_TRI.md).
  const menu = useSite().menuHs;
  const hs = me.role === 'student';
  const inClass = !!me.classId;
  const tiles = arrangeMenu<Tile>([
    { id: 'on-thi', label: 'Ôn thi', icon: 'scroll', color: 'var(--k-navy)', url: '/on-thi', on: hs && can('on-thi'), testId: 'home-onthi' },
    { id: 'vuon-lop', label: 'Vườn lớp em', icon: 'sprout', color: 'var(--k-ok)', url: '/vuon-lop', on: inClass && can('vuon-lop') },
    { id: 'thao-luan', label: 'Thảo luận', icon: 'team', color: 'var(--k-sky)', url: '/thao-luan', on: inClass && can('thao-luan'), count: openDisc, testId: 'home-discuss' },
    { id: 'nop-bai', label: 'Nộp bài', icon: 'upload', color: '#c2540a', url: '/nop-bai', on: drops.length > 0, count: drops.filter(dropTodo).length, countLabel: 'hộp đang chờ em nộp', testId: 'home-nop-bai' },
    { id: 'ung-dung', label: 'Ứng dụng học', icon: 'puzzle', color: 'var(--k-sea)', url: '/ung-dung', on: ltiCount > 0, testId: 'home-lti' },
    ...(menu?.links ?? []).map((l): Tile => ({ id: l.id, label: l.label, icon: l.icon ?? 'star', color: 'var(--k-sky-deep)', url: l.url, on: !l.hidden && (isWeb(l.url) || pathOpen(l.url, can)), testId: 'home-link' })),
  ], menu?.tiles).filter((t) => t.on && !t.hidden);

  let line = '';
  if (tasksQ.isPending) line = 'Mình đang xem hôm nay có gì nhé…';
  else if (!work.length) line = mapOn ? 'Hôm nay chưa có bài mới. Mình đi phiêu lưu trên bản đồ nhé!' : 'Hôm nay chưa có bài mới. Em nghỉ ngơi nhé!';
  else if (allDone) line = 'Em làm xong hết nhiệm vụ rồi. Giỏi quá đi!';
  else if (left === work.length) line = `Có ${left} nhiệm vụ đang chờ em. Mình bắt đầu nhé!`;
  else line = `Còn ${left} nhiệm vụ nữa thôi. Cố lên em ơi!`;
  if (writeLeft && !tasksQ.isPending) line += ` Em còn ${writeLeft} bài viết nữa nhé.`;
  if (streak >= 2 && !allDone) line += ` Em đã học ${streak} ngày liền rồi đó!`;
  const spoken = `${partOfDay()}, ${me.name}! ${line}`;
  const done = work.length - left;

  return (
    <div className="ln-page ln-home">
      <header className="ln-hello">
        <Avatar mascot={companion} color={me.avatarColor} size={52} />
        <div className="ln-hello__text">
          <h1 className="ln-hello__name">Chào {me.name}!</h1>
          <span className="ln-hello__class">{cls ? `Lớp ${cls.name}` : me.grade ? `Lớp ${me.grade}` : 'Học sinh'}</span>
        </div>
        <div className="ln-hello__stats">
          <NotifyBell />
        </div>
      </header>
      <Banners who="hs" />

      <KiteSky
        done={done}
        total={work.length}
        mascot={companion}
        owner={pp?.names && can('cua-hang') ? me.id : undefined}
        coat={pp?.skins?.[companion]}
        mascotName={pp?.names?.[companion]}
        mood={allDone ? 'cheer' : 'wave'}
        headline={tasksQ.isPending ? '…' : allDone ? 'Xong hết!' : work.length ? <><b>{done}</b>/{work.length}</> : 'Bay thôi!'}
        caption={allDone ? 'Diều bay cao nhất rồi!' : work.length ? 'nhiệm vụ đã xong' : 'Hôm nay chưa có bài mới'}
        badge={<>
          <StarCount value={wallet?.stars ?? 0} size="md" />
          <span className={`ln-streak${streak ? '' : ' is-off'}`} title="Số ngày học liên tiếp"><Icon name="flame" size={20} /> {streak} ngày</span>
        </>}
      >
        <span className="ln-bubble-line">{line}</span>
        <SpeakButton text={spoken} size="sm" label="Nghe đọc" className="ln-bubble-speak" />
      </KiteSky>

      <section className="ln-home__tasks" aria-labelledby="ln-tasks-h">
        <h2 id="ln-tasks-h" className="ln-h2 ln-section-h">
          Nhiệm vụ hôm nay
          {work.length > 0 && <span className="ln-count">{done}/{work.length}</span>}
        </h2>
        {tasksQ.data && <Suspense fallback={null}><DownloadAssigned tasks={tasksQ.data} /></Suspense>}
        {tasksQ.isError ? (
          <ErrorState message="Chưa tải được nhiệm vụ." onRetry={() => void tasksQ.refetch()} mascot={companion} />
        ) : tasksQ.isPending ? (
          <div className="ln-skeleton-list"><i /><i /><i /></div>
        ) : (
          <>
            {allDone && <DoneCard mascot={companion} onArena={arenaOn ? () => nav('/choi/thap') : undefined} />}
            {!work.length && (
              <EmptyState title="Chưa có bài được giao" text={mapOn ? 'Em mở Bản đồ phiêu lưu để học thêm nhé!' : 'Khi thầy/cô giao bài, bài sẽ hiện ở đây.'} mascot={companion}
                action={mapOn ? <Button onClick={() => nav('/hoc')} icon={<Icon name="map" size={24} />}>Mở bản đồ</Button> : undefined} />
            )}
            <div className="ln-tasks">{tasks.map((t) => isReviewTask(t) ? <ReviewCard key={t.id} t={t} onOpen={() => openTask(t, nav)} /> : <TaskCard key={t.id} t={t} onOpen={() => openTask(t, nav)} />)}</div>
          </>
        )}
        {hs && <Suspense fallback={null}><GoneRows /></Suspense>}
        <Suspense fallback={null}><ExamCards /></Suspense>
        {me.role === 'student' && <Suspense fallback={null}><OnThiAssignedCards activeOnly /></Suspense>}
        {writing.length > 0 && (
          <>
            <h2 className="ln-h2 ln-section-h ln-work-h">Bài viết{writeLeft > 0 && <span className="ln-count">{writeLeft} bài cần làm</span>}</h2>
            <div className="ln-tasks">{writing.map((x) => <WorkTaskCard key={x.task.id} item={x} onOpen={() => { sfx.tap(); nav(workPath(x.task.id)); }} />)}</div>
          </>
        )}
      </section>

      <section className="ln-home__live" aria-label="Lớp học và góc lớp">
        <button type="button" className="ln-live-card" onClick={() => { sfx.tap(); nav('/lop'); }}>
          <span className="ln-live-card__tile" aria-hidden="true"><Icon name="tv" size={30} /></span>
          <span className="ln-live-card__text">
            <span className="ln-live-card__title">Vào lớp trực tiếp</span>
            <span className="ln-live-card__sub">Khi thầy/cô mở bài trên TV, em bấm vào đây và nhập mã nhé.</span>
          </span>
          <span className="ln-live-card__go" aria-hidden="true"><Icon name="next" size={24} /></span>
        </button>
        {tiles.length ? <div className="ln-quick">{tiles.map((t) => <QuickTile key={t.id} t={t} onClick={() => { sfx.tap(); openUrl(t.url, nav); }} />)}</div> : null}
      </section>
      <AppTabs active="home" />
    </div>
  );
}

interface Tile { id: string; label: string; icon: IconName; color: string; url: string; on: boolean; count?: number; countLabel?: string; testId?: string }
function QuickTile({ t: { icon, label, color, count, countLabel = 'phòng đang mở', testId }, onClick }: { t: Tile; onClick: () => void }) {
  return (
    <button type="button" className="ln-quick__tile" style={{ ['--q' as string]: color } as CSSProperties} onClick={onClick} data-testid={testId}>
      <span className="ln-quick__icon" aria-hidden="true"><Icon name={icon} size={26} /></span>
      <span className="ln-quick__label">{label}</span>
      {count ? <span className="ln-quick__count" aria-label={`${count} ${countLabel}`}>{count}</span> : null}
    </button>
  );
}

/**
 * Bảo đảm bộ ôn đến hạn có trên Hôm nay. getTodayTasks (demo) đọc đồng hồ trước khi lập bộ ôn nên bộ "đến hạn ngay"
 * có thể lệch vài ms và bị lọc mất; ghép thêm từ getRemediationSets (khử trùng theo id, dung sai 1 phút).
 */
function withDueReviews(tasks: Task[], sets: RemediationSet[] | undefined): Task[] {
  if (!sets?.length) return tasks;
  const have = tasks.filter(isReviewTask).map((t) => t.targetId);
  const lim = Date.now() + 60000;
  const add = sets.filter((s) => have.indexOf(s.id) < 0 && new Date(s.dueAt).getTime() <= lim).slice(0, Math.max(0, MAX_REMEDIATION_TASKS - have.length)).map(remediationTask);
  if (!add.length) return tasks;
  const out = tasks.slice();
  const firstDone = out.findIndex((t) => t.progress >= 1 || t.kind === 'arena');
  out.splice(firstDone < 0 ? out.length : firstDone, 0, ...add);
  return out;
}

function TaskCard({ t, onOpen }: { t: Task; onOpen: () => void }) {
  const done = t.progress >= 1 && t.kind !== 'arena';
  const color = t.kind === 'arena' ? 'var(--k-viet)' : subjectColor(t.subject);
  const due = t.dueAt && !done ? dueLabel(t.dueAt) : null;
  return (
    <Card interactive onClick={onOpen} className={`ln-task${done ? ' is-done' : ''}`} style={{ ['--subj' as string]: color } as CSSProperties} aria-label={`${t.title}. ${t.subtitle}`}>
      <span className="ln-task__tile" aria-hidden="true"><Icon name={KIND_ICON[t.kind]} size={34} strokeWidth={2.4} /></span>
      <span className="ln-task__body">
        <span className="ln-task__title">{t.title}</span>
        <span className="ln-task__sub">{t.subtitle}</span>
        <span className="ln-task__meta">
          <ProgressBar value={t.progress} color={done ? 'var(--k-ok)' : color} label={`Đã làm ${Math.round(t.progress * 100)}%`} className="ln-task__bar" />
          {t.locked && !done ? <span className="ln-due is-late"><Icon name="clock" size={16} /> Đã hết hạn nộp</span> : due && <span className={`ln-due${due.late ? ' is-late' : ''}`}><Icon name="clock" size={16} /> {due.text}{due.late && t.assignmentId ? ' · vẫn nộp được' : ''}</span>}
        </span>
      </span>
      <span className="ln-task__go" aria-hidden="true"><Icon name={done ? 'check' : 'play'} size={28} strokeWidth={2.6} /></span>
      {t.isNew && <span className="ln-sticker">Mới</span>}
    </Card>
  );
}

/** Nhiệm vụ "Ôn lại cho chắc": thẻ riêng có băng dán + lấp lánh. */
function ReviewCard({ t, onOpen }: { t: Task; onOpen: () => void }) {
  const stage = remStage(t.targetId);
  const name = t.title.replace(/^Ôn lại:\s*/, '');
  return (
    <Card interactive onClick={onOpen} className="ln-task ln-rtask" aria-label={`Ôn lại cho chắc: ${name}. ${t.subtitle}`}>
      <span className="ln-rtask__tile" aria-hidden="true"><BandAid /></span>
      <span className="ln-task__body">
        <span className="ln-rtask__kicker"><Icon name="star" size={16} /> Ôn lại cho chắc</span>
        <span className="ln-task__title">{name}</span>
        <span className="ln-task__sub"><Icon name="clock" size={16} /> {t.subtitle}</span>
      </span>
      <span className="ln-task__go ln-rtask__go" aria-hidden="true"><Icon name="play" size={28} strokeWidth={2.6} /></span>
      <span className="ln-sticker ln-rtask__badge">{stage > 0 ? `Ôn lại lần ${stage}/3` : 'Mới'}</span>
    </Card>
  );
}

export function BandAid({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className="ln-bandaid">
      <g transform="rotate(-30 32 32)">
        <rect x="6" y="22" width="52" height="20" rx="10" fill="#ffd3a8" stroke="#e8a571" strokeWidth="2" />
        <rect x="23" y="22" width="18" height="20" fill="#ffb98a" />
        <circle cx="28" cy="28" r="1.5" fill="#e8a571" /><circle cx="36" cy="28" r="1.5" fill="#e8a571" />
        <circle cx="28" cy="36" r="1.5" fill="#e8a571" /><circle cx="36" cy="36" r="1.5" fill="#e8a571" />
      </g>
      <path className="ln-spark" d="M52 6l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffc22e" />
      <path className="ln-spark ln-spark--2" d="M10 46l1.4 3.4 3.4 1.4-3.4 1.4L10 55.6l-1.4-3.4L5.2 50.8l3.4-1.4z" fill="#ffffff" />
    </svg>
  );
}

function DoneCard({ mascot, onArena }: { mascot: Parameters<typeof Mascot>[0]['id']; onArena?: () => void }) {
  const [boom, setBoom] = useState(false);
  useEffect(() => {
    const k = `ln-done-${new Date().toDateString()}`;
    try { if (!sessionStorage.getItem(k)) { sessionStorage.setItem(k, '1'); setBoom(true); sfx.fanfare(); } } catch { /* bỏ qua */ }
  }, []);
  return (
    <div className="ln-done-card">
      <Confetti show={boom} />
      <Mascot id={mascot} mood="cheer" size={96} animate title="" />
      <div className="ln-done-card__text">
        <strong>Xong hết nhiệm vụ rồi!</strong>
        <span>{onArena ? 'Em giỏi quá! Nghỉ ngơi một chút, hoặc leo tháp lấy thêm sao nhé.' : 'Em giỏi quá! Nghỉ ngơi một chút nhé.'}</span>
        {onArena && <Button size="md" variant="subject" color="var(--k-viet)" onClick={onArena} icon={<Icon name="tower" size={22} />}>Leo tháp</Button>}
      </div>
    </div>
  );
}
