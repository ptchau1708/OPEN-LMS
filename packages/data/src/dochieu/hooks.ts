import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocHieuService, PassageFilter, PassageInput } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getDocHieuService } from './service';

export const dochieuKeys = {
  all: ['dochieu'] as const,
  list: (f?: PassageFilter) => ['dochieu', 'list', f ?? {}] as const,
  one: (id?: string) => ['dochieu', 'one', id] as const,
  forItems: (ids: string[]) => ['dochieu', 'for', [...ids].sort().join(',')] as const,
};

export function useDocHieuService(): DocHieuService {
  return getDocHieuService(useDataSource());
}
/** GV: danh sách bài đọc. */
export function usePassages(f?: PassageFilter, opts: { enabled?: boolean } = {}) {
  const s = useDocHieuService();
  return useQuery({ queryKey: dochieuKeys.list(f), queryFn: () => s.list(f), enabled: opts.enabled ?? true });
}
export function usePassage(id?: string) {
  const s = useDocHieuService();
  return useQuery({ queryKey: dochieuKeys.one(id), queryFn: () => s.get(id as string), enabled: !!id });
}
export function useSavePassage() {
  const s = useDocHieuService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (p: PassageInput) => s.save(p), onSuccess: () => qc.invalidateQueries({ queryKey: dochieuKeys.all }) });
}
export function useDeletePassage() {
  const s = useDocHieuService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => s.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: dochieuKeys.all }) });
}
/** Bài đọc của các câu (HS + GV). Không có câu nào → không gọi. */
export function usePassagesForItems(ids: string[]) {
  const s = useDocHieuService();
  return useQuery({ queryKey: dochieuKeys.forItems(ids), queryFn: () => s.forItems(ids), enabled: ids.length > 0, staleTime: 5 * 60_000 });
}
/** GV: tải ảnh minh hoạ cho bài đọc (nén, lưu kho doc-to — SQL 37) → { path, url }. */
export function useUploadPassageImage() {
  const s = useDocHieuService();
  return useMutation({ mutationFn: (image: Blob) => s.uploadImage(image) });
}
