/**
 * Danh sách mục trên thanh bên (docs/GIAO_DIEN_MOI.md): Tổng quan, Hay dùng (mục đã ghim), rồi mỗi nhóm một dòng.
 * Bấm một nhóm thì mở bảng ngay bên cạnh, các mục trên thanh bên đứng yên. Trên điện thoại bảng phủ lên ngăn kéo, có nút quay lại.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKey } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useMyAccess, useSite } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { cx } from '../lib/format';
import { buildNav, groupIcon, MAX_PINS, navFor, navOpen, pathOpen, tint, type NavItem } from '../lib/nav';
import { readUse, saveUse, suggestPin, togglePin, visited, type NavUse } from '../lib/navUse';

interface Group { id: string; label: string; items: NavItem[] }
const n99 = (n: number) => (n > 99 ? '99+' : n);

function NavRow({ n, active, badge, big, onGo }: { n: NavItem; active: boolean; badge: number; big?: boolean; onGo: () => void }) {
  // Tên đọc của liên kết giữ nguyên (ví dụ "Phụ huynh"); lời giải thích và số việc đọc như phần mô tả.
  const id = useId();
  const style = { ['--c' as string]: n.color, ['--c-soft' as string]: tint(n.color, 0.15) } as CSSProperties;
  const inner = (
    <>
      <span className="tc-nav__ico" aria-hidden="true"><Icon name={n.icon} size={big ? 20 : 18} /></span>
      <span className="tc-nav__text"><span>{n.label}</span>{big && n.desc ? <small>{n.desc}</small> : null}</span>
      {badge ? <b className="tc-nav__badge" aria-hidden="true">{n99(badge)}</b> : null}
      <span id={id} hidden>{[badge ? `${badge} việc cần làm` : '', big ? n.desc : '', n.ext ? 'mở thẻ mới' : ''].filter(Boolean).join(', ')}</span>
    </>
  );
  const props = { className: cx('tc-nav__link', active && 'is-active'), 'aria-label': n.label, 'aria-describedby': id, 'data-tip': n.label, 'data-nav': '', style, onClick: onGo };
  // Mục quản trị tự thêm, mở trang web khác: thẻ mới.
  if (n.ext) return <a {...props} href={n.to} target="_blank" rel="noopener noreferrer" data-testid="nav-link">{inner}</a>;
  return <NavLink {...props} to={n.to} end={n.end}>{inner}</NavLink>;
}

/** ↑ ↓ Home End: đi giữa các mục; dùng chung cho thanh bên và bảng của nhóm. */
function moveFocus(e: ReactKey, box: HTMLElement | null): boolean {
  if (!box || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return false;
  const all = [...box.querySelectorAll<HTMLElement>('[data-nav]')].filter((x) => (box.classList.contains('tc-fly') || !x.closest('.tc-fly')) && x.offsetParent !== null);
  const i = all.indexOf((e.target as HTMLElement).closest<HTMLElement>('[data-nav]') ?? all[0]!);
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
  e.preventDefault();
  e.stopPropagation();
  all[next]?.focus();
  return true;
}

export function SideNav({ uid, admin, badgeOf, onGo }: { uid: string; admin: boolean; badgeOf: (n: NavItem) => number; onGo: () => void }) {
  const loc = useLocation();
  const here = navFor(loc.pathname);
  const hereTo = here?.to;
  const [use, setUse] = useState<NavUse>(() => readUse(uid));
  const [open, setOpen] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const nav = useRef<HTMLElement>(null);
  const fly = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(8);
  // Mở bảng bằng bàn phím thì đưa con trỏ vào bảng; mở bằng chuột thì để yên.
  const byKey = useRef(false);
  const put = useCallback((f: (v: NavUse) => NavUse) => setUse((v) => { const next = f(v); saveUse(uid, next); return next; }), [uid]);

  const { can } = useMyAccess();
  const menu = useSite().menuGv;
  const all = useMemo(() => buildNav(menu), [menu]);
  const items = all.items.filter((n) => (admin ? !n.teacher : !n.admin) && navOpen(n, can) && (n.ext || pathOpen(n.to, can)));
  const first = items.filter((n) => !n.group);
  const pinned = use.pins.map((to) => items.find((n) => n.to === to && n.group)).filter((n): n is NavItem => !!n);
  const isPin = (n: NavItem) => pinned.some((p) => p.to === n.to);
  const groups: Group[] = all.groups.map((g) => ({ ...g, items: items.filter((n) => n.group === g.id) })).filter((g) => g.items.length);
  const cur = groups.find((g) => g.id === open);
  const sug = items.find((n) => n.to === suggestPin(use, items.filter((x) => x.group && !x.ext).map((x) => x.to)));

  useEffect(() => { setOpen(null); }, [loc.key]);
  useEffect(() => { if (hereTo && hereTo !== '/') put((v) => visited(v, hereTo)); }, [hereTo, put]);

  const close = useCallback((back: boolean) => {
    setOpen((id) => { if (back && id) nav.current?.querySelector<HTMLElement>(`[data-g="${id}"]`)?.focus(); return null; });
  }, []);
  // Bảng nằm ngang dòng của nhóm, luôn trọn trong màn hình.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const row = nav.current?.querySelector(`[data-g="${open}"]`)?.getBoundingClientRect();
      const h = fly.current?.offsetHeight ?? 0;
      if (row) setTop(Math.max(8, Math.min(row.top - 8, window.innerHeight - h - 8)));
    };
    place();
    if (byKey.current) (fly.current?.querySelector<HTMLElement>('.is-active') ?? fly.current?.querySelector<HTMLElement>('[data-nav]'))?.focus();
    const out = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!fly.current?.contains(t) && !t.closest?.('[data-g]')) close(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(true); } };
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', out);
    document.addEventListener('keydown', key);
    return () => { window.removeEventListener('resize', place); document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', key); };
  }, [open, close]);

  const pin = (n: NavItem) => {
    setSaid(isPin(n) ? `Đã bỏ ghim ${n.label}.` : `Đã đưa ${n.label} lên Hay dùng.`);
    put((v) => togglePin(v, n.to));
  };
  const star = (n: NavItem) => {
    const on = isPin(n);
    const full = !on && pinned.length >= MAX_PINS;
    return (
      <button type="button" className="tc-nav__pin" aria-pressed={on} disabled={full} aria-label={`${on ? 'Bỏ ghim' : 'Ghim'} ${n.label}`}
        title={on ? 'Bỏ khỏi Hay dùng' : full ? `Hay dùng đã đủ ${MAX_PINS} mục` : 'Đưa lên Hay dùng'} onClick={() => pin(n)}><Icon name="star" size={17} /></button>
    );
  };
  const go = () => { setOpen(null); onGo(); };
  const row = (n: NavItem, big = false) => (
    <div key={n.to} className={cx('tc-nav__row', big && 'tc-nav__row--big')}>
      <NavRow n={n} active={here?.to === n.to} badge={badgeOf(n)} big={big} onGo={go} />
      {n.group ? star(n) : null}
    </div>
  );

  return (
    <nav ref={nav} className="tc-nav" aria-label="Điều hướng chính" onKeyDown={(e) => { moveFocus(e, nav.current); }}>
      {first.map((n) => row(n))}
      <h2 className="tc-nav__head">Hay dùng</h2>
      <div data-testid="nav-pins">
        {pinned.map((n) => row(n))}
        {!pinned.length ? <p className="tc-nav__hint">Mở một nhóm bên dưới, bấm ngôi sao để đưa mục hay dùng lên đây.</p> : null}
      </div>
      <h2 className="tc-nav__head">Tất cả mục</h2>
      {groups.map((g) => {
        const on = open === g.id;
        const inside = !!here && g.items.some((n) => n.to === here.to);
        // Mục đã ghim tự hiện số việc của nó, không đếm lại ở nhóm.
        const count = g.items.reduce((t, n) => t + (isPin(n) ? 0 : badgeOf(n)), 0);
        return (
          <button key={g.id} type="button" className={cx('tc-nav__link tc-nav__group', on && 'is-open', inside && !isPin(here!) && 'is-active')} aria-expanded={on} aria-controls={on ? 'tc-fly' : undefined}
            data-g={g.id} data-nav="" data-tip={g.label} data-testid={`nav-g-${g.id}`}
            onKeyDown={(e) => { if (e.key === 'ArrowRight' && !on) { e.preventDefault(); byKey.current = true; setOpen(g.id); } }}
            onClick={(e) => { byKey.current = e.detail === 0; setOpen(on ? null : g.id); }}>
            <span className="tc-nav__ico" aria-hidden="true"><Icon name={groupIcon(g.id)} size={19} /></span>
            <span className="tc-nav__text"><span>{g.label}</span></span>
            {count ? <b className="tc-nav__badge" aria-label={`${count} việc cần làm`}>{n99(count)}</b> : null}
            <Icon name="chevron" size={15} className="tc-nav__chev" />
          </button>
        );
      })}
      {sug ? (
        <div className="tc-nav__sug" data-testid="nav-suggest">
          <p>Thầy/cô hay mở <b>{sug.label}</b>. Đưa lên Hay dùng?</p>
          <button type="button" className="is-main" onClick={() => pin(sug)}>Đưa lên</button>
          <button type="button" onClick={() => put((v) => ({ ...v, no: [...v.no, sug.to] }))}>Không cần</button>
        </div>
      ) : null}
      {cur ? (
        <div ref={fly} id="tc-fly" className="tc-fly" role="group" aria-label={cur.label} style={{ ['--fly-top' as string]: `${top}px` }} data-testid="nav-fly"
          onKeyDown={(e) => { if (!moveFocus(e, fly.current) && e.key === 'ArrowLeft') { e.preventDefault(); close(true); } }}>
          <header>
            <button type="button" className="tc-fly__back" onClick={() => close(true)} aria-label="Quay lại thanh bên"><Icon name="back" size={20} /></button>
            <h2>{cur.label}</h2>
            <button type="button" className="tc-fly__x" onClick={() => close(true)} aria-label="Đóng bảng"><Icon name="close" size={18} /></button>
          </header>
          <div className="tc-fly__list">{cur.items.map((n) => row(n, true))}</div>
          {use.own ? null : <p className="tc-fly__tip"><Icon name="star" size={15} /> Bấm ngôi sao để đưa mục lên Hay dùng.</p>}
        </div>
      ) : null}
      <span className="k-sr-only" aria-live="polite">{said}</span>
    </nav>
  );
}
