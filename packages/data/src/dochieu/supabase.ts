/**
 * Đọc hiểu trên Supabase: RPC passage_* (migration 20261204000001_v2_doc_hieu.sql).
 * Bài đọc không có đáp án nên HS lấy được qua passages_for_items.
 * Ảnh minh hoạ + giọng đọc mẫu nằm trong kho riêng tư doc-to → app tạo link xem có hạn khi tải bài đọc.
 */
import {
  cleanEvidence, cleanGuide, cleanOrganizer, isPassageImagePath, passageBlocks, PASSAGE_IMAGE_PREFIX, type DataSource, type DocHieuService, type Passage, type PassageEvidence, type PassageFilter,
  type PassageInput, type ReadingGuide, type TextOrganizer,
} from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';
import { compressWorkImage } from '../workImage';

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;

function err(e: unknown, fallback: string): Error {
  const m = (e as { message?: string } | null)?.message;
  return Object.assign(new Error(m && /[à-ỹ]/i.test(m) ? m : fallback), { friendly: true });
}

/** { id câu: { blocks, quote? } } từ JSON (SQL 34). */
export function evidenceOf(v: Row): Record<string, PassageEvidence> {
  const out: Record<string, PassageEvidence> = {};
  for (const [k, e] of Object.entries(v ?? {})) {
    const x = (e ?? {}) as Row;
    const blocks = (Array.isArray(x.blocks) ? x.blocks : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const quote = typeof x.quote === 'string' && x.quote.trim() ? x.quote.trim() : '';
    if (blocks.length || quote) out[k] = { blocks, ...(quote ? { quote } : {}) };
  }
  return out;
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
    ...(r.background ? { background: String(r.background) } : {}),
    ...(r.warmup === true ? { warmup: true } : {}),
    ...(r.evidence && typeof r.evidence === 'object' && Object.keys(r.evidence).length ? { evidence: evidenceOf(r.evidence as Row) } : {}),
    ...(typeof r.simpleBody === 'string' && r.simpleBody.trim() ? { simpleBody: r.simpleBody } : {}),
    ...(typeof r.midBody === 'string' && r.midBody.trim() ? { midBody: r.midBody } : {}),
    ...(r.guide && typeof r.guide === 'object' && Object.keys(r.guide).length ? { guide: r.guide as ReadingGuide } : {}),
    ...(r.organizer && typeof r.organizer === 'object' ? { organizer: r.organizer as TextOrganizer } : {}),
    ...(r.fluency === true ? { fluency: true } : {}),
    ...(typeof r.modelAudio === 'string' && r.modelAudio ? { modelAudio: r.modelAudio } : {}),
    ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}), ...(r.createdByName ? { createdByName: String(r.createdByName) } : {}),
    ...(r.createdAt ? { createdAt: String(r.createdAt) } : {}), ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
    ...(r.packs !== undefined ? { packs: num(r.packs) } : {}),
    ...(typeof r.shared === 'boolean' ? { shared: r.shared } : {}),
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
  /** Giọng đọc mẫu + ảnh minh hoạ: tạo link có hạn (kho riêng tư doc-to). Lỗi → bỏ qua (vẫn đọc bài được). */
  private async signAudio(list: Passage[]): Promise<Passage[]> {
    const img = (p: Passage) => (isPassageImagePath(p.image) ? p.image : undefined);
    const paths = [...new Set(list.flatMap((p) => [p.modelAudio, img(p)]).filter((x): x is string => !!x))];
    if (!paths.length) return list;
    try {
      const sb = await getSupabaseClient();
      const { data } = await sb.storage.from('doc-to').createSignedUrls(paths, 6 * 3600);
      const url = new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
      return list.map((p) => {
        const a = p.modelAudio ? url.get(p.modelAudio) : undefined;
        const i = img(p) ? url.get(img(p)!) : undefined;
        return a || i ? { ...p, ...(a ? { modelAudioUrl: a } : {}), ...(i ? { imageUrl: i } : {}) } : p;
      });
    } catch {
      return list;
    }
  }
  async uploadImage(image: Blob): Promise<{ path: string; url: string }> {
    const blob = (await compressWorkImage(image, { maxSide: 1280 })).blob ?? image;
    const sb = await getSupabaseClient();
    const { data: s } = await sb.auth.getSession();
    const uid = s.session?.user.id;
    if (!uid) throw Object.assign(new Error('Thầy/cô đăng nhập lại nhé.'), { friendly: true });
    const path = `${PASSAGE_IMAGE_PREFIX}${uid}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await sb.storage.from('doc-to').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) {
      const m = error.message ?? '';
      throw Object.assign(new Error(/mime|not allowed|bucket not found|row-level security|violates/i.test(m)
        ? 'Tải ảnh lên kho cần chạy SQL 37 (37_doc-hieu-dot-3.sql) trong Supabase.' : 'Chưa tải được ảnh lên. Thầy/cô thử lại nhé.'), { friendly: true, needSql: 37 });
    }
    const { data } = await sb.storage.from('doc-to').createSignedUrl(path, 6 * 3600);
    return { path, url: data?.signedUrl ?? '' };
  }
  async list(f: PassageFilter = {}): Promise<Passage[]> {
    const rows = await this.rpc<Row[]>('passage_list', { p_grade: f.grade ?? null, p_subject: f.subject ?? null }, 'Chưa tải được danh sách bài đọc.');
    return this.signAudio((rows ?? []).map(fromPassageJson));
  }
  async get(id: string): Promise<Passage> {
    return (await this.signAudio([fromPassageJson(await this.rpc<Row>('passage_get', { p_id: id }, 'Chưa tải được bài đọc.'))]))[0]!;
  }
  async save(p: PassageInput): Promise<Passage> {
    const r = await this.rpc<Row>('passage_save', { p }, 'Chưa lưu được bài đọc.');
    // Chưa chạy SQL 34: hàm cũ lưu bài đọc nhưng bỏ qua Em cần biết / khởi động / bằng chứng — báo để thầy/cô biết.
    const lost = (p.background?.trim() && !r.background) || (p.warmup && r.warmup !== true)
      || (Object.keys(cleanEvidence({ body: p.body, genre: p.genre, itemIds: p.itemIds, evidence: p.evidence })).length && !r.evidence);
    if (lost) throw Object.assign(new Error('Đã lưu bài đọc, nhưng phần "Em cần biết", khởi động từ ngữ và bằng chứng cần chạy SQL 34 (34_doc-hieu-ho-tro-doc.sql) trong Supabase.'), { friendly: true });
    // Chưa chạy SQL 35: bản dễ, hướng dẫn đọc, sơ đồ ý, luyện đọc to bị bỏ qua.
    const nb = passageBlocks(p).length;
    const lost2 = (p.simpleBody?.trim() && !r.simpleBody) || (p.fluency && r.fluency !== true) || (cleanGuide(p.guide, nb) && !r.guide)
      || (cleanOrganizer(p.organizer) && !r.organizer);
    if (lost2) throw Object.assign(new Error('Đã lưu bài đọc, nhưng bản dễ, hướng dẫn đọc, sơ đồ ý và luyện đọc to cần chạy SQL 35 (35_doc-hieu-dot-2.sql) trong Supabase.'), { friendly: true });
    // Chưa chạy SQL 37: bản vừa (bài đọc ba mức) bị bỏ qua.
    if (p.midBody?.trim() && !r.midBody) throw Object.assign(new Error('Đã lưu bài đọc, nhưng bản vừa (bài đọc ba mức) cần chạy SQL 37 (37_doc-hieu-dot-3.sql) trong Supabase.'), { friendly: true });
    return (await this.signAudio([fromPassageJson(r)]))[0]!;
  }
  async remove(id: string): Promise<void> {
    await this.rpc('passage_delete', { p_id: id }, 'Chưa xoá được bài đọc.');
  }
  async forItems(itemIds: string[]): Promise<Passage[]> {
    if (!itemIds.length) return [];
    const rows = await this.rpc<Row[]>('passages_for_items', { p_ids: itemIds }, 'Chưa tải được bài đọc.');
    return this.signAudio((rows ?? []).map(fromPassageJson));
  }
}
