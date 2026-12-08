/**
 * Link bài thầy/cô gửi (Zalo, tin nhắn, QR): em chưa đăng nhập → nhớ đường dẫn → đăng nhập xong vào thẳng bài.
 * Nhớ trong sessionStorage để không mất khi trang đăng nhập tải lại. docs/CHIA_SE_LINK.md
 */
const FROM_KEY = 'oe.from';
/** Đường dẫn trong app (không cho chuyển ra trang ngoài). */
const safePath = (p: string | null | undefined): string | null => (p && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/dang-nhap') ? p : null);
export function rememberFrom(p: string): void {
  try { if (safePath(p) && p !== '/') sessionStorage.setItem(FROM_KEY, p); } catch { /* bỏ qua */ }
}
/** Trang cần mở sau khi đăng nhập: từ chuyển hướng, hoặc link đã nhớ. Đọc xong thì xoá. */
export function takeFrom(state: unknown): string | null {
  let saved: string | null = null;
  try { saved = sessionStorage.getItem(FROM_KEY); sessionStorage.removeItem(FROM_KEY); } catch { /* bỏ qua */ }
  return safePath((state as { from?: string } | null)?.from) ?? safePath(saved);
}
