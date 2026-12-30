/**
 * Bài nộp & lưu trữ (Supabase, SQL 30): RPC submission_files_info / submissions_clear_files / admin_storage_usage /
 * admin_orphan_files; tệp xoá bằng Storage API (bucket `submissions`, `discussion`, `doc-to`, `exam-files`).
 */
import type { DataSource, FileUsage, OrphanFile, StorageUsageReport, SubmissionStoreService, TeacherStorageRow } from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';

type Row = Record<string, unknown>;
const NEED_SQL30 = 'Máy chủ chưa có chức năng này — quản trị chạy SQL 30 (30_luu-tru.sql) trong Supabase rồi thử lại.';

function errMsg(e: { message?: string; code?: string } | null, fallback: string): Error {
  const m = e?.message ?? '';
  if (e?.code === 'PGRST202' || /could not find the function|schema cache/i.test(m)) return Object.assign(new Error(NEED_SQL30), { friendly: true });
  return Object.assign(new Error(m && /[À-ỹ]/.test(m) ? m : `${fallback}${m ? ` (${m})` : ''}`), { friendly: true });
}

const num = (v: unknown): number => Number(v) || 0;

export class SupabaseSubmissionStore implements SubmissionStoreService {
  constructor(_ds?: DataSource) {}
  private db() {
    return getSupabaseClient();
  }
  private async removePaths(bucket: string, paths: string[]): Promise<number> {
    const sb = await this.db();
    let n = 0;
    for (let i = 0; i < paths.length; i += 100) {
      const part = paths.slice(i, i + 100);
      const { data, error } = await sb.storage.from(bucket).remove(part);
      if (error) throw errMsg(error, 'Chưa xoá được tệp ảnh');
      n += data?.length ?? 0;
    }
    return n;
  }

  async fileInfo(ids: string[]): Promise<Record<string, FileUsage>> {
    if (!ids.length) return {};
    const sb = await this.db();
    const out: Record<string, FileUsage> = {};
    for (let i = 0; i < ids.length; i += 1000) {
      const { data, error } = await sb.rpc('submission_files_info', { p_ids: ids.slice(i, i + 1000) });
      if (error) throw errMsg(error, 'Chưa xem được dung lượng bài nộp');
      for (const [k, v] of Object.entries((data ?? {}) as Record<string, Row>)) out[k] = { files: num(v.files), bytes: num(v.bytes) };
    }
    return out;
  }

  async clearFiles(ids: string[]): Promise<{ cleared: number; files: number }> {
    if (!ids.length) return { cleared: 0, files: 0 };
    const sb = await this.db();
    // Bỏ ảnh khỏi bài trước (RPC trả đường dẫn), rồi mới xoá tệp — thiếu SQL 30 thì không có gì bị xoá.
    const { data, error } = await sb.rpc('submissions_clear_files', { p_ids: ids });
    if (error) throw errMsg(error, 'Chưa xoá được ảnh bài làm');
    const r = (data ?? {}) as Row;
    const paths = (Array.isArray(r.paths) ? r.paths : []).map(String).filter(Boolean);
    // Ảnh đã sang Google Drive thì máy chủ tự dọn (SQL 55), nên đếm theo số ảnh của bài chứ không theo số tệp còn trong kho.
    if (paths.length) await this.removePaths('submissions', paths);
    return { cleared: num(r.cleared), files: paths.length };
  }

  async remove(ids: string[]): Promise<{ removed: number; files: number }> {
    if (!ids.length) return { removed: 0, files: 0 };
    const sb = await this.db();
    const { data: rows, error: e1 } = await sb.from('submissions').select('id, images').in('id', ids);
    if (e1) throw errMsg(e1, 'Chưa đọc được bài nộp');
    const paths = ((rows ?? []) as Row[]).flatMap((r) => (Array.isArray(r.images) ? (r.images as Row[]) : []).map((i) => String(i.path ?? '')).filter(Boolean));
    const { data: del, error: e2 } = await sb.from('submissions').delete().in('id', ids).select('id');
    if (e2) throw errMsg(e2, 'Chưa xoá được bài nộp');
    if (paths.length) await this.removePaths('submissions', paths);
    return { removed: del?.length ?? 0, files: paths.length };
  }

  async usage(): Promise<StorageUsageReport> {
    const sb = await this.db();
    // CSDL chưa có SQL 54: bỏ qua phần tệp của học sinh.
    const [{ data, error }, extra] = await Promise.all([sb.rpc('admin_storage_usage'), sb.rpc('admin_pupil_files')]);
    if (error) throw errMsg(error, 'Chưa xem được thống kê lưu trữ');
    const r = (data ?? {}) as Row;
    const rows: TeacherStorageRow[] = (Array.isArray(r.rows) ? (r.rows as Row[]) : []).map((x) => ({
      teacherId: String(x.teacherId ?? ''), name: String(x.name ?? ''), ...(x.username ? { username: String(x.username) } : {}),
      role: x.role === 'admin' ? 'admin' : 'teacher',
      classes: num(x.classes), students: num(x.students), tasks: num(x.tasks), submissions: num(x.submissions),
      submissionFiles: num(x.submissionFiles), submissionBytes: num(x.submissionBytes), discussionFiles: num(x.discussionFiles), discussionBytes: num(x.discussionBytes),
      totalBytes: num(x.totalBytes), ...(x.lastUpload ? { lastUpload: String(x.lastUpload) } : {}),
    }));
    const o = (r.orphan ?? {}) as Row;
    const t = (r.total ?? {}) as Row;
    const p = (extra.error ? null : extra.data) as Row | null;
    const po = (p?.orphan ?? {}) as Row;
    return {
      rows, orphan: { files: num(o.files) + num(po.files), bytes: num(o.bytes) + num(po.bytes) },
      ...(p ? { pupil: { files: num(p.files), bytes: num(p.bytes) } } : {}),
      total: { files: num(t.files) + num(p?.files), bytes: num(t.bytes) + num(p?.bytes), submissionBytes: num(t.submissionBytes), discussionBytes: num(t.discussionBytes) },
      generatedAt: String(r.generatedAt ?? new Date().toISOString()),
    };
  }

  async orphans(limit = 500): Promise<OrphanFile[]> {
    const sb = await this.db();
    const { data, error } = await sb.rpc('admin_orphan_files', { p_limit: limit });
    if (error) throw errMsg(error, 'Chưa đọc được danh sách tệp');
    return ((data ?? []) as Row[]).map((x) => ({ bucket: x.bucket === 'discussion' || x.bucket === 'doc-to' || x.bucket === 'exam-files' ? x.bucket : 'submissions', path: String(x.path ?? ''), bytes: num(x.bytes) }));
  }

  async removeOrphans(files: OrphanFile[]): Promise<number> {
    let n = 0;
    for (const b of ['submissions', 'discussion', 'doc-to', 'exam-files'] as const) {
      const paths = files.filter((f) => f.bucket === b).map((f) => f.path);
      if (paths.length) n += await this.removePaths(b, paths);
    }
    return n;
  }
}
