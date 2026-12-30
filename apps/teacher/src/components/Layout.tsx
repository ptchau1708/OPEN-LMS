import { lazy, Suspense, useCallback, useEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { Profile } from '@openedu/contracts';
import { Icon, useMediaQuery, type IconName } from '@openedu/ui';
import { legacyAppUrl, useDataSource, useMyAccess, useNotifications, usePushSync, useSignOut, useSignupCount } from '@openedu/data';
import { Banners, Brand } from './Site';
import { Avatar, Empty } from './common';
import { NotifyBell } from './NotifyBell';
import { useFocusGrade } from '../lib/focusGrade';
import { dropAllDrafts } from '../lib/draft';
import { cx } from '../lib/format';
import { navFor, navOpen, pathOpen, type NavItem } from '../lib/nav';
import { useSeeNews } from '../lib/news';
import { SideNav } from './SideNav';
import { navBadge, TodayWorkProvider, useTodayWork } from '../lib/todayWork';

const CommandPalette = lazy(() => import('./CommandPalette').then((m) => ({ default: m.CommandPalette })));

/** Thanh bên: "full" = đầy đủ; "mini" = thu gọn, chỉ còn biểu tượng. Chưa chọn thì theo bề ngang màn hình. */
const SIDE_KEY = 'tc-side';
function readSide(): 'full' | 'mini' | null {
  try { const v = window.localStorage.getItem(SIDE_KEY); return v === 'mini' || v === 'full' ? v : null; } catch { return null; }
}
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function Layout({ user }: { user: Profile }) {
  return <TodayWorkProvider user={user}><Shell user={user} /></TodayWorkProvider>;
}

function Shell({ user }: { user: Profile }) {
  const loc = useLocation();
  const nav = useNavigate();
  const ds = useDataSource();
  const signOut = useSignOut();
  const [menu, setMenu] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [cmdk, setCmdk] = useState(false);
  const [side, setSide] = useState(readSide);
  const phone = useMediaQuery('(max-width: 760px)');
  const narrow = useMediaQuery('(max-width: 1099px)');
  // Tên mục hiện cạnh biểu tượng khi thanh bên thu gọn (rê chuột hoặc Tab tới).
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  const userRef = useRef<HTMLDivElement>(null);
  const work = useTodayWork();
  // Mục quản trị đã tắt với giáo viên này (docs/PHAN_QUYEN.md).
  const { can } = useMyAccess();
  const here = navFor(loc.pathname);
  // Trình soạn bài giảng luôn thu gọn thanh bên cho rộng chỗ soạn.
  const editor = /^\/bai-giang\/[^/]+/.test(loc.pathname);
  const mini = side ? side === 'mini' : narrow;
  const rail = !phone && (editor || mini);
  // Thanh dưới (điện thoại) nhường chỗ cho trình soạn và bảng điều khiển lớp trực tiếp (đã có thanh riêng ở đáy).
  const bottomBar = !editor && !/^\/truc-tiep\/(?!the-giay)[^/]+/.test(loc.pathname);
  const toggleSide = useCallback(() => {
    const next = mini ? 'full' : 'mini';
    try { window.localStorage.setItem(SIDE_KEY, next); } catch { /* máy không cho lưu */ }
    setSide(next);
    setTip(null);
  }, [mini]);
  const showTip = (e: SyntheticEvent) => {
    const el = rail ? (e.target as HTMLElement).closest<HTMLElement>('[data-tip]') : null;
    if (!el || el.closest('.tc-fly') || el.getAttribute('aria-expanded') === 'true') { setTip(null); return; }
    const r = el.getBoundingClientRect();
    setTip({ text: el.dataset.tip!, top: r.top + r.height / 2, left: r.right + 10 });
  };
  // Thanh đang thu gọn: bấm vào chỗ trống bất kì trên dải cũng mở rộng. Lúc có bảng đang mở thì lần bấm đó chỉ để đóng bảng.
  const canWiden = rail && !editor;
  const idle = useRef(true);
  const widen = (e: MouseEvent<HTMLElement>) => {
    setTip(null);
    if (canWiden && idle.current && !(e.target as HTMLElement).closest('button, a, .tc-fly, .tc-bell__panel, .tc-user__menu')) toggleSide();
  };
  const signups = useSignupCount(user.role === 'admin');
  const badgeOf = (n: NavItem) => (n.badge === 'signups' ? signups : navBadge(work, n.badge));
  const notes = useNotifications();
  useSeeNews();
  const focus = useFocusGrade().grade;
  const legacy = legacyAppUrl();
  usePushSync('gv');
  useEffect(() => { setMenu(false); setUserMenu(false); setTip(null); }, [loc.pathname]);
  // Bảng tài khoản: bấm ra ngoài hoặc Esc thì đóng.
  useEffect(() => {
    if (!userMenu) return;
    const out = (e: PointerEvent) => { if (!userRef.current?.contains(e.target as Node)) setUserMenu(false); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, [userMenu]);
  // Ctrl+K / ⌘K: mở ô tìm nhanh ở mọi trang.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); setCmdk((v) => !v); }
      // Bảng của nhóm (SideNav) tự nhận Esc trước; còn lại thì đóng ngăn kéo, bảng tài khoản.
      if (e.key === 'Escape' && !e.defaultPrevented) { setMenu(false); setUserMenu(false); }
      // Ctrl+\ : thu gọn / mở rộng thanh bên.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === '\\') { e.preventDefault(); toggleSide(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSide]);

  const userBox = (
    <div className="tc-user" ref={userRef}>
      <button type="button" className="tc-user__btn" aria-expanded={userMenu} aria-label={`Tài khoản của ${user.name}`} data-tip={user.name} onClick={() => setUserMenu((v) => !v)}>
        <Avatar mascot={user.avatarMascot} color={user.avatarColor} size={34} />
        <span className="tc-user__text"><strong>{user.name}</strong><small>Ưu tiên lớp {focus}</small></span>
      </button>
      {userMenu ? (
        <div className="tc-menu tc-user__menu" role="menu">
          <p className="tc-user__who"><strong>{user.name}</strong><small>{user.role === 'admin' ? 'Quản trị' : 'Giáo viên'}{ds.mode === 'demo' ? ' · dữ liệu demo' : ''}</small></p>
          <button type="button" role="menuitem" onClick={() => nav('/cai-dat')} data-testid="menu-settings">
            <Icon name="settings" size={16} /> Cài đặt cá nhân (khối ưu tiên)
          </button>
          <button type="button" role="menuitem" onClick={() => nav('/doi-mat-khau')} data-testid="menu-change-pw">
            <Icon name="lock" size={16} /> Đổi mật khẩu
          </button>
          {legacy ? (
            <a role="menuitem" href={legacy} target="_blank" rel="noopener noreferrer" data-testid="menu-legacy" title="App cũ chỉ để xem lại lịch sử (mở trong thẻ mới)">
              <Icon name="clock" size={16} /> Mở app cũ (chỉ xem lịch sử)
            </a>
          ) : null}
          <button type="button" role="menuitem" onClick={() => signOut.mutate(undefined, { onSuccess: () => { dropAllDrafts(); nav('/'); } })}>
            <Icon name="back" size={16} /> Đăng xuất
          </button>
        </div>
      ) : null}
    </div>
  );

  return (
    <div className={cx('tc-app theme-pro', rail && 'tc-app--rail', bottomBar && 'tc-app--bottombar')}>
      <aside
        className={cx('tc-side', menu && 'is-open', canWiden && 'can-widen')}
        data-testid="side"
        onMouseOver={showTip}
        onMouseLeave={() => setTip(null)}
        onFocus={(e) => { if ((e.target as HTMLElement).matches?.(':focus-visible')) showTip(e); }}
        onBlur={() => setTip(null)}
        onPointerDown={(e) => { idle.current = !e.currentTarget.querySelector('[aria-expanded="true"]'); }}
        onClick={widen}
      >
        <div className="tc-side__top">
          {editor || phone ? null : (
            <button type="button" className="tc-side__toggle" onClick={toggleSide} data-testid="side-toggle"
              aria-label={mini ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'} data-tip={'Mở rộng (Ctrl+\\)'} title={mini ? undefined : 'Thu gọn thanh bên (Ctrl+\\)'}>
              <Icon name="menu" size={22} />
            </button>
          )}
          <Brand />
        </div>
        <div className="tc-side__find">
          <button type="button" className="tc-search" onClick={() => { setMenu(false); setCmdk(true); }} data-testid="cmdk-open" aria-label={rail ? 'Tìm nhanh' : undefined} data-tip={`Tìm nhanh (${isMac ? '⌘K' : 'Ctrl+K'})`}>
            <Icon name="search" size={17} />
            <span className="tc-search__text">Tìm nhanh…</span>
            <kbd className="tc-search__kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
          <NotifyBell data={notes.data} id="bell-side" shown={!phone || menu} />
        </div>
        <SideNav key={user.id} uid={user.id} admin={user.role === 'admin'} badgeOf={badgeOf} onGo={() => setMenu(false)} />
        <div className="tc-side__bottom">
          {userBox}
        </div>
      </aside>
      {tip && rail ? <div className="tc-sidetip" role="presentation" style={{ top: tip.top, left: tip.left }}>{tip.text}</div> : null}
      <header className="tc-topbar">
        <button type="button" className="tc-btn tc-btn--ghost tc-btn--icon" aria-label="Mở menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
          <Icon name={menu ? 'close' : 'menu'} size={22} />
        </button>
        <Brand />
        <span className="tc-spacer" />
        <button type="button" className="tc-btn tc-btn--ghost tc-btn--icon" aria-label="Tìm nhanh" onClick={() => setCmdk(true)}><Icon name="search" size={20} /></button>
        <NotifyBell data={notes.data} id="bell-top" testId="notify-bell-m" />
      </header>
      {menu ? <div className="tc-side-scrim" onClick={() => setMenu(false)} /> : null}
      <main className="tc-main">
        {editor ? null : <Banners who="gv" />}
        {navOpen(here, can) ? <Outlet /> : (
          <div className="tc-page" data-testid="feature-off">
            <Empty icon="lock" title={`Quản trị chưa mở mục ${here?.label ?? 'này'} cho thầy/cô`}>
              <p className="tc-muted">Cần dùng mục này, thầy/cô nhờ quản trị trường mở ở trang Phân quyền.</p>
              <Link className="tc-btn tc-btn--primary" to="/">Về Tổng quan</Link>
            </Empty>
          </div>
        )}
      </main>
      {!bottomBar ? null : (
        <nav className="tc-bottombar" aria-label="Thanh dưới">
          <BottomLink to="/" end icon="home" label="Tổng quan" />
          {pathOpen('/diem-danh', can) ? <BottomLink to="/diem-danh" icon="clock" label="Điểm danh" badge={work.total.attendanceTodo} /> : null}
          <BottomLink to="/cham-bai" icon="eye" label="Chấm bài" badge={work.total.review} />
          {pathOpen('/phu-huynh', can) ? <BottomLink to="/phu-huynh" icon="chat" label="Tin nhắn" badge={work.total.parentUnread + work.total.parentQueue} /> : null}
          <button type="button" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon name="menu" size={22} /><span>Tất cả</span></button>
        </nav>
      )}
      {cmdk ? <Suspense fallback={null}><CommandPalette user={user} open={cmdk} onClose={() => setCmdk(false)} /></Suspense> : null}
    </div>
  );
}

/** Thanh dưới trên điện thoại: 4 việc làm hằng ngày + "Tất cả" (mở ngăn kéo). */
function BottomLink({ to, end, icon, label, badge }: { to: string; end?: boolean; icon: IconName; label: string; badge?: number }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? 'is-active' : undefined)}>
      <Icon name={icon} size={22} /><span>{label}</span>
      {badge ? <b aria-label={`${badge} việc cần làm`}>{badge > 99 ? '99+' : badge}</b> : null}
    </NavLink>
  );
}
