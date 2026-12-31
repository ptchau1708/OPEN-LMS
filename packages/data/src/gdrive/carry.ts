/**
 * Chuyển ảnh bài làm từ kho Supabase sang Google Drive (Edge Function `kho-anh`, SQL 55). Mã THUẦN, mọi thứ chạm mạng được tiêm vào.
 *
 *  - Tệp 'cho': giữ mã Drive trước, gửi, rồi ghi 'da-chep'. Lượt trước đứt giữa chừng thì lượt sau hỏi Drive theo mã đã giữ, không tạo tệp trùng.
 *  - Tệp 'da-chep' tới lượt xoá (cuối tháng hoặc kho đầy, SQL 58): hỏi lại Drive, có đúng tệp thì mới xoá bản trong kho; không có thì quay về 'cho' để chép lại.
 *  - Lỗi chung (Drive hỏng, đầy, bận, mất mạng) dừng cả lượt và không tính vào số lần hỏng của tệp. Lỗi riêng của một tệp thì tính.
 */
import { DriveError, type DriveApi } from './drive';
import { workFileName, workPath, type FolderStep } from './folders';

export type WorkBucket = 'submissions' | 'exam-files' | 'doc-to';
/** Một dòng của v2.work_files_take(). */
export interface CarryJob {
  bucket: WorkBucket; path: string; state: 'cho' | 'da-chep'; tries: number; driveId: string | null; size: number | null;
  student: string; classId: string; className: string; folder: string; title: string; part: string; pos: number; at: string;
}
export interface CarryPatch {
  state?: 'cho' | 'da-chep' | 'xong'; drive_id?: string | null; size?: number; mime?: string; tries?: number; error?: string | null; busy_until?: string | null; copied_at?: string | null;
}
export interface CarryDeps {
  drive: Pick<DriveApi, 'ids' | 'startUpload' | 'putBytes' | 'stat'>;
  inFolder<T>(steps: FolderStep[], run: (parent: string) => Promise<T>): Promise<T>;
  forgetFolders(steps: FolderStep[]): Promise<void>;
  /** null = trong kho không có tệp này. */
  read(job: CarryJob): Promise<{ bytes: Uint8Array; mime: string } | null>;
  remove(job: CarryJob): Promise<void>;
  save(job: CarryJob, patch: CarryPatch): Promise<void>;
  /** Bỏ dòng này khỏi sổ. */
  drop(job: CarryJob): Promise<void>;
  now(): Date;
}
export interface CarryResult { copied: number; cleared: number; failed: number; /** Có = lượt chạy phải dừng vì lỗi chung. */ stopped?: string }

const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', pdf: 'application/pdf',
  webm: 'audio/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
};
/** Loại tệp được mở qua `kho-anh`; loại khác chỉ cho tải về. */
export const VIEW_MIMES: ReadonlySet<string> = new Set([...Object.values(EXT_MIME), 'audio/x-m4a', 'audio/m4a', 'audio/x-wav']);

export function workMime(path: string, type: string): string {
  const t = type.split(';')[0].trim().toLowerCase();
  return VIEW_MIMES.has(t) ? t : EXT_MIME[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

const later = (now: Date, minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();
const textOf = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);
/** Google từ chối đúng tệp này; các lỗi còn lại (khoá, mạng, đầy, bận, cơ sở dữ liệu) là chuyện chung. */
const fileOnly = (e: unknown) => e instanceof DriveError && (e.code === 'bad_request' || e.code === 'not_found' || e.code === 'exists');

async function copyOne(d: CarryDeps, job: CarryJob): Promise<'copied' | 'gone'> {
  const steps = workPath(job, new Date(job.at));
  const done = (driveId: string, size: number, mime: string) =>
    d.save(job, { state: 'da-chep', drive_id: driveId, size, mime, error: null, busy_until: null, copied_at: d.now().toISOString() });
  const file = await d.read(job);
  if (!file) { await d.drop(job); return 'gone'; }
  const mime = workMime(job.path, file.mime);
  const size = file.bytes.length;
  if (job.driveId) {
    const s = await d.drive.stat(job.driveId);
    if (s && !s.trashed && s.size === size) { await done(job.driveId, size, mime); return 'copied'; }
  }
  const [id] = await d.drive.ids(1);
  await d.save(job, { drive_id: id });
  await d.inFolder(steps, async (parent) => {
    const url = await d.drive.startUpload({ id, name: workFileName({ ...job, at: new Date(job.at), mime }), mime, size, parent });
    await d.drive.putBytes(url, mime, file.bytes);
  });
  await done(id, size, mime);
  return 'copied';
}

async function clearOne(d: CarryDeps, job: CarryJob): Promise<'cleared' | 'again'> {
  const s = job.driveId ? await d.drive.stat(job.driveId) : null;
  if (!s || s.trashed || (job.size != null && s.size !== Number(job.size))) {
    if (s?.trashed) await d.forgetFolders(workPath(job, new Date(job.at))); // cả thư mục có thể đã bị bỏ vào thùng rác Drive
    await d.save(job, { state: 'cho', drive_id: null, copied_at: null, tries: 0, busy_until: null });
    return 'again';
  }
  await d.remove(job);
  await d.save(job, { state: 'xong', busy_until: null, error: null });
  return 'cleared';
}

/** Làm một mẻ, `width` tệp cùng lúc. */
export async function carryBatch(d: CarryDeps, jobs: CarryJob[], width = 3): Promise<CarryResult> {
  const out: CarryResult = { copied: 0, cleared: 0, failed: 0 };
  let next = 0;
  const release = (job: CarryJob, patch: CarryPatch) => d.save(job, patch).catch((e) => console.error('kho-anh', job.path, e));
  await Promise.all(Array.from({ length: Math.min(width, jobs.length) }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const before = job.state === 'cho' ? Math.max(0, job.tries - 1) : job.tries;
      if (out.stopped) { await release(job, { busy_until: null, tries: before }); continue; }
      try {
        const r = job.state === 'cho' ? await copyOne(d, job) : await clearOne(d, job);
        if (r === 'copied') out.copied++;
        if (r === 'cleared') out.cleared++;
      } catch (e) {
        out.failed++;
        if (fileOnly(e)) {
          await release(job, { error: textOf(e), busy_until: later(d.now(), 15 * Math.max(1, job.tries)) });
        } else {
          // Lùi tệp này lại một lúc: lỡ chính nó gây lỗi thì lượt sau các tệp khác vẫn đi được.
          out.stopped ??= textOf(e);
          await release(job, { error: textOf(e), busy_until: later(d.now(), 20), tries: before });
        }
      }
    }
  }));
  return out;
}
