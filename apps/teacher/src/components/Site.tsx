/** Phần giao diện quản trị đặt cho app giáo viên (docs/QUAN_TRI.md): tên, logo, màu nhấn, bảng tin. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { activeBanners, SITE_PRO_COLORS, type SiteAudience, type SiteBrand } from '@openedu/contracts';
import { brandName, useSite, useSiteLook } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { cx } from '../lib/format';

const VARS = ['--site-accent', '--site-accent-soft', '--site-accent-dark', '--site-accent-dark-soft'];

/** Gọi một lần ở gốc app: tên thẻ trình duyệt, chữ đã sửa, màu nhấn. */
export function useSiteApply(): void {
  const site = useSite();
  useSiteLook(site, 'gv', 'Bàn làm việc giáo viên');
  const color = site.brand?.colorGv;
  useEffect(() => {
    const css = document.documentElement.style;
    const pick = color ? SITE_PRO_COLORS[color] : undefined;
    VARS.forEach((v, i) => { if (pick) css.setProperty(v, pick[i]!); else css.removeProperty(v); });
  }, [color]);
}

export function BrandView({ brand }: { brand?: SiteBrand }) {
  return (
    <span className="tc-brand">
      {brand?.logo ? <img className="tc-brand__logo" src={brand.logo} alt="" /> : <span className="tc-brand__mark" aria-hidden="true">OE</span>}
      <span className="tc-brand__text"><strong>{brandName(brand)}</strong><small>{brand?.tagGv?.trim() || 'Dành cho giáo viên'}</small></span>
    </span>
  );
}
export function Brand() { return <BrandView brand={useSite().brand} />; }

/** Thầy cô bấm × thì bảng tin đó thôi hiện trên máy này (quản trị sửa chữ thì hiện lại). */
const HID = 'tc-bang-tin-da-an';
function readHidden(): string[] {
  try { const v: unknown = JSON.parse(window.localStorage.getItem(HID) ?? '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}
export function Banners({ who }: { who: SiteAudience }) {
  const [hid, setHid] = useState(readHidden);
  const list = activeBanners(useSite().banners, who).map((b) => ({ ...b, key: `${b.id}:${b.text}` })).filter((b) => !hid.includes(b.key));
  if (!list.length) return null;
  const hide = (key: string) => {
    const next = [...hid, key].slice(-40);
    setHid(next);
    try { window.localStorage.setItem(HID, JSON.stringify(next)); } catch { /* máy không cho lưu */ }
  };
  return (
    <div className="tc-news">
      {list.map((b) => {
        const label = b.urlLabel?.trim() || 'Xem thêm';
        return (
          <div key={b.key} className={cx('tc-news__row', `tc-news__row--${b.tone}`)} data-testid="site-banner">
            <Icon name={b.tone === 'vui' ? 'star' : b.tone === 'nhac' ? 'clock' : 'bell'} size={18} />
            <span>{b.text}{b.url ? <> {/^https?:/i.test(b.url) ? <a href={b.url} target="_blank" rel="noopener noreferrer">{label}</a> : <Link to={b.url}>{label}</Link>}</> : null}</span>
            {who === 'gv' ? <button type="button" aria-label="Ẩn bảng tin này" title="Ẩn bảng tin này trên máy của tôi" onClick={() => hide(b.key)}><Icon name="close" size={16} /></button> : null}
          </div>
        );
      })}
    </div>
  );
}
