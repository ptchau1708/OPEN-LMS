/** Quản trị → Nội dung toàn trường: tìm, sửa nhanh, chia sẻ, đổi người phụ trách, xoá (vào thùng rác) mọi thứ thầy cô đã soạn (docs/QUAN_TRI.md). */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CONTENT_KIND_BY_ID, CONTENT_KINDS, SUBJECTS, type ContentField, type ContentKind, type ContentPatch, type ContentRow, type SchoolUser, type SubjectId } from '@openedu/contracts';
import { useAdminContent, useAdminDo, useAdminOverview, useClasses, useContentImpact, useSchoolUsers, type AdminDo } from '@openedu/data';
import { Btn, DateInput, Dialog, Empty, ErrorNote, Field, Loading, PageHead } from '../../../components/common';
import { SubjectOptions } from '../../../components/SubjectOptions';
import { cx, fmtDateTime, relTime, toLocalInput } from '../../../lib/format';
import { DoNote, openPath } from './chung';

const PAGE = 30;
const byName = (a: SchoolUser, b: SchoolUser) => a.name.localeCompare(b.name, 'vi');

export default function NoiDung() {
  const [sp, setSp] = useSearchParams();
  const want = sp.get('loai') as ContentKind | null;
  const kind: ContentKind = want && CONTENT_KIND_BY_ID[want] ? want : 'bai-giang';
  const info = CONTENT_KIND_BY_ID[kind];
  const counts = useAdminOverview().data?.counts;
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState('');
  const [classId, setClassId] = useState('');
  const [grade, setGrade] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<string[]>([]);
  const [edit, setEdit] = useState<ContentRow | null>(null);
  const [del, setDel] = useState<ContentRow[] | null>(null);
  const [give, setGive] = useState('');
  const act = useAdminDo();
  useEffect(() => { const t = window.setTimeout(() => setQ(text.trim()), 300); return () => window.clearTimeout(t); }, [text]);
  useEffect(() => { setLimit(PAGE); setPicked([]); }, [kind, q, owner, classId, grade]);
  const list = useAdminContent({ kind, q, owner, classId: info.byClass ? classId : '', grade: grade || undefined, limit });
  const users = useSchoolUsers();
  const staff = useMemo(() => (users.data ?? []).filter((u) => (u.role === 'teacher' || u.role === 'admin') && !u.locked).sort(byName), [users.data]);
  const classes = [...(useClasses().data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const pickedRows = rows.filter((r) => picked.includes(r.id));
  const canShare = info.fields.some((f) => f.id === 'shared');
  const save = (said: string, ids: string[], patch: ContentPatch) => act.run(said, (s) => s.saveContent(kind, ids, patch));
  const n = pickedRows.length;
  const ids = pickedRows.map((r) => r.id);
  const filtered = !!(q || owner || grade || (info.byClass && classId));
  const all = rows.length > 0 && n === rows.length;

  return (
    <div className="tc-page">
      <PageHead title="Nội dung toàn trường" sub="Mọi thứ thầy cô đã soạn, đã giao. Sửa nhanh ở đây, hoặc mở trang soạn để sửa đầy đủ." />
      <DoNote act={act} />
      <section className="tc-card tc-card--flush">
        <header className="ad-bar qt-filter">
          <select className="tc-input" aria-label="Loại nội dung" value={kind} onChange={(e) => setSp({ loai: e.target.value }, { replace: true })} data-testid="nd-kind">
            {CONTENT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}{counts?.[k.id] !== undefined ? ` (${counts[k.id]})` : ''}</option>)}
          </select>
          <input type="search" className="tc-input" placeholder="Tìm theo tên, người soạn, lớp" aria-label="Tìm" value={text} onChange={(e) => setText(e.target.value)} data-testid="nd-search" />
          <select className="tc-input" aria-label="Người phụ trách" value={owner} onChange={(e) => setOwner(e.target.value)} data-testid="nd-owner">
            <option value="">Mọi thầy cô</option>
            <option value="-">Không có người phụ trách</option>
            {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          {info.byClass ? (
            <select className="tc-input" aria-label="Lớp" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">Mọi lớp</option>
              {classes.map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}
            </select>
          ) : (
            <select className="tc-input" aria-label="Khối" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
              <option value={0}>Mọi khối</option>
              {[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Khối {g}</option>)}
            </select>
          )}
        </header>
        {n ? (
          <div className="ad-movebar qt-bulk" role="group" aria-label="Làm với các mục đã chọn" data-testid="nd-bulk">
            <b>Đã chọn {n}</b>
            {canShare ? <>
              <Btn size="sm" icon="team" disabled={act.busy} onClick={() => void save(`Đã chia sẻ ${n} ${info.unit}.`, ids, { shared: true })}>Chia sẻ</Btn>
              <Btn size="sm" icon="lock" disabled={act.busy} onClick={() => void save(`Đã để riêng ${n} ${info.unit}.`, ids, { shared: false })}>Để riêng</Btn>
            </> : null}
            <select className="tc-input tc-input--sm" aria-label="Giao cho" value={give} onChange={(e) => setGive(e.target.value)} data-testid="nd-give">
              <option value="">Giao cho thầy cô…</option>
              {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            {give ? <Btn size="sm" kind="primary" disabled={act.busy} onClick={() => void save(`Đã giao ${n} ${info.unit} cho ${staff.find((u) => u.id === give)?.name ?? ''}.`, ids, { owner: give }).then(() => setGive(''))} data-testid="nd-give-go">Đổi</Btn> : null}
            <Btn size="sm" kind="danger" icon="trash" disabled={act.busy} onClick={() => setDel(pickedRows)} data-testid="nd-bulk-del">Xoá</Btn>
            <Btn size="sm" kind="ghost" onClick={() => setPicked([])}>Bỏ chọn</Btn>
          </div>
        ) : null}
        {list.error ? <div className="ad-pad"><ErrorNote error={list.error} onRetry={() => void list.refetch()} /></div> : null}
        {list.isPending ? <Loading /> : null}
        {list.data && !rows.length ? <Empty icon="search" title={filtered ? 'Không tìm thấy mục nào' : `Chưa có ${info.unit} nào`} /> : null}
        {rows.length ? (
          <table className="tc-table ad-users qt-items" data-testid="nd-table">
            <thead><tr>
              <th className="ad-pick"><input type="checkbox" aria-label="Chọn hết các mục đang hiện" checked={all} onChange={() => setPicked(all ? [] : rows.map((r) => r.id))} /></th>
              <th>Tên</th><th>Người phụ trách</th><th>Sửa lần cuối</th><th />
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const where = [r.className ? `Lớp ${r.className}` : r.grade ? `Khối ${r.grade}` : '', r.subject ? SUBJECTS[r.subject as SubjectId]?.name ?? '' : ''].filter(Boolean).join(' · ');
                const on = picked.includes(r.id);
                return (
                  <tr key={r.id} className={cx(on && 'is-picked')} data-testid="nd-row">
                    <td className="ad-pick"><input type="checkbox" aria-label={`Chọn ${r.title}`} checked={on} onChange={() => setPicked((p) => (on ? p.filter((x) => x !== r.id) : [...p, r.id]))} /></td>
                    <td className="qt-items__name"><button type="button" className="qt-namebtn" onClick={() => setEdit(r)}>{r.title || '(chưa có tên)'}</button>
                      <span className="ad-sub">{where}{r.fields.shared === true ? <span className="tc-chip tc-chip--ok">Đã chia sẻ</span> : null}{r.fields.status === 'draft' ? <span className="tc-chip">Bản nháp</span> : null}{r.fields.archived === true ? <span className="tc-chip">Đã cất</span> : null}</span></td>
                    <td>{r.ownerName ?? <span className="tc-muted">{r.owner ? 'Tài khoản đã xoá' : 'Không có'}</span>}</td>
                    <td className="tc-muted">{r.at ? <span title={fmtDateTime(r.at)}>{relTime(r.at)}</span> : ''}</td>
                    <td className="ad-actions"><Btn size="sm" icon="pencil" onClick={() => setEdit(r)} data-testid="nd-edit">Sửa</Btn><Btn size="sm" icon="trash" aria-label={`Xoá ${r.title}`} title="Xoá" onClick={() => setDel([r])} data-testid="nd-del" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
        {rows.length ? <p className="tc-small tc-muted qt-foot">Đang hiện {rows.length} trên {total} {info.unit}. {rows.length < total ? (limit < 100 ? <Btn size="sm" onClick={() => setLimit(100)} data-testid="nd-more">Xem thêm</Btn> : 'Gõ tên hoặc chọn thầy cô để thu hẹp.') : null}</p> : null}
      </section>
      {edit ? <EditDialog key={edit.id} kind={kind} row={edit} staff={staff} act={act} onClose={() => setEdit(null)} onDelete={() => { setDel([edit]); setEdit(null); }} /> : null}
      {del ? <DeleteDialog kind={kind} rows={del} act={act} onClose={() => setDel(null)} onDone={() => { setDel(null); setPicked([]); }} /> : null}
    </div>
  );
}

/* ---------- sửa nhanh ---------- */
function toForm(f: ContentField, v: unknown): string | boolean {
  if (f.type === 'co') return v === true;
  if ((f.type === 'gio' || f.type === 'gio?') && typeof v === 'string' && v) return toLocalInput(new Date(v));
  return v === null || v === undefined ? '' : String(v);
}
function fromForm(f: ContentField, v: string | boolean): unknown {
  if (f.type === 'co') return v === true;
  const s = String(v);
  if (f.type === 'gio' || f.type === 'gio?') return s ? new Date(s).toISOString() : null;
  if (f.type === 'so' || f.type === 'khoi') return s === '' ? null : Number(s);
  return s === '' ? null : s;
}

function EditDialog({ kind, row, staff, act, onClose, onDelete }: { kind: ContentKind; row: ContentRow; staff: SchoolUser[]; act: AdminDo; onClose: () => void; onDelete: () => void }) {
  const info = CONTENT_KIND_BY_ID[kind];
  const [first] = useState(() => Object.fromEntries(info.fields.map((f) => [f.id, toForm(f, row.fields[f.id])])) as Record<string, string | boolean>);
  const [v, setV] = useState(first);
  const [owner, setOwner] = useState(row.owner ?? '');
  const changed = info.fields.filter((f) => v[f.id] !== first[f.id]);
  const bad = info.fields.find((f) => (f.id === 'title' || f.id === 'text') && !String(v[f.id]).trim());
  const dirty = changed.length > 0 || owner !== (row.owner ?? '');
  const go = async () => {
    const patch: ContentPatch = Object.fromEntries(changed.map((f) => [f.id, fromForm(f, v[f.id]!)]));
    if (owner && owner !== row.owner) patch.owner = owner;
    if (await act.run('Đã lưu.', (s) => s.saveContent(kind, [row.id], patch))) onClose();
  };
  const set = (id: string, x: string | boolean) => setV((o) => ({ ...o, [id]: x }));
  return (
    <Dialog open onClose={onClose} title={`Sửa ${info.label.toLowerCase()}`} wide
      footer={<><Btn kind="danger" icon="trash" disabled={act.busy} onClick={onDelete}>Xoá</Btn><span className="tc-spacer" /><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={!dirty || !!bad || act.busy} onClick={() => void go()} data-testid="nd-save">{act.busy ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={act.error} />
        <p className="tc-row tc-wrap">{kind === 'cau-hoi' ? <b className="qt-break">{row.title}</b> : null}<Link to={openPath(kind, row.id)} className="tc-btn tc-btn--sm" data-testid="nd-open">Mở trang soạn</Link></p>
        <div className="qt-form">
          {info.fields.map((f) => {
            const x = v[f.id]!;
            if (f.type === 'co') return <label key={f.id} className="tc-check"><input type="checkbox" checked={x === true} onChange={(e) => set(f.id, e.target.checked)} /> <span>{f.label}</span></label>;
            const str = String(x);
            const common = { className: 'tc-input', value: str, 'data-testid': `nd-f-${f.id}` };
            return (
              <div key={f.id} className={cx(f.type === 'doan' || f.type === 'chu' ? 'qt-form__full' : '')}>
                <Field label={f.label}>
                  {f.type === 'doan' ? <textarea {...common} rows={Math.min(12, Math.max(3, Math.ceil(str.length / 90)))} maxLength={f.max} onChange={(e) => set(f.id, e.target.value)} />
                    : f.type === 'khoi' ? <select {...common} onChange={(e) => set(f.id, e.target.value)}>{str === '' ? <option value="">Chưa chọn</option> : null}{[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select>
                    : f.type === 'mon' ? <select {...common} onChange={(e) => set(f.id, e.target.value)}><SubjectOptions grade={Number(v.grade) || null} present={[str as SubjectId]} /></select>
                    : f.type === 'chon' ? <select {...common} onChange={(e) => set(f.id, e.target.value)}>{f.options!.some((o) => o.value === str) ? null : <option value={str}>{str || 'Chưa chọn'}</option>}{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                    : f.type === 'gio' || f.type === 'gio?' ? <DateInput type="datetime-local" {...common} required={f.type === 'gio'} onChange={(e) => set(f.id, e.target.value)} />
                    : <input {...common} type={f.type === 'so' ? 'number' : 'text'} min={f.type === 'so' ? 1 : undefined} maxLength={f.max} onChange={(e) => set(f.id, e.target.value)} />}
                </Field>
              </div>
            );
          })}
          <Field label="Người phụ trách" help={owner !== (row.owner ?? '') ? 'Người mới sửa, xoá được mục này; người cũ chỉ còn dùng nếu mục được chia sẻ.' : undefined}>
            <select className="tc-input" value={owner} onChange={(e) => setOwner(e.target.value)} data-testid="nd-f-owner">
              {staff.some((u) => u.id === owner) ? null : <option value={owner}>{row.ownerName ?? 'Không có'}</option>}
              {staff.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
        </div>
        {bad ? <p className="tc-small tc-warn" role="alert">{bad.label} không để trống được.</p> : null}
      </div>
    </Dialog>
  );
}

/* ---------- xoá ---------- */
/** Bảng nào chứa bài làm, ý kiến của học sinh thì nói rõ. */
const PART: Record<string, [string, boolean]> = {
  lesson_progress: ['lượt học của học sinh', true], live_sessions: ['buổi học trực tiếp', true], live_responses: ['câu trả lời trong buổi trực tiếp', true], qpack_attempts: ['lần làm bài của học sinh', true],
  exam_attempts: ['bài kiểm tra của học sinh', true], onthi_attempts: ['bài ôn thi của học sinh', true], fluency_reads: ['bài đọc thành tiếng của học sinh', true], reading_notes: ['ghi chú đọc của học sinh', true],
  submissions: ['bài viết đã nộp', true], discussion_posts: ['ý kiến của học sinh', true], cup_matches: ['trận đấu', true], cup_players: ['người chơi', true], drop_rounds: ['đợt mở hộp', false], lesson_slides: ['trang bài giảng', false],
};
function DeleteDialog({ kind, rows, act, onClose, onDone }: { kind: ContentKind; rows: ContentRow[]; act: AdminDo; onClose: () => void; onDone: () => void }) {
  const info = CONTENT_KIND_BY_ID[kind];
  const ids = useMemo(() => rows.map((r) => r.id), [rows]);
  const q = useContentImpact(kind, ids);
  const d = q.data;
  const known = (d?.parts ?? []).filter((p) => PART[p.table]);
  const pupils = known.some((p) => PART[p.table]![1]);
  const what = rows.length === 1 ? `“${rows[0]!.title}”` : `${rows.length} ${info.unit}`;
  return (
    <Dialog open onClose={onClose} title={`Xoá ${what}?`}
      footer={<><Btn onClick={onClose}>{d?.blocked ? 'Đóng' : 'Hủy'}</Btn>{d?.blocked ? null : <Btn kind="danger" icon="trash" disabled={!d || act.busy} onClick={() => void act.run(`Đã xoá ${what}.`, (s) => s.removeContent(kind, ids)).then((ok) => { if (ok) onDone(); })} data-testid="nd-del-go">{act.busy ? 'Đang xoá…' : 'Xoá'}</Btn>}</>}>
      <div className="tc-stack">
        <ErrorNote error={act.error ?? q.error} onRetry={q.error ? () => void q.refetch() : undefined} />
        {q.isPending ? <Loading label="Đang xem mục này kèm những gì…" /> : null}
        {d?.blocked ? <div className="tc-alert tc-alert--warn" data-testid="nd-blocked"><span>{d.blocked}</span></div> : d ? <>
          {known.length ? (
            <div className={cx('tc-alert', pupils && 'tc-alert--warn')} data-testid="nd-impact"><span>Xoá theo: {known.map((p) => `${p.rows} ${PART[p.table]![0]}`).join(', ')}.</span></div>
          ) : null}
          {d.use ? <div className="tc-alert tc-alert--warn"><span>Đang nằm trong {d.use} gói, bài đọc, đề hoặc bài giảng. Xoá thì những chỗ đó mất câu.</span></div> : null}
          <p>Mục đã xoá nằm trong thùng rác 60 ngày. Khôi phục thì trở lại như cũ, đủ cả dữ liệu đi kèm.</p>
        </> : null}
      </div>
    </Dialog>
  );
}
