/** Hook thống kê leo tháp, đấu 1–1, giải đấu (khóa bắt đầu bằng 'arena' như các hook Đấu trường khác). */
import { useQuery } from '@tanstack/react-query';
import type { ArenaRange, ArenaStatsService, DataSource } from '@openedu/contracts';
import { useDataSource } from '../react';

const services = new WeakMap<DataSource, Promise<ArenaStatsService>>();
/** Dịch vụ thống kê, tải khi cần. */
export function getArenaStatsService(ds: DataSource): Promise<ArenaStatsService> {
  let p = services.get(ds);
  if (!p) {
    p = (ds.mode === 'demo' ? import('./statsDemo').then((m): ArenaStatsService => new m.DemoArenaStatsService(ds)) : import('./statsSupabase').then((m): ArenaStatsService => new m.SupabaseArenaStatsService()))
      .catch((e) => { services.delete(ds); throw e; });
    services.set(ds, p);
  }
  return p;
}
const needSql = (e: unknown) => (e as { code?: string } | null)?.code === 'need_sql';
const opts = { staleTime: 15_000, retry: (n: number, e: unknown) => n < 1 && !needSql(e) };

export function useArenaStats(classId: string | undefined, r: ArenaRange) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['arena', 'thong-ke', classId, r.from ?? '', r.to ?? ''], queryFn: async () => (await getArenaStatsService(ds)).classStats(classId!, r), enabled: !!classId, ...opts });
}
export function useArenaPupil(studentId: string | undefined, r: ArenaRange) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['arena', 'thong-ke-em', studentId, r.from ?? '', r.to ?? ''], queryFn: async () => (await getArenaStatsService(ds)).pupilStats(studentId!, r), enabled: !!studentId, ...opts });
}
