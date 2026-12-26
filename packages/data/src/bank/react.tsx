/** Hook chia sẻ câu hỏi, gói câu, bài đọc (khóa bắt đầu bằng 'bank'). */
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BankAuthor, BankKind } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getBankSource } from './source';

/** Tên thầy cô có câu trong ngân hàng mình thấy được. */
export function useBankAuthors(opts: { enabled?: boolean } = {}): { list: BankAuthor[]; nameOf: (id: string | null | undefined) => string | undefined } {
  const ds = useDataSource();
  const q = useQuery({ queryKey: ['bank', 'authors'], queryFn: async () => (await getBankSource(ds)).authors(), enabled: opts.enabled ?? true, staleTime: 5 * 60_000 });
  return useMemo(() => {
    const list = q.data ?? [];
    const by = new Map(list.map((a) => [a.id, a.name]));
    return { list, nameOf: (id) => (id ? by.get(id) : undefined) };
  }, [q.data]);
}

/** Chia sẻ / thôi chia sẻ. Lỗi giữa chừng vẫn có thể đã đổi một phần: luôn đọc lại. */
export function useShareBank() {
  const ds = useDataSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { kind: BankKind; ids: string[]; on: boolean }) => (await getBankSource(ds)).share(x.kind, x.ids, x.on),
    onSettled: () => { for (const k of ['items', 'itemsByIds', 'qpack', 'dochieu', 'bank']) void qc.invalidateQueries({ queryKey: [k] }); },
  });
}

/** Thầy cô khác đang dùng phần này ở mấy chỗ. */
export function useBankUsage(kind: BankKind, ids: string[], opts: { enabled?: boolean } = {}) {
  const ds = useDataSource();
  return useQuery({
    queryKey: ['bank', 'usage', kind, [...ids].sort().join(',')], queryFn: async () => (await getBankSource(ds)).usage(kind, ids),
    enabled: (opts.enabled ?? true) && ids.length > 0, staleTime: 30_000,
  });
}
