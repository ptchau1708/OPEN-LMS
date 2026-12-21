/** Xếp việc Google Tasks theo hạn để hiện trên Tổng quan. Mã THUẦN; ngày là chuỗi YYYY-MM-DD theo giờ máy GV. */
import type { GTask } from './types';

export type DueGroup = 'overdue' | 'today' | 'soon' | 'later' | 'none';

export const DUE_GROUP_LABEL: Record<DueGroup, string> = {
  overdue: 'Quá hạn',
  today: 'Hôm nay',
  soon: '7 ngày tới',
  later: 'Sau đó',
  none: 'Chưa đặt hạn',
};

const ORDER: DueGroup[] = ['overdue', 'today', 'soon', 'later', 'none'];
const WEEKDAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

function dayNum(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
}

/** Số ngày từ hôm nay đến hạn (âm = đã quá). */
export function daysUntil(due: string, today: string): number {
  return dayNum(due) - dayNum(today);
}

export function dueGroup(due: string | undefined, today: string): DueGroup {
  if (!due) return 'none';
  const n = daysUntil(due, today);
  return n < 0 ? 'overdue' : n === 0 ? 'today' : n <= 7 ? 'soon' : 'later';
}

/** "Hôm nay", "Ngày mai", "Quá hạn 3 ngày", "Thứ Sáu 26/12", "15/1/2027". */
export function dueText(due: string, today: string): string {
  const n = daysUntil(due, today);
  if (n === 0) return 'Hôm nay';
  if (n === 1) return 'Ngày mai';
  if (n === -1) return 'Hôm qua';
  if (n < 0) return `Quá hạn ${-n} ngày`;
  const [y, m, d] = due.split('-').map(Number);
  const wd = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return n <= 7 ? `${wd} ${d}/${m}` : y === Number(today.slice(0, 4)) ? `${d}/${m}` : `${d}/${m}/${y}`;
}

export interface TaskGroup { key: DueGroup; label: string; tasks: GTask[] }

/** Nhóm theo hạn; trong nhóm: hạn sớm trước, rồi theo thứ tự trên Google. Nhóm trống bị bỏ. */
export function groupTasks(tasks: readonly GTask[], today: string): TaskGroup[] {
  const by = new Map<DueGroup, GTask[]>();
  for (const t of tasks) {
    const g = dueGroup(t.due, today);
    by.set(g, [...(by.get(g) ?? []), t]);
  }
  return ORDER.filter((k) => by.has(k)).map((key) => ({
    key,
    label: DUE_GROUP_LABEL[key],
    tasks: (by.get(key) ?? []).slice().sort((a, b) =>
      (a.due ?? '').localeCompare(b.due ?? '') || a.listTitle.localeCompare(b.listTitle, 'vi') || (a.position ?? '').localeCompare(b.position ?? '') || a.title.localeCompare(b.title, 'vi')),
  }));
}

/** Đếm nhanh cho tiêu đề thẻ. */
export function taskCounts(tasks: readonly GTask[], today: string): { overdue: number; today: number; total: number } {
  let overdue = 0;
  let todayN = 0;
  for (const t of tasks) {
    const g = dueGroup(t.due, today);
    if (g === 'overdue') overdue++;
    else if (g === 'today') todayN++;
  }
  return { overdue, today: todayN, total: tasks.length };
}
