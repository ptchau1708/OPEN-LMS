/** Thống kê leo tháp, đấu 1–1, giải đấu trên Supabase: RPC arena_stats, arena_stats_student, tower_open (SQL 66). */
import type { ArenaClassStats, ArenaPupilStats, ArenaRange, ArenaStatsService } from '@openedu/contracts';
import { getSupabaseClient, type V2Client } from '../supabase/client';

interface PgError { message?: string; code?: string }
export function arenaStatsError(e: PgError): Error {
  const m = e.message ?? '';
  const need = e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(m);
  return Object.assign(
    new Error(need ? 'Cần chạy tệp SQL 66 trên Supabase để xem thống kê đấu trường. Thầy/cô nhờ quản trị trường chạy giúp.' : /[à-ỹ]/i.test(m) ? m : 'Chưa tải được thống kê đấu trường. Thầy/cô kiểm tra mạng rồi bấm Thử lại.'),
    { friendly: true, ...(need ? { code: 'need_sql' } : {}) },
  );
}

export class SupabaseArenaStatsService implements ArenaStatsService {
  constructor(private client?: V2Client) {}
  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const sb = this.client ?? (await getSupabaseClient());
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw arenaStatsError(error);
    return data as T;
  }
  classStats(classId: string, r: ArenaRange): Promise<ArenaClassStats> {
    return this.rpc('arena_stats', { p_class: classId, p_from: r.from ?? null, p_to: r.to ?? null });
  }
  pupilStats(studentId: string, r: ArenaRange): Promise<ArenaPupilStats> {
    return this.rpc('arena_stats_student', { p_student: studentId, p_from: r.from ?? null, p_to: r.to ?? null });
  }
  towerOpen(): Promise<{ best: number }> { return this.rpc('tower_open', {}); }
}
