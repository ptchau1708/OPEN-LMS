/**
 * Địa chỉ xem ảnh, PDF, ghi âm của bài làm. Tệp còn trong kho Supabase thì kí ở đó; tệp đã chuyển sang Google Drive (SQL 55,
 * docs/NOP_BAI.md) thì xin Edge Function `kho-anh`. Tệp nào không lấy được địa chỉ thì vắng trong kết quả, trang vẫn mở bình thường.
 */
import { readEnv } from './env';
import { withFunctionRegion } from './functionRegion';
import type { V2Client } from './supabase/client';

export type WorkBucket = 'submissions' | 'exam-files' | 'doc-to';
const PART = 200;
/** Trường chưa triển khai `kho-anh`, hoặc hàm đang hỏng: 5 phút sau mới hỏi lại. */
let restUntil = 0;

async function onDrive(sb: V2Client, bucket: WorkBucket, paths: string[], out: Map<string, string>): Promise<void> {
  if (Date.now() < restUntil) return;
  const { data, error } = await sb.functions.invoke('kho-anh', { body: { action: 'links', files: paths.map((path) => ({ bucket, path })) } });
  if (error) { restUntil = Date.now() + 5 * 60_000; return; }
  const base = readEnv('VITE_SUPABASE_URL')?.replace(/\/+$/, '') ?? '';
  for (const x of ((data as { links?: { path: string; t: string }[] } | null)?.links ?? [])) {
    out.set(x.path, String(withFunctionRegion(`${base}/functions/v1/kho-anh?t=${x.t}`, readEnv('VITE_FUNCTION_REGION'))));
  }
}

/** Đường dẫn trong kho → địa chỉ xem có hạn. */
export async function fileUrls(sb: V2Client, bucket: WorkBucket, paths: (string | null | undefined)[], seconds = 3600): Promise<Map<string, string>> {
  const uniq = [...new Set(paths.filter((p): p is string => !!p))];
  const out = new Map<string, string>();
  for (let i = 0; i < uniq.length; i += PART) {
    const part = uniq.slice(i, i + PART);
    const { data, error } = await sb.storage.from(bucket).createSignedUrls(part, seconds);
    if (error) throw error;
    for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
    const left = part.filter((p) => !out.has(p));
    if (left.length) await onDrive(sb, bucket, left, out).catch(() => undefined);
  }
  return out;
}

/** Cho bài kiểm thử. */
export const _resetWorkFiles = () => { restUntil = 0; };
