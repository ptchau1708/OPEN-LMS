/**
 * Google Tasks trên Tổng quan của GV (docs/GOOGLE_TASKS.md) — kiểu dùng chung cho app và Edge Function `google-tasks`.
 * Mã THUẦN: không React, không DOM, không thư viện ngoài (tools/sync-scoring.mjs chép sang supabase/functions/_shared/gtasks/).
 */

/** Một việc chưa xong trên Google Tasks. */
export interface GTask {
  id: string;
  listId: string;
  listTitle: string;
  title: string;
  /** Ghi chú (cắt ngắn ≤ 500 kí tự). */
  notes?: string;
  /** Hạn — chỉ có ngày (YYYY-MM-DD): Google Tasks không cho đọc giờ hạn. */
  due?: string;
  /** Lần sửa gần nhất (ISO). */
  updated: string;
  /** Việc con: id việc cha. */
  parentId?: string;
  /** Thứ tự trong danh sách (Google sắp theo chuỗi này). */
  position?: string;
  /** Mở việc trên Google Tasks (chỉ nhận https://). */
  webViewLink?: string;
  /** Việc được giao từ Gmail / Google Tài liệu / Chat. */
  source?: 'gmail' | 'docs' | 'chat';
  /** Đường dẫn kèm theo (vd thư Gmail tạo ra việc này) — chỉ https://. */
  link?: { url: string; label: string };
}

export interface GTaskList { id: string; title: string }

/** Kết quả một lần đồng bộ. */
export interface GTasksSnapshot {
  /** Tài khoản Google đang kết nối. */
  email: string;
  lists: GTaskList[];
  tasks: GTask[];
  /** Lúc lấy từ Google (ISO). */
  syncedAt: string;
  /** Quá nhiều việc — chỉ lấy một phần. */
  truncated: boolean;
}

/** Trạng thái kết nối của người đang đăng nhập. */
export interface GTasksStatus {
  /** Trường đã cài Google (máy chủ có GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET). */
  configured: boolean;
  /** Email Google bắt buộc phải dùng. null = chưa có (quản trị chưa đăng kí, email đăng nhập không phải hộp thư thật). */
  expectedEmail: string | null;
  /** 'registered': quản trị đăng kí · 'login': email đăng nhập OPEN-EDU. */
  emailFrom: 'registered' | 'login' | null;
  connected: boolean;
  googleEmail?: string;
  connectedAt?: string;
  lastSyncAt?: string;
  /** Lỗi của lần đồng bộ gần nhất (nếu có). */
  lastError?: string;
}

/** Một dòng ở trang Quản trị → Tài khoản → Giáo viên. */
export interface StaffGoogleEmail {
  userId: string;
  /** Email Google quản trị đã đăng kí. */
  registeredEmail: string | null;
  /** Email đăng nhập OPEN-EDU. */
  loginEmail: string | null;
  /** Đang kết nối bằng tài khoản Google này. */
  googleEmail: string | null;
  connectedAt: string | null;
  lastSyncAt: string | null;
}
