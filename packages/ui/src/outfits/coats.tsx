/**
 * Màu lông của linh vật (tên, hạng: packages/contracts/src/linhvat.ts MASCOT_COATS).
 * Mỗi linh vật vẽ bằng mã màu riêng; ở đây chỉ thay các màu thân của bạn đó, giữ nguyên mắt, mỏ, khăn, đồ cầm tay.
 */
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { MascotId } from '@openedu/contracts';
import { SPECS, type Spec } from '../mascots/species';

interface Tone { fill: string; shade: string; light: string; /** Hạt lấp lánh trên trán (màu hạng cao). */ spark?: string }
const TONES: Record<string, Tone> = {
  dao: { fill: '#ffaac3', shade: '#e57f9f', light: '#ffe3ec' },
  troi: { fill: '#86c5f7', shade: '#5c9fd6', light: '#dff0ff' },
  la: { fill: '#9bd486', shade: '#74b05f', light: '#e8f8de' },
  tim: { fill: '#bfa3f0', shade: '#9679cf', light: '#eee5ff' },
  dong: { fill: '#cf7f45', shade: '#a65f2c', light: '#f5d6b8' },
  bac: { fill: '#c3cede', shade: '#98a7bd', light: '#f4f8fd', spark: '#ffffff' },
  vang: { fill: '#ffc933', shade: '#dd9c0c', light: '#fff0b8', spark: '#fff8d8' },
  'kim-cuong': { fill: '#8fe6f2', shade: '#5abdd1', light: '#e6fbff', spark: '#ffffff' },
  'huyen-thoai': { fill: '#6a4fd0', shade: '#4a33a3', light: '#d6caff', spark: '#ffe28a' },
};

/** Màu gần trắng (mõm, mặt nạ trắng) giữ nguyên cho nét mặt rõ. */
const nearWhite = (c: string) => /^#[0-9a-f]{6}$/i.test(c) && [1, 3, 5].every((i) => parseInt(c.slice(i, i + 2), 16) >= 0xe0);

function tint(node: ReactNode, map: Record<string, string>): ReactNode {
  if (Array.isArray(node)) return node.map((n) => tint(n as ReactNode, map));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<Record<string, unknown>>;
  const next: Record<string, unknown> = {};
  for (const k of ['fill', 'stroke', 'color']) {
    const v = el.props[k];
    if (typeof v === 'string' && map[v]) next[k] = map[v];
  }
  const kids = el.props.children as ReactNode;
  if (kids === undefined || kids === null || typeof kids === 'string') return Object.keys(next).length ? cloneElement(el, next) : el;
  return Array.isArray(kids) ? cloneElement(el, next, ...(tint(kids, map) as ReactNode[])) : cloneElement(el, next, tint(kids, map));
}

const spark = (x: number, y: number, r: number, c: string) => {
  const k = r * 0.24;
  return <path key={`${x}`} d={`M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`} fill={c} opacity="0.95" />;
};

const cache = new Map<string, Spec>();
/** Khai báo hình của linh vật sau khi đổi màu lông; undefined = màu gốc (hoặc màu app chưa biết). */
export function coatSpec(id: MascotId, coat: string | undefined): Spec | undefined {
  const t = coat ? TONES[coat] : undefined;
  if (!t) return undefined;
  const key = `${id}:${coat}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const s = SPECS[id] ?? SPECS.nghe;
  const map: Record<string, string> = {};
  // Gà Coco: đầu kem, thân màu → đầu nhạt, thân mang màu lông. Công Múa: đầu và thân cùng tông, thân đậm hơn.
  const paleHead = !!s.body && nearWhite(s.fill);
  if (!nearWhite(s.light)) map[s.light] = t.light;
  if (s.belly && !nearWhite(s.belly)) map[s.belly] = t.light;
  map[s.shade] = t.shade;
  if (s.body && s.body !== s.fill) map[s.body] = paleHead ? t.fill : t.shade;
  map[s.fill] = paleHead ? t.light : t.fill;
  const c = (v: string) => map[v] ?? v;
  const on = (n: ReactNode) => tint(n, map);
  const out: Spec = {
    ...s,
    fill: c(s.fill), shade: c(s.shade), light: c(s.light),
    ...(s.body ? { body: c(s.body) } : {}),
    ...(s.belly ? { belly: c(s.belly) } : {}),
    ...(s.limb ? { limb: c(s.limb) } : {}),
    ...(s.foot ? { foot: c(s.foot) } : {}),
    ...(s.ear ? { ear: (d: boolean) => on(s.ear!(d)) } : {}),
    back: on(s.back), face: on(s.face), faceL: on(s.faceL), patchL: on(s.patchL),
    patch: t.spark ? <>{on(s.patch)}{[[29, 27, 4.2], [71, 24, 3.4], [22, 52, 2.6], [79, 50, 3]].map(([x, y, r]) => spark(x!, y!, r!, t.spark!))}</> : on(s.patch),
  };
  cache.set(key, out);
  return out;
}
