/**
 * Đọc hiểu ở chế độ demo: bài đọc lưu trong kho localStorage của DemoDataSource (khóa `dochieu.*`).
 * Câu hỏi là câu thường của ngân hàng demo; bài đọc giữ danh sách câu theo thứ tự.
 */
import { cleanEvidence, cleanGuide, cleanOrganizer, organizerError, passageBlocks, passageError, uid, type DataSource, type DocHieuService, type Passage, type PassageEvidence, type PassageFilter, type PassageInput, type Profile } from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { readJson, writeJson, type KVStorage } from '../storage';
import { compressWorkImage } from '../workImage';

export const DK = { meta: 'dochieu.meta', passages: 'dochieu.passages' } as const;
const SEED_V = 5;
const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isStaff = (u: Profile) => u.role === 'teacher' || u.role === 'admin';

export class DemoDocHieuService implements DocHieuService {
  private seeded: Promise<void> | null = null;
  constructor(private ds: DataSource) {}

  private async kv(): Promise<{ s: KVStorage; now: Date }> {
    const { storage, now } = await (this.ds as DemoDataSource).schoolKv();
    if (!this.seeded) this.seeded = this.ensureSeed(storage, now()).catch((e) => { this.seeded = null; throw e; });
    await this.seeded;
    return { s: storage, now: now() };
  }
  private async ensureSeed(s: KVStorage, now: Date): Promise<void> {
    const base = readJson<{ seededAt?: string } | null>(s, 'meta', null)?.seededAt ?? '';
    const meta = readJson<{ v: number; base: string } | null>(s, DK.meta, null);
    if (meta && meta.v === SEED_V && meta.base === base) return;
    const { PASSAGE_SEED } = await import('../seed/items-dochieu');
    const iso = now.toISOString();
    writeJson(s, DK.passages, PASSAGE_SEED.map((p) => ({ ...p, createdAt: iso, updatedAt: iso })));
    writeJson(s, DK.meta, { v: SEED_V, base });
  }
  private all(s: KVStorage): Passage[] { return readJson<Passage[]>(s, DK.passages, []); }
  private async me(): Promise<Profile> {
    const u = await this.ds.getCurrentUser();
    if (!u) throw friendly('Em đăng nhập lại nhé.');
    return u;
  }
  private async staff(): Promise<Profile> {
    const u = await this.me();
    if (!isStaff(u)) throw friendly('Chỉ thầy/cô dùng được chức năng này.');
    return u;
  }
  private withPacks(s: KVStorage, p: Passage): Passage {
    const packs = readJson<{ itemIds: string[] }[]>(s, 'qpack.packs', []);
    return { ...clone(p), shared: !!p.shared, packs: packs.filter((k) => k.itemIds.some((id) => p.itemIds.includes(id))).length };
  }

  async list(f: PassageFilter = {}): Promise<Passage[]> {
    const me = await this.staff();
    const { s } = await this.kv();
    return this.all(s)
      .filter((p) => (me.role === 'admin' || p.shared || !p.createdBy || p.createdBy === me.id) && (!f.grade || p.grade === f.grade) && (!f.subject || p.subject === f.subject))
      .map((p) => this.withPacks(s, p))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }
  async get(id: string): Promise<Passage> {
    await this.staff();
    const { s } = await this.kv();
    const p = this.all(s).find((x) => x.id === id);
    if (!p) throw friendly('Không tìm thấy bài đọc này.');
    return this.withPacks(s, p);
  }
  async save(input: PassageInput): Promise<Passage> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const bad = passageError(input);
    if (bad) throw friendly(bad);
    const found = await this.ds.getItems(input.itemIds);
    if (found.length !== input.itemIds.length) throw friendly('Có câu hỏi không còn trong ngân hàng.');
    const list = this.all(s);
    const old = input.id ? list.find((x) => x.id === input.id) : undefined;
    if (input.id && !old) throw friendly('Không tìm thấy bài đọc này.');
    if (old && old.createdBy && old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô soạn bài đọc này mới sửa được.');
    const id = old?.id ?? uid('ps');
    const taken = list.find((x) => x.id !== id && x.itemIds.some((i) => input.itemIds.includes(i)));
    if (taken) throw friendly(`Có câu hỏi đã thuộc bài đọc “${taken.title}”. Mỗi câu chỉ thuộc một bài đọc.`);
    const iso = now.toISOString();
    const out: Passage = {
      id, title: input.title.trim(), genre: input.genre, body: input.body.replace(/\r\n?/g, '\n').trim(), subject: input.subject, grade: input.grade,
      topics: [...(input.topics ?? [])], itemIds: [...input.itemIds],
      ...(input.author?.trim() ? { author: input.author.trim() } : {}),
      ...(input.image ? { image: input.image } : {}),
      ...(input.glossary?.length ? { glossary: input.glossary.filter((g) => g.term.trim() && g.meaning.trim()).map((g) => ({ term: g.term.trim(), meaning: g.meaning.trim() })) } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(input.background?.trim() ? { background: input.background.replace(/\r/g, '').trim() } : {}),
      ...(input.warmup ? { warmup: true } : {}),
      createdBy: old?.createdBy ?? me.id, createdByName: old?.createdByName ?? me.name, createdAt: old?.createdAt ?? iso, updatedAt: iso, shared: !!old?.shared,
    };
    const ev = cleanEvidence({ ...out, evidence: input.evidence });
    if (Object.keys(ev).length) out.evidence = ev;
    // Đợt 2 (như SQL 35)
    if (input.simpleBody?.trim()) out.simpleBody = input.simpleBody.replace(/\r/g, '').trim();
    // Đợt 3 (như SQL 37): bản vừa
    if (input.midBody?.trim()) out.midBody = input.midBody.replace(/\r/g, '').trim();
    const guide = cleanGuide(input.guide, passageBlocks(out).length);
    if (guide) out.guide = guide;
    if (input.organizer) {
      const org = cleanOrganizer(input.organizer);
      if (!org) throw friendly(organizerError(input.organizer) ?? 'Sơ đồ ý chưa đủ.');
      out.organizer = org;
    }
    if (input.fluency) out.fluency = true;
    if (input.modelAudio && /^(mau\/|blob:|data:)/.test(input.modelAudio)) {
      out.modelAudio = input.modelAudio;
      // bản demo: giọng mẫu là bản ghi trong bộ nhớ trình duyệt (mất khi tải lại trang)
      if (!input.modelAudio.startsWith('mau/')) out.modelAudioUrl = input.modelAudio;
    }
    writeJson(s, DK.passages, [...list.filter((x) => x.id !== id), out]);
    return this.withPacks(s, out);
  }
  /** Bản demo: ảnh nén nhỏ (≤ 800 px) nhúng thẳng vào bài đọc (data:image/jpeg…). */
  async uploadImage(image: Blob): Promise<{ path: string; url: string }> {
    await this.staff();
    const { url } = await compressWorkImage(image, { maxSide: 800, quality: 0.75 });
    return { path: url, url };
  }
  async remove(id: string): Promise<void> {
    const me = await this.staff();
    const { s } = await this.kv();
    const old = this.all(s).find((x) => x.id === id);
    if (!old) return;
    if (old.createdBy && old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô soạn bài đọc này mới xoá được.');
    writeJson(s, DK.passages, this.all(s).filter((x) => x.id !== id));
  }
  async forItems(itemIds: string[]): Promise<Passage[]> {
    await this.me();
    const { s } = await this.kv();
    const want = new Set(itemIds);
    return this.all(s).filter((p) => p.itemIds.some((i) => want.has(i))).map((p) => {
      const { createdBy: _c, note: _n, evidence, ...rest } = clone(p);
      void _c; void _n;
      // HS đang làm bài: chỉ số đoạn của bằng chứng (câu trích lộ câu trả lời) — như passages_for_items (SQL 34)
      const blocks = Object.entries(evidence ?? {}).filter(([, e]) => e.blocks?.length).map(([k, e]) => [k, { blocks: [...e.blocks] }] as const);
      return { ...rest, ...(blocks.length ? { evidence: Object.fromEntries(blocks) } : {}) } as Passage;
    });
  }
  /** Bài đọc đầy đủ theo id (luyện đọc to demo đếm tiếng, kiểm tra bài có bật đọc to). */
  async fullPassage(id: string): Promise<Passage | undefined> {
    const { s } = await this.kv();
    const p = this.all(s).find((x) => x.id === id);
    return p ? clone(p) : undefined;
  }
  /** Bằng chứng đầy đủ (đoạn + câu trích) của các câu — gói câu hỏi demo dùng khi em được xem đáp án. */
  async evidenceFor(itemIds: string[]): Promise<Record<string, PassageEvidence>> {
    const { s } = await this.kv();
    const want = new Set(itemIds);
    const out: Record<string, PassageEvidence> = {};
    for (const p of this.all(s)) for (const [k, e] of Object.entries(p.evidence ?? {})) if (want.has(k)) out[k] = clone(e);
    return out;
  }
}
