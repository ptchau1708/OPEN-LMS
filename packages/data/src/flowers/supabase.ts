/** Thống kê bông hoa trên Supabase: RPC flower_stats, flower_log (SQL 62). */
import type { FlowerLog, FlowerRange, FlowerRow, FlowerService, FlowerStudent } from '@openedu/contracts';
import { getSupabaseClient, type V2Client } from '../supabase/client';

interface PgError { message?: string; code?: string }
export function flowerError(e: PgError): Error {
  const m = e.message ?? '';
  const need = e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(m);
  return Object.assign(new Error(need ? 'Cần chạy tệp SQL 62 trên Supabase để xem thống kê bông hoa. Thầy/cô nhờ quản trị trường chạy giúp.' : /[à-ỹ]/i.test(m) ? m : 'Chưa tải được thống kê bông hoa. Thầy/cô kiểm tra mạng rồi thử lại.'), { friendly: true, ...(need ? { code: 'need_sql' } : {}) });
}

export class SupabaseFlowerService implements FlowerService {
  constructor(private client?: V2Client) {}
  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const sb = this.client ?? (await getSupabaseClient());
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw flowerError(error);
    return data as T;
  }
  async stats(classId: string, r: FlowerRange): Promise<FlowerStudent[]> {
    return (await this.rpc<FlowerStudent[] | null>('flower_stats', { p_class: classId, p_from: r.from ?? null, p_to: r.to ?? null })) ?? [];
  }
  async log(classId: string, o: FlowerRange & { userId?: string }): Promise<FlowerLog> {
    const x = await this.rpc<{ rows?: FlowerRow[]; more?: boolean } | null>('flower_log', { p_class: classId, p_user: o.userId ?? null, p_from: o.from ?? null, p_to: o.to ?? null });
    return { rows: x?.rows ?? [], more: !!x?.more };
  }
}
