/** Thẻ QR đăng nhập: https://<app học sinh>/vao-the#<mã> (docs/QUAN_LI_TAI_KHOAN.md). */

const TOKEN = /^[0-9a-f]{64}$/;

/** Đọc mã trong phần # hoặc trong cả địa chỉ quét được. */
export function cardToken(text: string): string | null {
  const s = text.trim();
  const t = (s.includes('#') ? s.slice(s.indexOf('#') + 1) : s).toLowerCase();
  return TOKEN.test(t) && (!s.includes('#') || s.startsWith('#') || s.includes('/vao-the#')) ? t : null;
}

interface Detector { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorClass = { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> };
/** Trình duyệt tự đọc được mã QR (Chrome trên Android, ChromeOS, macOS). Máy khác dùng máy ảnh của máy. */
export async function qrDetector(): Promise<Detector | null> {
  const C = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!C || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    const list = await C.getSupportedFormats?.();
    return !list || list.includes('qr_code') ? new C({ formats: ['qr_code'] }) : null;
  } catch { return null; }
}
