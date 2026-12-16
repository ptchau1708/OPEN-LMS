/**
 * Đọc hiểu bằng Excel (docs/DOC_HIEU.md › Đợt 3): trang "Bài đọc" (mỗi dòng một bài đọc, có Mã bài đọc) + trang "Câu hỏi"
 * như mẫu ngân hàng, thêm cột Mã bài đọc · Kĩ năng đọc · Bằng chứng. Câu có Mã bài đọc thuộc bài đọc đó (DraftItem.passage).
 * Thuần (không đụng DOM).
 */
import { foldVietnamese } from '../text';
import { passageFromText, type DraftPassage } from './types';
import type { XlsxCell, XlsxSheet } from './xlsx';

type PCol = 'code' | 'title' | 'genre' | 'author' | 'grade' | 'body' | 'simple' | 'mid' | 'background' | 'gloss' | 'organizer' | 'image' | 'fluency';

export const PASSAGE_SHEET_NAME = 'Bài đọc';
export const PASSAGE_COLUMNS: { col: PCol; header: string; width: number; aliases: string[] }[] = [
  { col: 'code', header: 'Mã bài đọc', width: 12, aliases: ['ma bai doc', 'ma', 'ma bd', 'bai doc so'] },
  { col: 'title', header: 'Tên bài đọc', width: 26, aliases: ['ten bai doc', 'ten bai', 'ten', 'tieu de'] },
  { col: 'genre', header: 'Thể loại', width: 16, aliases: ['the loai', 'loai van ban'] },
  { col: 'author', header: 'Tác giả / nguồn', width: 20, aliases: ['tac gia / nguon', 'tac gia', 'nguon', 'tac gia nguon'] },
  { col: 'grade', header: 'Lớp', width: 6, aliases: ['lop', 'khoi'] },
  { col: 'body', header: 'Nội dung (bản đầy đủ)', width: 60, aliases: ['noi dung ban day du', 'noi dung', 'ban day du', 'bai doc', 'van ban'] },
  { col: 'simple', header: 'Bản dễ', width: 50, aliases: ['ban de', 'muc 1'] },
  { col: 'mid', header: 'Bản vừa', width: 50, aliases: ['ban vua', 'muc 2'] },
  { col: 'background', header: 'Em cần biết', width: 34, aliases: ['em can biet', 'kien thuc nen'] },
  { col: 'gloss', header: 'Chú giải', width: 34, aliases: ['chu giai', 'giai nghia tu', 'tu kho', 'tu ngu'] },
  { col: 'organizer', header: 'Sơ đồ ý', width: 40, aliases: ['so do y', 'so do'] },
  { col: 'image', header: 'Ảnh minh hoạ (link https)', width: 26, aliases: ['anh minh hoa link https', 'anh minh hoa', 'anh', 'link anh', 'tranh'] },
  { col: 'fluency', header: 'Luyện đọc to', width: 12, aliases: ['luyen doc to', 'doc to'] },
];

const fold = (s: string): string => foldVietnamese(String(s ?? '')).replace(/[():*]/g, ' ').replace(/[–—-]/g, ' ').replace(/\s+/g, ' ').trim();
/** Khoá so khớp mã bài đọc giữa hai trang ("BD 1" = "bd1"). */
export const passageCodeKey = (s: string): string => fold(s).replace(/\s+/g, '');

export interface PassageSheetResult {
  /** mã (đã gọn) → bài đọc. */
  passages: Map<string, DraftPassage>;
  /** Lớp ghi ở trang Bài đọc (theo mã) — áp cho câu của bài khi câu không ghi lớp. */
  grades: Map<string, number>;
  warnings: string[];
}

function findHeader(rows: string[][]): { row: number; map: Partial<Record<PCol, number>> } | null {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const map: Partial<Record<PCol, number>> = {};
    (rows[r] ?? []).forEach((cell, c) => {
      const f = fold(cell);
      if (!f) return;
      const hit = PASSAGE_COLUMNS.find((t) => fold(t.header) === f) ?? PASSAGE_COLUMNS.find((t) => t.aliases.includes(f));
      if (hit && map[hit.col] === undefined) map[hit.col] = c;
    });
    if (map.code !== undefined && map.body !== undefined) return { row: r, map };
  }
  return null;
}

/** Trang "Bài đọc" → các bài đọc theo mã. Dòng thiếu mã hoặc nội dung bị bỏ (có cảnh báo). */
export function readPassageRows(rowsIn: (string | number | null | undefined)[][]): PassageSheetResult {
  const rows = rowsIn.map((r) => (r ?? []).map((c) => (c === null || c === undefined ? '' : String(c).replace(/\r\n?/g, '\n').trim())));
  const out: PassageSheetResult = { passages: new Map(), grades: new Map(), warnings: [] };
  const h = findHeader(rows);
  if (!h) {
    if (rows.some((r) => r.some(Boolean))) out.warnings.push('Trang "Bài đọc" thiếu dòng tiêu đề (cần ít nhất cột "Mã bài đọc" và "Nội dung") — chưa đọc được bài đọc nào.');
    return out;
  }
  for (let r = h.row + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const get = (c: PCol): string => (h.map[c] !== undefined ? row[h.map[c] as number] ?? '' : '');
    if (!row.some(Boolean)) continue;
    const code = get('code');
    const body = get('body');
    if (!code || !body) {
      out.warnings.push(`Trang "Bài đọc", dòng ${r + 1}: thiếu ${!code ? 'Mã bài đọc' : 'Nội dung'} — bỏ qua.`);
      continue;
    }
    const key = passageCodeKey(code);
    if (out.passages.has(key)) {
      out.warnings.push(`Trang "Bài đọc", dòng ${r + 1}: mã "${code}" bị trùng — dùng bài đọc ghi trước.`);
      continue;
    }
    // Ghép lại thành chữ như mẫu Word rồi đọc bằng cùng một bộ đọc (thể loại, nguồn, chú giải, bản dễ / vừa, sơ đồ ý…).
    const lines: string[] = [];
    if (get('genre')) lines.push(`Thể loại: ${get('genre')}`);
    if (get('author')) lines.push(`Tác giả: ${get('author').replace(/^\(|\)$/g, '')}`);
    if (get('background')) lines.push(`Em cần biết: ${get('background').replace(/\s*\n\s*/g, ' ')}`);
    lines.push(body);
    if (get('gloss')) lines.push('Chú giải:', ...get('gloss').split('\n'));
    if (get('simple')) lines.push('Bản dễ:', get('simple'));
    if (get('mid')) lines.push('Bản vừa:', get('mid'));
    if (get('organizer')) {
      const [head, ...rest] = get('organizer').split('\n');
      lines.push(`Sơ đồ ý: ${head!.replace(/^sơ\s*đồ\s*(?:ý)?\s*[:：]\s*/i, '')}`, ...rest);
    }
    const img = get('image');
    if (img) {
      if (/^https:\/\/\S+$/.test(img)) lines.push(`Ảnh: ${img}`);
      else out.warnings.push(`Bài đọc "${code}": link ảnh phải bắt đầu bằng https:// — bỏ ảnh.`);
    }
    if (get('fluency')) lines.push(`Luyện đọc to: ${get('fluency')}`);
    const p = passageFromText(lines.join('\n'), get('title') || code, `xl-${key}`);
    if (get('organizer') && !p.organizer) out.warnings.push(`Bài đọc "${code}": sơ đồ ý chưa đủ hoặc chưa đúng cách ghi — bỏ sơ đồ (xem trang Hướng dẫn).`);
    out.passages.set(key, p);
    const g = Number(get('grade'));
    if (Number.isInteger(g) && g >= 1 && g <= 5) out.grades.set(key, g);
  }
  return out;
}

/* ---------------- mẫu Excel đọc hiểu ---------------- */
export const PASSAGE_SHEET_EXAMPLE: XlsxCell[][] = [
  [
    'BD1', 'Buổi sáng ở chợ quê', 'Văn xuôi', 'Theo OPEN-EDU', 4,
    'Trời vừa hửng sáng, con đường đất dẫn ra chợ quê đã rộn ràng tiếng nói cười.\n'
      + 'Các bà, các mẹ gánh những mớ rau muống xanh non, những rổ trứng gà còn ấm. Mấy chú cá rô trong chậu quẫy lên tung toé nước.\n'
      + 'Giữa chợ, hàng xôi của bà cụ đầu làng nghi ngút khói. Mùi xôi đỗ thơm lừng khiến ai đi qua cũng muốn dừng chân.\n'
      + 'Mặt trời lên cao, chợ vãn dần. Người về mang theo cả cái tình quê mộc mạc, ấm áp.',
    'Trời sáng. Mọi người đi chợ quê. Ai cũng nói cười vui vẻ.\n'
      + 'Các bà, các mẹ mang rau và trứng ra chợ. Cá rô quẫy nước trong chậu.\n'
      + 'Giữa chợ có hàng xôi. Xôi thơm lắm.\n'
      + 'Trưa đến, chợ vắng dần. Mọi người vui vẻ ra về.',
    'Trời vừa sáng, đường ra chợ quê đã rộn ràng tiếng nói cười.\n'
      + 'Các bà, các mẹ gánh rau muống xanh, rổ trứng gà còn ấm. Cá rô trong chậu quẫy nước tung toé.\n'
      + 'Giữa chợ, hàng xôi của bà cụ bốc khói. Mùi xôi đỗ thơm, ai đi qua cũng muốn dừng lại.\n'
      + 'Mặt trời lên cao, chợ vắng dần. Người về mang theo tình quê ấm áp.',
    'Chợ quê là nơi người trong làng mang rau, trứng, cá… ra bán và mua đồ dùng hằng ngày, thường họp vào buổi sáng sớm.',
    'gánh: mang đồ bằng đòn gánh đặt trên vai\nvãn: thưa dần, ít người dần',
    'Trình tự\n- Trời hửng sáng, đường ra chợ rộn ràng\n- Các bà, các mẹ gánh rau, trứng ra chợ\n- Hàng xôi giữa chợ thơm lừng\n- Mặt trời lên cao, chợ vãn dần',
    '', 'có',
  ],
];

export const PASSAGE_SHEET_GUIDE: XlsxCell[][] = [
  ['HƯỚNG DẪN MẪU EXCEL ĐỌC HIỂU'],
  [''],
  ['Tệp có hai trang: "Bài đọc" (mỗi dòng một bài đọc) và "Câu hỏi" (mỗi dòng một câu, như mẫu ngân hàng câu hỏi). Viết nhiều dòng trong một ô: Alt + Enter.'],
  ['Câu hỏi thuộc bài đọc nào thì ghi Mã bài đọc ở cột "Mã bài đọc" của câu đó. Học sinh đọc hết bài rồi mới làm câu hỏi của bài.'],
  [''],
  ['Trang "Bài đọc"', 'Cách điền'],
  ['Mã bài đọc', 'Bắt buộc. Mã ngắn để câu hỏi trỏ tới, ví dụ BD1, BD2. Mỗi bài một mã.'],
  ['Tên bài đọc', 'Tên bài. Bỏ trống: dùng mã.'],
  ['Thể loại', 'Văn xuôi | Thơ | Văn bản thông tin. Bỏ trống: máy tự đoán.'],
  ['Tác giả / nguồn', 'Ví dụ: Theo Tô Hoài; Trích "Dế Mèn phiêu lưu kí".'],
  ['Lớp', '1 đến 5 — dùng cho câu hỏi của bài khi câu không ghi lớp.'],
  ['Nội dung (bản đầy đủ)', 'Bắt buộc. Văn xuôi: mỗi đoạn một dòng trong ô. Thơ: mỗi câu thơ một dòng, các khổ cách nhau một dòng trống.'],
  ['Bản dễ, Bản vừa', 'Không bắt buộc — bài đọc ba mức: cùng nội dung, câu ngắn hơn, từ quen hơn. Nên giữ đúng số đoạn như bản đầy đủ.'],
  ['Em cần biết', 'Vài câu kiến thức nền, hiện trên đầu bài đọc.'],
  ['Chú giải', 'Mỗi dòng một từ: "từ: nghĩa".'],
  ['Sơ đồ ý', 'Dòng đầu là loại sơ đồ, các dòng sau bắt đầu bằng "- ".\nTrình tự: mỗi dòng một bước (2–6 bước, đúng thứ tự).\nSo sánh: Mèo | Chó — mỗi dòng "- đặc điểm → Mèo" (hoặc → Chó, → Cả hai), 2–8 dòng.\nNguyên nhân – kết quả: mỗi dòng "- nguyên nhân → kết quả", 2–5 dòng.'],
  ['Ảnh minh hoạ (link https)', 'Link ảnh bắt đầu bằng https://. Ảnh trong máy: tải lên ở trang soạn bài đọc sau khi lưu.'],
  ['Luyện đọc to', 'Ghi "có" để bật nút 🎙 Đọc to cho bài này.'],
  [''],
  ['Trang "Câu hỏi"', 'Như mẫu ngân hàng câu hỏi, thêm ba cột:'],
  ['Mã bài đọc', 'Mã ở trang "Bài đọc". Bỏ trống: câu không có bài đọc.'],
  ['Kĩ năng đọc', 'Tìm thông tin | Suy luận | Hiểu ý, tổng hợp | Đánh giá, liên hệ.'],
  ['Bằng chứng', 'Đoạn chứa câu trả lời và câu trích, ví dụ: đoạn 2 — “câu chứa câu trả lời”. Thơ ghi "khổ 2". Khi bấm Gợi ý, học sinh được chỉ tới đoạn đó.'],
  ['Tên gói, Mạch kiến thức', 'Ghi Tên gói ở câu đầu: tải lên là có luôn gói câu hỏi để giao.'],
];

export function passageSheet(rows: XlsxCell[][] = PASSAGE_SHEET_EXAMPLE): XlsxSheet {
  return { name: PASSAGE_SHEET_NAME, rows: [PASSAGE_COLUMNS.map((c) => c.header), ...rows], widths: PASSAGE_COLUMNS.map((c) => c.width), lists: [
    { col: PASSAGE_COLUMNS.findIndex((c) => c.col === 'genre'), values: ['Văn xuôi', 'Thơ', 'Văn bản thông tin'] },
    { col: PASSAGE_COLUMNS.findIndex((c) => c.col === 'grade'), values: ['1', '2', '3', '4', '5'] },
    { col: PASSAGE_COLUMNS.findIndex((c) => c.col === 'fluency'), values: ['có', 'không'] },
  ] };
}
