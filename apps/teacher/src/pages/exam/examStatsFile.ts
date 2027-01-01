/** Tải tệp Excel thống kê bài kiểm tra về máy (docs/THONG_KE_KIEM_TRA.md). Tệp riêng để mở trang không phải tải mã Excel. */
import { bridge, csvFileName } from '@openedu/data';

export function downloadExamStats(i: Parameters<typeof bridge.examStatsBook>[0] & { when: string }): void {
  const { when, ...book } = i;
  bridge.downloadBytes(csvFileName(`thong ke kiem tra ${i.className} ${when}`, 'xlsx'), bridge.examStatsBook(book));
}
export function downloadPupilExams(i: Parameters<typeof bridge.pupilExamBook>[0]): void {
  bridge.downloadBytes(csvFileName(`ket qua kiem tra ${i.name} ${i.label}`, 'xlsx'), bridge.pupilExamBook(i));
}
