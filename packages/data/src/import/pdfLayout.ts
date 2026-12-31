/**
 * Bố cục một trang PDF có chữ → các dòng và các bảng, THUẦN (không cần pdf.js, không DOM) — docs/DE_TU_TEP.md.
 *  - Phân số xếp tầng: gạch ngang ngắn có số ở trên và ở dưới → "13/100"; số nguyên đứng trước → hỗn số "6 15/1000".
 *  - Chữ số nhỏ viết cao hơn dòng → mũ (cm²).
 *  - Bảng: dựng từ đường kẻ (kể cả ô gộp) → DocGrid.
 *  - Dòng bị xuống hàng vì hết chỗ → nối lại thành một dòng.
 */
import { cleanGrid, type DocBlock, type DocGrid } from './docBlocks';
import { fraction, superscript } from './mathText';

export interface PdfToken { s: string; x: number; /** Đường chân chữ (gốc toạ độ ở góc dưới trái). */ y: number; w: number; h: number }
/** Đường kẻ hoặc hình chữ nhật mảnh. */
export interface PdfRule { x1: number; y1: number; x2: number; y2: number }
export interface PdfPage { width: number; height: number; tokens: PdfToken[]; rules: PdfRule[] }

interface Row { y: number; h: number; t: PdfToken[] }
interface Line { text: string; x: number; end: number; y: number; h: number; first: number }

const TOL = 2.5;
const near = (a: number, b: number, t = TOL): boolean => Math.abs(a - b) <= t;

/* ---------------- phân số ---------------- */
const NUMISH = /^[\d\s.,…?]*\d[\d\s.,…?]*$/;
const MATHISH = /^[\d\s.,+\-–−×x:()…?a-zA-Z]{1,28}$/;
const isPart = (s: string): boolean => NUMISH.test(s) || (MATHISH.test(s) && (/\d/.test(s) || /^\s*[a-zA-Z]\s*$/.test(s)) && !/[a-zA-Z]{2,}/.test(s));

function joinRow(t: PdfToken[]): string {
  const r = [...t].sort((a, b) => a.x - b.x);
  let out = '';
  let end = 0;
  for (const k of r) {
    const gap = out ? k.x - end : 0;
    if (out) {
      const sp = gap > 1.6 * Math.max(k.h, 8) ? '    ' : gap > 0.17 * Math.max(k.h, 8) ? ' ' : /\d$/.test(out) && /^\d+\/\d/.test(k.s) ? ' ' : '';
      out = sp === '    ' ? `${out.trimEnd()}${sp}` : sp && !/\s$/.test(out) && !/^\s/.test(k.s) ? `${out}${sp}` : out;
    }
    out += k.s;
    end = Math.max(end, k.x + k.w);
  }
  return out;
}

/** Gộp số trên / gạch / số dưới thành một mảnh "a/b" nằm trên dòng chữ chính. */
function foldFractions(tokens: PdfToken[], bars: PdfRule[]): PdfToken[] {
  let rest = tokens;
  const out: PdfToken[] = [];
  const box = (t: PdfToken[]) => ({ x1: Math.min(...t.map((k) => k.x)), x2: Math.max(...t.map((k) => k.x + k.w)) });
  // gạch ngắn trước (phân số nằm trong phân số không có ở tiểu học)
  for (const b of [...bars].sort((p, q) => (p.x2 - p.x1) - (q.x2 - q.x1))) {
    const w = b.x2 - b.x1;
    const y = (b.y1 + b.y2) / 2;
    const inX = (k: PdfToken) => k.x + k.w / 2 > b.x1 - 1 && k.x + k.w / 2 < b.x2 + 1;
    const up = rest.filter((k) => inX(k) && k.y > y - 0.5 && k.y - y < 0.95 * k.h);
    const down = rest.filter((k) => inX(k) && k.y < y && y - k.y < 1.35 * k.h);
    if (!up.length || !down.length) continue;
    const a = joinRow(up).trim();
    const c = joinRow(down).trim();
    if (!isPart(a) || !isPart(c)) continue;
    const ba = box(up);
    const bc = box(down);
    const mid = (b.x1 + b.x2) / 2;
    if (Math.abs((ba.x1 + ba.x2) / 2 - mid) > 0.2 * w + 3 || Math.abs((bc.x1 + bc.x2) / 2 - mid) > 0.2 * w + 3) continue;
    const h = Math.max(...up.map((k) => k.h));
    const used = new Set([...up, ...down]);
    rest = rest.filter((k) => !used.has(k));
    const x1 = Math.min(b.x1, ba.x1, bc.x1);
    out.push({ s: fraction(a, c), x: x1, y: y - 0.27 * h, w: Math.max(b.x2, ba.x2, bc.x2) - x1, h });
  }
  return [...foldBare(rest), ...out];
}

/** Phân số mà gạch ngang không vẽ thành đường kẻ (gạch là một nét phông, hoặc không đọc được): hai số thẳng tâm, dòng chính ở giữa. */
function foldBare(tokens: PdfToken[]): PdfToken[] {
  const used = new Set<PdfToken>();
  const add: PdfToken[] = [];
  const nums = tokens.filter((k) => /^\s*\d[\d ]*\s*$/.test(k.s));
  for (const a of nums) {
    if (used.has(a)) continue;
    const ca = a.x + a.w / 2;
    for (const c of nums) {
      if (c === a || used.has(c)) continue;
      const dy = a.y - c.y;
      if (dy < 0.85 * a.h || dy > 1.75 * a.h || Math.abs(ca - (c.x + c.w / 2)) > 2.5) continue;
      // hàng của riêng số trên / số dưới không được có chữ khác sát bên; dòng chính nằm giữa hai số
      const y = c.y + dy * 0.45;
      const alone = (k: PdfToken) => !tokens.some((q) => q !== k && near(q.y, k.y, 0.12 * k.h) && /\p{L}/u.test(q.s) && q.x < k.x + k.w + 14 && q.x + q.w > k.x - 14);
      const main = tokens.some((q) => q !== a && q !== c && near(q.y, y, 0.3 * a.h) && (Math.abs(q.x + q.w - Math.min(a.x, c.x)) < 26 || Math.abs(q.x - Math.max(a.x + a.w, c.x + c.w)) < 26));
      if (!main || !alone(a) || !alone(c)) continue;
      used.add(a); used.add(c);
      const x1 = Math.min(a.x, c.x);
      add.push({ s: fraction(a.s, c.s), x: x1, y, w: Math.max(a.x + a.w, c.x + c.w) - x1, h: a.h });
      break;
    }
  }
  return [...tokens.filter((k) => !used.has(k)), ...add];
}

/* ---------------- dòng ---------------- */
function rowsOf(tokens: PdfToken[]): Row[] {
  const rows: Row[] = [];
  for (const k of [...tokens].sort((a, b) => b.h - a.h || b.y - a.y)) {
    let best: Row | null = null;
    for (const r of rows) {
      const d = k.y - r.y;
      // chữ nhỏ viết cao (mũ) hoặc thấp vẫn thuộc dòng đó
      const small = k.h < 0.85 * r.h;
      const ok = small ? d > -0.35 * r.h && d < 0.75 * r.h : Math.abs(d) < 0.4 * Math.min(r.h, k.h || r.h);
      if (ok && (!best || Math.abs(d) < Math.abs(k.y - best.y))) best = r;
    }
    if (best) best.t.push(k); else rows.push({ y: k.y, h: k.h || 10, t: [k] });
  }
  return rows.sort((a, b) => b.y - a.y);
}

function lineOf(r: Row): Line {
  const t = [...r.t].sort((a, b) => a.x - b.x).map((k, i, all) => {
    const prev = all[i - 1];
    const raised = k.h < 0.85 * r.h && k.y - r.y > 0.18 * r.h && prev && k.x - (prev.x + prev.w) < 0.35 * r.h && /^\s*(?:\d{1,2}|[oO])\s*$/.test(k.s) && !/\//.test(k.s);
    return raised ? { ...k, s: superscript(k.s) } : k;
  });
  const text = joinRow(t).replace(/\u00a0/g, ' ').replace(/ {5,}/g, '    ').trim();
  const x = t[0]!.x;
  const end = Math.max(...t.map((k) => k.x + k.w));
  const word = text.split(/\s/)[0] ?? '';
  return { text, x, end, y: r.y, h: r.h, first: text.length ? ((end - x) / text.length) * word.length : 0 };
}

/** Dòng mở đầu một ý mới — không bao giờ nối vào dòng trên. */
const STARTS = /^(?:(?:câu|bài|phần|mức|trang|đáp\s*án|đáp\s*số|bài\s*giải|gợi\s*ý|lời\s*giải|hướng\s*dẫn|môn|lớp|họ\s*và\s*tên|thời\s*gian)(?![\p{L}])|[IVX]{1,4}\s*[.)/]|\(?[A-Ha-h]\s*[.)]\s|\d{1,3}\s*[.)]\s|[-–—•+*✓☐]\s)/iu;

function mergeWraps(lines: Line[], right: number): string[] {
  const out: string[] = [];
  let prev: Line | null = null;
  for (const l of lines) {
    if (!l.text) continue;
    const wraps = prev && !STARTS.test(l.text) && !/[ ]{4}/.test(l.text) && !/[ ]{4}/.test(prev.text) && prev.y - l.y < 2.3 * Math.max(prev.h, l.h) && l.x < prev.x + 60 && prev.end + 0.25 * l.h + l.first > right - 2;
    if (wraps) out[out.length - 1] = `${out[out.length - 1]!.replace(/-$/, '-')} ${l.text}`.replace(/ {2,}/g, (m) => (m.length >= 4 ? m : ' '));
    else {
      if (prev && prev.y - l.y > 2.6 * Math.max(prev.h, l.h)) out.push('');
      out.push(l.text);
    }
    prev = l;
  }
  return out;
}

function textOf(tokens: PdfToken[], bars: PdfRule[], right: number): { lines: string[]; items: Line[] } {
  const items = rowsOf(foldFractions(tokens.filter((k) => k.s.trim()), bars)).map(lineOf);
  return { lines: mergeWraps(items, right), items };
}

/* ---------------- bảng ---------------- */
interface Seg { at: number; a: number; b: number }
function mergeSegs(list: Seg[]): Seg[] {
  const out: Seg[] = [];
  for (const s of [...list].sort((p, q) => p.at - q.at || p.a - q.a)) {
    const hit = out.find((o) => near(o.at, s.at, 1.6) && s.a <= o.b + 3 && s.b >= o.a - 3);
    if (hit) { hit.a = Math.min(hit.a, s.a); hit.b = Math.max(hit.b, s.b); } else out.push({ ...s });
  }
  return out;
}
const uniq = (v: number[], tol = 3): number[] => {
  const s = [...v].sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of s) if (!out.length || x - out[out.length - 1]! > tol) out.push(x);
  return out;
};

interface Table { x1: number; x2: number; y1: number; y2: number; xs: number[]; ys: number[]; h: Seg[]; v: Seg[] }

function findTables(rules: PdfRule[]): { tables: Table[]; bars: PdfRule[] } {
  const hs: Seg[] = [];
  const vs: Seg[] = [];
  for (const r of rules) {
    const w = Math.abs(r.x2 - r.x1);
    const h = Math.abs(r.y2 - r.y1);
    if (h <= 2.2 && w > h) hs.push({ at: (r.y1 + r.y2) / 2, a: Math.min(r.x1, r.x2), b: Math.max(r.x1, r.x2) });
    else if (w <= 2.2 && h > w) vs.push({ at: (r.x1 + r.x2) / 2, a: Math.min(r.y1, r.y2), b: Math.max(r.y1, r.y2) });
    else if (w > 14 && h > 9) {
      // khung chữ nhật → bốn cạnh
      const [xa, xb, ya, yb] = [Math.min(r.x1, r.x2), Math.max(r.x1, r.x2), Math.min(r.y1, r.y2), Math.max(r.y1, r.y2)];
      hs.push({ at: ya, a: xa, b: xb }, { at: yb, a: xa, b: xb });
      vs.push({ at: xa, a: ya, b: yb }, { at: xb, a: ya, b: yb });
    }
  }
  const H = mergeSegs(hs);
  const V = mergeSegs(vs).filter((s) => s.b - s.a > 6);
  const touch = (h: Seg, v: Seg) => v.at >= h.a - 3 && v.at <= h.b + 3 && h.at >= v.a - 3 && h.at <= v.b + 3;
  // nhóm các đường chạm nhau
  const left = new Set(V);
  const usedH = new Set<Seg>();
  const tables: Table[] = [];
  while (left.size) {
    const first = left.values().next().value as Seg;
    left.delete(first);
    const gv = [first];
    const gh: Seg[] = [];
    for (let i = 0, j = 0; i < gv.length || j < gh.length;) {
      if (i < gv.length) { const v = gv[i++]!; for (const h of H) if (!usedH.has(h) && touch(h, v)) { usedH.add(h); gh.push(h); } }
      else { const h = gh[j++]!; for (const v of [...left]) if (touch(h, v)) { left.delete(v); gv.push(v); } }
    }
    const xs = uniq(gv.map((s) => s.at));
    const ys = uniq(gh.map((s) => s.at));
    if (xs.length < 3 || ys.length < 2 || (xs.length - 1) * (ys.length - 1) < 2) { gh.forEach((h) => usedH.delete(h)); continue; }
    tables.push({ xs, ys, h: gh, v: gv, x1: xs[0]!, x2: xs[xs.length - 1]!, y1: ys[0]!, y2: ys[ys.length - 1]! });
  }
  const bars = H.filter((h) => !usedH.has(h) && h.b - h.a <= 130).map((h) => ({ x1: h.a, x2: h.b, y1: h.at, y2: h.at }));
  // gạch phân số nằm trong ô bảng có thể chạm đường nào đâu — nhưng gạch ngắn không chạm cột vẫn ở `bars` như thường
  return { tables, bars };
}

function gridOf(t: Table, tokens: PdfToken[], bars: PdfRule[]): DocGrid {
  const nc = t.xs.length - 1;
  const nr = t.ys.length - 1;
  const top = [...t.ys].reverse(); // từ trên xuống
  const covered = (segs: Seg[], at: number, a: number, b: number) => segs.some((s) => near(s.at, at, 3) && Math.min(s.b, b) - Math.max(s.a, a) > 0.55 * (b - a));
  const id = Array.from({ length: nr }, (_r, r) => Array.from({ length: nc }, (_c, c) => r * nc + c));
  const find = (v: number): number => { for (let r = Math.floor(v / nc), c = v % nc; ; ) { const p = id[r]![c]!; if (p === v) return v; v = p; r = Math.floor(v / nc); c = v % nc; } };
  const union = (a: number, b: number) => { const x = find(a); const y = find(b); if (x !== y) { const m = Math.min(x, y); const n = Math.max(x, y); id[Math.floor(n / nc)]![n % nc] = m; } };
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    if (c + 1 < nc && !covered(t.v, t.xs[c + 1]!, top[r + 1]!, top[r]!)) union(r * nc + c, r * nc + c + 1);
    if (r + 1 < nr && !covered(t.h, top[r + 1]!, t.xs[c]!, t.xs[c + 1]!)) union(r * nc + c, (r + 1) * nc + c);
  }
  const inside = new Map<number, PdfToken[]>();
  for (const k of tokens) {
    const x = k.x + Math.min(k.w / 2, 6);
    const y = k.y + 0.3 * k.h;
    const c = t.xs.findIndex((v, i) => i < nc && x >= v - 1 && x < t.xs[i + 1]! + 1);
    const r = top.findIndex((v, i) => i < nr && y <= v + 1 && y > top[i + 1]! - 1);
    if (c < 0 || r < 0) continue;
    const g = find(r * nc + c);
    inside.set(g, [...(inside.get(g) ?? []), k]);
  }
  const text = new Map<number, string>();
  for (const [g, list] of inside) {
    let c2 = g % nc;
    for (let c = 0; c < nc; c++) for (let r = 0; r < nr; r++) if (find(r * nc + c) === g) c2 = Math.max(c2, c);
    const x1 = t.xs[g % nc]!;
    const x2 = t.xs[c2 + 1]!;
    text.set(g, textOf(list, bars.filter((b) => b.x1 > x1 - 1 && b.x2 < x2 + 1), x2 - 5).lines.filter(Boolean).join('\n'));
  }
  const cells = Array.from({ length: nr }, (_r, r) => Array.from({ length: nc }, (_c, c) => {
    const g = find(r * nc + c);
    return { text: text.get(g) ?? '', id: g };
  }));
  return cleanGrid({ cells });
}

/* ---------------- cả trang, cả tệp ---------------- */
export function layoutPage(p: PdfPage): DocBlock[] {
  const tokens = p.tokens.filter((k) => k.s.trim()).map((k) => ({ ...k, h: k.h || 10 }));
  const { tables, bars } = findTables(p.rules);
  const inTable = (k: PdfToken) => tables.find((t) => k.x + 2 >= t.x1 && k.x + 2 <= t.x2 && k.y + 0.3 * k.h >= t.y1 && k.y + 0.3 * k.h <= t.y2);
  const free = tokens.filter((k) => !inTable(k));
  const parts: { y: number; block: DocBlock }[] = [];
  for (const t of tables) parts.push({ y: t.y2, block: { kind: 'table', grid: gridOf(t, tokens.filter((k) => inTable(k) === t), bars) } });
  const cuts = [...tables].sort((a, b) => b.y2 - a.y2);
  const right = Math.max(0, ...free.map((k) => k.x + k.w));
  // chữ ngoài bảng: chia đoạn trên / giữa / dưới các bảng để giữ đúng thứ tự đọc
  let ceil = Infinity;
  for (const t of [...cuts, null]) {
    const floor = t ? t.y2 : -Infinity;
    const part = free.filter((k) => k.y < ceil && k.y >= floor);
    if (part.length) for (const [i, l] of textOf(part, bars, right).lines.entries()) parts.push({ y: Math.max(...part.map((k) => k.y)) - i * 1e-4, block: { kind: 'line', text: l } });
    ceil = floor;
  }
  return parts.sort((a, b) => b.y - a.y).map((x) => x.block);
}

/** Nhiều trang: bỏ số trang và đầu / chân trang lặp lại; nối bảng bị ngắt sang trang sau. */
export function layoutPages(pages: PdfPage[]): DocBlock[] {
  const each = pages.map(layoutPage);
  const key = (b: DocBlock | undefined) => (b?.kind === 'line' ? b.text.replace(/\d+/g, '#').trim() : '');
  const seen = new Map<string, number>();
  for (const bs of each) for (const k of new Set([key(bs[0]), key(bs[bs.length - 1])])) if (k) seen.set(k, (seen.get(k) ?? 0) + 1);
  const repeated = (b: DocBlock) => { const k = key(b); return !!k && k.length < 90 && pages.length >= 3 && (seen.get(k) ?? 0) >= Math.max(3, pages.length - 1); };
  const pageNo = (b: DocBlock) => b.kind === 'line' && /^(?:trang\s*)?[-–]?\s*\d{1,3}\s*(?:\/\s*\d{1,3})?\s*[-–]?$/i.test(b.text);
  const out: DocBlock[] = [];
  for (const bs of each) {
    const list = bs.filter((b, i) => !((i === 0 || i === bs.length - 1) && (pageNo(b) || repeated(b))));
    const last = out[out.length - 1];
    const head = list[0];
    if (last?.kind === 'table' && head?.kind === 'table' && last.grid.cells[0]!.length === head.grid.cells[0]!.length) {
      // bảng nối tiếp: bỏ dòng tiêu đề lặp lại ở trang sau
      const same = (r: number) => head.grid.cells[r]?.map((c) => c.text).join('|') === last.grid.cells[r]?.map((c) => c.text).join('|');
      let skip = 0;
      while (skip < head.grid.cells.length && skip < last.grid.cells.length && same(skip)) skip++;
      last.grid = { cells: [...last.grid.cells, ...head.grid.cells.slice(skip).map((r) => r.map((c) => ({ ...c, id: c.id + 1e5 * out.length })))] };
      list.shift();
    }
    out.push(...list);
  }
  return out;
}
