/**
 * Ghi lỗi phía app: giữ 20 lỗi gần nhất trên máy (để thầy/cô chép gửi quản trị) và, ở chế độ Supabase khi đã đăng nhập,
 * gửi về v2.client_errors (RPC log_client_error, tối đa 20 lỗi/người/ngày). Không bao giờ ném lỗi ra ngoài.
 */
import { isDemoMode } from './env';

export type ClientApp = 'learner' | 'teacher' | 'present';
export interface ClientErrorEntry { app: ClientApp; message: string; stack?: string; url: string; userAgent: string; at: string }

const KEY = 'openedu:client-errors';
const MAX = 20;
const sent = new Set<string>();

/** Lỗi tải mảnh mã sau khi app vừa được cập nhật — cách chữa là tải lại trang. */
export function isChunkLoadError(err: unknown): boolean {
  const m = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  return /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed|error loading dynamically|disallowed MIME type|valid JavaScript MIME type/i.test(m);
}

/**
 * Không phải lỗi phần mềm: mất mạng (hàng đợi offline đã lo), hoặc trình duyệt không tải được sw.js vì mạng hay vì
 * môi trường chặn service worker (khung trình duyệt nhúng). App vẫn chạy bình thường, chỉ thiếu phần dùng offline.
 * sw.js hỏng thật (404, sai kiểu tệp, lỗi khi chạy) có câu báo khác nên vẫn được ghi lại.
 */
export function isNetworkNoise(err: unknown): boolean {
  const m = String((err as Error | undefined)?.message ?? err ?? '');
  return /Failed to fetch|NetworkError|Load failed|network/i.test(m)
    || /ServiceWorker.*unknown error occurred when fetching the script/i.test(m);
}

const RELOAD_KEY = 'openedu:reloaded-for-update';
/** Không tải lại lần nữa trong khoảng này (tránh tải lại liên tục nếu lỗi không phải do bản cũ). */
const RELOAD_GAP_MS = 30_000;

/**
 * App đang chạy bản cũ: vừa có bản mới, các tệp mã cũ đã bị xoá (Vercel build lại, service worker dọn bộ nhớ đệm)
 * → tải lại trang để lấy bản mới. Mỗi 30 giây tối đa một lần; mất mạng thì không tải lại (trang offline lo).
 * Trả về true nếu đang tải lại.
 */
export function reloadForNewVersion(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GAP_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false; // không ghi nhớ được thì thôi, để khỏi tải lại vòng vòng
  }
  window.location.reload();
  return true;
}

export function toClientError(app: ClientApp, err: unknown, extraStack?: string): ClientErrorEntry {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'Lỗi không rõ');
  const stack = [e.stack, extraStack].filter(Boolean).join('\n').slice(0, 4000) || undefined;
  return {
    app, message: (e.message || e.name || 'Lỗi không rõ').slice(0, 500), stack,
    url: typeof location !== 'undefined' ? location.pathname.slice(0, 300) : '',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 300) : '',
    at: new Date().toISOString(),
  };
}

export function readClientErrors(): ClientErrorEntry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

export function reportClientError(app: ClientApp, err: unknown, extraStack?: string): ClientErrorEntry {
  const entry = toClientError(app, err, extraStack);
  try { localStorage.setItem(KEY, JSON.stringify([entry, ...readClientErrors()].slice(0, MAX))); } catch { /* máy đầy / chế độ riêng tư */ }
  const sig = `${entry.app}|${entry.message}`;
  if (!isDemoMode() && !sent.has(sig) && sent.size < MAX) {
    sent.add(sig);
    void import('./supabase/client')
      .then(({ getSupabaseClient }) => getSupabaseClient())
      .then((sb) => sb.rpc('log_client_error', { p: entry }))
      .then(() => undefined, () => undefined);
  }
  return entry;
}

/** Bắt lỗi ngoài React (promise bị bỏ rơi, lỗi script). Gọi một lần ở main.tsx. */
export function installClientErrorHandlers(app: ClientApp): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('error', (e) => { if (e.error) reportClientError(app, e.error); });
  // Vite báo khi không tải được mảnh mã (thường do vừa có bản mới) → tải lại trang thay vì để hỏng màn hình.
  window.addEventListener('vite:preloadError', (e) => { if (reloadForNewVersion()) e.preventDefault(); });
  window.addEventListener('unhandledrejection', (e) => {
    if (isChunkLoadError(e.reason)) { reloadForNewVersion(); return; }
    if (isNetworkNoise(e.reason)) return;
    reportClientError(app, e.reason);
  });
}
