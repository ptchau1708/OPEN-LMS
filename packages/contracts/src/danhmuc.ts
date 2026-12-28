/**
 * Danh mục huy hiệu, món đồ, hạng sau khi quản trị sửa (docs/QUAN_TRI.md).
 * Để riêng với site.ts: trang mở đầu của app học sinh đọc cài đặt nhưng không cần cả danh mục.
 */
import { BADGES, GEAR_ITEMS, MASCOT_RANKS, SHOP_ITEMS, type BadgeDef, type MascotRank, type RankId, type ShopItem } from './badges';
import type { SiteBadgeRow, SiteRankRow, SiteShopRow } from './site';

export const shopRows = (rows: readonly SiteShopRow[] | undefined): (ShopItem & { active: boolean })[] =>
  SHOP_ITEMS.map((i) => { const o = rows?.find((r) => r.id === i.id); return { ...i, ...(o ? { name: o.name, price: o.price } : {}), active: o?.active ?? true }; });
export const gearRows = (rows: readonly SiteShopRow[] | undefined): (ShopItem & { active: boolean })[] =>
  GEAR_ITEMS.map((i) => { const o = rows?.find((r) => r.id === i.id); return { ...i, ...(o ? { name: o.name } : {}), active: o?.active ?? true }; });
export const rankRows = (rows: readonly SiteRankRow[] | undefined): MascotRank[] => MASCOT_RANKS.map((r) => ({ ...r, stars: rows?.find((x) => x.id === r.id)?.stars ?? r.stars }));
export const rankMap = (rows: readonly SiteRankRow[] | undefined): Record<RankId, number> => Object.fromEntries(rankRows(rows).map((r) => [r.id, r.stars])) as Record<RankId, number>;
export const badgeRows = (rows: readonly SiteBadgeRow[] | undefined): (BadgeDef & { active: boolean })[] =>
  BADGES.map((b) => { const o = rows?.find((r) => r.id === b.id); return { ...b, ...(o ? { title: o.title, hint: o.hint, rule: { ...b.rule, min: o.min } } : {}), active: o?.active ?? true }; });
