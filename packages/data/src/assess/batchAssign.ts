/**
 * Chụp bài làm trên giấy (app GV): gán ảnh / trang PDF cho học sinh (thuần, để kiểm thử).
 *   - Tệp đặt tên trùng tên một em ("Nguyen Van An.pdf", "03_Nguyễn Văn An - trang 2.jpg") → gán cả tệp cho em đó.
 *   - Còn lại: lần lượt theo danh sách lớp, mỗi em `perStudent` trang (bỏ em đã có ảnh trong lượt này).
 */
/** Bỏ dấu tiếng Việt (chép từ ../text để thư mục assess vẫn THUẦN, chép được sang Edge Function). */
function foldVietnamese(s: string): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/\s+/g, ' ').trim();
}

const norm = (s: string): string => foldVietnamese(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Tên tệp → tên học sinh đoán được (bỏ đuôi, số thứ tự đầu, "trang 2", "bai lam"…). */
export function fileStem(fileName: string): string {
  return norm(fileName.replace(/\.[a-z0-9]{2,5}$/i, ''))
    .replace(/^\d+\s+/, '')
    .replace(/\b(trang|tr|page|p)\s*\d+\b/g, ' ')
    .replace(/\b(bai lam|bai|kiem tra|ktra|scan|img|image|anh)\b/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Em có tên khớp tên tệp (đúng cả họ tên, không dấu); không khớp / trùng tên → ''. */
export function matchStudentByFileName(fileName: string, students: { id: string; name: string }[]): string {
  const stem = fileStem(fileName);
  if (stem.length < 3) return '';
  const names = students.map((s) => ({ id: s.id, n: norm(s.name) }));
  const exact = names.filter((s) => s.n === stem);
  if (exact.length === 1) return exact[0]!.id;
  if (exact.length > 1) return '';
  // Tên tệp chứa trọn họ tên (vd "4A Nguyen Van An"), chỉ một em khớp, ưu tiên tên dài nhất.
  const within = names.filter((s) => s.n.length >= 5 && ` ${stem} `.includes(` ${s.n} `)).sort((a, b) => b.n.length - a.n.length);
  if (within.length && (within.length === 1 || within[0]!.n.length > within[1]!.n.length)) return within[0]!.id;
  return '';
}

export interface BatchPageIn<T> {
  data: T;
  /** Gán sẵn (khớp tên tệp). */
  studentId?: string;
}

/**
 * Gán tiếp các trang mới sau các trang đã có. `queue` = id học sinh theo thứ tự danh sách lớp (đã bỏ em đã nộp nếu cần).
 * Trang có `studentId` giữ nguyên; trang còn lại: tiếp em đang dở (chưa đủ `perStudent` trang), rồi em kế tiếp chưa có trang nào.
 */
export function assignBatchPages<T>(prev: { studentId: string }[], incoming: BatchPageIn<T>[], queue: string[], perStudent: number): { data: T; studentId: string }[] {
  const used = new Set(prev.map((p) => p.studentId).filter(Boolean));
  for (const x of incoming) if (x.studentId) used.add(x.studentId);
  const out: { data: T; studentId: string }[] = [];
  let cur = '';
  let curCount = 0;
  // Em đang dở: em của trang cuối (theo thứ tự tự động), nếu chưa đủ trang.
  const lastAuto = [...prev].reverse().find((p) => p.studentId);
  if (lastAuto) {
    cur = lastAuto.studentId;
    curCount = prev.filter((p) => p.studentId === cur).length;
  }
  for (const x of incoming) {
    if (x.studentId) {
      out.push({ data: x.data, studentId: x.studentId });
      continue;
    }
    let sid = '';
    if (cur && curCount < perStudent) sid = cur;
    else {
      const from = cur ? queue.indexOf(cur) + 1 : 0;
      sid = queue.slice(Math.max(0, from)).find((id) => !used.has(id)) ?? queue.find((id) => !used.has(id)) ?? '';
      if (sid) { cur = sid; curCount = 0; used.add(sid); }
    }
    if (sid) curCount++;
    out.push({ data: x.data, studentId: sid });
  }
  return out;
}
