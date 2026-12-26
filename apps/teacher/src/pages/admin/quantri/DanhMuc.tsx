/** Quản trị → Cửa hàng, huy hiệu: tên, giá, mốc, ẩn hiện (docs/QUAN_TRI.md). */
import { useSearchParams } from 'react-router';
import { BADGE_CATEGORIES, badgeRows, OUTFIT_SLOTS, shopRows, type SiteBadgeRow, type SiteShopRow } from '@openedu/contracts';
import { useAdminDo, useCurrentUser, useSiteQuery, type AdminDo } from '@openedu/data';
import { BadgeArt, OutfitItemArt } from '@openedu/ui';
import '@openedu/ui/rewards.css';
import { ErrorNote, Loading, PageHead, Seg } from '../../../components/common';
import { cx } from '../../../lib/format';
import { useDraftState } from '../../../lib/useDraftState';
import { DoNote, SaveBar } from './chung';

type Tab = 'cua-hang' | 'huy-hieu';

export default function DanhMuc() {
  const [sp, setSp] = useSearchParams();
  const tab: Tab = sp.get('the') === 'huy-hieu' ? 'huy-hieu' : 'cua-hang';
  const q = useSiteQuery();
  const act = useAdminDo();
  const ready = !!q.data && !q.isPlaceholderData;
  return (
    <div className="tc-page">
      <PageHead title="Cửa hàng, huy hiệu" sub={tab === 'cua-hang' ? 'Món đồ học sinh đổi bằng xu. Ẩn món thì em đã có vẫn giữ và mặc được.' : 'Huy hiệu app tự trao. Tắt thì không trao nữa, em đã nhận vẫn giữ.'}
        actions={<Seg<Tab> label="Danh mục" value={tab} onChange={(v) => { act.close(); setSp({ the: v }, { replace: true }); }} options={[{ value: 'cua-hang', label: 'Cửa hàng' }, { value: 'huy-hieu', label: 'Huy hiệu' }]} />} />
      <DoNote act={act} />
      {!ready && !q.error ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {ready ? (tab === 'cua-hang' ? <Shop key={JSON.stringify(q.data!.shop ?? null)} value={q.data!.shop} act={act} /> : <Badges key={JSON.stringify(q.data!.badges ?? null)} value={q.data!.badges} act={act} />) : null}
    </div>
  );
}

const shopOf = (v?: SiteShopRow[]): SiteShopRow[] => shopRows(v).map((i) => ({ id: i.id, name: i.name, price: i.price, active: i.active }));
function Shop({ value, act }: { value?: SiteShopRow[]; act: AdminDo }) {
  const me = useCurrentUser().data?.id ?? '';
  const [rows, setRows, draft] = useDraftState<SiteShopRow[]>(`qt-shop:${me}`, () => shopOf(value), { strict: true });
  const base = shopRows(undefined);
  const set = (id: string, p: Partial<SiteShopRow>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const dirty = JSON.stringify(rows) !== JSON.stringify(shopOf(value));
  const problem = rows.some((r) => !r.name.trim()) ? 'Có món chưa đặt tên.' : rows.some((r) => !(r.price >= 1 && r.price <= 9999)) ? 'Giá từ 1 đến 9999 xu.' : null;
  // "Về bản gốc" ghi lại giá trị gốc (không xoá cài đặt) để máy chủ cũng đổi theo.
  const go = async (x: SiteShopRow[]) => { if (await act.run('Đã lưu. Học sinh thấy ngay khi mở lại Cửa hàng.', (s) => s.save('shop', x.map((r) => ({ ...r, name: r.name.trim() }))))) draft.clear(); };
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
                  <span className="qt-price"><input className="tc-input tc-input--sm" type="number" min={1} max={9999} value={r.price || ''} aria-label={`Giá ${i.name}`} onChange={(e) => set(i.id, { price: Math.round(Number(e.target.value)) })} data-testid="sp-price" /> xu</span>
                  <label className="tc-check"><input type="checkbox" checked={r.active} onChange={(e) => set(i.id, { active: e.target.checked })} /> <span>Bán</span></label>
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
