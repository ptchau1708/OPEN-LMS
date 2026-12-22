/**
 * Duyệt tài khoản (quản trị) — docs/DUYET_TAI_KHOAN.md.
 * Người mới tự đăng kí ở /dang-ky của app học sinh; ở đây quản trị chọn vai trò, lớp / con rồi duyệt, hoặc từ chối kèm lí do.
 */
import { useState } from 'react';
import type { SignupRequest, SignupRole, SignupStatus } from '@openedu/contracts';
import { useClasses, useDecideSignup, useSchoolUsers, useSignups } from '@openedu/data';
import { Btn, Dialog, Empty, ErrorNote, Field, GroupField, Loading, PageHead, Seg } from '../../components/common';
import { fmtDate } from '../../lib/format';
import '../../styles/admin.css';

const ROLE_LABEL: Record<SignupRole, string> = { teacher: 'Giáo viên', parent: 'Phụ huynh', student: 'Học sinh' };
const TABS: { value: SignupStatus; label: string }[] = [
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'approved', label: 'Đã duyệt' },
  { value: 'rejected', label: 'Đã từ chối' },
];

export default function AdminSignups() {
  const [tab, setTab] = useState<SignupStatus>('pending');
  const q = useSignups(tab);
  const [approve, setApprove] = useState<SignupRequest | null>(null);
  const [reject, setReject] = useState<SignupRequest | null>(null);
  const [done, setDone] = useState('');
  const rows = q.data ?? [];
  return (
    <div className="tc-page ad-page">
      <PageHead title="Duyệt tài khoản" sub="Người mới tự đăng kí chỉ dùng được sau khi thầy/cô duyệt ở đây." actions={<Seg label="Trạng thái" value={tab} onChange={(v) => { setTab(v); setDone(''); }} options={TABS} />} />
      {done ? <div className="tc-alert tc-alert--ok" role="status">{done}</div> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.isPending ? <Loading /> : q.isError ? null : !rows.length ? (
        <Empty icon={tab === 'pending' ? 'check' : 'user'} title={tab === 'pending' ? 'Không có ai chờ duyệt' : tab === 'approved' ? 'Chưa duyệt tài khoản nào' : 'Chưa từ chối tài khoản nào'} />
      ) : (
        <ul className="ad-signups">
          {rows.map((r) => (
            <li key={r.userId} className="tc-card ad-signup" data-testid="signup-row">
              <div className="ad-signup__main">
                <strong>{r.name || '(chưa ghi tên)'}</strong> <span className="tc-chip">{ROLE_LABEL[r.wantRole]}</span>
                <span className="ad-sub">{r.login} · đăng kí {fmtDate(r.createdAt)}</span>
                {r.note ? <p className="ad-signup__note">“{r.note}”</p> : null}
                {r.status !== 'pending' && r.decidedBy ? <span className="ad-sub">{r.status === 'approved' ? 'Duyệt' : 'Từ chối'} bởi {r.decidedBy}{r.decidedAt ? `, ${fmtDate(r.decidedAt)}` : ''}{r.reason ? ` — ${r.reason}` : ''}</span> : null}
              </div>
              {r.status === 'approved' ? null : (
                <div className="tc-row">
                  {r.status === 'pending' ? <Btn onClick={() => setReject(r)} data-testid="signup-reject">Từ chối</Btn> : null}
                  <Btn kind="primary" icon="check" onClick={() => setApprove(r)} data-testid="signup-approve">Duyệt</Btn>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {approve ? <ApproveDialog key={approve.userId} req={approve} onClose={() => setApprove(null)} onDone={(name, role) => { setApprove(null); setDone(`Đã duyệt ${name} (${ROLE_LABEL[role].toLowerCase()}). Người đó vào dùng được ngay.`); }} /> : null}
      {reject ? <RejectDialog key={reject.userId} req={reject} onClose={() => setReject(null)} onDone={() => { setDone(`Đã từ chối ${reject.name}.`); setReject(null); }} /> : null}
    </div>
  );
}

function ApproveDialog({ req, onClose, onDone }: { req: SignupRequest; onClose: () => void; onDone: (name: string, role: SignupRole) => void }) {
  const decide = useDecideSignup();
  const classes = [...(useClasses().data ?? [])].sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name, 'vi'));
  const [role, setRole] = useState<SignupRole>(req.wantRole);
  const [name, setName] = useState(req.name);
  const [classId, setClassId] = useState('');
  const [studentId, setStudentId] = useState('');
  const kids = useSchoolUsers(role === 'parent' && classId ? { role: 'student', classId } : { role: 'student', classId: '-' });
  const ready = name.trim().length > 1 && (role !== 'student' || !!classId);
  const submit = () => decide.mutate(
    { userId: req.userId, ok: true, role, name: name.trim(), classId: role === 'student' ? classId : undefined, studentId: role === 'parent' && studentId ? studentId : undefined },
    { onSuccess: () => onDone(name.trim(), role) },
  );
  return (
    <Dialog open onClose={onClose} title={`Duyệt ${req.name}`}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={!ready || decide.isPending} onClick={submit} data-testid="signup-approve-go">{decide.isPending ? 'Đang duyệt…' : 'Duyệt tài khoản'}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={decide.error} />
        <p className="tc-muted">{req.login}{req.note ? ` — “${req.note}”` : ''}</p>
        <GroupField label="Vai trò" help={role === 'teacher' ? 'Giáo viên xem và sửa được dữ liệu học sinh lớp mình phụ trách. Chỉ duyệt khi thầy/cô biết chắc người này là ai.' : undefined}>
          <Seg label="Vai trò" value={role} onChange={setRole} options={(Object.keys(ROLE_LABEL) as SignupRole[]).map((v) => ({ value: v, label: ROLE_LABEL[v] }))} />
        </GroupField>
        <Field label="Họ và tên"><input className="tc-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        {role === 'teacher' ? <p className="tc-field__help">Duyệt xong, phân công lớp ở mục Quản lí lớp.</p> : (
          <Field label={role === 'student' ? 'Xếp vào lớp' : 'Lớp của con (không bắt buộc)'}>
            <select className="tc-input" value={classId} onChange={(e) => { setClassId(e.target.value); setStudentId(''); }} data-testid="signup-class">
              <option value="">— Chọn lớp —</option>
              {classes.map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}
            </select>
          </Field>
        )}
        {role === 'parent' && classId ? (
          <Field label="Con là" help="Để trống cũng được: phụ huynh tự nhập mã trên phiếu sau.">
            <select className="tc-input" value={studentId} onChange={(e) => setStudentId(e.target.value)} data-testid="signup-child">
              <option value="">— Chưa gắn —</option>
              {(kids.data ?? []).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
          </Field>
        ) : null}
      </div>
    </Dialog>
  );
}

function RejectDialog({ req, onClose, onDone }: { req: SignupRequest; onClose: () => void; onDone: () => void }) {
  const decide = useDecideSignup();
  const [reason, setReason] = useState('');
  return (
    <Dialog open onClose={onClose} title={`Từ chối ${req.name}`}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="danger" disabled={decide.isPending} onClick={() => decide.mutate({ userId: req.userId, ok: false, reason: reason.trim() || undefined }, { onSuccess: onDone })} data-testid="signup-reject-go">Từ chối</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={decide.error} />
        <Field label="Lí do (người đăng kí sẽ đọc được, không bắt buộc)"><input className="tc-input" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: xin dùng số điện thoại đã đăng kí với trường" /></Field>
        <p className="tc-field__help">Từ chối nhầm thì mở thẻ “Đã từ chối” và bấm Duyệt.</p>
      </div>
    </Dialog>
  );
}
