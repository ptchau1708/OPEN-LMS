/**
 * Ma trận / bản đặc tả ↔ tệp: tải ma trận về Excel, Word và tệp mẫu để điền — docs/DE_TU_TEP.md.
 * Tệp tải về đọc lại được bằng ./matrixFile.ts (có bài thử vòng tròn).
 */
import { EXAM_LEVELS, SKILL_BY_CODE, SUBJECTS, TT27_TERM_LABEL, cellKey, cellPoints, type ExamMatrix, type Grade, type SubjectId } from '@openedu/contracts';
import { writeXlsx, type XCell, type XMerge, type XSheetSpec } from '../export/xlsx';
import { buildSimpleDocx, type DocxPara } from '../import/wordTemplate';
import { defaultRows, matrixTotals } from './matrix';

const LEVEL_NAME = { 1: 'Mức 1 (Nhận biết)', 2: 'Mức 2 (Kết nối)', 3: 'Mức 3 (Vận dụng)' } as const;
const vn = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');

export interface MatrixTable { title: string; rows: XCell[][]; merges: XMerge[]; headerRows: number }

function head(m: Pick<ExamMatrix, 'subject' | 'grade' | 'termId' | 'durationMin' | 'title'>, kind: string): string {
  return `${kind} – ${SUBJECTS[m.subject]?.name ?? ''} – Lớp ${m.grade}${m.termId ? ` – ${TT27_TERM_LABEL[m.termId]}` : ''} – Thời gian: ${m.durationMin} phút`;
}

/** Bảng ma trận: mỗi mạch hai hàng Số câu / Số điểm, mỗi mức hai cột TN / TL. */
export function matrixTable(m: ExamMatrix): MatrixTable {
  const rows: XCell[][] = [
    ['TT', 'Mạch kiến thức', 'Số câu, số điểm', LEVEL_NAME[1], null, LEVEL_NAME[2], null, LEVEL_NAME[3], null, 'Tổng', null],
    [null, null, null, 'TN', 'TL', 'TN', 'TL', 'TN', 'TL', 'TN', 'TL'],
  ];
  const merges: XMerge[] = [0, 1, 2].map((c) => ({ r1: 0, r2: 1, c1: c, c2: c }));
  for (const c of [3, 5, 7, 9]) merges.push({ r1: 0, r2: 0, c1: c, c2: c + 1 });
  const sum = { n: [0, 0, 0, 0, 0, 0, 0, 0], p: [0, 0, 0, 0, 0, 0, 0, 0] };
  m.rows.forEach((r, i) => {
    const n: number[] = [];
    const p: number[] = [];
    for (const l of EXAM_LEVELS) {
      const c = m.cells[cellKey(r.id, l)] ?? { tn: 0, tl: 0, points: 0 };
      n.push(c.tn, c.tl);
      p.push(c.tn * cellPoints(c, 'tn'), c.tl * cellPoints(c, 'tl'));
    }
    n.push(n[0]! + n[2]! + n[4]!, n[1]! + n[3]! + n[5]!);
    p.push(p[0]! + p[2]! + p[4]!, p[1]! + p[3]! + p[5]!);
    n.forEach((v, k) => { sum.n[k]! += v; sum.p[k]! += p[k]!; });
    const at = rows.length;
    rows.push([i + 1, r.label, 'Số câu', ...n.map((v) => v || null)], [null, null, 'Số điểm', ...p.map((v) => v || null)]);
    merges.push({ r1: at, r2: at + 1, c1: 0, c2: 0 }, { r1: at, r2: at + 1, c1: 1, c2: 1 });
  });
  const at = rows.length;
  rows.push([null, 'Tổng', 'Số câu', ...sum.n.map((v) => v || null)], [null, null, 'Số điểm', ...sum.p.map((v) => v || null)]);
  merges.push({ r1: at, r2: at + 1, c1: 1, c2: 1 });
  return { title: head(m, 'MA TRẬN ĐỀ KIỂM TRA'), rows, merges, headerRows: 2 };
}

/** Bảng đặc tả: mỗi mạch một hàng, yêu cầu cần đạt lấy từ kĩ năng đã chọn; ô mức ghi "2 TN (1đ)". */
export function specTable(m: ExamMatrix): MatrixTable {
  const rows: XCell[][] = [
    ['TT', 'Mạch kiến thức', 'Nội dung', 'Yêu cầu cần đạt', 'Số câu hỏi theo mức độ', null, null],
    [null, null, null, null, LEVEL_NAME[1], LEVEL_NAME[2], LEVEL_NAME[3]],
  ];
  const merges: XMerge[] = [0, 1, 2, 3].map((c) => ({ r1: 0, r2: 1, c1: c, c2: c }));
  merges.push({ r1: 0, r2: 0, c1: 4, c2: 6 });
  m.rows.forEach((r, i) => {
    const topics = [...new Set(r.skills.map((s) => SKILL_BY_CODE[s]?.topic).filter((x): x is string => !!x))];
    rows.push([i + 1, topics.length === 1 ? topics[0]! : r.label, r.label, r.skills.map((s) => `– ${SKILL_BY_CODE[s]?.text ?? s}`).join('\n'),
      ...EXAM_LEVELS.map((l) => {
        const c = m.cells[cellKey(r.id, l)];
        if (!c) return null;
        return [c.tn ? `${c.tn} TN (${vn(c.tn * cellPoints(c, 'tn'))}đ)` : '', c.tl ? `${c.tl} TL (${vn(c.tl * cellPoints(c, 'tl'))}đ)` : ''].filter(Boolean).join('\n') || null;
      })]);
  });
  return { title: head(m, 'BẢN ĐẶC TẢ ĐỀ KIỂM TRA'), rows, merges, headerRows: 2 };
}

const sheetOf = (t: MatrixTable, name: string, notes: string[], widths: number[]): XSheetSpec => {
  const pre: XCell[][] = [[t.title], ...notes.map((n) => [n]), []];
  return { name, rows: [...pre, ...t.rows], header: pre.length, headerRows: t.headerRows, merges: t.merges.map((m) => ({ ...m, r1: m.r1 + pre.length, r2: m.r2 + pre.length })), widths, landscape: true, freeze: false };
};
const M_W = [5, 34, 14, 8, 8, 8, 8, 8, 8, 8, 8];
const S_W = [5, 24, 26, 60, 16, 16, 16];

/** Ma trận đang có → tệp Excel hai trang tính: Ma trận, Bản đặc tả. */
export function buildMatrixXlsx(m: ExamMatrix): Uint8Array {
  return writeXlsx([sheetOf(matrixTable(m), 'Ma trận', [], M_W), sheetOf(specTable(m), 'Bản đặc tả', [], S_W)]);
}

/** Ma trận ví dụ cho tệp mẫu: hai đến bốn mạch đầu của môn / lớp, đủ 10 điểm. */
export function sampleMatrix(subject: SubjectId, grade: Grade): ExamMatrix {
  const rows = defaultRows(subject, grade).slice(0, 3);
  const plan = [
    { 1: [2, 0, 0.5, 0], 2: [1, 1, 0.5, 1.5], 3: [0, 1, 0, 1] },
    { 1: [2, 0, 0.5, 0], 2: [1, 1, 0.5, 2], 3: [0, 0, 0, 0] },
    { 1: [1, 0, 0.5, 0], 2: [1, 1, 0.5, 1.5], 3: [0, 0, 0, 0] },
  ] as const;
  const cells: ExamMatrix['cells'] = {};
  rows.forEach((r, i) => { for (const l of EXAM_LEVELS) { const [tn, tl, a, b] = plan[i]![l]; if (tn || tl) cells[cellKey(r.id, l)] = { tn, tl, points: a || b, ...(tn && tl ? { pointsTl: b } : {}) }; } });
  return { id: '', title: 'Ma trận mẫu', subject, grade, termId: 'CK1', durationMin: 40, rows: rows.map((r) => ({ ...r, skills: r.skills.slice(0, 3) })), cells };
}

const MATRIX_NOTES = ['Sửa tên mạch, số câu, số điểm (điểm của cả ô, không phải điểm mỗi câu). Thêm, bớt hàng được. Mạch nào không ra câu ở mức nào thì để trống.'];
const SPEC_NOTES = ['Mỗi ô mức ghi số câu, dạng, điểm của ô: “2 TN (1đ)”. Yêu cầu cần đạt mỗi ý một dòng, chép từ chương trình: máy dựa vào đó để chọn kĩ năng và tự sinh ma trận.'];

export type MatrixTemplateKind = 'ma-tran' | 'dac-ta';
export function buildMatrixTemplateXlsx(kind: MatrixTemplateKind, subject: SubjectId, grade: Grade): Uint8Array {
  const m = sampleMatrix(subject, grade);
  return writeXlsx([kind === 'ma-tran' ? sheetOf(matrixTable(m), 'Ma trận', MATRIX_NOTES, M_W) : sheetOf(specTable(m), 'Bản đặc tả', SPEC_NOTES, S_W)]);
}

const docxOf = (t: MatrixTable, notes: string[], widths: number[]): Uint8Array => {
  const cells = t.rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : typeof v === 'number' ? vn(v) : String(v))));
  const out: DocxPara[] = [{ kind: 'title', text: t.title }, ...notes.map((text) => ({ kind: 'note' as const, text })), { text: '', table: { rows: cells, merges: t.merges, headerRows: t.headerRows, widths } }, { text: '' }];
  return buildSimpleDocx(out, { landscape: true });
};
export function buildMatrixTemplateDocx(kind: MatrixTemplateKind, subject: SubjectId, grade: Grade): Uint8Array {
  const m = sampleMatrix(subject, grade);
  return kind === 'ma-tran' ? docxOf(matrixTable(m), MATRIX_NOTES, M_W) : docxOf(specTable(m), SPEC_NOTES, S_W);
}

/** Tên tệp gọn: "Ma tran Toan 5 Cuoi hoc ki I". */
export const matrixFileName = (m: ExamMatrix): string => `Ma trận ${m.title}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
export const matrixPoints = (m: ExamMatrix): number => matrixTotals(m).points;
