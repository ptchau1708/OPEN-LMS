/**
 * Thói quen dùng thanh bên, nhớ trên máy theo từng tài khoản: mục đã ghim, số lần mở mỗi mục (giảm dần theo ngày),
 * mục đã bảo "đừng gợi ý". Chỉ để gợi ý ghim; không gửi đi đâu.
 */
import { DEFAULT_PINS, MAX_PINS } from './nav';

export interface NavUse {
  pins: string[];
  /** Đã tự ghim / bỏ ghim lần nào chưa (chưa thì bảng nhóm có dòng chỉ cách ghim). */
  own?: boolean;
  /** Đường dẫn → [điểm dùng, ngày tính điểm]. Mỗi lần mở +1, cứ 14 ngày thì còn một nửa. */
  seen: Record<string, [number, number]>;
  /** Mục người dùng không muốn gợi ý ghim nữa. */
  no: string[];
}
const HALF = 14;
/** Điểm dùng tới chừng này (khoảng 5–7 lần mở trong hai tuần) thì gợi ý ghim. */
export const SUGGEST_AT = 5;
export const dayNo = (ms = Date.now()): number => Math.floor(ms / 86_400_000);
const now = (x: [number, number] | undefined, day: number): number => (x ? x[0] * 0.5 ** (Math.max(0, day - x[1]) / HALF) : 0);

export function readUse(uid: string): NavUse {
  const get = (k: string): Partial<NavUse> | null => { try { const v: unknown = JSON.parse(window.localStorage.getItem(k) ?? 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } };
  // 'tc-nav': bản trước nhớ chung cho cả máy, lấy lại mục đã ghim.
  const v = get(`tc-nav:${uid}`) ?? get('tc-nav') ?? {};
  const strs = (x: unknown): string[] | null => (Array.isArray(x) ? x.map(String) : null);
  const seen = Object.entries(v.seen && typeof v.seen === 'object' ? v.seen : {}).filter(([, x]) => Array.isArray(x) && x.every(Number.isFinite));
  return { pins: strs(v.pins) ?? DEFAULT_PINS, own: v.own === true, seen: Object.fromEntries(seen), no: strs(v.no) ?? [] };
}
export function saveUse(uid: string, v: NavUse): void {
  try { window.localStorage.setItem(`tc-nav:${uid}`, JSON.stringify(v)); } catch { /* máy không cho lưu */ }
}

export function visited(v: NavUse, to: string, day = dayNo()): NavUse {
  return { ...v, seen: { ...v.seen, [to]: [Math.round((now(v.seen[to], day) + 1) * 100) / 100, day] } };
}
export const togglePin = (v: NavUse, to: string): NavUse => ({ ...v, own: true, pins: v.pins.includes(to) ? v.pins.filter((x) => x !== to) : [...v.pins, to] });

/** Mục hay mở nhất mà chưa ghim; `open` = các mục người này đang thấy được. */
export function suggestPin(v: NavUse, open: string[], day = dayNo()): string | null {
  if (v.pins.filter((p) => open.includes(p)).length >= MAX_PINS) return null;
  const best = open.filter((to) => !v.pins.includes(to) && !v.no.includes(to)).map((to) => ({ to, n: now(v.seen[to], day) })).sort((a, b) => b.n - a.n)[0];
  return best && best.n >= SUGGEST_AT ? best.to : null;
}
