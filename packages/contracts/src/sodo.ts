/**
 * Sơ đồ chỗ ngồi của lớp (docs/SO_DO_LOP.md, SQL 50). Toàn hàm thuần: xếp, đổi chỗ, đổi dãy, đọc lại từ kho.
 * Giới hạn phải khớp hàm v2.seat_plan_save (supabase/migrations/20261229000001_v2_so_do_lop.sql).
 */

/** Số chỗ một bàn: bàn đơn, bàn đôi, bàn nhóm 4, nhóm 6. */
export const SEAT_PER = [1, 2, 4, 6] as const;
export type SeatPer = (typeof SEAT_PER)[number];
export const SEAT_MAX = { plans: 5, rows: 10, cols: 8, name: 40 } as const;

export interface SeatPlan {
  id: string;
  name: string;
  /** Số bàn mỗi dãy, tính từ bảng xuống. */
  rows: number;
  /** Số dãy bàn, tính từ trái sang khi ngồi nhìn lên bảng. */
  cols: number;
  per: SeatPer;
  /** Bàn giáo viên ở bên nào của bảng (nhìn từ dưới lớp lên). */
  teacher: 'trai' | 'phai';
  /** Bàn đã bớt: "bàn.dãy". */
  off: string[];
  /** Chỗ "bàn.dãy.ghế" (đếm từ 0) → id học sinh. */
  seats: Record<string, string>;
  /** Id các em ghim chỗ: xếp tự động, đổi dãy không dời. */
  pins: string[];
}

export interface ClassSeats {
  plans: SeatPlan[];
  /** Sơ đồ đang dùng. */
  active: string;
  updatedAt?: string;
  byName?: string;
}

export const deskKey = (row: number, col: number): string => `${row}.${col}`;
export const seatKey = (row: number, col: number, seat: number): string => `${row}.${col}.${seat}`;
const deskOf = (key: string): string => key.slice(0, key.lastIndexOf('.'));
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** Mọi chỗ còn dùng. 'hang': bàn đầu của các dãy trước; 'day': hết dãy này sang dãy kia. */
export function seatKeys(p: SeatPlan, order: 'hang' | 'day' = 'hang'): string[] {
  const off = new Set(p.off);
  const desks = order === 'hang' ? range(p.rows).flatMap((r) => range(p.cols).map((c) => [r, c])) : range(p.cols).flatMap((c) => range(p.rows).map((r) => [r, c]));
  return desks.filter(([r, c]) => !off.has(deskKey(r!, c!))).flatMap(([r, c]) => range(p.per).map((s) => seatKey(r!, c!, s)));
}

/** Sơ đồ trống vừa sĩ số: bàn đôi, 2 đến 4 dãy. */
export function newSeatPlan(id: string, name: string, count: number): SeatPlan {
  const cols = count <= 12 ? 2 : count <= 24 ? 3 : 4;
  return { id, name, cols, rows: Math.min(SEAT_MAX.rows, Math.max(3, Math.ceil(count / (cols * 2)))), per: 2, teacher: 'trai', off: [], seats: {}, pins: [] };
}

export const seatOf = (p: SeatPlan, studentId: string): string | undefined => Object.keys(p.seats).find((k) => p.seats[k] === studentId);
export const seatedCount = (p: SeatPlan): number => Object.keys(p.seats).length;

/** Bỏ em không còn trong lớp, em trùng, chỗ ngoài khung hoặc ở bàn đã bớt. Thứ tự luôn như nhau: hai sơ đồ giống nhau cho cùng một chuỗi JSON. */
export function cleanSeatPlan(p: SeatPlan, studentIds: readonly string[]): SeatPlan {
  const inClass = new Set(studentIds);
  const seen = new Set<string>();
  const off = p.off.filter((d) => { const [r, c] = d.split('.').map(Number); return r! < p.rows && c! < p.cols; }).sort();
  const seats: Record<string, string> = {};
  for (const k of seatKeys({ ...p, off })) {
    const id = p.seats[k];
    if (id && inClass.has(id) && !seen.has(id)) { seats[k] = id; seen.add(id); }
  }
  return { id: p.id, name: p.name, rows: p.rows, cols: p.cols, per: p.per, teacher: p.teacher, off, seats, pins: p.pins.filter((x) => seen.has(x)).sort() };
}

/** Đặt em vào một chỗ. Chỗ đã có người: hai em đổi cho nhau; em ngoài danh sách chờ thì em cũ ra chờ. */
export function placeStudent(p: SeatPlan, studentId: string, key: string): SeatPlan {
  const from = seatOf(p, studentId);
  if (from === key) return p;
  const seats = { ...p.seats };
  const old = seats[key];
  if (from) delete seats[from];
  seats[key] = studentId;
  if (old && from) seats[from] = old;
  return { ...p, seats, pins: old && !from ? p.pins.filter((x) => x !== old) : p.pins };
}

export function unseatStudent(p: SeatPlan, studentId: string): SeatPlan {
  return { ...p, seats: Object.fromEntries(Object.entries(p.seats).filter(([, v]) => v !== studentId)), pins: p.pins.filter((x) => x !== studentId) };
}

export function togglePin(p: SeatPlan, studentId: string): SeatPlan {
  return { ...p, pins: p.pins.includes(studentId) ? p.pins.filter((x) => x !== studentId) : [...p.pins, studentId] };
}

/** Bớt một bàn (các em ở bàn đó ra chờ) hoặc đặt lại bàn đã bớt. */
export function toggleDesk(p: SeatPlan, desk: string): SeatPlan {
  if (p.off.includes(desk)) return { ...p, off: p.off.filter((x) => x !== desk) };
  const gone = Object.keys(p.seats).filter((k) => deskOf(k) === desk).map((k) => p.seats[k]!);
  return { ...gone.reduce(unseatStudent, p), off: [...p.off, desk] };
}

/** Đổi số dãy, số bàn, số chỗ một bàn. Em nào mất chỗ thì ra chờ; em còn chỗ giữ nguyên. */
export function resizeSeatPlan(p: SeatPlan, size: Partial<Pick<SeatPlan, 'rows' | 'cols' | 'per'>>): SeatPlan {
  return cleanSeatPlan({ ...p, ...size }, Object.values(p.seats));
}

/** Xếp lần lượt các em vào chỗ trống. Em ghim ngồi yên; em không đủ chỗ thì ra chờ. */
export function fillSeats(p: SeatPlan, studentIds: readonly string[], keys: readonly string[] = seatKeys(p)): SeatPlan {
  const pinned = new Set(p.pins);
  const seats = Object.fromEntries(Object.entries(p.seats).filter(([, v]) => pinned.has(v)));
  const free = keys.filter((k) => !seats[k]);
  studentIds.filter((x) => !pinned.has(x)).slice(0, free.length).forEach((id, i) => { seats[free[i]!] = id; });
  return { ...p, seats };
}

/** Mỗi tổ một dãy khi đủ dãy và mỗi dãy đủ chỗ; không thì ngồi nối tiếp theo dãy. Em chưa có tổ ngồi sau cùng. */
export function fillByTeams(p: SeatPlan, teams: readonly (readonly string[])[], rest: readonly string[]): SeatPlan {
  const groups = teams.filter((t) => t.length);
  const base = fillSeats(p, []);
  const inCol = range(p.cols).map((c) => seatKeys(p, 'day').filter((k) => k.split('.')[1] === String(c) && !base.seats[k]));
  const pinned = new Set(p.pins);
  const moving = groups.map((t) => t.filter((x) => !pinned.has(x)));
  if (groups.length <= p.cols && moving.every((t, i) => t.length <= inCol[i]!.length)) {
    const seats = { ...base.seats };
    moving.forEach((t, i) => t.forEach((id, j) => { seats[inCol[i]![j]!] = id; }));
    const left = seatKeys(p, 'day').filter((k) => !seats[k]);
    rest.filter((x) => !pinned.has(x)).slice(0, left.length).forEach((id, i) => { seats[left[i]!] = id; });
    return { ...p, seats };
  }
  return fillSeats(p, [...groups.flat(), ...rest], seatKeys(p, 'day'));
}

/**
 * Dời cả lớp: 'day' = mỗi dãy sang phải một dãy (dãy cuối về đầu); 'ban' = mỗi em lùi một bàn (bàn cuối lên đầu).
 * Em ghim ngồi yên. Chỗ mới đã bớt bàn hoặc có em ghim thì em ngồi vào chỗ trống gần đầu nhất.
 */
export function shiftSeats(p: SeatPlan, by: 'day' | 'ban'): SeatPlan {
  const pinned = new Set(p.pins);
  const keys = seatKeys(p);
  const ok = new Set(keys);
  const seats = Object.fromEntries(Object.entries(p.seats).filter(([, v]) => pinned.has(v)));
  const wait: string[] = [];
  for (const k of keys) {
    const id = p.seats[k];
    if (!id || pinned.has(id)) continue;
    const [r, c, s] = k.split('.').map(Number) as [number, number, number];
    const to = by === 'day' ? seatKey(r, (c + 1) % p.cols, s) : seatKey((r + 1) % p.rows, c, s);
    if (ok.has(to) && !seats[to]) seats[to] = id; else wait.push(id);
  }
  const free = keys.filter((k) => !seats[k]);
  wait.forEach((id, i) => { seats[free[i]!] = id; });
  return { ...p, seats };
}

export function shuffled<T>(list: readonly T[], rand: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

/** Tên ngắn ghi trên ghế: hai chữ cuối ("Minh An"); trùng nhau thì ghi cả họ tên. */
export function seatNames(list: readonly { id: string; name: string }[]): Map<string, string> {
  const short = (n: string) => n.trim().split(/\s+/).slice(-2).join(' ');
  const n = new Map<string, number>();
  for (const s of list) n.set(short(s.name), (n.get(short(s.name)) ?? 0) + 1);
  return new Map(list.map((s) => [s.id, n.get(short(s.name)) === 1 ? short(s.name) : s.name]));
}

/** Đọc lại từ kho: sai khuôn thì bỏ phần sai, không làm hỏng trang. */
export function readClassSeats(x: unknown): ClassSeats | null {
  const o = x as { plans?: unknown; active?: unknown; updatedAt?: unknown; byName?: unknown } | null;
  if (!o || !Array.isArray(o.plans)) return null;
  const int = (v: unknown, max: number, d: number) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max ? (v as number) : d);
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
  const plans = (o.plans as Record<string, unknown>[]).filter((p) => p && typeof p.id === 'string').slice(0, SEAT_MAX.plans).map((p): SeatPlan => ({
    id: String(p.id), name: String(p.name ?? '').slice(0, SEAT_MAX.name) || 'Sơ đồ', rows: int(p.rows, SEAT_MAX.rows, 5), cols: int(p.cols, SEAT_MAX.cols, 4),
    per: SEAT_PER.includes(p.per as SeatPer) ? (p.per as SeatPer) : 2, teacher: p.teacher === 'phai' ? 'phai' : 'trai', off: strs(p.off), pins: strs(p.pins),
    seats: Object.fromEntries(Object.entries((p.seats ?? {}) as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string')),
  }));
  if (!plans.length) return null;
  return {
    plans, active: plans.some((p) => p.id === o.active) ? String(o.active) : plans[0]!.id,
    ...(typeof o.updatedAt === 'string' ? { updatedAt: o.updatedAt } : {}), ...(typeof o.byName === 'string' ? { byName: o.byName } : {}),
  };
}
