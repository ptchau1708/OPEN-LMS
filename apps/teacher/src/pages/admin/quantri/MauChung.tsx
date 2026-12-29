/** Quản trị → Mẫu dùng chung: hành vi thi đua, mẫu tin phụ huynh, câu nhận xét khi chấm bài của cả trường (docs/QUAN_TRI.md). */
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { TT27_LEVEL_LABEL, uid, type SiteBehavior, type SiteComments, type SiteKey, type SiteParentTpl, type Site } from '@openedu/contracts';
import { DEFAULT_BEHAVIORS, useAdminDo, useCurrentUser, useSiteQuery, type AdminDo } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn, ErrorNote, Field, Loading, PageHead, Seg } from '../../../components/common';
import { DEFAULT_BANK } from '../../../lib/commentBank';
import { cx } from '../../../lib/format';
import { PARENT_TPL } from '../../../lib/parentTpl';
import { useDraftState } from '../../../lib/useDraftState';
import { ICONS_NEEDS, ICONS_POSITIVE, IconPick } from '../../assess/IconPick';
import { DoNote, SaveBar } from './chung';

type Tab = 'thi-dua' | 'phu-huynh' | 'nhan-xet';
const TABS: { id: Tab; label: string; sub: string }[] = [
  { id: 'thi-dua', label: 'Hành vi thi đua', sub: 'Danh sách khen, nhắc nhở ở trang Thi đua. Lớp nào thầy/cô đã tự sửa thì giữ danh sách riêng của lớp đó.' },
  { id: 'phu-huynh', label: 'Mẫu tin phụ huynh', sub: 'Các mẫu soạn sẵn khi gửi thông báo cho phụ huynh. Chỗ cần điền thì ghi dấu ba chấm.' },
  { id: 'nhan-xet', label: 'Câu nhận xét', sub: 'Câu gợi ý khi thầy/cô chấm bài viết. Ai đã tự sửa mẫu của mình thì vẫn dùng mẫu riêng.' },
];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const newId = (p: string) => `${p}-${uid('').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-10)}`;

export default function MauChung() {
  const [sp, setSp] = useSearchParams();
  const tab = TABS.find((t) => t.id === sp.get('the')) ?? TABS[0]!;
  const q = useSiteQuery();
  const act = useAdminDo();
  const me = useCurrentUser().data?.id ?? '';
  const save = <K extends SiteKey>(key: K, value: Site[K] | null) => act.run(value === null ? 'Đã về bản gốc.' : 'Đã lưu. Giáo viên thấy khi mở lại trang.', (s) => s.save(key, value));
  const ready = !!q.data && !q.isPlaceholderData;
  const s = q.data ?? {};
  const k = (x: unknown) => JSON.stringify(x ?? null);
  return (
    <div className="tc-page">
      <PageHead title="Mẫu dùng chung" sub={tab.sub} actions={<Seg<Tab> label="Loại mẫu" value={tab.id} onChange={(v) => { act.close(); setSp({ the: v }, { replace: true }); }} options={TABS.map((t) => ({ value: t.id, label: t.label }))} />} />
      <DoNote act={act} />
      {!ready && !q.error ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {ready ? (
        tab.id === 'thi-dua' ? <Behaviors key={k(s.behaviors)} me={me} value={s.behaviors} act={act} save={(v) => save('behaviors', v)} />
          : tab.id === 'phu-huynh' ? <ParentTpls key={k(s.parentTpl)} me={me} value={s.parentTpl} act={act} save={(v) => save('parentTpl', v)} />
            : <Comments key={k(s.comments)} me={me} value={s.comments} act={act} save={(v) => save('comments', v)} />
      ) : null}
    </div>
  );
}
interface PartProps<T> { me: string; value: T | undefined; act: AdminDo; save: (v: T | null) => Promise<boolean> }

/* ======================= hành vi thi đua ======================= */
function Behaviors({ me, value, act, save }: PartProps<SiteBehavior[]>) {
  const was: SiteBehavior[] = value ?? DEFAULT_BEHAVIORS;
  const [rows, setRows, draft] = useDraftState<SiteBehavior[]>(`qt-thi-dua:${me}`, () => was.map((b) => ({ ...b })), { strict: true });
  const set = (id: string, p: Partial<SiteBehavior>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const problem = !rows.length ? 'Cần ít nhất một hành vi.' : rows.length > 40 ? 'Đặt tối đa 40 hành vi.' : rows.some((r) => !r.label.trim()) ? 'Có hành vi chưa ghi tên.' : rows.some((r) => !r.icon.trim()) ? 'Có hành vi chưa chọn biểu tượng.' : null;
  const go = async () => { if (await save(rows.map((r) => ({ id: r.id, label: r.label.trim(), points: r.points, icon: r.icon.trim(), kind: r.points > 0 ? 'positive' : 'needs-work' })))) draft.clear(); };
  const group = (good: boolean) => {
    const list = rows.filter((r) => r.points > 0 === good);
    return (
      <section className={cx('tc-bhgroup', good ? 'tc-bhgroup--pos' : 'tc-bhgroup--neg')} data-testid={good ? 'mau-khen' : 'mau-nhac'}>
        <h2 className="tc-bhgroup__h">{good ? 'Hành vi tích cực (cộng điểm)' : 'Điều cần cố gắng (trừ điểm)'} <span className="tc-muted tc-small">{list.length}</span></h2>
        <ul className="tc-bheditor">
          {list.map((r) => (
            <li key={r.id}>
              <IconPick value={r.icon} options={good ? ICONS_POSITIVE : ICONS_NEEDS} onChange={(icon) => set(r.id, { icon })} />
              <input className="tc-input tc-input--sm tc-grow" maxLength={60} aria-label="Tên hành vi" placeholder={good ? 'vd: Giúp đỡ bạn' : 'vd: Quên đồ dùng học tập'} value={r.label} onChange={(e) => set(r.id, { label: e.target.value })} />
              <select className="tc-input tc-input--sm" aria-label={`Điểm của ${r.label || 'hành vi mới'}`} value={r.points} onChange={(e) => set(r.id, { points: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={good ? n : -n}>{good ? `+${n}` : `−${n}`}</option>)}
              </select>
              <Btn size="sm" kind="ghost" icon="trash" aria-label={`Bỏ ${r.label || 'hành vi mới'}`} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))} />
            </li>
          ))}
        </ul>
        <Btn size="sm" icon="plus" onClick={() => setRows((l) => [...l, { id: newId('bh'), label: '', points: good ? 1 : -1, icon: good ? '⭐' : '⚠️', kind: good ? 'positive' : 'needs-work' }])} data-testid={good ? 'mau-them-khen' : 'mau-them-nhac'}>{good ? 'Thêm hành vi tích cực' : 'Thêm điều cần cố gắng'}</Btn>
      </section>
    );
  };
  return (
    <section className="tc-card tc-stack">
      <p className="tc-small tc-muted qt-tight">Mỗi điểm cộng là một sao cho học sinh. Bỏ một hành vi thì điểm đã ghi trước đây vẫn giữ. Muốn một lớp đang có danh sách riêng dùng danh sách này: vào Thi đua của lớp, bấm “Sửa danh sách hành vi” rồi bấm “Dùng danh sách của trường”.</p>
      <div className="tc-bhgroups">{group(true)}{group(false)}</div>
      <SaveBar act={act} dirty={!same(rows, was)} saved={!!value} problem={problem} draft={draft} onSave={() => void go()} onReset={() => void save(null).then((ok) => { if (ok) draft.clear(); })} />
    </section>
  );
}

/* ======================= mẫu tin phụ huynh ======================= */
function ParentTpls({ me, value, act, save }: PartProps<SiteParentTpl[]>) {
  const was = value ?? PARENT_TPL;
  const [rows, setRows, draft] = useDraftState<SiteParentTpl[]>(`qt-mau-tin:${me}`, () => was.map((t) => ({ ...t })), { strict: true });
  const [open, setOpen] = useState<string | null>(null);
  const set = (id: string, p: Partial<SiteParentTpl>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const move = (i: number, d: number) => setRows((l) => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x!); return n; });
  const problem = !rows.length ? 'Cần ít nhất một mẫu.' : rows.length > 40 ? 'Đặt tối đa 40 mẫu.' : rows.some((r) => !r.label.trim() || !r.title.trim()) ? 'Có mẫu thiếu tên hoặc tiêu đề.' : null;
  const go = async () => { if (await save(rows.map((r) => ({ id: r.id, label: r.label.trim(), title: r.title.trim(), body: r.body.trim(), ...(r.ack ? { ack: true } : {}), ...(r.one ? { one: true } : {}) })))) draft.clear(); };
  return (
    <section className="tc-card tc-stack">
      <ul className="qt-tpl">
        {rows.map((r, i) => (
          <li key={r.id} data-testid="mau-tin">
            <div className="qt-tpl__head">
              <button type="button" className="qt-tpl__open" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}><b>{r.label || 'Mẫu mới'}</b><span className="tc-small tc-muted">{r.title}</span></button>
              <Btn size="sm" kind="ghost" disabled={i === 0} aria-label={`Đưa ${r.label || 'mẫu mới'} lên`} title="Lên" onClick={() => move(i, -1)}><Icon name="chevron" size={16} className="qt-up" /></Btn>
              <Btn size="sm" kind="ghost" disabled={i === rows.length - 1} aria-label={`Đưa ${r.label || 'mẫu mới'} xuống`} title="Xuống" onClick={() => move(i, 1)}><Icon name="chevron" size={16} className="qt-down" /></Btn>
              <Btn size="sm" kind="ghost" icon="trash" aria-label={`Bỏ ${r.label || 'mẫu mới'}`} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))} />
            </div>
            {open === r.id ? (
              <div className="tc-stack qt-tpl__body">
                <Field label="Tên mẫu (chữ trên nút)"><input className="tc-input" maxLength={60} value={r.label} onChange={(e) => set(r.id, { label: e.target.value })} data-testid="mau-tin-ten" /></Field>
                <Field label="Tiêu đề tin"><input className="tc-input" maxLength={200} value={r.title} onChange={(e) => set(r.id, { title: e.target.value })} data-testid="mau-tin-tieu-de" /></Field>
                <Field label="Nội dung"><textarea className="tc-input" rows={5} maxLength={5000} value={r.body} onChange={(e) => set(r.id, { body: e.target.value })} /></Field>
                <label className="tc-check"><input type="checkbox" checked={!!r.ack} onChange={(e) => set(r.id, { ack: e.target.checked })} /> <span>Nhờ phụ huynh bấm xác nhận đã đọc</span></label>
                <label className="tc-check"><input type="checkbox" checked={!!r.one} onChange={(e) => set(r.id, { one: e.target.checked })} /> <span>Gửi riêng: mở sẵn phần chọn từng học sinh</span></label>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="tc-row"><Btn icon="plus" onClick={() => { const id = newId('mau'); setRows((l) => [...l, { id, label: '', title: '', body: '' }]); setOpen(id); }} data-testid="mau-tin-them">Thêm mẫu</Btn></div>
      <SaveBar act={act} dirty={!same(rows, was)} saved={!!value} problem={problem} draft={draft} onSave={() => void go()} onReset={() => void save(null).then((ok) => { if (ok) draft.clear(); })} />
    </section>
  );
}

/* ======================= câu nhận xét khi chấm bài ======================= */
const LEVELS = ['T', 'H', 'C'] as const;
const SIDES = [{ id: 'student', label: 'Cho học sinh' }, { id: 'parent', label: 'Cho phụ huynh' }] as const;
function Comments({ me, value, act, save }: PartProps<SiteComments>) {
  const was: SiteComments = value ?? DEFAULT_BANK;
  const [bank, setBank, draft] = useDraftState<SiteComments>(`qt-nhan-xet:${me}`, () => JSON.parse(JSON.stringify(was)) as SiteComments, { strict: true });
  const [level, setLevel] = useState<(typeof LEVELS)[number]>('T');
  const set = (side: 'student' | 'parent', list: string[]) => setBank((b) => ({ ...b, [level]: { ...b[level], [side]: list } }));
  const lists = LEVELS.flatMap((l) => SIDES.map((x) => ({ l, side: x, list: bank[l][x.id] })));
  const empty = lists.find((x) => !x.list.some((t) => t.trim()));
  const problem = empty ? `Mức “${TT27_LEVEL_LABEL[empty.l]}”, phần ${empty.side.label.toLowerCase()} cần ít nhất một câu.` : lists.some((x) => x.list.length > 30) ? 'Mỗi phần tối đa 30 câu.' : null;
  const go = async () => {
    const out = Object.fromEntries(LEVELS.map((l) => [l, Object.fromEntries(SIDES.map((x) => [x.id, bank[l][x.id].map((t) => t.trim()).filter(Boolean)]))])) as unknown as SiteComments;
    if (await save(out)) draft.clear();
  };
  return (
    <section className="tc-card tc-stack">
      <Seg label="Mức" value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l, label: TT27_LEVEL_LABEL[l] }))} />
      <div className="tc-grid2">
        {SIDES.map((x) => {
          const list = bank[level][x.id];
          return (
            <section key={x.id} className="tc-bankcol" data-testid={`nx-${x.id}`}>
              <h2 className="tc-h3">{x.label} <span className="tc-muted tc-small">{list.length}</span></h2>
              <ol className="tc-banklist">
                {list.map((t, i) => (
                  <li key={i}>
                    <textarea className="tc-input tc-input--sm" rows={2} maxLength={500} aria-label={`${x.label}, câu ${i + 1}`} value={t} onChange={(e) => set(x.id, list.map((y, j) => (j === i ? e.target.value : y)))} />
                    <span className="tc-col">
                      <Btn size="sm" kind="ghost" icon="star" disabled={i === 0} title="Đưa lên đầu" aria-label={`Đưa câu ${i + 1} lên đầu`} onClick={() => set(x.id, [t, ...list.filter((_, j) => j !== i)])} />
                      <Btn size="sm" kind="ghost" icon="trash" aria-label={`Bỏ câu ${i + 1}`} onClick={() => set(x.id, list.filter((_, j) => j !== i))} />
                    </span>
                  </li>
                ))}
              </ol>
              <Btn size="sm" icon="plus" onClick={() => set(x.id, [...list, ''])} data-testid={`nx-them-${x.id}`}>Thêm câu</Btn>
            </section>
          );
        })}
      </div>
      <p className="tc-small tc-muted qt-tight">Câu đầu tiên dùng khi thầy/cô để trống ô nhận xét. Câu nhận xét theo từng môn ở <Link to="/tt27">Nhận xét TT27</Link>: thêm câu vào ngân hàng nhận xét rồi bật Chia sẻ thì cả trường dùng được.</p>
      <SaveBar act={act} dirty={!same(bank, was)} saved={!!value} problem={problem} draft={draft} onSave={() => void go()} onReset={() => void save(null).then((ok) => { if (ok) draft.clear(); })} />
    </section>
  );
}
