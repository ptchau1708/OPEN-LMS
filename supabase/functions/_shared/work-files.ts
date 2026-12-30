/** Ảnh bài làm đã chuyển sang Google Drive (SQL 55): tạo mã xem có hạn, đọc nội dung cho AI chấm. */
import { adminClient, env, fromPgError } from './supabase.ts';
import { driveApi } from './drive-link.ts';
import { signLinks } from './gdrive/index.ts';

export const linkSecret = () => env('SUPABASE_SERVICE_ROLE_KEY');
export const viewUrl = (token: string) => `${env('SUPABASE_URL')}/functions/v1/kho-anh?t=${token}`;

export interface MovedFile { path: string; driveId: string; mime: string }
/** Những tệp trong danh sách đã có trên Drive. Chỉ gọi sau khi đã kiểm quyền. */
export async function movedFiles(bucket: string, paths: string[]): Promise<MovedFile[]> {
  if (!paths.length) return [];
  const r = await adminClient().from('work_files').select('path, drive_id, mime').eq('bucket', bucket).in('path', paths).neq('state', 'cho').not('drive_id', 'is', null);
  if (r.error) { // CSDL chưa có SQL 55
    if (r.error.code === '42P01' || r.error.code === 'PGRST205') return [];
    throw fromPgError(r.error);
  }
  return (r.data as { path: string; drive_id: string; mime: string | null }[]).map((x) => ({ path: x.path, driveId: x.drive_id, mime: x.mime ?? '' }));
}

/** Đường dẫn → địa chỉ xem có hạn. */
export async function movedUrls(bucket: string, paths: string[]): Promise<Record<string, string>> {
  const files = await movedFiles(bucket, paths);
  const tokens = files.length ? await signLinks(files, linkSecret(), new Date()) : [];
  return Object.fromEntries(files.map((f, i) => [f.path, viewUrl(tokens[i])]));
}

export async function readMoved(bucket: string, path: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const [f] = await movedFiles(bucket, [path]);
  if (!f) return null;
  const res = await driveApi(60).open(f.driveId);
  return { bytes: new Uint8Array(await res.arrayBuffer()), mime: f.mime };
}
