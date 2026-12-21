/**
 * Gọi Google (OAuth 2.0 + Tasks API v1) trên một `fetch` tiêm vào — Edge Function `google-tasks` dùng, kiểm thử bằng
 * phản hồi giả. Mã THUẦN. ⚠ Chưa thử với Google thật.
 *
 *  - Đổi mã đăng nhập (luồng "code", cửa sổ bật lên của Google Identity Services) lấy access token + refresh token.
 *    Google chỉ cấp refresh token ở LẦN ĐẦU thầy/cô đồng ý → khi ngắt kết nối phải thu hồi để lần sau được cấp lại.
 *  - Chỉ đọc (tasks.readonly): danh sách việc, việc CHƯA XONG (kể cả việc giao từ Gmail / Tài liệu / Chat).
 */
import type { GTask, GTaskList } from './types';

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const TASKS_API = 'https://tasks.googleapis.com/tasks/v1';
export const TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks.readonly';
/** Phạm vi xin khi kết nối: email (để kiểm đúng tài khoản) + chỉ xem việc. */
export const GTASKS_SCOPES = ['openid', 'email', TASKS_SCOPE] as const;

export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) =>
  Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export type GoogleErrorCode = 'network' | 'revoked' | 'expired_code' | 'redirect_mismatch' | 'config' | 'api_disabled' | 'scope' | 'rate' | 'server' | 'bad_request';

export class GoogleError extends Error {
  constructor(message: string, readonly status: number, readonly code: GoogleErrorCode) {
    super(message);
    this.name = 'GoogleError';
  }
}

export interface OAuthClient { clientId: string; clientSecret: string }

export interface TokenSet {
  accessToken: string;
  /** ms */
  expiresAt: number;
  refreshToken?: string;
  idToken?: string;
  scopes: string[];
}

const MSG = {
  network: 'Máy chủ OPEN-EDU chưa kết nối được tới Google. Thầy/cô thử lại sau ít phút.',
  revoked: 'Quyền xem Google Tasks đã bị gỡ hoặc hết hạn. Thầy/cô bấm Kết nối Google Tasks lại nhé.',
  expired_code: 'Lượt đăng nhập Google đã hết hạn. Thầy/cô bấm Kết nối Google Tasks lại nhé.',
  redirect_mismatch: 'Địa chỉ app giáo viên chưa được khai báo trong Google Cloud (mục Authorized JavaScript origins). Báo quản trị trường.',
  config: 'Cấu hình Google của trường chưa đúng (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Báo quản trị trường.',
  api_disabled: 'Dự án Google Cloud của trường chưa bật "Google Tasks API". Báo quản trị trường.',
  scope: 'Thầy/cô chưa cho phép OPEN-EDU xem Google Tasks. Bấm Kết nối Google Tasks lại và đánh dấu ô cho phép xem việc cần làm (Google Tasks).',
  rate: 'Google đang giới hạn số lần gọi. Đợi một phút rồi bấm Làm mới.',
  server: 'Máy chủ Google đang bận. Thử lại sau ít phút.',
} as const;

async function readJson(res: { json(): Promise<unknown> }): Promise<Record<string, unknown>> {
  try {
    const v = await res.json();
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function form(params: Record<string, string>): string {
  return Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

/** Lỗi của máy cấp token (JSON { error, error_description }). */
function oauthError(status: number, body: Record<string, unknown>, exchanging: boolean): GoogleError {
  const err = String(body.error ?? '');
  if (err === 'invalid_grant') return new GoogleError(exchanging ? MSG.expired_code : MSG.revoked, status, exchanging ? 'expired_code' : 'revoked');
  if (err === 'redirect_uri_mismatch') return new GoogleError(MSG.redirect_mismatch, status, 'redirect_mismatch');
  if (err === 'invalid_client' || err === 'unauthorized_client') return new GoogleError(MSG.config, status, 'config');
  if (status === 429) return new GoogleError(MSG.rate, status, 'rate');
  if (status >= 500) return new GoogleError(MSG.server, status, 'server');
  return new GoogleError(`Google từ chối đăng nhập (${err || status}).`, status, 'bad_request');
}

async function postToken(fetch: FetchLike, params: Record<string, string>, exchanging: boolean): Promise<TokenSet> {
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await fetch(GOOGLE_TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form(params) });
  } catch {
    throw new GoogleError(MSG.network, 0, 'network');
  }
  const body = await readJson(res);
  if (!res.ok) throw oauthError(res.status, body, exchanging);
  const accessToken = typeof body.access_token === 'string' ? body.access_token : '';
  if (!accessToken) throw new GoogleError('Google không trả về quyền truy cập.', res.status, 'bad_request');
  const expiresIn = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600;
  return {
    accessToken,
    expiresAt: Date.now() + expiresIn * 1000 - 60_000,
    ...(typeof body.refresh_token === 'string' && body.refresh_token ? { refreshToken: body.refresh_token } : {}),
    ...(typeof body.id_token === 'string' && body.id_token ? { idToken: body.id_token } : {}),
    scopes: typeof body.scope === 'string' ? body.scope.split(' ').filter(Boolean) : [],
  };
}

/**
 * Đổi mã đăng nhập lấy token. redirectUris thử lần lượt: với cửa sổ bật lên, Google ghi là "origin của trang gọi"
 * (vd https://gv.truong.edu.vn); nhiều thư viện dùng 'postmessage' — gặp redirect_uri_mismatch thì thử cái sau.
 */
export async function exchangeCode(fetch: FetchLike, client: OAuthClient, code: string, redirectUris: readonly string[]): Promise<TokenSet> {
  const uris = redirectUris.length ? redirectUris : ['postmessage'];
  let last: GoogleError | null = null;
  for (const redirect of uris) {
    try {
      return await postToken(fetch, { code, client_id: client.clientId, client_secret: client.clientSecret, redirect_uri: redirect, grant_type: 'authorization_code' }, true);
    } catch (e) {
      if (!(e instanceof GoogleError) || e.code !== 'redirect_mismatch') throw e;
      last = e;
    }
  }
  throw last ?? new GoogleError(MSG.redirect_mismatch, 400, 'redirect_mismatch');
}

export function refreshAccessToken(fetch: FetchLike, client: OAuthClient, refreshToken: string): Promise<TokenSet> {
  return postToken(fetch, { refresh_token: refreshToken, client_id: client.clientId, client_secret: client.clientSecret, grant_type: 'refresh_token' }, false);
}

/** Thu hồi quyền ở Google (access hoặc refresh token). Không bao giờ ném lỗi; true = Google xác nhận. */
export async function revokeToken(fetch: FetchLike, token: string): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetch(GOOGLE_REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ token }) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Lỗi của Tasks API (JSON { error: { code, message, status, errors: [{ reason }], details } }). */
function apiError(status: number, body: Record<string, unknown>): GoogleError {
  const raw = JSON.stringify(body).slice(0, 2000);
  if (status === 401) return new GoogleError(MSG.revoked, status, 'revoked');
  if (status === 403 && /accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(raw)) return new GoogleError(MSG.api_disabled, status, 'api_disabled');
  if (status === 403 && /insufficient|SCOPE/i.test(raw)) return new GoogleError(MSG.scope, status, 'scope');
  if (status === 429 || (status === 403 && /rateLimit|quota/i.test(raw))) return new GoogleError(MSG.rate, status, 'rate');
  if (status >= 500) return new GoogleError(MSG.server, status, 'server');
  return new GoogleError(`Google Tasks báo lỗi ${status}.`, status, 'bad_request');
}

async function getJson(fetch: FetchLike, token: string, url: string): Promise<Record<string, unknown>> {
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  } catch {
    throw new GoogleError(MSG.network, 0, 'network');
  }
  const body = await readJson(res);
  if (!res.ok) throw apiError(res.status, body);
  return body;
}

const https = (v: unknown): string | undefined => (typeof v === 'string' && /^https:\/\/[^\s<>"]+$/.test(v) && v.length <= 2000 ? v : undefined);
const SOURCE: Record<string, GTask['source']> = { GMAIL: 'gmail', DOCUMENT: 'docs', SPACE: 'chat' };

/** Một việc thô của Google → GTask; việc đã xong / đã ẩn / đã xoá → null. */
export function mapTask(raw: unknown, list: GTaskList): GTask | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (typeof t.id !== 'string' || !t.id) return null;
  if (t.deleted === true || t.hidden === true || t.status === 'completed') return null;
  const title = typeof t.title === 'string' ? t.title.trim().slice(0, 300) : '';
  const notes = typeof t.notes === 'string' ? t.notes.trim().slice(0, 500) : '';
  const due = typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}/.test(t.due) ? t.due.slice(0, 10) : undefined;
  const info = t.assignmentInfo && typeof t.assignmentInfo === 'object' ? (t.assignmentInfo as Record<string, unknown>) : null;
  const source = info ? SOURCE[String(info.surfaceType ?? '')] : undefined;
  const links = Array.isArray(t.links) ? (t.links as Record<string, unknown>[]) : [];
  const first = links.map((l) => ({ url: https(l?.link), label: typeof l?.description === 'string' && l.description.trim() ? l.description.trim().slice(0, 120) : l?.type === 'email' ? 'Thư Gmail' : 'Đường dẫn' }))
    .find((l) => !!l.url);
  return {
    id: t.id,
    listId: list.id,
    listTitle: list.title,
    title: title || '(Không có tiêu đề)',
    ...(notes ? { notes } : {}),
    ...(due ? { due } : {}),
    updated: typeof t.updated === 'string' ? t.updated : '',
    ...(typeof t.parent === 'string' && t.parent ? { parentId: t.parent } : {}),
    ...(typeof t.position === 'string' ? { position: t.position } : {}),
    ...(https(t.webViewLink) ? { webViewLink: https(t.webViewLink) } : {}),
    ...(source ? { source } : {}),
    ...(first?.url ? { link: { url: first.url, label: first.label } } : {}),
  };
}

export interface OpenTasks { lists: GTaskList[]; tasks: GTask[]; truncated: boolean }

/** Mọi việc CHƯA XONG của tài khoản: ≤ 20 danh sách, ≤ 300 việc / danh sách, ≤ 600 việc tất cả. */
export async function fetchOpenTasks(fetch: FetchLike, token: string, o: { maxLists?: number; maxPerList?: number; maxTotal?: number; base?: string } = {}): Promise<OpenTasks> {
  const base = o.base ?? TASKS_API;
  const maxLists = o.maxLists ?? 20;
  const maxPerList = o.maxPerList ?? 300;
  const maxTotal = o.maxTotal ?? 600;
  const body = await getJson(fetch, token, `${base}/users/@me/lists?maxResults=100`);
  const items = Array.isArray(body.items) ? (body.items as Record<string, unknown>[]) : [];
  let truncated = items.length > maxLists || typeof body.nextPageToken === 'string';
  const lists: GTaskList[] = items.slice(0, maxLists)
    .filter((l) => typeof l?.id === 'string' && l.id)
    .map((l) => ({ id: l.id as string, title: typeof l.title === 'string' && l.title.trim() ? l.title.trim().slice(0, 120) : 'Việc của tôi' }));
  const perList = await Promise.all(lists.map(async (list) => {
    const out: GTask[] = [];
    let page = '';
    do {
      const q = `maxResults=100&showCompleted=false&showHidden=false&showDeleted=false&showAssigned=true${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`;
      const b = await getJson(fetch, token, `${base}/lists/${encodeURIComponent(list.id)}/tasks?${q}`);
      for (const raw of Array.isArray(b.items) ? b.items : []) {
        const t = mapTask(raw, list);
        if (t) out.push(t);
      }
      page = typeof b.nextPageToken === 'string' ? b.nextPageToken : '';
    } while (page && out.length < maxPerList);
    return { tasks: out.slice(0, maxPerList), more: !!page || out.length > maxPerList };
  }));
  const tasks: GTask[] = [];
  for (const r of perList) {
    if (r.more) truncated = true;
    tasks.push(...r.tasks);
  }
  if (tasks.length > maxTotal) truncated = true;
  return { lists, tasks: tasks.slice(0, maxTotal), truncated };
}
