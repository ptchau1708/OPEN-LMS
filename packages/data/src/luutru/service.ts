import type { DataSource, SubmissionStoreService } from '@openedu/contracts';

const services = new WeakMap<DataSource, SubmissionStoreService>();

function lazyService(load: () => Promise<SubmissionStoreService>): SubmissionStoreService {
  let p: Promise<SubmissionStoreService> | null = null;
  return new Proxy({} as SubmissionStoreService, {
    get: (_t, k: string | symbol) => {
      if (k === 'then') return undefined;
      return (...args: unknown[]) =>
        (p ??= load().catch((e) => { p = null; throw e; })).then((s) => (s[k as keyof SubmissionStoreService] as (...a: unknown[]) => unknown)(...args));
    },
  });
}

/** Bài nộp & lưu trữ (demo: localStorage; Supabase: SQL 30 + Storage API). */
export function getSubmissionStore(ds: DataSource): SubmissionStoreService {
  let s = services.get(ds);
  if (!s) {
    s = ds.mode === 'demo'
      ? lazyService(() => import('./demo').then((m) => new m.DemoSubmissionStore(ds)))
      : lazyService(() => import('./supabase').then((m) => new m.SupabaseSubmissionStore(ds)));
    services.set(ds, s);
  }
  return s;
}
