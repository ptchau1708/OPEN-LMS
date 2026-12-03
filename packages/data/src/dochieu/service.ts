import type { DataSource, DocHieuService } from '@openedu/contracts';

const services = new WeakMap<DataSource, DocHieuService>();

/** Mỗi phương thức chờ bản cài đặt được tải động (app HS chỉ tải khi gặp câu có bài đọc). */
function lazyService(load: () => Promise<DocHieuService>): DocHieuService {
  let p: Promise<DocHieuService> | null = null;
  return new Proxy({} as DocHieuService, {
    get: (_t, k: string | symbol) => {
      if (k === 'then') return undefined;
      return (...args: unknown[]) =>
        (p ??= load().catch((e) => { p = null; throw e; })).then((s) => (s[k as keyof DocHieuService] as (...a: unknown[]) => unknown)(...args));
    },
  });
}

/** Dịch vụ Đọc hiểu (demo: localStorage; Supabase: RPC passage_*). */
export function getDocHieuService(ds: DataSource): DocHieuService {
  let s = services.get(ds);
  if (!s) {
    s = ds.mode === 'demo'
      ? lazyService(() => import('./demo').then((m) => new m.DemoDocHieuService(ds)))
      : lazyService(() => import('./supabase').then((m) => new m.SupabaseDocHieuService(ds)));
    services.set(ds, s);
  }
  return s;
}
