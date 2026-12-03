import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrphanFile } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getSubmissionStore } from './service';

export const luutruKeys = {
  all: ['luutru'] as const,
  info: (ids: string[]) => ['luutru', 'info', [...ids].sort().join(',')] as const,
  usage: ['luutru', 'usage'] as const,
  orphans: ['luutru', 'orphans'] as const,
};

export function useSubmissionStore() {
  const ds = useDataSource();
  return useMemo(() => getSubmissionStore(ds), [ds]);
}

/** Dung lượng ảnh từng bài nộp. */
export function useSubmissionFileInfo(ids: string[], enabled = true) {
  const s = useSubmissionStore();
  return useQuery({ queryKey: luutruKeys.info(ids), queryFn: () => s.fileInfo(ids), enabled: enabled && ids.length > 0, staleTime: 60_000 });
}

function useAfterChange() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['submissions'] });
    void qc.invalidateQueries({ queryKey: ['submission'] });
    void qc.invalidateQueries({ queryKey: ['studentWork'] });
    void qc.invalidateQueries({ queryKey: ['studentProfile'] });
    void qc.invalidateQueries({ queryKey: luutruKeys.all });
  };
}

/** Xoá ảnh bài làm (giữ mức, điểm, nhận xét). */
export function useClearSubmissionFiles() {
  const s = useSubmissionStore();
  const done = useAfterChange();
  return useMutation({ mutationFn: (ids: string[]) => s.clearFiles(ids), onSuccess: done });
}

/** Xoá hẳn bài nộp. */
export function useRemoveSubmissions() {
  const s = useSubmissionStore();
  const done = useAfterChange();
  return useMutation({ mutationFn: (ids: string[]) => s.remove(ids), onSuccess: done });
}

export function useStorageUsage(enabled = true) {
  const s = useSubmissionStore();
  return useQuery({ queryKey: luutruKeys.usage, queryFn: () => s.usage(), enabled });
}

export function useOrphanFiles(enabled: boolean) {
  const s = useSubmissionStore();
  return useQuery({ queryKey: luutruKeys.orphans, queryFn: () => s.orphans(500), enabled });
}

export function useRemoveOrphans() {
  const s = useSubmissionStore();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (f: OrphanFile[]) => s.removeOrphans(f), onSuccess: () => void qc.invalidateQueries({ queryKey: luutruKeys.all }) });
}
