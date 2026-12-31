/** Toàn màn hình, kể cả Safari cũ trên iPad (tên hàm có webkit). iPhone không cho trang web làm việc này. */
type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
type LockNav = Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void } };

export const FULLSCREEN_EVENTS = ['fullscreenchange', 'webkitfullscreenchange'] as const;

export function canFullscreen(): boolean {
  if (typeof document === 'undefined' || /iPhone|iPod/.test(navigator.userAgent)) return false;
  const d = document as FsDoc;
  const el = document.documentElement as FsEl;
  return (typeof el.requestFullscreen === 'function' && d.fullscreenEnabled !== false) || (typeof el.webkitRequestFullscreen === 'function' && d.webkitFullscreenEnabled !== false);
}
export function isFullscreen(): boolean {
  const d = document as FsDoc;
  return !!(d.fullscreenElement ?? d.webkitFullscreenElement);
}
/** Phải gọi ngay trong lúc em bấm nút, trình duyệt mới cho. Trả về false khi máy không cho. */
export async function enterFullscreen(): Promise<boolean> {
  if (isFullscreen()) return true;
  if (!canFullscreen()) return false;
  const el = document.documentElement as FsEl;
  try {
    if (typeof el.requestFullscreen === 'function') await el.requestFullscreen({ navigationUI: 'hide' });
    else {
      el.webkitRequestFullscreen?.();
      await new Promise((r) => { window.setTimeout(r, 400); });
    }
  } catch { return false; }
  // Chrome, Edge: lỡ bấm phím Esc một cái thì không văng ra (muốn ra phải giữ phím).
  void (navigator as LockNav).keyboard?.lock?.(['Escape']).catch(() => undefined);
  return isFullscreen();
}
export function exitFullscreen(): void {
  (navigator as LockNav).keyboard?.unlock?.();
  if (!isFullscreen()) return;
  const d = document as FsDoc;
  try {
    if (typeof d.exitFullscreen === 'function') void d.exitFullscreen().catch(() => undefined);
    else d.webkitExitFullscreen?.();
  } catch { /* trình duyệt tự thoát rồi */ }
}
