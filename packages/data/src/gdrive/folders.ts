/**
 * Thư mục và tên tệp trên Drive. Mã THUẦN.
 *   Hộp nộp bài:  OPEN-EDU - Bài nộp / Năm học 2026-2027 / 5A / Tên hộp / Nguyễn Ân - lần 1 - 1.jpg
 *   Ảnh bài làm:  OPEN-EDU - Bài nộp / Năm học 2026-2027 / 5A / Câu tự luận - Ôn tập tuần 18 / Nguyễn Ân - câu 2 - ngày 30-12 - 1.jpg
 */
import type { DriveApi } from './drive';

export const DRIVE_ROOT = 'OPEN-EDU - Bài nộp';
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/ogg': 'ogg',
  'audio/m4a': 'm4a', 'audio/x-wav': 'wav', 'image/gif': 'gif', 'image/heic': 'heic',
};

/** Tên đọc được trên máy tính khi tải về: bỏ ký tự Windows không cho dùng. */
export function safeName(s: string, max = 80): string {
  return s.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, max).trim() || 'Không tên';
}

/** Năm học Việt Nam: từ tháng 8 tính sang năm học mới (giờ Việt Nam). */
export function schoolYear(now: Date): string {
  const d = new Date(now.getTime() + 7 * 3600_000);
  const y = d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  return `${y}-${y + 1}`;
}

export function driveFileName(f: { student: string; turn: number; pos: number; mime: string }): string {
  return `${safeName(f.student, 60)} - lần ${f.turn} - ${f.pos}.${EXT[f.mime] ?? 'bin'}`;
}

/** Giờ Việt Nam: 30-12. */
const dayOf = (at: Date) => { const d = new Date(at.getTime() + 7 * 3600_000); return `${d.getUTCDate()}-${d.getUTCMonth() + 1}`; };

/** Ảnh câu tự luận, Bài viết, đề kiểm tra, bài vẽ, ghi âm (SQL 55). */
export function workFileName(f: { student: string; part: string; pos: number; at: Date; mime: string }): string {
  return [safeName(f.student, 60), ...(f.part ? [safeName(f.part, 40)] : []), `ngày ${dayOf(f.at)}`, `${f.pos}.${EXT[f.mime] ?? 'bin'}`].join(' - ');
}

export interface FolderStep { key: string; name: string }
/** Đường thư mục của một hộp. Khoá theo mã lớp, mã hộp: đổi tên lớp hay tên hộp không tạo thư mục mới. */
export function boxPath(b: { classId: string; className: string; boxId: string; boxTitle: string }, now: Date): FolderStep[] {
  const y = schoolYear(now);
  return [
    { key: 'goc', name: DRIVE_ROOT },
    { key: `nam:${y}`, name: `Năm học ${y}` },
    { key: `lop:${y}:${b.classId}`, name: safeName(b.className) },
    { key: `hop:${y}:${b.boxId}`, name: safeName(b.boxTitle) },
  ];
}

/** Đường thư mục của một bài giao: mỗi lớp một thư mục cho mỗi bài. `folder` là khoá bài giao trong v2.work_files. */
export function workPath(w: { classId: string; className: string; folder: string; title: string }, at: Date): FolderStep[] {
  const y = schoolYear(at);
  return [
    { key: 'goc', name: DRIVE_ROOT },
    { key: `nam:${y}`, name: `Năm học ${y}` },
    { key: `lop:${y}:${w.classId}`.slice(0, 200), name: safeName(w.className) },
    { key: `tep:${y}:${w.folder}:${w.classId}`.slice(0, 200), name: safeName(w.title) },
  ];
}

export interface FolderRow { key: string; driveId: string; made: boolean }
export interface FolderStore {
  read(keys: string[]): Promise<FolderRow[]>;
  /** Giữ chỗ mã thư mục; đã có người giữ trước thì trả dòng của người đó. */
  claim(key: string, driveId: string): Promise<FolderRow>;
  made(key: string): Promise<void>;
}

/** Tạo những thư mục còn thiếu, trả mã thư mục cuối. Nhiều em nộp cùng lúc vẫn chỉ có một thư mục. */
export async function ensureFolders(api: Pick<DriveApi, 'ids' | 'makeFolder'>, store: FolderStore, steps: FolderStep[]): Promise<string> {
  const have = new Map((await store.read(steps.map((s) => s.key))).map((r) => [r.key, r]));
  let parent: string | undefined;
  for (const s of steps) {
    let row = have.get(s.key);
    if (!row) row = await store.claim(s.key, (await api.ids(1))[0]);
    if (!row.made) {
      await api.makeFolder({ id: row.driveId, name: s.name, parent });
      await store.made(s.key);
    }
    parent = row.driveId;
  }
  if (!parent) throw new Error('Thiếu thư mục.');
  return parent;
}
