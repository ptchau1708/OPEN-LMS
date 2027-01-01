/** Thống kê leo tháp, đấu 1–1, giải đấu (docs/DAU_TRUONG.md mục 6, SQL 66). */
import { describe, expect, it } from 'vitest';
import { SKILLS, towerFloors, type ArenaPupilStats, type Cup, type Item } from '@openedu/contracts';
import {
  arenaAdvice, arenaAnswered, arenaBuckets, arenaClassTotals, arenaPlays, arenaSubjects, arenaTodo, arenaTopics, buildArenaClass, buildArenaPupil, cupResultText, getArenaStatsService, medalText, meanFloors,
  type ArenaFacts, type DuelFact, type TowerFact,
} from '../arena';
import { demoTowerLog, seedArena } from '../arena/statsDemo';
import { arenaStatsError, SupabaseArenaStatsService } from '../arena/statsSupabase';
import { DemoDataSource } from '../demo/DemoDataSource';
import { arenaBook, pupilArenaBook } from '../export/arenaXlsx';
import { readXlsx } from '../export/xlsx';
import { correctResponse } from '../seed/synthetic-4a';
import { MemoryStorage } from '../storage';
import type { V2Client } from '../supabase/client';

const S1 = SKILLS.find((s) => s.subject === 'toan' && s.grade === 4)!;
const S2 = SKILLS.find((s) => s.subject === 'tieng-viet' && s.grade === 4)!;
const ans = (n: number, ok: number, item = 'a') => Array.from({ length: n }, (_, i) => ({ itemId: item, correct: i < ok }));
const run = (userId: string, at: string, n: number, ok: number, item = 'a'): TowerFact => ({ id: `${userId}${at}`, userId, at, lastAt: at, answers: ans(n, ok, item) });
const duel = (userId: string, at: string, x: Partial<DuelFact> = {}): DuelFact => ({
  id: `d${at}${userId}`, userId, at, subject: 'toan', bot: false, outcome: 'win', opponent: 'Bình', total: 7, correct: 5, opponentCorrect: 3, points: 600, opponentPoints: 300, answered: 7, ms: 42_000, answers: ans(7, 5), ...x,
});
const cup = (x: Partial<Cup> = {}): Cup => ({
  id: 'c1', title: 'Giải Toán', scope: 'class', classId: 'L', grade: 4, subject: 'toan', source: 'auto', itemCount: 0, questions: 3, seeding: 'random', entry: 'all', startAt: '2026-12-01T01:00:00Z', startedAt: '2026-12-01T01:00:00Z', roundMinutes: 30, pace: 'continuous',
  status: 'finished', round: 2, rounds: 2, champion: 'an', runnerUp: 'binh', thirds: ['chi'], finishedAt: '2026-12-03T01:00:00Z', createdBy: 'gv', createdAt: '2026-12-01T01:00:00Z', me: { host: true, eligible: false, joined: false },
  players: [{ userId: 'an', name: 'An', mascot: 'cao', color: '#000', seed: 1 }, { userId: 'binh', name: 'Bình', mascot: 'cao', color: '#000', seed: 2, outRound: 2 }, { userId: 'chi', name: 'Chi', mascot: 'cao', color: '#000', seed: 3, outRound: 1 }],
  matches: [
    { round: 1, slot: 0, p1: 'an', winner: 'an', status: 'done', decidedBy: 'bye', decidedAt: '2026-12-01T01:00:00Z' },
    { round: 1, slot: 1, p1: 'binh', p2: 'chi', winner: 'binh', status: 'done', decidedBy: 'seed', decidedAt: '2026-12-01T02:00:00Z', result: {} },
    { round: 2, slot: 0, p1: 'an', p2: 'binh', winner: 'an', status: 'done', decidedBy: 'play', decidedAt: '2026-12-03T01:00:00Z', result: { an: { answered: 3, correct: 3, points: 1, ms: 1 }, binh: { answered: 3, correct: 1, points: 1, ms: 1 } } },
  ],
  ...x,
} as Cup);
const facts = (x: Partial<ArenaFacts> = {}): ArenaFacts => ({ runs: [], duels: [], cups: [], item: (id) => (id === 'a' ? { subject: 'toan', skill: S1.code } : id === 'b' ? { subject: 'tieng-viet', skill: S2.code } : undefined), ...x });
const ALL = {};

describe('leo tháp: số tầng', () => {
  it('ba câu qua một tầng; sai câu thứ ba thì tầng đang leo không tính (khớp cột floors của SQL 66)', () => {
    expect([[0, 0], [2, 2], [3, 3], [9, 7], [3, 0], [10, 7], [12, 9], [30, 28]].map(([a, c]) => towerFloors(a!, c!))).toEqual([0, 0, 1, 3, 0, 3, 3, 10]);
  });
});

describe('gộp số liệu của lớp', () => {
  const f = facts({
    runs: [run('an', '2026-12-10T12:00:00Z', 10, 7), run('an', '2026-12-12T12:00:00Z', 4, 4), run('an', '2026-09-10T12:00:00Z', 3, 3), run('la', '2026-12-10T12:00:00Z', 30, 30)],
    duels: [duel('an', '2026-12-10T13:00:00Z'), duel('binh', '2026-12-10T13:00:00Z', { outcome: 'lose', correct: 3, answers: ans(7, 3) }), duel('an', '2026-12-11T18:00:00Z', { bot: true, outcome: 'draw', opponent: 'Bạn Robo' })],
    cups: [cup(), cup({ id: 'c2', status: 'signup' }), cup({ id: 'c3', status: 'cancelled' })],
  });
  const s = buildArenaClass(f, ['an', 'binh', 'chi', 'dung'], ALL);
  const of = (id: string) => s.pupils.find((p) => p.userId === id)!;
  it('đủ mọi em, kể cả em chưa chơi; em lớp khác không lẫn vào', () => {
    expect(s.pupils.map((p) => p.userId)).toEqual(['an', 'binh', 'chi', 'dung']);
    expect(arenaPlays(of('dung'))).toBe(0);
    expect(of('dung').lastAt).toBeUndefined();
  });
  it('leo tháp, đấu, giải của một em', () => {
    expect(of('an').tower).toEqual({ runs: 3, best: 3, floors: 5, answered: 17, correct: 14 });
    expect(of('an').duel).toEqual({ played: 2, wins: 1, draws: 1, losses: 0, bot: 1, answered: 14, correct: 10, ms: 84_000 });
    expect(of('an').cup).toEqual({ cups: 1, played: 1, wins: 1, champion: 1, runnerUp: 0, third: 0, answered: 3, correct: 3 });
    expect(of('an').lastAt).toBe('2026-12-12T12:00:00Z');
    expect(meanFloors(of('an'))).toBeCloseTo(5 / 3);
    expect(arenaAnswered(of('an'))).toEqual({ n: 34, correct: 27 });
  });
  it('miễn đấu và trận cả hai đều vắng không tính là trận; hạng ba vẫn được ghi', () => {
    expect(of('chi').cup).toEqual({ cups: 1, played: 0, wins: 0, champion: 0, runnerUp: 0, third: 1, answered: 0, correct: 0 });
    expect(of('binh').cup).toMatchObject({ played: 1, wins: 0, runnerUp: 1 });
    expect(medalText({ cups: 3, played: 0, wins: 0, champion: 1, runnerUp: 0, third: 2, answered: 0, correct: 0 })).toBe('1 vô địch, 2 hạng ba');
    expect(medalText(of('dung').cup)).toBe('');
  });
  it('tổng của lớp, theo ngày giờ Việt Nam, theo môn', () => {
    const t = arenaClassTotals(s.pupils);
    expect(t).toMatchObject({ played: 2, plays: 8, tower: { runs: 3, best: 3, pupils: 1 }, duel: { played: 3, pupils: 2 }, cup: { played: 2, pupils: 3 } });
    // 18 giờ UTC ngày 11 là 1 giờ sáng ngày 12 ở Việt Nam.
    expect(s.days.find((d) => d.day === '2026-12-12')).toEqual({ day: '2026-12-12', tower: 1, duel: 1, cup: 0, pupils: 1 });
    expect(s.days.some((d) => d.day === '2026-12-11')).toBe(false);
    expect(arenaSubjects(s.tallies)).toEqual([{ subject: 'toan', n: 44, correct: 31, p: 31 / 44 }]);
  });
  it('theo đợt: giải xong sau đợt thì chưa có danh hiệu, trận ngoài đợt không tính', () => {
    const w = buildArenaClass(f, ['an'], { from: '2026-11-30T17:00:00Z', to: '2026-12-02T17:00:00Z' }).pupils[0]!;
    expect(w.cup).toEqual({ cups: 1, played: 0, wins: 0, champion: 0, runnerUp: 0, third: 0, answered: 0, correct: 0 });
    expect([w.tower.runs, w.duel.played]).toEqual([0, 0]);
    expect(buildArenaClass(f, ['an'], { from: '2026-12-05T17:00:00Z', to: '2026-12-20T17:00:00Z' }).pupils[0]!.cup.cups).toBe(0);
  });
  it('hồ sơ một em khớp bảng của lớp; mới nhất đứng trước', () => {
    const p = buildArenaPupil(f, 'an', ALL);
    expect(p.totals).toEqual(of('an'));
    expect(p.runs.map((r) => [r.floors, r.done])).toEqual([[1, false], [3, true], [1, false]]);
    expect(p.duels.map((d) => d.opponent)).toEqual(['Bạn Robo', 'Bình']);
    expect(p.duels[0]).not.toHaveProperty('answers');
    expect(p.cups).toMatchObject([{ id: 'c1', place: 'vo-dich', wins: 1, played: 1 }]);
    expect(buildArenaPupil(f, 'chi', ALL).cups[0]).toMatchObject({ place: 'hang-ba', outRound: 1 });
  });
});

describe('biểu đồ số lượt chơi', () => {
  const d = (day: string, tower = 1) => ({ day, tower, duel: 0, cup: 0, pupils: 1 });
  const now = new Date('2026-12-16T03:00:00Z');
  it('tuần: đủ bảy ngày; tháng: từng tuần, chưa tới thì không vẽ; học kì: từng tháng', () => {
    const w = arenaBuckets([d('2026-12-14', 2), d('2026-12-16')], 'tuan', { from: '2026-12-13T17:00:00.000Z', to: '2026-12-20T17:00:00.000Z' }, now);
    expect(w.map((b) => b.total)).toEqual([2, 0, 1, 0, 0, 0, 0]);
    expect(w[0]!.label).toBe('T2 14/12');
    expect(w[6]!.label).toBe('CN 20/12');
    const m = arenaBuckets([d('2026-12-01'), d('2026-12-06'), d('2026-12-07')], 'thang', { from: '2026-11-30T17:00:00.000Z', to: '2026-12-31T17:00:00.000Z' }, now);
    expect(m.map((b) => [b.label, b.total])).toEqual([['01/12 – 06/12', 2], ['07/12 – 13/12', 1], ['14/12 – 20/12', 0]]);
    const k = arenaBuckets([d('2026-09-30'), d('2026-12-07')], 'hoc-ki', { from: '2026-08-31T17:00:00.000Z', to: '2027-01-15T17:00:00.000Z' }, now);
    expect(k.map((b) => [b.label, b.total])).toEqual([['T9/26', 1], ['T10/26', 0], ['T11/26', 0], ['T12/26', 1]]);
  });
  it('tháng đã qua: tuần cuối dừng ở ngày cuối tháng', () => {
    const m = arenaBuckets([], 'thang', { from: '2026-10-31T17:00:00.000Z', to: '2026-11-30T17:00:00.000Z' }, now);
    expect(m.map((b) => b.label)).toEqual(['01/11 – 01/11', '02/11 – 08/11', '09/11 – 15/11', '16/11 – 22/11', '23/11 – 29/11', '30/11 – 30/11']);
  });
  it('tất cả: từ tháng đầu tiên có chơi tới nay; chưa ai chơi thì không có cột', () => {
    expect(arenaBuckets([d('2026-10-20'), d('2026-12-01')], 'het', {}, now).map((b) => b.total)).toEqual([1, 0, 1]);
    expect(arenaBuckets([], 'het', {}, now)).toEqual([]);
  });
});

describe('nhận xét, việc nên làm', () => {
  const pupil = (x: Partial<ArenaFacts>) => buildArenaPupil(facts(x), 'an', ALL);
  const ids = (s: ArenaPupilStats) => arenaAdvice(s).map((a) => a.id.split(':')[1]);
  it('phần sai nhiều thì gợi ý ôn, kèm đúng kĩ năng để giao bài', () => {
    const a = arenaAdvice(pupil({ runs: [run('an', '2026-12-10T12:00:00Z', 8, 3), run('an', '2026-12-11T12:00:00Z', 9, 9, 'b')] }));
    expect(a[0]).toMatchObject({ tone: 'gap', subject: 'toan', topic: S1.topic, skills: [S1.code] });
    expect(a.find((x) => x.tone === 'khen')?.title).toContain(S2.topic.slice(1));
  });
  it('ít câu thì chưa kết luận', () => { expect(arenaAdvice(pupil({ runs: [run('an', '2026-12-10T12:00:00Z', 5, 2)] }))).toEqual([]); });
  it('trả lời vội; chưa thắng bạn trận nào (không tính Robo)', () => {
    const lose = (i: number, x: Partial<DuelFact> = {}) => duel('an', `2026-12-1${i}T12:00:00Z`, { outcome: 'lose', correct: 2, answers: ans(7, 2, 'x'), ms: 21_000, ...x });
    expect(ids(pupil({ duels: [0, 1, 2, 3, 4].map((i) => lose(i)) }))).toEqual(['voi', 'thua']);
    expect(ids(pupil({ duels: [0, 1, 2, 3, 4].map((i) => lose(i, { bot: true, ms: 70_000 })) }))).toEqual([]);
    expect(ids(pupil({ duels: [0, 1, 2, 3, 4].map((i) => lose(i, { ms: 70_000, ...(i === 2 ? { outcome: 'draw' } : {}) })) }))).toEqual([]);
  });
  it('leo cao dần thì khen', () => {
    const f = [1, 1, 2, 4, 5, 5].map((n, i) => run('an', `2026-12-0${i + 1}T12:00:00Z`, n * 3, n * 3, 'x'));
    expect(ids(pupil({ runs: f }))).toEqual(['len']);
  });
  it('cả lớp: em chưa chơi, phần hay sai', () => {
    const t = arenaTodo(buildArenaClass(facts({ runs: [run('an', '2026-12-10T12:00:00Z', 10, 4), run('binh', '2026-12-10T12:00:00Z', 10, 5)] }), ['an', 'binh', 'chi'], ALL));
    expect(t.idle).toEqual(['chi']);
    expect(t.topics.map((x) => [x.label, x.n])).toEqual([[S1.topic, 20]]);
  });
  it('kết quả một giải', () => {
    const r = (x: object) => cupResultText({ rounds: 4, status: 'finished', ...x });
    expect([r({ place: 'a-quan', outRound: 4 }), r({ outRound: 3 }), r({ outRound: 1 }), r({ status: 'running' })]).toEqual(['Á quân', 'Vào bán kết', 'Dừng ở vòng 1', 'Còn trong giải']);
  });
  it('mạch: gộp các kĩ năng cùng mạch, câu chưa gắn kĩ năng thì bỏ qua', () => {
    expect(arenaTopics([{ play: 'thap', subject: 'toan', n: 5, correct: 1 }, { play: 'thap', subject: 'toan', skill: S1.code, n: 2, correct: 1 }, { play: 'dau', subject: 'toan', skill: S1.code, n: 2, correct: 0 }])).toMatchObject([{ label: S1.topic, n: 4, correct: 1, p: 0.25 }]);
  });
});

describe('tệp Excel', () => {
  const f = facts({ runs: [run('an', '2026-12-10T12:00:00Z', 10, 7)], duels: [duel('an', '2026-12-10T13:00:00Z', { left: 'ban' })], cups: [cup()] });
  it('của lớp: một dòng mỗi em, dòng cả lớp, em chưa chơi', () => {
    const stats = buildArenaClass(f, ['an', 'dung'], ALL);
    const b = readXlsx(arenaBook({ className: '4A', label: 'Học kì I', students: [{ id: 'an', name: 'An' }, { id: 'dung', name: 'Dũng' }], stats, buckets: arenaBuckets(stats.days, 'het', {}, new Date('2026-12-16T00:00:00Z')) }));
    expect(b.sheets.map((s) => s.name)).toEqual(['Từng em', 'Theo thời gian', 'Theo môn', 'Phần kiến thức', 'Em chưa chơi']);
    const [title, head, an, , all] = b.sheets[0]!.rows;
    expect(String(title![0])).toContain('LỚP 4A');
    expect(head).toHaveLength(20);
    expect(an!.slice(0, 8).map(String)).toEqual(['1', 'An', '1', '3', '3', '70', '1', '1']);
    expect(String(an![15])).toBe('1 vô địch');
    expect(String(all![1])).toBe('Cả lớp');
    expect(b.sheets[4]!.rows.slice(2).map((r) => String(r[1]))).toEqual(['Dũng']);
  });
  it('của một em: từng lượt, từng trận, từng giải, việc nên làm', () => {
    const stats = buildArenaPupil(f, 'an', ALL);
    const b = readXlsx(pupilArenaBook({ name: 'An', className: '4A', label: 'Học kì I', stats, advice: arenaAdvice(stats) }));
    expect(b.sheets.map((s) => s.name)).toEqual(['Tóm tắt', 'Leo tháp', 'Đấu 1–1', 'Giải đấu', 'Phần kiến thức', 'Việc nên làm']);
    expect(b.sheets[1]!.rows[2]!.map(String)).toEqual(['10/12/2026', '3', '10', '7', 'Hết ba trái tim']);
    expect(b.sheets[2]!.rows[2]!.map(String)).toContain('Bạn rời trận');
    expect(b.sheets[3]!.rows[2]!.map(String)).toContain('Vô địch');
  });
});

describe('bản demo', () => {
  const mk = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
  it('lượt chơi mẫu: lần nào cũng như nhau, không có lượt ở tương lai, có em chưa chơi; em mới thêm không có lượt mẫu', async () => {
    const ds = mk();
    const [items, pupils, cls] = await Promise.all([ds.listItems({ grade: 4 }), ds.listStudents('class-4a').then(async (l) => (l.length ? l : ds.listStudents((await ds.listClasses())[0]!.id))), ds.listClasses()]);
    const now = new Date('2026-12-16T03:00:00Z');
    const a = seedArena(cls[0]!.id, '4A', pupils, items, now), b = seedArena(cls[0]!.id, '4A', pupils, items, now);
    expect(a).toEqual(b);
    expect(a.runs.length).toBeGreaterThan(10);
    expect(a.duels.length).toBeGreaterThan(5);
    expect([...a.runs, ...a.duels].every((x) => x.at < now.toISOString())).toBe(true);
    const who = new Set([...a.runs, ...a.duels].map((x) => x.userId));
    expect(who.size).toBeLessThan(pupils.length);
    expect(seedArena(cls[0]!.id, '4A', pupils.map((p, i) => ({ ...p, id: `moi_${i}` })), items, now)).toEqual({ runs: [], duels: [] });
  });
  it('em leo tháp: ghi từng câu, thoát ra vào lại là lượt mới, thầy/cô thấy trong hồ sơ', async () => {
    const ds = mk();
    await ds.signIn('khang5a1', '123456');
    const me = (await ds.getCurrentUser())!;
    const svc = await getArenaStatsService(ds);
    expect(await svc.towerOpen()).toEqual({ best: 0 });
    const item = (await ds.listItems({ grade: me.grade! })).find((i) => i.type === 'MCQ' && i.key != null)!;
    const send = (origin?: string) => ds.submitAnswer({ userId: me.id, item, response: correctResponse(item as Item)!, context: { source: 'arena', ...(origin ? { origin } : {}) } as never });
    for (let i = 0; i < 4; i++) await send('leo-thap');
    await send('on-lai');
    expect(await svc.towerOpen()).toEqual({ best: 1 });
    await send('leo-thap');
    await expect(svc.classStats(me.classId!, {})).rejects.toThrow('thầy/cô');
    await expect(svc.pupilStats(me.id, {})).rejects.toThrow('quyền');
    await ds.signOut();
    await ds.signIn('thayquang', '123456');
    const p = await svc.pupilStats(me.id, {});
    const mine = p.runs.filter((r) => r.id.startsWith('thap-'));
    expect(mine.map((r) => [r.answered, r.floors])).toEqual([[1, 0], [4, 1]]);
    const c = await svc.classStats(me.classId!, {});
    expect(c.pupils.find((x) => x.userId === me.id)).toEqual(p.totals);
    expect(c.tallies.length).toBeGreaterThan(0);
  });
  it('câu hỏi đã bỏ đáp án (như ở trang Leo tháp) vẫn được chấm đúng sai', async () => {
    const ds = mk();
    await ds.signIn('khang5a1', '123456');
    const me = (await ds.getCurrentUser())!;
    const item = (await ds.listItems({ grade: me.grade! })).find((i) => i.type === 'MCQ' && i.key != null)!;
    const { key: _k, ...bare } = item;
    const r = await ds.submitAnswer({ userId: me.id, item: bare as Item, response: correctResponse(item)!, context: { source: 'arena', origin: 'leo-thap' } });
    expect(r.result).toMatchObject({ graded: true, correct: true });
    expect(r.starsAwarded).toBeGreaterThan(0);
  });
  it('nghỉ quá 30 phút hoặc hết ba trái tim thì sang lượt mới', () => {
    const s = new MemoryStorage();
    const at = (m: number) => new Date(Date.parse('2026-12-16T03:00:00Z') + m * 60_000);
    demoTowerLog(s, 'an', 'a', true, at(0)); demoTowerLog(s, 'an', 'a', true, at(29)); demoTowerLog(s, 'an', 'a', true, at(70));
    for (let i = 0; i < 4; i++) demoTowerLog(s, 'an', 'a', false, at(71 + i));
    const runs = JSON.parse(s.get('towerRuns') ?? '[]') as { answers: unknown[] }[];
    expect(runs.map((r) => r.answers.length)).toEqual([2, 4, 1]);
  });
});

describe('Supabase', () => {
  it('chưa chạy SQL 66 thì báo rõ, không thử lại; lỗi khác giữ lời của máy chủ', async () => {
    expect(arenaStatsError({ code: 'PGRST202', message: 'Could not find the function' })).toMatchObject({ code: 'need_sql', message: expect.stringContaining('SQL 66') });
    expect(arenaStatsError({ code: '42501', message: 'Chỉ thầy/cô của lớp mới xem được.' }).message).toBe('Chỉ thầy/cô của lớp mới xem được.');
    const calls: unknown[] = [];
    const svc = new SupabaseArenaStatsService({ rpc: async (fn: string, a: unknown) => { calls.push([fn, a]); return { data: { best: 2 }, error: null }; } } as unknown as V2Client);
    await svc.classStats('L', {}); await svc.pupilStats('an', { from: 'x' }); expect(await svc.towerOpen()).toEqual({ best: 2 });
    expect(calls).toEqual([['arena_stats', { p_class: 'L', p_from: null, p_to: null }], ['arena_stats_student', { p_student: 'an', p_from: 'x', p_to: null }], ['tower_open', {}]]);
  });
});
