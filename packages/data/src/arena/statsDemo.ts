/**
 * Thống kê leo tháp, đấu 1–1, giải đấu ở bản demo (docs/DAU_TRUONG.md mục 6).
 *  - Lượt leo tháp em chơi trong bản demo ghi ở kho 'towerRuns' (giống _tower_log, tower_open của SQL 66).
 *  - Trận đấu lấy từ sự kiện 'duel:…', giải đấu lấy từ kho Đấu trường demo.
 *  - Học sinh mẫu có sẵn một ít lượt chơi cũ (sinh theo mã lớp nên lần nào mở cũng như nhau) để thầy/cô xem thử trang thống kê.
 */
import {
  TOWER_HEARTS,
  type ArenaClassStats, type ArenaPupilStats, type ArenaRange, type ArenaStatsService, type Cup, type DataSource, type Item, type LearningEvent, type Profile, type SubjectId,
} from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { DUEL_TYPES, duelPoints, seededRandom, seededShuffle } from '../duel/logic';
import { readJson, writeJson, type KVStorage } from '../storage';
import { buildArenaClass, buildArenaPupil, towerRunOf, type ArenaFacts, type DuelFact, type TowerFact } from './stats';
import { getArenaSource } from './source';

const KEY = 'towerRuns';
type StoredRun = TowerFact & { ended?: boolean };
const readRuns = (s: KVStorage) => readJson<StoredRun[]>(s, KEY, []);
const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });

/** Ghi một câu vào lượt đang leo; bỏ dở quá 30 phút thì mở lượt mới. */
export function demoTowerLog(s: KVStorage, userId: string, itemId: string, correct: boolean, now: Date): void {
  const runs = readRuns(s);
  let r = [...runs].reverse().find((x) => x.userId === userId && !x.ended && Date.parse(x.lastAt) > now.getTime() - 30 * 60_000);
  if (!r) {
    for (const x of runs) if (x.userId === userId) x.ended = true;
    r = { id: `thap-${userId}-${now.getTime()}`, userId, at: now.toISOString(), lastAt: now.toISOString(), answers: [] };
    runs.push(r);
  }
  r.answers.push({ itemId, correct }); r.lastAt = now.toISOString();
  if (r.answers.filter((a) => !a.correct).length >= TOWER_HEARTS) r.ended = true;
  writeJson(s, KEY, runs);
}

/* ------------------------------ lượt chơi mẫu ------------------------------ */
const hash = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };
const DAY = 86_400_000;
/** Học sinh có sẵn trong bản demo (u-hai4a1…); em thầy/cô tự thêm thì chưa chơi gì. */
const SEEDED = /^u-[a-z]+\d[a-z]\d+$/;
type Mini = Pick<Profile, 'id' | 'name'>;

export function seedArena(classId: string, className: string, pupils: Mini[], items: Item[], now: Date): { runs: TowerFact[]; duels: DuelFact[] } {
  const rnd = seededRandom(hash(classId));
  const pool = items.filter((i) => DUEL_TYPES.includes(i.type));
  const seeded = pupils.filter((p) => SEEDED.test(p.id));
  const out = { runs: [] as TowerFact[], duels: [] as DuelFact[] };
  if (pool.length < 5 || seeded.length < 3) return out;
  // Cứ bốn em thì có một em chưa chơi lần nào.
  const active = seededShuffle(seeded, hash(classId)).filter((_, i) => i % 4 !== 3);
  const level = new Map(active.map((p) => [p.id, 0.5 + rnd() * 0.42]));
  const pick = () => pool[Math.floor(rnd() * pool.length)]!;
  /** Một phần kiến thức cả lớp hay sai, để trang có gợi ý ôn tập. */
  const hard = pool[Math.floor(rnd() * pool.length)]!.skills?.[0];
  const answer = (id: string) => { const it = pick(); return { itemId: it.id, correct: rnd() < level.get(id)! - (hard && it.skills?.[0] === hard ? 0.3 : 0) }; };
  /** Buổi tối, giờ Việt Nam, cách đây `back` ngày. */
  const evening = (back: number) => { const vn = new Date(now.getTime() + 7 * 3_600_000 - back * DAY); return Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate(), 12, Math.floor(rnd() * 90)); };
  for (const p of active) {
    const n = 2 + Math.floor(rnd() * 7);
    for (let k = 0; k < n; k++) {
      const at = evening(1 + Math.floor(rnd() * 75));
      const answers: TowerFact['answers'] = [];
      const stop = rnd() < 0.2 ? 4 + Math.floor(rnd() * 8) : 36;
      while (answers.length < stop && answers.filter((a) => !a.correct).length < TOWER_HEARTS) answers.push(answer(p.id));
      out.runs.push({ id: `mau-t-${p.id}-${k}`, userId: p.id, at: new Date(at).toISOString(), lastAt: new Date(at + answers.length * 20_000).toISOString(), answers });
    }
  }
  const subjects = [...new Set(pool.map((i) => i.subject))];
  for (let k = 0; k < active.length * 2; k++) {
    const a = active[Math.floor(rnd() * active.length)]!;
    const bot = rnd() < 0.25;
    const b = bot ? undefined : active.filter((x) => x.id !== a.id)[Math.floor(rnd() * (active.length - 1))]!;
    const subject = subjects[Math.floor(rnd() * subjects.length)] as SubjectId;
    const own = pool.filter((i) => i.subject === subject);
    const set = seededShuffle(own, Math.floor(rnd() * 1e9)).slice(0, 7);
    const play = (p: number) => set.map((it) => ({ itemId: it.id, correct: rnd() < p, ms: 3000 + Math.floor(rnd() * 11_000) }));
    const A = play(level.get(a.id)!), B = play(b ? level.get(b.id)! : 0.6);
    const sum = (x: typeof A) => ({ correct: x.filter((y) => y.correct).length, points: x.reduce((s, y) => s + duelPoints(y.correct, y.ms), 0), ms: x.reduce((s, y) => s + y.ms, 0) });
    const sa = sum(A), sb = sum(B);
    const at = new Date(evening(1 + Math.floor(rnd() * 75))).toISOString();
    const side = (me: Mini, mine: typeof A, m: typeof sa, o: typeof sa, opp: string): DuelFact => ({
      id: `mau-d-${classId}-${k}`, userId: me.id, at, subject, bot, outcome: m.points > o.points ? 'win' : m.points < o.points ? 'lose' : 'draw', opponent: opp, ...(bot ? {} : { opponentClass: className }),
      total: set.length, correct: m.correct, opponentCorrect: o.correct, points: m.points, opponentPoints: o.points, answered: mine.length, ms: m.ms, answers: mine.map(({ itemId, correct }) => ({ itemId, correct })),
    });
    out.duels.push(side(a, A, sa, sb, b?.name ?? 'Bạn Robo'));
    if (b) out.duels.push(side(b, B, sb, sa, a.name));
  }
  return out;
}

/** Trận em đấu trong bản demo (duel/demo.ts ghi lúc kết thúc trận). */
interface DuelEventResponse { outcome?: DuelFact['outcome']; opponent?: string; opponentClass?: string; opponentCorrect?: number; points?: number; opponentPoints?: number; bot?: boolean; subject?: SubjectId; left?: 'em' | 'ban'; answers?: { itemId: string; correct: boolean; ms: number }[] }
export function duelFacts(events: LearningEvent[]): DuelFact[] {
  return events.filter((e) => e.verb === 'completed' && e.objectType === 'arena' && e.objectId.startsWith('duel:')).map((e) => {
    const r = (e.result?.response ?? {}) as DuelEventResponse;
    const a = r.answers ?? [];
    return {
      id: e.objectId.slice(5), userId: e.userId, at: e.at, subject: r.subject ?? 'khac', bot: !!r.bot, outcome: r.outcome ?? 'lose', opponent: r.bot ? 'Bạn Robo' : r.opponent || 'Bạn cùng lớp',
      ...(r.opponentClass ? { opponentClass: r.opponentClass } : {}), total: e.result?.total ?? a.length, correct: e.result?.correctCount ?? 0, opponentCorrect: r.opponentCorrect ?? 0,
      points: r.points ?? e.result?.score ?? 0, opponentPoints: r.opponentPoints ?? 0, ...(r.left ? { left: r.left } : {}),
      answered: a.length, ms: a.reduce((s, x) => s + x.ms, 0), answers: a.map(({ itemId, correct }) => ({ itemId, correct })),
    };
  });
}

/* ------------------------------ dịch vụ ------------------------------ */
export class DemoArenaStatsService implements ArenaStatsService {
  constructor(private ds: DataSource) {}
  private async facts(classId: string | undefined, cups: Cup[]): Promise<ArenaFacts> {
    const { storage, now } = await (this.ds as DemoDataSource).schoolKv();
    const [items, cls, pupils] = await Promise.all([this.ds.listItems(), classId ? this.ds.getClass(classId) : null, classId ? this.ds.listStudents(classId) : []]);
    const seed = cls ? seedArena(cls.id, cls.name, pupils, items.filter((i) => i.grade === cls.grade), now()) : { runs: [], duels: [] };
    const by = new Map(items.map((i) => [i.id, { subject: i.subject, ...(i.skills?.[0] ? { skill: i.skills[0] } : {}) }]));
    return { runs: [...seed.runs, ...readRuns(storage)], duels: [...seed.duels, ...duelFacts(readJson<LearningEvent[]>(storage, 'events', []))], cups, item: (id) => by.get(id) };
  }
  private async mine(classId: string | undefined, deny: string) {
    const [me, cls] = await Promise.all([this.ds.getCurrentUser(), classId ? this.ds.getClass(classId) : null]);
    if (!(me?.role === 'admin' || (me?.role === 'teacher' && !!cls && (cls.teacherId === me.id || !!cls.coTeacherIds?.includes(me.id))))) throw friendly(deny);
    return cls;
  }
  async classStats(classId: string, range: ArenaRange): Promise<ArenaClassStats> {
    const cls = await this.mine(classId, 'Chỉ thầy/cô của lớp mới xem được thống kê đấu trường.');
    if (!cls) throw friendly('Không tìm thấy lớp này.');
    return buildArenaClass(await this.facts(classId, await getArenaSource(this.ds).listCups()), cls.studentIds, range);
  }
  async pupilStats(studentId: string, range: ArenaRange): Promise<ArenaPupilStats> {
    const { storage } = await (this.ds as DemoDataSource).schoolKv();
    const u = readJson<Profile[]>(storage, 'users', []).find((x) => x.id === studentId);
    await this.mine(u?.classId, 'Không có quyền xem hồ sơ học sinh này.');
    return buildArenaPupil(await this.facts(u?.classId, await getArenaSource(this.ds).listCups()), studentId, range);
  }
  async towerOpen(): Promise<{ best: number }> {
    const [me, { storage }] = await Promise.all([this.ds.getCurrentUser(), (this.ds as DemoDataSource).schoolKv()]);
    if (!me) return { best: 0 };
    const runs = readRuns(storage);
    if (runs.some((r) => r.userId === me.id && !r.ended)) writeJson(storage, KEY, runs.map((r) => (r.userId === me.id ? { ...r, ended: true } : r)));
    return { best: runs.filter((r) => r.userId === me.id).reduce((m, r) => Math.max(m, towerRunOf(r).floors), 0) };
  }
}
