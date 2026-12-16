/**
 * Luyện đọc to + ghi chép đọc — bản demo: số liệu trong localStorage (như SQL 35), bản ghi âm chỉ giữ trong bộ nhớ
 * trình duyệt (tải lại trang là mất — bản demo không lưu giọng nói).
 */
import {
  cleanAssignmentReading, cleanPeerNote, cleanPeerRating, cleanReadingChoice, cleanVersion, FLUENCY_KEEP_AUDIO, fluencyRate, fluencyTooFast, partnersOf, passageText,
  resolveReading, THEO_BAI, type AssignmentReading, type MyReading, type PeerReview, passageWords, uid, type DataSource, type FluencyGrade, type FluencyInput, type FluencyRead, type Passage,
  type Profile, type ReadingNote, type ReadingNoteInput, type ReadingPracticeService, type ReadingReport,
} from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { getDocHieuService } from '../dochieu/service';
import { readJson, writeJson, type KVStorage } from '../storage';

const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });
const isStaff = (u: Profile) => u.role === 'teacher' || u.role === 'admin';
const RK = { reads: 'reading.reads', notes: 'reading.notes', meta: 'reading.meta', plans: 'reading.plans' } as const;
const READ_SEED_V = 3;
/** Bản ghi trong bộ nhớ: id lần đọc → link blob. */
const AUDIO = new Map<string, string>();
/** Mới nhất trước; cùng thời điểm thì bản ghi sau (thêm sau) đứng trước. */
const newest = <T extends { createdAt: string }>(xs: T[]): T[] => [...xs].reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
const clean = (s: string | undefined, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export class DemoReadingService implements ReadingPracticeService {
  constructor(private ds: DataSource) {}
  private seeded: Promise<void> | null = null;
  private async kv(): Promise<KVStorage> {
    const { storage, now } = await (this.ds as DemoDataSource).schoolKv();
    if (!this.seeded) this.seeded = this.ensureSeed(storage, now()).catch((e) => { this.seeded = null; throw e; });
    await this.seeded;
    return storage;
  }
  /** Mẫu: hai em lớp 5A đã luyện đọc to và ghi chép bài "Vòng đời của ếch" (để thầy/cô xem, nghe, chấm ngay). */
  private async ensureSeed(s: KVStorage, now: Date): Promise<void> {
    const base = readJson<{ seededAt?: string } | null>(s, 'meta', null)?.seededAt ?? '';
    const meta = readJson<{ v: number; base: string } | null>(s, RK.meta, null);
    if (meta && meta.v === READ_SEED_V && meta.base === base) return;
    const { PASSAGE_SEED } = await import('../seed/items-dochieu');
    const { READING_SEED_READS, READING_SEED_NOTES } = await import('./seed');
    const { DEMO_USERS } = await import('../seed/users');
    const nameOf = (id: string) => DEMO_USERS.find((u) => u.id === id)?.name;
    const reads: FluencyRead[] = [];
    for (const [studentId, passageId, assignmentId, version, seconds, agoMin, self, peer] of READING_SEED_READS) {
      const p = PASSAGE_SEED.find((x) => x.id === passageId);
      if (!p) continue;
      const syllables = Math.max(1, passageWords({ body: passageText(p, version) }));
      reads.push({
        id: uid(), studentId, studentName: nameOf(studentId), passageId, passageTitle: p.title, grade: p.grade, assignmentId, version, seconds, syllables,
        rate: fluencyRate(syllables, seconds), ...(self ? { self } : {}), ...(peer ? { peer } : {}), createdAt: new Date(now.getTime() - agoMin * 60_000).toISOString(),
      });
    }
    const notes: ReadingNote[] = READING_SEED_NOTES.map(([agoMin, n]) => ({ ...n, studentName: nameOf(n.studentId), updatedAt: new Date(now.getTime() - agoMin * 60_000).toISOString() }));
    const { READING_SEED_PLANS } = await import('./seed');
    writeJson(s, RK.reads, reads);
    writeJson(s, RK.notes, notes);
    writeJson(s, RK.plans, READING_SEED_PLANS);
    writeJson(s, RK.meta, { v: READ_SEED_V, base });
  }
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
  private async passage(id: string): Promise<Passage> {
    const p = await (getDocHieuService(this.ds) as unknown as { fullPassage(id: string): Promise<Passage | undefined> }).fullPassage(id);
    if (!p) throw friendly('Không tìm thấy bài đọc này.');
    return p;
  }
  private reads(s: KVStorage): FluencyRead[] { return readJson<FluencyRead[]>(s, RK.reads, []); }
  private notes(s: KVStorage): ReadingNote[] { return readJson<ReadingNote[]>(s, RK.notes, []); }
  private out(r: FluencyRead): FluencyRead {
    const url = AUDIO.get(r.id);
    const { audioUrl: _u, ...rest } = r;
    void _u;
    return url && r.audioPath ? { ...rest, audioUrl: url } : rest;
  }

  async saveRead(input: FluencyInput): Promise<FluencyRead> {
    const me = await this.me();
    const p = await this.passage(input.passageId);
    if (!p.fluency) throw friendly('Bài đọc này chưa bật luyện đọc to.');
    const seconds = Math.round(input.seconds * 10) / 10;
    if (!(seconds >= 3 && seconds <= 900)) throw friendly('Thời gian đọc phải từ 3 giây đến 15 phút.');
    const s = await this.kv();
    const all = this.reads(s);
    if (all.filter((r) => r.studentId === me.id && r.passageId === p.id).length >= 30) throw friendly('Em đã luyện đọc bài này 30 lần rồi — thật chăm chỉ! Em luyện bài khác nhé.');
    const version = cleanVersion(p, input.version);
    const peer = input.peer ? await this.peer(me, input.assignmentId, input.peer) : undefined;
    const syllables = Math.max(1, passageWords({ body: passageText(p, version) }));
    if (fluencyTooFast(syllables, seconds)) throw friendly('Em đọc nhanh quá — có thể em chưa đọc hết bài. Em đọc lại cả bài nhé.');
    const id = uid();
    const r: FluencyRead = {
      id, studentId: me.id, studentName: me.name, passageId: p.id, passageTitle: p.title, grade: p.grade, ...(input.assignmentId ? { assignmentId: input.assignmentId } : {}),
      version, seconds, syllables, rate: fluencyRate(syllables, seconds), ...(input.self ? { self: input.self } : {}), ...(peer ? { peer } : {}), createdAt: new Date().toISOString(),
    };
    if (input.audio && input.audio.size && typeof URL !== 'undefined' && URL.createObjectURL) {
      AUDIO.set(id, URL.createObjectURL(input.audio));
      r.audioPath = `hs/${me.id}/${id}.webm`;
    }
    const next = [...all, r];
    // giữ 3 bản ghi mới nhất của bài này
    const mine = newest(next.filter((x) => x.studentId === me.id && x.passageId === p.id && x.audioPath));
    for (const old of mine.slice(FLUENCY_KEEP_AUDIO)) {
      delete old.audioPath;
      const u = AUDIO.get(old.id);
      if (u) { URL.revokeObjectURL?.(u); AUDIO.delete(old.id); }
    }
    writeJson(s, RK.reads, next);
    return this.out(r);
  }
  /** Bạn nghe chấm phải cùng nhóm đọc với em trong bài giao (như SQL 37 › fluency_save). Không chấm điều nào → bỏ qua. */
  private async peer(me: Profile, assignmentId: string | undefined, x: NonNullable<FluencyInput['peer']>): Promise<PeerReview | undefined> {
    const rating = cleanPeerRating(x.rating);
    if (!rating) return undefined;
    const mates = assignmentId ? partnersOf(this.plans(await this.kv())[assignmentId], me.id) : [];
    if (!mates.includes(x.id)) throw friendly('Bạn này không cùng nhóm đọc với em trong bài này.');
    const a = (await this.ds.listAssignments({})).find((y) => y.id === assignmentId);
    const name = a ? (await this.ds.listStudents(a.classId)).find((u) => u.id === x.id)?.name : undefined;
    const note = cleanPeerNote(x.note);
    return { id: x.id, ...(name ? { name } : {}), rating, ...(note ? { note } : {}) };
  }
  async myReads(passageId: string): Promise<FluencyRead[]> {
    const me = await this.me();
    return newest(this.reads(await this.kv()).filter((r) => r.studentId === me.id && r.passageId === passageId)).slice(0, 30).map((r) => this.out(r));
  }
  async saveNote(note: ReadingNoteInput): Promise<ReadingNote> {
    const me = await this.me();
    const p = await this.passage(note.passageId);
    const s = await this.kv();
    const all = this.notes(s);
    const key = (n: ReadingNote) => n.studentId === me.id && n.passageId === p.id && (n.assignmentId ?? '') === (note.assignmentId ?? '');
    const old = all.find(key);
    const right = (k: string) => p.guide?.mainIdeas?.[k]?.right;
    const mi = { ...(old?.mainIdeas ?? {}) };
    for (const [k, v] of Object.entries(note.mainIdeas ?? {})) {
      if (!p.guide?.mainIdeas?.[k]) continue;
      const pick = clean(v.pick, 200);
      const text = clean(v.text, 300);
      mi[k] = { ...(pick ? { pick, ok: pick === right(k) } : {}), ...(text ? { text } : {}) };
    }
    const has = (k: keyof ReadingNoteInput) => Object.prototype.hasOwnProperty.call(note, k);
    const n: ReadingNote = {
      ...(old ?? { studentId: me.id, passageId: p.id, ...(note.assignmentId ? { assignmentId: note.assignmentId } : {}) }),
      studentName: me.name,
      version: cleanVersion(p, note.version),
      updatedAt: new Date().toISOString(),
    };
    if (Object.keys(mi).length) n.mainIdeas = mi;
    if (has('prediction')) { const t = clean(note.prediction, 300); if (t) n.prediction = t; else delete n.prediction; }
    if (has('predictCheck')) { if (note.predictCheck) n.predictCheck = note.predictCheck; else delete n.predictCheck; }
    if (has('ownQuestion')) { const t = clean(note.ownQuestion, 300); if (t) n.ownQuestion = t; else delete n.ownQuestion; }
    if (has('organizer')) {
      const o = note.organizer;
      if (o && o.total >= 1) n.organizer = { total: o.total, correct: Math.min(o.correct, o.total), tries: Math.max(1, o.tries) };
      else delete n.organizer;
    }
    writeJson(s, RK.notes, [...all.filter((x) => !key(x)), n]);
    return n;
  }
  async myNote(passageId: string, assignmentId?: string): Promise<ReadingNote | null> {
    const me = await this.me();
    return this.notes(await this.kv()).find((n) => n.studentId === me.id && n.passageId === passageId && (n.assignmentId ?? '') === (assignmentId ?? '')) ?? null;
  }
  async report(assignmentId: string): Promise<ReadingReport> {
    await this.staff();
    const s = await this.kv();
    return {
      reads: newest(this.reads(s).filter((r) => r.assignmentId === assignmentId)).map((r) => this.out(r)),
      notes: this.notes(s).filter((n) => n.assignmentId === assignmentId),
    };
  }
  async gradeRead(id: string, g: FluencyGrade): Promise<FluencyRead> {
    await this.staff();
    const s = await this.kv();
    const all = this.reads(s);
    const r = all.find((x) => x.id === id);
    if (!r) throw friendly('Không tìm thấy lần đọc này.');
    const errors = g.errors === null || g.errors === undefined ? undefined : Math.round(g.errors);
    if (errors !== undefined && (errors < 0 || errors > r.syllables)) throw friendly(`Số tiếng đọc sai không quá ${r.syllables} tiếng.`);
    const rating = { ...(g.rating?.ngat ? { ngat: g.rating.ngat } : {}), ...(g.rating?.cam ? { cam: g.rating.cam } : {}) };
    const comment = clean(g.comment ?? '', 500);
    const { errors: _e, correctRate: _c, rating: _r, comment: _m, gradedAt: _g, ...base } = r;
    void _e; void _c; void _r; void _m; void _g;
    const any = errors !== undefined || Object.keys(rating).length || comment;
    const next: FluencyRead = {
      ...base,
      ...(errors !== undefined ? { errors, correctRate: fluencyRate(Math.max(0, r.syllables - errors), r.seconds) } : {}),
      ...(Object.keys(rating).length ? { rating } : {}), ...(comment ? { comment } : {}), ...(any ? { gradedAt: new Date().toISOString() } : {}),
    };
    writeJson(s, RK.reads, all.map((x) => (x.id === id ? next : x)));
    return this.out(next);
  }
  async forgetAudio(id: string): Promise<void> {
    const me = await this.me();
    const s = await this.kv();
    const all = this.reads(s);
    const r = all.find((x) => x.id === id);
    if (!r || (r.studentId !== me.id && !isStaff(me))) throw friendly('Không tìm thấy lần đọc này.');
    const u = AUDIO.get(id);
    if (u) { URL.revokeObjectURL?.(u); AUDIO.delete(id); }
    writeJson(s, RK.reads, all.map((x) => { if (x.id !== id) return x; const { audioPath: _p, ...rest } = x; void _p; return rest; }));
  }
  async studentReads(studentId: string): Promise<FluencyRead[]> {
    await this.staff();
    return newest(this.reads(await this.kv()).filter((r) => r.studentId === studentId)).slice(0, 30).map((r) => this.out(r));
  }
  async uploadModelAudio(audio: Blob): Promise<{ path: string; url: string }> {
    await this.staff();
    const url = URL.createObjectURL(audio);
    return { path: url, url };
  }

  /* ---------- cách đọc (như SQL 36) ---------- */
  private plans(s: KVStorage): Record<string, AssignmentReading> { return readJson<Record<string, AssignmentReading>>(s, RK.plans, {}); }
  private async asg(assignmentId: string) {
    const me = await this.me();
    const a = (await this.ds.listAssignments({})).find((x) => x.id === assignmentId);
    if (!a) throw friendly('Không tìm thấy bài được giao này.');
    return { me, a };
  }
  async planGet(assignmentId: string): Promise<AssignmentReading | null> {
    await this.staff();
    await this.asg(assignmentId);
    return this.plans(await this.kv())[assignmentId] ?? null;
  }
  async planSave(assignmentId: string, cfg: AssignmentReading): Promise<AssignmentReading> {
    await this.staff();
    const { a } = await this.asg(assignmentId);
    if (a.targetType !== 'qpack') throw friendly('Cách đọc chỉ dùng cho bài giao gói câu hỏi.');
    const students = a.studentIds.length ? a.studentIds : (await this.ds.listStudents(a.classId)).map((u) => u.id);
    const v = cleanAssignmentReading(cfg, new Set(students));
    const s = await this.kv();
    const all = this.plans(s);
    if (v.all.mode === 'theo-bai' && v.keepProfile && !v.groups.length && !v.partners?.length) delete all[assignmentId];
    else all[assignmentId] = v;
    writeJson(s, RK.plans, all);
    return v;
  }
  async planMine(assignmentId: string): Promise<MyReading> {
    const { me, a } = await this.asg(assignmentId);
    const r = resolveReading(this.plans(await this.kv())[assignmentId] ?? null, me.id, cleanReadingChoice(me.settings?.readingMode));
    const names = r.partners?.length ? new Map((await this.ds.listStudents(a.classId)).map((u) => [u.id, u.name])) : null;
    const partners = (r.partners ?? []).map((id) => ({ id, name: names?.get(id) ?? 'Bạn' }));
    return { choice: r.choice ?? THEO_BAI, source: r.source, ...(partners.length ? { partners } : {}) };
  }
}
