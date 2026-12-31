/**
 * Ôn thi ở chế độ demo: lưu trong kho localStorage của DemoDataSource (khóa `onthi.*`), chấm trên máy.
 * Nạp mẫu 4 bài luyện khối 5 (onthi/seed.ts) và vài bài làm của các bạn lớp 5A để bảng xếp hạng có dữ liệu.
 */
import {
  ONTHI_GRACE_MS,
  ONTHI_MAX_ITEMS,
  ONTHI_PRACTICE_SIZE,
  uid,
  type AnyResponse,
  type DataSource,
  type Item,
  type ItemType,
  type OnThiAssignment,
  type OnThiAssignmentInput,
  type OnThiAssignReport,
  type OnThiAttemptRow,
  type OnThiBest,
  type OnThiBoard,
  type OnThiCard,
  type OnThiItemResult,
  type OnThiMyAssignment,
  type OnThiProgress,
  type OnThiReport,
  type OnThiResult,
  type OnThiSavedAnswer,
  type OnThiService,
  type OnThiSession,
  type OnThiSet,
  type OnThiSetInput,
  type OnThiStyle,
  type Profile,
  type ScoreResult,
  type SpellingMode,
  type StudentOnThiResult,
} from '@openedu/contracts';
import { teachesClass } from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { seedOnce } from '../demo/seedOnce';
import { readJson, writeJson, type KVStorage } from '../storage';
import { assignProgress, compareOnThi, buildCards, isTargeted, orderSets, rankRows, summarize, validateAssignment, validateSet, type RoundHistory } from './scoring';
import { demoNotify } from '../notify/demo';
import { answerAnnotations } from '../mastery/observe';
import { tellDone } from '../notify/tell';
import { pulled } from '../withdraw';
import { noteGone } from '../gone/demo';
import { practiceKey, practiceLog } from '../practiceLog';

const K = { meta: 'onthi.meta', sets: 'onthi.sets', attempts: 'onthi.attempts', asg: 'onthi.assignments', remind: 'onthi.remind' } as const;
const REMIND_GAP_MS = 30 * 60_000;
const SEED_V = 3;
const DAY = 86_400_000;
const STATE_ORDER: Record<OnThiProgress['state'], number> = { open: 0, late: 1, upcoming: 2, done: 3, closed: 4 };

interface Attempt {
  id: string;
  setId: string;
  studentId: string;
  /** Lần làm thuộc bài được giao. */
  assignmentId?: string;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string | null;
  status: 'in-progress' | 'submitted';
  answers: Record<string, OnThiSavedAnswer>;
  score?: number;
  maxScore?: number;
  correct?: number;
  wrong?: number;
  skipped?: number;
  durationMs?: number;
  items?: OnThiItemResult[];
}

type Engine = { score: (i: Item, r: AnyResponse | undefined) => ScoreResult; isComplete: (i: Item, r: AnyResponse | undefined) => boolean; withSpelling: (i: Item, m: SpellingMode | undefined) => Item };
let engineP: Promise<Engine> | null = null;
function engine(): Promise<Engine> {
  engineP ??= import('@openedu/activity-engine').then((m) => ({ score: m.scoreItem, isComplete: m.isComplete, withSpelling: m.withSpelling }));
  engineP.catch(() => { engineP = null; });
  return engineP;
}

const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const strip = (it: Item): Item => {
  const { key: _k, ...rest } = it as Item & { key?: unknown };
  void _k;
  return rest as Item;
};
const isStaff = (u: Profile) => u.role === 'teacher' || u.role === 'admin';

export class DemoOnThiService implements OnThiService {
  private seeded: Promise<void> | null = null;
  constructor(private ds: DataSource) {}

  /** Nạp kho (bài làm mẫu vào cả nhật ký học tập). */
  async prime(): Promise<void> {
    await this.kv();
  }

  private async kv(): Promise<{ s: KVStorage; now: Date }> {
    const { storage, now } = await (this.ds as DemoDataSource).schoolKv();
    if (!this.seeded) this.seeded = seedOnce(this.ds, 'onthi', () => this.ensureSeed(storage, now())).catch((e) => { this.seeded = null; throw e; });
    await this.seeded;
    return { s: storage, now: now() };
  }

  private async ensureSeed(s: KVStorage, now: Date): Promise<void> {
    const base = readJson<{ seededAt?: string } | null>(s, 'meta', null)?.seededAt ?? '';
    const meta = readJson<{ v: number; base: string } | null>(s, K.meta, null);
    if (meta && meta.v === SEED_V && meta.base === base) return;
    const { SEED_RUNS, rightAnswer, seedSets, wrongAnswer } = await import('./seed');
    const iso = now.toISOString();
    const sets = seedSets().map((x) => ({ ...x, createdAt: iso, updatedAt: iso }));
    const eng = await engine();
    const attempts: Attempt[] = [];
    for (const [studentId, setId, misses, minutes, agoMin, wrongAt] of SEED_RUNS) {
      const st = sets.find((x) => x.id === setId)!;
      const items = await this.ds.getItems(st.itemIds);
      const answers: Record<string, OnThiSavedAnswer> = {};
      const per = Math.round((minutes * 60_000) / Math.max(1, items.length));
      items.forEach((it, i) => {
        if (i < misses) return; // bỏ qua mấy câu đầu
        answers[it.id] = { response: (wrongAt.includes(i) ? wrongAnswer(it) : null) ?? rightAnswer(it), ms: per };
      });
      const sum = summarize({ style: st.style, points: st.points, items, answers, score: eng.score, isComplete: eng.isComplete });
      const end = new Date(now.getTime() - agoMin * 60_000);
      const durationMs = Math.round(minutes * 60_000);
      attempts.push({
        id: `oa-mau-${attempts.length + 1}`, setId, studentId, startedAt: new Date(end.getTime() - durationMs).toISOString(),
        deadlineAt: new Date(end.getTime() - durationMs + st.minutes * 60_000).toISOString(), submittedAt: end.toISOString(), status: 'submitted', answers,
        score: sum.score, maxScore: sum.maxScore, correct: sum.correct, wrong: sum.wrong, skipped: sum.skipped, durationMs, items: sum.items,
      });
    }
    const { seedAssignments } = await import('./seed');
    const asgs = seedAssignments(now);
    const classOf = new Map((await this.ds.listClasses()).flatMap((c) => c.studentIds.map((id) => [id, c.id] as const)));
    for (const a of attempts) {
      const g = asgs.find((x) => x.setIds.includes(a.setId) && isTargeted(x, a.studentId, classOf.get(a.studentId)) && Date.parse(x.openAt) <= Date.parse(a.startedAt));
      if (g) a.assignmentId = g.id;
    }
    writeJson(s, K.sets, sets);
    writeJson(s, K.attempts, attempts);
    writeJson(s, K.asg, asgs);
    for (const a of attempts) await this.log(a, sets.find((x) => x.id === a.setId)!);
    writeJson(s, K.meta, { v: SEED_V, base });
  }

  private sets(s: KVStorage): OnThiSet[] {
    return readJson<OnThiSet[]>(s, K.sets, []);
  }
  private attempts(s: KVStorage): Attempt[] {
    return readJson<Attempt[]>(s, K.attempts, []);
  }
  private putAttempt(s: KVStorage, a: Attempt): void {
    writeJson(s, K.attempts, [...this.attempts(s).filter((x) => x.id !== a.id), a]);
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
  private async student(): Promise<Profile> {
    const u = await this.me();
    if (u.role !== 'student' || !u.grade) throw friendly('Trang Ôn thi dành cho học sinh.');
    return u;
  }
  private best(list: Attempt[], set: OnThiSet): OnThiBest | undefined {
    const done = list.filter((a) => a.status === 'submitted' && a.score !== undefined).map((a) => this.bestOf(a, set));
    return done.sort(compareOnThi)[0];
  }
  private bestOf(a: Attempt, set: OnThiSet): OnThiBest {
    return { attemptId: a.id, score: a.score ?? 0, durationMs: a.durationMs ?? 0, wrong: a.wrong ?? 0, passed: (a.score ?? 0) >= set.passScore, at: a.submittedAt ?? a.startedAt };
  }
  /** Bài quá giờ chưa nộp → nộp hộ. */
  private async finalizeOverdue(s: KVStorage, now: Date): Promise<void> {
    for (const a of this.attempts(s)) {
      if (a.status === 'in-progress' && Date.parse(a.deadlineAt) + ONTHI_GRACE_MS < now.getTime()) await this.finalize(s, a, now);
    }
  }
  private async finalize(s: KVStorage, a: Attempt, now: Date): Promise<Attempt> {
    const set = this.sets(s).find((x) => x.id === a.setId);
    if (!set) throw friendly('Không tìm thấy bài luyện này.');
    const items = await this.ds.getItems(set.itemIds);
    const eng = await engine();
    const sum = summarize({ style: set.style, points: set.points, items, answers: a.answers, score: (i, r) => eng.score(eng.withSpelling(i, set.spelling), r), isComplete: eng.isComplete });
    const end = Math.min(now.getTime(), Date.parse(a.deadlineAt));
    const done: Attempt = {
      ...a, status: 'submitted', submittedAt: new Date(Math.max(Date.parse(a.startedAt), end)).toISOString(),
      score: sum.score, maxScore: sum.maxScore, correct: sum.correct, wrong: sum.wrong, skipped: sum.skipped,
      durationMs: Math.max(0, end - Date.parse(a.startedAt)), items: sum.items,
    };
    this.putAttempt(s, done);
    await this.log(done, set);
    if (done.assignmentId) { await this.notifyRound(s, done, set); await this.tellIfDone(s, done, now); }
    return done;
  }
  /** Ghi vào nhật ký học tập (bản thật: trigger của SQL 53). */
  private async log(a: Attempt, set: OnThiSet): Promise<void> {
    const byId = new Map((await this.ds.getItems(set.itemIds)).map((i) => [i.id, i] as const));
    await (this.ds as DemoDataSource).putPracticeLog(practiceKey('onthi', a.id), practiceLog({
      kind: 'onthi', attemptId: a.id, userId: a.studentId, objectId: a.setId, assignmentId: a.assignmentId, at: a.submittedAt!, durationMs: a.durationMs,
      score: a.maxScore ? (a.score ?? 0) / a.maxScore : 0, items: a.items ?? [],
      notes: (id, ok) => (byId.has(id) ? answerAnnotations(byId.get(id)!, a.answers[id]?.response, ok) : { skills: [], misconceptions: [] }),
    }));
  }

  /* ---------------- giao bài: tiện ích ---------------- */
  private asgs(s: KVStorage): OnThiAssignment[] {
    return readJson<OnThiAssignment[]>(s, K.asg, []);
  }
  private history(s: KVStorage, asgId: string, studentId: string, set: OnThiSet): RoundHistory {
    const list = this.attempts(s).filter((a) => a.assignmentId === asgId && a.studentId === studentId && a.setId === set.id);
    const sub = list.filter((a) => a.status === 'submitted');
    const best = this.best(sub, set);
    const ip = list.find((a) => a.status === 'in-progress');
    return { submitted: sub.length, ...(best ? { best } : {}), ...(ip ? { inProgress: { attemptId: ip.id, deadlineAt: ip.deadlineAt } } : {}) };
  }
  private progress(s: KVStorage, asg: OnThiAssignment, studentId: string, now: Date): OnThiProgress {
    const all = new Map(this.sets(s).map((x) => [x.id, x]));
    const sets = asg.setIds.map((id) => all.get(id)).filter((x): x is OnThiSet => !!x);
    const dueExt = asg.dueExt?.[studentId];
    return assignProgress({ asg, sets, history: (id) => this.history(s, asg.id, studentId, all.get(id)!), extra: asg.extra?.[studentId] ?? 0, ...(dueExt ? { dueExt } : {}), now: now.getTime() });
  }
  /** Học sinh được giao (kèm lớp). */
  private async targetStudents(asg: Pick<OnThiAssignment, 'targets'>): Promise<{ p: Profile; classId: string; className: string }[]> {
    const classes = await this.ds.listClasses();
    const out: { p: Profile; classId: string; className: string }[] = [];
    for (const t of asg.targets) {
      const c = classes.find((x) => x.id === t.classId);
      if (!c) continue;
      for (const p of await this.ds.listStudents(c.id)) {
        if (t.studentIds.length === 0 || t.studentIds.includes(p.id)) out.push({ p, classId: c.id, className: c.name });
      }
    }
    return out;
  }
  private async guardiansOf(s: KVStorage, studentIds: string[]): Promise<string[]> {
    const map = readJson<Record<string, string[]>>(s, 'guardians', {});
    return Object.entries(map).filter(([, kids]) => kids.some((k) => studentIds.includes(k))).map(([pid]) => pid);
  }
  /** Báo phụ huynh kết quả một vòng (bài giao có bật báo phụ huynh). */
  private async notifyRound(s: KVStorage, a: Attempt, set: OnThiSet): Promise<void> {
    const asg = this.asgs(s).find((x) => x.id === a.assignmentId);
    if (!asg?.notifyParents) return;
    const parents = await this.guardiansOf(s, [a.studentId]);
    if (!parents.length) return;
    const who = (await this.targetStudents(asg)).find((x) => x.p.id === a.studentId)?.p.name ?? 'Con';
    const k = asg.setIds.indexOf(a.setId) + 1;
    const passed = (a.score ?? 0) >= set.passScore;
    demoNotify.add(parents, {
      kind: 'ph-on-thi', title: `${who} đã làm vòng ${k}: ${asg.title}`,
      body: `${set.title} — ${a.score ?? 0}/${a.maxScore ?? 0} điểm, ${passed ? 'đạt' : 'chưa đạt'}.`,
      link: '/phu-huynh', ref: { studentId: a.studentId, assignmentId: asg.id },
    });
  }
  /** Xong mọi vòng thì báo thầy/cô (bản thật: SQL 54). */
  private async tellIfDone(s: KVStorage, a: Attempt, now: Date): Promise<void> {
    const asg = this.asgs(s).find((x) => x.id === a.assignmentId);
    if (!asg || this.progress(s, asg, a.studentId, now).state !== 'done') return;
    const who = (await this.targetStudents(asg)).find((x) => x.p.id === a.studentId);
    if (who) tellDone({ kind: 'onthi', id: asg.id, title: asg.title, link: `/on-thi/giao/${asg.id}`, cls: (await this.ds.listClasses()).find((c) => c.id === who.classId), by: asg.createdBy, student: who.p });
  }
  /** Thầy/cô xem / sửa được bài giao: người giao, quản trị, hoặc dạy một lớp được giao. */
  private async canSee(me: Profile, asg: OnThiAssignment): Promise<boolean> {
    if (me.role === 'admin' || asg.createdBy === me.id) return true;
    const mine = new Set((await this.ds.listClasses()).filter((c) => teachesClass(c, me.id)).map((c) => c.id));
    return asg.targets.some((t) => mine.has(t.classId));
  }
  private async asgSummary(s: KVStorage, asg: OnThiAssignment, now: Date): Promise<OnThiAssignment> {
    const people = await this.targetStudents(asg);
    const completed = people.filter(({ p }) => this.progress(s, asg, p.id, now).state === 'done').length;
    return { ...clone(asg), students: people.length, completed };
  }
  private async gradeStudents(grade: number): Promise<Profile[]> {
    const classes = (await this.ds.listClasses()).filter((c) => c.grade === grade);
    const lists = await Promise.all(classes.map((c) => this.ds.listStudents(c.id)));
    return lists.flat();
  }

  /* ---------------- thầy/cô ---------------- */
  async listSets(filter: { style?: OnThiStyle; grade?: number } = {}): Promise<OnThiSet[]> {
    await this.staff();
    const { s } = await this.kv();
    const all = this.attempts(s);
    return orderSets(this.sets(s).filter((x) => (!filter.style || x.style === filter.style) && (!filter.grade || x.grade === filter.grade)))
      .map((x) => ({ ...x, done: new Set(all.filter((a) => a.setId === x.id && a.status === 'submitted').map((a) => a.studentId)).size }));
  }
  async saveSet(input: OnThiSetInput): Promise<OnThiSet> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const bad = validateSet(input, ONTHI_MAX_ITEMS);
    if (bad) throw friendly(bad);
    const items = await this.ds.getItems(input.itemIds);
    if (items.length !== input.itemIds.length) throw friendly('Có câu hỏi không còn trong ngân hàng.');
    if (items.some((i) => i.grade !== input.grade)) throw friendly(`Mọi câu hỏi phải thuộc lớp ${input.grade}.`);
    const list = this.sets(s);
    const old = input.id ? list.find((x) => x.id === input.id) : undefined;
    if (old && old.createdBy && old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô tạo bài này mới sửa được.');
    const iso = now.toISOString();
    const { done: _d, ...clean } = input as OnThiSetInput & { done?: number };
    void _d;
    const out: OnThiSet = {
      ...clean, id: old?.id ?? uid('ots'), title: input.title.trim(),
      createdBy: old?.createdBy ?? me.id, createdByName: old?.createdByName ?? me.name, createdAt: old?.createdAt ?? iso, updatedAt: iso,
    };
    writeJson(s, K.sets, [...list.filter((x) => x.id !== out.id), out]);
    return clone(out);
  }
  async deleteSet(id: string): Promise<void> {
    const me = await this.staff();
    const { s } = await this.kv();
    const old = this.sets(s).find((x) => x.id === id);
    if (!old) return;
    if (old.createdBy && old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô tạo bài này mới xoá được.');
    const used = this.asgs(s).find((a) => a.setIds.includes(id));
    if (used) throw friendly(`Bài luyện đang là một vòng của bài giao "${used.title}". Thầy/cô xoá bài giao đó trước nhé.`);
    writeJson(s, K.sets, this.sets(s).filter((x) => x.id !== id));
    writeJson(s, K.attempts, this.attempts(s).filter((a) => a.setId !== id));
  }
  async studentHistory(studentId: string): Promise<StudentOnThiResult[]> {
    await this.staff();
    const { s } = await this.kv();
    const sets = new Map(this.sets(s).map((x) => [x.id, x]));
    const by = new Map<string, Attempt[]>();
    for (const a of this.attempts(s)) {
      if (a.studentId !== studentId || a.status !== 'submitted' || !sets.has(a.setId)) continue;
      by.set(a.setId, [...(by.get(a.setId) ?? []), a]);
    }
    const out = [...by].map(([setId, list]) => {
      const set = sets.get(setId)!;
      const sorted = [...list].sort((x, y) => (y.submittedAt ?? '').localeCompare(x.submittedAt ?? ''));
      const asg = sorted.find((x) => x.assignmentId)?.assignmentId;
      return {
        setId, title: set.title, style: set.style, ...(asg ? { assignmentId: asg } : {}), attempts: list.length,
        best: Math.max(...list.map((x) => x.score ?? 0)), maxScore: Math.max(...list.map((x) => x.maxScore ?? 0), 0) || set.points,
        ...(sorted[0]?.submittedAt ? { lastAt: sorted[0].submittedAt } : {}),
      } satisfies StudentOnThiResult;
    });
    return out.sort((x, y) => (y.lastAt ?? '').localeCompare(x.lastAt ?? '')).slice(0, 40);
  }

  async report(setId: string): Promise<OnThiReport> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const set = this.sets(s).find((x) => x.id === setId);
    if (!set) throw friendly('Không tìm thấy bài luyện này.');
    const classes = (await this.ds.listClasses()).filter((c) => c.grade === set.grade);
    const full = me.role === 'admin' || set.createdBy === me.id;
    const mine = full ? classes : classes.filter((c) => teachesClass(c, me.id));
    const students = (await Promise.all(mine.map(async (c) => (await this.ds.listStudents(c.id)).map((p) => ({ p, c }))))).flat();
    const all = this.attempts(s).filter((a) => a.setId === setId);
    const items = await this.ds.getItems(set.itemIds);
    const tally = new Map(items.map((i) => [i.id, { itemId: i.id, type: i.type as ItemType, tried: 0, correct: 0 }]));
    const rows = students.map(({ p, c }) => {
      const list = all.filter((a) => a.studentId === p.id);
      const best = this.best(list, set);
      if (best) {
        const a = list.find((x) => x.id === best.attemptId);
        for (const r of a?.items ?? []) {
          const t = tally.get(r.itemId);
          if (t && r.answered) { t.tried++; if (r.correct) t.correct++; }
        }
      }
      return { studentId: p.id, name: p.name, classId: c.id, className: c.name, attempts: list.filter((a) => a.status === 'submitted').length, ...(best ? { best } : {}) };
    });
    return { set: clone(set), students: rows, items: [...tally.values()] };
  }

  /* ---------------- thầy/cô: giao bài ---------------- */
  async listAssignments(filter: { style?: OnThiStyle; grade?: number } = {}): Promise<OnThiAssignment[]> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const out: OnThiAssignment[] = [];
    for (const a of this.asgs(s)) {
      if ((filter.style && a.style !== filter.style) || (filter.grade && a.grade !== filter.grade)) continue;
      if (!(await this.canSee(me, a))) continue;
      out.push(await this.asgSummary(s, a, now));
    }
    return out.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }
  async saveAssignment(input: OnThiAssignmentInput): Promise<OnThiAssignment> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const bad = validateAssignment(input);
    if (bad) throw friendly(bad);
    const sets = this.sets(s);
    for (const id of input.setIds) {
      const st = sets.find((x) => x.id === id);
      if (!st) throw friendly('Có bài luyện không còn nữa.');
      if (st.grade !== input.grade || st.style !== input.style) throw friendly(`Bài "${st.title}" không cùng kiểu, cùng khối với bài giao.`);
    }
    const classes = await this.ds.listClasses();
    for (const t of input.targets) {
      const c = classes.find((x) => x.id === t.classId);
      if (!c || c.grade !== input.grade) throw friendly(`Chỉ giao cho lớp ${input.grade}.`);
      if (me.role !== 'admin' && !teachesClass(c, me.id)) throw friendly(`Thầy/cô chưa dạy lớp ${c.name}.`);
      if (t.studentIds.some((id) => !c.studentIds.includes(id))) throw friendly(`Có học sinh không thuộc lớp ${c.name}.`);
    }
    const list = this.asgs(s);
    const old = input.id ? list.find((x) => x.id === input.id) : undefined;
    if (input.id && !old) throw friendly('Không tìm thấy bài giao này.');
    if (old && old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô giao bài này mới sửa được.');
    const { students: _s, completed: _c, ...clean } = input as OnThiAssignmentInput & { students?: number; completed?: number };
    void _s; void _c;
    const out: OnThiAssignment = {
      ...clean, id: old?.id ?? uid('otg'), title: input.title.trim(), dueAt: input.dueAt || null, extra: old?.extra ?? {}, dueExt: old?.dueExt ?? {},
      createdBy: old?.createdBy ?? me.id, createdByName: old?.createdByName ?? me.name, createdAt: old?.createdAt ?? now.toISOString(),
      ...(old?.withdrawnAt ? { withdrawnAt: old.withdrawnAt } : {}),
    };
    writeJson(s, K.asg, [...list.filter((x) => x.id !== out.id), out]);
    if (!old) {
      const kids = (await this.targetStudents(out)).map((x) => x.p.id);
      const due = out.dueAt ? ` Hạn: ${new Date(out.dueAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}.` : '';
      if (kids.length) demoNotify.add(kids, { kind: 'hs-bai-moi', title: `Bài ôn thi mới: ${out.title}`, body: `${out.setIds.length} vòng.${due}`, link: `/on-thi/giao/${out.id}`, ref: { assignmentId: out.id } });
      if (out.notifyParents) {
        const parents = await this.guardiansOf(s, kids);
        if (parents.length) demoNotify.add(parents, { kind: 'ph-on-thi', title: `Con có bài ôn thi mới: ${out.title}`, body: `${out.setIds.length} vòng.${due}`, link: '/phu-huynh', ref: { assignmentId: out.id } });
      }
    }
    return this.asgSummary(s, out, now);
  }
  async deleteAssignment(id: string): Promise<void> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const old = this.asgs(s).find((x) => x.id === id);
    if (!old) return;
    if (old.createdBy !== me.id && me.role !== 'admin') throw friendly('Chỉ thầy/cô giao bài này mới xoá được.');
    noteGone(s, this.goneAsg(old, now), 'xoa', now);
    writeJson(s, K.asg, this.asgs(s).filter((x) => x.id !== id));
    // Bài làm vẫn giữ (tính vào luyện tự do), chỉ bỏ gắn với bài giao.
    writeJson(s, K.attempts, this.attempts(s).map((a) => (a.assignmentId === id ? { ...a, assignmentId: undefined } : a)));
    demoNotify.forget('giao', id);
  }
  private goneAsg(g: OnThiAssignment, now: Date) {
    return { kind: 'onthi' as const, id: g.id, targets: g.targets, was: !!g.withdrawnAt, quiet: g.latePolicy === 'lock' && !!g.dueAt && Date.parse(g.dueAt) < now.getTime() };
  }
  async withdrawAssignment(id: string, on: boolean): Promise<void> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    const list = this.asgs(s);
    const old = list.find((x) => x.id === id);
    if (!old || (old.createdBy !== me.id && me.role !== 'admin')) throw friendly('Không tìm thấy bài này, hoặc thầy/cô không có quyền rút.');
    noteGone(s, this.goneAsg(old, now), on ? 'rut' : null, now);
    writeJson(s, K.asg, list.map((x) => (x.id === id ? pulled(x, on, now) : x)));
    if (on) demoNotify.forget('giao', id);
  }
  async assignmentReport(id: string): Promise<OnThiAssignReport> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const asg = this.asgs(s).find((x) => x.id === id);
    if (!asg || !(await this.canSee(me, asg))) throw friendly('Không tìm thấy bài giao này.');
    const people = await this.targetStudents(asg);
    const mine = me.role === 'admin' || asg.createdBy === me.id ? null : new Set((await this.ds.listClasses()).filter((c) => teachesClass(c, me.id)).map((c) => c.id));
    const log = readJson<Record<string, Record<string, string>>>(s, K.remind, {})[asg.id] ?? {};
    const rows = people.filter((x) => !mine || mine.has(x.classId)).map(({ p, classId, className }) => ({
      studentId: p.id, name: p.name, classId, className, extra: asg.extra?.[p.id] ?? 0, ...(log[p.id] ? { remindedAt: log[p.id] } : {}), ...this.progress(s, asg, p.id, now),
    }));
    return { assignment: await this.asgSummary(s, asg, now), students: rows };
  }
  async grantAttempts(assignmentId: string, studentId: string, add = 1): Promise<void> {
    const me = await this.staff();
    const { s } = await this.kv();
    const list = this.asgs(s);
    const asg = list.find((x) => x.id === assignmentId);
    if (!asg || !(await this.canSee(me, asg))) throw friendly('Không tìm thấy bài giao này.');
    if (!(await this.targetStudents(asg)).some((x) => x.p.id === studentId)) throw friendly('Em này không thuộc bài giao.');
    const n = Math.max(0, Math.min(20, (asg.extra?.[studentId] ?? 0) + Math.round(add)));
    writeJson(s, K.asg, list.map((x) => (x.id === assignmentId ? { ...x, extra: { ...(x.extra ?? {}), [studentId]: n } } : x)));
  }
  /** Em thuộc bài giao mà thầy/cô này được thao tác (người giao, quản trị, hoặc dạy lớp của em). */
  private async mayTouch(me: Profile, asg: OnThiAssignment): Promise<Map<string, { p: Profile; classId: string }>> {
    const people = await this.targetStudents(asg);
    const full = me.role === 'admin' || asg.createdBy === me.id;
    const mine = full ? null : new Set((await this.ds.listClasses()).filter((c) => teachesClass(c, me.id)).map((c) => c.id));
    return new Map(people.filter((x) => !mine || mine.has(x.classId)).map((x) => [x.p.id, x]));
  }
  async extendDue(assignmentId: string, studentIds: string[], dueAt: string | null): Promise<number> {
    const me = await this.staff();
    const { s } = await this.kv();
    const list = this.asgs(s);
    const asg = list.find((x) => x.id === assignmentId);
    if (!asg || !(await this.canSee(me, asg))) throw friendly('Không tìm thấy bài giao này.');
    if (!asg.dueAt) throw friendly('Bài giao này không có hạn nộp nên không cần gia hạn.');
    if (!studentIds.length) throw friendly('Chọn ít nhất một em.');
    if (dueAt !== null && (Number.isNaN(Date.parse(dueAt)) || Date.parse(dueAt) <= Date.parse(asg.openAt))) throw friendly('Hạn riêng phải sau thời điểm mở bài.');
    const may = await this.mayTouch(me, asg);
    if (studentIds.some((id) => !may.has(id))) throw friendly('Có em không thuộc bài giao hoặc thầy/cô chưa dạy lớp của em.');
    const ext = { ...(asg.dueExt ?? {}) };
    for (const id of studentIds) { if (dueAt === null) delete ext[id]; else ext[id] = new Date(dueAt).toISOString(); }
    writeJson(s, K.asg, list.map((x) => (x.id === assignmentId ? { ...x, dueExt: ext } : x)));
    return studentIds.length;
  }
  async remind(assignmentId: string, studentIds?: string[]): Promise<{ sent: number; skipped: number }> {
    const me = await this.staff();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const asg = this.asgs(s).find((x) => x.id === assignmentId);
    if (!asg || !(await this.canSee(me, asg))) throw friendly('Không tìm thấy bài giao này.');
    if (now.getTime() < Date.parse(asg.openAt)) throw friendly('Bài chưa mở, chưa nhắc được.');
    const all = readJson<Record<string, Record<string, string>>>(s, K.remind, {});
    const log = { ...(all[asg.id] ?? {}) };
    let sent = 0;
    let skipped = 0;
    const fmt = (iso: string) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
    for (const [id, x] of await this.mayTouch(me, asg)) {
      if (studentIds?.length && !studentIds.includes(id)) continue;
      const pr = this.progress(s, asg, id, now);
      const last = log[id] ? Date.parse(log[id]) : 0;
      if ((pr.state !== 'open' && pr.state !== 'late') || now.getTime() - last < REMIND_GAP_MS) { skipped++; continue; }
      const due = pr.dueExt ?? asg.dueAt;
      const body = `Còn ${pr.total - pr.done} vòng chưa xong${due ? `. Hạn ${fmt(due)}` : ''}.`;
      demoNotify.add([id], { kind: 'hs-han-bai', title: `Thầy/cô nhắc: ${asg.title}`, body: `${body} Em làm tiếp nhé!`, link: `/on-thi/giao/${asg.id}`, ref: { assignmentId: asg.id } });
      if (asg.notifyParents) {
        const parents = await this.guardiansOf(s, [id]);
        if (parents.length) demoNotify.add(parents, { kind: 'ph-han-bai', title: `${x.p.name} chưa xong bài ôn thi: ${asg.title}`, body, link: '/phu-huynh', ref: { studentId: id, assignmentId: asg.id } });
      }
      log[id] = now.toISOString();
      sent++;
    }
    writeJson(s, K.remind, { ...all, [asg.id]: log });
    return { sent, skipped };
  }
  async studentAttempts(assignmentId: string, studentId: string): Promise<OnThiAttemptRow[]> {
    const me = await this.me();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const asg = this.asgs(s).find((x) => x.id === assignmentId);
    if (!asg) throw friendly('Không tìm thấy bài giao này.');
    if (me.id !== studentId && !(isStaff(me) && (await this.canSee(me, asg)))) throw friendly('Không xem được bài của bạn khác.');
    const sets = new Map(this.sets(s).map((x) => [x.id, x]));
    return this.attempts(s)
      .filter((a) => a.assignmentId === assignmentId && a.studentId === studentId && a.status === 'submitted')
      .sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))
      .map((a) => {
        const st = sets.get(a.setId);
        return {
          attemptId: a.id, setId: a.setId, setTitle: st?.title ?? '', score: a.score ?? 0, maxScore: a.maxScore ?? 0, passed: !!st && (a.score ?? 0) >= st.passScore,
          correct: a.correct ?? 0, wrong: a.wrong ?? 0, skipped: a.skipped ?? 0, durationMs: a.durationMs ?? 0, submittedAt: a.submittedAt ?? '',
        };
      });
  }

  /* ---------------- học sinh ---------------- */
  async myAssignments(): Promise<OnThiMyAssignment[]> {
    const me = await this.student();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const out: OnThiMyAssignment[] = [];
    for (const a of this.asgs(s)) {
      if (a.withdrawnAt || a.grade !== me.grade || !isTargeted(a, me.id, me.classId)) continue;
      const pr = this.progress(s, a, me.id, now);
      const due = pr.dueExt ?? a.dueAt ?? null;
      if (due && now.getTime() - Date.parse(due) > 14 * DAY) continue;
      if (pr.state === 'done' && !a.dueAt && now.getTime() - Date.parse(a.createdAt ?? a.openAt) > 30 * DAY) continue;
      out.push({
        assignment: { id: a.id, title: a.title, style: a.style, grade: a.grade, openAt: a.openAt, dueAt: due, maxAttempts: a.maxAttempts, unlock: a.unlock, latePolicy: a.latePolicy, ...(a.createdByName ? { createdByName: a.createdByName } : {}) },
        ...pr,
      });
    }
    return out.sort((x, y) => STATE_ORDER[x.state] - STATE_ORDER[y.state] || (x.assignment.dueAt ?? '9').localeCompare(y.assignment.dueAt ?? '9') || x.assignment.openAt.localeCompare(y.assignment.openAt));
  }
  private visibleSets(s: KVStorage, me: Profile, style?: OnThiStyle): OnThiSet[] {
    return this.sets(s).filter((x) => x.status === 'published' && x.grade === me.grade && (!style || x.style === style));
  }
  async myCards(style: OnThiStyle): Promise<OnThiCard[]> {
    const me = await this.student();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const sets = this.visibleSets(s, me, style);
    const mine = this.attempts(s).filter((a) => a.studentId === me.id);
    const setOf = new Map(sets.map((x) => [x.id, x]));
    return buildCards(
      sets,
      (id) => this.best(mine.filter((a) => a.setId === id), setOf.get(id)!),
      (id) => mine.filter((a) => a.setId === id && a.status === 'submitted').length,
      (id) => {
        const a = mine.find((x) => x.setId === id && x.status === 'in-progress');
        return a ? { attemptId: a.id, deadlineAt: a.deadlineAt } : undefined;
      },
    );
  }
  async start(setId: string, assignmentId?: string): Promise<OnThiSession> {
    const me = await this.student();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    let a = this.attempts(s).find((x) => x.setId === setId && x.studentId === me.id && x.status === 'in-progress');
    let set: OnThiSet | undefined;
    if (assignmentId) {
      const asg = this.asgs(s).find((x) => x.id === assignmentId);
      if (!asg || asg.withdrawnAt || asg.grade !== me.grade || !isTargeted(asg, me.id, me.classId) || !asg.setIds.includes(setId)) throw friendly('Không tìm thấy bài được giao này.');
      set = this.sets(s).find((x) => x.id === setId);
      if (!set) throw friendly('Không tìm thấy bài luyện này.');
      if (!a || a.assignmentId !== assignmentId) {
        const pr = this.progress(s, asg, me.id, now);
        const k = asg.setIds.indexOf(setId);
        const round = pr.rounds.find((r) => r.setId === setId);
        if (!round?.open) {
          if (pr.state === 'upcoming') throw friendly('Bài này chưa mở.');
          if (pr.state === 'closed') throw friendly('Đã hết hạn làm bài này.');
          const need = pr.rounds.findIndex((r, i) => i < k && !r.done);
          if (need >= 0) throw friendly(`Em cần hoàn thành vòng ${need + 1} trước nhé.`);
          throw friendly('Em đã hết lượt làm vòng này. Em nhờ thầy/cô cho làm thêm nhé.');
        }
        if (a && !a.assignmentId) { a = { ...a, assignmentId }; this.putAttempt(s, a); }
      }
      if (!a) {
        a = {
          id: uid('oa'), setId, studentId: me.id, assignmentId, startedAt: now.toISOString(),
          deadlineAt: new Date(now.getTime() + set.minutes * 60_000).toISOString(), submittedAt: null, status: 'in-progress', answers: {},
        };
        this.putAttempt(s, a);
      }
    } else {
      set = this.visibleSets(s, me).find((x) => x.id === setId) ?? (a ? this.sets(s).find((x) => x.id === setId) : undefined);
      if (!set) throw friendly('Không tìm thấy bài luyện này.');
      const card = (await this.myCards(set.style)).find((c) => c.setId === setId);
      if (!a) {
        if (card?.locked) throw friendly(`Em cần đạt bài "${card.lockedBy}" trước nhé.`);
        a = {
          id: uid('oa'), setId, studentId: me.id, startedAt: now.toISOString(),
          deadlineAt: new Date(now.getTime() + set.minutes * 60_000).toISOString(), submittedAt: null, status: 'in-progress', answers: {},
        };
        this.putAttempt(s, a);
      }
    }
    const items = (await this.ds.getItems(set.itemIds)).map(strip);
    return {
      attemptId: a.id, setId, ...(a.assignmentId ? { assignmentId: a.assignmentId } : {}), style: set.style, title: set.title, minutes: set.minutes, points: set.points,
      maxScore: Math.round(set.itemIds.length * set.points * 100) / 100, passScore: set.passScore,
      startedAt: a.startedAt, deadlineAt: a.deadlineAt, serverNow: now.toISOString(), items, answers: clone(a.answers),
    };
  }
  async saveAnswer(attemptId: string, itemId: string, answer: OnThiSavedAnswer): Promise<void> {
    const me = await this.student();
    const { s, now } = await this.kv();
    const a = this.attempts(s).find((x) => x.id === attemptId && x.studentId === me.id);
    if (!a || a.status !== 'in-progress') throw friendly('Bài này đã nộp rồi.');
    if (Date.parse(a.deadlineAt) + ONTHI_GRACE_MS < now.getTime()) throw friendly('Đã hết giờ làm bài.');
    const set = this.sets(s).find((x) => x.id === a.setId);
    if (!set?.itemIds.includes(itemId)) throw friendly('Câu này không có trong bài.');
    this.putAttempt(s, { ...a, answers: { ...a.answers, [itemId]: { response: answer.response ?? null, ms: Math.max(0, Math.round(answer.ms)) } } });
  }
  async submit(attemptId: string): Promise<OnThiResult> {
    const me = await this.student();
    const { s, now } = await this.kv();
    const a = this.attempts(s).find((x) => x.id === attemptId && x.studentId === me.id);
    if (!a) throw friendly('Không tìm thấy bài làm.');
    const prevBest = this.best(this.attempts(s).filter((x) => x.setId === a.setId && x.studentId === me.id && x.id !== a.id), this.sets(s).find((x) => x.id === a.setId)!);
    const done = a.status === 'submitted' ? a : await this.finalize(s, a, now);
    return this.resultOf(s, done, prevBest);
  }
  async result(attemptId: string): Promise<OnThiResult> {
    const me = await this.me();
    const { s } = await this.kv();
    const a = this.attempts(s).find((x) => x.id === attemptId && (x.studentId === me.id || isStaff(me)));
    if (!a || a.status !== 'submitted') throw friendly('Bài này chưa nộp.');
    return this.resultOf(s, a);
  }
  private async resultOf(s: KVStorage, a: Attempt, prevBest?: OnThiBest): Promise<OnThiResult> {
    const set = this.sets(s).find((x) => x.id === a.setId)!;
    const mine = this.attempts(s).filter((x) => x.setId === a.setId && x.studentId === a.studentId);
    const best = this.best(mine, set);
    const items = set.revealAnswers ? await this.ds.getItems(set.itemIds) : [];
    const score = a.score ?? 0;
    return {
      attemptId: a.id, setId: set.id, ...(a.assignmentId ? { assignmentId: a.assignmentId } : {}), style: set.style, title: set.title, score, maxScore: a.maxScore ?? 0, passScore: set.passScore,
      passed: score >= set.passScore, correct: a.correct ?? 0, wrong: a.wrong ?? 0, skipped: a.skipped ?? 0, durationMs: a.durationMs ?? 0,
      submittedAt: a.submittedAt ?? '', items: clone(a.items ?? []),
      responses: Object.fromEntries(Object.entries(a.answers).map(([k, v]) => [k, v.response])),
      ...(set.revealAnswers ? { keys: Object.fromEntries(items.map((i) => [i.id, (i as Item & { key?: unknown }).key ?? null])) } : {}),
      best: best?.score ?? score, newBest: !!prevBest && compareOnThi(this.bestOf(a, set), prevBest) < 0,
    };
  }
  async board(setId: string): Promise<OnThiBoard> {
    const me = await this.me();
    const { s, now } = await this.kv();
    await this.finalizeOverdue(s, now);
    const set = this.sets(s).find((x) => x.id === setId);
    if (!set) throw friendly('Không tìm thấy bài luyện này.');
    if (!isStaff(me) && !set.showBoard) return { setId, total: 0, rows: [], me: null, hidden: true };
    const people = await this.gradeStudents(set.grade);
    const classes = new Map((await this.ds.listClasses()).map((c) => [c.id, c.name]));
    const all = this.attempts(s).filter((a) => a.setId === setId);
    const rows = rankRows(people.flatMap((p) => {
      const b = this.best(all.filter((a) => a.studentId === p.id), set);
      return b ? [{ studentId: p.id, name: p.name, ...(p.classId ? { className: classes.get(p.classId) } : {}), mascot: p.avatarMascot, color: p.avatarColor, score: b.score, durationMs: b.durationMs, wrong: b.wrong, at: b.at }] : [];
    })).map(({ at: _at, ...r }) => r);
    const mineRow = rows.find((r) => r.studentId === me.id) ?? null;
    return { setId, total: rows.length, rows: isStaff(me) ? rows : rows.slice(0, 10), me: mineRow };
  }
  async practiceTypes(style: OnThiStyle): Promise<{ type: ItemType; count: number }[]> {
    const me = await this.student();
    const { s } = await this.kv();
    const ids = [...new Set(this.visibleSets(s, me, style).flatMap((x) => x.itemIds))];
    const items = await this.ds.getItems(ids);
    const count = new Map<ItemType, number>();
    for (const i of items) count.set(i.type, (count.get(i.type) ?? 0) + 1);
    return [...count.entries()].map(([type, n]) => ({ type, count: n }));
  }
  async practiceItems(style: OnThiStyle, type: ItemType): Promise<Item[]> {
    const me = await this.student();
    const { s } = await this.kv();
    const ids = [...new Set(this.visibleSets(s, me, style).flatMap((x) => x.itemIds))];
    const items = (await this.ds.getItems(ids)).filter((i) => i.type === type);
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    // Chế độ demo giữ đáp án để chấm trên máy (submitAnswer của demo cũng chấm trên máy).
    return items.slice(0, ONTHI_PRACTICE_SIZE);
  }
}
