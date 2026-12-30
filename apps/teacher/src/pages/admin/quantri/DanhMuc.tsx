/** Quản trị → Tủ đồ, huy hiệu: tên, số hoa cần đổi, mốc, ẩn hiện (docs/QUAN_TRI.md). */
import { useSearchParams } from 'react-router';
import { BADGE_CATEGORIES, badgeRows, gearRows, OUTFIT_SLOTS, rankRows, shopRows, type SiteBadgeRow, type SiteRankRow, type SiteShopRow } from '@openedu/contracts';
import { useAdminDo, useCurrentUser, useShop, useSiteQuery, type AdminDo } from '@openedu/data';
import { BadgeArt, OutfitItemArt } from '@openedu/ui';
import '@openedu/ui/rewards.css';
import { ErrorNote, Loading, PageHead, Seg } from '../../../components/common';
import { cx } from '../../../lib/format';
import { useDraftState } from '../../../lib/useDraftState';
import { DoNote, SaveBar } from './chung';

type Tab = 'cua-hang' | 'cao-cap' | 'huy-hieu';
const SUB: Record<Tab, string> = {
  'cua-hang': 'Món đồ học sinh đổi bằng bông hoa, mỗi sao em học được kèm một bông hoa. Ẩn món thì em đã có vẫn giữ và mặc được.',
  'cao-cap': 'Đồ cao cấp của linh vật mở theo tổng số sao, không đổi bằng hoa. Nâng mốc thì em đã mặc món nào vẫn giữ món đó.',
  'huy-hieu': 'Huy hiệu app tự trao. Tắt thì không trao nữa, em đã nhận vẫn giữ.',
};

export default function DanhMuc() {
  const [sp, setSp] = useSearchParams();
  const the = sp.get('the');
  const tab: Tab = the === 'huy-hieu' || the === 'cao-cap' ? the : 'cua-hang';
  const q = useSiteQuery();
  const act = useAdminDo();
  const ready = !!q.data && !q.isPlaceholderData;
  return (
    <div className="tc-page">
      <PageHead title="Tủ đồ, huy hiệu" sub={SUB[tab]}
        actions={<Seg<Tab> label="Danh mục" value={tab} onChange={(v) => { act.close(); setSp({ the: v }, { replace: true }); }} options={[{ value: 'cua-hang', label: 'Tủ đồ' }, { value: 'cao-cap', label: 'Đồ cao cấp' }, { value: 'huy-hieu', label: 'Huy hiệu' }]} />} />
      <DoNote act={act} />
      {!ready && !q.error ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {ready ? (tab === 'cua-hang' ? <Shop key={JSON.stringify(q.data!.shop ?? null)} value={q.data!.shop} act={act} /> : tab === 'cao-cap' ? <Gear key={JSON.stringify([q.data!.shop ?? null, q.data!.ranks ?? null])} shop={q.data!.shop} ranks={q.data!.ranks} act={act} /> : <Badges key={JSON.stringify(q.data!.badges ?? null)} value={q.data!.badges} act={act} />) : null}
    </div>
  );
}

const rowOf = (i: SiteShopRow): SiteShopRow => ({ id: i.id, name: i.name, price: i.price, active: i.active });
const shopOf = (v?: SiteShopRow[]): SiteShopRow[] => shopRows(v).map(rowOf);
const gearOf = (v?: SiteShopRow[]): SiteShopRow[] => gearRows(v).map(rowOf);
/** Món đổi bằng hoa và đồ cao cấp chung một danh sách cài đặt: lưu phần này phải mang theo phần kia (đã từng sửa). */
const keepGear = (v?: SiteShopRow[]): SiteShopRow[] => (v?.some((r) => gearRows(undefined).some((g) => g.id === r.id)) ? gearOf(v) : []);
function Shop({ value, act }: { value?: SiteShopRow[]; act: AdminDo }) {
  const me = useCurrentUser().data?.id ?? '';
  const [rows, setRows, draft] = useDraftState<SiteShopRow[]>(`qt-shop:${me}`, () => shopOf(value), { strict: true });
  const base = shopRows(undefined);
  const set = (id: string, p: Partial<SiteShopRow>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const dirty = JSON.stringify(rows) !== JSON.stringify(shopOf(value));
  const problem = rows.some((r) => !r.name.trim()) ? 'Có món chưa đặt tên.' : rows.some((r) => !(r.price >= 1 && r.price <= 9999)) ? 'Mỗi món cần từ 1 đến 9999 bông hoa.' : null;
  // "Về bản gốc" ghi lại giá trị gốc (không xoá cài đặt) để máy chủ cũng đổi theo.
  const go = async (x: SiteShopRow[]) => { if (await act.run('Đã lưu. Học sinh thấy ngay khi mở lại Tủ đồ.', (s) => s.save('shop', [...x.map((r) => ({ ...r, name: r.name.trim() })), ...keepGear(value)]))) draft.clear(); };
  return (
    <section className="tc-card tc-stack">
      {OUTFIT_SLOTS.map((slot) => (
        <div key={slot.id}>
          <h2 className="ad-h2">{slot.name}</h2>
          <ul className="qt-goods">
            {base.filter((i) => i.slot === slot.id).map((i) => {
              const r = rows.find((x) => x.id === i.id)!;
              return (
                <li key={i.id} className={cx(!r.active && 'is-off')} data-testid={`sp-${i.id}`}>
                  <OutfitItemArt itemId={i.id} size={48} />
                  <input className="tc-input tc-input--sm" value={r.name} maxLength={40} aria-label={`Tên món ${i.name}`} onChange={(e) => set(i.id, { name: e.target.value })} data-testid="sp-name" />
                  <span className="qt-price"><input className="tc-input tc-input--sm" type="number" min={1} max={9999} value={r.price || ''} aria-label={`Số hoa đổi ${i.name}`} onChange={(e) => set(i.id, { price: Math.round(Number(e.target.value)) })} data-testid="sp-price" /> hoa</span>
                  <label className="tc-check"><input type="checkbox" checked={r.active} onChange={(e) => set(i.id, { active: e.target.checked })} /> <span>Dùng</span></label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <SaveBar act={act} dirty={dirty} saved={JSON.stringify(shopOf(value)) !== JSON.stringify(shopOf(undefined))} problem={problem} draft={draft} onSave={() => void go(rows)} onReset={() => void go(shopOf(undefined))} />
    </section>
  );
}

const rankOf = (v?: SiteRankRow[]): SiteRankRow[] => rankRows(v).map((r) => ({ id: r.id, stars: r.stars }));
interface GearForm { ranks: SiteRankRow[]; items: SiteShopRow[] }
/** Mốc sao của 5 hạng, tên và ẩn hiện 15 món cao cấp (cần SQL 48). */
function Gear({ shop, ranks, act }: { shop?: SiteShopRow[]; ranks?: SiteRankRow[]; act: AdminDo }) {
  const me = useCurrentUser().data?.id ?? '';
  const mine = useShop(me || undefined);
  const was: GearForm = { ranks: rankOf(ranks), items: gearOf(shop) }, first: GearForm = { ranks: rankOf(undefined), items: gearOf(undefined) };
  const [v, setV, draft] = useDraftState<GearForm>(`qt-cao-cap:${me}`, () => was, { strict: true });
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const setItem = (id: string, p: Partial<SiteShopRow>) => setV((o) => ({ ...o, items: o.items.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const problem = v.items.some((r) => !r.name.trim()) ? 'Có món chưa đặt tên.' : v.ranks.some((r) => !(r.stars >= 1 && r.stars <= 99999)) ? 'Mốc sao từ 1 đến 99999.'
    : v.ranks.some((r, i) => i > 0 && r.stars <= v.ranks[i - 1]!.stars) ? 'Hạng sau phải cần nhiều sao hơn hạng trước.' : null;
  const go = async (x: GearForm) => {
    const both = !same(x.ranks, was.ranks) && !same(x.items, was.items); // hai dòng nhật ký: hoàn tác từng dòng ở trang Nhật ký
    if (await act.run('Đã lưu. Học sinh thấy khi mở lại Tủ đồ.', async (s) => {
      if (!same(x.ranks, was.ranks)) await s.save('ranks', x.ranks);
      if (!same(x.items, was.items)) await s.save('shop', [...shopOf(shop), ...x.items.map((r) => ({ ...r, name: r.name.trim() }))]);
    }, !both)) draft.clear();
  };
  if (mine.data && !mine.data.pro) return <ErrorNote error={new Error('Cần chạy tệp SQL 48 trên Supabase để dùng đồ cao cấp.')} />;
  return (
    <section className="tc-card tc-stack">
      {rankRows(undefined).map((r) => (
        <div key={r.id} data-testid={`hg-${r.id}`}>
          <h2 className="ad-h2 qt-rank"><span className="qt-rank__name" style={{ background: r.color }}>Hạng {r.name}</span>
            <span className="qt-price">từ <input className="tc-input tc-input--sm" type="number" min={1} max={99999} value={v.ranks.find((x) => x.id === r.id)!.stars || ''} aria-label={`Mốc sao hạng ${r.name}`}
              onChange={(e) => { const n = Math.round(Number(e.target.value)); setV((o) => ({ ...o, ranks: o.ranks.map((x) => (x.id === r.id ? { ...x, stars: n } : x)) })); }} data-testid="hg-stars" /> sao</span></h2>
          <ul className="qt-goods">
            {gearRows(undefined).filter((i) => i.rank === r.id).map((i) => {
              const it = v.items.find((x) => x.id === i.id)!;
              return (
                <li key={i.id} className={cx(!it.active && 'is-off')} data-testid={`cc-${i.id}`}>
                  <OutfitItemArt itemId={i.id} size={48} />
                  <input className="tc-input tc-input--sm" value={it.name} maxLength={40} aria-label={`Tên món ${i.name}`} onChange={(e) => setItem(i.id, { name: e.target.value })} data-testid="cc-name" />
                  <label className="tc-check"><input type="checkbox" checked={it.active} onChange={(e) => setItem(i.id, { active: e.target.checked })} /> <span>Dùng</span></label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <SaveBar act={act} dirty={!same(v, was)} saved={!same(was, first)} problem={problem} draft={draft} onSave={() => void go(v)} onReset={() => void go(first)} />
    </section>
  );
}

const badgeOf = (v?: SiteBadgeRow[]): SiteBadgeRow[] => badgeRows(v).map((b) => ({ id: b.id, title: b.title, hint: b.hint, min: b.rule.min, active: b.active }));
function Badges({ value, act }: { value?: SiteBadgeRow[]; act: AdminDo }) {
  const me = useCurrentUser().data?.id ?? '';
  const [rows, setRows, draft] = useDraftState<SiteBadgeRow[]>(`qt-badges:${me}`, () => badgeOf(value), { strict: true });
  const base = badgeRows(undefined);
  const set = (id: string, p: Partial<SiteBadgeRow>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const dirty = JSON.stringify(rows) !== JSON.stringify(badgeOf(value));
  const problem = rows.some((r) => !r.title.trim() || !r.hint.trim()) ? 'Có huy hiệu thiếu tên hoặc cách nhận.' : rows.some((r) => !(r.min >= 1 && r.min <= 9999)) ? 'Mốc nhận từ 1 đến 9999.' : null;
  const go = async (x: SiteBadgeRow[]) => { if (await act.run('Đã lưu. Mốc mới dùng cho lần xét huy hiệu tiếp theo.', (s) => s.save('badges', x.map((r) => ({ ...r, title: r.title.trim(), hint: r.hint.trim() }))))) draft.clear(); };
  return (
    <section className="tc-card tc-stack">
      <p className="tc-small tc-muted qt-tight">Đổi mốc thì sửa luôn dòng cách nhận cho khớp, vì học sinh đọc dòng đó.</p>
      {BADGE_CATEGORIES.map((c) => {
        const list = base.filter((b) => b.category === c.id);
        return list.length ? (
          <div key={c.id}>
            <h2 className="ad-h2">{c.name}</h2>
            <ul className="qt-goods qt-goods--badges">
              {list.map((b) => {
                const r = rows.find((x) => x.id === b.id)!;
                return (
                  <li key={b.id} className={cx(!r.active && 'is-off')} data-testid={`bd-${b.id}`}>
                    <BadgeArt glyph={b.glyph} color={c.color} tier={b.tier} size={48} />
                    <input className="tc-input tc-input--sm" value={r.title} maxLength={60} aria-label={`Tên huy hiệu ${b.title}`} onChange={(e) => set(b.id, { title: e.target.value })} data-testid="bd-title" />
                    <input className="tc-input tc-input--sm" value={r.hint} maxLength={120} aria-label={`Cách nhận ${b.title}`} onChange={(e) => set(b.id, { hint: e.target.value })} />
                    <span className="qt-price">Mốc <input className="tc-input tc-input--sm" type="number" min={1} max={9999} value={r.min || ''} aria-label={`Mốc ${b.title}`} onChange={(e) => set(b.id, { min: Math.round(Number(e.target.value)) })} data-testid="bd-min" /></span>
                    <label className="tc-check"><input type="checkbox" checked={r.active} onChange={(e) => set(b.id, { active: e.target.checked })} /> <span>Trao</span></label>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null;
      })}
      <SaveBar act={act} dirty={dirty} saved={JSON.stringify(badgeOf(value)) !== JSON.stringify(badgeOf(undefined))} problem={problem} draft={draft} onSave={() => void go(rows)} onReset={() => void go(badgeOf(undefined))} />
    </section>
  );
}
