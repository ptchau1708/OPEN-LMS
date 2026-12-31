/**
 * Tệp đã đọc → dòng chữ và bảng, chung cho Word, Excel, PDF, ảnh (AI chép) và chữ dán — docs/DE_TU_TEP.md. THUẦN.
 */
import { tidyMath } from './mathText';

/** Ô bảng: ô gộp được trải ra, các ô cùng `id` là một ô gốc. */
export interface DocCell { text: string; id: number }
export interface DocGrid { cells: DocCell[][] }
export type DocBlock = { kind: 'line'; text: string } | { kind: 'table'; grid: DocGrid };

export interface FileDoc {
  blocks: DocBlock[];
  /** Điều thầy/cô cần biết về tệp (hình không đọc được, công thức MathType…). */
  notes: string[];
  source: 'docx' | 'xlsx' | 'pdf' | 'ai' | 'text';
  demo?: boolean;
}

/** Bỏ hàng / cột trống hoàn toàn, gọn khoảng trắng. */
export function cleanGrid(g: DocGrid): DocGrid {
  const w = Math.max(0, ...g.cells.map((r) => r.length));
  const full = g.cells.map((r, ri) => Array.from({ length: w }, (_x, c) => r[c] ?? { text: '', id: -(ri * 1000 + c) - 1 }));
  const t = full.map((r) => r.map((c) => ({ ...c, text: c.text.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').trim() })));
  const cols = Array.from({ length: w }, (_x, c) => t.some((r) => r[c]!.text));
  return { cells: t.filter((r) => r.some((c) => c.text)).map((r) => r.filter((_c, i) => cols[i])) };
}

/** Bảng chữ thường (không ô gộp) → DocGrid. */
export const plainGrid = (rows: string[][]): DocGrid => cleanGrid({ cells: rows.map((r, ri) => r.map((text, c) => ({ text: text ?? '', id: ri * 1000 + c }))) });

/** Các ô của một hàng, mỗi ô gộp chỉ lấy một lần. */
export function rowTexts(row: DocCell[]): string[] {
  const seen = new Set<number>();
  return row.filter((c) => !seen.has(c.id) && seen.add(c.id)).map((c) => c.text);
}

/** Cả tệp → chữ, mỗi hàng bảng một dòng (ô cách nhau 4 khoảng trắng; ô dài thì mỗi ô một dòng) — đầu vào của bộ đọc câu hỏi. */
export function blocksToText(blocks: DocBlock[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.kind === 'line') { out.push(b.text); continue; }
    const done = new Set<number>();
    for (const r of b.grid.cells) {
      const cells = r.filter((c) => !done.has(c.id) && done.add(c.id)).map((c) => c.text).filter(Boolean);
      if (!cells.length) continue;
      if (cells.some((c) => c.length > 120 || c.includes('\n'))) out.push(...cells);
      else out.push(cells.join('    '));
    }
    out.push('');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Chuẩn hoá công thức ở mọi dòng, mọi ô. */
export const tidyBlocks = (blocks: DocBlock[]): DocBlock[] =>
  blocks.map((b) => (b.kind === 'line' ? { kind: 'line', text: tidyMath(b.text) } : { kind: 'table', grid: { cells: b.grid.cells.map((r) => r.map((c) => ({ ...c, text: tidyMath(c.text) }))) } }));

/** Dòng "| a | b |" (AI chép bảng, Markdown) hoặc cách nhau bằng phím Tab (dán từ Word / Excel) → bảng; còn lại là dòng. */
export function textToBlocks(text: string): DocBlock[] {
  const out: DocBlock[] = [];
  let rows: string[][] = [];
  const flush = (): void => {
    if (rows.length >= 2) {
      // ô để trống ở dòng dưới của Markdown không cho biết có gộp hay không: để trống, bộ đọc ma trận tự kế thừa
      out.push({ kind: 'table', grid: plainGrid(rows) });
    } else for (const r of rows) out.push({ kind: 'line', text: r.join('    ') });
    rows = [];
  };
  for (const raw of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const l = raw.trim();
    if (/^\|.*\|$/.test(l)) {
      const cells = l.slice(1, -1).split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n').trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c) || !c) && cells.some(Boolean)) continue;
      rows.push(cells);
      continue;
    }
    if ((raw.match(/\t/g) ?? []).length >= 2) { rows.push(raw.split('\t').map((c) => c.trim())); continue; }
    flush();
    out.push({ kind: 'line', text: raw.replace(/\t/g, '    ').trimEnd() });
  }
  flush();
  return out;
}

export const docFromText = (text: string, source: FileDoc['source'] = 'text', extra: Partial<FileDoc> = {}): FileDoc => ({ blocks: tidyBlocks(textToBlocks(text)), notes: [], source, ...extra });
