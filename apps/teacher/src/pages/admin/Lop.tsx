/** Quản trị → Lớp học: tên, khối, giáo viên chủ nhiệm và giáo viên cùng dạy (docs/QUAN_LI_TAI_KHOAN.md). */
import { useState } from 'react';
import type { Grade, SchoolUser } from '@openedu/contracts';
import { useClasses, useSaveClass, useSchoolUsers } from '@openedu/data';
import { Btn, Dialog, Empty, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { useFocusGrade } from '../../lib/focusGrade';
import '../../styles/admin.css';

const GRADES: Grade[] = [1, 2, 3, 4, 5];
interface Form { id?: string; name: string; grade: Grade; teacherId: string; co: string[]; /** chủ nhiệm lúc mở hộp */ was: string }

export default function AdminClasses() {
  const classes = useClasses();
  const focus = useFocusGrade().grade;
  const teachers = useSchoolUsers({ role: 'teacher' });
  const save = useSaveClass();
  const [edit, setEdit] = useState<Form | null>(null);
  const list = [...(classes.data ?? [])].sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name, 'vi', { numeric: true }));
  const staff = teachers.data ?? [];
  const name = (id: string) => staff.find((t) => t.id === id)?.name;
  const close = () => { setEdit(null); save.reset(); };
  const submit = () => edit && save.mutate({ id: edit.id, name: edit.name, grade: edit.grade, teacherId: edit.teacherId || null, coTeacherIds: edit.co.filter((x) => x !== edit.teacherId) }, { onSuccess: close });
  return (
    <div className="tc-page ad-page">
      <PageHead title="Lớp học" sub="Tạo lớp, đổi tên / khối, chọn giáo viên chủ nhiệm và giáo viên cùng dạy." actions={<Btn kind="primary" icon="plus" onClick={() => setEdit({ name: '', grade: focus, teacherId: '', co: [], was: '' })}>Thêm lớp</Btn>} />
      <ErrorNote error={classes.error ?? teachers.error} onRetry={() => { void classes.refetch(); void teachers.refetch(); }} />
      {classes.isPending ? <Loading /> : !list.length ? <Empty icon="team" title="Chưa có lớp" /> : (
        <section className="tc-card tc-card--flush tc-tablewrap">
          <table className="tc-table ad-table">
            <thead><tr><th>Lớp</th><th>Khối</th><th>Giáo viên chủ nhiệm</th><th>Giáo viên cùng dạy</th><th className="ad-num">Sĩ số</th><th /></tr></thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.name}</strong></td>
                  <td>Khối {c.grade}</td>
                  <td>{c.teacherId ? <TeacherName id={c.teacherId} staff={staff} loading={teachers.isPending} /> : <span className="tc-chip tc-chip--warn">Chưa phân công</span>}</td>
                  <td>{c.coTeacherIds?.length ? c.coTeacherIds.map((id, i) => <span key={id}>{i ? ', ' : ''}<TeacherName id={id} staff={staff} loading={teachers.isPending} /></span>) : <span className="tc-muted">–</span>}</td>
                  <td className="ad-num">{c.studentIds.length}</td>
                  <td className="ad-actions"><Btn size="sm" icon="pencil" aria-label={`Sửa lớp ${c.name}`} onClick={() => setEdit({ id: c.id, name: c.name, grade: c.grade, teacherId: c.teacherId ?? '', co: c.coTeacherIds ?? [], was: c.teacherId ?? '' })}>Sửa</Btn></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <Dialog open={!!edit} onClose={close} title={edit?.id ? `Sửa lớp ${edit.name}` : 'Thêm lớp'}
        footer={<><Btn onClick={close}>Hủy</Btn><Btn kind="primary" disabled={!edit?.name.trim() || save.isPending} onClick={submit}>{save.isPending ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
        {edit ? (
          <div className="tc-stack">
            <ErrorNote error={save.error} />
            <Field label="Tên lớp" help="Ví dụ 4B, 1A1. Tên đăng nhập học sinh sẽ dùng tên lớp (an4b1)."><input className="tc-input" value={edit.name} maxLength={12} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Khối"><Seg label="Khối" value={edit.grade} onChange={(g) => setEdit({ ...edit, grade: g })} options={GRADES.map((g) => ({ value: g, label: `Lớp ${g}` }))} /></Field>
            <Field label="Giáo viên chủ nhiệm">
              <select className="tc-input" value={edit.teacherId} onChange={(e) => setEdit({ ...edit, teacherId: e.target.value, co: edit.co.filter((x) => x !== e.target.value) })} data-testid="class-homeroom">
                <option value="">— Chưa phân công —</option>
                {staff.filter((t) => !t.locked || t.id === edit.teacherId).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.username}){t.locked ? ' – đang khoá' : ''}</option>)}
              </select>
            </Field>
            {edit.was && edit.was !== edit.teacherId && !edit.co.includes(edit.was) ? (
              <div className="tc-alert tc-alert--info" data-testid="class-old-homeroom">
                <span><strong>{name(edit.was) ?? 'Chủ nhiệm cũ'}</strong> sẽ không còn thấy lớp này sau khi lưu.</span>
                <Btn size="sm" onClick={() => setEdit({ ...edit, co: [...edit.co, edit.was] })}>Giữ làm giáo viên cùng dạy</Btn>
              </div>
            ) : null}
            <div className="tc-field">
              <span className="tc-field__label" id="co-day">Giáo viên cùng dạy</span>
              {edit.co.length ? (
                <ul className="ad-people" aria-labelledby="co-day" data-testid="class-co-list">
                  {edit.co.map((id) => <li key={id}><span>{name(id) ?? 'Tài khoản đã xoá'}</span><Btn size="sm" kind="ghost" icon="close" aria-label={`Bỏ ${name(id) ?? 'giáo viên'} khỏi lớp`} onClick={() => setEdit({ ...edit, co: edit.co.filter((x) => x !== id) })} /></li>)}
                </ul>
              ) : null}
              <select className="tc-input" aria-label="Thêm giáo viên cùng dạy" value="" onChange={(e) => { if (e.target.value) setEdit({ ...edit, co: [...edit.co, e.target.value] }); }} data-testid="class-co-add">
                <option value="">+ Thêm giáo viên…</option>
                {staff.filter((t) => !t.locked && t.id !== edit.teacherId && !edit.co.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.username})</option>)}
              </select>
              <span className="tc-field__help">Thấy lớp, giao bài, chấm bài, điểm danh như chủ nhiệm. Tạo tài khoản và cấp lại mật khẩu cho học sinh thì chỉ chủ nhiệm và quản trị làm được.</span>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

function TeacherName({ id, staff, loading }: { id: string; staff: SchoolUser[]; loading: boolean }) {
  const t = staff.find((x) => x.id === id);
  if (!t) return <span className="tc-muted">{loading ? '…' : 'Tài khoản quản trị'}</span>;
  return <>{t.name}{t.locked ? <> <span className="tc-chip tc-chip--warn">Đang khoá</span></> : null}</>;
}
