/** Quản trị → Tài khoản: tạo, sửa, chuyển lớp, khoá, cấp lại mật khẩu (docs/QUAN_LI_TAI_KHOAN.md). */
import { useMemo, useState } from 'react';
import type { AccountSlip, LoginCard, SchoolUser } from '@openedu/contracts';
import { matchesSearch, useClasses, useCreateTeacher, useDataSource, useMoveStudents, useSchoolUsers, useStaffGoogleEmails } from '@openedu/data';
import { Btn, Dialog, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { cx } from '../../lib/format';
import { ResetPasswordDialog } from './util';
import { EditUserDialog } from './SuaTaiKhoan';
import { SlipSheet } from './Slips';
import { LoginCardsDialog, LoginCardSheet } from './The';
import { GoogleEmailCell } from './GoogleEmail';
import { AddStudentsDialog } from '../lop/ThemHocSinh';
import { downloadStudentList, downloadTeacherList, ImportStudents, ImportTeachers } from './NhapDanhSach';
import '../../styles/admin.css';

type Tab = 'student' | 'teacher' | 'parent';
const NONE = '-';

export default function AdminUsers() {
  const [tab, setTab] = useState<Tab>('student');
  const classesQ = useClasses();
  const classes = useMemo(() => [...(classesQ.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true })), [classesQ.data]);
  const all = useSchoolUsers();
  const [classId, setClassId] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<SchoolUser | null>(null);
  const [resetFor, setResetFor] = useState<{ id: string; name: string } | null>(null);
  const [slips, setSlips] = useState<{ list: AccountSlip[]; title: string; note?: string; warn?: boolean } | null>(null);
  const [importing, setImporting] = useState<'student' | 'teacher' | null>(null);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<unknown>(null);
  const ds = useDataSource();
  const [adding, setAdding] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [cards, setCards] = useState<LoginCard[] | null>(null);
  const [tForm, setTForm] = useState<{ name: string; username: string } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const createT = useCreateTeacher();
  const gmails = useStaffGoogleEmails(tab === 'teacher');
  const gmailOf = useMemo(() => new Map((gmails.data ?? []).map((r) => [r.userId, r])), [gmails.data]);
  // null = CSDL chưa chạy SQL 38 → ẩn cột.
  const showGmail = tab === 'teacher' && gmails.data !== null && !gmails.isError;

  const everyone = all.data ?? [];
  const homeless = everyone.filter((u) => u.role === 'student' && !u.classId).length;
  const cls = classes.find((c) => c.id === classId) ?? (classId === NONE ? undefined : classes[0]);
  const finding = search.trim().length > 0;
  const rows = everyone.filter((u) => (u.role === tab || (tab === 'teacher' && u.role === 'admin')) && (finding
    ? matchesSearch(`${u.name} ${u.username ?? ''}`, search)
    : tab !== 'student' || (cls ? u.classId === cls.id : !u.classId)))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const className = (id: string) => classes.find((c) => c.id === id)?.name;
  const go = (t: Tab) => { setTab(t); setSearch(''); setPicked(new Set()); };

  const download = async () => {
    setSaveErr(null);
    if (tab === 'teacher') { downloadTeacherList(everyone, classes); return; }
    setSaving(true);
    try { await downloadStudentList(ds, classes); } catch (e) { setSaveErr(e); } finally { setSaving(false); }
  };

  if (slips) return <SlipSheet slips={slips.list} title={slips.title} note={slips.note} warn={slips.warn} onBack={() => setSlips(null)} />;
  if (importing) {
    const Import = importing === 'student' ? ImportStudents : ImportTeachers;
    return <Import onBack={() => setImporting(null)} onDone={(r) => { setImporting(null); if (r.slips.length) setSlips({ list: r.slips, title: r.title, note: r.note, warn: r.warn }); else setMsg(r.note); }} />;
  }
  if (cards) return <LoginCardSheet cards={cards} onBack={() => setCards(null)} />;

  return (
    <div className="tc-page ad-page">
      <PageHead title="Tài khoản" sub="Tạo tài khoản, sửa tên, chuyển lớp, khoá, cấp lại mật khẩu." actions={<Seg label="Loại tài khoản" value={tab} onChange={go} options={[{ value: 'student', label: 'Học sinh' }, { value: 'teacher', label: 'Giáo viên' }, { value: 'parent', label: 'Phụ huynh' }]} />} />
      <ErrorNote error={all.error} onRetry={() => void all.refetch()} />
      <ErrorNote error={saveErr} />
      {msg ? <div className="tc-alert tc-alert--ok" role="status"><span>{msg}</span><Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => setMsg('')} /></div> : null}
      <section className="tc-card tc-card--flush">
        <header className="ad-bar">
          {tab === 'student' ? (
            <select className="tc-input" aria-label="Lớp" value={finding ? '' : cls?.id ?? NONE} disabled={finding} onChange={(e) => { setClassId(e.target.value); setPicked(new Set()); }} data-testid="users-class">
              {finding ? <option value="">Mọi lớp</option> : null}
              {classes.map((c) => <option key={c.id} value={c.id}>Lớp {c.name} ({c.studentIds.length} học sinh)</option>)}
              {homeless || classId === NONE || !classes.length ? <option value={NONE}>Chưa xếp lớp ({homeless})</option> : null}
            </select>
          ) : null}
          <input className="tc-input" type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPicked(new Set()); }} placeholder={tab === 'student' ? 'Tìm học sinh toàn trường' : 'Tìm theo tên'} aria-label="Tìm tài khoản" data-testid="users-search" />
          {tab === 'student' && cls && !finding ? <Btn kind="primary" icon="plus" onClick={() => setAdding(true)}>Thêm học sinh</Btn> : null}
          {tab === 'student' && cls && !finding && rows.length ? <Btn onClick={() => setCardsOpen(true)} data-testid="users-cards">Thẻ QR</Btn> : null}
          {tab === 'teacher' ? <Btn kind="primary" icon="plus" onClick={() => setTForm({ name: '', username: '' })}>Thêm giáo viên</Btn> : null}
          {tab !== 'parent' ? <Btn icon="upload" onClick={() => { setMsg(''); setImporting(tab); }} data-testid="users-import">Nhập từ Excel</Btn> : null}
          {tab !== 'parent' && everyone.some((u) => u.role === tab) ? <Btn icon="download" disabled={saving} onClick={() => void download()} title={tab === 'student' ? 'Danh sách học sinh mọi lớp, tệp Excel' : 'Danh sách giáo viên, tệp Excel'} data-testid="users-download">{saving ? 'Đang tạo tệp…' : 'Tải danh sách'}</Btn> : null}
        </header>
        {tab === 'student' && picked.size ? <MoveBar ids={[...picked]} classes={classes} from={cls?.id} onDone={() => setPicked(new Set())} /> : null}
        {all.isPending ? <Loading /> : !rows.length ? (
          <p className="tc-muted ad-pad ad-padb">{finding ? 'Không tìm thấy ai.' : tab === 'student' ? (cls ? 'Lớp chưa có học sinh. Bấm Thêm học sinh rồi dán danh sách họ tên.' : classes.length ? 'Em nào cũng đã có lớp.' : 'Tạo lớp trước ở mục Lớp học.') : tab === 'parent' ? 'Chưa có phụ huynh nào. Phụ huynh tạo tài khoản bằng mã ở mục Liên kết phụ huynh.' : 'Chưa có giáo viên nào.'}</p>
        ) : (
          <div className="tc-tablewrap">
            <table className="tc-table ad-table ad-users">
              <thead><tr>
                {tab === 'student' ? <th className="ad-pick"><input type="checkbox" aria-label="Chọn tất cả" checked={rows.every((u) => picked.has(u.id))} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((u) => u.id)) : new Set())} /></th> : null}
                <th>Họ tên</th><th>Tên đăng nhập</th>
                {tab === 'student' && finding ? <th>Lớp</th> : null}
                {tab === 'teacher' ? <th>Lớp</th> : null}
                {showGmail ? <th>Email Google <span className="tc-muted tc-small">(Google Tasks)</span></th> : null}
                <th />
              </tr></thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className={cx(u.locked && 'is-locked', picked.has(u.id) && 'is-picked')} data-testid={`user-${u.username ?? u.id}`}>
                    {tab === 'student' ? <td className="ad-pick"><input type="checkbox" aria-label={`Chọn ${u.name}`} checked={picked.has(u.id)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(u.id)) n.delete(u.id); else n.add(u.id); return n; })} /></td> : null}
                    <td>{u.name}{u.role === 'admin' ? <> <span className="tc-chip">Quản trị</span></> : null}{u.locked ? <> <span className="tc-chip tc-chip--warn">Đang khoá</span></> : null}</td>
                    <td><code className="ad-code">{u.username}</code></td>
                    {tab === 'student' && finding ? <td>{u.className ?? <span className="tc-muted">Chưa xếp lớp</span>}</td> : null}
                    {tab === 'teacher' ? <td>{[...(u.classIds ?? []).map((id) => className(id)), ...(u.coClassIds ?? []).map((id) => className(id) && `${className(id)} (cùng dạy)`)].filter(Boolean).join(', ') || <span className="tc-muted">–</span>}</td> : null}
                    {showGmail ? <td><GoogleEmailCell row={gmailOf.get(u.id)} name={u.name} userId={u.id} /></td> : null}
                    <td className="ad-actions">
                      <Btn size="sm" icon="pencil" onClick={() => setEditing(u)} aria-label={`Sửa ${u.name}`} data-testid="user-edit">Sửa</Btn>
                      <Btn size="sm" onClick={() => setResetFor({ id: u.id, name: u.name })} data-testid="user-reset-pw">Cấp lại mật khẩu</Btn>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing ? <EditUserDialog key={editing.id} user={editing} classes={classes} onClose={() => setEditing(null)} /> : null}
      {resetFor ? <ResetPasswordDialog who={resetFor} onClose={() => setResetFor(null)} onDone={(s) => { setResetFor(null); setSlips({ list: [s], title: `mat-khau-${s.username}` }); }} /> : null}
      {cardsOpen && cls ? <LoginCardsDialog cls={cls} students={rows.filter((u) => !u.locked)} onClose={() => setCardsOpen(false)} onIssued={(list) => { setCardsOpen(false); setCards(list); }} /> : null}
      {adding && cls ? <AddStudentsDialog cls={cls} count={cls.studentIds.length} taken={everyone.map((u) => u.username ?? '')} fromFile={<>Có nhiều lớp? <button type="button" className="tc-linkbtn" onClick={() => { setAdding(false); setImporting('student'); }}>Nhập từ một tệp Excel</button></>} onClose={() => setAdding(false)} onDone={(list) => { setAdding(false); setSlips({ list, title: `tai-khoan-${cls.name}` }); }} /> : null}
      <Dialog open={!!tForm} onClose={() => setTForm(null)} title="Thêm giáo viên"
        footer={<><Btn onClick={() => setTForm(null)}>Hủy</Btn><Btn kind="primary" disabled={!tForm?.name.trim() || createT.isPending} onClick={() => tForm && createT.mutate({ name: tForm.name, username: tForm.username || undefined }, { onSuccess: (s) => { setTForm(null); setSlips({ list: [s], title: `tai-khoan-${s.username}` }); } })}>Tạo & in phiếu</Btn></>}>
        {tForm ? (
          <div className="tc-stack">
            <ErrorNote error={createT.error} />
            <Field label="Họ và tên"><input className="tc-input" value={tForm.name} onChange={(e) => setTForm({ ...tForm, name: e.target.value })} placeholder="Nguyễn Thị Thu" /></Field>
            <Field label="Tên đăng nhập (tuỳ chọn)" help="Để trống: tự sinh từ tên (thunt). Mật khẩu tự sinh, hiện một lần trên phiếu."><input className="tc-input" value={tForm.username} onChange={(e) => setTForm({ ...tForm, username: e.target.value })} /></Field>
            <p className="tc-field__help">Phân công lớp ở mục Lớp học.</p>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

/** Chuyển nhiều em sang lớp khác cùng lúc. */
function MoveBar({ ids, classes, from, onDone }: { ids: string[]; classes: { id: string; name: string }[]; from?: string; onDone: () => void }) {
  const move = useMoveStudents();
  const [to, setTo] = useState('');
  return (
    <div className="tc-movebar ad-movebar" data-testid="users-movebar">
      <strong>Đã chọn {ids.length} em</strong>
      <span className="tc-row tc-wrap">
        <select className="tc-input" aria-label="Chuyển sang lớp" value={to} onChange={(e) => setTo(e.target.value)} data-testid="users-move-to">
          <option value="">Chuyển sang lớp…</option>
          {classes.filter((c) => c.id !== from).map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}
          <option value={NONE}>Đưa ra khỏi lớp</option>
        </select>
        <Btn kind="primary" disabled={!to || move.isPending} onClick={() => move.mutate({ studentIds: ids, classId: to === NONE ? null : to }, { onSuccess: onDone })} data-testid="users-move-go">{move.isPending ? 'Đang chuyển…' : `Chuyển ${ids.length} em`}</Btn>
        <Btn kind="ghost" onClick={onDone}>Bỏ chọn</Btn>
      </span>
      <ErrorNote error={move.error} />
    </div>
  );
}
