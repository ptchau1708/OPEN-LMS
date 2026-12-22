/**
 * /dang-ky — người mới tự đăng kí (docs/DUYET_TAI_KHOAN.md). Gửi xong vào thẳng màn "Đang chờ quản trị duyệt" (Waiting.tsx).
 * Phụ huynh đã có mã trên phiếu thì dùng /phu-huynh/lien-ket: dùng được ngay, không phải chờ.
 */
import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import type { SignupRole } from '@openedu/contracts';
import { newPasswordProblem, normalizeParentLogin, PASSWORD_MIN, useCurrentUser, useSignUp } from '@openedu/data';
import { Button, Icon, type IconName } from '@openedu/ui';
import { LoadingScreen } from '../../components/Common';
import { errText } from '../../lib/util';
import '../../styles/parent.css';
import '../../styles/parent5.css';

const ROLES: { id: SignupRole; label: string; icon: IconName; note: string; hint: string }[] = [
  { id: 'teacher', label: 'Giáo viên', icon: 'book', note: 'Lời nhắn cho quản trị', hint: 'Ví dụ: dạy Tiếng Anh lớp 3, 4' },
  { id: 'parent', label: 'Phụ huynh', icon: 'parent', note: 'Con học lớp nào, tên là gì?', hint: 'Ví dụ: con là Minh An, lớp 2A' },
  { id: 'student', label: 'Học sinh', icon: 'user', note: 'Em học lớp nào?', hint: 'Ví dụ: lớp 4A' },
];

export default function SignUp() {
  const me = useCurrentUser();
  const signUp = useSignUp();
  const [role, setRole] = useState<SignupRole | null>(null);
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [pw, setPw] = useState('');
  const [note, setNote] = useState('');
  const [reveal, setReveal] = useState(false);
  if (me.isPending) return <LoadingScreen />;
  if (me.data) return <Navigate to="/" replace />;

  const r = ROLES.find((x) => x.id === role);
  const loginCheck = login.trim() ? normalizeParentLogin(login) : null;
  const pwBad = pw ? newPasswordProblem(pw) : null;
  const ready = !!r && name.trim().length > 1 && !!loginCheck?.ok && !!pw && !pwBad;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && r) signUp.mutate({ wantRole: r.id, name: name.trim(), login, password: pw, note: note.trim() || undefined });
  };
  return (
    <div className="ln-parent ln-pl">
      <header className="ln-pp-head">
        <div className="ln-pp-head__brand"><Icon name="user" size={26} /> Đăng kí tài khoản</div>
        <Link className="k-btn k-btn--ghost" to="/dang-nhap"><span className="k-btn__label">Đăng nhập</span></Link>
      </header>
      <form className="ln-pp-card ln-pl__form" onSubmit={submit}>
        <p className="ln-pp-muted">Đăng kí xong, quản trị trường xem và duyệt thì tài khoản mới dùng được.</p>
        <fieldset className="ln-su__roles">
          <legend className="ln-field__label">Tôi là</legend>
          {ROLES.map((x) => (
            <button key={x.id} type="button" aria-pressed={role === x.id} onClick={() => setRole(x.id)} data-testid={`su-role-${x.id}`}>
              <Icon name={x.icon} size={24} /> {x.label}
            </button>
          ))}
        </fieldset>
        {role === 'parent' ? (
          <p className="ln-pp-muted" data-testid="su-code-tip">Đã có mã 8 kí tự trên phiếu thầy/cô gửi? <Link className="ln-link" to="/phu-huynh/lien-ket">Dùng mã của con</Link> để vào ngay, không phải chờ duyệt.</p>
        ) : null}
        {role ? (
          <>
            <label className="ln-field"><span className="ln-field__label">Họ và tên</span>
              <input className="ln-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="name" data-testid="su-name" />
            </label>
            <label className="ln-field"><span className="ln-field__label">Email hoặc số điện thoại (dùng để đăng nhập)</span>
              <input className="ln-input" value={login} maxLength={120} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} inputMode="email" placeholder="0912 345 678" data-testid="su-login" />
            </label>
            <label className="ln-field"><span className="ln-field__label">Đặt mật khẩu (ít nhất {PASSWORD_MIN} kí tự)</span>
              <span className="ln-input-wrap">
                <input className="ln-input" type={reveal ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" data-testid="su-pw" />
                <button type="button" className="ln-input-eye" onClick={() => setReveal((v) => !v)} aria-label={reveal ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={reveal}><Icon name={reveal ? 'close' : 'eye'} size={26} /></button>
              </span>
              {pwBad ? <span className="ln-pp-muted" role="status">{pwBad}</span> : null}
            </label>
            <label className="ln-field"><span className="ln-field__label">{r?.note}</span>
              <input className="ln-input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={r?.hint} data-testid="su-note" />
            </label>
            {signUp.isError ? <p className="ln-alert" role="alert"><Icon name="hint" size={22} /> {errText(signUp.error)}</p> : null}
            <Button type="submit" size="lg" block disabled={!ready || signUp.isPending} data-testid="su-go">{signUp.isPending ? 'Đang gửi…' : 'Gửi đăng kí'}</Button>
          </>
        ) : null}
      </form>
    </div>
  );
}
