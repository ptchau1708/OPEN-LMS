/**
 * Edge Function `kho-anh` — ảnh bài làm (câu tự luận, Bài viết, đề kiểm tra, bài vẽ, ghi âm) trên Google Drive của trường
 * (SQL 55, docs/NOP_BAI.md). Máy em vẫn gửi tệp vào kho Supabase như cũ; hàm này chép sang Drive; cuối tháng hoặc khi kho đầy 90% thì xoá bản trong kho (SQL 58).
 *
 *   GET ?t=<mã>                      → tệp. Mã có chữ kí và hạn 2–4 giờ, chỉ cấp qua 'links'.
 *   POST { action: 'links', files: [{bucket,path}] } → { links: [{bucket,path,t}] }  Người đã đăng nhập, chỉ những tệp họ được xem.
 *   POST { action: 'run', retry? }   → { copied, cleared, failed, stopped? }  Quản trị gọi tay khi cần; app không dùng.
 *   POST (header x-openedu-push)     → { ok }  pg_cron gọi 5 phút một lần khi có việc; chép tiếp ở nền sau khi trả lời.
 *
 * Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (như `nop-bai`). Triển khai (GET không kèm phiên đăng nhập nên cần --no-verify-jwt):
 *   npx supabase@latest functions deploy kho-anh --project-ref <ref> --no-verify-jwt --use-api
 */
import { HttpError, readJsonObject, serveJson } from '../_shared/http.ts';
import { adminClient, callerClient, fromPgError, requireCaller } from '../_shared/supabase.ts';
import { driveApi, forgetFolders, inFolder, markLink, readLink, sweepTrash, toHttp } from '../_shared/drive-link.ts';
import { linkSecret } from '../_shared/work-files.ts';
import { carryBatch, readLink as readToken, signLinks, VIEW_MIMES, type CarryDeps, type CarryJob, type CarryPatch, type CarryResult } from '../_shared/gdrive/index.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
/** Supabase dừng hàm ở 150 giây; quản trị bấm thì trả lời sớm, phần còn lại lượt chạy nền làm tiếp. */
const RUN_MS = 90_000;
const CLICK_MS = 30_000;

async function view(req: Request, token: string): Promise<Response> {
  const f = await readToken(token, linkSecret(), new Date());
  if (!f) throw new HttpError(410, 'Địa chỉ xem ảnh đã hết hạn. Tải lại trang để xem tiếp.', 'expired');
  const range = req.headers.get('Range') ?? '';
  const res = await driveApi(60).open(f.driveId, /^bytes=\d*-\d*$/.test(range) ? range : undefined);
  const safe = VIEW_MIMES.has(f.mime);
  const h = new Headers({
    'Content-Type': safe ? f.mime : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes',
    'Content-Disposition': safe ? 'inline' : 'attachment', 'Cache-Control': `private, max-age=${Math.min(f.leftSec, 7200)}`, 'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  for (const k of ['Content-Length', 'Content-Range']) { const v = res.headers.get(k); if (v) h.set(k, v); }
  return new Response(res.body, { status: res.status, headers: h });
}

/** Ai xem được tệp nào do v2.work_files_open quyết định bằng quyền của chính người gọi. */
async function links(req: Request, files: unknown): Promise<unknown> {
  const r = await callerClient(req).rpc('work_files_open', { p_files: files ?? [] });
  if (r.error) throw fromPgError(r.error);
  const rows = r.data as { bucket: string; path: string; driveId: string; mime: string | null }[];
  const tokens = await signLinks(rows.map((x) => ({ driveId: x.driveId, mime: x.mime ?? '' })), linkSecret(), new Date());
  return { links: rows.map((x, i) => ({ bucket: x.bucket, path: x.path, t: tokens[i] })) };
}

function carryDeps(): CarryDeps {
  const db = adminClient();
  const drive = driveApi();
  const row = (j: CarryJob) => ({ bucket: j.bucket, path: j.path });
  return {
    drive,
    inFolder: (steps, run) => inFolder(drive, steps, run),
    forgetFolders,
    async read(j) {
      const s = db.storage.from(j.bucket);
      const got = await s.download(j.path);
      if (got.data) return { bytes: new Uint8Array(await got.data.arrayBuffer()), mime: got.data.type };
      const look = await s.createSignedUrls([j.path], 60); // phân biệt "không có tệp" với "kho đang bận"
      if (!look.error && look.data?.[0]?.error) return null;
      throw got.error ?? new Error('Chưa đọc được tệp trong kho.');
    },
    async remove(j) {
      const r = await db.storage.from(j.bucket).remove([j.path]);
      if (r.error) throw r.error;
    },
    async save(j, patch: CarryPatch) {
      const r = await db.from('work_files').update(patch).match(row(j));
      if (r.error) throw fromPgError(r.error);
    },
    async drop(j) {
      const r = await db.from('work_files').delete().match(row(j));
      if (r.error) throw fromPgError(r.error);
    },
    now: () => new Date(),
  };
}

async function run(ms: number): Promise<CarryResult> {
  const db = adminClient();
  const total: CarryResult = { copied: 0, cleared: 0, failed: 0 };
  const until = Date.now() + ms;
  const deps = carryDeps();
  do {
    const q = await db.rpc('work_files_take', { p_limit: 12 });
    if (q.error) throw fromPgError(q.error);
    const jobs = q.data as CarryJob[];
    if (!jobs.length) break;
    const r = await carryBatch(deps, jobs);
    total.copied += r.copied;
    total.cleared += r.cleared;
    total.failed += r.failed;
    if (r.stopped) total.stopped = r.stopped;
  } while (!total.stopped && Date.now() < until);
  if (total.stopped) await markLink({ last_error: total.stopped });
  else if (total.copied) await markLink({ last_ok_at: new Date().toISOString(), last_error: null });

  // Bài đã xoá: xoá tệp còn trong kho, bỏ tệp trên Drive vào thùng rác.
  const old = await db.rpc('work_files_sweep', { p_limit: 200 });
  if (old.error) throw fromPgError(old.error);
  const byBucket = Map.groupBy(old.data as { bucket: string; path: string }[], (x) => x.bucket);
  for (const [bucket, list] of byBucket) {
    const r = await db.storage.from(bucket).remove(list.map((x) => x.path));
    if (r.error) console.error('kho-anh', r.error);
  }
  if (!total.stopped) while ((await sweepTrash()) > 0 && Date.now() < until);
  return total;
}

let hook = '';
async function fromDatabase(req: Request): Promise<boolean> {
  const got = req.headers.get('x-openedu-push');
  if (!got) return false;
  if (!hook) {
    const r = await adminClient().rpc('push_keys_get');
    if (r.error) throw fromPgError(r.error);
    hook = (r.data as { hookToken?: string | null } | null)?.hookToken ?? '';
  }
  if (!hook || got !== hook) throw new HttpError(401, 'Chỉ cơ sở dữ liệu của trường gọi được.', 'unauthenticated');
  return true;
}

serveJson(async (req) => {
  try {
    if (req.method === 'GET') return await view(req, new URL(req.url).searchParams.get('t') ?? '');
    if (await fromDatabase(req)) {
      const work = run(RUN_MS).then((r) => console.log('kho-anh', JSON.stringify(r)), (e) => console.error('kho-anh', e));
      if (typeof EdgeRuntime === 'undefined') await work; else EdgeRuntime.waitUntil(work);
      return { ok: true };
    }
    const body = await readJsonObject(req, 256 * 1024);
    if (body.action === 'links') return await links(req, body.files);
    if (body.action === 'run') {
      const me = await requireCaller(req);
      if (me.role !== 'admin') throw new HttpError(403, 'Chỉ quản trị trường chuyển được ảnh sang Google Drive.', 'forbidden');
      const link = await readLink();
      if (!link || link.broken) throw new HttpError(409, 'Trường chưa nối kho lưu bài Google Drive.', 'not_connected');
      if (body.retry === true) {
        const r = await adminClient().from('work_files').update({ tries: 0, busy_until: null }).eq('state', 'cho').or('error.not.is.null,tries.gte.6');
        if (r.error) throw fromPgError(r.error);
      }
      return await run(CLICK_MS);
    }
    throw new HttpError(400, 'Yêu cầu không hợp lệ.', 'invalid');
  } catch (e) {
    throw toHttp(e);
  }
}, { get: true });
