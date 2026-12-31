/** Câu chữ về chế độ phòng thi cho thầy/cô: trung tính, chỉ kể lại, không kết luận em gian lận. */
import { countGuard, type GuardEvent, type GuardEventKind, type GuardSettings } from '@openedu/contracts';

export const GUARD_KIND_TEXT: Record<GuardEventKind, string> = {
  hidden: 'Mở tab, ứng dụng khác hoặc tắt màn hình',
  blur: 'Bấm sang cửa sổ hoặc thanh bên khác',
  left: 'Đóng bài rồi vào lại',
  picker: 'Mở máy ảnh, chọn tệp hoặc xin micro (không tính)',
  'fullscreen-exit': 'Thoát toàn màn hình',
  'no-fullscreen': 'Máy không bật được toàn màn hình',
  copy: 'Thử chép hoặc dán (máy đã chặn)',
};
const LONG_PICKER_MS = 180_000;

/** 12 giây · 1 phút 5 giây · 2 giờ 10 phút */
export function awayText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} giây`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} phút ${s % 60} giây` : `${m} phút`;
  return m % 60 ? `${Math.floor(m / 60)} giờ ${m % 60} phút` : `${Math.floor(m / 60)} giờ`;
}

/** `breakMs`: xem countGuard. */
export function guardLines(events: readonly GuardEvent[], breakMs?: number): string[] {
  const c = countGuard(events, breakMs);
  const out: string[] = [];
  if (c.leaves) out.push(`Rời bài ${c.leaves} lần${c.awayMs >= 1000 ? `, tổng ${awayText(c.awayMs)}` : ''}${c.open ? ' (có lần chưa quay lại)' : ''}`);
  if (c.fullscreenExits) out.push(`Thoát toàn màn hình ${c.fullscreenExits} lần`);
  if (c.noFullscreen) out.push('Máy không bật được toàn màn hình');
  if (c.copies) out.push(`Thử chép, dán ${c.copies} lần (máy đã chặn)`);
  if (c.pickerMs >= LONG_PICKER_MS) out.push(`Mở máy ảnh, chọn tệp lâu: ${awayText(c.pickerMs)}`);
  if (c.breaks) out.push(`Nghỉ rồi làm tiếp ${c.breaks} lần`);
  return out;
}

/** Một dòng tóm tắt cấu hình (danh sách, trang kết quả). */
export function guardSettingsText(g?: GuardSettings | null): string {
  if (!g?.on) return '';
  return `Phòng thi: ${g.maxLeaves ? `rời bài quá ${g.maxLeaves} lần thì thu bài` : 'nhắc và ghi lại khi em rời bài'}${g.listen ? '' : ', không nghe đọc đề'}`;
}
/** Báo thầy/cô khi máy chủ chưa có SQL 60: bài vẫn lưu, chỉ chế độ phòng thi chưa bật. */
export const GUARD_NEED_SQL = 'Đã lưu bài, riêng chế độ phòng thi chưa bật được: quản trị cần chạy SQL 60 trên Supabase.';
export const guardMissed = (want?: GuardSettings | null, got?: GuardSettings | null): boolean => !!want?.on && !got?.on;
