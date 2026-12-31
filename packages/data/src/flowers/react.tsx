import { useQuery } from '@tanstack/react-query';
import type { DataSource, FlowerRange, FlowerService } from '@openedu/contracts';
import { useDataSource } from '../react';

const services = new WeakMap<DataSource, Promise<FlowerService>>();
/** Dịch vụ thống kê bông hoa, tải khi mở trang. */
export function getFlowerService(ds: DataSource): Promise<FlowerService> {
  let p = services.get(ds);
  if (!p) {
    p = (ds.mode === 'demo' ? import('./demo').then((m): FlowerService => new m.DemoFlowerService(ds)) : import('./supabase').then((m): FlowerService => new m.SupabaseFlowerService())).catch((e) => { services.delete(ds); throw e; });
    services.set(ds, p);
  }
  return p;
}
const needSql = (e: unknown) => (e as { code?: string } | null)?.code === 'need_sql';
const opts = { staleTime: 15_000, retry: (n: number, e: unknown) => n < 1 && !needSql(e) };

export function useFlowerStats(classId: string | undefined, r: FlowerRange) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['bong-hoa', 'lop', classId, r.from ?? '', r.to ?? ''], queryFn: async () => (await getFlowerService(ds)).stats(classId!, r), enabled: !!classId, ...opts });
}
export function useFlowerLog(classId: string | undefined, userId: string | undefined, r: FlowerRange) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['bong-hoa', 'em', classId, userId, r.from ?? '', r.to ?? ''], queryFn: async () => (await getFlowerService(ds)).log(classId!, { ...r, userId: userId! }), enabled: !!classId && !!userId, ...opts });
}
