/**
 * Bài nộp & lưu trữ (docs/LUU_TRU.md): dung lượng ảnh bài nộp, xoá ảnh (giữ kết quả) / xoá hẳn nhiều bài,
 * thống kê lưu trữ theo tài khoản GV cho quản trị. Supabase: SQL 30 (submission_files_info, submissions_clear_files,
 * admin_storage_usage, admin_orphan_files); demo: ước tính từ ảnh lưu trên máy.
 */
export interface FileUsage {
  files: number;
  /** Byte. */
  bytes: number;
}

export interface TeacherStorageRow {
  teacherId: string;
  name: string;
  username?: string;
  role: 'teacher' | 'admin';
  /** Số lớp GV phụ trách (chủ nhiệm hoặc GV bộ môn của lớp). */
  classes: number;
  /** Số HS các lớp đó. */
  students: number;
  /** Bài viết đã giao ở các lớp đó. */
  tasks: number;
  submissions: number;
  submissionFiles: number;
  submissionBytes: number;
  discussionFiles: number;
  discussionBytes: number;
  totalBytes: number;
  lastUpload?: string;
}

export interface StorageUsageReport {
  rows: TeacherStorageRow[];
  /** Tệp còn lại của bài / thảo luận đã xoá. */
  orphan: FileUsage;
  total: FileUsage & { submissionBytes: number; discussionBytes: number };
  /** Ảnh bài viết tay, bài vẽ, bản ghi đọc, tệp nộp trong đề kiểm tra (đã tính trong `total`, `orphan`). Không tính tệp đã sang Google Drive. */
  pupil?: FileUsage;
  generatedAt: string;
  /** Demo: dung lượng là ước tính. */
  estimated?: boolean;
}

export interface OrphanFile {
  bucket: 'submissions' | 'discussion' | 'doc-to' | 'exam-files';
  path: string;
  bytes: number;
}

export interface SubmissionStoreService {
  /** Số ảnh + dung lượng của từng bài nộp (GV của lớp). */
  fileInfo(ids: string[]): Promise<Record<string, FileUsage>>;
  /** Xoá ảnh bài làm, GIỮ mức, điểm, nhận xét, chữ đánh máy. */
  clearFiles(ids: string[]): Promise<{ cleared: number; files: number }>;
  /** Xoá hẳn bài nộp (cả ảnh, mức, điểm, nhận xét). */
  remove(ids: string[]): Promise<{ removed: number; files: number }>;
  /** Quản trị: dung lượng theo tài khoản GV. */
  usage(): Promise<StorageUsageReport>;
  /** Quản trị: tệp mồ côi. */
  orphans(limit?: number): Promise<OrphanFile[]>;
  /** Quản trị: xoá tệp mồ côi. */
  removeOrphans(files: OrphanFile[]): Promise<number>;
}

/** 1536000 → "1,5 MB" (cách viết Việt Nam). */
export function fmtBytes(n: number): string {
  const v = Math.max(0, Number(n) || 0);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let x = v;
  while (x >= 1024 && i < units.length - 1) { x /= 1024; i++; }
  const r = i === 0 ? String(Math.round(x)) : x >= 100 ? String(Math.round(x)) : String(Math.round(x * 10) / 10);
  return `${r.replace('.', ',')} ${units[i]}`;
}
