/** Địa chỉ nào thuộc phần nào thầy/cô bật / tắt được cho học sinh (docs/PHAN_QUYEN.md). null = luôn mở. */
import type { StudentFeature } from '@openedu/contracts';

const RULES: [RegExp, StudentFeature][] = [
  [/^\/choi(\/|$)/, 'dau-truong'],
  [/^\/hoc\/?$/, 'ban-do'],
  [/^\/on-thi(\/|$)/, 'on-thi'],
  [/^\/nop-bai(\/|$)/, 'nop-bai'],
  [/^\/thao-luan(\/|$)/, 'thao-luan'],
  [/^\/(ung-dung|trang)(\/|$)/, 'ung-dung'],
  [/^\/vuon-lop(\/|$)/, 'vuon-lop'],
  [/^\/cua-hang(\/|$)/, 'cua-hang'],
];

export function featureOf(path: string, search = ''): StudentFeature | null {
  const f = RULES.find(([re]) => re.test(path))?.[1] ?? null;
  // Bài ôn thi thầy/cô giao và kết quả đã làm luôn mở được.
  if (f === 'on-thi' && (/^\/on-thi\/giao\//.test(path) || /\/ket-qua\//.test(path) || new URLSearchParams(search).has('giao'))) return null;
  return f;
}

export function pathOpen(to: string, can: (key: string) => boolean): boolean {
  const i = to.indexOf('?');
  const f = i < 0 ? featureOf(to) : featureOf(to.slice(0, i), to.slice(i));
  return !f || can(f);
}
