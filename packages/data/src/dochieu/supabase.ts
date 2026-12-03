/**
 * Đọc hiểu trên Supabase: RPC passage_* (migration 20261204000001_v2_doc_hieu.sql).
 * Bài đọc không có đáp án nên HS lấy được qua passages_for_items.
 */
import type { DataSource, DocHieuService, Passage, PassageFilter, PassageInput } from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;

function err(e: unknown, fallback: string): Error {
  const m = (e as { message?: string } | null)?.message;
  return Object.assign(new Error(m && /[à-ỹ]/i.test(m) ? m : fallback), { friendly: true });
}

export function fromPassageJson(r: Row): Passage {
  return {
    id: String(r.id), title: String(r.title ?? ''), genre: (r.genre as Passage['genre']) ?? 'van-xuoi', body: String(r.body ?? ''),
    subject: (r.subject as Passage['subject']) ?? 'tieng-viet', grade: num(r.grade) as Passage['grade'],
    topics: ((r.topics ?? []) as unknown[]).map(String), itemIds: ((r.itemIds ?? []) as unknown[]).map(String),
    ...(r.author ? { author: String(r.author) } : {}),
    ...(r.image ? { image: String(r.image) } : {}),
    ...(Array.isArray(r.glossary) && r.glossary.length ? { glossary: (r.glossary as Row[]).map((g) => ({ term: String(g.term ?? ''), meaning: String(g.meaning ?? '') })) } : {}),
    ...(r.note ? { note: String(r.note) } : {}),
    ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}), ...(r.createdByName ? { createdByName: String(r.createdByName) } : {}),
    ...(r.createdAt ? { createdAt: String(r.createdAt) } : {}), ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
    ...(r.packs !== undefined ? { packs: num(r.packs) } : {}),
  };
}

export class SupabaseDocHieuService implements DocHieuService {
  constructor(private ds: DataSource) {}
  private async rpc<T>(fn: string, args: Row, fallback: string): Promise<T> {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw err(error, fallback);
    return data as T;
  }
  async list(f: PassageFilter = {}): Promise<Passage[]> {
    const rows = await this.rpc<Row[]>('passage_list', { p_grade: f.grade ?? null, p_subject: f.subject ?? null }, 'Chưa tải được danh sách bài đọc.');
    return (rows ?? []).map(fromPassageJson);
  }
  async get(id: string): Promise<Passage> {
    return fromPassageJson(await this.rpc<Row>('passage_get', { p_id: id }, 'Chưa tải được bài đọc.'));
  }
  async save(p: PassageInput): Promise<Passage> {
    return fromPassageJson(await this.rpc<Row>('passage_save', { p }, 'Chưa lưu được bài đọc.'));
  }
  async remove(id: string): Promise<void> {
    await this.rpc('passage_delete', { p_id: id }, 'Chưa xoá được bài đọc.');
  }
  async forItems(itemIds: string[]): Promise<Passage[]> {
    if (!itemIds.length) return [];
    const rows = await this.rpc<Row[]>('passages_for_items', { p_ids: itemIds }, 'Chưa tải được bài đọc.');
    return (rows ?? []).map(fromPassageJson);
  }
}
