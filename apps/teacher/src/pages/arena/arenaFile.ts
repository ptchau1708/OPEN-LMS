/** Tải tệp Excel thống kê đấu trường về máy (docs/DAU_TRUONG.md mục 6). Tệp riêng để mở trang không phải tải mã Excel. */
import { bridge, csvFileName } from '@openedu/data';

export function downloadArena(i: Parameters<typeof bridge.arenaBook>[0]): void {
  bridge.downloadBytes(csvFileName(`thong ke dau truong ${i.className} ${i.label}`, 'xlsx'), bridge.arenaBook(i));
}
export function downloadPupilArena(i: Parameters<typeof bridge.pupilArenaBook>[0]): void {
  bridge.downloadBytes(csvFileName(`dau truong ${i.name} ${i.label}`, 'xlsx'), bridge.pupilArenaBook(i));
}
