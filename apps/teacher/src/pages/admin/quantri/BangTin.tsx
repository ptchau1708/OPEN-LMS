/** Giao diện → Bảng tin: dòng tin đầu trang theo nhóm người xem, hẹn giờ. */
import { activeBanners, SITE_AUDIENCES, SITE_LIMITS, siteUrlOk, uid, type SiteAudience, type SiteBanner, type SiteTone } from '@openedu/contracts';
import { useCurrentUser } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn, DateInput, Empty, Field, GroupField, Seg } from '../../../components/common';
import { cx, toLocalInput } from '../../../lib/format';
import { useDraftState } from '../../../lib/useDraftState';
import { SaveBar } from './chung';
import type { TabProps } from './GiaoDien';

const TONES: { value: SiteTone; label: string }[] = [{ value: 'tin', label: 'Thông tin' }, { value: 'nhac', label: 'Nhắc việc' }, { value: 'vui', label: 'Chúc mừng' }];
const local = (iso?: string) => (iso ? toLocalInput(new Date(iso)) : '');
const iso = (v: string) => (v ? new Date(v).toISOString() : undefined);

function problemOf(b: SiteBanner): string | null {
  if (!b.text.trim()) return 'Có bảng tin chưa viết nội dung.';
  if (!b.to.length) return 'Có bảng tin chưa chọn ai thấy.';
  if (b.url && !siteUrlOk(b.url.trim())) return 'Địa chỉ phải bắt đầu bằng https:// (hoặc / nếu là trang trong app).';
  if (b.from && b.until && b.until <= b.from) return 'Giờ tắt phải sau giờ hiện.';
  return null;
}
function stateOf(b: SiteBanner): [string, string] {
  if (b.off) return ['Đang tắt', ''];
  if (b.until && Date.parse(b.until) <= Date.now()) return ['Đã hết hạn', ''];
  if (b.from && Date.parse(b.from) > Date.now()) return ['Chờ tới giờ', 'tc-chip--warn'];
  return b.to.some((a) => activeBanners([b], a).length) ? ['Đang hiện', 'tc-chip--ok'] : ['Chưa đủ', ''];
}

export function BangTin({ value, act, save }: TabProps<'banners'>) {
  const me = useCurrentUser().data?.id ?? '';
  const [list, setList, draft] = useDraftState<SiteBanner[]>(`qt-banners:${me}`, () => value ?? [], { strict: true });
  const dirty = JSON.stringify(list) !== JSON.stringify(value ?? []);
  const problem = list.map(problemOf).find(Boolean) ?? null;
  const set = (id: string, p: Partial<SiteBanner>) => setList((l) => l.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const go = async (x: SiteBanner[] | null) => { if (await save('banners', x)) draft.clear(); };
  const flip = (b: SiteBanner, a: SiteAudience) => set(b.id, { to: b.to.includes(a) ? b.to.filter((x) => x !== a) : [...b.to, a] });
  return (
    <section className="tc-card tc-stack">
      {!list.length ? <Empty icon="bell" title="Chưa có bảng tin nào"><p className="tc-muted">Bấm “Thêm bảng tin” để viết dòng tin đầu tiên.</p></Empty> : null}
      {list.map((b, i) => {
        const [state, tone] = stateOf(b);
        return (
          <article key={b.id} className={cx('qt-news', b.off && 'is-off')} aria-label={`Bảng tin ${i + 1}`} data-testid="bn-card">
            <div className="tc-row tc-wrap">
              <span className={cx('tc-chip', tone)}>{state}</span>
              <Seg<SiteTone> label="Kiểu" value={b.tone} options={TONES} onChange={(t) => set(b.id, { tone: t })} />
              <span className="tc-spacer" />
              <label className="tc-check"><input type="checkbox" checked={!b.off} onChange={(e) => set(b.id, { off: e.target.checked ? undefined : true })} /> <span>Bật</span></label>
              <Btn size="sm" icon="trash" aria-label={`Bỏ bảng tin ${i + 1}`} title="Bỏ" onClick={() => setList((l) => l.filter((x) => x.id !== b.id))} />
            </div>
            <Field label="Nội dung"><textarea className="tc-input" rows={2} maxLength={SITE_LIMITS.banner} value={b.text} placeholder="Trường nghỉ Tết Dương lịch thứ Sáu 1/1. Chúc các em năm mới vui vẻ!" onChange={(e) => set(b.id, { text: e.target.value })} data-testid="bn-text" /></Field>
            <GroupField label="Ai thấy">
              <div className="tc-row tc-wrap">{SITE_AUDIENCES.map((a) => <label key={a.id} className="tc-check"><input type="checkbox" checked={b.to.includes(a.id)} onChange={() => flip(b, a.id)} data-testid={`bn-to-${a.id}`} /> <span>{a.label}</span></label>)}</div>
            </GroupField>
            <div className="tc-grid2">
              <Field label="Hiện từ (trống = hiện ngay)"><DateInput type="datetime-local" className="tc-input" value={local(b.from)} onChange={(e) => set(b.id, { from: iso(e.target.value) })} /></Field>
              <Field label="Tắt lúc (trống = tới khi tắt tay)"><DateInput type="datetime-local" className="tc-input" value={local(b.until)} onChange={(e) => set(b.id, { until: iso(e.target.value) })} data-testid="bn-until" /></Field>
              <Field label="Địa chỉ mở thêm (không bắt buộc)"><input className="tc-input" value={b.url ?? ''} placeholder="https://…" onChange={(e) => set(b.id, { url: e.target.value.trim() || undefined })} /></Field>
              <Field label="Chữ trên liên kết"><input className="tc-input" value={b.urlLabel ?? ''} maxLength={SITE_LIMITS.label} placeholder="Xem thêm" onChange={(e) => set(b.id, { urlLabel: e.target.value || undefined })} /></Field>
            </div>
          </article>
        );
      })}
      <div><Btn icon="plus" disabled={list.length >= SITE_LIMITS.banners} onClick={() => setList((l) => [...l, { id: uid('bt'), text: '', tone: 'tin', to: ['hs', 'gv', 'ph'] }])} data-testid="bn-add">Thêm bảng tin</Btn></div>
      <SaveBar act={act} dirty={dirty} saved={!!value?.length} problem={dirty ? problem : null} draft={draft} onSave={() => void go(list.length ? list.map((b) => ({ ...b, text: b.text.trim() })) : null)} onReset={() => void go(null)} />
      <p className="tc-small tc-muted"><Icon name="hint" size={14} /> Bảng tin hiện trong app. Muốn báo tới điện thoại phụ huynh thì gửi ở trang Phụ huynh.</p>
    </section>
  );
}
