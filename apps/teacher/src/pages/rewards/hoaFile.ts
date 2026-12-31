/** Tải tệp Excel thống kê bông hoa về máy (docs/BONG_HOA.md). Tệp riêng để mở trang không phải tải mã Excel. */
import { bridge, csvFileName } from '@openedu/data';

export function downloadFlowers(i: Parameters<typeof bridge.flowerBook>[0] & { when: string }): void {
  const { when, ...book } = i;
  bridge.downloadBytes(csvFileName(`bong hoa ${i.className} ${when}`, 'xlsx'), bridge.flowerBook(book));
}
