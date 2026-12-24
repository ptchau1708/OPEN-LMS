/**
 * Bài nộp & lưu trữ ở chế độ demo: đọc / sửa thẳng kho localStorage của DemoDataSource (submissions, aiGrades,
 * gradeReviews, workTasks, classes, users, discuss). Dung lượng ảnh: dataURL tính đúng, ảnh mẫu (URL) ước tính.
 */
import type { ClassInfo, DataSource, FileUsage, OrphanFile, Profile, StorageUsageReport, Submission, SubmissionStoreService, TeacherStorageRow, WorkTask } from '@openedu/contracts';
import { teachesClass } from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { readJson, writeJson, type KVStorage } from '../storage';

const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });
const isStaff = (u: Profile) => u.role === 'teacher' || u.role === 'admin';

/** Byte của một ảnh: dataURL → độ dài base64 × 3/4; URL ảnh mẫu → ước tính JPEG ≈ 0,18 byte / điểm ảnh. */
export function imageBytes(img: { url?: string; width?: number; height?: number }): number {
  const u = img.url ?? '';
  const comma = u.startsWith('data:') ? u.indexOf(',') : -1;
  if (comma >= 0) return Math.round(((u.length - comma - 1) * 3) / 4);
  return Math.round((img.width || 1200) * (img.height || 1600) * 0.18);
}

export function usageOf(images: { url?: string; width?: number; height?: number }[]): FileUsage {
  return { files: images.length, bytes: images.reduce((a, im) => a + imageBytes(im), 0) };
}

export class DemoSubmissionStore implements SubmissionStoreService {
  constructor(private ds: DataSource) {}
  private async kv(): Promise<{ s: KVStorage; now: Date; changed: () => void }> {
    const { storage, now, changed } = await (this.ds as DemoDataSource).schoolKv();
    return { s: storage, now: now(), changed };
  }
  private async me(): Promise<Profile> {
    const u = await this.ds.getCurrentUser();
    if (!u) throw friendly('Thầy/cô đăng nhập lại nhé.');
    return u;
  }
  private async staff(): Promise<Profile> {
    const u = await this.me();
    if (!isStaff(u)) throw friendly('Chỉ thầy/cô dùng được chức năng này.');
    return u;
  }
  private teachesClass(s: KVStorage, u: Profile, classId?: string): boolean {
    if (u.role === 'admin') return true;
    const c = readJson<ClassInfo[]>(s, 'classes', []).find((x) => x.id === classId);
    return !!c && teachesClass(c, u.id);
  }

  async fileInfo(ids: string[]): Promise<Record<string, FileUsage>> {
    const u = await this.staff();
    const { s } = await this.kv();
    const want = new Set(ids);
    const out: Record<string, FileUsage> = {};
    for (const x of readJson<Submission[]>(s, 'submissions', [])) if (want.has(x.id) && this.teachesClass(s, u, x.classId)) out[x.id] = usageOf(x.images);
    return out;
  }

  async clearFiles(ids: string[]): Promise<{ cleared: number; files: number }> {
    const u = await this.staff();
    const { s, now, changed } = await this.kv();
    const want = new Set(ids);
    const list = readJson<Submission[]>(s, 'submissions', []);
    if (list.some((x) => want.has(x.id) && !this.teachesClass(s, u, x.classId))) throw friendly('Có bài nộp không thuộc lớp thầy/cô phụ trách.');
    let cleared = 0;
    let files = 0;
    const iso = now.toISOString();
    const next = list.map((x) => {
      if (!want.has(x.id) || !x.images.length) return x;
      cleared++;
      files += x.images.length;
      return { ...x, images: [], kind: x.text?.trim() ? ('text' as const) : x.kind, filesClearedAt: iso };
    });
    writeJson(s, 'submissions', next);
    changed();
    return { cleared, files };
  }

  async remove(ids: string[]): Promise<{ removed: number; files: number }> {
    const u = await this.staff();
    const { s, changed } = await this.kv();
    const want = new Set(ids);
    const list = readJson<Submission[]>(s, 'submissions', []);
    const gone = list.filter((x) => want.has(x.id));
    if (gone.some((x) => !this.teachesClass(s, u, x.classId))) throw friendly('Có bài nộp không thuộc lớp thầy/cô phụ trách.');
    writeJson(s, 'submissions', list.filter((x) => !want.has(x.id)));
    const g = readJson<Record<string, unknown>>(s, 'aiGrades', {});
    const rv = readJson<Record<string, unknown>>(s, 'gradeReviews', {});
    for (const x of gone) { delete g[x.id]; delete rv[x.id]; }
    writeJson(s, 'aiGrades', g);
    writeJson(s, 'gradeReviews', rv);
    changed();
    return { removed: gone.length, files: gone.reduce((a, x) => a + x.images.length, 0) };
  }

  async usage(): Promise<StorageUsageReport> {
    const u = await this.me();
    if (u.role !== 'admin') throw friendly('Chỉ quản trị xem được thống kê lưu trữ.');
    const { s, now } = await this.kv();
    const users = readJson<Profile[]>(s, 'users', []);
    const classes = readJson<ClassInfo[]>(s, 'classes', []);
    const tasks = readJson<WorkTask[]>(s, 'workTasks', []);
    const subs = readJson<Submission[]>(s, 'submissions', []);
    const disc = readJson<{ discussions?: { id: string; classId: string }[]; posts?: { discussionId: string; images?: { url?: string }[]; createdAt?: string }[] } | null>(s, 'discuss', null);
    const taskClass = new Map(tasks.map((t) => [t.id, t.classId]));
    const discClass = new Map((disc?.discussions ?? []).map((d) => [d.id, d.classId]));
    const rows: TeacherStorageRow[] = users
      .filter((p) => p.role === 'teacher' || (p.role === 'admin' && classes.some((c) => teachesClass(c, p.id))))
      .map((p) => {
        const mine = new Set(classes.filter((c) => teachesClass(c, p.id)).map((c) => c.id));
        const students = new Set(classes.filter((c) => mine.has(c.id)).flatMap((c) => c.studentIds));
        const subsMine = subs.filter((x) => mine.has(x.classId ?? taskClass.get(x.taskId) ?? ''));
        const su = usageOf(subsMine.flatMap((x) => x.images));
        const postsMine = (disc?.posts ?? []).filter((x) => mine.has(discClass.get(x.discussionId) ?? ''));
        const du = usageOf(postsMine.flatMap((x) => (x.images ?? []).map((im) => ({ url: im.url, width: 800, height: 800 }))));
        const last = [...subsMine.filter((x) => x.images.length).map((x) => x.createdAt), ...postsMine.filter((x) => x.images?.length).map((x) => x.createdAt ?? '')].filter(Boolean).sort().pop();
        return {
          teacherId: p.id, name: p.name, ...(p.username ? { username: p.username } : {}), role: p.role === 'admin' ? 'admin' as const : 'teacher' as const,
          classes: mine.size, students: students.size, tasks: tasks.filter((t) => mine.has(t.classId)).length, submissions: subsMine.length,
          submissionFiles: su.files, submissionBytes: su.bytes, discussionFiles: du.files, discussionBytes: du.bytes, totalBytes: su.bytes + du.bytes,
          ...(last ? { lastUpload: last } : {}),
        };
      })
      .sort((a, b) => b.totalBytes - a.totalBytes || a.name.localeCompare(b.name, 'vi'));
    const orphanSubs = subs.filter((x) => !taskClass.has(x.taskId));
    const orphan = usageOf(orphanSubs.flatMap((x) => x.images));
    const allSub = usageOf(subs.flatMap((x) => x.images));
    const allDis = usageOf((disc?.posts ?? []).flatMap((x) => (x.images ?? []).map((im) => ({ url: im.url, width: 800, height: 800 }))));
    return {
      rows, orphan,
      total: { files: allSub.files + allDis.files, bytes: allSub.bytes + allDis.bytes, submissionBytes: allSub.bytes, discussionBytes: allDis.bytes },
      generatedAt: now.toISOString(), estimated: true,
    };
  }

  async orphans(): Promise<OrphanFile[]> {
    const u = await this.me();
    if (u.role !== 'admin') throw friendly('Chỉ quản trị.');
    return [];
  }

  async removeOrphans(): Promise<number> {
    return 0;
  }
}
