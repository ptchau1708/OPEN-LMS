/** Chế độ phòng thi ở bản demo: ghi vào kho localStorage của DemoDataSource (khóa `guard.*`). */
import {
  GUARD_EVENT_KINDS, readGuard, type Assignment, type DataSource, type GuardEvent, type GuardLogRow, type GuardRef, type GuardService, type GuardState, type Profile,
} from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { readJson, writeJson, type KVStorage } from '../storage';
import { MAX_GUARD_EVENTS } from './book';

const K = { log: 'guard.log', seen: 'guard.seen', done: 'guard.done' } as const;
/** Không thấy em trong ngần này thì coi như em đã thôi làm (bài giảng, trò chơi không có giờ nộp). */
export const GUARD_SEEN_MS = 10 * 60_000;
type Log = Record<string, Record<string, GuardLogRow[]>>;
type Seen = Record<string, { ref: string; attemptId?: string; at: number }>;
interface Run { id: string; studentId: string; status: string; attemptNo?: number; setId?: string; assignmentId?: string; examId?: string }

const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });
const keyOf = (r: GuardRef) => `${r.work}:${r.id}`;
const STORE = { exam: 'exam.exams', asg: 'assignments', onthi: 'onthi.assignments' } as const;
const RUNS = { exam: 'exam.attempts', asg: 'qpack.attempts', onthi: 'onthi.attempts' } as const;

type Given = { id: string; guard?: unknown; setIds?: string[] } & Partial<Assignment>;
const given = (s: KVStorage, r: GuardRef): Given | undefined => readJson<Given[]>(s, STORE[r.work], []).find((x) => x.id === r.id);
const runs = (s: KVStorage, r: GuardRef): Run[] => readJson<Run[]>(s, RUNS[r.work], []);

/** Em đang làm một bài bật chế độ phòng thi: gợi ý AI tắt ở mọi nơi trong app. */
export function demoGuardBusy(s: KVStorage, studentId: string, now: Date): boolean {
  const x = readJson<Seen>(s, K.seen, {})[studentId];
  if (!x || now.getTime() - x.at > GUARD_SEEN_MS) return false;
  const [work, ...id] = x.ref.split(':');
  const ref = { work, id: id.join(':') } as GuardRef;
  if (!readGuard(given(s, ref)?.guard)?.on) return false;
  return !x.attemptId || runs(s, ref).some((a) => a.id === x.attemptId && a.status === 'in-progress');
}

export class DemoGuardService implements GuardService {
  constructor(private ds: DataSource) {}
  private async ctx(): Promise<{ s: KVStorage; now: Date; me: Profile }> {
    const { storage, now } = await (this.ds as DemoDataSource).schoolKv();
    const me = await this.ds.getCurrentUser();
    if (!me) throw friendly('Em đăng nhập lại nhé.');
    return { s: storage, now: now(), me };
  }
  private mark(s: KVStorage, me: Profile, ref: GuardRef, attemptId: string | undefined, now: Date): void {
    writeJson(s, K.seen, { ...readJson<Seen>(s, K.seen, {}), [me.id]: { ref: keyOf(ref), ...(attemptId ? { attemptId } : {}), at: now.getTime() } });
  }
  private own(s: KVStorage, me: Profile, ref: GuardRef, attemptId?: string): Run | undefined {
    if (!attemptId) return undefined;
    const a = runs(s, ref).find((x) => x.id === attemptId && x.studentId === me.id && (x.examId ?? x.assignmentId) === ref.id);
    if (!a) throw friendly('Không tìm thấy bài làm của em.');
    return a;
  }
  async state(ref: GuardRef, opts: { attemptId?: string; enter?: boolean } = {}): Promise<GuardState> {
    const { s, now, me } = await this.ctx();
    const g = readGuard(given(s, ref)?.guard);
    if (!g?.on) return { settings: null, serverNow: now.toISOString(), events: [] };
    this.own(s, me, ref, opts.attemptId);
    if (opts.attemptId || opts.enter) this.mark(s, me, ref, opts.attemptId, now);
    const mine = readJson<Log>(s, K.log, {})[keyOf(ref)]?.[me.id] ?? [];
    return {
      settings: g, serverNow: now.toISOString(),
      events: mine.filter((e) => e.attemptId === opts.attemptId).map(({ attemptId: _a, part: _p, ...e }) => { void _a; void _p; return e; }),
      ...(readJson<Record<string, string[]>>(s, K.done, {})[keyOf(ref)]?.includes(me.id) ? { done: true } : {}),
    };
  }
  async log(ref: GuardRef, events: GuardEvent[], opts: { attemptId?: string; done?: boolean } = {}): Promise<void> {
    const { s, now, me } = await this.ctx();
    const x = given(s, ref);
    if (!readGuard(x?.guard)?.on) return;
    const run = this.own(s, me, ref, opts.attemptId);
    const part = run ? (ref.work === 'onthi' ? (x?.setIds ?? []).indexOf(run.setId ?? '') + 1 : run.attemptNo) : undefined;
    const log = readJson<Log>(s, K.log, {});
    const list = [...(log[keyOf(ref)]?.[me.id] ?? [])];
    for (const e of events) {
      if (!e.cid || !GUARD_EVENT_KINDS.includes(e.kind) || Number.isNaN(Date.parse(e.at))) continue;
      const i = list.findIndex((y) => y.cid === e.cid);
      // Chỉ thêm và kéo dài thời gian rời; không đổi loại, không xoá, không rút ngắn (như máy chủ).
      if (i >= 0) { if ((e.awayMs ?? -1) > (list[i]!.awayMs ?? -1)) list[i] = { ...list[i]!, awayMs: e.awayMs }; continue; }
      if (list.filter((y) => y.attemptId === opts.attemptId).length >= MAX_GUARD_EVENTS) continue;
      list.push({ cid: e.cid, kind: e.kind, at: e.at, ...(e.awayMs !== undefined ? { awayMs: Math.max(0, Math.round(e.awayMs)) } : {}), ...(e.itemId ? { itemId: e.itemId } : {}), ...(opts.attemptId ? { attemptId: opts.attemptId } : {}), ...(part ? { part } : {}) });
    }
    writeJson(s, K.log, { ...log, [keyOf(ref)]: { ...log[keyOf(ref)], [me.id]: list } });
    if (opts.done) {
      const d = readJson<Record<string, string[]>>(s, K.done, {});
      writeJson(s, K.done, { ...d, [keyOf(ref)]: [...new Set([...(d[keyOf(ref)] ?? []), me.id])] });
      const { [me.id]: _gone, ...rest } = readJson<Seen>(s, K.seen, {});
      void _gone;
      writeJson(s, K.seen, rest);
    } else this.mark(s, me, ref, opts.attemptId, now);
  }
  async report(ref: GuardRef): Promise<Record<string, GuardLogRow[]>> {
    const { s, me } = await this.ctx();
    if (me.role !== 'teacher' && me.role !== 'admin') throw friendly('Chỉ thầy/cô xem được.');
    return readJson<Log>(s, K.log, {})[keyOf(ref)] ?? {};
  }
}
