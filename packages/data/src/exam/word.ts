/**
 * Xuất đề kiểm tra ra Word (.docx) — đề gốc, từng mã đề, đáp án + hướng dẫn chấm, bảng đáp án các mã.
 * Dùng cùng mô hình trang với bản xem trước (printdoc.ts). Tải lười: `import('@openedu/data/exam-word')`.
 * Ảnh trong đề do giao diện tải trước (fetch → PNG/JPEG) và truyền vào `images` theo URL.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  LeaderType,
  Packer,
  PageNumber,
  Paragraph,
  Tab,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlignTable,
  WidthType,
  type FileChild,
  type ISectionOptions,
  type ParagraphChild,
} from 'docx';
import { zipSync } from 'fflate';
import type { ExamPrintSetup } from '@openedu/contracts';
import { MARGIN_MM, LEVEL_SHORT, passageLead, scoringNote, type KeyDoc, type PaperDoc, type PrintBlock, type PrintHead, type PrintPassage, type PrintSeg } from './printdoc';

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface WordImage {
  data: Uint8Array;
  type: 'png' | 'jpg';
  /** Kích thước gốc (px). */
  width: number;
  height: number;
}

export interface ExamWordInput {
  setup: ExamPrintSetup;
  papers: PaperDoc[];
  keys: KeyDoc[];
  /** Bảng đáp án tổng hợp các mã đề (tuỳ chọn). */
  summary?: { codes: string[]; rows: { no: number; cells: string[] }[] };
  images?: Record<string, WordImage | undefined>;
  title?: string;
}

const MM = 56.6929; // twips / mm
const A4 = { w: 11906, h: 16838 };
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } as const;
const LINE = { style: BorderStyle.SINGLE, size: 6, color: '000000' } as const;
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const ALL_BORDERS = { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE };

interface Ctx {
  setup: ExamPrintSetup;
  size: number; // half-points
  width: number; // vùng chữ (twips)
  images: Record<string, WordImage | undefined>;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

function run(text: string, o: { bold?: boolean; italics?: boolean; size?: number; underline?: boolean } = {}): TextRun {
  return new TextRun({ text, bold: o.bold, italics: o.italics, ...(o.size ? { size: o.size } : {}), ...(o.underline ? { underline: {} } : {}) });
}

function para(children: ParagraphChild[], o: { align?: 'left' | 'center' | 'right' | 'both'; before?: number; after?: number; indent?: number; keepNext?: boolean; tabs?: { pos: number; leader?: boolean }[] } = {}): Paragraph {
  const align = o.align === 'center' ? AlignmentType.CENTER : o.align === 'right' ? AlignmentType.RIGHT : o.align === 'both' ? AlignmentType.JUSTIFIED : AlignmentType.LEFT;
  return new Paragraph({
    children,
    alignment: align,
    spacing: { before: o.before ?? 0, after: o.after ?? 60, line: 276 },
    ...(o.indent ? { indent: { left: o.indent } } : {}),
    ...(o.keepNext ? { keepNext: true } : {}),
    ...(o.tabs ? { tabStops: o.tabs.map((t) => ({ type: TabStopType.RIGHT, position: t.pos, ...(t.leader ? { leader: LeaderType.DOT } : {}) })) } : {}),
  });
}

function imageRun(c: Ctx, url: string | undefined, maxW: number, maxH: number): ImageRun | null {
  const img = url ? c.images[url] : undefined;
  if (!img || !img.width || !img.height) return null;
  const k = Math.min(1, maxW / img.width, maxH / img.height);
  return new ImageRun({ type: img.type, data: img.data, transformation: { width: Math.round(img.width * k), height: Math.round(img.height * k) } });
}

/** Dòng chấm kéo dài tới lề phải. */
const dotLine = (c: Ctx, indent = 0) => para([new TextRun({ children: [new Tab()] })], { indent, tabs: [{ pos: c.width - 20, leader: true }], after: 40 });

function segRuns(segs: PrintSeg[]): ParagraphChild[] {
  return segs.map((s) => {
    if ('t' in s) return run(s.t);
    if ('b' in s) return run(s.b, { bold: true });
    if ('chip' in s) return run(`[ ${s.chip} ]  `);
    return run(s.dots === 'long' ? '……………………………………………………' : '……………………');
  });
}

function cellOf(children: (Paragraph | Table)[], o: { width?: number; borders?: boolean; vAlign?: 'top' | 'center' } = {}): TableCell {
  return new TableCell({
    children,
    ...(o.width ? { width: { size: o.width, type: WidthType.DXA } } : {}),
    borders: o.borders === false ? { top: NONE, bottom: NONE, left: NONE, right: NONE } : { top: LINE, bottom: LINE, left: LINE, right: LINE },
    verticalAlign: o.vAlign === 'center' ? VerticalAlignTable.CENTER : VerticalAlignTable.TOP,
    margins: { top: 40, bottom: 40, left: 80, right: 80 },
  });
}

function grid(cols: number, cells: (Paragraph | Table)[][], width: number, borders: boolean, indent = 0): Table {
  const ws = Array.from({ length: cols }, () => Math.floor(width / cols));
  const rows: TableRow[] = [];
  for (let i = 0; i < cells.length; i += cols) {
    rows.push(new TableRow({ children: Array.from({ length: cols }, (_, j) => cellOf(cells[i + j] ?? [para([])], { width: ws[j], borders })), cantSplit: true }));
  }
  return new Table({ rows, width: { size: width, type: WidthType.DXA }, columnWidths: ws, borders: borders ? ALL_BORDERS : NO_BORDERS, ...(indent ? { indent: { size: indent, type: WidthType.DXA } } : {}) });
}

function blocks(c: Ctx, list: PrintBlock[]): FileChild[] {
  const ind = 280;
  const out: FileChild[] = [];
  for (const b of list) {
    if (b.k === 'options') {
      const cell = (o: (typeof b.opts)[number], indent = 0): Paragraph[] => {
        const img = imageRun(c, o.image, 150, 110);
        return [para([run(`${o.label}. `, { bold: true }), ...(o.text ? [run(o.text)] : []), ...(img ? [img] : [])], { after: 20, indent })];
      };
      if (b.grid) {
        const cols = b.opts.length === 3 ? 3 : b.opts.length <= 4 ? b.opts.length : 4;
        out.push(grid(cols, b.opts.map((o) => cell(o)), c.width - ind, false, ind));
      } else {
        for (const o of b.opts) out.push(...cell(o, ind));
      }
    } else if (b.k === 'line') {
      out.push(para(segRuns(b.segs), { indent: ind }));
    } else if (b.k === 'note') {
      out.push(para([run(b.text, { italics: true })], { indent: ind }));
    } else if (b.k === 'list') {
      b.lines.forEach((l, i) => out.push(para([run(`${b.marker === 'a' ? String.fromCharCode(97 + i) : i + 1}) `), ...segRuns(l)], { indent: ind })));
    } else if (b.k === 'match') {
      const n = Math.max(b.left.length, b.right.length);
      const cells: Paragraph[][] = [];
      for (let i = 0; i < n; i++) cells.push([para([run(b.left[i] ?? '')], { after: 20 })], [para([run(b.right[i] ?? '')], { after: 20 })]);
      out.push(grid(2, cells, c.width - ind, false, ind));
    }
  }
  return out;
}

/** Ô vuông "Mã đề 101" / "Đề A". */
function codeBox(text: string): Table {
  return new Table({
    rows: [new TableRow({ children: [cellOf([para([run(text, { bold: true })], { align: 'center', after: 0 })], { width: 1900, vAlign: 'center' })] })],
    width: { size: 1900, type: WidthType.DXA },
    columnWidths: [1900],
    borders: ALL_BORDERS,
    alignment: AlignmentType.RIGHT,
  });
}

function headerTable(c: Ctx, h: PrintHead): Table {
  const s = c.size - 2;
  const left: Paragraph[] = [
    ...(h.authority ? [para([run(h.authority.toUpperCase(), { size: s })], { align: 'center', after: 0 })] : []),
    para([run(h.school.toUpperCase(), { bold: true, size: s })], { align: 'center', after: 0 }),
    para([run('───────', { size: s })], { align: 'center', after: 0 }),
  ];
  const right: Paragraph[] = [
    para([run(h.examName.toUpperCase(), { bold: true, size: s })], { align: 'center', after: 0 }),
    ...(h.schoolYear ? [para([run(h.schoolYear, { bold: true, size: s })], { align: 'center', after: 0 })] : []),
    para([run(h.subjectLine, { bold: true, size: s })], { align: 'center', after: 0 }),
    para([run(h.timeLine, { italics: true, size: s })], { align: 'center', after: 0 }),
    para([run('(không kể thời gian phát đề)', { italics: true, size: s - 2 })], { align: 'center', after: 0 }),
  ];
  const w1 = Math.round(c.width * 0.42);
  return new Table({
    rows: [new TableRow({ children: [cellOf(left, { width: w1, borders: false }), cellOf(right, { width: c.width - w1, borders: false })] })],
    width: { size: c.width, type: WidthType.DXA },
    columnWidths: [w1, c.width - w1],
    borders: NO_BORDERS,
  });
}

/** Bài đọc trên đề (đọc hiểu): dòng dẫn, tên bài, đoạn văn / khổ thơ, tác giả, chú giải. */
function passageParas(c: Ctx, p: PrintPassage): Paragraph[] {
  const out: Paragraph[] = [para([run(passageLead(p), { italics: true })], { before: 120, keepNext: true })];
  if (p.repeat) return out;
  out.push(para([run(p.title, { bold: true })], { align: 'center', keepNext: true }));
  if (p.genre === 'tho') {
    for (const lines of p.blocks) {
      lines.forEach((l, i) => out.push(para([run(l)], { indent: Math.round(c.width * 0.3), after: i === lines.length - 1 ? 120 : 0, keepNext: true })));
    }
  } else {
    for (const lines of p.blocks) {
      out.push(new Paragraph({
        children: [run(lines.join(' '))], alignment: AlignmentType.JUSTIFIED,
        spacing: { before: 0, after: 40, line: 276 }, indent: { firstLine: 454 },
      }));
    }
  }
  if (p.author) out.push(para([run(`(${p.author})`, { italics: true })], { align: 'right' }));
  if (p.glossary.length) {
    const kids: ParagraphChild[] = [run('Chú giải: ', { italics: true })];
    p.glossary.forEach((g, i) => kids.push(run(g.term, { bold: true }), run(`: ${g.meaning}${i < p.glossary.length - 1 ? '; ' : '.'}`)));
    out.push(para(kids, { after: 80 }));
  }
  return out;
}

function paperSection(c: Ctx, p: PaperDoc, pageBase: number): ISectionOptions {
  const ch: FileChild[] = [headerTable(c, p.head), para([], { after: 60 }), codeBox(p.head.codeLabel)];
  if (c.setup.studentInfo) {
    ch.push(para([run('Họ và tên: '), new TextRun({ children: [new Tab()] }), run(' Lớp: ……………')], { before: 60, tabs: [{ pos: c.width - 2400, leader: true }] }));
  }
  if (c.setup.scoreBox) {
    const w1 = Math.round(c.width * 0.2);
    const rows = [
      new TableRow({ children: [cellOf([para([run('Điểm', { bold: true })], { align: 'center', after: 0 })], { width: w1 }), cellOf([para([run('Nhận xét của giáo viên', { bold: true })], { align: 'center', after: 0 })], { width: c.width - w1 })] }),
      new TableRow({ children: [cellOf([para([]), para([]), para([])], { width: w1 }), cellOf([dotLine({ ...c, width: c.width - w1 - 200 }), dotLine({ ...c, width: c.width - w1 - 200 })], { width: c.width - w1 })], cantSplit: true }),
    ];
    ch.push(para([], { after: 0 }), new Table({ rows, width: { size: c.width, type: WidthType.DXA }, columnWidths: [w1, c.width - w1], borders: ALL_BORDERS }));
  }
  if (c.setup.signatures) {
    ch.push(para([], { after: 0 }));
    const half = Math.floor(c.width / 2);
    ch.push(new Table({
      rows: [new TableRow({ children: [
        cellOf([para([run('Giáo viên coi kiểm tra', { bold: true, size: c.size - 2 })], { align: 'center', after: 0 }), para([run('(kí, ghi rõ họ tên)', { italics: true, size: c.size - 4 })], { align: 'center', after: 600 })], { width: half, borders: false }),
        cellOf([para([run('Giáo viên chấm', { bold: true, size: c.size - 2 })], { align: 'center', after: 0 }), para([run('(kí, ghi rõ họ tên)', { italics: true, size: c.size - 4 })], { align: 'center', after: 600 })], { width: c.width - half, borders: false }),
      ] })],
      width: { size: c.width, type: WidthType.DXA }, columnWidths: [half, c.width - half], borders: NO_BORDERS,
    }));
  }
  for (const part of p.parts) {
    ch.push(para([run(part.title, { bold: true }), run(` (${fmt(part.points)} điểm)`, { italics: true })], { before: 120, keepNext: true }));
    for (const q of part.questions) {
      if (q.kind === 'item' && q.passage) ch.push(...passageParas(c, q.passage));
      const pts = c.setup.showPoints ? [run(` (${fmt(q.points)} điểm)`, { italics: true })] : [];
      // đề nhiều dòng (a, b, c mỗi ý một dòng): mỗi dòng một đoạn
      const [first = '', ...more] = q.stem.split('\n').map((l) => l.trim()).filter(Boolean);
      ch.push(para([run(`Câu ${q.no}.`, { bold: true }), ...pts, run(` ${first}`)], { before: 80, align: 'both', keepNext: true }));
      for (const l of more) ch.push(para([run(l)], { align: 'both', indent: 240, keepNext: true }));
      const img = imageRun(c, q.image, Math.min(380, Math.round((c.width / 1440) * 96 * 0.8)), 260);
      if (img) ch.push(para([img], { align: 'center' }));
      if (q.kind === 'item') ch.push(...blocks(c, q.blocks));
      else for (let i = 0; i < q.lines; i++) ch.push(dotLine(c));
    }
  }
  ch.push(para([run('— HẾT —', { bold: true })], { align: 'center', before: 200 }));
  return section(c, ch, `${p.head.codeLabel}`, pageBase);
}

function section(c: Ctx, children: FileChild[], label: string, start: number): ISectionOptions {
  const m = MARGIN_MM[c.setup.margins];
  return {
    properties: {
      page: {
        size: { width: A4.w, height: A4.h },
        margin: { top: Math.round(m.top * MM), bottom: Math.round(m.bottom * MM), left: Math.round(m.left * MM), right: Math.round(m.right * MM), header: 400, footer: 400 },
        pageNumbers: { start },
      },
    },
    ...(c.setup.pageNumbers ? {
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ size: c.size - 4, children: [`${label} – Trang `, PageNumber.CURRENT] })] })] }) },
    } : {}),
    children,
  };
}

function keySection(c: Ctx, k: KeyDoc): ISectionOptions {
  const s = c.size - 2;
  const hasBase = k.rows.some((r) => r.baseNo);
  const cols = hasBase ? [700, 700, 900, 3000, 900] : [700, 900, 3400, 900];
  const rest = c.width - cols.reduce((a, b) => a + b, 0);
  const widths = [...cols, rest];
  const head = ['Câu', ...(hasBase ? ['Câu gốc'] : []), 'Mức', 'Đáp án', 'Điểm', 'Hướng dẫn chấm'];
  const cell = (t: string, o: { bold?: boolean; center?: boolean } = {}) => [para([run(t, { bold: o.bold, size: s })], { align: o.center ? 'center' : 'left', after: 0 })];
  const rows = [
    new TableRow({ tableHeader: true, children: head.map((h, i) => cellOf(cell(h, { bold: true, center: true }), { width: widths[i] })) }),
    ...k.rows.map((r) => new TableRow({ cantSplit: true, children: [
      cellOf(cell(String(r.no), { center: true }), { width: widths[0] }),
      ...(hasBase ? [cellOf(cell(r.baseNo ? String(r.baseNo) : '', { center: true }), { width: widths[1] })] : []),
      cellOf(cell(r.level ? LEVEL_SHORT[r.level] : 'TL', { center: true }), { width: widths[hasBase ? 2 : 1] }),
      cellOf(cell(r.answer, { bold: true }), { width: widths[hasBase ? 3 : 2] }),
      cellOf(cell(fmt(r.points), { center: true }), { width: widths[hasBase ? 4 : 3] }),
      cellOf(r.guide ? r.guide.split(/\n+/).map((g) => para([run(g, { size: s - 1 })], { after: 0 })) : cell(''), { width: widths[hasBase ? 5 : 4] }),
    ] })),
  ];
  const ch: FileChild[] = [
    headerTable(c, k.head),
    para([], { after: 60 }),
    para([run(`ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM — ${k.head.codeLabel.toUpperCase()}`, { bold: true, size: c.size + 2 })], { align: 'center', before: 120, after: 120 }),
    new Table({ rows, width: { size: c.width, type: WidthType.DXA }, columnWidths: widths, borders: ALL_BORDERS }),
    para([run(scoringNote(k.total), { italics: true, size: s })], { before: 120 }),
  ];
  return section(c, ch, `Đáp án ${k.head.codeLabel}`, 1);
}

function summarySection(c: Ctx, sum: NonNullable<ExamWordInput['summary']>, head: PrintHead): ISectionOptions {
  const s = c.size - 2;
  const first = 900;
  const w = Math.floor((c.width - first) / Math.max(1, sum.codes.length));
  const widths = [first, ...sum.codes.map(() => w)];
  const cell = (t: string, bold = false) => [para([run(t, { bold, size: s })], { align: 'center', after: 0 })];
  const rows = [
    new TableRow({ tableHeader: true, children: [cellOf(cell('Câu', true), { width: first }), ...sum.codes.map((code) => cellOf(cell(`Mã ${code}`, true), { width: w }))] }),
    ...sum.rows.map((r) => new TableRow({ cantSplit: true, children: [cellOf(cell(String(r.no), true), { width: first }), ...r.cells.map((x) => cellOf(cell(x), { width: w }))] })),
  ];
  return section(c, [
    headerTable(c, { ...head, codeLabel: '' }),
    para([run('BẢNG ĐÁP ÁN CÁC MÃ ĐỀ', { bold: true, size: c.size + 2 })], { align: 'center', before: 200, after: 120 }),
    new Table({ rows, width: { size: c.width, type: WidthType.DXA }, columnWidths: widths, borders: ALL_BORDERS }),
    para([run('Câu tự luận và câu nối / sắp xếp: xem phiếu đáp án của từng mã đề.', { italics: true, size: s })], { before: 120 }),
  ], 'Bảng đáp án', 1);
}

/** Tạo tệp .docx (Uint8Array). */
export async function buildExamDocx(input: ExamWordInput): Promise<Uint8Array> {
  const m = MARGIN_MM[input.setup.margins];
  const c: Ctx = { setup: input.setup, size: input.setup.fontSize * 2, width: Math.round(A4.w - (m.left + m.right) * MM), images: input.images ?? {} };
  const sections: ISectionOptions[] = [
    ...input.papers.map((p) => paperSection(c, p, 1)),
    ...input.keys.map((k) => keySection(c, k)),
    ...(input.summary && input.summary.codes.length > 1 && (input.papers[0] ?? input.keys[0]) ? [summarySection(c, input.summary, (input.papers[0] ?? input.keys[0])!.head)] : []),
  ];
  const doc = new Document({
    creator: 'OpenEdu',
    title: input.title ?? 'Đề kiểm tra',
    styles: { default: { document: { run: { font: input.setup.fontFamily, size: c.size } } } },
    sections,
  });
  return Packer.pack(doc, 'uint8array');
}

/** Gói nhiều tệp Word vào một .zip. */
export function zipFiles(files: { name: string; data: Uint8Array }[]): Uint8Array {
  return zipSync(Object.fromEntries(files.map((f) => [f.name, [f.data, { level: 6 }]])));
}

/** Tên tệp không dấu (an toàn với mọi trình duyệt, Windows, phần mềm giải nén). */
export function wordFileName(title: string, suffix: string, ext = 'docx'): string {
  const t = `${title} - ${suffix}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[–—]/g, '-').replace(/[^A-Za-z0-9 ._()-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `${t || 'De kiem tra'}.${ext}`;
}
