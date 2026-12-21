/**
 * Email Google bắt buộc của GV và kiểm tra id_token Google trả về (docs/GOOGLE_TASKS.md › Đúng email). Mã THUẦN.
 *
 * Quy tắc:
 *  - Quản trị đã đăng kí "Email Google" cho GV → phải dùng đúng email đó.
 *  - Chưa đăng kí → dùng email đăng nhập OPEN-EDU, NẾU đó là hộp thư thật (không phải email tự đặt
 *    <tên đăng nhập>@<miền trường>, vd thuy@openlms.edu).
 *  - Không có cả hai → chưa kết nối được (nhờ quản trị đăng kí).
 */

const EMAIL_RE = /^[^\s@<>"(),;:]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function normEmail(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

export function isEmail(v: unknown): boolean {
  const e = normEmail(v);
  return e.length <= 254 && EMAIL_RE.test(e);
}

/** Email OPEN-EDU tự đặt (tên đăng nhập@miền trường, SĐT@parent.miền trường) — không phải hộp thư Google. */
export function isSyntheticEmail(email: unknown, domain: string): boolean {
  const e = normEmail(email);
  const d = normEmail(domain) || 'openlms.edu';
  return e.endsWith(`@${d}`) || e.endsWith(`.${d}`);
}

/** Gmail coi a.b@gmail.com và ab@gmail.com (và googlemail.com) là một hộp thư. */
function canonical(email: string): string {
  const e = normEmail(email);
  const at = e.lastIndexOf('@');
  if (at < 0) return e;
  const local = e.slice(0, at);
  const host = e.slice(at + 1);
  if (host === 'gmail.com' || host === 'googlemail.com') return `${local.split('+')[0].replace(/\./g, '')}@gmail.com`;
  return e;
}

export function sameGoogleEmail(a: unknown, b: unknown): boolean {
  const x = normEmail(a);
  const y = normEmail(b);
  return !!x && !!y && canonical(x) === canonical(y);
}

export interface ExpectedEmail { email: string; from: 'registered' | 'login' }

export function expectedGoogleEmail(o: { registered?: string | null; login?: string | null; domain: string }): ExpectedEmail | null {
  const reg = normEmail(o.registered);
  if (reg && isEmail(reg)) return { email: reg, from: 'registered' };
  const login = normEmail(o.login);
  if (login && isEmail(login) && !isSyntheticEmail(login, o.domain)) return { email: login, from: 'login' };
  return null;
}

/** Câu báo khi GV chọn nhầm tài khoản Google. */
export function wrongEmailMessage(got: string, expected: string): string {
  return `Thầy/cô vừa chọn tài khoản Google ${normEmail(got) || '(không rõ)'}, nhưng OPEN-EDU chỉ nhận ${normEmail(expected)}. ` +
    `Bấm Kết nối Google Tasks lần nữa và chọn đúng tài khoản ${normEmail(expected)}.`;
}

export interface IdClaims {
  iss?: unknown; aud?: unknown; exp?: unknown; email?: unknown; email_verified?: unknown; sub?: unknown;
}

function b64urlToText(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Đọc phần nội dung của id_token. KHÔNG kiểm chữ kí: chỉ dùng cho id_token máy chủ vừa nhận TRỰC TIẾP từ
 * https://oauth2.googleapis.com/token (kèm client secret) — Google cho phép bỏ bước kiểm chữ kí trong trường hợp này.
 */
export function decodeIdToken(idToken: unknown): IdClaims | null {
  if (typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const v = JSON.parse(b64urlToText(parts[1])) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as IdClaims) : null;
  } catch {
    return null;
  }
}

export type IdCheck =
  | { ok: true; email: string }
  | { ok: false; code: 'bad_token' | 'unverified' | 'wrong_email'; email?: string; message: string };

const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/** Kiểm tra id_token: đúng ứng dụng, còn hạn, email đã xác minh và TRÙNG email bắt buộc. */
export function checkIdToken(claims: IdClaims | null, o: { clientId: string; expected: string; nowSec: number }): IdCheck {
  const bad = { ok: false as const, code: 'bad_token' as const, message: 'Google trả về thông tin đăng nhập không hợp lệ. Thầy/cô thử kết nối lại.' };
  if (!claims) return bad;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!ISSUERS.has(String(claims.iss ?? '')) || !aud.includes(o.clientId)) return bad;
  if (typeof claims.exp !== 'number' || claims.exp < o.nowSec - 300) return bad;
  const email = normEmail(claims.email);
  if (!email) return { ok: false, code: 'unverified', message: 'Google không cho biết email của tài khoản. Thầy/cô thử kết nối lại và cho phép xem địa chỉ email.' };
  if (claims.email_verified !== true && claims.email_verified !== 'true') {
    return { ok: false, code: 'unverified', email, message: `Email ${email} chưa được Google xác minh nên chưa dùng được.` };
  }
  if (!sameGoogleEmail(email, o.expected)) return { ok: false, code: 'wrong_email', email, message: wrongEmailMessage(email, o.expected) };
  return { ok: true, email };
}
