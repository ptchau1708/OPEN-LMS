/** Chọn BankSource theo DataSource (bản dùng thử / Supabase), tải động. */
import type { BankSource, DataSource } from '@openedu/contracts';

const cache = new WeakMap<DataSource, Promise<BankSource>>();
export function getBankSource(ds: DataSource): Promise<BankSource> {
  let p = cache.get(ds);
  if (!p) {
    p = ds.mode === 'demo'
      ? import('./demo').then((m) => new m.DemoBankSource(ds) as BankSource)
      : import('./supabase').then((m) => new m.SupabaseBankSource() as BankSource);
    p.catch(() => cache.delete(ds));
    cache.set(ds, p);
  }
  return p;
}
