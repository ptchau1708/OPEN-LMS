/** Chia sẻ ngân hàng — Supabase (SQL 45: 20261226000001_v2_chia_se_cau_hoi.sql). */
import type { BankAuthor, BankKind, BankShareResult, BankSource, BankUsage } from '@openedu/contracts';
import { getSupabaseClient, type V2Client } from '../supabase/client';

export const NEED_SQL45 = 'Chia sẻ câu hỏi cần chạy tệp SQL 45 (20261226000001_v2_chia_se_cau_hoi.sql) trên Supabase trước. Thầy/cô nhờ quản trị chạy giúp nhé.';
/** Máy chủ nhận tối đa 2000 mục mỗi lần. */
const MAX = 2000;
interface PgError { message: string; code?: string }
const missing = (e: PgError) => e.code === 'PGRST202' || e.code === '42883';
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

export class SupabaseBankSource implements BankSource {
  private clientP: Promise<V2Client>;
  constructor(client?: V2Client) { this.clientP = client ? Promise.resolve(client) : getSupabaseClient(); }

  private async call(fn: string, args: Record<string, unknown>, vi: string): Promise<unknown> {
    const { data, error } = await (await this.clientP).rpc(fn, args);
    if (!error) return data;
    if (missing(error)) throw Object.assign(new Error(NEED_SQL45), { friendly: true, needSql: 45 });
    throw Object.assign(new Error(error.message && /[À-ỹ]/.test(error.message) ? error.message : vi), { friendly: true });
  }

  async share(kind: BankKind, ids: string[], on: boolean): Promise<BankShareResult> {
    const out: BankShareResult = { done: [], denied: [], viaPack: [] };
    const uniq = [...new Set(ids)];
    for (let i = 0; i < uniq.length; i += MAX) {
      const r = ((await this.call('bank_share', { p_kind: kind, p_ids: uniq.slice(i, i + MAX), p_on: on }, on ? 'Chưa chia sẻ được. Thầy/cô thử lại nhé.' : 'Chưa thôi chia sẻ được. Thầy/cô thử lại nhé.')) ?? {}) as Record<string, unknown>;
      out.done.push(...strs(r.done));
      out.denied.push(...strs(r.denied));
      out.viaPack.push(...strs(r.viaPack));
    }
    return out;
  }

  /** Chưa chạy SQL 45: không có tên (danh sách vẫn dùng được). */
  async authors(): Promise<BankAuthor[]> {
    const { data, error } = await (await this.clientP).rpc('bank_authors', {});
    if (error && missing(error)) return [];
    if (error) throw Object.assign(new Error('Chưa tải được tên người soạn.'), { friendly: true });
    return (Array.isArray(data) ? (data as { id?: unknown; name?: unknown }[]) : []).map((r) => ({ id: String(r.id), name: String(r.name ?? '') }));
  }

  async usage(kind: BankKind, ids: string[]): Promise<BankUsage> {
    const uniq = [...new Set(ids)];
    let uses = 0;
    const teachers = new Set<string>();
    for (let i = 0; i < uniq.length; i += MAX) {
      const { data, error } = await (await this.clientP).rpc('bank_usage', { p_kind: kind, p_ids: uniq.slice(i, i + MAX) });
      if (error && missing(error)) return { uses: 0, teachers: [] };
      if (error) throw Object.assign(new Error('Chưa kiểm tra được ai đang dùng.'), { friendly: true });
      const r = (data ?? {}) as Record<string, unknown>;
      uses += Number(r.uses ?? 0) || 0;
      for (const t of strs(r.teachers)) teachers.add(t);
    }
    return { uses, teachers: [...teachers].sort((a, b) => a.localeCompare(b, 'vi')) };
  }
}
