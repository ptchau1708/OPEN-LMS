/**
 * Edge Function `school-admin` — Phase 5 (docs/PHASE5_API.md). Việc cần quyền Auth admin (service role):
 *
 *   { action: 'register-parent', login, password, name, code, relation? }   (KHÔNG cần đăng nhập)
 *       Kiểm tra mã liên kết TRƯỚC, rồi tạo tài khoản phụ huynh (email hoặc <SĐT>@parent.<miền>, đã xác nhận),
 *       gọi v2.redeem_guardian_code thay phụ huynh. Mã sai → không tạo tài khoản. → { ok, userId }
 *   { action: 'sign-up', wantRole, login, password, name, note? }           (KHÔNG cần đăng nhập)
 *       Người mới tự đăng kí (docs/DUYET_TAI_KHOAN.md): tạo tài khoản KHÔNG có vai trò → vào danh sách chờ duyệt
 *       (v2.signup_requests, SQL 39). Quản trị duyệt thì mới có hồ sơ và dùng được. → { ok }
 *   { action: 'create-teacher', name, username?, password? }                (admin)  → AccountSlip (mật khẩu tạm)
 *   { action: 'create-students', classId, names: string[] }                 (admin)  → { slips: AccountSlip[] }
 *   { action: 'reset-password', userId }     (admin: mọi TK; GVCN: HS lớp mình + phụ huynh của các em) → AccountSlip
 *       Phụ huynh / GV / admin nhận mật khẩu tạm (app_metadata.must_change_password = true).
 *   { action: 'card-login', token }          (KHÔNG cần đăng nhập) thẻ QR của học sinh (SQL 42) → { tokenHash } dùng một lần,
 *       app đổi lấy phiên bằng auth.verifyOtp. Mã trên thẻ dài 256 bit, chỉ lưu mã băm; huỷ / làm lại thẻ là mã cũ hết dùng.
 *   { action: 'password-changed' }           (người đã đăng nhập, sau khi tự đổi mật khẩu) → bỏ cờ bắt đổi
 *
 * Mật khẩu chỉ trả về một lần trong phản hồi (để in phiếu), không lưu dạng chữ ở đâu cả.
 * Miền email HS/GV: STUDENT_EMAIL_DOMAIN (mặc định openlms.edu) — trùng VITE_STUDENT_EMAIL_DOMAIN của app.
 * config.toml: verify_jwt = false (register-parent, sign-up, card-login không có JWT); các action khác tự kiểm tra bằng requireCaller.
 */
import { HttpError, isObject, readJsonObject, serveJson } from '../_shared/http.ts';
import { adminClient, fromPgError, requireCaller } from '../_shared/supabase.ts';

const DOMAIN = (Deno.env.get('STUDENT_EMAIL_DOMAIN') ?? 'openlms.edu').toLowerCase();
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]/g, '');
}
function givenName(full: string): string {
  const w = full.trim().split(/\s+/);
  for (let i = w.length - 1; i >= 0; i--) { const s = fold(w[i]); if (s) return s.slice(0, 12); }
  return 'hs';
}
function password(): string {
  const a = new Uint32Array(6);
  crypto.getRandomValues(a);
  let s = String(1 + (a[0] % 9));
  for (let i = 1; i < 6; i++) s += String(a[i] % 10);
  return s === '123456' || /^(\d)\1{5}$/.test(s) ? password() : s;
}
/** Mật khẩu tạm cho GV / phụ huynh / quản trị: 10 kí tự chữ thường + số, bỏ kí tự dễ nhầm (0 o 1 l i). */
function tempPassword(): string {
  const ABC = 'abcdefghjkmnpqrstuvwxyz';
  const NUM = '23456789';
  const a = new Uint32Array(10);
  crypto.getRandomValues(a);
  const s = Array.from(a, (x, i) => (i % 5 === 4 ? NUM : ABC + NUM)[x % (i % 5 === 4 ? NUM.length : ABC.length + NUM.length)]).join('');
  return /[a-z]/.test(s) ? s : tempPassword();
}
function str(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

async function usernameTaken(u: string): Promise<boolean> {
  const { data, error } = await adminClient().from('profiles').select('id').eq('username', u).maybeSingle();
  if (error) throw fromPgError(error);
  return !!data;
}

async function createAuthUser(email: string, pw: string, name: string, app: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await adminClient().auth.admin.createUser({
    email, password: pw, email_confirm: true, user_metadata: { ...extra, name }, app_metadata: app,
  });
  if (error || !data.user) {
    if (/already|exists|registered/i.test(error?.message ?? '')) throw new HttpError(409, 'Tài khoản này đã có trên hệ thống.', 'exists');
    console.error('createUser', error);
    throw new HttpError(500, 'Chưa tạo được tài khoản, thử lại sau nhé.', 'auth');
  }
  return data.user.id;
}

/** Email (chữ thường) hoặc số điện thoại Việt Nam 10 số; sai dạng → báo lỗi. */
function normalizeLogin(raw: string): string {
  if (raw.includes('@')) {
    const e = raw.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, 'Email chưa đúng dạng.', 'invalid');
    return e;
  }
  const p = raw.replace(/[\s.\-()]/g, '').replace(/^\+84/, '0');
  if (!/^0\d{9}$/.test(p)) throw new HttpError(400, 'Số điện thoại cần 10 chữ số, bắt đầu bằng 0.', 'invalid');
  return p;
}

async function ipHash(req: Request): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`openedu:${ip || 'khong-ro'}`));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Người mới tự đăng kí: chỉ tạo tài khoản đăng nhập + yêu cầu chờ duyệt, KHÔNG cấp vai trò nào. */
async function signUp(req: Request, b: Record<string, unknown>) {
  const role = str(b.wantRole, 20);
  if (!['teacher', 'parent', 'student'].includes(role)) throw new HttpError(400, 'Chọn thầy/cô là giáo viên, phụ huynh hay học sinh nhé.', 'invalid');
  const name = str(b.name, 80);
  const note = str(b.note, 300);
  const pw = typeof b.password === 'string' ? b.password : '';
  if (name.length < 2) throw new HttpError(400, 'Nhập họ và tên nhé.', 'invalid');
  if (pw.length < 6 || pw.length > 72) throw new HttpError(400, 'Mật khẩu cần 6–72 kí tự.', 'invalid');
  const login = normalizeLogin(str(b.login, 120));
  const email = login.includes('@') ? login : `${login}@parent.${DOMAIN}`;
  // Địa chỉ của hệ thống (<tên>@openlms.edu…) chỉ nhà trường tạo được.
  if (login.includes('@') && (login.endsWith(`@${DOMAIN}`) || login.endsWith(`@parent.${DOMAIN}`))) {
    throw new HttpError(400, 'Dùng email của mình (ví dụ ten@gmail.com) hoặc số điện thoại nhé.', 'invalid');
  }
  const db = adminClient();
  // Cổng chống đăng kí ồ ạt. CSDL chưa chạy SQL 39 → chưa mở đăng kí (nếu không, tài khoản mới sẽ dùng được ngay).
  const gate = await db.rpc('signup_gate', { p_ip_hash: await ipHash(req) });
  if (gate.error) {
    if (['PGRST202', '42883'].includes(gate.error.code ?? '')) throw new HttpError(503, 'Trường chưa mở phần tự đăng kí. Xin liên hệ quản trị trường.', 'not_ready');
    throw fromPgError(gate.error);
  }
  if (await usernameTaken(login)) throw new HttpError(409, 'Email / số điện thoại này đã có tài khoản. Bấm “Đăng nhập” hoặc “Quên mật khẩu”.', 'exists');
  const id = await createAuthUser(email, pw, name, {}, { role, note });
  const { error } = await db.rpc('signup_submit', { p_user: id, p_name: name, p_login: email, p_role: role, p_note: note });
  if (error) {
    await db.auth.admin.deleteUser(id).catch(() => undefined);
    throw fromPgError(error);
  }
  return { ok: true };
}

async function registerParent(b: Record<string, unknown>) {
  const raw = str(b.login, 120);
  const name = str(b.name, 80);
  const pw = typeof b.password === 'string' ? b.password : '';
  const code = str(b.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!name) throw new HttpError(400, 'Bố mẹ nhập tên hiển thị nhé.', 'invalid');
  if (pw.length < 6 || pw.length > 72) throw new HttpError(400, 'Mật khẩu cần 6–72 kí tự.', 'invalid');
  const login = normalizeLogin(raw);
  if (!CODE_RE.test(code)) throw new HttpError(400, 'Mã chưa đúng. Bố mẹ kiểm tra lại 8 kí tự trên phiếu nhé.', 'invalid');
  const db = adminClient();
  const { data: c, error } = await db.from('guardian_codes').select('code, used_at, revoked_at, expires_at').eq('code', code).maybeSingle();
  if (error) throw fromPgError(error);
  const row = c as { used_at: string | null; revoked_at: string | null; expires_at: string } | null;
  if (!row || row.used_at || row.revoked_at || Date.parse(row.expires_at) <= Date.now()) {
    throw new HttpError(400, !row ? 'Mã chưa đúng. Bố mẹ kiểm tra lại 8 kí tự trên phiếu nhé.' : row.used_at ? 'Mã này đã được dùng. Xin nhờ thầy/cô cấp mã mới.' : 'Mã đã hết hạn hoặc bị thu hồi. Xin nhờ thầy/cô cấp mã mới.', 'invalid_code');
  }
  if (await usernameTaken(login)) throw new HttpError(409, 'Email / số điện thoại này đã có tài khoản. Bố mẹ đăng nhập rồi nhập mã nhé.', 'exists');
  const email = login.includes('@') ? login : `${login}@parent.${DOMAIN}`;
  const id = await createAuthUser(email, pw, name, { role: 'parent', username: login });
  const { error: re } = await db.rpc('redeem_guardian_code', { p_code: code, p_relation: str(b.relation, 30) || null, p_parent: id });
  if (re) {
    await db.auth.admin.deleteUser(id).catch(() => undefined);
    throw fromPgError(re);
  }
  return { ok: true, userId: id };
}

async function requireAdmin(req: Request) {
  const c = await requireCaller(req);
  if (c.role !== 'admin') throw new HttpError(403, 'Chỉ quản trị trường mới làm được việc này.', 'forbidden');
  return c;
}

async function createTeacher(b: Record<string, unknown>) {
  const name = str(b.name, 80);
  if (!name) throw new HttpError(400, 'Nhập họ tên giáo viên.', 'invalid');
  const words = name.split(/\s+/).map(fold).filter(Boolean);
  let username = str(b.username, 64).toLowerCase().replace(/\s+/g, '');
  if (!username) {
    const base = words[words.length - 1] + words.slice(0, -1).map((w) => w[0]).join('');
    username = base;
    for (let i = 2; await usernameTaken(username); i++) username = `${base}${i}`;
  } else if (await usernameTaken(username)) throw new HttpError(409, `Tên đăng nhập “${username}” đã có người dùng.`, 'exists');
  const pw = str(b.password, 72) || tempPassword();
  if (pw.length < 6) throw new HttpError(400, 'Mật khẩu cần ít nhất 6 kí tự.', 'invalid');
  const email = username.includes('@') ? username : `${username}@${DOMAIN}`;
  const id = await createAuthUser(email, pw, name, { role: 'teacher', username: username.split('@')[0], must_change_password: true });
  return { userId: id, role: 'teacher', name, username, password: pw, temporary: true };
}

async function createStudents(req: Request, b: Record<string, unknown>) {
  const caller = await requireCaller(req);
  const classId = str(b.classId, 128);
  const names = (Array.isArray(b.names) ? b.names : []).map((n) => str(n, 80)).filter(Boolean);
  if (!names.length) throw new HttpError(400, 'Danh sách trống. Dán mỗi dòng một họ tên nhé.', 'invalid');
  if (names.length > 60) throw new HttpError(400, 'Mỗi lần tạo tối đa 60 em.', 'invalid');
  const db = adminClient();
  const { data: cls, error } = await db.from('classes').select('id, name, grade').eq('id', classId).maybeSingle();
  if (error) throw fromPgError(error);
  if (!cls) throw new HttpError(404, 'Không tìm thấy lớp này.', 'not_found');
  const { data: owner } = await db.from('classes').select('teacher_id').eq('id', classId).maybeSingle();
  const isOwner = caller.role === 'teacher' && (owner as { teacher_id: string | null } | null)?.teacher_id === caller.id;
  if (caller.role !== 'admin' && !isOwner) throw new HttpError(403, 'Thầy/cô chỉ tạo học sinh cho lớp mình chủ nhiệm.', 'forbidden');
  const { count } = await db.from('profiles').select('id', { count: 'exact', head: true }).eq('class_id', classId).eq('role', 'student');
  const c = cls as { id: string; name: string; grade: number };
  const clsSlug = fold(c.name) || 'lop';
  let n = (count ?? 0) + 1;
  const slips = [];
  for (const name of names) {
    const base = givenName(name) + clsSlug;
    let k = n;
    let u = `${base}${k}`;
    while (await usernameTaken(u)) u = `${base}${++k}`;
    const pw = password();
    const id = await createAuthUser(`${u}@${DOMAIN}`, pw, name, { role: 'student', username: u, grade: c.grade, class_id: c.id });
    const { error: me } = await db.from('class_members').upsert({ class_id: c.id, user_id: id, role: 'student' });
    if (me) throw fromPgError(me);
    slips.push({ userId: id, role: 'student', name, username: u, password: pw, classId: c.id, className: c.name });
    n++;
  }
  return { slips };
}

/**
 * Cấp lại mật khẩu (docs/MAT_KHAU.md).
 * - Quản trị: mọi tài khoản.
 * - GV chủ nhiệm: học sinh lớp mình và phụ huynh của học sinh lớp mình.
 * Phụ huynh / GV / quản trị nhận mật khẩu TẠM: lần đăng nhập sau bị bắt đổi (app_metadata.must_change_password).
 * Học sinh không bị bắt đổi (mật khẩu trên phiếu là mật khẩu của em — trẻ nhỏ tự đặt dễ quên).
 */
async function resetPassword(req: Request, b: Record<string, unknown>) {
  const caller = await requireCaller(req);
  const userId = str(b.userId, 64);
  const db = adminClient();
  const { data: p, error } = await db.from('profiles').select('id, role, name, username, class_id, classes:classes!profiles_class_id_fkey(name, teacher_id)').eq('id', userId).maybeSingle();
  if (error) throw fromPgError(error);
  if (!p) throw new HttpError(404, 'Không tìm thấy tài khoản này.', 'not_found');
  const u = p as unknown as { id: string; role: string; name: string; username: string | null; class_id: string | null; classes: { name: string; teacher_id: string | null } | null };
  let ok = caller.role === 'admin';
  if (!ok && caller.role === 'teacher') {
    if (u.role === 'student') ok = u.classes?.teacher_id === caller.id;
    else if (u.role === 'parent') {
      const { data: links, error: le } = await db.from('guardian_links').select('student_id').eq('parent_id', u.id);
      if (le) throw fromPgError(le);
      const ids = ((links ?? []) as { student_id: string }[]).map((l) => l.student_id);
      if (ids.length) {
        const { data: kids, error: ke } = await db.from('profiles').select('id, classes:classes!profiles_class_id_fkey(teacher_id)').in('id', ids);
        if (ke) throw fromPgError(ke);
        ok = ((kids ?? []) as unknown as { classes: { teacher_id: string | null } | null }[]).some((k) => k.classes?.teacher_id === caller.id);
      }
    }
  }
  if (!ok) throw new HttpError(403, 'Thầy/cô chỉ cấp lại mật khẩu cho học sinh lớp mình chủ nhiệm và phụ huynh của các em.', 'forbidden');
  if (u.id === caller.id) throw new HttpError(400, 'Muốn đổi mật khẩu của chính mình, thầy/cô dùng mục Đổi mật khẩu.', 'invalid');
  const temp = u.role !== 'student';
  const pw = temp ? tempPassword() : password();
  const { data: au, error: ge } = await db.auth.admin.getUserById(u.id);
  if (ge || !au.user) throw new HttpError(404, 'Tài khoản này chưa có trong hệ thống đăng nhập.', 'not_found');
  // Giữ role / username trong app_metadata khớp hồ sơ: trigger v2.sync_auth_app_meta nạp lại role từ app_metadata khi nó đổi.
  const meta = { ...(au.user.app_metadata ?? {}), role: u.role, ...(u.username ? { username: u.username } : {}), must_change_password: temp };
  const { error: ue } = await db.auth.admin.updateUserById(u.id, { password: pw, app_metadata: meta });
  if (ue) throw new HttpError(500, 'Chưa đặt lại được mật khẩu.', 'auth');
  return { userId: u.id, role: u.role, name: u.name, username: u.username ?? au.user.email ?? '', password: pw, temporary: temp, ...(u.class_id && u.role === 'student' ? { classId: u.class_id, className: u.classes?.name } : {}) };
}

/** Học sinh vào bằng thẻ QR: mã trên thẻ → đường dẫn đăng nhập dùng một lần (không gửi email). */
async function cardLogin(b: Record<string, unknown>) {
  const token = str(b.token, 80).toLowerCase();
  const bad = () => new HttpError(400, 'Thẻ này không còn dùng được. Em nhờ thầy/cô làm thẻ mới nhé.', 'bad_card');
  if (!/^[0-9a-f]{64}$/.test(token)) throw bad();
  const db = adminClient();
  const { data: id, error } = await db.rpc('login_card_use', { p_token: token });
  if (error) {
    if (['PGRST202', '42883'].includes(error.code ?? '')) throw new HttpError(503, 'Trường chưa mở phần thẻ QR. Em đăng nhập bằng tên và mật khẩu nhé.', 'not_ready');
    throw fromPgError(error);
  }
  if (typeof id !== 'string') throw bad();
  const { data: au, error: ge } = await db.auth.admin.getUserById(id);
  if (ge || !au.user?.email) throw bad();
  const { data: link, error: le } = await db.auth.admin.generateLink({ type: 'magiclink', email: au.user.email });
  const tokenHash = link?.properties?.hashed_token;
  if (le || !tokenHash) {
    console.error('card-login', le?.message);
    throw new HttpError(500, 'Chưa vào được bằng thẻ. Em thử lại nhé.', 'auth');
  }
  return { tokenHash };
}

/** Người dùng vừa đổi mật khẩu (app đã đổi bằng phiên của chính họ) → bỏ cờ “bắt đổi mật khẩu”. */
async function passwordChanged(req: Request) {
  const caller = await requireCaller(req);
  const db = adminClient();
  const { data: au, error } = await db.auth.admin.getUserById(caller.id);
  if (error || !au.user) throw new HttpError(404, 'Không tìm thấy tài khoản.', 'not_found');
  if (!au.user.app_metadata?.must_change_password) return { ok: true };
  const meta = { ...au.user.app_metadata, role: caller.role, must_change_password: false };
  const { error: ue } = await db.auth.admin.updateUserById(caller.id, { app_metadata: meta });
  if (ue) throw new HttpError(500, 'Chưa cập nhật được tài khoản.', 'auth');
  return { ok: true };
}

serveJson(async (req) => {
  const b = await readJsonObject(req, 64_000);
  if (!isObject(b)) throw new HttpError(400, 'Yêu cầu không hợp lệ.', 'invalid');
  switch (b.action) {
    case 'register-parent': return registerParent(b);
    case 'sign-up': return signUp(req, b);
    case 'card-login': return cardLogin(b);
    case 'create-teacher': await requireAdmin(req); return createTeacher(b);
    case 'create-students': return createStudents(req, b);
    case 'reset-password': return resetPassword(req, b);
    case 'password-changed': return passwordChanged(req);
    default: throw new HttpError(400, 'Thao tác không hỗ trợ.', 'invalid');
  }
});
