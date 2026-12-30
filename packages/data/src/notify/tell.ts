/**
 * Bản demo: báo cho thầy/cô khi em làm xong bài giao, nộp vào hộp. Bản thật: SQL 54 (v2_private.staff_to_tell, tell_done, trg_tell_drop).
 * Báo hỏng (bộ nhớ đầy…) thì em vẫn nộp được bài.
 */
import { teachesClass, type ClassInfo, type NewsKind } from '@openedu/contracts';
import { demoNotify } from './demo';

/** Người giao còn dạy lớp thì chỉ báo người giao; không thì báo thầy/cô của lớp và người giao. */
export function staffToTell(c: Pick<ClassInfo, 'teacherId' | 'coTeacherIds'>, by?: string | null): string[] {
  if (by && teachesClass(c, by)) return [by];
  return [...new Set([c.teacherId, ...(c.coTeacherIds ?? []), ...(by ? [by] : [])].filter(Boolean))];
}

interface Base { cls: ClassInfo | undefined; by?: string | null; student: { id: string; name: string } }

export function tellDrop(x: Base & { box: { id: string; title: string } }): void {
  if (!x.cls) return;
  try {
    demoNotify.tell(staffToTell(x.cls, x.by), `hop:${x.box.id}`, {
      kind: 'gv-hop-nop' satisfies NewsKind, title: `%s bài mới trong hộp: ${x.box.title}`, body: `${x.student.name} vừa nộp bài.`, link: `/nop-bai/${x.box.id}`,
      ref: { boxId: x.box.id, classId: x.cls.id, studentId: x.student.id },
    });
  } catch { /* xem đầu tệp */ }
}

/** `key`: làm lại lần nữa vẫn báo (đề kiểm tra). Mặc định mỗi em báo một lần cho mỗi bài. */
export function tellDone(x: Base & { kind: 'lesson' | 'qpack' | 'package' | 'onthi' | 'exam'; id: string; title: string; link: string; key?: string }): void {
  if (!x.cls) return;
  try {
    if (!demoNotify.once(`xong:${x.id}:${x.key ?? x.student.id}`)) return;
    const exam = x.kind === 'exam';
    demoNotify.tell(staffToTell(x.cls, x.by), `xong:${x.id}:${x.cls.id}`, {
      kind: 'gv-lam-xong' satisfies NewsKind, title: `${exam ? '%s em nộp bài kiểm tra' : '%s em làm xong'}: ${x.title}`, body: `${x.student.name} vừa ${exam ? 'nộp bài' : 'làm xong'}.`, link: x.link,
      ref: { giao: x.id, loai: x.kind, classId: x.cls.id, studentId: x.student.id },
    });
  } catch { /* xem đầu tệp */ }
}
