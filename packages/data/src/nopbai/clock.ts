/**
 * Giờ máy chủ. Máy ở trường hay chạy sai giờ vài phút: "đang mở", "còn 12 phút", "mở 15 phút" phải tính theo giờ máy chủ,
 * không theo đồng hồ của máy đang xem.
 */
let skew = 0;
export const dropNow = (): number => Date.now() + skew;
export function seeServerTime(iso: string | undefined): void {
  const t = iso ? Date.parse(iso) - Date.now() : NaN;
  if (Number.isFinite(t)) skew = t;
}
