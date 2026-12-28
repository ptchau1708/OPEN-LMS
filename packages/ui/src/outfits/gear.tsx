/**
 * Đồ cao cấp của linh vật (tên, hạng: packages/contracts/src/badges.ts GEAR_ITEMS).
 *  - lưng (cánh, áo choàng): khung 0 0 100 100, vẽ sau thân; vai ở (36, 72) và (64, 72). Được tràn ra ngoài khung một chút
 *    vì linh vật thu nhỏ còn 84% khi mang đồ cao cấp.
 *  - tay: gốc (0,0) = bàn tay trái, vẽ lên trên và sang trái.
 *  - hào quang: cả khung, sau linh vật.
 */
import type { ReactNode } from 'react';
import { GOLD, INK, WHITE } from '../mascots/parts';

const p = (d: string, fill: string, w = 2.2, key?: string | number) => <path key={key} d={d} fill={fill} stroke={INK} strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" />;
const line = (d: string, color: string, w = 1.6, key?: string | number) => <path key={key} d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
const fill = (d: string, color: string, op = 1, key?: string | number) => <path key={key} d={d} fill={color} opacity={op} />;
const Both = ({ children }: { children: ReactNode }) => <>{children}<g transform="matrix(-1 0 0 1 100 0)">{children}</g></>;
const pt = (cx: number, cy: number, r: number, deg: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`; };
const spiky = (cx: number, cy: number, n: number, out: number, inn: number, off = 0) => {
  let d = '';
  for (let i = 0; i < n * 2; i++) d += `${i ? 'L' : 'M'}${pt(cx, cy, i % 2 ? inn : out, off + (i * 180) / n)}`;
  return `${d}Z`;
};

export const BACK: Record<string, () => ReactNode> = {
  'back-cape': () => (
    <g>
      {p('M35 66 C22 72 12 84 5 97 Q14 101 22 96 Q31 102 40 97 Q50 102 60 97 Q69 102 78 96 Q86 101 95 97 C88 84 78 72 65 66 Z', '#e23b4e')}
      {fill('M35 68 C26 76 20 86 16 96 Q19 97.4 22 95.6 C26 85 31 76 37 70 Z', '#b7263a')}
      {fill('M65 68 C74 76 80 86 84 96 Q81 97.4 78 95.6 C74 85 69 76 63 70 Z', '#b7263a')}
      {line('M9 95 Q15 97.6 21.5 93.4M91 95 Q85 97.6 78.5 93.4', GOLD, 2)}
    </g>
  ),
  'back-butterfly': () => (
    <Both>
      {p('M38 74 C28 54 10 36 -3 40 C-10 45 -5 64 6 70 C16 76 28 77 38 76 Z', '#ff8fc0')}
      {fill('M33 71 C24 57 10 45 1 46 C-3 50 1 62 9 66.5 C17 71 26 72 33 71 Z', '#ffd0e4')}
      {p('M38 76 C24 75 6 78 3 88 C2 97 16 100 25 95 C32 91 37 84 38 78 Z', '#8fc9ff')}
      {fill('M33 79.5 C23 79 10 81 8.5 88 C9 94 18 95 24 91.5 C29 88.5 32 84 33 79.5 Z', '#dff0ff')}
      <circle cx="4.5" cy="53" r="3.6" fill={GOLD} stroke={INK} strokeWidth="1.3" />
      <circle cx="14.5" cy="88" r="2.7" fill={GOLD} stroke={INK} strokeWidth="1.2" />
    </Both>
  ),
  'back-angel': () => (
    <Both>
      {p('M39 72 C30 60 14 42 -4 40 C-9 46 -7 53 -3 57 C-8 60 -6 68 0 70 C-3 74 1 81 8 81 C8 87 16 90 22 87 C29 89 36 84 39 78 Z', WHITE)}
      {line('M-1 57 Q8 59 15 65M2 70 Q10 70 17 74M10 81 Q17 79 23 80', '#b9c8e6', 1.8)}
      {fill('M37 73 C29 63 17 50 1 45 Q10 56 22 65 Q30 71 37 75 Z', '#e8eefb')}
      {line('M-1 43 Q14 47 27 61', GOLD, 1.8)}
    </Both>
  ),
  'back-crystal': () => (
    <Both>
      {p('M39 74 L22 52 L-2 34 L-7 50 L4 64 L-5 70 L6 80 L2 90 L20 90 L39 80 Z', '#7fe0f0')}
      {fill('M39 75 L22 52 L-2 34 L8 56 Z', '#dffaff')}
      {fill('M39 77 L4 64 L-5 70 L14 76 Z', '#b4f1fa')}
      {fill('M39 79 L6 80 L2 90 L20 88 Z', '#4fbfd6')}
      {line('M39 76 L8 56 L-7 50M39 77 L14 76 L-5 70M39 79 L16 84 L2 90', WHITE, 1.3)}
      {p(spiky(-2, 34, 4, 5, 1.6), WHITE, 1)}
    </Both>
  ),
  'back-dragon': () => (
    <Both>
      {p('M39 73 C32 56 16 38 -6 31 C-3 40 -4 46 -9 53 C-1 53 3 57 2 65 C9 63 14 67 13 76 C21 73 27 77 27 86 C32 84 37 82 39 79 Z', '#ff6a2b')}
      {fill('M37 73 C31 60 18 45 1 37 C4 44 3 48 0 51 C7 52 9 57 8 62 C15 61 19 66 18 72 C25 70 30 74 31 80 L37 77 Z', '#ffc046')}
      {line('M38 74 C30 58 14 41 -5 32M37 75 C27 64 13 56 -7 53M37 76 C28 70 17 65 4 64.5M37 77.5 C31 75 23 74 15 75.5', '#8f1f1a', 2.2)}
      {p('M-6 31 L-11 24 L-2 28 Z', '#ffe28a', 1.4)}
    </Both>
  ),
};

export const HAND: Record<string, () => ReactNode> = {
  'hand-flag': () => (
    <g transform="rotate(-10)">
      {line('M2 6 L-7 -38', INK, 5)}{line('M2 6 L-7 -38', '#b07a45', 2.4)}
      {p('M-7 -37 C-15 -42 -22 -32 -31 -36 L-26.5 -17 C-18 -14 -12 -23 -3.6 -19 Z', '#ff8a3d', 2)}
      {fill('M-17.3 -34.2 L-15.6 -30.2 L-11.3 -30.4 L-14.4 -27.4 L-12.7 -23.4 L-16.4 -25.4 L-19.7 -22.4 L-19.3 -26.8 L-23 -28.8 L-18.8 -29.8 Z', WHITE)}
      <circle cx="-7.4" cy="-39.5" r="2.6" fill={GOLD} stroke={INK} strokeWidth="1.4" />
    </g>
  ),
  'hand-shield': () => (
    <g transform="translate(-5 -1)">
      {p('M-10 -22 L8 -17 C8 -3 3 7 -10 13 C-23 7 -28 -3 -28 -17 Z', '#c9d5e6', 2.4)}
      {fill('M-10 -17.5 L-10 8.2 C-19.5 3.4 -23.6 -4 -23.8 -13.6 Z', '#eef4fb')}
      {fill('M-10 -17.5 L3.8 -13.6 C3.6 -4 -0.5 3.4 -10 8.2 Z', '#a9b8cf')}
      {p(spiky(-10, -5.5, 5, 7, 3.1), '#2f7bf6', 1.4)}
    </g>
  ),
  'hand-wand': () => (
    <g transform="rotate(-14)">
      {line('M3 7 L-13 -26', INK, 5.4)}{line('M3 7 L-13 -26', '#7a4fd0', 2.8)}
      {p(spiky(-15, -31, 5, 11, 4.8, -8), GOLD, 2)}
      {fill(spiky(-15, -31, 5, 5.6, 2.6, -8), '#fff3b8')}
      {[[-27, -42, 2.8], [0, -36, 2.4], [-30, -24, 2.2]].map(([x, y, r]) => p(spiky(x!, y!, 4, r! * 1.5, r! * 0.5), '#fff3b8', 1, x))}
    </g>
  ),
  'hand-scepter': () => (
    <g transform="rotate(-14)">
      {line('M4 9 L-12 -24', INK, 6)}{line('M4 9 L-12 -24', '#e0b13a', 3.2)}
      {p('M-20 -21 Q-13 -15 -5.5 -28 L-8 -30 Q-13 -24 -18 -25 Z', '#e0b13a', 1.6)}
      {p('M-23.5 -37 L-17.5 -44 L-9 -44.5 L-4.5 -37.5 L-14 -24 Z', '#8fe6f2', 2)}
      {fill('M-17.5 -44 L-14.5 -37.4 L-14 -24 L-23.5 -37 Z', '#dffaff')}
      {line('M-23.5 -37 L-4.5 -37.5M-14.5 -37.4 L-13 -44.4', WHITE, 1.2)}
    </g>
  ),
  'hand-trophy': () => (
    <g transform="translate(-6 0)">
      {p('M-22 -27 C-32 -29 -31 -14 -19 -14 L-18 -17 C-25 -18 -26 -24 -21.6 -23.4 Z', '#f0a91a', 1.8)}
      {p('M2 -27 C12 -29 11 -14 -1 -14 L-2 -17 C5 -18 6 -24 1.6 -23.4 Z', '#f0a91a', 1.8)}
      {p('M-23 -31 L3 -31 C3 -16 -1 -8 -10 -7 C-19 -8 -23 -16 -23 -31 Z', GOLD, 2.2)}
      {p('M-13 -8 L-7 -8 L-6 -1 L-14 -1 Z', '#e09a10', 1.8)}
      {p('M-19 -1 L-1 -1 L0 6 L-20 6 Z', '#6a4fd0', 2)}
      {fill('M-19.6 -28.5 L-15.5 -28.5 C-15.4 -19 -14 -13 -12 -10.5 C-17 -13 -19.4 -19 -19.6 -28.5 Z', '#fff0b0')}
      {p(spiky(-9, -21, 5, 5.4, 2.4), '#ff7a3a', 1.2)}
    </g>
  ),
};

const ring = Array.from({ length: 12 }, (_, i) => i * 30);
export const AURA: Record<string, () => ReactNode> = {
  'aura-star': () => (
    <g>
      <ellipse cx="50" cy="52" rx="43" ry="42" fill="#fff6cf" opacity="0.75" />
      {ring.map((a, i) => { const [x, y] = pt(50, 52, 43.5, a).split(' ').map(Number); return p(spiky(x!, y!, 5, i % 2 ? 3.6 : 5.6, i % 2 ? 1.6 : 2.5), i % 2 ? '#fff3b8' : GOLD, 1.2, a); })}
    </g>
  ),
  'aura-rainbow': () => (
    <g>
      {['#ff5d6c', '#ff9f3d', '#ffd23f', '#5cc870', '#3fa4f5', '#8a63e6'].map((c, i) => <path key={c} d={`M${3.5 + i * 4} 74 A${46.5 - i * 4} ${62 - i * 4} 0 0 1 ${96.5 - i * 4} 74`} fill="none" stroke={c} strokeWidth="4.3" />)}
      {['#b9c8e6', WHITE].map((c, i) => [12, 88].map((x) => <g key={`${c}${x}`} fill={c}>{[[-8, 1, 5], [0, -2, 7], [8, 1, 5.4]].map(([dx, dy, r]) => <circle key={dx} cx={x + dx!} cy={76 + dy!} r={r! - i * 1.3} />)}</g>))}
    </g>
  ),
  'aura-sun': () => (
    <g>
      {p(spiky(50, 51, 16, 49, 38), '#ffc22e', 1.6)}
      <circle cx="50" cy="51" r="37" fill="#fff0b0" />
      <circle cx="50" cy="51" r="37" fill="none" stroke="#ffd95e" strokeWidth="3" />
    </g>
  ),
  'aura-ice': () => (
    <g>
      {p(spiky(50, 51, 12, 49, 33, 15), '#aeeaf7', 1.6)}
      {fill(spiky(50, 51, 12, 43, 33, 0), '#5fc6e0', 0.75)}
      <circle cx="50" cy="51" r="34" fill="#e9fbff" />
      {[0, 60, 120, 180, 240, 300].map((a) => line(`M${pt(50, 51, 34, a + 15)}L${pt(50, 51, 45, a + 15)}`, WHITE, 1.8, a))}
    </g>
  ),
  'aura-fire': () => (
    <g>
      {ring.map((a) => <path key={a} transform={`rotate(${a} 50 52)`} d="M39 16 C41 9 47 9 46 1 C53 5 60 10 60 18 Z" fill="#ff5a1f" stroke="#8f1f1a" strokeWidth="1.4" strokeLinejoin="round" />)}
      {ring.map((a) => <path key={a} transform={`rotate(${a + 8} 50 52)`} d="M43 17 C44 12 49 11 48.5 6 C53 9 57 13 57 18 Z" fill="#ffb52e" />)}
      <circle cx="50" cy="52" r="36.5" fill="#fff0c2" />
      <circle cx="50" cy="52" r="36.5" fill="none" stroke="#ffcf5a" strokeWidth="2.6" />
    </g>
  ),
};
