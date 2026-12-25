/** Chọn AccessSource theo DataSource (bản dùng thử / Supabase), tải động. */
import type { AccessSource, DataSource } from '@openedu/contracts';

const cache = new WeakMap<DataSource, Promise<AccessSource>>();
export function getAccessSource(ds: DataSource): Promise<AccessSource> {
  let p = cache.get(ds);
  if (!p) {
    p = ds.mode === 'demo'
      ? import('./demo').then((m) => new m.DemoAccessSource(ds) as AccessSource)
      : import('./supabase').then((m) => new m.SupabaseAccessSource() as AccessSource);
    cache.set(ds, p);
  }
  return p;
}
