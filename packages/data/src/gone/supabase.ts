/** Bài đã rút, đã xóa của em trên Supabase: RPC given_gone_mine (SQL 63). Chưa chạy SQL 63: coi như không có bài nào. */
import type { GoneItem } from '@openedu/contracts';
import { getSupabaseClient, type V2Client } from '../supabase/client';

export async function supabaseGoneMine(client?: V2Client): Promise<GoneItem[]> {
  const sb = client ?? (await getSupabaseClient());
  const { data, error } = await sb.rpc('given_gone_mine');
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return [];
    throw new Error(error.message);
  }
  return (data as GoneItem[] | null) ?? [];
}
