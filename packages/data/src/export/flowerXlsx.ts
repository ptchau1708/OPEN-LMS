/** Tệp Excel thống kê bông hoa của lớp (docs/BONG_HOA.md): Từng em, Nguồn hoa, Từng việc. THUẦN, có kiểm thử. */
import { SUBJECTS, type FlowerRow, type FlowerStudent } from '@openedu/contracts';
import { earnedOf, flowerRowDetail, flowerRowTitle, flowerSourceName, flowerTotals } from '../flowers/stats';
import { writeXlsx, type XCell } from './xlsx';

export interface FlowerBookInput {
  className: string;
  /** "Từ trước tới nay", "Tháng 12/2026"… */
  label: string;
  students: { id: string; name: string }[];
  stats: FlowerStudent[];
  rows: FlowerRow[];
  /** Nhật ký dài quá, chỉ có các dòng mới nhất. */
  more?: boolean;
}
const vn = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

export function flowerBook(i: FlowerBookInput): Uint8Array {
  const by = new Map(i.stats.map((s) => [s.userId, s]));
  const list = i.students.map((s) => ({ ...s, f: by.get(s.id) ?? { userId: s.id, balance: 0, spent: 0, sources: {} } }));
  const t = flowerTotals(list.map((x) => x.f));
  const title = `BÔNG HOA LỚP ${i.className} — ${i.label.toUpperCase()}`;
  const names = new Map(i.students.map((s) => [s.id, s.name]));
  const n = t.sources.length;
  return writeXlsx([
    { name: 'Từng em', header: 1, freezeCols: 2, landscape: true, centerCols: [0, ...Array.from({ length: n + 3 }, (_, k) => k + 2)],
      rows: [[title], ['STT', 'Họ và tên', 'Nhận được', ...t.sources.map((s) => s.name), 'Đã đổi đồ', 'Đang có'],
        ...list.map((x, k): XCell[] => [k + 1, x.name, earnedOf(x.f), ...t.sources.map((s) => x.f.sources[s.id] ?? 0), x.f.spent, x.f.balance]),
        [null, 'Cả lớp', t.earned, ...t.sources.map((s) => s.coins), t.spent, t.balance]] },
    { name: 'Nguồn hoa', header: 1, rows: [[title], ['Việc', 'Số bông hoa', 'Tỉ lệ (%)', 'Số em'],
      ...[...t.sources].sort((a, b) => b.coins - a.coins).map((s): XCell[] => [s.name, s.coins, t.earned ? Math.round((s.coins / t.earned) * 1000) / 10 : 0, s.students])] },
    { name: 'Từng việc', header: 1, rows: [[i.more ? `${title} (chỉ các dòng mới nhất)` : title], ['Ngày', 'Họ và tên', 'Việc', 'Nội dung', 'Môn', 'Chi tiết', 'Số bông hoa'],
      ...i.rows.filter((r) => names.has(r.userId)).map((r): XCell[] => [vn(r.day), names.get(r.userId) ?? '', flowerSourceName(r.source), flowerRowTitle(r) ?? '', r.subject ? SUBJECTS[r.subject]?.name ?? '' : '', [flowerRowDetail(r), r.by].filter(Boolean).join(' · '), r.coins])] },
  ]);
}
