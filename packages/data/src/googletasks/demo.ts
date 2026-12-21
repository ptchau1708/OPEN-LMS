/**
 * Google Tasks bản demo (docs/GOOGLE_TASKS.md): không gọi Google. Có hộp "chọn tài khoản Google" giả (một tài khoản đúng,
 * một tài khoản cá nhân sai) để tập huấn quy tắc "đúng email"; việc mẫu tính theo ngày hôm nay. Lưu trên trình duyệt.
 * Kiểm thử e2e thêm việc "từ máy khác" bằng cách sửa khoá DEMO_GTASKS_KEY trong localStorage rồi bấm Làm mới.
 */
import type { GTask } from '../gtasks';

export const DEMO_GTASKS_KEY = 'oe.gtasks.demo.v1';
/** Email đăng nhập giả của GV trong bản demo (coi như hộp thư thật của trường). */
export const DEMO_LOGIN_DOMAIN = 'truong-demo.edu.vn';

export interface DemoGTasksStore {
  /** userId → email Google quản trị đăng kí */
  emails: Record<string, string>;
  links: Record<string, { email: string; at: string; syncAt?: string }>;
  tasks: Record<string, GTask[]>;
}

const listeners = new Set<() => void>();

export function readDemoGTasks(): DemoGTasksStore {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(DEMO_GTASKS_KEY) ?? 'null') as Partial<DemoGTasksStore> | null;
    if (s && typeof s === 'object') return { emails: s.emails ?? {}, links: s.links ?? {}, tasks: s.tasks ?? {} };
  } catch { /* làm lại */ }
  return { emails: {}, links: {}, tasks: {} };
}

export function writeDemoGTasks(s: DemoGTasksStore): void {
  globalThis.localStorage?.setItem(DEMO_GTASKS_KEY, JSON.stringify(s));
  listeners.forEach((f) => f());
}

export function demoLoginEmail(username: string | undefined): string {
  return `${(username ?? 'giaovien').toLowerCase()}@${DEMO_LOGIN_DOMAIN}`;
}

function key(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Việc mẫu, hạn tính từ hôm nay (quá hạn · hôm nay · tuần này · sau đó · chưa đặt hạn). */
export function demoSampleTasks(now = new Date()): GTask[] {
  const day = (n: number) => key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const at = now.toISOString();
  const t = (id: string, listId: string, listTitle: string, title: string, due: number | null, extra: Partial<GTask> = {}): GTask => ({
    id, listId, listTitle, title, updated: at, position: id, webViewLink: `https://tasks.google.com/task/${id}`,
    ...(due === null ? {} : { due: day(due) }), ...extra,
  });
  return [
    t('demo-1', 'truong', 'Việc trường', 'Nộp kế hoạch dạy học tuần tới cho tổ trưởng', -1),
    t('demo-2', 'truong', 'Việc trường', 'Họp phụ huynh — chuẩn bị phiếu liên lạc', 0, { notes: 'Phòng 12, 17 giờ. Mang sổ chủ nhiệm.' }),
    t('demo-3', 'lop', 'Việc lớp', 'Chấm bài kiểm tra Toán cuối kì I', 2, { source: 'gmail', link: { url: 'https://mail.google.com/', label: 'Thư của tổ trưởng' } }),
    t('demo-4', 'lop', 'Việc lớp', 'Chuẩn bị đồ dùng tiết Khoa học: hạt đậu, bông gòn, cốc nhựa', 5),
    t('demo-5', 'truong', 'Việc trường', 'Cập nhật nhận xét TT27 giữa kì', 12),
    t('demo-6', 'lop', 'Việc lớp', 'Gọi điện hỏi thăm phụ huynh em nghỉ ốm', null),
  ];
}

export function subscribeDemoGTasks(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
