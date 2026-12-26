/**
 * Edge Function `nop-bai` — giữ khoá Google Drive của trường, nhận và mở tệp bài nộp (SQL 46, docs/NOP_BAI.md).
 *
 * Vào (POST JSON { action, … }, người đã đăng nhập OPEN-EDU):
 *   học sinh   'begin'  { boxId, files:[{kind,name,mime,size}], note } → { itemId, turn, uploads:[{id,url}] }
 *                       Kiểm hộp đang mở bằng quyền của chính em, xin Google địa chỉ nhận từng tệp. Máy em gửi THẲNG tệp tới đó.
 *              'finish' { itemId, thumbs:{<mã tệp>: base64 JPEG} } → { left:[mã tệp chưa thấy trên Drive] }
 *              ?put=<mã tệp> (thân là tệp) → { ok }  Máy em không gửi thẳng được thì gửi qua đây.
 *   ai được xem 'open'  { fileId } → tệp gốc (em, phụ huynh, thầy/cô của lớp, quản trị)
 *   ai cũng gọi 'sweep' → { left }  Bỏ tệp của bài đã xoá vào thùng rác Drive (mỗi lượt ≤ 20 tệp).
 *   quản trị   'status' · 'connect' { code, change? } · 'disconnect' · 'test' → { id, url } · 'testDone' { id } → { direct }
 *
 * Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (dùng chung với `google-tasks`). Dự án Google Cloud phải bật Google Drive API.
 * Triển khai:  npx supabase@latest functions deploy nop-bai --project-ref <ref> --use-api
 */
import { HttpError, readJsonObject, requireString, serveJson } from '../_shared/http.ts';
import { adminClient, callerClient, fromPgError, requireCaller, type Caller } from '../_shared/supabase.ts';
import { checkIdToken, decodeIdToken, exchangeCode, GoogleError, openToken, refreshAccessToken, revokeToken, sameGoogleEmail, sealToken, type FetchLike, type OAuthClient } from '../_shared/gtasks/index.ts';
import { boxPath, DRIVE_ROOT, DRIVE_SCOPE, DriveApi, DriveError, driveFileName, ensureFolders, type DriveFetch, type FolderStep, type FolderStore } from '../_shared/gdrive/index.ts';

const googleFetch: FetchLike = (url, init) => fetch(url, init);
const driveFetch: DriveFetch = (url, init) => fetch(url, init as RequestInit);
const MAX_BYTES = 25 * 1024 * 1024;
const THUMB_BUCKET = 'nop-bai-nho';
const THUMB_MAX = 60 * 1024;

interface LinkRow { email: string; refresh_token: string; connected_at: string; broken: boolean }
let access: { token: string; expiresAt: number; email: string } | null = null;

function oauthClient(): OAuthClient | null {
  const clientId = (Deno.env.get('GOOGLE_CLIENT_ID') ?? '').trim();
  const clientSecret = (Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '').trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
function needClient(): OAuthClient {
  const c = oauthClient();
  if (!c) throw new HttpError(503, 'Máy chủ thiếu GOOGLE_CLIENT_ID hoặc GOOGLE_CLIENT_SECRET nên chưa nối được Google Drive.', 'not_configured');
  return c;
}

const GOOGLE_TEXT: Partial<Record<GoogleError['code'], string>> = {
  revoked: 'Google không còn cho OPEN-EDU dùng kho Drive này. Quản trị cần nối lại Google Drive.',
  expired_code: 'Lượt đăng nhập Google đã hết hạn. Bấm Nối Google Drive lại.',
};
function toHttp(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof DriveError) {
    const status = { network: 502, revoked: 409, not_found: 404, full: 507, rate: 429, server: 502, api_disabled: 503, scope: 403, exists: 409, bad_request: 502 }[e.code];
    return new HttpError(status, e.message, e.code);
  }
  if (e instanceof GoogleError) return new HttpError(e.code === 'revoked' || e.code === 'expired_code' ? 409 : 502, GOOGLE_TEXT[e.code] ?? e.message, e.code);
  console.error('nop-bai', e);
  return new HttpError(502, 'Kho bài nộp đang bận. Thử lại sau ít phút.', 'drive');
}

async function readLink(): Promise<LinkRow | null> {
  const r = await adminClient().from('drive_link').select('email, refresh_token, connected_at, broken').maybeSingle();
  if (r.error) throw fromPgError(r.error);
  return (r.data as LinkRow | null) ?? null;
}
async function markLink(patch: Record<string, unknown>): Promise<void> {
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
/** Đọc dòng kết nối một lần cho mỗi yêu cầu (đặt lại ở đầu mỗi yêu cầu qua `api()`). */
let linkP: Promise<LinkRow | null> | null = null;
const readLinkOnce = () => (linkP ??= readLink());
function api(): DriveApi {
  linkP = null;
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
async function forgetFolders(steps: FolderStep[]): Promise<void> {
  await adminClient().from('drop_folders').delete().in('key', steps.map((s) => s.key));
}

/** Gửi vào thư mục của hộp; thư mục bị xoá tay trong Drive thì tạo lại rồi thử thêm một lần. */
async function inFolder<T>(d: DriveApi, steps: FolderStep[], run: (parent: string) => Promise<T>): Promise<T> {
  try {
    return await run(await ensureFolders(d, folders, steps));
  } catch (e) {
    if (!(e instanceof DriveError) || e.code !== 'not_found') throw e;
    await forgetFolders(steps);
    return await run(await ensureFolders(d, folders, steps));
  }
}

interface Begun { itemId: string; turn: number; boxId: string; boxTitle: string; classId: string; className: string; studentName: string; files: { id: string; pos: number; kind: string; mime: string; size: number }[] }

async function begin(req: Request, body: Record<string, unknown>): Promise<unknown> {
  const r = await callerClient(req).rpc('drop_begin', { p_box: requireString(body.boxId, 'boxId', 64), p_files: body.files ?? [], p_note: String(body.note ?? '').slice(0, 500) });
  if (r.error) throw fromPgError(r.error);
  const b = r.data as Begun;
  const db = adminClient();
  try {
    const d = api();
    const origin = (req.headers.get('Origin') ?? '').trim() || undefined;
    const ids = await d.ids(b.files.length);
    const urls = await inFolder(d, boxPath(b, new Date()), (parent) => Promise.all(b.files.map((f, i) =>
      d.startUpload({ id: ids[i], name: driveFileName({ student: b.studentName, turn: b.turn, pos: f.pos, mime: f.mime }), mime: f.mime, size: f.size, parent, origin }))));
    const saved = await Promise.all(b.files.map((f, i) => db.from('drop_files').update({ drive_id: ids[i] }).eq('id', f.id)));
    const bad = saved.find((x) => x.error);
    if (bad?.error) throw fromPgError(bad.error);
    return { itemId: b.itemId, turn: b.turn, uploads: b.files.map((f, i) => ({ id: f.id, url: urls[i] })) };
  } catch (e) {
    await db.from('drop_items').delete().eq('id', b.itemId);
    throw toHttp(e);
  }
}

interface FileRow { id: string; pos: number; kind: string; mime: string; size: number; drive_id: string | null; ok: boolean }
interface ItemRow { id: string; student_id: string; status: string; turn: number; class_id: string; box_id: string; files: FileRow[]; box: { title: string }; cls: { name: string } }
const ITEM_COLS = 'id, student_id, status, turn, class_id, box_id, files:drop_files(id, pos, kind, mime, size, drive_id, ok), box:drop_boxes(title), cls:classes(name)';

async function myItem(me: Caller, itemId: string): Promise<ItemRow> {
  const r = await adminClient().from('drop_items').select(ITEM_COLS).eq('id', itemId).eq('student_id', me.id).maybeSingle();
  if (r.error) throw fromPgError(r.error);
  if (!r.data) throw new HttpError(404, 'Không tìm thấy lần nộp này. Em nộp lại từ đầu nhé.', 'not_found');
  return r.data as unknown as ItemRow;
}
const pathOf = (i: ItemRow): FolderStep[] => boxPath({ classId: i.class_id, className: i.cls.name, boxId: i.box_id, boxTitle: i.box.title }, new Date());

function jpegOf(v: unknown): Uint8Array | null {
  if (typeof v !== 'string' || v.length > THUMB_MAX * 1.4) return null;
  try {
    const bytes = Uint8Array.from(atob(v), (c) => c.charCodeAt(0));
    return bytes.length <= THUMB_MAX && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null;
  } catch {
    return null;
  }
}

/** Nhìn tận nơi trên Drive: tệp có đó, đúng dung lượng đã khai, không nằm trong thùng rác thì mới tính là đã nộp. */
async function finish(me: Caller, body: Record<string, unknown>): Promise<unknown> {
  const item = await myItem(me, requireString(body.itemId, 'itemId', 64));
  if (item.status === 'da-nop') return { left: [] };
  const d = api();
  const thumbs = (body.thumbs && typeof body.thumbs === 'object' ? body.thumbs : {}) as Record<string, unknown>;
  const db = adminClient();
  let trashed = false;
  const ok = (await Promise.all(item.files.filter((f) => !f.ok && f.drive_id).map(async (f) => {
    const s = await d.stat(f.drive_id!);
    if (s?.trashed) trashed = true;
    if (!s || s.trashed || s.size !== Number(f.size)) return null;
    const jpg = jpegOf(thumbs[f.id]);
    let thumb: string | undefined;
    if (jpg) {
      const name = `${item.id}/${f.id}.jpg`;
      const up = await db.storage.from(THUMB_BUCKET).upload(name, jpg, { contentType: 'image/jpeg', upsert: true });
      if (!up.error) thumb = name; else console.error('thumb', up.error);
    }
    return { id: f.id, size: s.size, ...(thumb ? { thumb } : {}) };
  }))).filter((x) => x !== null);
  if (trashed) await forgetFolders(pathOf(item)); // thư mục đã bị bỏ vào thùng rác trong Drive
  const r = await db.rpc('drop_finish', { p_item: item.id, p_ok: ok });
  if (r.error) throw fromPgError(r.error);
  const done = new Set(ok.map((x) => x.id));
  const left = item.files.filter((f) => !f.ok && !done.has(f.id)).map((f) => f.id);
  if (!left.length) await markLink({ last_ok_at: new Date().toISOString(), last_error: null });
  return { left };
}

/** Gửi hộ một tệp: mã mới, địa chỉ mới (lượt gửi thẳng trước đó có thể còn dở). */
async function put(me: Caller, req: Request, fileId: string): Promise<unknown> {
  if (Number(req.headers.get('Content-Length') ?? '0') > MAX_BYTES) throw new HttpError(413, 'Tệp quá lớn.', 'too_large');
  const db = adminClient();
  const q = await db.from('drop_files').select('item_id').eq('id', fileId).maybeSingle();
  if (q.error) throw fromPgError(q.error);
  if (!q.data) throw new HttpError(404, 'Không tìm thấy lần nộp này. Em nộp lại từ đầu nhé.', 'not_found');
  const item = await myItem(me, (q.data as { item_id: string }).item_id);
  const f = item.files.find((x) => x.id === fileId)!;
  if (f.ok || item.status === 'da-nop') return { ok: true };
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length !== Number(f.size)) throw new HttpError(400, 'Tệp gửi lên bị thiếu. Em thử lại nhé.', 'incomplete');
  const d = api();
  const [id] = await d.ids(1);
  await inFolder(d, pathOf(item), async (parent) => {
    const url = await d.startUpload({ id, name: driveFileName({ student: me.name, turn: item.turn, pos: f.pos, mime: f.mime }), mime: f.mime, size: f.size, parent });
    await d.putBytes(url, f.mime, bytes);
  });
  if (f.drive_id) await db.from('drop_trash').insert({ drive_id: f.drive_id });
  const up = await db.from('drop_files').update({ drive_id: id }).eq('id', f.id);
  if (up.error) throw fromPgError(up.error);
  return { ok: true };
}

async function open(req: Request, fileId: string): Promise<Response> {
  const r = await callerClient(req).rpc('drop_file_open', { p_file: fileId });
  if (r.error) throw fromPgError(r.error);
  const f = r.data as { driveId: string; name: string; mime: string } | null;
  if (!f) throw new HttpError(404, 'Không tìm thấy tệp này, hoặc bạn không được xem.', 'not_found');
  const res = await api().open(f.driveId);
  const size = res.headers.get('Content-Length');
  return new Response(res.body, {
    // supabase-js chỉ giữ nguyên tệp khi kiểu là octet-stream; app tự gắn lại kiểu thật (đã giới hạn ở SQL 46).
    headers: { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', ...(size ? { 'Content-Length': size } : {}) },
  });
}

async function sweep(): Promise<unknown> {
  const db = adminClient();
  const q = await db.from('drop_trash').select('id, drive_id, thumb, tries').lt('tries', 5).order('id').limit(20);
  if (q.error) throw fromPgError(q.error);
  const rows = q.data as { id: number; drive_id: string | null; thumb: string | null; tries: number }[];
  if (rows.length) {
    const d = api();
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
  return { left: left.count ?? 0 };
}

// ---------- Quản trị ----------
async function status(req: Request): Promise<unknown> {
  const r = await callerClient(req).rpc('drive_info');
  if (r.error) throw fromPgError(r.error);
  const info = r.data as { connected: boolean };
  const base = { ...info, configured: !!oauthClient() };
  if (!base.configured || !info.connected) return base;
  try {
    const a = await api().about();
    return { ...base, usage: a.usage, ...(a.limit != null ? { limit: a.limit } : {}) };
  } catch (e) {
    const h = toHttp(e);
    await markLink({ last_error: h.message });
    return { ...base, connected: h.code !== 'revoked', lastError: h.message };
  }
}

async function connect(me: Caller, req: Request, body: Record<string, unknown>): Promise<unknown> {
  const client = needClient();
  const code = requireString(body.code, 'code', 2048);
  const origin = (req.headers.get('Origin') ?? '').trim();
  let tokens;
  try {
    tokens = await exchangeCode(googleFetch, client, code, /^https?:\/\/[^/\s]+$/.test(origin) ? [origin, 'postmessage'] : ['postmessage']);
  } catch (e) {
    throw toHttp(e);
  }
  const drop = () => revokeToken(googleFetch, tokens.refreshToken ?? tokens.accessToken);
  const claims = decodeIdToken(tokens.idToken);
  const check = checkIdToken(claims, { clientId: client.clientId, expected: String(claims?.email ?? ''), nowSec: Math.floor(Date.now() / 1000) });
  if (!check.ok) { await drop(); throw new HttpError(403, check.message, check.code); }
  if (tokens.scopes.length && !tokens.scopes.includes(DRIVE_SCOPE)) { await drop(); throw toHttp(new DriveError('scope', 403)); }
  const old = await readLink();
  const same = !!old && sameGoogleEmail(old.email, check.email);
  const db = adminClient();
  if (old && !same && body.change !== true) {
    const n = await db.from('drop_files').select('id', { count: 'exact', head: true }).eq('ok', true);
    if (n.count) {
      await drop();
      throw new HttpError(409, `Kho đang có ${n.count} tệp trong tài khoản ${old.email}. Nối sang tài khoản khác thì app không mở được các tệp đó nữa.`, 'other_account');
    }
  }
  let sealed = tokens.refreshToken ? await sealToken(tokens.refreshToken, client.clientSecret) : '';
  if (!sealed && same && old && (await openToken(old.refresh_token, client.clientSecret))) sealed = old.refresh_token;
  if (!sealed) {
    await revokeToken(googleFetch, tokens.accessToken);
    throw new HttpError(409, 'Google chưa cấp quyền dài hạn cho OPEN-EDU. Bấm Nối Google Drive lần nữa (lần này Google sẽ hỏi lại quyền).', 'no_refresh');
  }
  if (!same) {
    const del = await db.from('drop_folders').delete().neq('key', '');
    if (del.error) throw fromPgError(del.error);
  }
  const up = await db.from('drive_link').upsert({ id: true, email: check.email, refresh_token: sealed, connected_by: me.id, connected_at: new Date().toISOString(), broken: false, last_error: null }, { onConflict: 'id' });
  if (up.error) throw fromPgError(up.error);
  access = { token: tokens.accessToken, expiresAt: tokens.expiresAt, email: check.email };
  return status(req);
}

async function disconnect(req: Request): Promise<unknown> {
  const client = oauthClient();
  const link = await readLink();
  if (link && client) {
    const refresh = await openToken(link.refresh_token, client.clientSecret);
    if (refresh) await revokeToken(googleFetch, refresh);
  }
  access = null;
  await markLink({ broken: true, refresh_token: '', last_error: null }); // giữ lại email: nối lại đúng tài khoản thì mở được tệp cũ
  return status(req);
}

const TEST_TEXT_BYTES = 18;
async function test(req: Request): Promise<unknown> {
  const d = api();
  const [id] = await d.ids(1);
  const url = await inFolder(d, [{ key: 'goc', name: DRIVE_ROOT }], (parent) =>
    d.startUpload({ id, name: 'Tep thu.txt', mime: 'text/plain', size: TEST_TEXT_BYTES, parent, origin: (req.headers.get('Origin') ?? '').trim() || undefined }));
  return { id, url };
}
async function testDone(id: string): Promise<unknown> {
  const d = api();
  const s = await d.stat(id);
  if (s) await d.trash(id);
  return { direct: !!s && s.size === TEST_TEXT_BYTES };
}

serveJson(async (req) => {
  const me = await requireCaller(req);
  try {
    const putId = new URL(req.url).searchParams.get('put');
    if (putId) {
      if (me.role !== 'student') throw new HttpError(403, 'Chỉ học sinh nộp được bài.', 'forbidden');
      return await put(me, req, putId);
    }
    const body = await readJsonObject(req, 1024 * 1024);
    const action = String(body.action ?? '');
    if (action === 'begin') return await begin(req, body);
    if (action === 'finish') return await finish(me, body);
    if (action === 'open') return await open(req, requireString(body.fileId, 'fileId', 64));
    if (action === 'sweep') return await sweep();
    if (me.role !== 'admin') throw new HttpError(403, 'Chỉ quản trị trường nối được kho Google Drive.', 'forbidden');
    if (action === 'status') return await status(req);
    if (action === 'connect') return await connect(me, req, body);
    if (action === 'disconnect') return await disconnect(req);
    if (action === 'test') return await test(req);
    if (action === 'testDone') return await testDone(requireString(body.id, 'id', 200));
    throw new HttpError(400, 'Yêu cầu không hợp lệ.', 'invalid');
  } catch (e) {
    throw toHttp(e);
  }
});
