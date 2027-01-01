/**
 * Gói câu hỏi ở chế độ demo: lưu trong kho localStorage của DemoDataSource (khóa `qpack.*`), chấm trên máy.
 * Bài giao nằm trong danh sách bài giao chung (khóa 'assignments', targetType 'qpack', cài đặt ở `qpack`).
 */
import {
  qpackAllowed,
  qpackCanReveal,
  qpackError,
  QPACK_DEFAULT_SETTINGS,
  uid,
  type AnyResponse,
  type Assignment,
  type DataSource,
  type Item,
  type Profile,
  type QPack,
  type QPackAttemptRow,
  type QPackInput,
  type QPackItemGrade,
  type QPackItemResult,
  type QPackReport,
  type QPackResult,
  type QPackService,
  type QPackSession,
  type QPackSettings,
  type QPackState,
  type QPackTaskInfo,
  type ScoreResult,
  type SpellingMode,
  type StudentPackResult,
  itemSkill,
  READING_SKILLS,
  type DocHieuService,
  type PassageEvidence,
  type ReadingSkill,
  type ReadingSkillStat,
} from '@openedu/contracts';
import { teachesClass } from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { seedOnce } from '../demo/seedOnce';
import { readJson, writeJson, type KVStorage } from '../storage';
import { assignmentAppliesTo } from '../tasks';
import { answerAnnotations } from '../mastery/observe';
import { practiceKey, practiceLog } from '../practiceLog';
import { applyItemGrades, qpackGrade, writtenCount, writtenMark } from './scoring';
import { getDocHieuService } from '../dochieu/service';
import { QK, type QAttempt, qpackTaskInfoFrom } from './store';

const SEED_V = 5;
const GRACE_MS = 30_000;
const UNGRADED = new Set(['DRAW', 'RECORD_READ', 'POLL']);
/** Dạng thầy/cô chấm (tính điểm, chờ chấm). */
const MANUAL = new Set(['OPEN_RESPONSE']);
const pendingOf = (items: QPackItemResult[] | undefined) => writtenCount(items).pending;
const markOf = (tries: Pick<QAttempt, 'attemptNo' | 'items'>[]) => writtenMark(tries.map((x) => ({ attemptNo: x.attemptNo, ...writtenCount(x.items) })));

type Engine = { score: (i: Item, r: AnyResponse | undefined) => ScoreResult; isComplete: (i: Item, r: AnyResponse | undefined) => boolean; withSpelling: (i: Item, m: SpellingMode | undefined) => Item };
let engineP: Promise<Engine> | null = null;
function engine(): Promise<Engine> {
  engineP ??= import('@openedu/activity-engine').then((m) => ({ score: m.scoreItem, isComplete: m.isComplete, withSpelling: m.withSpelling }));
  engineP.catch(() => { engineP = null; });
  return engineP;
}

const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isStaff = (u: Profile) => u.role === 'teacher' || u.role === 'admin';
/** Câu gửi cho HS: không đáp án, không lời giải; gợi ý chỉ khi được phép. */
const forStudent = (it: Item, hints: boolean): Item => {
  const { key: _k, explanation: _e, hint, ...rest } = it as Item & { key?: unknown };
  void _k; void _e;
  return { ...rest, ...(hints && hint ? { hint } : {}) } as Item;
};

export class DemoQPackService implements QPackService {
  private seeded: Promise<void> | null = null;
  constructor(private ds: DataSource) {}

  /** Nạp kho (gói mẫu, bài làm mẫu) — trang Hôm nay gọi trước khi đọc thông tin nhiệm vụ. */
  async prime(): Promise<void> {
    await this.kv();
  }

  /* ---------------- kho ---------------- */
  private async kv(): Promise<{ s: KVStorage; now: Date }> {
    const { storage, now } = await (this.ds as DemoDataSource).schoolKv();
    if (!this.seeded) this.seeded = seedOnce(this.ds, 'qpack', () => this.ensureSeed(storage, now())).catch((e) => { this.seeded = null; throw e; });
    await this.seeded;
    return { s: storage, now: now() };
  }

  private async ensureSeed(s: KVStorage, now: Date): Promise<void> {
    const base = readJson<{ seededAt?: string } | null>(s, 'meta', null)?.seededAt ?? '';
    const meta = readJson<{ v: number; base: string } | null>(s, QK.meta, null);
    if (meta && meta.v === SEED_V && meta.base === base) return;
    const { QPACK_SEED, QPACK_SEED_RUNS } = await import('./seed');
    const { rightAnswer } = await import('../onthi/seed');
    const iso = now.toISOString();
    const packs = QPACK_SEED.map((p) => ({ ...p, createdAt: iso, updatedAt: iso }));
    const eng = await engine();
    const asgs = readJson<Assignment[]>(s, 'assignments', []);
    const attempts: QAttempt[] = [];
    for (const [studentId, assignmentId, agoMin, minutes, skip] of QPACK_SEED_RUNS) {
      const a = asgs.find((x) => x.id === assignmentId);
      const p = a && packs.find((x) => x.id === a.targetId);
      if (!a || !p) continue;
      const items = await this.ds.getItems(p.itemIds);
      const byId = new Map(items.map((i) => [i.id, i] as const));
      const answers: QAttempt['answers'] = {};
      p.itemIds.forEach((id, i) => {
        const it = byId.get(id);
        const r = it && !skip.includes(i) ? rightAnswer(it) : null;
        if (r) answers[id] = { response: r, ms: 40_000 };
      });
      const g = qpackGrade({ itemIds: p.itemIds, items: byId, answers, score: eng.score, isComplete: eng.isComplete, ungraded: (it) => UNGRADED.has(it.type), manual: (it) => MANUAL.has(it.type) });
      const end = new Date(now.getTime() - agoMin * 60_000);
      const durationMs = minutes * 60_000;
      const no = attempts.filter((x) => x.assignmentId === assignmentId && x.studentId === studentId).length + 1;
      attempts.push({
        id: `qa-mau-${attempts.length + 1}`, assignmentId, packId: p.id, studentId, attemptNo: no, itemIds: [...p.itemIds],
        startedAt: new Date(end.getTime() - durationMs).toISOString(), deadlineAt: null, submittedAt: end.toISOString(), status: 'submitted', answers,
        score: g.score, correct: g.correct, wrong: g.wrong, skipped: g.skipped, durationMs, items: g.items,
      });
    }
    writeJson(s, QK.packs, packs);
    writeJson(s, QK.attempts, attempts);
    writeJson(s, QK.grants, {});
    for (const a of attempts) await this.log(a);
    writeJson(s, QK.meta, { v: SEED_V, base });
  }

  private packs(s: KVStorage): QPack[] { return readJson<QPack[]>(s, QK.packs, []); }
  private attempts(s: KVStorage): QAttempt[] { return readJson<QAttempt[]>(s, QK.attempts, []); }
  private grants(s: KVStorage): Record<string, Record<string, number>> { return readJson(s, QK.grants, {}); }
  private extra(s: KVStorage, asgId: string, studentId: string): number { return this.grants(s)[asgId]?.[studentId] ?? 0; }
  private putAttempt(s: KVStorage, a: QAttempt): void {
    writeJson(s, QK.attempts, [...this.attempts(s).filter((x) => x.id !== a.id), a]);
  }
  private asg(s: KVStorage, id: string): Assignment & { qpack: QPackSettings } {
    const a = readJson<Assignment[]>(s, 'assignments', []).find((x) => x.id === id && x.targetType === 'qpack');
    if (!a) throw friendly('Không tìm thấy bài được giao này.');
    return { ...a, qpack: { ...QPACK_DEFAULT_SETTINGS, ...(a.qpack ?? {}) } };
  }
  private pack(s: KVStorage, id: string): QPack {
    const p = this.packs(s).find((x) => x.id === id);
    if (!p) throw friendly('Gói câu hỏi này không còn nữa.');
    return p;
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
  private async canSee(me: Profile, a: Assignment): Promise<boolean> {
    if (me.role === 'admin' || a.createdBy === me.id) return true;
    return (await this.ds.listClasses()).some((c) => c.id === a.classId && teachesClass(c, me.id));
  }

  /** Nộp hộ các lần đã quá giờ (+30 giây). */
  private async finalizeOverdue(s: KVStorage, now: Date, filter: (a: QAttempt) => boolean = () => true): Promise<void> {
    for (const a of this.attempts(s)) {
      if (a.status === 'in-progress' && a.deadlineAt && Date.parse(a.deadlineAt) + GRACE_MS < now.getTime() && filter(a)) await this.finalize(s, a, now);
    }
  }

  private async finalize(s: KVStorage, a: QAttempt, now: Date): Promise<QAttempt> {
    if (a.status === 'submitted') return a;
    const eng = await engine();
    const items = await this.ds.getItems(a.itemIds);
    const byId = new Map(items.map((i) => [i.id, i] as const));
    const asg = (await this.ds.listAssignments({})).find((x) => x.id === a.assignmentId);
    const spelling = asg?.qpack?.spelling;
    const g = qpackGrade({ itemIds: a.itemIds, items: byId, answers: a.answers, score: (i, r) => eng.score(eng.withSpelling(i, spelling), r), isComplete: eng.isComplete, ungraded: (it) => UNGRADED.has(it.type), manual: (it) => MANUAL.has(it.type) });
    const end = a.deadlineAt ? Math.min(now.getTime(), Date.parse(a.deadlineAt)) : now.getTime();
    const done: QAttempt = {
      ...a, status: 'submitted', submittedAt: new Date(end).toISOString(), score: g.score, correct: g.correct, wrong: g.wrong, skipped: g.skipped,
      durationMs: Math.max(0, end - Date.parse(a.startedAt)), items: g.items,
    };
    this.putAttempt(s, done);
    await this.log(done);
    if (asg) await (this.ds as DemoDataSource).tellAssignmentDone(asg, a.studentId);
    return done;
  }
  /** Ghi vào nhật ký học tập (bản thật: trigger của SQL 53). */
  private async log(a: QAttempt): Promise<void> {
    const byId = new Map((await this.ds.getItems(a.itemIds)).map((i) => [i.id, i] as const));
    await (this.ds as DemoDataSource).putPracticeLog(practiceKey('qpack', a.id), practiceLog({
      kind: 'qpack', attemptId: a.id, userId: a.studentId, objectId: a.packId, assignmentId: a.assignmentId, at: a.submittedAt!, durationMs: a.durationMs,
      score: (a.score ?? 0) / 10, items: a.items ?? [],
      notes: (id, ok) => (byId.has(id) ? answerAnnotations(byId.get(id)!, a.answers[id]?.response, ok) : { skills: [], misconceptions: [] }),
    }));
  }

  private row(a: QAttempt): QPackAttemptRow {
    return {
      attemptId: a.id, attemptNo: a.attemptNo, score: a.score ?? 0, correct: a.correct ?? 0, wrong: a.wrong ?? 0, skipped: a.skipped ?? 0,
      durationMs: a.durationMs ?? 0, submittedAt: a.submittedAt ?? '', ...(pendingOf(a.items) ? { pending: pendingOf(a.items) } : {}),
      ...(writtenCount(a.items).graded ? { graded: writtenCount(a.items).graded } : {}),
    };
  }

  private stateOf(s: KVStorage, a: Assignment & { qpack: QPackSettings }, studentId: string, now: Date): QPackState {
    const p = this.pack(s, a.targetId);
    const mine = this.attempts(s).filter((x) => x.assignmentId === a.id && x.studentId === studentId);
    const done = mine.filter((x) => x.status === 'submitted').sort((x, y) => x.attemptNo - y.attemptNo);
    const ip = mine.find((x) => x.status === 'in-progress');
    const extra = this.extra(s, a.id, studentId);
    const allowed = qpackAllowed(a.qpack, extra);
    const left = allowed === null ? null : Math.max(0, allowed - done.length);
    const overdue = !!a.dueAt && Date.parse(a.dueAt) < now.getTime();
    const locked = overdue && a.latePolicy === 'lock';
    const best = [...done].sort((x, y) => (y.score ?? 0) - (x.score ?? 0) || x.attemptNo - y.attemptNo)[0];
    const opened = Date.parse(a.openAt) <= now.getTime();
    return {
      assignmentId: a.id, title: a.title || p.title, packTitle: p.title, subject: p.subject, grade: p.grade, topics: [...p.topics], questions: p.itemIds.length,
      settings: { ...a.qpack, ...(a.guard?.on ? { showHints: false } : {}) }, openAt: a.openAt, dueAt: a.dueAt ?? null, overdue, locked,
      attempts: done.map((x) => this.row(x)), attemptsLeft: left,
      ...(best ? { best: { attemptId: best.id, score: best.score ?? 0 } } : {}),
      ...(ip ? { inProgress: { attemptId: ip.id, deadlineAt: ip.deadlineAt } } : {}),
      canReveal: qpackCanReveal(a.qpack, done.length, extra, overdue),
      canStart: !!ip || (opened && !locked && (left === null || left > 0)),
    };
  }

  /* ---------------- thầy/cô: gói ---------------- */
  async list(filter: { subject?: string; grade?: number } = {}): Promise<QPack[]> {
    const me = await this.staff();
    const { s } = await this.kv();
    const asgs = readJson<Assignment[]>(s, 'assignments', []).filter((a) => a.targetType === 'qpack');
    return this.packs(s)
      .filter((p) => (me.role === 'admin' || p.shared || !p.createdBy || p.createdBy === me.id) && (!filter.subject || p.subject === filter.subject) && (!filter.grade || p.grade === filter.grade))
      .map((p) => ({ ...clone(p), shared: !!p.shared, assigned: asgs.filter((a) => a.targetId === p.id).length }))
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }
  async get(id: string): Promise<QPack> {
    await this.staff();
    const { s } = await this.kv();
    return clone(this.pack(s, id));
  }
  async save(input: QPackInput): Promise<QPack> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const bad = qpackError(input);
    if (bad) throw friendly(bad);
    const found = await this.ds.getItems(input.itemIds);
    if (found.length !== new Set(input.itemIds).size) throw friendly('Có câu hỏi không còn trong ngân hàng.');
    const list = this.packs(s);
    const old = input.id ? list.find((x) => x.id === input.id) : undefined;
    const closed = me.role === 'admin' ? 0 : found.filter((i) => i.ownerId && i.ownerId !== me.id && !i.shared && !i.sharedByPack && !old?.itemIds.includes(i.id)).length;
    if (closed) throw friendly(`Có ${closed} câu là câu riêng của thầy/cô khác (chưa chia sẻ) nên không dùng được.`);
    if (input.id && !old) throw friendly('Không tìm thấy gói câu hỏi này.');
    if (old && old.createdBy && old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô tạo gói này mới sửa được.');
    const iso = now.toISOString();
    const out: QPack = {
      id: old?.id ?? uid('qp'), title: input.title.trim(), subject: input.subject, grade: input.grade, topics: [...input.topics], itemIds: [...input.itemIds],
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      createdBy: old?.createdBy ?? me.id, createdByName: old?.createdByName ?? me.name, createdAt: old?.createdAt ?? iso, updatedAt: iso, shared: !!old?.shared,
    };
    writeJson(s, QK.packs, [...list.filter((x) => x.id !== out.id), out]);
    return clone(out);
  }
  async remove(id: string): Promise<void> {
    const me = await this.staff();
    const { s } = await this.kv();
    const old = this.packs(s).find((x) => x.id === id);
    if (!old) return;
    if (old.createdBy && old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô tạo gói này mới xoá được.');
    const used = readJson<Assignment[]>(s, 'assignments', []).find((a) => a.targetType === 'qpack' && a.targetId === id);
    if (used) throw friendly(`Gói đang được giao (“${used.title}”). Thầy/cô xoá bài giao đó trước nhé.`);
    writeJson(s, QK.packs, this.packs(s).filter((x) => x.id !== id));
  }

  /* ---------------- thầy/cô: theo dõi ---------------- */
  async studentHistory(studentId: string): Promise<StudentPackResult[]> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const cls = (await this.ds.listClasses()).find((c) => c.studentIds.includes(studentId));
    const found = cls ? (await this.ds.listStudents(cls.id)).find((x) => x.id === studentId) : undefined;
    if (!found) return [];
    const u: Profile = { ...found, classId: found.classId ?? cls?.id };
    await this.finalizeOverdue(s, now, (x) => x.studentId === studentId);
    const asgs = readJson<Assignment[]>(s, 'assignments', []).filter((a) => a.targetType === 'qpack' && assignmentAppliesTo(a, u));
    const visible: Assignment[] = [];
    for (const a of asgs) if (await this.canSee(me, a)) visible.push(a);
    const packs = new Map(readJson<QPack[]>(s, QK.packs, []).map((p) => [p.id, p]));
    const allItems = [...new Set(visible.flatMap((a) => packs.get(a.targetId)?.itemIds ?? []))];
    const reading = new Set((allItems.length ? await getDocHieuService(this.ds).forItems(allItems).catch(() => []) : []).flatMap((ps) => ps.itemIds));
    const mine = this.attempts(s).filter((x) => x.studentId === studentId);
    const out = visible.flatMap((a): (StudentPackResult & { at: string })[] => {
      const p = packs.get(a.targetId);
      if (!p) return [];
      const at = mine.filter((x) => x.assignmentId === a.id);
      const done = at.filter((x) => x.status === 'submitted').sort((x, y) => (x.submittedAt ?? '').localeCompare(y.submittedAt ?? ''));
      const last = done.at(-1);
      return [{
        assignmentId: a.id, title: a.title || p.title, subject: p.subject, ...(p.itemIds.some((id) => reading.has(id)) ? { reading: true } : {}),
        questions: p.itemIds.length, openAt: a.openAt, ...(a.dueAt ? { dueAt: a.dueAt } : {}), attempts: done.length,
        ...(done.length ? { best: Math.max(...done.map((x) => x.score ?? 0)) } : {}),
        ...(last ? { last: last.score ?? 0, lastAt: last.submittedAt ?? undefined } : {}),
        ...markOf(done), ...(at.some((x) => x.status === 'in-progress') ? { inProgress: true } : {}),
        at: last?.submittedAt ?? a.openAt,
      }];
    });
    return out.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 60).map(({ at: _at, ...r }) => { void _at; return r; });
  }

  async readingSkills(studentId: string): Promise<ReadingSkillStat[]> {
    const me = await this.staff();
    const { s } = await this.kv();
    const asgs = new Map(readJson<Assignment[]>(s, 'assignments', []).filter((a) => a.targetType === 'qpack').map((a) => [a.id, a]));
    const done = this.attempts(s).filter((x) => x.studentId === studentId && x.status === 'submitted' && asgs.has(x.assignmentId));
    const best = new Map<string, QAttempt>();
    for (const x of [...done].sort((a, b) => a.attemptNo - b.attemptNo)) {
      const b = best.get(x.assignmentId);
      if (!b || (x.score ?? 0) > (b.score ?? 0)) best.set(x.assignmentId, x);
    }
    const parts: { itemId: string; f: number }[] = [];
    for (const [aid, x] of best) {
      if (!(await this.canSee(me, asgs.get(aid)!))) continue;
      for (const r of x.items ?? []) if (!r.pending) parts.push({ itemId: r.itemId, f: Math.max(0, Math.min(1, r.fraction ?? (r.correct ? 1 : 0))) });
    }
    if (!parts.length) return [];
    const items = new Map((await this.ds.getItems([...new Set(parts.map((p) => p.itemId))])).map((it) => [it.id, it]));
    const acc = new Map<ReadingSkill, ReadingSkillStat>();
    for (const p of parts) {
      const it = items.get(p.itemId);
      const k = it ? itemSkill(it) : undefined;
      if (!k) continue;
      const st = acc.get(k) ?? { skill: k, total: 0, score: 0 };
      st.total += 1;
      st.score += p.f;
      acc.set(k, st);
    }
    return READING_SKILLS.filter((k) => acc.has(k)).map((k) => ({ ...acc.get(k)!, score: Math.round(acc.get(k)!.score * 100) / 100 }));
  }

  async report(assignmentId: string): Promise<QPackReport> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const a = this.asg(s, assignmentId);
    if (!(await this.canSee(me, a))) throw friendly('Không tìm thấy bài được giao này.');
    await this.finalizeOverdue(s, now, (x) => x.assignmentId === assignmentId);
    const p = this.pack(s, a.targetId);
    const kids = (await this.ds.listStudents(a.classId)).filter((u) => !a.studentIds.length || a.studentIds.includes(u.id));
    const all = this.attempts(s).filter((x) => x.assignmentId === assignmentId);
    const stats = new Map(p.itemIds.map((id) => [id, { done: 0, correct: 0, type: 'MCQ' as QPackItemResult['type'] }]));
    const students = kids.map((u) => {
      const mine = all.filter((x) => x.studentId === u.id);
      const done = mine.filter((x) => x.status === 'submitted').sort((x, y) => (x.submittedAt ?? '').localeCompare(y.submittedAt ?? ''));
      const extra = this.extra(s, assignmentId, u.id);
      const allowed = qpackAllowed(a.qpack, extra);
      const best = [...done].sort((x, y) => (y.score ?? 0) - (x.score ?? 0))[0];
      const last = done.at(-1);
      for (const r of best?.items ?? []) {
        const st = stats.get(r.itemId);
        if (!st) continue;
        st.type = r.type;
        if (r.answered || r.manual) st.done++; // câu bỏ trống thầy/cô chấm tay vẫn tính là đã làm
        if (r.correct) st.correct++;
      }
      return {
        studentId: u.id, name: u.name, attempts: done.length, attemptsLeft: allowed === null ? null : Math.max(0, allowed - done.length), extra,
        ...(best ? { best: best.score ?? 0 } : {}), ...(last ? { last: last.score ?? 0, lastAt: last.submittedAt ?? '' } : {}),
        inProgress: mine.some((x) => x.status === 'in-progress'),
        ...markOf(done),
        ...(best?.items?.some((r) => !r.pending) ? { bestItems: Object.fromEntries(best.items.filter((r) => !r.pending).map((r) => [r.itemId, Math.max(0, Math.min(1, r.fraction ?? (r.correct ? 1 : 0)))])) } : {}),
      };
    });
    return {
      assignmentId, title: a.title, pack: { id: p.id, title: p.title, subject: p.subject, grade: p.grade, topics: [...p.topics], itemIds: [...p.itemIds] },
      settings: { ...a.qpack }, dueAt: a.dueAt ?? null, ...(a.withdrawnAt ? { withdrawnAt: a.withdrawnAt } : {}), students,
      itemStats: p.itemIds.map((id) => ({ itemId: id, type: stats.get(id)!.type, done: stats.get(id)!.done, correct: stats.get(id)!.correct })),
    };
  }
  async studentAttempts(assignmentId: string, studentId: string): Promise<QPackAttemptRow[]> {
    const me = await this.me();
    const { s } = await this.kv();
    const a = this.asg(s, assignmentId);
    if (me.id !== studentId && !(isStaff(me) && (await this.canSee(me, a)))) throw friendly('Không xem được bài của bạn khác.');
    return this.attempts(s).filter((x) => x.assignmentId === assignmentId && x.studentId === studentId && x.status === 'submitted')
      .sort((x, y) => y.attemptNo - x.attemptNo).map((x) => this.row(x));
  }
  async grant(assignmentId: string, studentId: string, add = 1): Promise<void> {
    const me = await this.staff();
    const { s } = await this.kv();
    const a = this.asg(s, assignmentId);
    if (!(await this.canSee(me, a))) throw friendly('Không tìm thấy bài được giao này.');
    const g = this.grants(s);
    const n = Math.max(0, Math.min(20, (g[assignmentId]?.[studentId] ?? 0) + Math.round(add)));
    writeJson(s, QK.grants, { ...g, [assignmentId]: { ...(g[assignmentId] ?? {}), [studentId]: n } });
  }

  /* ---------------- học sinh ---------------- */
  private async student(s: KVStorage, assignmentId: string): Promise<{ me: Profile; a: Assignment & { qpack: QPackSettings } }> {
    const me = await this.me();
    if (me.role !== 'student') throw friendly('Trang này dành cho học sinh.');
    const a = this.asg(s, assignmentId);
    if (a.withdrawnAt) throw friendly('Thầy/cô đã rút bài này lại.');
    if (!assignmentAppliesTo(a, me)) throw friendly('Không tìm thấy bài được giao này.');
    return { me, a };
  }
  async state(assignmentId: string): Promise<QPackState> {
    const { s, now } = await this.kv();
    const { me, a } = await this.student(s, assignmentId);
    await this.finalizeOverdue(s, now, (x) => x.studentId === me.id);
    return this.stateOf(s, a, me.id, now);
  }
  async start(assignmentId: string): Promise<QPackSession> {
    const { s, now } = await this.kv();
    const { me, a } = await this.student(s, assignmentId);
    await this.finalizeOverdue(s, now, (x) => x.studentId === me.id);
    const st = this.stateOf(s, a, me.id, now);
    let att = st.inProgress ? this.attempts(s).find((x) => x.id === st.inProgress!.attemptId) : undefined;
    if (!att) {
      if (Date.parse(a.openAt) > now.getTime()) throw friendly('Bài này chưa mở.');
      if (st.locked) throw friendly('Đã hết hạn làm bài này.');
      if (st.attemptsLeft !== null && st.attemptsLeft <= 0) throw friendly('Em đã làm hết số lượt. Em nhờ thầy/cô cho làm thêm nhé.');
      const p = this.pack(s, a.targetId);
      att = {
        id: uid('qa'), assignmentId, packId: p.id, studentId: me.id, attemptNo: st.attempts.length + 1, itemIds: [...p.itemIds],
        startedAt: now.toISOString(), deadlineAt: a.qpack.timeLimitMin > 0 ? new Date(now.getTime() + a.qpack.timeLimitMin * 60_000).toISOString() : null,
        submittedAt: null, status: 'in-progress', answers: {},
      };
      this.putAttempt(s, att);
    }
    const items = await this.ds.getItems(att.itemIds);
    const byId = new Map(items.map((i) => [i.id, i] as const));
    const hints = a.qpack.showHints && !a.guard?.on;
    return {
      attemptId: att.id, assignmentId, title: st.title, attemptNo: att.attemptNo, startedAt: att.startedAt, deadlineAt: att.deadlineAt, serverNow: now.toISOString(),
      showHints: hints,
      items: att.itemIds.map((id) => byId.get(id)).filter((x): x is Item => !!x).map((it) => forStudent(it, hints)),
      answers: clone(att.answers) as QPackSession['answers'],
    };
  }
  async saveAnswer(attemptId: string, itemId: string, answer: { response: AnyResponse; ms: number }): Promise<void> {
    const me = await this.me();
    const { s, now } = await this.kv();
    const a = this.attempts(s).find((x) => x.id === attemptId);
    if (!a || a.studentId !== me.id) throw friendly('Không tìm thấy bài làm.');
    if (a.status !== 'in-progress') throw friendly('Bài này đã nộp rồi.');
    if (a.deadlineAt && Date.parse(a.deadlineAt) + GRACE_MS < now.getTime()) throw friendly('Đã hết giờ làm bài.');
    if (!a.itemIds.includes(itemId)) throw friendly('Câu này không có trong bài.');
    this.putAttempt(s, { ...a, answers: { ...a.answers, [itemId]: { response: answer.response, ms: Math.max(0, Math.round(answer.ms)) } } });
  }
  async submit(attemptId: string): Promise<QPackResult> {
    const me = await this.me();
    const { s, now } = await this.kv();
    const a = this.attempts(s).find((x) => x.id === attemptId);
    if (!a || a.studentId !== me.id) throw friendly('Không tìm thấy bài làm.');
    await this.finalize(s, a, now);
    return this.result(attemptId);
  }
  async result(attemptId: string): Promise<QPackResult> {
    const me = await this.me();
    const { s, now } = await this.kv();
    let a = this.attempts(s).find((x) => x.id === attemptId);
    if (!a) throw friendly('Không tìm thấy bài làm.');
    const asg = this.asg(s, a.assignmentId);
    const staff = isStaff(me) && (await this.canSee(me, asg));
    if (a.studentId !== me.id && !staff) throw friendly('Không xem được bài của bạn khác.');
    if (a.status !== 'submitted') {
      if (a.deadlineAt && Date.parse(a.deadlineAt) + GRACE_MS < now.getTime()) a = await this.finalize(s, a, now);
      else throw friendly('Bài này chưa nộp.');
    }
    const mine = this.attempts(s).filter((x) => x.assignmentId === a!.assignmentId && x.studentId === a!.studentId && x.status === 'submitted');
    const overdue = !!asg.dueAt && Date.parse(asg.dueAt) < now.getTime();
    const reveal = staff || qpackCanReveal(asg.qpack, mine.length, this.extra(s, asg.id, a.studentId), overdue);
    const items = reveal ? await this.ds.getItems(a.itemIds) : [];
    const keys: Record<string, unknown> = {};
    const explanations: Record<string, string> = {};
    for (const it of items) {
      if (it.key !== undefined) keys[it.id] = it.key;
      if (it.explanation) explanations[it.id] = it.explanation;
    }
    // bằng chứng trong bài đọc (đoạn + câu trích) — chỉ khi được xem đáp án (như SQL 34)
    const evidence: Record<string, PassageEvidence> = reveal
      ? await (getDocHieuService(this.ds) as DocHieuService & { evidenceFor(ids: string[]): Promise<Record<string, PassageEvidence>> }).evidenceFor(a.itemIds).catch(() => ({}))
      : {};
    return {
      attemptId: a.id, assignmentId: a.assignmentId, title: asg.title, attemptNo: a.attemptNo, score: a.score ?? 0, correct: a.correct ?? 0,
      wrong: a.wrong ?? 0, skipped: a.skipped ?? 0, durationMs: a.durationMs ?? 0, submittedAt: a.submittedAt ?? '', items: clone(a.items ?? []),
      ...(pendingOf(a.items) ? { pending: pendingOf(a.items) } : {}),
      ...(markOf(mine).gradedNo ? { gradedNo: markOf(mine).gradedNo } : {}),
      responses: Object.fromEntries(Object.entries(a.answers).map(([k, v]) => [k, v.response])),
      ...(reveal ? { keys, explanations } : {}), ...(Object.keys(evidence).length ? { evidence } : {}),
      canReveal: reveal, best: Math.max(...mine.map((x) => x.score ?? 0), 0),
    };
  }
  async gradeItems(attemptId: string, grades: Record<string, QPackItemGrade>): Promise<QPackResult> {
    const me = await this.staff();
    const { s } = await this.kv();
    const a = this.attempts(s).find((x) => x.id === attemptId);
    if (!a) throw friendly('Không tìm thấy bài làm.');
    const asg = this.asg(s, a.assignmentId);
    if (!(await this.canSee(me, asg))) throw friendly('Không tìm thấy bài làm.');
    if (a.status !== 'submitted') throw friendly('Bài này chưa nộp.');
    const ids = Object.keys(grades);
    if (!ids.length) throw friendly('Chưa có câu nào được chấm.');
    if (ids.some((id) => !a.itemIds.includes(id))) throw friendly('Có câu không thuộc bài làm này.');
    for (const g of Object.values(grades)) {
      if (g.fraction !== null && (!Number.isFinite(g.fraction) || g.fraction < 0 || g.fraction > 1)) throw friendly('Điểm câu phải từ 0 đến trọn điểm.');
    }
    const r = applyItemGrades(a.items ?? [], grades, (t) => MANUAL.has(t));
    const next = { ...a, score: r.score, correct: r.correct, wrong: r.wrong, skipped: r.skipped, items: r.items };
    this.putAttempt(s, next);
    await this.log(next);
    return this.result(attemptId);
  }
  async taskInfo(assignmentIds: string[]): Promise<Record<string, QPackTaskInfo>> {
    const me = await this.me();
    const { s } = await this.kv();
    return qpackTaskInfoFrom(s, me.id, assignmentIds);
  }
}
