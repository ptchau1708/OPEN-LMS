/** Chọn SiteSource theo DataSource (bản dùng thử / Supabase), tải động. */
import type { DataSource, SiteSource } from '@openedu/contracts';

const cache = new WeakMap<DataSource, Promise<SiteSource>>();
export function getSiteSource(ds: DataSource): Promise<SiteSource> {
  let p = cache.get(ds);
  if (!p) {
    p = ds.mode === 'demo'
      ? import('./demo').then((m) => new m.DemoSiteSource(ds) as SiteSource)
      : import('./supabase').then((m) => new m.SupabaseSiteSource() as SiteSource);
    cache.set(ds, p);
  }
  return p;
}
