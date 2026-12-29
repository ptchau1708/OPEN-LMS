/**
 * Danh sách hành vi thi đua: gốc của app và của trường (Site.behaviors). Tệp riêng, nhỏ: phần đọc cài đặt chung chạy ngay
 * khi mở app học sinh nên không được kéo theo cả engagement.ts (ngân sách dung lượng, tools/check-budget.mjs).
 */
import type { Behavior } from '@openedu/contracts';

export const DEFAULT_BEHAVIORS: Omit<Behavior, 'classId'>[] = [
  { id: 'bh-phat-bieu', label: 'Hăng hái phát biểu', points: 1, icon: '🙋', kind: 'positive' },
  { id: 'bh-giup-ban', label: 'Giúp đỡ bạn', points: 2, icon: '🤝', kind: 'positive' },
  { id: 'bh-trat-tu', label: 'Giữ trật tự', points: 1, icon: '🤫', kind: 'positive' },
  { id: 'bh-hoan-thanh', label: 'Hoàn thành bài tập', points: 1, icon: '✅', kind: 'positive' },
  { id: 'bh-vo-sach', label: 'Vở sạch, chữ đẹp', points: 1, icon: '✍️', kind: 'positive' },
  { id: 'bh-trung-thuc', label: 'Trung thực', points: 2, icon: '💎', kind: 'positive' },
  { id: 'bh-quen-do', label: 'Quên đồ dùng học tập', points: -1, icon: '🎒', kind: 'needs-work' },
  { id: 'bh-noi-chuyen', label: 'Nói chuyện riêng', points: -1, icon: '💬', kind: 'needs-work' },
  { id: 'bh-chua-lam-bai', label: 'Chưa làm bài tập', points: -1, icon: '📒', kind: 'needs-work' },
];

/** Danh sách quản trị đặt cho cả trường (Site.behaviors), nạp mỗi khi đọc cài đặt chung. */
let schoolBehaviors: readonly Omit<Behavior, 'classId'>[] | null = null;
export function setSchoolBehaviors(list: readonly Omit<Behavior, 'classId'>[] | null | undefined): void { schoolBehaviors = list?.length ? list : null; }

/** Danh sách cho lớp chưa sửa riêng: của trường, chưa có thì danh sách gốc. */
export function defaultBehaviors(classId: string): Behavior[] {
  return (schoolBehaviors ?? DEFAULT_BEHAVIORS).map((b) => ({ id: b.id, label: b.label, points: b.points, icon: b.icon, kind: b.points >= 0 ? 'positive' : 'needs-work', classId }));
}
/** Tên một hành vi đã ghi trước đây mà danh sách đang dùng không còn. */
export function knownBehavior(id: string): Omit<Behavior, 'classId'> | undefined {
  return schoolBehaviors?.find((b) => b.id === id) ?? DEFAULT_BEHAVIORS.find((b) => b.id === id);
}
