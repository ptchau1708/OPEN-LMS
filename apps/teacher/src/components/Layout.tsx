import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { Profile } from '@openedu/contracts';
import { Icon, type IconName } from '@openedu/ui';
import { legacyAppUrl, useDataSource, useMyAccess, useNotifications, usePushSync, useSignOut, useSignupCount } from '@openedu/data';
import { Avatar, Empty } from './common';
import { NotifyBell } from './NotifyBell';
import { useFocusGrade } from '../lib/focusGrade';
import { dropAllDrafts } from '../lib/draft';
import { cx } from '../lib/format';
import { navFor, navOpen, pathOpen, type NavItem } from '../lib/nav';
import { SideNav } from './SideNav';
import { navBadge, TodayWorkProvider, useTodayWork } from '../lib/todayWork';

const CommandPalette = lazy(() => import('./CommandPalette').then((m) => ({ default: m.CommandPalette })));

/** Thanh bên: "full" = hiện đầy đủ; "mini" = ẩn chữ, chỉ còn dải biểu tượng (rê chuột / Tab vào thì tạm hiện đầy đủ). */
const SIDE_KEY = 'tc-side';
function readSide(): 'full' | 'mini' {
  try { return window.localStorage.getItem(SIDE_KEY) === 'mini' ? 'mini' : 'full'; } catch { return 'full'; }
}
function flipSide(v: 'full' | 'mini'): 'full' | 'mini' {
  const next = v === 'mini' ? 'full' : 'mini';
  try { window.localStorage.setItem(SIDE_KEY, next); } catch { /* bỏ qua */ }
  return next;
}
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function Brand() {
  return (
    <span className="tc-brand">
      <span className="tc-brand__mark" aria-hidden="true">OE</span>
      <span className="tc-brand__text"><strong>OPEN-EDU</strong><small>Dành cho giáo viên</small></span>
    </span>
  );
}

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
  const [side, setSide] = useState<'full' | 'mini'>(readSide);
  // Thanh bên đang ẩn mà rê chuột hoặc Tab (bàn phím) vào → tạm hiện đầy đủ; rời ra thì ẩn lại.
  // Vừa bấm "Ẩn thanh bên" thì ẩn ngay dù chuột còn nằm trên thanh; muốn xem lại thì rê chuột ra rồi vào.
  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const work = useTodayWork();
  // Mục quản trị đã tắt với giáo viên này (docs/PHAN_QUYEN.md).
  const { can } = useMyAccess();
  const here = navFor(loc.pathname);
  // Trình soạn bài giảng luôn thu gọn thanh bên cho rộng chỗ soạn.
  const editor = /^\/bai-giang\/[^/]+/.test(loc.pathname);
  const rail = editor || side === 'mini';
  // Thanh dưới (điện thoại) nhường chỗ cho trình soạn và bảng điều khiển lớp trực tiếp (đã có thanh riêng ở đáy).
  const bottomBar = !editor && !/^\/truc-tiep\/(?!the-giay)[^/]+/.test(loc.pathname);
  const peek = rail && (hover || focusIn);
  const toggleSide = useCallback(() => { setSide(flipSide); setHover(false); setFocusIn(false); }, []);
  const signups = useSignupCount(user.role === 'admin');
  const badgeOf = (n: NavItem) => (n.badge === 'signups' ? signups : navBadge(work, n.badge));
  const notes = useNotifications();
  const focus = useFocusGrade().grade;
  const legacy = legacyAppUrl();
  usePushSync('gv');
  useEffect(() => { setMenu(false); setUserMenu(false); }, [loc.pathname]);
  // Ctrl+K / ⌘K: mở ô tìm nhanh ở mọi trang.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); setCmdk((v) => !v); }
      // Ctrl+\ : ẩn / hiện thanh bên.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === '\\') { e.preventDefault(); toggleSide(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSide]);

  const userBox = (
    <div className="tc-user">
      <button type="button" className="tc-user__btn" aria-expanded={userMenu} aria-label={`Tài khoản của ${user.name}`} title={user.name} onClick={() => setUserMenu((v) => !v)}>
        <Avatar mascot={user.avatarMascot} color={user.avatarColor} size={34} />
        <span className="tc-user__text"><strong>{user.name}</strong><small>{user.role === 'admin' ? 'Quản trị' : 'Giáo viên'} · ưu tiên lớp {focus}{ds.mode === 'demo' ? ' · demo' : ''}</small></span>
      </button>
      {userMenu ? (
        <div className="tc-menu tc-user__menu" role="menu">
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
        className={cx('tc-side', menu && 'is-open', peek && 'is-peek')}
        data-testid="side"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={(e) => { if (rail && (e.target as HTMLElement).matches?.(':focus-visible')) setFocusIn(true); }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false); }}
      >
        <div className="tc-side__top">
          <Brand />
          <NotifyBell data={notes.data} id="bell-side" shown={!rail || peek || menu} />
        </div>
        <button type="button" className="tc-search" onClick={() => setCmdk(true)} data-testid="cmdk-open" title="Tìm nhanh (Ctrl+K)">
          <Icon name="search" size={16} />
          <span className="tc-search__text">Tìm nhanh…</span>
          <kbd className="tc-search__kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <SideNav admin={user.role === 'admin'} badgeOf={badgeOf} />
        <div className="tc-side__bottom">
          {editor ? null : (
            <button type="button" className="tc-side__toggle" onClick={(e) => { toggleSide(); if (e.detail > 0) e.currentTarget.blur(); }} aria-pressed={side === 'mini'} data-testid="side-toggle"
              aria-label={side === 'mini' ? 'Hiện thanh bên' : 'Ẩn thanh bên'} title={`${side === 'mini' ? 'Hiện' : 'Ẩn'} thanh bên (Ctrl+\\)`}>
              <Icon name={side === 'mini' ? 'next' : 'back'} size={16} />
              <span>{side === 'mini' ? 'Hiện thanh bên' : 'Ẩn thanh bên'}</span>
              <kbd>{'Ctrl+\\'}</kbd>
            </button>
          )}
          {userBox}
        </div>
      </aside>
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
