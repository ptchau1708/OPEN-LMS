/** Chọn DropSource theo DataSource (bản dùng thử / Supabase), tải động. */
import type { DataSource, DropSource } from '@openedu/contracts';

const cache = new WeakMap<DataSource, Promise<DropSource>>();
export function getDropSource(ds: DataSource): Promise<DropSource> {
  let p = cache.get(ds);
  if (!p) {
    p = ds.mode === 'demo'
      ? import('./demo').then((m) => new m.DemoDropSource(ds) as DropSource)
      : import('./supabase').then((m) => new m.SupabaseDropSource() as DropSource);
    p.catch(() => cache.delete(ds));
    cache.set(ds, p);
  }
  return p;
}
