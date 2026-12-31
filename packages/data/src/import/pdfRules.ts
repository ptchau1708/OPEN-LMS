/**
 * Đường kẻ trong một trang PDF, lấy từ danh sách lệnh vẽ của pdf.js (getOperatorList) — THUẦN, chỉ cần bảng số lệnh OPS.
 * Dùng cho gạch phân số và khung bảng (./pdfLayout.ts).
 */
import type { PdfPage, PdfRule, PdfToken } from './pdfLayout';

type M = [number, number, number, number, number, number];
const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];

export function rulesFromOps(list: { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }, OPS: Record<string, number>): PdfRule[] {
  const out: PdfRule[] = [];
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  const pt = (x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const STROKE = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const FILL = new Set([OPS.fill, OPS.eoFill]);
  type Shape = { rect: boolean; p: [number, number][] };
  const paint = (shapes: Shape[], fn: number | undefined): void => {
    const stroke = fn !== undefined && STROKE.has(fn);
    if (!stroke && !(fn !== undefined && FILL.has(fn))) return; // chỉ cắt khung (clip) thì không phải nét vẽ
    for (const s of shapes) {
      const xs = s.p.map((q) => q[0]);
      const ys = s.p.map((q) => q[1]);
      const r = { x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
      const thin = r.x2 - r.x1 <= 2.2 || r.y2 - r.y1 <= 2.2;
      if (thin) { if (r.x2 - r.x1 > 2.5 || r.y2 - r.y1 > 2.5) out.push(r); } else if (stroke && s.rect) out.push(r);
      else if (stroke) for (let i = 1; i < s.p.length; i++) {
        const [a, b] = [s.p[i - 1]!, s.p[i]!];
        if (Math.abs(a[0] - b[0]) < 1.5 || Math.abs(a[1] - b[1]) < 1.5) out.push({ x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]), y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) });
      }
    }
  };
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i]!;
    const a = list.argsArray[i];
    if (fn === OPS.save) stack.push(m);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (fn === OPS.transform) m = mul(m, a as M);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); const f = (a as unknown[] | null)?.[0]; if (Array.isArray(f) && f.length === 6) m = mul(m, f as M); }
    else if (fn === OPS.constructPath) {
      const [ops, co] = a as [number[], number[]];
      const shapes: Shape[] = [];
      let k = 0;
      let cur: Shape | null = null;
      for (const o of ops) {
        if (o === OPS.rectangle) { const [x, y, w, h] = [co[k]!, co[k + 1]!, co[k + 2]!, co[k + 3]!]; k += 4; shapes.push({ rect: true, p: [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)] }); cur = null; }
        else if (o === OPS.moveTo) { cur = { rect: false, p: [pt(co[k]!, co[k + 1]!)] }; k += 2; shapes.push(cur); }
        else if (o === OPS.lineTo) { const q = pt(co[k]!, co[k + 1]!); k += 2; if (cur) cur.p.push(q); }
        else if (o === OPS.curveTo) { k += 6; cur = null; }
        else if (o === OPS.curveTo2 || o === OPS.curveTo3) { k += 4; cur = null; }
        else if (o === OPS.closePath && cur?.p.length) cur.p.push(cur.p[0]!);
      }
      // lệnh tô / vẽ đứng ngay sau đường (có thể cách một lệnh cắt khung)
      let j = i + 1;
      while (j < list.fnArray.length && (list.fnArray[j] === OPS.clip || list.fnArray[j] === OPS.eoClip)) j++;
      paint(shapes, list.fnArray[j]);
    }
  }
  return out;
}

/** Mục chữ của pdf.js (getTextContent) → mảnh chữ; bỏ chữ xoay dọc. */
export function tokensFromText(items: readonly unknown[]): PdfToken[] {
  const out: PdfToken[] = [];
  for (const raw of items) {
    const it = raw as { str?: string; transform?: number[]; width?: number; height?: number };
    if (!it.str || !it.transform || !it.str.trim()) continue;
    const [a, b, , d, x, y] = it.transform as M;
    if (Math.abs(b) > Math.abs(a)) continue;
    // bỏ khoảng trắng đầu / cuối mảnh để tính khoảng cách cho đúng
    const lead = it.str.length - it.str.trimStart().length;
    const cw = (it.width ?? 0) / it.str.length;
    const trail = it.str.length - it.str.trimEnd().length;
    out.push({ s: it.str.trim(), x: x + lead * cw, y, w: Math.max(0, (it.width ?? 0) - (lead + trail) * cw), h: it.height || Math.abs(d) || 10 });
  }
  return out;
}

export const pdfPage = (width: number, height: number, items: readonly unknown[], ops: { fnArray: ArrayLike<number>; argsArray: ArrayLike<unknown> }, OPS: Record<string, number>): PdfPage =>
  ({ width, height, tokens: tokensFromText(items), rules: rulesFromOps(ops, OPS) });
