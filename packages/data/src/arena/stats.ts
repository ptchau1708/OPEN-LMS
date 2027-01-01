/**
 * Thống kê leo tháp, đấu 1–1, giải đấu (docs/DAU_TRUONG.md mục 6) — THUẦN, có kiểm thử.
 * Phần 1 gộp số liệu thô cho bản demo, cùng quy tắc với v2.arena_stats, v2.arena_stats_student (SQL 66).
 * Phần 2 (môn, mạch, biểu đồ, việc nên làm) dùng cho cả demo lẫn Supabase.
 */
import {
  SKILL_BY_CODE, SUBJECTS, towerFloors, TOWER_HEARTS,
  type ArenaClassStats, type ArenaCupRow, type ArenaDay, type ArenaDuelRow, type ArenaPlay, type ArenaPupilStats, type ArenaPupilTotals, type ArenaRange, type ArenaTally, type Cup, type CupPlace, type SubjectId, type TowerRun,
} from '@openedu/contracts';
import type { ExamAdvice } from '../exam/stats';

/* ------------------------------ 1. gộp số liệu thô (demo) ------------------------------ */
export interface ArenaAnswer { itemId: string; correct: boolean }
export interface TowerFact { id: string; userId: string; at: string; lastAt: string; answers: ArenaAnswer[] }
export interface DuelFact extends ArenaDuelRow { userId: string; answered: number; ms: number; answers: ArenaAnswer[] }
export interface ArenaFacts {
  runs: TowerFact[];
  duels: DuelFact[];
  cups: Cup[];
  item: (id: string) => { subject: SubjectId; skill?: string } | undefined;
}
const within = (at: string | undefined, r: ArenaRange) => { const t = Date.parse(at ?? ''); return !Number.isNaN(t) && (!r.from || t >= Date.parse(r.from)) && (!r.to || t < Date.parse(r.to)); };
const vnDay = (at: string) => new Date(Date.parse(at) + 7 * 3_600_000).toISOString().slice(0, 10);
const right = (a: ArenaAnswer[]) => a.filter((x) => x.correct).length;
const newer = (a: string | undefined, b: string | undefined) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);

export const towerRunOf = (f: TowerFact): TowerRun => {
  const correct = right(f.answers), answered = f.answers.length;
  return { id: f.id, at: f.at, floors: towerFloors(answered, correct), answered, correct, done: answered - correct >= TOWER_HEARTS };
};
const byNew = <T extends { at: string }>(list: T[]) => list.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
const emptyTotals = (userId: string): ArenaPupilTotals => ({
  userId, tower: { runs: 0, best: 0, floors: 0, answered: 0, correct: 0 }, duel: { played: 0, wins: 0, draws: 0, losses: 0, bot: 0, answered: 0, correct: 0, ms: 0 },
  cup: { cups: 0, played: 0, wins: 0, champion: 0, runnerUp: 0, third: 0, answered: 0, correct: 0 },
});

/** Các trận đã có kết quả của một em trong một giải. real = có thi đấu (không phải lượt miễn đấu, cũng không phải trận cả hai đều vắng). */
function cupMatches(c: Cup, userId: string, r: ArenaRange) {
  return c.matches.filter((m) => m.status === 'done' && (m.p1 === userId || m.p2 === userId) && within(m.decidedAt, r)).map((m) => ({
    at: m.decidedAt!, won: m.winner === userId, real: m.decidedBy === 'play' || m.decidedBy === 'walkover' || m.decidedBy === 'teacher',
    answered: m.result?.[userId]?.answered ?? 0, correct: m.result?.[userId]?.correct ?? 0,
  }));
}
function cupsOf(f: ArenaFacts, userId: string, r: ArenaRange): ArenaCupRow[] {
  return byNew(f.cups.filter((c) => (c.status === 'running' || c.status === 'finished') && c.players.some((p) => p.userId === userId)
    && (!r.to || Date.parse(c.startedAt ?? c.startAt) < Date.parse(r.to)) && (!r.from || !c.finishedAt || Date.parse(c.finishedAt) >= Date.parse(r.from))).map((c) => {
    const m = cupMatches(c, userId, r);
    const ended = c.status === 'finished' && !(r.to && Date.parse(c.finishedAt!) >= Date.parse(r.to));
    const place: CupPlace | undefined = !ended ? undefined : c.champion === userId ? 'vo-dich' : c.runnerUp === userId ? 'a-quan' : c.thirds.includes(userId) ? 'hang-ba' : undefined;
    const out = c.players.find((p) => p.userId === userId)?.outRound;
    return {
      id: c.id, title: c.title, at: c.startedAt ?? c.startAt, subject: c.subject, scope: c.scope, status: c.status, rounds: c.rounds, ...(place ? { place } : {}), ...(out ? { outRound: out } : {}),
      played: m.filter((x) => x.real).length, wins: m.filter((x) => x.real && x.won).length, answered: m.reduce((s, x) => s + x.answered, 0), correct: m.reduce((s, x) => s + x.correct, 0),
    };
  }));
}

function pupilOf(f: ArenaFacts, userId: string, r: ArenaRange): { totals: ArenaPupilTotals; runs: TowerRun[]; duels: DuelFact[]; cups: ArenaCupRow[]; facts: TowerFact[] } {
  const t = emptyTotals(userId);
  const facts = f.runs.filter((x) => x.userId === userId && x.answers.length && within(x.at, r));
  const runs = byNew(facts.map(towerRunOf));
  const duels = byNew(f.duels.filter((x) => x.userId === userId && within(x.at, r)));
  const cups = cupsOf(f, userId, r);
  for (const x of runs) { t.tower.runs++; t.tower.best = Math.max(t.tower.best, x.floors); t.tower.floors += x.floors; t.tower.answered += x.answered; t.tower.correct += x.correct; }
  for (const x of duels) {
    t.duel.played++; t.duel[x.outcome === 'win' ? 'wins' : x.outcome === 'draw' ? 'draws' : 'losses']++; if (x.bot) t.duel.bot++;
    t.duel.answered += x.answered; t.duel.correct += x.correct; t.duel.ms += x.ms;
  }
  for (const x of cups) {
    t.cup.cups++; t.cup.played += x.played; t.cup.wins += x.wins; t.cup.answered += x.answered; t.cup.correct += x.correct;
    if (x.place) t.cup[x.place === 'vo-dich' ? 'champion' : x.place === 'a-quan' ? 'runnerUp' : 'third']++;
  }
  let last = facts.reduce<string | undefined>((a, x) => newer(a, x.lastAt), undefined);
  last = newer(last, duels[0]?.at);
  for (const c of f.cups) if (c.status === 'running' || c.status === 'finished') for (const m of cupMatches(c, userId, r)) if (m.answered) last = newer(last, m.at);
  if (last) t.lastAt = last;
  return { totals: t, runs, duels, cups, facts };
}

function talliesOf(f: ArenaFacts, list: { userId: string; facts: TowerFact[]; duels: DuelFact[]; cups: ArenaCupRow[] }[]): ArenaTally[] {
  const m = new Map<string, ArenaTally & { who: Set<string> }>();
  const add = (play: ArenaPlay, userId: string, subject: SubjectId, skill: string | undefined, n: number, correct: number) => {
    if (!n) return;
    const key = `${play}|${subject}|${skill ?? ''}`;
    const x = m.get(key) ?? { play, subject, ...(skill ? { skill } : {}), n: 0, correct: 0, who: new Set<string>() };
    x.n += n; x.correct += correct; x.who.add(userId); m.set(key, x);
  };
  for (const p of list) {
    for (const r of p.facts) for (const a of r.answers) { const i = f.item(a.itemId); add('thap', p.userId, i?.subject ?? 'khac', i?.skill, 1, a.correct ? 1 : 0); }
    for (const d of p.duels) for (const a of d.answers) { const i = f.item(a.itemId); add('dau', p.userId, i?.subject ?? d.subject, i?.skill, 1, a.correct ? 1 : 0); }
    for (const c of p.cups) add('giai', p.userId, c.subject, undefined, c.answered, c.correct);
  }
  return [...m.values()].map(({ who, ...t }) => ({ ...t, pupils: who.size }));
}

export function buildArenaClass(f: ArenaFacts, userIds: string[], r: ArenaRange): ArenaClassStats {
  const list = userIds.map((userId) => ({ userId, ...pupilOf(f, userId, r) }));
  const days = new Map<string, ArenaDay & { who: Set<string> }>();
  const hit = (k: 'tower' | 'duel' | 'cup', userId: string, at: string) => {
    const day = vnDay(at);
    const x = days.get(day) ?? { day, tower: 0, duel: 0, cup: 0, pupils: 0, who: new Set<string>() };
    x[k]++; x.who.add(userId); days.set(day, x);
  };
  for (const p of list) {
    for (const x of p.runs) hit('tower', p.userId, x.at);
    for (const x of p.duels) hit('duel', p.userId, x.at);
    for (const c of f.cups) if (c.status === 'running' || c.status === 'finished') for (const m of cupMatches(c, p.userId, r)) if (m.real && m.answered) hit('cup', p.userId, m.at);
  }
  return {
    pupils: list.map((x) => x.totals), tallies: talliesOf(f, list),
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map(({ who, ...d }) => ({ ...d, pupils: who.size })),
  };
}

export function buildArenaPupil(f: ArenaFacts, userId: string, r: ArenaRange): ArenaPupilStats {
  const p = pupilOf(f, userId, r);
  return {
    totals: p.totals, tallies: talliesOf(f, [{ userId, ...p }]), runs: p.runs.slice(0, 200),
    duels: p.duels.slice(0, 200).map(({ userId: _u, answers: _a, answered: _n, ms: _m, ...d }) => d), cups: p.cups,
  };
}

/* ------------------------------ 2. đọc số liệu ------------------------------ */
export const arenaRate = (correct: number, n: number): number | null => (n ? correct / n : null);
/** Số lần em chơi: lượt leo, trận đấu, trận giải. */
export const arenaPlays = (t: ArenaPupilTotals): number => t.tower.runs + t.duel.played + t.cup.played;
export const arenaAnswered = (t: ArenaPupilTotals) => ({ n: t.tower.answered + t.duel.answered + t.cup.answered, correct: t.tower.correct + t.duel.correct + t.cup.correct });
/** Trung bình số tầng mỗi lượt. */
export const meanFloors = (t: ArenaPupilTotals): number | null => (t.tower.runs ? t.tower.floors / t.tower.runs : null);
export const CUP_PLACE_LABEL: Record<CupPlace, string> = { 'vo-dich': 'Vô địch', 'a-quan': 'Á quân', 'hang-ba': 'Hạng ba' };
/** "1 vô địch, 2 hạng ba"; chưa có thì chuỗi rỗng. */
export const medalText = (c: ArenaPupilTotals['cup']): string =>
  [c.champion ? `${c.champion} vô địch` : '', c.runnerUp ? `${c.runnerUp} á quân` : '', c.third ? `${c.third} hạng ba` : ''].filter(Boolean).join(', ');
/** Kết quả một giải: hạng đạt được, hoặc dừng ở vòng nào. */
export function cupResultText(c: Pick<ArenaCupRow, 'place' | 'outRound' | 'rounds' | 'status'>): string {
  if (c.place) return CUP_PLACE_LABEL[c.place];
  if (c.outRound) return c.outRound === c.rounds ? 'Vào chung kết' : c.outRound === c.rounds - 1 ? 'Vào bán kết' : `Dừng ở vòng ${c.outRound}`;
  return c.status === 'running' ? 'Còn trong giải' : '—';
}

export interface ArenaClassTotals {
  /** Số em có chơi. */
  played: number; plays: number;
  tower: ArenaPupilTotals['tower'] & { pupils: number };
  duel: ArenaPupilTotals['duel'] & { pupils: number };
  cup: ArenaPupilTotals['cup'] & { pupils: number };
  answered: number; correct: number;
}
export function arenaClassTotals(list: ArenaPupilTotals[]): ArenaClassTotals {
  const z = emptyTotals('');
  const t: ArenaClassTotals = { played: 0, plays: 0, tower: { ...z.tower, pupils: 0 }, duel: { ...z.duel, pupils: 0 }, cup: { ...z.cup, pupils: 0 }, answered: 0, correct: 0 };
  for (const p of list) {
    const n = arenaPlays(p), a = arenaAnswered(p);
    if (n) t.played++;
    t.plays += n; t.answered += a.n; t.correct += a.correct;
    if (p.tower.runs) t.tower.pupils++;
    if (p.duel.played) t.duel.pupils++;
    if (p.cup.cups) t.cup.pupils++;
    for (const k of ['runs', 'floors', 'answered', 'correct'] as const) t.tower[k] += p.tower[k];
    t.tower.best = Math.max(t.tower.best, p.tower.best);
    for (const k of ['played', 'wins', 'draws', 'losses', 'bot', 'answered', 'correct', 'ms'] as const) t.duel[k] += p.duel[k];
    for (const k of ['cups', 'played', 'wins', 'champion', 'runnerUp', 'third', 'answered', 'correct'] as const) t.cup[k] += p.cup[k];
  }
  return t;
}

export interface ArenaSubjectStat { subject: SubjectId; n: number; correct: number; p: number }
export function arenaSubjects(t: ArenaTally[]): ArenaSubjectStat[] {
  const m = new Map<SubjectId, { n: number; correct: number }>();
  for (const x of t) { const y = m.get(x.subject) ?? { n: 0, correct: 0 }; y.n += x.n; y.correct += x.correct; m.set(x.subject, y); }
  return [...m].map(([subject, v]) => ({ subject, ...v, p: v.correct / v.n })).sort((a, b) => b.n - a.n || a.subject.localeCompare(b.subject));
}
export interface ArenaTopicStat { key: string; subject: SubjectId; label: string; skills: string[]; n: number; correct: number; p: number }
/** Gộp theo mạch kiến thức; câu chưa gắn kĩ năng thì không có ở đây. Phần đúng ít đứng trước. */
export function arenaTopics(t: ArenaTally[]): ArenaTopicStat[] {
  const m = new Map<string, Omit<ArenaTopicStat, 'p'>>();
  for (const x of t) {
    const label = x.skill ? SKILL_BY_CODE[x.skill]?.topic : undefined;
    if (!label) continue;
    const key = `${x.subject}|${label}`;
    const y = m.get(key) ?? { key, subject: x.subject, label, skills: [], n: 0, correct: 0 };
    y.n += x.n; y.correct += x.correct; if (!y.skills.includes(x.skill!)) y.skills.push(x.skill!);
    m.set(key, y);
  }
  return [...m.values()].map((x) => ({ ...x, p: x.correct / x.n })).sort((a, b) => a.p - b.p || b.n - a.n);
}

/* ------------------------------ biểu đồ số lượt chơi ------------------------------ */
export type ArenaPeriod = 'tuan' | 'thang' | 'hoc-ki' | 'het';
export interface ArenaBucket { key: string; label: string; title: string; tower: number; duel: number; cup: number; total: number }
const DAY = 86_400_000;
const dayMs = (d: string) => Date.parse(`${d}T00:00:00Z`);
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const mondayOf = (d: string) => isoDay(dayMs(d) - ((new Date(dayMs(d)).getUTCDay() + 6) % 7) * DAY);
/** Đợt Tuần: mỗi cột một ngày. Tháng: mỗi cột một tuần. Học kì, tất cả: mỗi cột một tháng. Không vẽ cột của ngày chưa tới. */
export function arenaBuckets(days: ArenaDay[], kind: ArenaPeriod, range: ArenaRange, now = new Date()): ArenaBucket[] {
  const today = vnDay(now.toISOString());
  const first = range.from ? vnDay(range.from) : days[0]?.day;
  if (!first) return [];
  const end = range.to ? vnDay(new Date(Date.parse(range.to) - 1).toISOString()) : today;
  // Tuần thì giữ đủ bảy ngày cho dễ nhìn.
  const last = kind === 'tuan' || end < today ? end : today;
  const keyOf = (d: string) => (kind === 'tuan' ? d : kind === 'thang' ? mondayOf(d) : d.slice(0, 7));
  const out = new Map<string, ArenaBucket>();
  for (let t = dayMs(first); t <= dayMs(last) && out.size < 60; t += DAY) {
    const d = isoDay(t), key = keyOf(d);
    if (out.has(key)) continue;
    const sun = isoDay(Math.min(dayMs(key.length === 7 ? `${key}-01` : key) + 6 * DAY, dayMs(end)));
    const from = d; // tuần đầu, tuần cuối của tháng có thể không đủ bảy ngày
    const label = kind === 'tuan' ? `${['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][new Date(t).getUTCDay()]} ${dm(d)}` : kind === 'thang' ? `${dm(from)} – ${dm(sun)}` : `T${Number(key.slice(5))}/${key.slice(2, 4)}`;
    const title = kind === 'tuan' ? `Ngày ${dm(d)}` : kind === 'thang' ? `Từ ${dm(from)} đến ${dm(sun)}` : `Tháng ${Number(key.slice(5))}/${key.slice(0, 4)}`;
    out.set(key, { key, label, title, tower: 0, duel: 0, cup: 0, total: 0 });
  }
  for (const d of days) { const b = out.get(keyOf(d.day)); if (b) { b.tower += d.tower; b.duel += d.duel; b.cup += d.cup; b.total += d.tower + d.duel + d.cup; } }
  return [...out.values()];
}

/* ------------------------------ việc nên làm ------------------------------ */
/** Ít câu hơn mức này thì chưa nói được phần kiến thức đó yếu hay vững. */
export const ARENA_TOPIC_MIN = 6;
const pct = (p: number) => `${Math.round(p * 100)}%`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** Trả lời vội: trung bình dưới 5 giây một câu mà đúng chưa tới một nửa (từ hai trận trở lên). */
export const hurried = (d: ArenaPupilTotals['duel']): boolean => d.answered >= 14 && d.ms / d.answered < 5000 && d.correct / d.answered < 0.5;
/** Thua nhiều: từ 5 trận với bạn trở lên mà chưa thắng, chưa hoà trận nào. */
export const neverWins = (d: ArenaPupilTotals['duel']): boolean => d.played - d.bot >= 5 && d.wins + d.draws === 0;

/** Nhận định cho một em. Cùng kiểu với gợi ý ở phần kiểm tra nên giao được ngay bộ ôn. */
export function arenaAdvice(s: ArenaPupilStats): ExamAdvice[] {
  const out: ExamAdvice[] = [];
  const topics = arenaTopics(s.tallies);
  const sub = (x: SubjectId) => SUBJECTS[x]?.name ?? '';
  for (const t of topics.filter((x) => x.n >= ARENA_TOPIC_MIN && x.p < 0.5).slice(0, 2)) {
    out.push({ id: `dt:${t.key}`, tone: 'gap', title: `Ôn lại: ${t.label}`, detail: `${sub(t.subject)}. Khi chơi, em đúng ${t.correct} trên ${t.n} câu phần này.`, subject: t.subject, topic: t.label, skills: t.skills });
  }
  const d = s.totals.duel;
  if (hurried(d)) out.push({ id: 'dt:voi', tone: 'nhac', title: 'Em trả lời vội', detail: `Khi đấu, em bấm sau khoảng ${String(Math.round(d.ms / d.answered / 100) / 10).replace('.', ',')} giây và đúng ${pct(d.correct / d.answered)}. Nhắc em đọc hết câu hỏi rồi mới chọn.` });
  if (neverWins(d)) out.push({ id: 'dt:thua', tone: 'nhac', title: 'Em chưa thắng bạn trận nào', detail: `Em đã đấu ${d.played - d.bot} trận với bạn. Ghép em với bạn vừa sức, hoặc để em đấu với bạn Robo cho quen.` });
  const f = s.runs.map((x) => x.floors);
  if (f.length >= 6) {
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const now = avg(f.slice(0, 3)), before = avg(f.slice(3, 9));
    if (now - before >= 1) out.push({ id: 'dt:len', tone: 'khen', title: 'Em leo tháp cao dần', detail: `Ba lượt gần đây trung bình ${n1(now)} tầng, trước đó ${n1(before)} tầng.` });
  }
  const good = topics.filter((x) => x.n >= 8 && x.p >= 0.85).sort((a, b) => b.n - a.n)[0];
  if (good) out.push({ id: `dt:vung:${good.key}`, tone: 'khen', title: `Em làm tốt phần ${lower(good.label)}`, detail: `${sub(good.subject)}. Đúng ${good.correct} trên ${good.n} câu khi chơi.` });
  return out;
}
const n1 = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

export interface ArenaTodo { idle: string[]; hurried: string[]; losing: string[]; topics: ArenaTopicStat[] }
/** Việc nên làm cho cả lớp: em chưa chơi, em trả lời vội, em toàn thua, phần kiến thức cả lớp hay sai. */
export function arenaTodo(s: ArenaClassStats): ArenaTodo {
  return {
    idle: s.pupils.filter((p) => !arenaPlays(p)).map((p) => p.userId),
    hurried: s.pupils.filter((p) => hurried(p.duel)).map((p) => p.userId),
    losing: s.pupils.filter((p) => neverWins(p.duel)).map((p) => p.userId),
    topics: arenaTopics(s.tallies).filter((t) => t.n >= 15 && t.p < 0.6).slice(0, 3),
  };
}
