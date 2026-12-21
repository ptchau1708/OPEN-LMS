/**
 * Quản trị → Tài khoản → Giáo viên: cột "Email Google" (SQL 38, docs/GOOGLE_TASKS.md).
 * GV chỉ kết nối được Google Tasks bằng đúng email này. Để trống → dùng email đăng nhập (nếu là hộp thư thật).
 */
import { useState } from 'react';
import { isEmail, normEmail, staffExpectedEmail, useSetGoogleEmail, type StaffGoogleEmail } from '@openedu/data';
import { Btn, Dialog, ErrorNote, Field } from '../../components/common';

export function GoogleEmailCell({ row, name, userId }: { row: StaffGoogleEmail | undefined; name: string; userId: string }) {
  const [edit, setEdit] = useState<string | null>(null);
  const save = useSetGoogleEmail();
  const exp = row ? staffExpectedEmail(row) : null;
  const typed = normEmail(edit);
  const bad = !!typed && !isEmail(typed);
  return (
    <>
      <span className="ad-gmail" data-testid={`gmail-${userId}`}>
        {exp ? <code className="ad-code">{exp.email}</code> : <span className="tc-muted">Chưa có</span>}
        {exp?.from === 'login' ? <span className="tc-muted tc-small"> (email đăng nhập)</span> : null}
        {row?.googleEmail ? <span className="tc-chip tc-chip--ok" title={row.lastSyncAt ? `Đồng bộ lần cuối ${new Date(row.lastSyncAt).toLocaleString('vi-VN')}` : undefined}>Đã kết nối</span> : null}
        <Btn size="sm" kind="ghost" onClick={() => { save.reset(); setEdit(row?.registeredEmail ?? ''); }} data-testid={`gmail-edit-${userId}`}>Email Google</Btn>
      </span>
      <Dialog open={edit !== null} onClose={() => setEdit(null)} title={`Email Google của ${name}`}
        footer={<><Btn onClick={() => setEdit(null)}>Hủy</Btn><Btn kind="primary" disabled={bad || save.isPending} data-testid="gmail-save"
          onClick={() => save.mutate({ userId, email: typed || null }, { onSuccess: () => setEdit(null) })}>Lưu</Btn></>}>
        <div className="tc-stack">
          <ErrorNote error={save.error} />
          <Field label="Email Google" help={<>Thầy/cô chỉ kết nối được <b>Google Tasks</b> bằng đúng tài khoản này (thường là email trên điện thoại của thầy/cô). Để trống: dùng email đăng nhập OPEN-EDU nếu đó là hộp thư thật. Đổi email thì kết nối cũ bị gỡ.</>}>
            <input className="tc-input" type="email" inputMode="email" autoComplete="off" value={edit ?? ''} placeholder="ten.giaovien@gmail.com"
              onChange={(e) => setEdit(e.target.value)} data-testid="gmail-input" />
          </Field>
          {bad ? <p className="tc-field__help" style={{ color: 'var(--p-danger)' }}>Email chưa đúng dạng (vd ten.gv@gmail.com).</p> : null}
        </div>
      </Dialog>
    </>
  );
}
