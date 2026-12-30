/**
 * Kết nối Google Drive của trường (SQL 46) dùng chung cho `nop-bai`, `kho-anh`, `ai-grade`: khoá truy cập, thư mục, dọn thùng rác.
 * Khoá dài hạn nằm trong v2.drive_link, đã mã hoá bằng GOOGLE_CLIENT_SECRET; không bao giờ ra khỏi máy chủ.
 */
import { HttpError } from './http.ts';
import { adminClient, fromPgError } from './supabase.ts';
import { GoogleError, openToken, refreshAccessToken, type FetchLike, type OAuthClient } from './gtasks/index.ts';
import { DriveApi, DriveError, ensureFolders, type DriveFetch, type FolderStep, type FolderStore } from './gdrive/index.ts';

export const googleFetch: FetchLike = (url, init) => fetch(url, init);
const driveFetch: DriveFetch = (url, init) => fetch(url, init as RequestInit);
export const THUMB_BUCKET = 'nop-bai-nho';

export interface LinkRow { email: string; refresh_token: string; connected_at: string; broken: boolean }
let access: { token: string; expiresAt: number; email: string } | null = null;
export const keepAccess = (a: typeof access): void => { access = a; };

export function oauthClient(): OAuthClient | null {
  const clientId = (Deno.env.get('GOOGLE_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '').trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
export function needClient(): OAuthClient {
  const c = oauthClient();
  if (!c) throw new HttpError(503, 'Máy chủ thiếu GOOGLE_CLIENT_ID hoặc GOOGLE_CLIENT_SECRET nên chưa nối được Google Drive.', 'not_configured');
  return c;
}

const GOOGLE_TEXT: Partial<Record<GoogleError['code'], string>> = {
  revoked: 'Google không còn cho OPEN-EDU dùng kho Drive này. Quản trị cần nối lại Google Drive.',
  expired_code: 'Lượt đăng nhập Google đã hết hạn. Bấm Nối Google Drive lại.',
};
export function toHttp(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof DriveError) {
    const status = { network: 502, revoked: 409, not_found: 404, full: 507, rate: 429, server: 502, api_disabled: 503, scope: 403, exists: 409, bad_request: 502 }[e.code];
    return new HttpError(status, e.message, e.code);
  }
  if (e instanceof GoogleError) return new HttpError(e.code === 'revoked' || e.code === 'expired_code' ? 409 : 502, GOOGLE_TEXT[e.code] ?? e.message, e.code);
  console.error('drive', e);
  return new HttpError(502, 'Kho bài nộp đang bận. Thử lại sau ít phút.', 'drive');
}

export async function readLink(): Promise<LinkRow | null> {
  const r = await adminClient().from('drive_link').select('email, refresh_token, connected_at, broken').maybeSingle();
  if (r.error) throw fromPgError(r.error);
  return (r.data as LinkRow | null) ?? null;
}
export async function markLink(patch: Record<string, unknown>): Promise<void> {
  const r = await adminClient().from('drive_link').update(patch).eq('id', true);
  if (r.error) console.error('drive_link', r.error);
}
/** Google không cho dùng nữa: báo cho app ngừng nhận bài tới khi quản trị nối lại. */
async function broken(message: string): Promise<void> {
  access = null;
  await markLink({ broken: true, last_error: message.slice(0, 500) });
}

async function driveToken(fresh = false): Promise<string> {
  const link = await readLinkOnce();
  if (!link || link.broken) throw new HttpError(409, 'Trường chưa nối kho lưu bài Google Drive.', 'not_connected');
  if (!fresh && access && access.expiresAt > Date.now() && access.email === link.email) return access.token;
  const client = needClient();
  const refresh = await openToken(link.refresh_token, client.clientSecret);
  if (!refresh) {
    const m = 'Khoá của máy chủ đã đổi. Quản trị cần nối lại Google Drive.';
    await broken(m);
    throw new HttpError(409, m, 'revoked');
  }
  try {
    const t = await refreshAccessToken(googleFetch, client, refresh);
    access = { token: t.accessToken, expiresAt: t.expiresAt, email: link.email };
    return t.accessToken;
  } catch (e) {
    if (e instanceof GoogleError && e.code === 'revoked') await broken(GOOGLE_TEXT.revoked!);
    throw toHttp(e);
  }
}
/** Đọc dòng kết nối một lần cho mỗi yêu cầu (đặt lại ở đầu mỗi yêu cầu qua `driveApi()`). */
let linkP: Promise<LinkRow | null> | null = null;
let linkAt = 0;
const readLinkOnce = () => {
  if (!linkP) { linkAt = Date.now(); linkP = readLink().catch((e) => { linkP = null; throw e; }); }
  return linkP;
};
/** `keepSec`: xem nhiều ảnh một lúc thì dùng lại dòng kết nối vừa đọc, khỏi hỏi cơ sở dữ liệu cho từng ảnh. */
export function driveApi(keepSec = 0): DriveApi {
  if (Date.now() - linkAt >= keepSec * 1000) linkP = null;
  return new DriveApi(driveFetch, driveToken);
}

const folders: FolderStore = {
  async read(keys) {
    const r = await adminClient().from('drop_folders').select('key, drive_id, made').in('key', keys);
    if (r.error) throw fromPgError(r.error);
    return (r.data as { key: string; drive_id: string; made: boolean }[]).map((x) => ({ key: x.key, driveId: x.drive_id, made: x.made }));
  },
  async claim(key, driveId) {
    const db = adminClient();
    const up = await db.from('drop_folders').upsert({ key, drive_id: driveId }, { onConflict: 'key', ignoreDuplicates: true });
    if (up.error) throw fromPgError(up.error);
    return (await folders.read([key]))[0];
  },
  async made(key) {
    const r = await adminClient().from('drop_folders').update({ made: true }).eq('key', key);
    if (r.error) throw fromPgError(r.error);
  },
};
export async function forgetFolders(steps: FolderStep[]): Promise<void> {
  await adminClient().from('drop_folders').delete().in('key', steps.map((s) => s.key));
}

/** Gửi vào thư mục của bài; thư mục bị xoá tay trong Drive thì tạo lại rồi thử thêm một lần. */
export async function inFolder<T>(d: DriveApi, steps: FolderStep[], run: (parent: string) => Promise<T>): Promise<T> {
  try {
    return await run(await ensureFolders(d, folders, steps));
  } catch (e) {
    if (!(e instanceof DriveError) || e.code !== 'not_found') throw e;
    await forgetFolders(steps);
    return await run(await ensureFolders(d, folders, steps));
  }
}

/** Bỏ tệp của bài đã xoá vào thùng rác Drive, mỗi lượt ≤ 20 tệp. Trả số tệp còn chờ. */
export async function sweepTrash(): Promise<number> {
  const db = adminClient();
  const q = await db.from('drop_trash').select('id, drive_id, thumb, tries').lt('tries', 5).order('id').limit(20);
  if (q.error) throw fromPgError(q.error);
  const rows = q.data as { id: number; drive_id: string | null; thumb: string | null; tries: number }[];
  if (rows.length) {
    const d = driveApi();
    const small = rows.map((x) => x.thumb).filter((x): x is string => !!x);
    if (small.length) await db.storage.from(THUMB_BUCKET).remove(small);
    await Promise.all(rows.map(async (x) => {
      try {
        if (x.drive_id) await d.trash(x.drive_id);
        await db.from('drop_trash').delete().eq('id', x.id);
      } catch (e) {
        console.error('sweep', x.id, e);
        await db.from('drop_trash').update({ tries: x.tries + 1 }).eq('id', x.id);
      }
    }));
  }
  const left = await db.from('drop_trash').select('id', { count: 'exact', head: true }).lt('tries', 5);
  return left.count ?? 0;
}
