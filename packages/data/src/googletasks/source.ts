/**
 * Google Tasks trên Tổng quan GV (SQL 38, docs/GOOGLE_TASKS.md).
 *  - Supabase: Edge Function `google-tasks` (giữ quyền, gọi Google); quản trị đăng kí email qua RPC google_email_*.
 *    Thiếu VITE_GOOGLE_CLIENT_ID hoặc chưa triển khai hàm → trạng thái "chưa bật" (thẻ trên Tổng quan tự ẩn).
 *  - Demo: googletasks/demo.ts.
 */
import type { DataSource, Profile } from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';
import { googleClientId } from '../export/gis';
import { readEnv } from '../env';
import {
  expectedGoogleEmail, isEmail, normEmail, sameGoogleEmail, wrongEmailMessage,
  type GTasksSnapshot, type GTasksStatus, type StaffGoogleEmail,
} from '../gtasks';
import { demoLoginEmail, demoSampleTasks, readDemoGTasks, writeDemoGTasks, type DemoGTasksStore } from './demo';

/** Lỗi có mã máy đọc (vd 'revoked', 'not_connected', 'wrong_email', 'no_email', 'not_configured'). */
export class GTasksError extends Error {
  constructor(message: string, readonly code: string, readonly status = 0) {
    super(message);
    this.name = 'GTasksError';
  }
}

export interface GTasksSource {
  status(): Promise<GTasksStatus>;
  /** Supabase: `code` từ cửa sổ Google. Demo: `demoEmail` — tài khoản chọn trong hộp chọn giả. */
  connect(arg: { code?: string; demoEmail?: string }): Promise<GTasksStatus>;
  list(): Promise<GTasksSnapshot>;
  disconnect(): Promise<GTasksStatus>;
  /** Quản trị. null = CSDL chưa chạy SQL 38. */
  staffEmails(): Promise<StaffGoogleEmail[] | null>;
  /** Quản trị: email rỗng / null = xoá đăng kí. */
  setEmail(userId: string, email: string | null): Promise<void>;
  /** Bản demo: các tài khoản Google "đang đăng nhập trên trình duyệt". Supabase: undefined. */
  demoAccounts?(): Promise<string[]>;
}

/** Email Google GV phải dùng, theo dòng ở trang Quản trị (đăng kí, hoặc email đăng nhập nếu là hộp thư thật). */
export function staffExpectedEmail(row: StaffGoogleEmail) {
  return expectedGoogleEmail({ registered: row.registeredEmail, login: row.loginEmail, domain: readEnv('VITE_STUDENT_EMAIL_DOMAIN') ?? 'openlms.edu' });
}

export const GTASKS_OFF: GTasksStatus = { configured: false, expectedEmail: null, emailFrom: null, connected: false };

const VI = /[à-ỹ]/i;

async function invokeError(error: unknown): Promise<GTasksError> {
  const e = error as { name?: string; message?: string; context?: { status?: number; json?: () => Promise<unknown>; clone?: () => { json: () => Promise<unknown> } } } | null;
  if (e?.name === 'FunctionsFetchError') {
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    return new GTasksError(online
      ? 'Chưa kết nối được máy chủ OPEN-EDU để lấy việc Google Tasks. Thử lại sau ít phút; nếu vẫn lỗi, báo quản trị trường.'
      : 'Máy đang mất mạng — có mạng lại, việc trên Google Tasks sẽ tự cập nhật.', 'network');
  }
  const ctx = e?.context;
  let body: { error?: unknown; code?: unknown } | null = null;
  try {
    const v = await (ctx?.clone ? ctx.clone().json() : ctx?.json?.());
    if (v && typeof v === 'object') body = v as { error?: unknown; code?: unknown };
  } catch { /* không phải JSON */ }
  const status = typeof ctx?.status === 'number' ? ctx.status : 0;
  // CSDL chưa cấp quyền cho hàm (SQL 38 thiếu dòng grant, SQL 61 thêm vào).
  if (typeof body?.error === 'string' && /^permission denied for/i.test(body.error)) {
    return new GTasksError('Máy chủ chưa mở quyền cho Google Tasks. Nhờ quản trị trường chạy tệp SQL 61 trên Supabase.', 'need_sql', status);
  }
  const msg = typeof body?.error === 'string' && VI.test(body.error) ? body.error : 'Chưa lấy được việc từ Google Tasks. Thử lại sau ít phút.';
  const code = typeof body?.code === 'string' ? body.code : status === 404 ? 'not_deployed' : 'error';
  return new GTasksError(msg, code, status);
}

class SupabaseGTasks implements GTasksSource {
  private async call<T>(body: Record<string, unknown>): Promise<T> {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.functions.invoke('google-tasks', { body });
    if (error) throw await invokeError(error);
    return data as T;
  }
  async status(): Promise<GTasksStatus> {
    if (!googleClientId()) return GTASKS_OFF;
    try {
      return await this.call<GTasksStatus>({ action: 'status' });
    } catch (e) {
      // Hàm chưa triển khai → coi như chưa bật (Tổng quan không hiện thẻ lỗi).
      if (e instanceof GTasksError && (e.code === 'not_deployed' || (e.status === 404 && e.code === 'NOT_FOUND'))) return GTASKS_OFF;
      throw e;
    }
  }
  async connect(arg: { code?: string }) {
    if (!arg.code) throw new GTasksError('Thiếu mã đăng nhập Google.', 'invalid');
    return this.call<GTasksStatus>({ action: 'connect', code: arg.code });
  }
  async list() { return this.call<GTasksSnapshot>({ action: 'list' }); }
  async disconnect() { return this.call<GTasksStatus>({ action: 'disconnect' }); }
  async staffEmails(): Promise<StaffGoogleEmail[] | null> {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.rpc('google_email_list');
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') return null;
      throw new Error(VI.test(error.message ?? '') ? error.message : 'Chưa tải được email Google của giáo viên.');
    }
    return (data as StaffGoogleEmail[] | null) ?? [];
  }
  async setEmail(userId: string, email: string | null) {
    const e = normEmail(email);
    if (e && !isEmail(e)) throw new Error(`Email Google "${e}" chưa đúng dạng (vd ten.gv@gmail.com).`);
    const sb = await getSupabaseClient();
    const { error } = await sb.rpc('google_email_set', { p_user: userId, p_email: e || null });
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') throw new Error('Cần chạy tệp SQL 38 trên Supabase để đăng kí email Google.');
      throw new Error(VI.test(error.message ?? '') ? error.message : 'Chưa lưu được email Google.');
    }
  }
}

class DemoGTasks implements GTasksSource {
  constructor(private ds: DataSource) {}
  private async me(): Promise<Profile> {
    const u = await this.ds.getCurrentUser();
    if (!u) throw new GTasksError('Cần đăng nhập trước.', 'unauthenticated');
    if (u.role !== 'teacher' && u.role !== 'admin') throw new GTasksError('Chỉ giáo viên và quản trị dùng được Google Tasks.', 'forbidden');
    return u;
  }
  private expected(u: Profile) {
    return expectedGoogleEmail({ registered: readDemoGTasks().emails[u.id], login: demoLoginEmail(u.username), domain: 'openlms.edu' });
  }
  async status(): Promise<GTasksStatus> {
    const u = await this.me();
    const s = readDemoGTasks();
    const exp = this.expected(u);
    let link: DemoGTasksStore['links'][string] | undefined = s.links[u.id];
    if (link && (!exp || !sameGoogleEmail(link.email, exp.email))) {
      delete s.links[u.id];
      writeDemoGTasks(s);
      link = undefined;
    }
    return {
      configured: true, expectedEmail: exp?.email ?? null, emailFrom: exp?.from ?? null, connected: !!link,
      ...(link ? { googleEmail: link.email, connectedAt: link.at } : {}),
      ...(link?.syncAt ? { lastSyncAt: link.syncAt } : {}),
    };
  }
  async demoAccounts(): Promise<string[]> {
    const u = await this.me();
    const exp = this.expected(u)?.email;
    return [...(exp ? [exp] : []), `${(u.username ?? 'giaovien').toLowerCase()}.canhan@gmail.com`];
  }
  async connect(arg: { demoEmail?: string }) {
    const u = await this.me();
    const exp = this.expected(u);
    if (!exp) throw new GTasksError('Quản trị trường chưa đăng kí email Google cho thầy/cô (Quản trị → Tài khoản → Giáo viên → Email Google).', 'no_email');
    const got = normEmail(arg.demoEmail);
    if (!sameGoogleEmail(got, exp.email)) throw new GTasksError(wrongEmailMessage(got, exp.email), 'wrong_email', 403);
    const s = readDemoGTasks();
    s.links[u.id] = { email: got, at: new Date().toISOString() };
    if (!s.tasks[u.id]) s.tasks[u.id] = demoSampleTasks();
    writeDemoGTasks(s);
    return this.status();
  }
  async list(): Promise<GTasksSnapshot> {
    const u = await this.me();
    const st = await this.status();
    if (!st.connected || !st.googleEmail) throw new GTasksError('Thầy/cô chưa kết nối Google Tasks.', 'not_connected', 409);
    const s = readDemoGTasks();
    const tasks = s.tasks[u.id] ?? [];
    const syncedAt = new Date().toISOString();
    s.links[u.id] = { ...s.links[u.id], syncAt: syncedAt };
    writeDemoGTasks(s);
    const lists = [...new Map(tasks.map((t) => [t.listId, { id: t.listId, title: t.listTitle }])).values()];
    return { email: st.googleEmail, lists, tasks, syncedAt, truncated: false };
  }
  async disconnect() {
    const u = await this.me();
    const s = readDemoGTasks();
    delete s.links[u.id];
    writeDemoGTasks(s);
    return this.status();
  }
  async staffEmails(): Promise<StaffGoogleEmail[]> {
    const s = readDemoGTasks();
    const users = (await this.ds.listDemoUsers()).filter((u) => u.role === 'teacher' || u.role === 'admin');
    return users.map((u) => ({
      userId: u.id,
      registeredEmail: s.emails[u.id] ?? null,
      loginEmail: demoLoginEmail(u.username),
      googleEmail: s.links[u.id]?.email ?? null,
      connectedAt: s.links[u.id]?.at ?? null,
      lastSyncAt: s.links[u.id]?.syncAt ?? null,
    }));
  }
  async setEmail(userId: string, email: string | null) {
    const me = await this.me();
    if (me.role !== 'admin') throw new Error('Chỉ quản trị trường đăng kí được email Google cho giáo viên.');
    const e = normEmail(email);
    if (e && !isEmail(e)) throw new Error(`Email Google "${e}" chưa đúng dạng (vd ten.gv@gmail.com).`);
    const s = readDemoGTasks();
    if (e) s.emails[userId] = e;
    else delete s.emails[userId];
    if (e && s.links[userId] && !sameGoogleEmail(s.links[userId].email, e)) delete s.links[userId];
    writeDemoGTasks(s);
  }
}

const cache = new WeakMap<DataSource, GTasksSource>();
export function getGTasks(ds: DataSource): GTasksSource {
  let s = cache.get(ds);
  if (!s) {
    s = ds.mode === 'demo' ? new DemoGTasks(ds) : new SupabaseGTasks();
    cache.set(ds, s);
  }
  return s;
}
