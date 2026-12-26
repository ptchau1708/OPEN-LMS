/** Giao diện → Tên, logo, màu. */
import { useRef, useState } from 'react';
import { APP_NAME, SITE_COLOR_LABEL, SITE_KID_COLORS, SITE_LIMITS, SITE_PRO_COLORS, type SiteBrand, type SiteColor } from '@openedu/contracts';
import { useCurrentUser } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { BrandView } from '../../../components/Site';
import { Btn, Field, GroupField } from '../../../components/common';
import { cx } from '../../../lib/format';
import { useDraftState } from '../../../lib/useDraftState';
import { SaveBar } from './chung';
import type { TabProps } from './GiaoDien';

const COLORS = Object.keys(SITE_COLOR_LABEL) as SiteColor[];

/** Thu ảnh về tối đa 160 điểm mỗi cạnh cho nhẹ (nằm sẵn trong app, không tải thêm tệp). */
async function shrink(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Chọn ảnh PNG, JPG hoặc WebP.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Không mở được ảnh này.')); i.src = url; });
    for (const side of [160, 128, 96, 64]) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      for (const out of [c.toDataURL('image/png'), c.toDataURL('image/webp', 0.9)]) if (out.length <= SITE_LIMITS.logo && /^data:image\/(png|webp)/.test(out)) return out;
    }
    throw new Error('Ảnh nhiều chi tiết quá. Thầy/cô chọn logo đơn giản hơn.');
  } finally { URL.revokeObjectURL(url); }
}
/** Bỏ các ô trống để so với bản gốc cho đúng. */
export function tidy(b: SiteBrand): SiteBrand {
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]).filter(([, v]) => v)) as SiteBrand;
}

function Swatches({ label, value, onChange, of }: { label: string; value?: SiteColor; onChange: (c?: SiteColor) => void; of: Record<SiteColor, readonly string[]> }) {
  const cur = value ?? 'troi';
  return (
    <GroupField label={label}>
      <div className="qt-colors">
        {COLORS.map((c) => <button key={c} type="button" className={cx('qt-color', c === cur && 'is-on')} style={{ background: of[c][0] }} aria-pressed={c === cur} aria-label={SITE_COLOR_LABEL[c]} title={SITE_COLOR_LABEL[c]} onClick={() => onChange(c === 'troi' ? undefined : c)}>{c === cur ? <Icon name="check" size={18} /> : null}</button>)}
      </div>
    </GroupField>
  );
}

export function ThuongHieu({ value, act, save }: TabProps<'brand'>) {
  const uid = useCurrentUser().data?.id ?? '';
  const [v, setV, draft] = useDraftState<SiteBrand>(`qt-brand:${uid}`, () => value ?? {}, { strict: true });
  const file = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState<string | null>(null);
  const set = (p: Partial<SiteBrand>) => setV((o) => ({ ...o, ...p }));
  const out = tidy(v);
  const dirty = JSON.stringify(tidy(value ?? {})) !== JSON.stringify(out);
  const go = async (x: SiteBrand | null) => { if (await save('brand', x)) draft.clear(); };
  const kid = SITE_KID_COLORS[v.colorHs ?? 'troi'];
  return (
    <div className="qt-two">
      <section className="tc-card tc-stack">
        <Field label="Tên ứng dụng" help="Hiện ở thanh bên, trang đăng nhập, tên thẻ trình duyệt."><input className="tc-input" value={v.name ?? ''} maxLength={SITE_LIMITS.name} placeholder={APP_NAME} onChange={(e) => set({ name: e.target.value })} data-testid="br-name" /></Field>
        <div className="tc-grid2">
          <Field label="Dòng chữ nhỏ ở app học sinh"><input className="tc-input" value={v.tagHs ?? ''} maxLength={SITE_LIMITS.tag} placeholder="Góc học tập của em" onChange={(e) => set({ tagHs: e.target.value })} data-testid="br-tag-hs" /></Field>
          <Field label="Dòng chữ nhỏ ở app giáo viên"><input className="tc-input" value={v.tagGv ?? ''} maxLength={SITE_LIMITS.tag} placeholder="Dành cho giáo viên" onChange={(e) => set({ tagGv: e.target.value })} /></Field>
        </div>
        <GroupField label="Logo" help="PNG, JPG hoặc WebP. Ảnh vuông, nền trong là đẹp nhất.">
          <div className="tc-row tc-wrap">
            {v.logo ? <img className="qt-logo" src={v.logo} alt="Logo đang chọn" /> : null}
            <Btn icon="image" onClick={() => file.current?.click()}>{v.logo ? 'Đổi ảnh' : 'Chọn ảnh'}</Btn>
            {v.logo ? <Btn kind="ghost" icon="trash" onClick={() => set({ logo: undefined })}>Bỏ logo</Btn> : null}
            <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" data-testid="br-logo" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) shrink(f).then((logo) => { setBad(null); set({ logo }); }, (x: Error) => setBad(x.message)); }} />
          </div>
          {bad ? <span className="tc-small tc-warn" role="alert">{bad}</span> : null}
        </GroupField>
        <Swatches label="Màu app học sinh" value={v.colorHs} of={SITE_KID_COLORS} onChange={(colorHs) => set({ colorHs })} />
        <Swatches label="Màu app giáo viên" value={v.colorGv} of={SITE_PRO_COLORS} onChange={(colorGv) => set({ colorGv })} />
        <Field label="Lời nhắn ở trang đăng nhập" help="Ví dụ: cách lấy lại mật khẩu, số điện thoại của trường. Ai mở trang đăng nhập cũng đọc được."><textarea className="tc-input" rows={3} value={v.loginNote ?? ''} maxLength={SITE_LIMITS.note} onChange={(e) => set({ loginNote: e.target.value })} data-testid="br-note" /></Field>
        <SaveBar act={act} dirty={dirty} saved={!!value} draft={draft} onSave={() => void go(Object.keys(out).length ? out : null)} onReset={() => void go(null)} />
      </section>
      <section className="tc-card qt-preview" aria-label="Xem trước">
        <h2 className="ad-h2">Xem trước</h2>
        <div className="qt-pv-side"><BrandView brand={v} /></div>
        <div className="qt-pv-btns"><span className="qt-pv-btn" style={{ background: SITE_PRO_COLORS[v.colorGv ?? 'troi'][0] }}>Nút app giáo viên</span></div>
        <div className="qt-pv-kid" style={{ background: kid[2] }}>
          {v.logo ? <img src={v.logo} alt="" /> : null}
          <strong style={{ color: kid[1] }}>{v.name?.trim() || APP_NAME}</strong>
          <span>{v.tagHs?.trim() || 'Góc học tập của em'}</span>
          <span className="qt-pv-btn" style={{ background: kid[1] }}>Trang đăng nhập học sinh</span>
        </div>
        <p className="tc-small tc-muted">Tên và biểu tượng của app đã cài trên màn hình điện thoại giữ nguyên là OPEN-EDU.</p>
      </section>
    </div>
  );
}
