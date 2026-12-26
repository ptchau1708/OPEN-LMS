/** Phần giao diện quản trị đặt cho app học sinh (docs/QUAN_TRI.md): màu, bảng tin, mở mục tự thêm. */
import { useEffect } from 'react';
import { Link } from 'react-router';
import { activeBanners, SITE_KID_COLORS, type Site, type SiteAudience } from '@openedu/contracts';
import { useSite, useSiteLook } from '@openedu/data';
import { Icon } from '@openedu/ui';

const VARS = ['--k-sky', '--k-sky-deep', '--k-sky-soft'];

export function useSiteApply(site: Site): void {
  useSiteLook(site, 'hs', 'Góc học tập');
  const color = site.brand?.colorHs;
  useEffect(() => {
    const css = document.documentElement.style;
    const pick = color ? SITE_KID_COLORS[color] : undefined;
    VARS.forEach((v, i) => { if (pick) css.setProperty(v, pick[i]!); else css.removeProperty(v); });
  }, [color]);
}

export const isWeb = (url: string): boolean => /^https?:/i.test(url);
/** Trang trong app thì chuyển trang, trang web khác thì mở thẻ mới. */
export function openUrl(url: string, nav: (to: string) => void): void {
  if (isWeb(url)) window.open(url, '_blank', 'noopener,noreferrer');
  else nav(url);
}

export function Banners({ who }: { who: SiteAudience }) {
  const list = activeBanners(useSite().banners, who);
  if (!list.length) return null;
  return (
    <div className="ln-banners">
      {list.map((b) => {
        const label = b.urlLabel?.trim() || 'Xem thêm';
        return (
          <p key={b.id} className={`ln-banner ln-banner--${b.tone}`} data-testid="site-banner">
            <Icon name={b.tone === 'vui' ? 'star' : b.tone === 'nhac' ? 'clock' : 'bell'} size={24} />
            <span>{b.text}{b.url ? <> {isWeb(b.url) ? <a href={b.url} target="_blank" rel="noopener noreferrer">{label}</a> : <Link to={b.url}>{label}</Link>}</> : null}</span>
          </p>
        );
      })}
    </div>
  );
}
