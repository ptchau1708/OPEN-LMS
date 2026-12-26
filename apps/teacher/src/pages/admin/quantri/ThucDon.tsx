/** Giao diện → Thực đơn giáo viên (thanh bên) và Trang nhà học sinh (thanh dưới, ô ở góc lớp): đổi tên, xếp lại, ẩn, thêm mục. */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { arrangeMenu, SITE_ICONS, SITE_LIMITS, siteUrlOk, uid, type SiteIcon, type SiteLink, type SiteMenuGv, type SiteMenuHs, type SiteMenuItem } from '@openedu/contracts';
import { useCurrentUser } from '@openedu/data';
import { Icon, type IconName } from '@openedu/ui';
import { Btn } from '../../../components/common';
import { cx } from '../../../lib/format';
import { C, NAV, NAV_GROUPS, navKeep, tint } from '../../../lib/nav';
import { useDraftState } from '../../../lib/useDraftState';
import { SaveBar } from './chung';
import type { TabProps } from './GiaoDien';

/** Một dòng đang sửa: mục có sẵn (`base` = tên gốc) hoặc mục tự thêm (`url`). */
interface Row { id: string; base: string; label: string; hidden: boolean; icon: IconName; color: string; group: string; keep?: boolean; url?: string }
interface Group { id: string; base: string; label: string }

const move = <T,>(l: T[], i: number, by: number): T[] => { const o = [...l]; const j = i + by; if (j < 0 || j >= o.length) return l; [o[i], o[j]] = [o[j]!, o[i]!]; return o; };
const ruleOf = (r: Row, group?: string): SiteMenuItem => ({ id: r.id, ...(!r.url && r.label.trim() && r.label.trim() !== r.base ? { label: r.label.trim() } : {}), ...(r.hidden ? { hidden: true } : {}), ...(group ? { group } : {}) });
const linkOf = (r: Row): SiteLink => ({ id: r.id, label: r.label.trim(), url: r.url!.trim(), icon: r.icon as SiteIcon, ...(r.group ? { group: r.group } : {}), ...(r.hidden ? { hidden: true } : {}) });
const problemOf = (rows: Row[]): string | null =>
  rows.some((r) => r.url !== undefined && !r.label.trim()) ? 'Có mục tự thêm chưa đặt tên.' : rows.some((r) => r.url !== undefined && !siteUrlOk(r.url.trim())) ? 'Địa chỉ phải bắt đầu bằng https:// (hoặc / nếu là trang trong app).' : null;

function MenuRow({ r, first, last, groups, onSet, onMove, onDrop }: { r: Row; first: boolean; last: boolean; groups?: Group[]; onSet: (p: Partial<Row>) => void; onMove: (by: number) => void; onDrop?: () => void }) {
  const name = r.label || r.base || 'mục mới';
  return (
    <li className={cx('qt-mrow', r.hidden && 'is-off')} data-testid={`mn-${r.id}`}>
      <span className="qt-mrow__ico" style={{ background: tint(r.color, 0.16), color: r.color } as CSSProperties} aria-hidden="true"><Icon name={r.icon} size={18} /></span>
      <div className="qt-mrow__main">
        <input className="tc-input tc-input--sm" value={r.label} maxLength={SITE_LIMITS.label} placeholder={r.base || 'Tên mục'} aria-label={`Tên mục ${r.base || 'tự thêm'}`} onChange={(e) => onSet({ label: e.target.value })} data-testid="mn-label" />
        {r.url !== undefined ? <>
          <input className="tc-input tc-input--sm" value={r.url} placeholder="https://… hoặc /trang-trong-app" aria-label="Địa chỉ" onChange={(e) => onSet({ url: e.target.value })} data-testid="mn-url" />
          <span className="qt-icons" role="group" aria-label="Biểu tượng">{SITE_ICONS.map((i) => <button key={i} type="button" aria-label={`Biểu tượng ${i}`} aria-pressed={i === r.icon} onClick={() => onSet({ icon: i })}><Icon name={i} size={16} /></button>)}</span>
        </> : r.label.trim() && r.label.trim() !== r.base ? <span className="tc-small tc-muted">Tên gốc: {r.base}</span> : null}
        {groups && !r.keep ? <select className="tc-input tc-input--sm" value={r.group} aria-label={`Nhóm của ${name}`} onChange={(e) => onSet({ group: e.target.value })}>{groups.map((g) => <option key={g.id} value={g.id}>{g.label || g.base || 'Nhóm mới'}</option>)}</select> : null}
      </div>
      <span className="qt-mrow__acts">
        <Btn size="sm" kind="ghost" aria-label={`Đưa ${name} lên`} title="Lên" disabled={first} onClick={() => onMove(-1)}><Icon name="chevron" size={16} className="qt-up" /></Btn>
        <Btn size="sm" kind="ghost" aria-label={`Đưa ${name} xuống`} title="Xuống" disabled={last} onClick={() => onMove(1)}><Icon name="chevron" size={16} className="qt-down" /></Btn>
        {onDrop ? <Btn size="sm" icon="trash" aria-label={`Bỏ ${name}`} title="Bỏ" onClick={onDrop} /> : null}
        {r.keep ? <span className="tc-small tc-muted qt-keep">Luôn hiện</span> : <Btn size="sm" aria-pressed={r.hidden} onClick={() => onSet({ hidden: !r.hidden })} data-testid="mn-hide">{r.hidden ? 'Hiện lại' : 'Ẩn'}</Btn>}
      </span>
    </li>
  );
}
function Rows({ rows, all, groups, setAll }: { rows: Row[]; all: Row[]; groups?: Group[]; setAll: (r: Row[]) => void }) {
  return (
    <ul className="qt-menu">
      {rows.map((r, i) => (
        <MenuRow key={r.id} r={r} first={i === 0} last={i === rows.length - 1} groups={groups}
          onSet={(p) => setAll(all.map((x) => (x.id === r.id ? { ...x, ...p } : x)))}
          onDrop={r.url !== undefined ? () => setAll(all.filter((x) => x.id !== r.id)) : undefined}
          // Đổi chỗ với mục liền kề đang thấy (cùng nhóm), giữ nguyên chỗ của các mục khác.
          onMove={(by) => { const o = rows[i + by]; if (o) setAll(all.map((x) => (x.id === r.id ? o : x.id === o.id ? r : x))); }} />
      ))}
    </ul>
  );
}

/* ---------- giáo viên ---------- */
interface GvForm { groups: Group[]; rows: Row[] }
/** Lưu xong phần nhập được lấy lại từ đầu: nhớ nhóm nào đang mở. */
let lastOpen: string[] = [];
function gvForm(m: SiteMenuGv | undefined): GvForm {
  const own = (m?.groups ?? []).filter((g) => !NAV_GROUPS.some((x) => x.id === g.id));
  const groups = arrangeMenu([...NAV_GROUPS.map((g) => ({ ...g, base: g.label })), ...own.map((g) => ({ id: g.id, label: g.label ?? '', base: '' }))], m?.groups).map(({ id, label, base }) => ({ id: id as string, label, base }));
  const rule = new Map((m?.items ?? []).map((i) => [i.id, i.group]));
  const base: Row[] = [
    ...NAV.filter((n) => n.to !== '/').map((n) => ({ id: n.to, base: n.label, label: n.label, hidden: false, icon: n.icon, color: n.color, group: n.group ?? 'day', keep: navKeep(n.to) })),
    ...(m?.links ?? []).map((l) => ({ id: l.id, base: '', label: l.label, hidden: !!l.hidden, icon: (l.icon ?? 'star') as IconName, color: C.slate as string, group: l.group ?? 'day', url: l.url })),
  ];
  const rows = arrangeMenu(base, m?.items, navKeep).map((r) => ({ ...r, hidden: r.hidden || !!m?.links?.find((l) => l.id === r.id)?.hidden, group: r.keep ? r.group : rule.get(r.id) ?? r.group }));
  return { groups, rows };
}
function gvValue(f: GvForm): SiteMenuGv {
  const from = new Map(NAV.map((n) => [n.to, n.group]));
  return {
    groups: f.groups.map((g) => ({ id: g.id, ...(g.label.trim() && g.label.trim() !== g.base ? { label: g.label.trim() } : {}) })),
    items: f.rows.map((r) => ruleOf(r, r.url === undefined && !r.keep && from.get(r.id) !== r.group ? r.group : undefined)),
    links: f.rows.filter((r) => r.url !== undefined).map(linkOf),
  };
}

export function MenuGv({ value, act, save }: TabProps<'menuGv'>) {
  const me = useCurrentUser().data?.id ?? '';
  const [f, setF, draft] = useDraftState<GvForm>(`qt-menu-gv:${me}`, () => gvForm(value), { strict: true });
  const out = gvValue(f);
  const dirty = JSON.stringify(out) !== JSON.stringify(gvValue(gvForm(value)));
  const links = f.rows.filter((r) => r.url !== undefined).length;
  const problem = problemOf(f.rows) ?? (f.groups.some((g) => !g.base && !g.label.trim()) ? 'Có nhóm mới chưa đặt tên.' : null);
  const [open, setOpen] = useState(lastOpen);
  useEffect(() => { lastOpen = open; }, [open]);
  const go = async (x: SiteMenuGv | null) => { if (await save('menuGv', x)) draft.clear(); };
  const setRows = (rows: Row[]) => setF((o) => ({ ...o, rows }));
  const setG = (id: string, p: Partial<Group>) => setF((o) => ({ ...o, groups: o.groups.map((g) => (g.id === id ? { ...g, ...p } : g)) }));
  return (
    <section className="tc-card tc-stack" data-testid="menu-gv">
      {f.groups.map((g, i) => {
        const rows = f.rows.filter((r) => r.group === g.id);
        const on = open.includes(g.id);
        const off = rows.filter((r) => r.hidden).length;
        return (
          <fieldset key={g.id} className={cx('qt-group', !on && 'is-shut')}>
            <legend className="tc-row">
              <input className="tc-input tc-input--sm qt-group__name" value={g.label} maxLength={SITE_LIMITS.label} placeholder={g.base || 'Tên nhóm'} aria-label={`Tên nhóm ${g.base || 'mới'}`} onChange={(e) => setG(g.id, { label: e.target.value })} />
              <Btn size="sm" kind="ghost" aria-label={`Đưa nhóm ${g.label} lên`} title="Lên" disabled={i === 0} onClick={() => setF((o) => ({ ...o, groups: move(o.groups, i, -1) }))}><Icon name="chevron" size={16} className="qt-up" /></Btn>
              <Btn size="sm" kind="ghost" aria-label={`Đưa nhóm ${g.label} xuống`} title="Xuống" disabled={i === f.groups.length - 1} onClick={() => setF((o) => ({ ...o, groups: move(o.groups, i, 1) }))}><Icon name="chevron" size={16} className="qt-down" /></Btn>
              {!g.base && !rows.length ? <Btn size="sm" icon="trash" aria-label="Bỏ nhóm" onClick={() => setF((o) => ({ ...o, groups: o.groups.filter((x) => x.id !== g.id) }))} /> : null}
              <Btn size="sm" className="qt-fold" aria-expanded={on} onClick={() => setOpen((o) => (on ? o.filter((x) => x !== g.id) : [...o, g.id]))} data-testid={`mn-open-${g.id}`}><Icon name="chevron" size={14} />{rows.length} mục{off ? `, ẩn ${off}` : ''}</Btn>
            </legend>
            {on ? <>
            {rows.length ? <Rows rows={rows} all={f.rows} groups={f.groups.filter((x) => x.id !== 'quan-tri' || g.id === 'quan-tri')} setAll={setRows} /> : <p className="tc-small tc-muted">Nhóm trống thì không hiện trên thanh bên.</p>}
            {g.id === 'quan-tri' ? null : <Btn size="sm" icon="plus" disabled={links >= SITE_LIMITS.links} onClick={() => setRows([...f.rows, { id: uid('lk'), base: '', label: '', hidden: false, icon: 'star', color: C.slate, group: g.id, url: '' }])} data-testid={`mn-add-${g.id}`}>Thêm mục</Btn>}
            </> : null}
          </fieldset>
        );
      })}
      <div><Btn icon="plus" disabled={f.groups.length >= 12} onClick={() => { const id = uid('nhom'); setF((o) => ({ ...o, groups: [...o.groups, { id, base: '', label: '' }] })); setOpen((o) => [...o, id]); }}>Thêm nhóm</Btn></div>
      <SaveBar act={act} dirty={dirty} saved={!!value} problem={dirty ? problem : null} draft={draft} onSave={() => void go(out)} onReset={() => void go(null)} />
    </section>
  );
}

/* ---------- học sinh ---------- */
const HS_TABS: Row[] = [
  { id: 'home', base: 'Nhà', icon: 'home', color: C.sky, keep: true }, { id: 'learn', base: 'Học', icon: 'map', color: C.teal }, { id: 'play', base: 'Chơi', icon: 'trophy', color: C.orange },
  { id: 'gift', base: 'Quà', icon: 'gift', color: C.indigo }, { id: 'me', base: 'Tôi', icon: 'user', color: C.slate, keep: true },
].map((x) => ({ ...x, label: x.base, hidden: false, group: '' }) as Row);
const HS_TILES: Row[] = [
  { id: 'on-thi', base: 'Ôn thi', icon: 'scroll', color: C.slate }, { id: 'vuon-lop', base: 'Vườn lớp em', icon: 'sprout', color: C.green }, { id: 'thao-luan', base: 'Thảo luận', icon: 'team', color: C.sky },
  { id: 'nop-bai', base: 'Nộp bài', icon: 'upload', color: C.orange }, { id: 'ung-dung', base: 'Ứng dụng học', icon: 'puzzle', color: C.teal },
].map((x) => ({ ...x, label: x.base, hidden: false, group: '' }) as Row);
interface HsForm { tabs: Row[]; tiles: Row[] }
function hsForm(m: SiteMenuHs | undefined): HsForm {
  const links = (m?.links ?? []).map((l): Row => ({ id: l.id, base: '', label: l.label, hidden: !!l.hidden, icon: l.icon ?? 'star', color: C.sky, group: '', url: l.url }));
  return { tabs: arrangeMenu(HS_TABS, m?.tabs, (id) => id === 'home' || id === 'me'), tiles: arrangeMenu([...HS_TILES, ...links], m?.tiles).map((r) => ({ ...r, hidden: r.hidden || !!links.find((l) => l.id === r.id)?.hidden })) };
}
const hsValue = (f: HsForm): SiteMenuHs => ({ tabs: f.tabs.map((r) => ruleOf(r)), tiles: f.tiles.map((r) => ruleOf(r)), links: f.tiles.filter((r) => r.url !== undefined).map(linkOf) });

function Part({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return <fieldset className="qt-group"><legend><b>{title}</b></legend><p className="tc-small tc-muted qt-tight">{note}</p>{children}</fieldset>;
}
export function MenuHs({ value, act, save }: TabProps<'menuHs'>) {
  const me = useCurrentUser().data?.id ?? '';
  const [f, setF, draft] = useDraftState<HsForm>(`qt-menu-hs:${me}`, () => hsForm(value), { strict: true });
  const out = hsValue(f);
  const dirty = JSON.stringify(out) !== JSON.stringify(hsValue(hsForm(value)));
  const go = async (x: SiteMenuHs | null) => { if (await save('menuHs', x)) draft.clear(); };
  return (
    <section className="tc-card tc-stack" data-testid="menu-hs">
      <Part title="Thanh dưới" note="Nhà và Tôi luôn hiện để em không bị kẹt."><Rows rows={f.tabs} all={f.tabs} setAll={(tabs) => setF((o) => ({ ...o, tabs }))} /></Part>
      <Part title="Ô ở góc lớp" note="Ô Nộp bài, Ứng dụng học tự hiện khi lớp có hộp nộp bài, có ứng dụng.">
        <Rows rows={f.tiles} all={f.tiles} setAll={(tiles) => setF((o) => ({ ...o, tiles }))} />
        <Btn size="sm" icon="plus" disabled={f.tiles.length - HS_TILES.length >= SITE_LIMITS.links} onClick={() => setF((o) => ({ ...o, tiles: [...o.tiles, { id: uid('lk'), base: '', label: '', hidden: false, icon: 'star', color: C.sky, group: '', url: '' }] }))} data-testid="mn-add-hs">Thêm ô</Btn>
      </Part>
      <SaveBar act={act} dirty={dirty} saved={!!value} problem={dirty ? problemOf(f.tiles) : null} draft={draft} onSave={() => void go(out)} onReset={() => void go(null)} />
    </section>
  );
}
