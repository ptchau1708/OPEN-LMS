import type { DataSource, ReadingPracticeService } from '@openedu/contracts';

const services = new WeakMap<DataSource, ReadingPracticeService>();

/** Tải động bản cài đặt (app HS chỉ tải khi mở bài đọc có luyện đọc to / hướng dẫn đọc). */
function lazyService(load: () => Promise<ReadingPracticeService>): ReadingPracticeService {
  let p: Promise<ReadingPracticeService> | null = null;
  return new Proxy({} as ReadingPracticeService, {
    get: (_t, k: string | symbol) => {
      if (k === 'then') return undefined;
      return (...args: unknown[]) =>
        (p ??= load().catch((e) => { p = null; throw e; })).then((s) => (s[k as keyof ReadingPracticeService] as (...a: unknown[]) => unknown)(...args));
    },
  });
}

/** Luyện đọc to + ghi chép đọc (demo: localStorage + bản ghi trong bộ nhớ; Supabase: RPC fluency_* / reading_* + kho doc-to). */
export function getReadingService(ds: DataSource): ReadingPracticeService {
  let s = services.get(ds);
  if (!s) {
    s = ds.mode === 'demo'
      ? lazyService(() => import('./demo').then((m) => new m.DemoReadingService(ds)))
      : lazyService(() => import('./supabase').then((m) => new m.SupabaseReadingService()));
    services.set(ds, s);
  }
  return s;
}
