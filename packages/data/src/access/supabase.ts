/** Phân quyền — Supabase (SQL 44: 20261225000002_v2_phan_quyen.sql). */
import type { AccessBoard, AccessGroup, AccessSource } from '@openedu/contracts';
import { getSupabaseClient, type V2Client } from '../supabase/client';

export const NEED_SQL44 = 'Phần phân quyền cần chạy tệp SQL 44 (20261225000002_v2_phan_quyen.sql) trên Supabase trước.';
interface PgError { message: string; code?: string }
const missing = (e: PgError) => e.code === 'PGRST202' || e.code === '42883';

export class SupabaseAccessSource implements AccessSource {
  private clientP: Promise<V2Client>;
  constructor(client?: V2Client) { this.clientP = client ? Promise.resolve(client) : getSupabaseClient(); }

  private async call<T>(fn: string, args: Record<string, unknown>, vi: string): Promise<T> {
    const { data, error } = await (await this.clientP).rpc(fn, args);
    if (!error) return data as T;
    if (missing(error)) throw new Error(NEED_SQL44);
    throw new Error(error.message && /[À-ỹ]/.test(error.message) ? error.message : vi);
  }

  async myOff(): Promise<string[]> {
    const { data, error } = await (await this.clientP).rpc('my_access', {});
    // CSDL chưa có SQL 44: mọi thứ mở như trước.
    if (error && missing(error)) return [];
    if (error) throw new Error('Chưa đọc được phần phân quyền.');
    const off = (data as { off?: unknown } | null)?.off;
    return Array.isArray(off) ? off.map(String) : [];
  }
  async board(classId: string | null): Promise<AccessBoard> {
    const r = await this.call<Partial<AccessBoard> & { apps?: (AccessBoard['apps'][number] & { owner?: string | null })[] }>('access_board', { p_class: classId }, 'Chưa tải được phần phân quyền.');
    return {
      full: !!r.full, rules: r.rules ?? [], mine: r.mine ?? [],
      apps: (r.apps ?? []).map((a) => ({ id: a.id, name: a.name, description: a.description ?? '', scope: a.scope, ...(a.owner ? { owner: a.owner } : {}) })),
    };
  }
  async switchAll(g: AccessGroup, key: string, allow: boolean): Promise<void> {
    await this.call('access_switch', { p_who: g.who, p_class: g.who === 'lop' ? g.classId : null, p_key: key, p_allow: allow }, 'Chưa lưu được. Thầy/cô thử lại nhé.');
  }
  async pick(g: AccessGroup, key: string, allowed: string[]): Promise<void> {
    await this.call('access_pick', { p_who: g.who, p_class: g.who === 'lop' ? g.classId : null, p_key: key, p_allowed: allowed }, 'Chưa lưu được. Thầy/cô thử lại nhé.');
  }
}
