import type { DataSource, QPackService } from '@openedu/contracts';

const services = new WeakMap<DataSource, QPackService>();

/** Mỗi phương thức chờ bản cài đặt được tải động (giữ app HS nhẹ: chỉ tải khi mở gói câu hỏi). */
function lazyService(load: () => Promise<QPackService>): QPackService {
  let p: Promise<QPackService> | null = null;
  return new Proxy({} as QPackService, {
    get: (_t, k: string | symbol) => {
      if (k === 'then') return undefined;
      return (...args: unknown[]) =>
        (p ??= load().catch((e) => { p = null; throw e; })).then((s) => (s[k as keyof QPackService] as (...a: unknown[]) => unknown)(...args));
    },
  });
}

/** Dịch vụ Gói câu hỏi (demo: localStorage + chấm trên máy; Supabase: RPC qpack_* + grade). */
export function getQPackService(ds: DataSource): QPackService {
  let s = services.get(ds);
  if (!s) {
    s = ds.mode === 'demo'
      ? lazyService(() => import('./demo').then((m) => new m.DemoQPackService(ds)))
      : lazyService(() => import('./supabase').then((m) => new m.SupabaseQPackService(ds)));
    services.set(ds, s);
  }
  return s;
}

/** Chỉ kiểm thử: gắn dịch vụ tuỳ ý. */
export function setQPackService(ds: DataSource, s: QPackService): void {
  services.set(ds, s);
}
