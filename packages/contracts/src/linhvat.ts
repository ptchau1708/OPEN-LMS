/**
 * Linh vật của em: tên riêng, màu lông, hạng theo sao và đồ cao cấp (docs/LINH_VAT.md).
 * Mốc sao, món đồ, màu lông phải khớp SQL 48 (supabase/migrations/20261228000001_v2_linh_vat_cua_em.sql).
 */
import { GEAR_ITEMS, MASCOT_RANKS, type MascotPro, type MascotRank, type RankId, type ShopItem, type ShopState } from './badges';
import { MASCOT_BY_ID, type MascotId } from './mascots';

/** Màu lông. Không có hạng = ai cũng dùng được. Bảng màu vẽ: packages/ui/src/outfits/coats.ts. */
export interface MascotCoat { id: string; name: string; rank?: RankId; /** Màu chấm tròn khi chọn. */ dot: string }
export const BASE_COAT = 'goc';
export const MASCOT_COATS: MascotCoat[] = [
  { id: BASE_COAT, name: 'Màu gốc', dot: '' },
  { id: 'dao', name: 'Hồng đào', dot: '#ffaac3' },
  { id: 'troi', name: 'Xanh trời', dot: '#86c5f7' },
  { id: 'la', name: 'Xanh lá non', dot: '#9bd486' },
  { id: 'tim', name: 'Tím mơ', dot: '#bfa3f0' },
  { id: 'dong', name: 'Nâu đồng', rank: 'dong', dot: '#cf7f45' },
  { id: 'bac', name: 'Bạc ánh', rank: 'bac', dot: '#c3cede' },
  { id: 'vang', name: 'Vàng óng', rank: 'vang', dot: '#ffc933' },
  { id: 'kim-cuong', name: 'Kim cương', rank: 'kim-cuong', dot: '#7fe3f0' },
  { id: 'huyen-thoai', name: 'Ngân hà', rank: 'huyen-thoai', dot: '#6a4fd0' },
];

export const MASCOT_NAME_MAX = 20;
/** Tên đang gọi: tên em đặt, chưa đặt thì tên gốc. */
export const mascotName = (id: MascotId, names?: Partial<Record<MascotId, string>>): string => names?.[id] || MASCOT_BY_ID[id]?.name || id;

/** Bỏ khoảng trắng thừa, gộp dấu rời. */
export const tidyMascotName = (raw: string): string => raw.normalize('NFC').replace(/\s+/g, ' ').trim();
/** Lỗi của tên (chưa xét từ không phù hợp: máy chủ xét). null = dùng được; để trống = lấy lại tên gốc. */
export function mascotNameProblem(raw: string): string | null {
  const n = tidyMascotName(raw);
  if (!n) return null;
  if ([...n].length > MASCOT_NAME_MAX) return `Tên dài tối đa ${MASCOT_NAME_MAX} chữ.`;
  if (/[<>{}[\]\\/|@#$%^&*=+~`"_:;]|\p{Cc}/u.test(n) || !/\p{L}/u.test(n)) return 'Tên chỉ gồm chữ, số và dấu cách.';
  if ((n.match(/\d/g) ?? []).length > 3) return 'Tên có tối đa 3 chữ số.';
  return null;
}

export const DEFAULT_RANKS = /*#__PURE__*/ Object.fromEntries(MASCOT_RANKS.map((r) => [r.id, r.stars])) as Record<RankId, number>;
export interface RankState { /** Hạng đang có. */ now?: MascotRank; next?: MascotRank; /** Còn bao nhiêu sao nữa lên hạng tiếp theo. */ need: number; /** 0..1 trong chặng này. */ ratio: number }
export function rankState(stars: number, ranks: Record<RankId, number> = DEFAULT_RANKS): RankState {
  const list = MASCOT_RANKS.map((r) => ({ ...r, stars: ranks[r.id] ?? r.stars }));
  const now = list.filter((r) => stars >= r.stars).pop();
  const next = list.find((r) => stars < r.stars);
  const from = now?.stars ?? 0;
  return { now, next, need: next ? next.stars - stars : 0, ratio: next ? Math.max(0, Math.min(1, (stars - from) / Math.max(1, next.stars - from))) : 1 };
}
export const rankReached = (pro: Pick<MascotPro, 'stars' | 'ranks'>, rank?: RankId): boolean => !rank || pro.stars >= (pro.ranks[rank] ?? DEFAULT_RANKS[rank]);

/** Em dùng được món này chưa: đã đổi / được tặng, hoặc đã đạt hạng. */
export const hasItem = (s: ShopState, i: Pick<ShopItem, 'id' | 'rank'>): boolean => s.owned.includes(i.id) || (!!i.rank && !!s.pro && rankReached(s.pro, i.rank));
/** Những thứ mở ra khi lên một hạng. */
export const rankGifts = (id: RankId): { items: ShopItem[]; coat?: MascotCoat } => ({ items: GEAR_ITEMS.filter((i) => i.rank === id), coat: MASCOT_COATS.find((c) => c.rank === id) });

/* ======================= xếp tên học sinh ======================= */
export type NameOrder = 'ten' | 'ho';
/** Tách họ tên: "Nguyễn Gia Bảo A" → họ Nguyễn, đệm Gia, tên Bảo (chữ A, B… để phân biệt em trùng tên không phải là tên). */
export function splitVnName(full: string): { ho: string; dem: string; ten: string; phu: string } {
  const words = full.normalize('NFC').replace(/\(.*?\)/g, ' ').trim().split(/\s+/).filter(Boolean);
  const phu = words.length > 2 && /^[A-D]$/i.test(words[words.length - 1]) ? words.pop()! : '';
  const ten = words.pop() ?? '';
  const ho = words.shift() ?? '';
  return { ho, dem: words.join(' '), ten, phu };
}
/** Xếp theo tên (tên → họ → đệm) hoặc theo họ (họ → đệm → tên), đúng thứ tự chữ cái tiếng Việt. Không đổi mảng gốc. */
export function sortByVnName<T extends { name: string }>(list: readonly T[], order: NameOrder): T[] {
  const cmp = new Intl.Collator('vi', { sensitivity: 'variant' }).compare;
  return list
    .map((x) => { const n = splitVnName(x.name.toLocaleLowerCase('vi')); return { x, k: order === 'ten' ? [n.ten, n.ho, n.dem, n.phu, x.name] : [n.ho, n.dem, n.ten, n.phu, x.name] }; })
    .sort((a, b) => { for (let i = 0; i < a.k.length; i++) { const c = cmp(a.k[i], b.k[i]); if (c) return c; } return 0; })
    .map((r) => r.x);
}
