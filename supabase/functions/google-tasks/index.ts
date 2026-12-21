/**
 * Edge Function `google-tasks` — việc của GV trên Google Tasks hiện ở Tổng quan (SQL 38, docs/GOOGLE_TASKS.md).
 *
 * Vào (POST, GV / quản trị đã đăng nhập OPEN-EDU): { action, code? }
 *   'status'     → GTasksStatus   (đã cài chưa, email Google bắt buộc, đã kết nối chưa)
 *   'connect'    { code } → GTasksStatus  Đổi mã đăng nhập Google (cửa sổ bật lên, luồng "code") lấy token; CHỈ nhận khi
 *                 email của tài khoản Google TRÙNG email bắt buộc (quản trị đăng kí, hoặc email đăng nhập nếu là hộp thư thật).
 *   'list'       → GTasksSnapshot  Việc chưa xong (chỉ đọc, tasks.readonly). App gọi lại mỗi 2 phút khi Tổng quan đang mở.
 *   'disconnect' → GTasksStatus   Thu hồi quyền ở Google và xoá kết nối.
 *
 * Secrets (Supabase → Edge Functions → Secrets):
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET — OAuth client loại "Web application" (Google Cloud). Thiếu → status.configured = false.
 *   STUDENT_EMAIL_DOMAIN (mặc định openlms.edu) — email đăng nhập ở miền này là email tự đặt, không phải hộp thư Google.
 * Triển khai:  npx supabase@latest functions deploy google-tasks --project-ref <ref> --use-api
 * Refresh token được mã hoá (AES-GCM, khoá suy từ GOOGLE_CLIENT_SECRET) trước khi lưu vào v2.google_task_links.
 */
import { HttpError, readJsonObject, serveJson } from '../_shared/http.ts';
import { adminClient, fromPgError, isStaff, requireCaller, type Caller } from '../_shared/supabase.ts';
import {
  GoogleError, TASKS_SCOPE, checkIdToken, decodeIdToken, exchangeCode, expectedGoogleEmail, fetchOpenTasks, openToken,
  refreshAccessToken, revokeToken, sameGoogleEmail, sealToken,
  type ExpectedEmail, type FetchLike, type GTasksSnapshot, type GTasksStatus, type OAuthClient,
} from '../_shared/gtasks/index.ts';

const googleFetch: FetchLike = (url, init) => fetch(url, init);

/** Access token còn hạn của từng người (trong bộ nhớ của lần chạy hàm; mất khi hàm nguội — không sao). */
const accessCache = new Map<string, { token: string; expiresAt: number; email: string }>();

interface LinkRow { google_email: string; refresh_token: string; scope: string; connected_at: string; last_sync_at: string | null; last_error: string | null }

function oauthClient(): OAuthClient | null {
  const clientId = (Deno.env.get('GOOGLE_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '').trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function needClient(): OAuthClient {
  const c = oauthClient();
  if (!c) throw new HttpError(503, 'Trường chưa bật kết nối Google Tasks (máy chủ thiếu GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Báo quản trị trường.', 'not_configured');
  return c;
}

/** GoogleError → HttpError (câu tiếng Việt giữ nguyên). */
function fromGoogle(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof GoogleError) {
    const status = e.code === 'revoked' || e.code === 'expired_code' ? 409
      : e.code === 'scope' ? 403
      : e.code === 'rate' ? 429
      : e.code === 'config' || e.code === 'api_disabled' || e.code === 'redirect_mismatch' ? 503
      : 502;
    return new HttpError(status, e.message, e.code);
  }
  console.error('google-tasks', e);
  return new HttpError(502, 'Chưa lấy được việc từ Google. Thử lại sau ít phút.', 'google');
}

async function expectedFor(me: Caller): Promise<ExpectedEmail | null> {
  const db = adminClient();
  const reg = await db.from('google_emails').select('email').eq('user_id', me.id).maybeSingle();
  if (reg.error) throw fromPgError(reg.error);
  const au = await db.auth.admin.getUserById(me.id);
  return expectedGoogleEmail({
    registered: (reg.data as { email?: string } | null)?.email ?? null,
    login: au.data?.user?.email ?? null,
    domain: Deno.env.get('STUDENT_EMAIL_DOMAIN') ?? 'openlms.edu',
  });
}

async function readLink(userId: string): Promise<LinkRow | null> {
  const r = await adminClient().from('google_task_links').select('google_email, refresh_token, scope, connected_at, last_sync_at, last_error').eq('user_id', userId).maybeSingle();
  if (r.error) throw fromPgError(r.error);
  return (r.data as LinkRow | null) ?? null;
}

async function dropLink(userId: string, link: LinkRow | null, client: OAuthClient | null): Promise<void> {
  accessCache.delete(userId);
  if (link && client) {
    const refresh = await openToken(link.refresh_token, client.clientSecret);
    if (refresh) await revokeToken(googleFetch, refresh);
  }
  const r = await adminClient().from('google_task_links').delete().eq('user_id', userId);
  if (r.error) throw fromPgError(r.error);
}

async function noteSync(userId: string, error: string | null): Promise<void> {
  await adminClient().from('google_task_links')
    .update(error ? { last_error: error.slice(0, 500) } : { last_sync_at: new Date().toISOString(), last_error: null })
    .eq('user_id', userId);
}

async function status(me: Caller): Promise<GTasksStatus> {
  const client = oauthClient();
  const exp = await expectedFor(me);
  let link = await readLink(me.id);
  // Email bắt buộc đã đổi (quản trị sửa) → kết nối bằng tài khoản cũ không còn hợp lệ.
  if (link && (!exp || !sameGoogleEmail(link.google_email, exp.email))) {
    await dropLink(me.id, link, client);
    link = null;
  }
  return {
    configured: !!client,
    expectedEmail: exp?.email ?? null,
    emailFrom: exp?.from ?? null,
    connected: !!link,
    ...(link ? { googleEmail: link.google_email, connectedAt: link.connected_at } : {}),
    ...(link?.last_sync_at ? { lastSyncAt: link.last_sync_at } : {}),
    ...(link?.last_error ? { lastError: link.last_error } : {}),
  };
}

/** Địa chỉ trả về khi đổi mã: origin của trang (theo hướng dẫn của Google cho cửa sổ bật lên), dự phòng 'postmessage'. */
function redirectUris(req: Request): string[] {
  const origin = (req.headers.get('Origin') ?? '').trim();
  return /^https?:\/\/[^/\s]+$/.test(origin) ? [origin, 'postmessage'] : ['postmessage'];
}

async function connect(me: Caller, code: string, req: Request): Promise<GTasksStatus> {
  const client = needClient();
  const exp = await expectedFor(me);
  if (!exp) throw new HttpError(409, 'Quản trị trường chưa đăng kí email Google cho thầy/cô (Quản trị → Tài khoản → Giáo viên → Email Google).', 'no_email');
  let tokens;
  try {
    tokens = await exchangeCode(googleFetch, client, code, redirectUris(req));
  } catch (e) {
    throw fromGoogle(e);
  }
  const check = checkIdToken(decodeIdToken(tokens.idToken), { clientId: client.clientId, expected: exp.email, nowSec: Math.floor(Date.now() / 1000) });
  if (!check.ok) {
    await revokeToken(googleFetch, tokens.refreshToken ?? tokens.accessToken);
    throw new HttpError(403, check.message, check.code);
  }
  if (tokens.scopes.length && !tokens.scopes.includes(TASKS_SCOPE)) {
    await revokeToken(googleFetch, tokens.refreshToken ?? tokens.accessToken);
    throw new HttpError(403, 'Thầy/cô chưa cho phép OPEN-EDU xem Google Tasks. Bấm Kết nối Google Tasks lại và đánh dấu ô cho phép xem việc cần làm (Google Tasks).', 'scope');
  }
  const old = await readLink(me.id);
  let sealed: string;
  if (tokens.refreshToken) {
    sealed = await sealToken(tokens.refreshToken, client.clientSecret);
  } else if (old && sameGoogleEmail(old.google_email, check.email) && (await openToken(old.refresh_token, client.clientSecret))) {
    sealed = old.refresh_token; // Google không cấp lại refresh token khi thầy/cô đã đồng ý trước đó — dùng cái đang có.
  } else {
    await revokeToken(googleFetch, tokens.accessToken);
    throw new HttpError(409, 'Google chưa cấp quyền dài hạn cho OPEN-EDU. Thầy/cô bấm Kết nối Google Tasks lần nữa (lần này Google sẽ hỏi lại quyền).', 'no_refresh');
  }
  const up = await adminClient().from('google_task_links').upsert({
    user_id: me.id, google_email: check.email, refresh_token: sealed, scope: tokens.scopes.join(' '),
    connected_at: new Date().toISOString(), last_sync_at: null, last_error: null,
  }, { onConflict: 'user_id' });
  if (up.error) throw fromPgError(up.error);
  accessCache.set(me.id, { token: tokens.accessToken, expiresAt: tokens.expiresAt, email: check.email });
  return status(me);
}

async function accessToken(me: Caller, link: LinkRow, client: OAuthClient, fresh = false): Promise<string> {
  const c = accessCache.get(me.id);
  if (!fresh && c && c.expiresAt > Date.now() && sameGoogleEmail(c.email, link.google_email)) return c.token;
  const refresh = await openToken(link.refresh_token, client.clientSecret);
  if (!refresh) {
    await dropLink(me.id, null, null);
    throw new HttpError(409, 'Kết nối Google Tasks cần làm lại (khoá của máy chủ đã đổi). Thầy/cô bấm Kết nối Google Tasks.', 'revoked');
  }
  try {
    const t = await refreshAccessToken(googleFetch, client, refresh);
    accessCache.set(me.id, { token: t.accessToken, expiresAt: t.expiresAt, email: link.google_email });
    return t.accessToken;
  } catch (e) {
    if (e instanceof GoogleError && e.code === 'revoked') await dropLink(me.id, null, null); // thầy/cô đã gỡ quyền ở tài khoản Google
    throw fromGoogle(e);
  }
}

async function list(me: Caller): Promise<GTasksSnapshot> {
  const client = needClient();
  const st = await status(me); // kiểm lại email bắt buộc trước mỗi lần đồng bộ
  const link = st.connected ? await readLink(me.id) : null;
  if (!link) throw new HttpError(409, 'Thầy/cô chưa kết nối Google Tasks.', 'not_connected');
  try {
    let token = await accessToken(me, link, client);
    let got;
    try {
      got = await fetchOpenTasks(googleFetch, token);
    } catch (e) {
      if (!(e instanceof GoogleError) || e.code !== 'revoked') throw e;
      token = await accessToken(me, link, client, true); // access token vừa hết hạn sớm → xin cái mới, thử một lần nữa
      got = await fetchOpenTasks(googleFetch, token);
    }
    await noteSync(me.id, null);
    return { email: link.google_email, lists: got.lists, tasks: got.tasks, truncated: got.truncated, syncedAt: new Date().toISOString() };
  } catch (e) {
    const h = fromGoogle(e);
    if (h.code !== 'revoked') await noteSync(me.id, h.message).catch(() => undefined);
    throw h;
  }
}

serveJson(async (req) => {
  const me = await requireCaller(req);
  if (!isStaff(me)) throw new HttpError(403, 'Chỉ giáo viên và quản trị dùng được Google Tasks.', 'forbidden');
  const body = await readJsonObject(req, 8 * 1024);
  const action = String(body.action ?? '');
  if (action === 'status') return status(me);
  if (action === 'list') return list(me);
  if (action === 'disconnect') {
    await dropLink(me.id, await readLink(me.id), oauthClient());
    return status(me);
  }
  if (action === 'connect') {
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!code || code.length > 2048) throw new HttpError(400, 'Thiếu mã đăng nhập Google.', 'invalid');
    return connect(me, code, req);
  }
  throw new HttpError(400, 'Yêu cầu không hợp lệ.', 'invalid');
});
