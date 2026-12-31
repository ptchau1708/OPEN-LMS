import { useQuery } from '@tanstack/react-query';
import type { DataSource, GoneItem } from '@openedu/contracts';
import { useDataSource } from '../react';

/** Bài đã rút, đã xóa từng giao cho em đang đăng nhập (người khác: rỗng). */
export const getGone = (ds: DataSource): Promise<GoneItem[]> => (ds.mode === 'demo' ? import('./demo').then((m) => m.demoGoneMine(ds)) : import('./supabase').then((m) => m.supabaseGoneMine()));

/** `fresh`: luôn hỏi lại máy chủ (em vừa mở một bài không còn). */
export function useGone(o: { on?: boolean; fresh?: boolean } = {}) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['gone'], queryFn: () => getGone(ds), enabled: o.on !== false, retry: false, ...(o.fresh ? { staleTime: 0, refetchOnMount: 'always' as const } : { staleTime: 15_000 }) });
}
