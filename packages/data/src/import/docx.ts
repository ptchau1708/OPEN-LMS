/**
 * Đọc tệp Word .docx (zip chứa word/document.xml).
 *  - docxToBlocks: dòng chữ + bảng (ô gộp được trải ra) — ma trận, bản đặc tả, đề có bảng (docs/DE_TU_TEP.md).
 *  - docxToText: cả tệp thành chữ cho bộ đọc câu hỏi. Mỗi đoạn một dòng; bảng: các ô trong một hàng ghép trên một dòng
 *    (đề hay xếp A/B/C/D trong bảng; bảng đáp án "Câu 1 2 3 / Đáp án B C A").
 *  - Đoạn chữ ĐẬM / GẠCH CHÂN / TÔ NỀN / CHỮ ĐỎ trong một lựa chọn (đoạn bắt đầu bằng "A.", "B)"…) được đánh dấu ✓
 *    để bộ đọc văn bản hiểu là đáp án đúng. Không dùng cho đoạn mà mọi chữ đều đậm.
 *  - Công thức: Equation của Word (OMML), trường EQ của Word cũ, số mũ, kí hiệu phông Symbol → ./mathText.ts.
 *  - Số thứ tự tự động ("Câu 1.", "a)") dựng lại từ numbering.xml khi `numbering: true`.
 *  - KHÔNG đọc được: hình ảnh, công thức MathType (đối tượng nhúng) — đếm lại để báo thầy/cô.
 */
import { strFromU8, unzipSync } from 'fflate';
import { blocksToText, cleanGrid, type DocBlock, type DocCell } from './docBlocks';
import { eqFieldToText, glueMath, ommlToText, parseXml, superscript, unescapeXml, xAttr, type XNode } from './mathText';
import { MARK } from './textParser';

export interface DocxTextResult {
  text: string;
  /** Số đoạn dùng đánh số tự động mà máy không dựng lại được số (số câu / chữ A, B, C không nằm trong chữ đọc ra). */
  autoNumbered: number;
  /** Số đoạn chữ được đánh dấu là đáp án đúng. */
  marked: number;
  hasImages: boolean;
  /** Số công thức MathType / Equation 3.0 (đối tượng nhúng, không đọc được chữ). */
  mathType: number;
}

export const DOCX_MAX_BYTES = 15 * 1024 * 1024;

const OPTION_START = /^\s*\(?[A-Ha-h]\s*[.)/]/;
const INLINE_OPTION = /(?:^|\s)\(?[A-Ha-h]\s*[.)]\s*\S/;

interface Run { text: string; marked: boolean }
interface Stats { autoNumbered: number; marked: number; mathType: number }

const kid = (n: XNode | undefined, name: string): XNode | undefined => n?.children.find((c) => c.name === name);
const kids = (n: XNode, name: string): XNode[] => n.children.filter((c) => c.name === name);

function on(rPr: XNode, tag: string): boolean {
  const n = kid(rPr, `w:${tag}`);
  if (!n) return false;
  const v = xAttr(n, 'w:val');
  return v === undefined || !['0', 'false', 'none', 'off'].includes(v);
}

function isRed(hex: string): boolean {
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r >= 150 && g <= 90 && b <= 90;
}

function runMarked(rPr: XNode | undefined): boolean {
  if (!rPr) return false;
  const hl = xAttr(kid(rPr, 'w:highlight'), 'w:val');
  if (on(rPr, 'b') || on(rPr, 'u') || (hl && hl !== 'none')) return true;
  const color = xAttr(kid(rPr, 'w:color'), 'w:val');
  if (color && isRed(color)) return true;
  const fill = xAttr(kid(rPr, 'w:shd'), 'w:fill');
  return !!fill && !/^(auto|ffffff)$/i.test(fill);
}

/** Dựng lại XML bên trong một nút (cho bộ đọc OMML). */
const inner = (n: XNode): string => n.children.map((c) => (c.name === '#text' ? c.text : `<${c.name}${c.attrs}>${inner(c)}</${c.name}>`)).join('');

function runText(r: XNode, stats: Stats): string {
  let out = '';
  for (const c of r.children) {
    if (c.name === 'w:t') out += unescapeXml(c.children.map((x) => x.text).join(''));
    else if (c.name === 'w:tab') out += '    ';
    else if (c.name === 'w:br' || c.name === 'w:cr') out += '\n';
    else if (c.name === 'w:noBreakHyphen') out += '-';
    else if (c.name === 'w:sym') {
      const code = parseInt(xAttr(c, 'w:char') ?? '', 16);
      if (code) out += String.fromCharCode(code < 0xf000 && code < 0x100 ? code + 0xf000 : code);
    } else if (c.name === 'w:object' && /ProgID="Equation|MathType/i.test(inner(c))) stats.mathType++;
  }
  return out;
}

/** Các mảnh chữ của một đoạn theo thứ tự: chữ thường, công thức, trường EQ. */
function runsOf(p: XNode, stats: Stats): Run[] {
  const out: Run[] = [];
  const push = (text: string, marked = false): void => {
    if (!text) return;
    const last = out[out.length - 1];
    // số nguyên đứng sát phân số → hỗn số
    out.push({ text: last ? glueMath(last.text, text).slice(last.text.length) : text, marked });
  };
  let field: { code: string; show: boolean } | null = null;
  const walk = (n: XNode): void => {
    for (const c of n.children) {
      if (c.name === 'm:oMath') push(ommlToText(inner(c)));
      else if (c.name === 'w:r') {
        const fc = kid(c, 'w:fldChar');
        const kind = xAttr(fc, 'w:fldCharType');
        if (kind === 'begin') field = { code: '', show: false };
        const code = kid(c, 'w:instrText');
        if (code && field) field.code += unescapeXml(code.children.map((x) => x.text).join(''));
        if (kind === 'separate' && field) field.show = !/^\s*eq\b/i.test(field.code);
        if (kind === 'end' && field) {
          if (/^\s*eq\b/i.test(field.code)) push(eqFieldToText(field.code));
          field = null;
          continue;
        }
        if (field && !field.show) continue;
        const rPr = kid(c, 'w:rPr');
        let t = runText(c, stats);
        const va = xAttr(rPr && kid(rPr, 'w:vertAlign'), 'w:val');
        if (va === 'superscript' && /^\s*(?:\d{1,2}|[oO])\s*$/.test(t)) t = superscript(t);
        push(t, runMarked(rPr));
        for (const o of c.children) if (o.name === 'mc:AlternateContent' || o.name === 'w:drawing') walk(o);
      } else if (!['w:pPr', 'w:del', 'mc:Fallback', 'w:txbxContent', 'w:moveFrom', 'w:p', 'w:tbl'].includes(c.name) && c.name !== '#text') walk(c);
    }
  };
  walk(p);
  return out;
}

function marked(runs: Run[], stats: Stats): string {
  const plain = runs.map((r) => r.text).join('');
  if (!plain.trim()) return '';
  const visible = runs.filter((r) => r.text.trim());
  const allMarked = visible.every((r) => r.marked);
  const isOptionLine = OPTION_START.test(plain);
  const hasInline = INLINE_OPTION.test(plain);
  if ((!isOptionLine && !hasInline) || !visible.some((r) => r.marked)) return plain;
  // Cả đoạn là MỘT lựa chọn được tô hết → đánh dấu; nhiều lựa chọn trên một dòng mà tô hết → không rõ, bỏ qua.
  if (allMarked) {
    const single = isOptionLine && !/\s\(?[B-Hb-h]\s*[.)]\s*\S/.test(plain.replace(OPTION_START, ''));
    if (!single) return plain;
    stats.marked++;
    return `${MARK}${plain}`;
  }
  let out = '';
  let prev = false;
  for (const r of runs) {
    const mark = r.marked && r.text.trim() !== '';
    if (mark && !prev) {
      // đặt dấu ngay trước chữ (sau khoảng trắng đầu) để không phá "A." ở đầu dòng
      const lead = r.text.match(/^\s*/)?.[0] ?? '';
      out += `${lead}${MARK}${r.text.slice(lead.length)}`;
      stats.marked++;
    } else out += r.text;
    if (r.text.trim() !== '') prev = mark;
  }
  return out;
}

/* ---------------- số thứ tự tự động ---------------- */
interface Level { start: number; fmt: string; text: string }
type Numbering = { levels: Map<string, Level[]>; counters: Map<string, number[]> };
const roman = (n: number): string => { let s = ''; for (const [v, r] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) while (n >= v) { s += r; n -= v; } return s; };
const numText = (n: number, fmt: string): string => {
  if (fmt === 'upperLetter' || fmt === 'lowerLetter') { const c = String.fromCharCode(65 + ((n - 1) % 26)); return fmt === 'lowerLetter' ? c.toLowerCase() : c; }
  if (fmt === 'upperRoman' || fmt === 'lowerRoman') return fmt === 'lowerRoman' ? roman(n).toLowerCase() : roman(n);
  return String(n);
};
function readNumbering(xml: string | undefined): Numbering {
  const levels = new Map<string, Level[]>();
  if (xml) {
    const root = kid(parseXml(xml), 'w:numbering');
    const abs = new Map<string, Level[]>();
    for (const a of root ? kids(root, 'w:abstractNum') : []) {
      const list: Level[] = [];
      for (const l of kids(a, 'w:lvl')) list[Number(xAttr(l, 'w:ilvl') ?? 0)] = { start: Number(xAttr(kid(l, 'w:start'), 'w:val') ?? 1), fmt: xAttr(kid(l, 'w:numFmt'), 'w:val') ?? 'decimal', text: unescapeXml(xAttr(kid(l, 'w:lvlText'), 'w:val') ?? '') };
      abs.set(xAttr(a, 'w:abstractNumId') ?? '', list);
    }
    for (const n of root ? kids(root, 'w:num') : []) {
      const base = abs.get(xAttr(kid(n, 'w:abstractNumId'), 'w:val') ?? '');
      if (!base) continue;
      const list = base.map((l) => ({ ...l }));
      for (const o of kids(n, 'w:lvlOverride')) {
        const i = Number(xAttr(o, 'w:ilvl') ?? 0);
        const s = xAttr(kid(o, 'w:startOverride'), 'w:val');
        if (s && list[i]) list[i]!.start = Number(s);
      }
      levels.set(xAttr(n, 'w:numId') ?? '', list);
    }
  }
  return { levels, counters: new Map() };
}
/** Nhãn "Câu 3." của đoạn; null = không có / dấu đầu dòng; undefined = có số tự động mà không dựng được. */
function numberLabel(p: XNode, nb: Numbering): string | null | undefined {
  const np = kid(kid(p, 'w:pPr'), 'w:numPr');
  if (!np) return null;
  const id = xAttr(kid(np, 'w:numId'), 'w:val') ?? '';
  if (id === '0') return null;
  const i = Number(xAttr(kid(np, 'w:ilvl'), 'w:val') ?? 0);
  const list = nb.levels.get(id);
  const lv = list?.[i];
  if (!list || !lv) return undefined;
  if (lv.fmt === 'bullet' || lv.fmt === 'none' || !/%\d/.test(lv.text)) return null;
  const cur = nb.counters.get(id) ?? [];
  cur[i] = (cur[i] ?? lv.start - 1) + 1;
  cur.length = i + 1;
  nb.counters.set(id, cur);
  return lv.text.replace(/%(\d)/g, (_m, d: string) => { const k = Number(d) - 1; return numText(cur[k] ?? list[k]?.start ?? 1, list[k]?.fmt ?? 'decimal'); }).trim();
}

/* ---------------- đoạn, bảng ---------------- */
function paragraphText(p: XNode, stats: Stats, nb: Numbering | null): string {
  const text = marked(runsOf(p, stats), stats);
  if (!text.trim()) return '';
  if (!nb) { if (kid(kid(p, 'w:pPr'), 'w:numPr')) stats.autoNumbered++; return text; }
  const label = numberLabel(p, nb);
  if (label === undefined) stats.autoNumbered++;
  if (!label) return text;
  return text.startsWith(MARK) ? `${MARK}${label} ${text.slice(MARK.length)}` : `${label} ${text}`;
}

/** Đoạn và bảng nằm trong một nút (thân tệp, ô bảng, hộp chữ), xuyên qua các lớp bọc w:sdt, w:ins… */
function* flow(n: XNode): Generator<XNode> {
  for (const c of n.children) {
    if (c.name === 'w:p' || c.name === 'w:tbl') {
      yield c;
      if (c.name === 'w:p') yield* boxes(c);
    } else if (!['#text', 'w:del', 'mc:Fallback', 'w:sectPr', 'w:tcPr'].includes(c.name)) yield* flow(c);
  }
}
/** Chữ trong hộp văn bản (Text Box) của một đoạn. */
function* boxes(n: XNode): Generator<XNode> {
  for (const c of n.children) {
    if (c.name === 'w:txbxContent') yield* flow(c);
    else if (c.name !== '#text' && c.name !== 'mc:Fallback' && c.name !== 'w:del') yield* boxes(c);
  }
}

function tableCells(tbl: XNode, stats: Stats, nb: Numbering | null): DocCell[][] {
  const out: DocCell[][] = [];
  let id = 0;
  const rows = function* rowsOf(n: XNode): Generator<XNode> { for (const c of n.children) if (c.name === 'w:tr') yield c; else if (c.name === 'w:sdt' || c.name === 'w:sdtContent' || c.name === 'w:ins') yield* rowsOf(c); };
  const cellsOf = function* cells(n: XNode): Generator<XNode> { for (const c of n.children) if (c.name === 'w:tc') yield c; else if (c.name === 'w:sdt' || c.name === 'w:sdtContent') yield* cells(c); };
  for (const tr of rows(tbl)) {
    const row: DocCell[] = [];
    const before = Number(xAttr(kid(kid(tr, 'w:trPr'), 'w:gridBefore'), 'w:val') ?? 0);
    for (let i = 0; i < before; i++) row.push({ text: '', id: ++id });
    for (const tc of cellsOf(tr)) {
      const pr = kid(tc, 'w:tcPr');
      const span = Math.max(1, Math.min(60, Number(xAttr(kid(pr, 'w:gridSpan'), 'w:val') ?? 1) || 1));
      const vm = kid(pr, 'w:vMerge');
      const up = vm && xAttr(vm, 'w:val') !== 'restart' ? out[out.length - 1]?.[row.length] : undefined;
      let cell: DocCell;
      if (up) cell = up;
      else {
        const lines: string[] = [];
        for (const n of flow(tc)) {
          if (n.name === 'w:p') lines.push(paragraphText(n, stats, nb));
          else for (const r of tableCells(n, stats, nb)) lines.push([...new Map(r.map((c) => [c.id, c.text])).values()].filter(Boolean).join('    '));
        }
        cell = { text: lines.filter((t) => t.trim()).join('\n'), id: ++id };
      }
      for (let i = 0; i < span; i++) row.push(cell);
    }
    out.push(row);
  }
  return out;
}

function open(data: Uint8Array): { doc: string; numbering?: string } {
  if (data.length > DOCX_MAX_BYTES) throw new Error('Tệp Word quá lớn (tối đa 15 MB). Thầy/cô chép phần câu hỏi rồi dán vào ô văn bản nhé.');
  if (data.length < 4 || data[0] !== 0x50 || data[1] !== 0x4b) {
    throw new Error('Đây không phải tệp Word .docx. Nếu là tệp .doc đời cũ, thầy/cô mở bằng Word rồi "Lưu thành" .docx, hoặc chép chữ rồi dán vào ô văn bản.');
  }
  try {
    const files = unzipSync(data, { filter: (f) => (f.name === 'word/document.xml' || f.name === 'word/numbering.xml') && f.originalSize < 80 * 1024 * 1024 });
    const doc = files['word/document.xml'];
    if (!doc) throw new Error('no document');
    const nb = files['word/numbering.xml'];
    return { doc: strFromU8(doc), ...(nb ? { numbering: strFromU8(nb) } : {}) };
  } catch {
    throw new Error('Không mở được tệp Word này (tệp hỏng hoặc có mật khẩu).');
  }
}

export interface DocxBlocks extends Omit<DocxTextResult, 'text'> { blocks: DocBlock[] }

export function docxToBlocks(data: Uint8Array, opts: { numbering?: boolean } = {}): DocxBlocks {
  const { doc, numbering } = open(data);
  const stats: Stats = { autoNumbered: 0, marked: 0, mathType: 0 };
  const nb = opts.numbering ? readNumbering(numbering) : null;
  const root = parseXml(doc);
  const body = kid(kid(root, 'w:document'), 'w:body') ?? root;
  const blocks: DocBlock[] = [];
  for (const n of flow(body)) {
    if (n.name === 'w:tbl') {
      const cells = tableCells(n, stats, nb);
      const grid = cleanGrid({ cells });
      if (grid.cells.length) blocks.push({ kind: 'table', grid });
    } else for (const l of paragraphText(n, stats, nb).split('\n')) blocks.push({ kind: 'line', text: l });
  }
  return { blocks, autoNumbered: stats.autoNumbered, marked: stats.marked, mathType: stats.mathType, hasImages: /<w:drawing\b|<w:pict\b/.test(doc) };
}

export function docxToText(data: Uint8Array, opts: { numbering?: boolean } = {}): DocxTextResult {
  const { blocks, ...rest } = docxToBlocks(data, opts);
  // ô nhiều đoạn: ghép một dòng như trước (đáp án, lựa chọn trong bảng), chỉ ô dài mới tách dòng
  const flat = blocks.map((b): DocBlock => (b.kind === 'line' ? b : { kind: 'table', grid: { cells: b.grid.cells.map((r) => r.map((c) => ({ ...c, text: c.text.replace(/\n/g, ' ') }))) } }));
  return { text: blocksToText(flat), ...rest };
}
