/** Trang quản trị — Supabase (SQL 47: 20261227000001_v2_trang_quan_tri.sql). */
import type { AdminErrorRow, AdminLogRow, AdminOverview, ContentImpact, ContentKind, ContentPage, ContentPatch, ContentQuery, Site, SiteKey, SiteSource } from '@openedu/contracts';
import { getSupabaseClient, type V2Client } from '../supabase/client';
import { NEED_SQL47, NEED_SQL52 } from './need';

interface PgError { message: string; code?: string }
const missing = (e: PgError) => e.code === 'PGRST202' || e.code === '42883';
const AGAIN = 'Chưa làm được. Thầy/cô thử lại nhé.';

export class SupabaseSiteSource implements SiteSource {
  private clientP: Promise<V2Client>;
  constructor(client?: V2Client) { this.clientP = client ? Promise.resolve(client) : getSupabaseClient(); }

  private async call<T>(fn: string, args: Record<string, unknown> = {}, vi = AGAIN): Promise<T> {
    const { data, error } = await (await this.clientP).rpc(fn, args);
    if (!error) return data as T;
    if (missing(error)) throw new Error(NEED_SQL47);
    throw new Error(error.message && /[À-ỹ]/.test(error.message) ? error.message : vi);
  }

  async get(): Promise<Site> {
    const { data, error } = await (await this.clientP).rpc('site_info', {});
    // CSDL chưa có SQL 47: giao diện như bản gốc.
    if (error && missing(error)) return {};
    if (error) throw new Error('Chưa đọc được phần giao diện.');
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Site) : {};
  }
  async save<K extends SiteKey>(key: K, value: Site[K] | null): Promise<void> {
    try { await this.call('admin_site_save', { p_key: key, p_value: value ?? null }); }
    // CSDL chưa có SQL 52 thì chưa biết ba phần mẫu dùng chung.
    catch (e) { throw (key === 'behaviors' || key === 'parentTpl' || key === 'comments') && /Không có phần cài đặt/.test((e as Error).message) ? new Error(NEED_SQL52) : e; }
  }
  overview(): Promise<AdminOverview> { return this.call('admin_overview', {}, 'Chưa tải được tổng quan.'); }
  content(q: ContentQuery): Promise<ContentPage> {
    return this.call('admin_content', { p_kind: q.kind, p_q: q.q ?? '', p_owner: q.owner || null, p_class: q.classId || null, p_grade: q.grade ?? null, p_offset: q.offset ?? 0, p_limit: q.limit ?? 30 }, 'Chưa tải được danh sách.');
  }
  saveContent(kind: ContentKind, ids: string[], patch: ContentPatch): Promise<number> { return this.call('admin_content_save', { p_kind: kind, p_ids: ids, p_patch: patch }); }
  impact(kind: ContentKind, ids: string[]): Promise<ContentImpact> { return this.call('admin_content_impact', { p_kind: kind, p_ids: ids }); }
  removeContent(kind: ContentKind, ids: string[]): Promise<number> { return this.call('admin_content_delete', { p_kind: kind, p_ids: ids }); }
  log(f: { trash?: boolean; before?: number; limit?: number }): Promise<AdminLogRow[]> { return this.call('admin_log_list', { p_trash: !!f.trash, p_before: f.before ?? null, p_limit: f.limit ?? 40 }, 'Chưa tải được nhật ký.'); }
  undo(id: number): Promise<string> { return this.call('admin_undo', { p_id: id }); }
  purge(ids: number[]): Promise<number> { return this.call('admin_trash_purge', { p_ids: ids }); }
  errors(): Promise<AdminErrorRow[]> { return this.call('admin_errors', {}, 'Chưa tải được danh sách lỗi.'); }
  async clearErrors(): Promise<void> { await this.call('admin_errors_clear'); }
  async setRole(userId: string, role: 'teacher' | 'admin'): Promise<void> { await this.call('admin_set_role', { p_user: userId, p_role: role }); }
}
