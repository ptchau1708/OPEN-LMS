/**
 * Nháp tự lưu trên máy: rời trang rồi quay lại vẫn còn chữ đang gõ (Nhận xét TT27, Điểm danh, Gửi phụ huynh).
 * Khoá theo tài khoản; bấm Đăng xuất thì xoá hết (máy dùng chung), quá 14 ngày thì bỏ.
 */
const PRE = 'tc-draft.';
const KEEP_MS = 14 * 86_400_000;

export function readDraft<T>(key: string): T | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(PRE + key) ?? 'null') as { at: number; v: T } | null;
    if (!v || typeof v.at !== 'number') return null;
    if (Date.now() - v.at > KEEP_MS) { dropDraft(key); return null; }
    return v.v;
  } catch { return null; }
}
export function writeDraft(key: string, v: unknown): void {
  try { window.localStorage.setItem(PRE + key, JSON.stringify({ at: Date.now(), v })); } catch { /* máy không cho lưu / hết chỗ */ }
}
export function dropDraft(key: string): void {
  try { window.localStorage.removeItem(PRE + key); } catch { /* bỏ qua */ }
}
export function dropAllDrafts(): void {
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith(PRE)) window.localStorage.removeItem(k);
  } catch { /* bỏ qua */ }
}
