/**
 * Bài viết: em có nhiều bản nộp của cùng một bài (nộp hai lần, thầy/cô nộp hộ thêm một bản) thì duyệt MỘT bản là xong.
 * THUẦN. Bản SQL: phần "review" của v2.today_work (SQL 65).
 */
import type { Submission, SubmissionStatus } from '@openedu/contracts';

/** Các trạng thái còn chờ thầy/cô (hoặc máy). */
export const WORK_WAITING: SubmissionStatus[] = ['submitted', 'grading', 'graded', 'needs-review', 'error'];

/** Bản nộp còn chờ nhưng em đã có bản khác của cùng bài được duyệt → không cần chấm nữa (id các bản đó). */
export function settledWork(subs: Pick<Submission, 'id' | 'taskId' | 'studentId' | 'status'>[]): Set<string> {
  const key = (s: Pick<Submission, 'taskId' | 'studentId'>) => `${s.taskId}|${s.studentId}`;
  const ok = new Set(subs.filter((s) => s.status === 'approved').map(key));
  return new Set(subs.filter((s) => WORK_WAITING.includes(s.status) && ok.has(key(s))).map((s) => s.id));
}
