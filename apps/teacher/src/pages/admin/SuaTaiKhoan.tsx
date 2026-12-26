/** Hộp sửa một tài khoản: họ tên, lớp, khoá / mở khoá (docs/QUAN_LI_TAI_KHOAN.md). */
import { useState } from 'react';
import type { ClassInfo, SchoolUser } from '@openedu/contracts';
import { useAdminDo, useCurrentUser, useSaveUser, useSetLock } from '@openedu/data';
import { Btn, ConfirmBar, Dialog, ErrorNote, Field } from '../../components/common';

export function EditUserDialog({ user, classes, onClose }: { user: SchoolUser; classes: ClassInfo[]; onClose: () => void }) {
  const save = useSaveUser();
  const [name, setName] = useState(user.name);
  const [classId, setClassId] = useState(user.classId ?? '');
  const [locking, setLocking] = useState(false);
  const pupil = user.role === 'student';
  const moved = pupil && classId !== (user.classId ?? '');
  const changed = name.trim() !== user.name || moved;
  if (locking) return <LockDialog user={user} classes={classes} onClose={onClose} onBack={() => setLocking(false)} />;
  return (
    <Dialog open onClose={onClose} title={`Sửa tài khoản ${user.name}`}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={!changed || !name.trim() || save.isPending} data-testid="user-save"
        onClick={() => save.mutate({ id: user.id, ...(name.trim() !== user.name ? { name } : {}), ...(moved ? { classId: classId || null } : {}) }, { onSuccess: onClose })}>{save.isPending ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={save.error} />
        <Field label="Họ và tên"><input className="tc-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} data-testid="user-name" /></Field>
        <p className="tc-muted tc-small">Tên đăng nhập <code className="ad-code">{user.username}</code> giữ nguyên.</p>
        {pupil ? (
          <Field label="Lớp" help={moved ? (classId ? 'Bài đã làm, nhận xét, sao của em giữ nguyên. Em thấy bài giao của lớp mới; tổ thi đua xếp lại ở lớp mới.' : 'Em không còn trong lớp nào; bài đã làm vẫn giữ nguyên.') : undefined}>
            <select className="tc-input" value={classId} onChange={(e) => setClassId(e.target.value)} data-testid="user-class">
              <option value="">— Chưa xếp lớp —</option>
              {classes.map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}
            </select>
          </Field>
        ) : null}
        {!pupil && user.role !== 'parent' && !user.locked ? <RoleRow user={user} /> : null}
        <div className="ad-lockbox">
          {user.locked ? <UnlockRow user={user} onDone={onClose} /> : (
            <><span className="tc-small">{pupil ? 'Em chuyển trường?' : user.role === 'teacher' ? 'Thầy/cô nghỉ dạy?' : 'Không dùng tài khoản này nữa?'}</span><Btn size="sm" kind="danger" icon="lock" onClick={() => setLocking(true)} data-testid="user-lock-open">Khoá tài khoản…</Btn></>
          )}
        </div>
      </div>
    </Dialog>
  );
}

/** Đổi vai trò giáo viên ↔ quản trị (SQL 47). */
function RoleRow({ user }: { user: SchoolUser }) {
  const me = useCurrentUser().data;
  const act = useAdminDo();
  const [role, setRole] = useState(user.role);
  const [ask, setAsk] = useState(false);
  const admin = role === 'admin';
  const next = admin ? 'teacher' : 'admin';
  if (me?.id === user.id) return <p className="tc-small tc-muted">Vai trò: quản trị trường. Muốn thôi quản trị thì nhờ một quản trị khác đổi giúp.</p>;
  return (
    <div className="ad-lockbox">
      <ErrorNote error={act.error} />
      {ask ? <ConfirmBar text={admin ? `${user.name} thôi làm quản trị, chỉ còn quyền giáo viên?` : `Cho ${user.name} làm quản trị? Quản trị xem, sửa, xoá được mọi thứ của trường.`} confirmLabel="Đổi" busy={act.busy} onCancel={() => setAsk(false)} onConfirm={() => void act.run('Đã đổi vai trò.', (s) => s.setRole(user.id, next), false).then((ok) => { setAsk(false); if (ok) setRole(next); })} />
        : <><span className="tc-small">Vai trò: <strong data-testid="user-role">{admin ? 'Quản trị trường' : 'Giáo viên'}</strong></span><Btn size="sm" icon="user" onClick={() => setAsk(true)} data-testid="user-role-open">{admin ? 'Thôi quản trị' : 'Cho làm quản trị'}</Btn></>}
    </div>
  );
}

function UnlockRow({ user, onDone }: { user: SchoolUser; onDone: () => void }) {
  const lock = useSetLock();
  return (
    <>
      <ErrorNote error={lock.error} />
      <span className="tc-small"><strong>Đang khoá</strong>{user.lockedAt ? ` từ ${new Date(user.lockedAt).toLocaleDateString('vi-VN')}` : ''}{user.lockReason ? ` · ${user.lockReason}` : ''}</span>
      <Btn size="sm" icon="retry" disabled={lock.isPending} onClick={() => lock.mutate({ userId: user.id, locked: false }, { onSuccess: onDone })} data-testid="user-unlock">{lock.isPending ? 'Đang mở…' : 'Mở khoá'}</Btn>
    </>
  );
}

function LockDialog({ user, classes, onClose, onBack }: { user: SchoolUser; classes: ClassInfo[]; onClose: () => void; onBack: () => void }) {
  const lock = useSetLock();
  const [reason, setReason] = useState('');
  const pupil = user.role === 'student';
  const mine = classes.filter((c) => (pupil ? c.id === user.classId : c.teacherId === user.id || c.coTeacherIds?.includes(user.id)));
  const home = classes.filter((c) => c.teacherId === user.id);
  const [leave, setLeave] = useState(pupil);
  return (
    <Dialog open onClose={onClose} title={`Khoá tài khoản ${user.name}?`}
      footer={<><Btn onClick={onBack}>Quay lại</Btn><Btn kind="danger" disabled={lock.isPending} onClick={() => lock.mutate({ userId: user.id, locked: true, reason, leave: leave && mine.length > 0 }, { onSuccess: onClose })} data-testid="user-lock-go">{lock.isPending ? 'Đang khoá…' : 'Khoá'}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={lock.error} />
        <p>Đăng nhập vào chỉ thấy dòng “Tài khoản đang bị khoá”. Dữ liệu giữ nguyên, thầy/cô mở khoá lại được bất cứ lúc nào.</p>
        <Field label="Lí do (không bắt buộc)" help="Chủ tài khoản đọc được dòng này."><input className="tc-input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={pupil ? 'Em chuyển trường' : 'Thầy/cô chuyển công tác'} data-testid="user-lock-reason" /></Field>
        {mine.length ? (
          <label className="tc-check"><input type="checkbox" checked={leave} onChange={(e) => setLeave(e.target.checked)} data-testid="user-lock-leave" /> <span>Đưa ra khỏi lớp {mine.map((c) => c.name).join(', ')}</span></label>
        ) : null}
        {home.length ? <p className="tc-small tc-warn">Lớp {home.map((c) => c.name).join(', ')} đang do thầy/cô này chủ nhiệm. Nhớ chọn chủ nhiệm mới ở trang Lớp học.</p> : null}
      </div>
    </Dialog>
  );
}
