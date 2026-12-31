import { useQuery } from '@tanstack/react-query';
import type { GuardRef, GuardService, GuardSettings } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getGuardService } from './service';

export const guardKeys = {
  one: (r?: GuardRef | null) => ['guard', r?.work, r?.id] as const,
  report: (r?: GuardRef | null) => ['guard', 'report', r?.work, r?.id] as const,
};
export function useGuardService(): GuardService {
  return getGuardService(useDataSource());
}
/** Em mở bài: bài này có bật chế độ phòng thi không. Không hỏi được máy chủ thì vẫn cho em làm. */
export function useGuardOf(ref: GuardRef | null): { pending: boolean; guard: GuardSettings | null; done: boolean } {
  const s = useGuardService();
  const q = useQuery({ queryKey: guardKeys.one(ref), queryFn: () => s.state(ref!), enabled: !!ref, retry: 1, staleTime: 30_000 });
  return { pending: !!ref && q.isPending, guard: q.data?.settings ?? null, done: !!q.data?.done };
}
/** Thầy/cô: các lần rời bài theo từng em. */
export function useGuardReport(ref: GuardRef | null, opts: { live?: boolean } = {}) {
  const s = useGuardService();
  return useQuery({ queryKey: guardKeys.report(ref), queryFn: () => s.report(ref!), enabled: !!ref, ...(opts.live ? { refetchInterval: 30_000 } : { staleTime: 15_000 }) });
}
