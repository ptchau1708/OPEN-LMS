/**
 * Danh sách mục trên thanh bên (docs/GIAO_DIEN_MOI.md): Tổng quan + mục đã ghim luôn hiện; phần còn lại gom nhóm mở / đóng.
 * Nhóm của trang đang xem tự mở, bấm tên nhóm để thu lại. Ghim và nhóm đang mở được nhớ trên máy. Muốn thấy hết như trước: nút "Mở hết các nhóm".
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useMyAccess, useSite } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { cx } from '../lib/format';
import { buildNav, DEFAULT_PINS, MAX_PINS, navFor, navOpen, pathOpen, tint, type NavItem } from '../lib/nav';

const KEY = 'tc-nav';
interface Saved { pins: string[]; open: string[] }
function read(): Saved {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? '') as Partial<Saved>;
    return { pins: Array.isArray(v.pins) ? v.pins : DEFAULT_PINS, open: Array.isArray(v.open) ? v.open : [] };
  } catch { return { pins: DEFAULT_PINS, open: [] }; }
}

function NavRow({ n, active, badge }: { n: NavItem; active: boolean; badge: number }) {
  // Tên đọc của liên kết giữ nguyên (ví dụ "Phụ huynh"); số việc đọc như phần mô tả.
  const descId = badge ? `nav-d${n.to.replace(/[^a-z0-9]/gi, '-')}` : undefined;
  const style = { ['--c' as string]: n.color, ['--c-soft' as string]: tint(n.color, 0.2) } as CSSProperties;
  // Mục quản trị tự thêm, mở trang web khác: thẻ mới.
  if (n.ext) {
    return (
      <a href={n.to} target="_blank" rel="noopener noreferrer" className="tc-nav__link" title={`${n.label} (mở thẻ mới)`} style={style} data-testid="nav-link">
        <span className="tc-nav__ico" aria-hidden="true"><Icon name={n.icon} size={18} /></span>
        <span>{n.label}</span>
      </a>
    );
  }
  return (
    <NavLink to={n.to} end={n.end} className={cx('tc-nav__link', active && 'is-active')} title={n.label} aria-describedby={descId} style={style}>
      <span className="tc-nav__ico" aria-hidden="true"><Icon name={n.icon} size={18} /></span>
      <span>{n.label}</span>
      {badge ? <b className="tc-nav__badge" aria-hidden="true">{badge > 99 ? '99+' : badge}</b> : null}
      {badge ? <span id={descId} hidden>{badge} việc cần làm</span> : null}
    </NavLink>
  );
}

export function SideNav({ admin, badgeOf }: { admin: boolean; badgeOf: (n: NavItem) => number }) {
  const path = useLocation().pathname;
  const here = navFor(path);
  const [saved, setSaved] = useState<Saved>(read);
  const [editing, setEditing] = useState(false);
  const nav = useRef<HTMLElement>(null);
  // Trang mà người dùng đã tự thu gọn nhóm của nó; sang trang khác trong nhóm thì nhóm lại tự mở.
  const [shut, setShut] = useState<string | null>(null);
  // Mục đang mở luôn nằm trong tầm nhìn của thanh bên (nhóm Quản trị ở tận cuối).
  useEffect(() => { nav.current?.querySelector('.tc-nav__link.is-active')?.scrollIntoView({ block: 'nearest' }); setShut(null); }, [here?.to]);
  const save = (v: Saved) => {
    setSaved(v);
    try { window.localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* máy không cho lưu */ }
  };
  const { can } = useMyAccess();
  const menu = useSite().menuGv;
  const all = useMemo(() => buildNav(menu), [menu]);
  const items = all.items.filter((n) => (admin ? !n.teacher : !n.admin) && navOpen(n, can) && (n.ext || pathOpen(n.to, can)));
  const top = items.filter((n) => !n.group);
  const pinned = saved.pins.map((to) => items.find((n) => n.to === to && n.group)).filter((n): n is NavItem => !!n);
  const groups = all.groups
    .map((g) => ({ ...g, items: items.filter((n) => n.group === g.id && !saved.pins.includes(n.to)) }))
    .filter((g) => g.items.length);
  const isHere = (g: { id: string; items: NavItem[] }) => !!here && g.items.some((n) => n.to === here.to);
  const isOpen = (g: { id: string; items: NavItem[] }) => editing || (isHere(g) ? shut !== here?.to : saved.open.includes(g.id));
  const allOpen = groups.every(isOpen);
  const toggleGroup = (g: { id: string; items: NavItem[] }) => {
    const open = isOpen(g);
    if (isHere(g)) setShut(open ? here?.to ?? null : null);
    if (isHere(g) && !open) return;
    save({ ...saved, open: open ? saved.open.filter((x) => x !== g.id) : [...new Set([...saved.open, g.id])] });
  };

  const togglePin = (to: string) => save({ ...saved, pins: saved.pins.includes(to) ? saved.pins.filter((x) => x !== to) : [...saved.pins, to] });
  const row = (n: NavItem) => {
    const link = <NavRow key={n.to} n={n} active={here?.to === n.to} badge={badgeOf(n)} />;
    if (!editing || !n.group) return link;
    const on = saved.pins.includes(n.to);
    return (
      <div key={n.to} className="tc-nav__edit">
        {link}
        <button type="button" className="tc-nav__pin" aria-pressed={on} disabled={!on && pinned.length >= MAX_PINS} aria-label={`${on ? 'Bỏ ghim' : 'Ghim'} ${n.label}`} title={on ? 'Bỏ ghim' : 'Ghim lên đầu'} onClick={() => togglePin(n.to)}><Icon name="star" size={16} /></button>
      </div>
    );
  };
  return (
    <nav ref={nav} className="tc-nav" aria-label="Điều hướng chính">
      {top.map(row)}
      <div className="tc-nav__section tc-nav__pins">
        <span>Hay dùng</span>
        <button type="button" onClick={() => setEditing((v) => !v)} aria-pressed={editing} aria-label="Chọn mục hay dùng" data-testid="nav-edit">{editing ? 'Xong' : 'Chọn'}</button>
      </div>
      {pinned.map(row)}
      {!pinned.length ? <p className="tc-nav__hint">Bấm “Chọn” rồi bấm ngôi sao để ghim.</p> : null}
      {groups.map((g) => {
        const open = isOpen(g);
        const count = open ? 0 : g.items.reduce((t, n) => t + badgeOf(n), 0);
        return (
          <div key={g.id} className="tc-nav__group">
            <button type="button" className={cx('tc-nav__section tc-nav__toggle', !open && isHere(g) && 'is-here')} aria-expanded={open} disabled={editing} data-testid={`nav-g-${g.id}`}
              onClick={() => toggleGroup(g)}>
              <span>{g.label}</span>
              {count ? <b className="tc-nav__badge" aria-label={`${count} việc cần làm`}>{count > 99 ? '99+' : count}</b> : null}
              <Icon name="chevron" size={14} />
            </button>
            {open ? g.items.map(row) : null}
          </div>
        );
      })}
      <button type="button" className="tc-nav__all" onClick={() => { setShut(allOpen ? here?.to ?? null : null); save({ ...saved, open: allOpen ? [] : all.groups.map((g) => g.id) }); }} data-testid="nav-all">{allOpen ? 'Thu gọn các nhóm' : 'Mở hết các nhóm'}</button>
    </nav>
  );
}
