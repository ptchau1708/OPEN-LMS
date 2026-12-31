import type { DataSource, GuardService } from '@openedu/contracts';

const services = new WeakMap<DataSource, GuardService>();

/** Dịch vụ chế độ phòng thi, tải khi cần (app HS nhẹ). */
export function getGuardService(ds: DataSource): GuardService {
  let s = services.get(ds);
  if (!s) {
    let p: Promise<GuardService> | null = null;
    const load = () => (p ??= (ds.mode === 'demo' ? import('./demo').then((m) => new m.DemoGuardService(ds)) : import('./supabase').then((m) => new m.SupabaseGuardService())).catch((e) => { p = null; throw e; }));
    s = {
      state: (r, o) => load().then((x) => x.state(r, o)),
      log: (r, e, o) => load().then((x) => x.log(r, e, o)),
      report: (r) => load().then((x) => x.report(r)),
    };
    services.set(ds, s);
  }
  return s;
}
