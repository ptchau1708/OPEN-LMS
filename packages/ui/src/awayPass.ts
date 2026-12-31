/**
 * Máy hỏi quyền micro, mở máy ảnh, mở hộp chọn tệp thì trang mất tiêu điểm, có khi thoát toàn màn hình. Đó là việc của bài, không
 * phải em rời bài: chỗ gọi xin phép ở đây, chế độ phòng thi (docs/PHONG_THI.md) thấy có phép thì không tính.
 */
const holds = new Map<number, number>();
let next = 1;
/** Trả phép xong vẫn để thêm chừng này (ms): trang lấy lại tiêu điểm chậm hơn câu trả lời của máy. */
const TAIL = 1500;

/** Xin phép trong tối đa `ms`. Gọi hàm trả về khi xong việc. */
export function holdAway(ms = 60_000): () => void {
  const id = next++;
  holds.set(id, Date.now() + ms);
  return () => { const end = holds.get(id); if (end !== undefined) holds.set(id, Math.min(end, Date.now() + TAIL)); };
}
export function awayHeld(now = Date.now()): boolean {
  for (const [id, end] of holds) if (end <= now) holds.delete(id);
  return holds.size > 0;
}
/** Em đã quay lại từ máy ảnh, hộp chọn tệp: phép cũ hết giá trị. */
export function clearAwayHolds(): void {
  holds.clear();
}
