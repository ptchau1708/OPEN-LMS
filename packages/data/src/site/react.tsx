/** Hook cho trang quản trị và phần giao diện quản trị đặt (khóa bắt đầu bằng 'site'). */
import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ContentKind, ContentQuery, Site, SiteBrand, SiteSource } from '@openedu/contracts';
import { setSchoolBehaviors } from '../behaviors';
import { useCurrentUser, useDataSource } from '../react';
import { getSiteSource } from './source';

/** Bản đọc được gần nhất: mở app là đúng tên, màu, thực đơn ngay; mất mạng vẫn giữ. */
const LAST = 'oe-giao-dien';
let last: Site | null = null;
function readLast(): Site {
  if (last) return last;
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(LAST) ?? 'null');
    last = v && typeof v === 'object' && !Array.isArray(v) ? (v as Site) : {};
  } catch { last = {}; }
  setSchoolBehaviors(last.behaviors);
  return last;
}
function keepLast(s: Site): void {
  last = s;
  setSchoolBehaviors(s.behaviors);
  try { window.localStorage.setItem(LAST, JSON.stringify(s)); } catch { /* máy không cho lưu */ }
}

export function useSiteQuery() {
  const ds = useDataSource();
  const qc = useQueryClient();
  const uid = useCurrentUser().data?.id ?? '';
  return useQuery({
    queryKey: ['site', 'info', uid],
    queryFn: async () => {
      const was = JSON.stringify(readLast().behaviors ?? null);
      const s = await (await getSiteSource(ds)).get();
      keepLast(s);
      // Lớp chưa có danh sách thi đua riêng đang dùng danh sách của trường: đọc lại.
      if (JSON.stringify(s.behaviors ?? null) !== was) void qc.invalidateQueries({ queryKey: ['behaviors'] });
      return s;
    },
    staleTime: 3 * 60_000, refetchInterval: 15 * 60_000, refetchOnWindowFocus: true, retry: 1, placeholderData: readLast,
  });
}
/** Những gì quản trị đặt cho hai app. Chưa có gì (hoặc chưa đọc được): {} — app chạy như bản gốc. */
export function useSite(): Site { return useSiteQuery().data ?? readLast(); }

/** Tên thẻ trình duyệt và chữ quản trị đã sửa. Gọi một lần ở gốc mỗi app. */
export function useSiteLook(site: Site, app: 'hs' | 'gv', tag: string): void {
  const name = site.brand?.name?.trim();
  const sub = (app === 'hs' ? site.brand?.tagHs : site.brand?.tagGv)?.trim();
  useEffect(() => {
    title ??= document.title;
    document.title = name || sub ? `${name || 'OPEN-EDU'} · ${sub || tag}` : title;
  }, [name, sub, tag]);
  const rules = site.words?.[app];
  const sig = JSON.stringify(rules ?? []);
  useEffect(() => {
    if (sig === '[]' && !replacing) return;
    replacing = true;
    // Chỉ tải phần thay chữ khi quản trị có sửa chữ.
    void import('./words').then((m) => m.replaceWords(JSON.parse(sig) as { from: string; to: string }[]));
  }, [sig]);
}
let replacing = false;
/** Tên thẻ gốc, để trả lại khi quản trị bỏ tên đã đặt. */
let title: string | undefined;

export function brandName(b: SiteBrand | undefined): string { return b?.name?.trim() || 'OPEN-EDU'; }

/* ======================= trang quản trị ======================= */
export interface AdminDo {
  busy: boolean;
  error: unknown;
  /** Câu báo xong việc; `undoId`: hoàn tác ngay được. */
  said: string | null;
  undoId: number | null;
  run: (said: string, fn: (s: SiteSource) => Promise<unknown>, undoable?: boolean) => Promise<boolean>;
  undo: () => Promise<boolean>;
  close: () => void;
}
/** Làm một việc quản trị, báo kết quả, cho hoàn tác ngay. Việc nào cũng có thể đụng tới dữ liệu của mọi trang nên làm mới tất cả. */
export function useAdminDo(): AdminDo {
  const ds = useDataSource();
  const qc = useQueryClient();
  const [s, set] = useState<Pick<AdminDo, 'busy' | 'error' | 'said' | 'undoId'>>({ busy: false, error: null, said: null, undoId: null });
  const run: AdminDo['run'] = async (said, fn, undoable = true) => {
    set({ busy: true, error: null, said: null, undoId: null });
    try {
      const src = await getSiteSource(ds);
      const newest = async () => (undoable ? (await src.log({ limit: 1 }).catch(() => []))[0] : undefined);
      // Lưu mà không có gì đổi thì không có dòng nhật ký mới: đừng mời hoàn tác việc trước đó.
      const before = await newest();
      const out = await fn(src);
      const last = await newest();
      void qc.invalidateQueries();
      set({ busy: false, error: null, said: typeof out === 'string' ? out : said, undoId: last?.canUndo && last.id !== before?.id ? last.id : null });
      return true;
    } catch (error) {
      set({ busy: false, error, said: null, undoId: null });
      return false;
    }
  };
  return {
    ...s, run,
    undo: async () => { const id = s.undoId; return id === null ? false : run('Đã hoàn tác.', (src) => src.undo(id), false); },
    close: () => set({ busy: false, error: null, said: null, undoId: null }),
  };
}
export function useAdminOverview() {
  const ds = useDataSource();
  return useQuery({ queryKey: ['site', 'overview'], queryFn: async () => (await getSiteSource(ds)).overview(), staleTime: 30_000, retry: 1 });
}
export function useAdminContent(q: ContentQuery) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['site', 'content', q], queryFn: async () => (await getSiteSource(ds)).content(q), placeholderData: keepPreviousData, retry: 1 });
}
export function useContentImpact(kind: ContentKind, ids: string[] | null) {
  const ds = useDataSource();
  const list = useMemo(() => [...(ids ?? [])].sort(), [ids]);
  return useQuery({ queryKey: ['site', 'impact', kind, list], queryFn: async () => (await getSiteSource(ds)).impact(kind, list), enabled: list.length > 0, staleTime: 0, gcTime: 0, retry: 0 });
}
export function useAdminLog(f: { trash?: boolean; limit?: number }) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['site', 'log', !!f.trash, f.limit ?? 40], queryFn: async () => (await getSiteSource(ds)).log(f), placeholderData: keepPreviousData, retry: 1 });
}
export function useAdminErrors() {
  const ds = useDataSource();
  return useQuery({ queryKey: ['site', 'errors'], queryFn: async () => (await getSiteSource(ds)).errors(), retry: 1 });
}
