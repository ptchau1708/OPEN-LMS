/**
 * Tệp Word / Excel / chữ → FileDoc (dòng chữ + bảng) cho bộ đọc ma trận và bộ đọc đề — docs/DE_TU_TEP.md. THUẦN.
 * PDF và ảnh do app giáo viên mở (pdf.js, AI) rồi cũng ra FileDoc.
 */
import { cellText, readXlsx } from '../export/xlsx';
import { cleanGrid, docFromText, tidyBlocks, type DocBlock, type DocCell, type FileDoc } from './docBlocks';
import { docxToBlocks } from './docx';
import { foldVietnamese } from '../text';

export function docFromDocx(data: Uint8Array): FileDoc {
  const r = docxToBlocks(data, { numbering: true });
  const notes: string[] = [];
  if (r.mathType) notes.push(`Tệp có ${r.mathType} công thức MathType: máy không đọc được, chỗ đó để trống. Thầy/cô gõ thêm, hoặc lưu tệp thành PDF rồi tải lên.`);
  if (r.hasImages) notes.push('Tệp có hình: máy chỉ lấy chữ. Câu nào cần hình thì thầy/cô thêm hình khi soát.');
  if (r.autoNumbered) notes.push('Có số thứ tự tự động máy không đọc được. Thầy/cô xem lại số câu.');
  return { blocks: tidyBlocks(r.blocks), notes, source: 'docx' };
}

/** Mỗi trang tính một bảng; các hàng chỉ có một ô chữ ở trên đầu là dòng tiêu đề. */
export function docFromXlsx(data: Uint8Array): FileDoc {
  const blocks: DocBlock[] = [];
  for (const s of readXlsx(data).sheets) {
    if (s.hidden) continue;
    let id = 0;
    const cells: DocCell[][] = s.rows.map((r) => r.map((v) => ({ text: cellText(v).trim(), id: ++id })));
    for (const m of s.merges) {
      const a = cells[m.r1]?.[m.c1];
      if (!a) continue;
      for (let r = m.r1; r <= Math.min(m.r2, cells.length - 1); r++) for (let c = m.c1; c <= Math.min(m.c2, 200); c++) { while (cells[r]!.length <= c) cells[r]!.push({ text: '', id: ++id }); cells[r]![c] = a; }
    }
    let i = 0;
    for (; i < cells.length; i++) {
      const t = [...new Map(cells[i]!.map((c) => [c.id, c.text])).values()].filter(Boolean);
      if (t.length > 1) break;
      if (t.length) blocks.push(...t[0]!.split('\n').map((text): DocBlock => ({ kind: 'line', text })));
    }
    const grid = cleanGrid({ cells: cells.slice(i) });
    if (grid.cells.length) blocks.push({ kind: 'table', grid });
  }
  return { blocks: tidyBlocks(blocks), notes: [], source: 'xlsx' };
}

/** Tên tệp là phần đáp án / hướng dẫn chấm đi kèm một tệp đề khác. */
export function isAnswerFile(name: string): boolean {
  const f = foldVietnamese(name).replace(/[^a-z0-9]+/g, ' ');
  return /\b(?:dap an|huong dan cham|bieu diem|hdc)\b/.test(f) && !/\bde\b.*\b(?:va|kem|co|cung) (?:dap an|huong dan|hdc)/.test(f);
}

/** Nhiều tệp (từng trang ảnh, tệp đề + tệp đáp án) → một; tệp đáp án luôn đứng sau. */
export function mergeDocs(list: { name: string; doc: FileDoc }[]): FileDoc {
  if (list.length === 1) return list[0]!.doc;
  const back = list.filter((x) => isAnswerFile(x.name));
  const front = list.filter((x) => !back.includes(x));
  const blocks = front.flatMap((x) => x.doc.blocks);
  if (back.length && front.length) blocks.push({ kind: 'line', text: 'HƯỚNG DẪN CHẤM' });
  blocks.push(...back.flatMap((x) => x.doc.blocks));
  return { blocks, notes: [...new Set(list.flatMap((x) => x.doc.notes))], source: list[0]?.doc.source ?? 'text', ...(list.some((x) => x.doc.demo) ? { demo: true } : {}) };
}

export type DocKind = 'docx' | 'xlsx' | 'pdf' | 'image' | 'text' | 'doc' | 'other';
export function docKind(name: string, mime = ''): DocKind {
  if (/\.docx$/i.test(name) || /wordprocessingml/.test(mime)) return 'docx';
  if (/\.xlsx?$/i.test(name) || /spreadsheetml|ms-excel/.test(mime)) return 'xlsx';
  if (/\.pdf$/i.test(name) || mime === 'application/pdf') return 'pdf';
  if (/^image\//.test(mime) || /\.(?:jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(name)) return 'image';
  if (/\.(?:txt|md|csv)$/i.test(name)) return 'text';
  if (/\.docm?$/i.test(name) || mime === 'application/msword') return 'doc';
  return 'other';
}

/** Đọc tệp không cần trình duyệt (Word, Excel, chữ). Loại khác → ném lỗi có lời dặn. */
export function readDocBytes(data: Uint8Array, name: string, mime = ''): FileDoc {
  const kind = docKind(name, mime);
  if (kind === 'docx') return docFromDocx(data);
  if (kind === 'xlsx') return docFromXlsx(data);
  if (kind === 'text') return docFromText(new TextDecoder().decode(data).replace(/^\uFEFF/, ''));
  if (kind === 'doc') throw new Error('Đây là tệp Word đời cũ (.doc). Thầy/cô mở bằng Word rồi “Lưu thành” .docx hoặc PDF, sau đó tải lên lại.');
  throw new Error('Máy nhận tệp Word (.docx), Excel (.xlsx, .xls), PDF và ảnh (JPG, PNG). Thầy/cô chọn lại tệp nhé.');
}
