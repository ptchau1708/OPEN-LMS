import { useState, type ReactNode } from 'react';
import { QrCode } from '@openedu/ui';
import { formatCode, useRenameStudent, useResetPassword } from '@openedu/data';
import type { AccountSlip, GuardianCode, MasteryLevel } from '@openedu/contracts';
import { Btn, Dialog, ErrorNote, Field } from '../../components/common';
import { cx } from '../../lib/format';

function env(name: string): string | undefined {
  const v = (import.meta.env as Record<string, unknown>)[name];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}
export function learnerBase(): string {
  const host = typeof location !== 'undefined' && location.hostname ? location.hostname : 'localhost';
  return (env('VITE_LEARNER_URL') ?? `http://${host}:5173`).replace(/\/+$/, '');
}
/** Link (mã QR) phụ huynh mở để đăng ký & liên kết. */
export function parentLinkUrl(code: string): string {
  return `${learnerBase()}/phu-huynh/lien-ket?ma=${encodeURIComponent(code)}`;
}

export const pct = (v: number | null | undefined, empty = '–') => (v === null || v === undefined ? empty : `${Math.round(v * 100)}%`);
export function levelOfP(p: number | null | undefined, n = 1): MasteryLevel {
  if (p === null || p === undefined || n <= 0) return 'chua-hoc';
  return p >= 0.85 ? 'vung' : p >= 0.6 ? 'dang-hoc' : 'can-on';
}

/** Thanh ngang nhỏ trong bảng (0..1). */
export function Meter({ value, label }: { value: number | null | undefined; label?: string }) {
  if (value === null || value === undefined) return <span className="tc-muted">–</span>;
  const lv = levelOfP(value);
  return (
    <span className="ad-meter" title={label}>
      <span className="ad-meter__track"><i className={cx('tc-lv', `tc-lv--${lv}`)} style={{ width: `${Math.max(3, Math.round(value * 100))}%` }} /></span>
      <span className="ad-meter__v">{pct(value)}</span>
    </span>
  );
}

export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="ad-kpi">
      <span className="ad-kpi__label">{label}</span>
      <strong className="ad-kpi__value">{value}</strong>
      {sub ? <span className="ad-kpi__sub">{sub}</span> : null}
    </div>
  );
}

/** Phiếu mã liên kết phụ huynh (in, cắt theo đường chấm). */
export function CodeSlip({ code, studentName, className, schoolName }: { code: GuardianCode; studentName: string; className: string; schoolName?: string }) {
  const url = parentLinkUrl(code.code);
  return (
    <article className="ad-slip">
      <header className="ad-slip__head"><strong>{schoolName || 'OPEN-EDU'}</strong><span>Lớp {className}</span></header>
      <div className="ad-slip__body">
        <QrCode value={url} size={112} title={`Mã QR liên kết cho ${studentName}`} />
        <div className="ad-slip__text">
          <p className="ad-slip__lead">Kính gửi phụ huynh em <strong>{studentName}</strong></p>
          <p>Quét mã QR (mã tự điền sẵn) hoặc mở <span className="ad-slip__url">{learnerBase().replace(/^https?:\/\//, '')}/phu-huynh/lien-ket</span> rồi nhập mã:</p>
          <p className="ad-slip__code">{formatCode(code.code)}</p>
          <p className="ad-slip__fine">Mã dùng một lần, hết hạn {new Date(code.expiresAt).toLocaleDateString('vi-VN')}. Mỗi con tối đa 4 tài khoản phụ huynh.</p>
        </div>
      </div>
    </article>
  );
}

/** Hỏi lại trước khi cấp mật khẩu mới: mật khẩu cũ hết hiệu lực ngay, chạm nhầm là em không vào được. */
export function ResetPasswordDialog({ who, onClose, onDone }: { who: { id: string; name: string }; onClose: () => void; onDone: (s: AccountSlip) => void }) {
  const reset = useResetPassword();
  return (
    <Dialog open onClose={onClose} title={`Cấp lại mật khẩu cho ${who.name}?`}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={reset.isPending} onClick={() => reset.mutate(who.id, { onSuccess: onDone })} data-testid="reset-pw-go">{reset.isPending ? 'Đang cấp…' : 'Cấp mật khẩu mới'}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={reset.error} />
        <p>Mật khẩu đang dùng của <strong>{who.name}</strong> sẽ không vào được nữa.</p>
        <p className="tc-muted">Mật khẩu mới hiện một lần trên phiếu để thầy/cô in hoặc chép lại.</p>
      </div>
    </Dialog>
  );
}

/** Sửa họ tên học sinh ở trang Lớp học: GV chủ nhiệm, quản trị (SQL 43). */
export function RenameStudentDialog({ who, onClose }: { who: { id: string; name: string; username?: string }; onClose: () => void }) {
  const rename = useRenameStudent();
  const [name, setName] = useState(who.name);
  const ready = !!name.trim() && name.trim() !== who.name && !rename.isPending;
  const go = () => { if (ready) rename.mutate({ studentId: who.id, name }, { onSuccess: onClose }); };
  return (
    <Dialog open onClose={onClose} title={`Sửa tên ${who.name}`}
      footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={!ready} onClick={go} data-testid="rename-go">{rename.isPending ? 'Đang lưu…' : 'Lưu'}</Btn></>}>
      <div className="tc-stack">
        <ErrorNote error={rename.error} />
        <Field label="Họ và tên"><input className="tc-input" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go(); }} data-testid="rename-name" /></Field>
        <p className="tc-muted tc-small">{who.username ? <>Tên đăng nhập <code className="ad-code">{who.username}</code></> : 'Tên đăng nhập'} và mật khẩu giữ nguyên. Phiếu và thẻ QR đã in vẫn ghi tên cũ.</p>
      </div>
    </Dialog>
  );
}

/** Phiếu tài khoản HS/GV (mật khẩu chỉ hiện một lần). */
export function AccountSlipCard({ slip, schoolName }: { slip: AccountSlip; schoolName?: string }) {
  const staff = slip.role === 'teacher' || slip.role === 'admin';
  const at = staff ? window.location.host : learnerBase().replace(/^https?:\/\//, '');
  return (
    <article className="ad-slip ad-slip--acc">
      <header className="ad-slip__head"><strong>{schoolName || 'OPEN-EDU'}</strong><span>{slip.className ? `Lớp ${slip.className}` : slip.role === 'teacher' ? 'Giáo viên' : slip.role === 'parent' ? 'Phụ huynh' : slip.role === 'admin' ? 'Quản trị' : ''}</span></header>
      <p className="ad-slip__lead"><strong>{slip.name}</strong></p>
      <dl className="ad-slip__acc">
        <dt>{slip.role === 'parent' ? 'Đăng nhập bằng' : 'Tên đăng nhập'}</dt><dd>{slip.username}</dd>
        <dt>{slip.temporary ? 'Mật khẩu tạm' : 'Mật khẩu'}</dt><dd>{slip.password}</dd>
      </dl>
      {slip.temporary
        ? <p className="ad-slip__fine">Mở {at} · Đăng nhập bằng mật khẩu tạm, hệ thống sẽ yêu cầu đặt mật khẩu mới ngay.</p>
        : <p className="ad-slip__fine">Mở {at} · Giữ phiếu cẩn thận, không cho bạn khác xem.</p>}
    </article>
  );
}
