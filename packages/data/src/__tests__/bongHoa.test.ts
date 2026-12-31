/** Thống kê bông hoa: nguồn của từng lượt, tổng của lớp, nhật ký, tệp Excel, bản demo và bản Supabase (docs/BONG_HOA.md, SQL 62). */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { RewardEntry } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { flowerBook } from '../export/flowerXlsx';
import { readXlsx } from '../export/xlsx';
import { DemoFlowerService } from '../flowers/demo';
import { earnedOf, FLOWER_ORIGINS, FLOWER_SOURCES, flowerLog, flowerRowDetail, flowerRowTitle, flowerSourceOf, flowerStats, flowerTotals, type FlowerLookup } from '../flowers/stats';
import { SupabaseFlowerService } from '../flowers/supabase';
import { MemoryStorage } from '../storage';

const root = resolve(__dirname, '../../../..');
const sql = readFileSync(resolve(root, 'supabase/migrations/20270109000001_v2_thong_ke_bong_hoa.sql'), 'utf8').replace(/\r\n/g, '\n');
let k = 0;
const e = (userId: string, coins: number, sourceType: RewardEntry['sourceType'], sourceId: string | undefined, at: string, more: Partial<RewardEntry> = {}): RewardEntry =>
  ({ id: `r${++k}`, userId, stars: Math.max(0, coins), coins, xp: 0, reason: 'Trả lời đúng: 1 + 1', sourceType, ...(sourceId ? { sourceId } : {}), at, ...more });
const look: FlowerLookup = { lesson: (id) => (id === 'l1' ? { title: 'Phân số', subject: 'toan' } : undefined), itemSubject: (id) => (id === 'q9' ? 'khoa-hoc' : 'toan') };

describe('nguồn của một lượt hoa', () => {
  it('mỗi loại một nguồn; câu tự luyện theo mục đã ghi, lượt cũ để riêng', () => {
    const s = (sourceType: RewardEntry['sourceType'], sourceId?: string, origin?: RewardEntry['origin']) => flowerSourceOf({ sourceType, sourceId, origin });
    expect([s('lesson', 'l1'), s('live', 'x'), s('work', 'x'), s('behavior'), s('bonus'), s('shop', 'hat')]).toEqual(['bai-giang', 'truc-tiep', 'bai-viet', 'khen', 'khen', 'doi-do']);
    expect([s('item', 'q1@l1'), s('item', 'q1@practice'), s('item', 'q1@practice', 'on-lai'), s('item', 'q1@practice', 'luyen-dang'), s('item')]).toEqual(['bai-giang', 'tu-luyen', 'on-lai', 'luyen-dang', 'tu-luyen']);
    expect([s('arena', 'q1@arena'), s('arena', 'leo-thap'), s('arena', 'q1@arena', 'leo-thap'), s('arena', 'duel-1'), s('arena')]).toEqual(['leo-thap', 'leo-thap', 'leo-thap', 'dau', 'dau']);
  });
  it('tên nguồn, mục tự luyện ở app khớp SQL 62 và hàm chấm', () => {
    const inSql = new Set([...sql.slice(sql.indexOf('function v2._flower_src'), sql.indexOf('-- 2. Cả lớp')).matchAll(/(?:then|else|p_origin,) '([a-z-]+)'/g)].map((m) => m[1]!));
    expect(inSql).toEqual(new Set(['doi-do', 'bai-giang', 'truc-tiep', 'dau', 'bai-viet', 'khen', 'tu-luyen']));
    expect(FLOWER_SOURCES.map((x) => x.id).sort()).toEqual([...inSql].filter((x) => x !== 'doi-do').concat(FLOWER_ORIGINS).sort());
    const list = FLOWER_ORIGINS.map((o) => `'${o}'`).join(', ');
    expect(sql).toContain(`origin in (${list})`);
    expect(sql).toContain(`p_origin in (${list})`);
    expect(readFileSync(resolve(root, 'supabase/functions/grade/index.ts'), 'utf8')).toContain(`new Set([${list}])`);
  });
  it('màn tự luyện nào của học sinh cũng gửi kèm mục', () => {
    const dir = resolve(root, 'apps/learner/src');
    const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
    const calls = files.flatMap((f) => [...readFileSync(resolve(dir, f), 'utf8').matchAll(/context: \{[^}]*source: '(practice|arena)'[^}]*\}/g)].map((m) => m[0]));
    expect(calls).toHaveLength(3);
    for (const c of calls) expect(c).toMatch(/origin: '(leo-thap|on-lai|luyen-dang)'/);
  });
});

const book = [
  e('an', 1, 'item', 'q1@l1', '2026-12-01T02:00:00Z'),
  e('an', 1, 'item', 'q2@l1', '2026-12-01T02:05:00Z'),
  e('an', 3, 'lesson', 'l1', '2026-12-01T02:06:00Z', { reason: 'Hoàn thành bài: Phân số' }),
  e('an', 1, 'item', 'q9@practice', '2026-12-01T16:59:00Z', { origin: 'luyen-dang' }),
  e('an', 1, 'item', 'q3@practice', '2026-12-01T17:00:00Z', { origin: 'luyen-dang' }),
  e('an', 2, 'behavior', 'b1', '2026-12-02T03:00:00Z', { reason: 'Thầy/cô khen: Giúp bạn' }),
  e('an', 2, 'behavior', 'b2', '2026-12-02T04:00:00Z', { reason: 'Thầy/cô khen: Giúp bạn' }),
  e('an', -4, 'shop', 'hat', '2026-12-03T03:00:00Z', { reason: 'Đổi hoa lấy: Mũ' }),
  e('an', 0, 'arena', 'd0', '2026-12-03T03:00:00Z'),
  e('binh', 5, 'arena', 'd1', '2026-12-04T03:00:00Z', { reason: 'Thắng trận Đấu 1–1' }),
  e('la', 9, 'bonus', undefined, '2026-12-04T03:00:00Z'),
];

describe('cộng theo lớp', () => {
  it('đủ nguồn, đã đổi, đang có; em chưa có hoa vẫn có dòng; em lớp khác không lẫn vào', () => {
    const st = flowerStats(book, ['an', 'binh', 'chi'], {});
    expect(st).toEqual([
      { userId: 'an', balance: 7, spent: 4, sources: { 'bai-giang': 5, 'luyen-dang': 2, khen: 4 } },
      { userId: 'binh', balance: 5, spent: 0, sources: { dau: 5 } },
      { userId: 'chi', balance: 0, spent: 0, sources: {} },
    ]);
    expect(st.map(earnedOf)).toEqual([11, 5, 0]);
    const t = flowerTotals(st);
    expect(t).toMatchObject({ earned: 16, spent: 4, balance: 12, students: 2 });
    expect(t.sources).toEqual([
      { id: 'bai-giang', name: 'Bài giảng', coins: 5, students: 1 }, { id: 'luyen-dang', name: 'Luyện theo dạng', coins: 2, students: 1 },
      { id: 'dau', name: 'Đấu trường', coins: 5, students: 1 }, { id: 'khen', name: 'Thầy/cô khen', coins: 4, students: 1 },
    ]);
  });
  it('theo đợt: chỉ tính phần nhận, đổi trong đợt, còn "đang có" luôn là số thật', () => {
    const [an] = flowerStats(book, ['an'], { from: '2026-12-01T17:00:00Z', to: '2026-12-03T03:00:00Z' });
    expect(an).toEqual({ userId: 'an', balance: 7, spent: 0, sources: { 'luyen-dang': 1, khen: 4 } });
  });
  it('số nhận trừ số đổi bằng số đang có, và bằng tổng của nhật ký', () => {
    const [an] = flowerStats(book, ['an'], {});
    const log = flowerLog(book, ['an'], {}, look);
    expect(earnedOf(an!) - an!.spent).toBe(an!.balance);
    expect(log.rows.reduce((a, r) => a + r.coins, 0)).toBe(an!.balance);
  });
});

describe('nhật ký từng việc', () => {
  it('gộp theo ngày giờ Việt Nam, nguồn, tên bài; mới nhất đứng trước', () => {
    const { rows, more } = flowerLog(book, ['an'], {}, look);
    expect(more).toBe(false);
    expect(rows.map((r) => [r.day, r.source, flowerRowTitle(r) ?? r.subject, flowerRowDetail(r), r.coins])).toEqual([
      ['2026-12-03', 'doi-do', 'Mũ', '', -4],
      ['2026-12-02', 'khen', 'Giúp bạn', '2 lần', 4],
      ['2026-12-02', 'luyen-dang', 'toan', '1 câu đúng', 1],
      ['2026-12-01', 'luyen-dang', 'khoa-hoc', '1 câu đúng', 1],
      ['2026-12-01', 'bai-giang', 'Phân số', '2 câu đúng, hoàn thành bài', 5],
    ]);
    expect(flowerLog(book, ['an'], {}, look, 2)).toMatchObject({ more: true, rows: [{ source: 'doi-do' }, { source: 'khen' }] });
  });
});

it('tệp Excel: ba trang, tổng khớp', () => {
  const students = [{ id: 'an', name: 'Minh An' }, { id: 'binh', name: 'Gia Bình' }, { id: 'chi', name: 'Lan Chi' }];
  const ids = students.map((s) => s.id);
  const x = readXlsx(flowerBook({ className: '4A', label: 'Tháng 12/2026', students, stats: flowerStats(book, ids, {}), rows: flowerLog(book, ids, {}, look).rows })).sheets;
  expect(x.map((s) => s.name)).toEqual(['Từng em', 'Nguồn hoa', 'Từng việc']);
  expect(x[0]!.rows[0]![0]).toBe('BÔNG HOA LỚP 4A — THÁNG 12/2026');
  expect(x[0]!.rows[1]).toEqual(['STT', 'Họ và tên', 'Nhận được', 'Bài giảng', 'Luyện theo dạng', 'Đấu trường', 'Thầy/cô khen', 'Đã đổi đồ', 'Đang có']);
  expect(x[0]!.rows[2]!.map(String)).toEqual(['1', 'Minh An', '11', '5', '2', '0', '4', '4', '7']);
  expect(x[0]!.rows[5]!.slice(1).map(String)).toEqual(['Cả lớp', '16', '5', '2', '5', '4', '4', '12']);
  expect(x[1]!.rows.slice(2).map((r) => [r[0], Number(r[1])])).toEqual([['Bài giảng', 5], ['Đấu trường', 5], ['Thầy/cô khen', 4], ['Luyện theo dạng', 2]]);
  expect(x[2]!.rows.slice(2).reduce((a, r) => a + Number(r[6]), 0)).toBe(12);
  expect(x[2]!.rows[4]!.slice(0, 6)).toEqual(['02/12/2026', 'Minh An', 'Thầy/cô khen', 'Giúp bạn', null, '2 lần']);
});

describe('bản demo', () => {
  const make = async (as: string) => {
    const ds = new DemoDataSource({ storage: new MemoryStorage() });
    await ds.signIn(as, '123456');
    return { ds, s: new DemoFlowerService(ds) };
  };
  it('thầy/cô của lớp xem được, số khớp với ví của từng em', async () => {
    const { ds, s } = await make('cothu');
    const cls = (await ds.listClasses()).find((c) => c.name === '4A')!;
    const st = await s.stats(cls.id, {});
    expect(st.map((x) => x.userId)).toEqual(cls.studentIds);
    for (const x of st) expect(x.balance).toBe((await ds.getWallet(x.userId)).coins);
    expect(flowerTotals(st).earned).toBeGreaterThan(0);
    const log = await s.log(cls.id, {});
    expect(log.rows.reduce((a, r) => a + r.coins, 0)).toBe(st.reduce((a, x) => a + x.balance, 0));
  });
  it('em leo tháp đúng một câu: hoa vào đúng mục Leo tháp; làm lại thì không thêm', async () => {
    const { ds } = await make('khang5a1');
    const me = (await ds.getCurrentUser())!;
    const item = (await ds.listItems({ grade: 5 })).find((i) => i.type === 'MCQ')!;
    const right = (item.payload as { options?: { id: string }[] }).options!;
    const go = async () => { for (const o of right) await ds.submitAnswer({ userId: me.id, item, response: { choice: o.id }, context: { source: 'arena', origin: 'leo-thap' } }); };
    const before = (await ds.listRewards(me.id, 9999)).length;
    await go(); await go();
    const all = await ds.listRewards(me.id, 9999);
    expect(all.length - before).toBeLessThanOrEqual(1);
    expect(all.find((x) => x.sourceId === `${item.id}@arena`)).toMatchObject({ origin: 'leo-thap', sourceType: 'arena' });
  });
  it('học sinh, thầy/cô lớp khác bị từ chối; không xem được em ngoài lớp', async () => {
    const { ds, s } = await make('cothu');
    const all = await ds.listClasses();
    const a4 = all.find((c) => c.name === '4A')!, other = all.find((c) => c.teacherId !== a4.teacherId && !c.coTeacherIds?.includes('u-cothu'))!;
    await expect(s.stats(other.id, {})).rejects.toThrow('Chỉ thầy/cô của lớp');
    await expect(s.log(a4.id, { userId: other.studentIds.find((x) => !a4.studentIds.includes(x)) ?? 'khong-co' })).rejects.toThrow('không có trong lớp');
    await ds.signIn((await ds.listStudents(a4.id))[0]!.username!, '123456');
    await expect(s.stats(a4.id, {})).rejects.toThrow('Chỉ thầy/cô của lớp');
  });
});

describe('bản Supabase', () => {
  it('câu tự luyện gửi kèm mục cho hàm chấm', () => {
    expect(readFileSync(resolve(root, 'packages/data/src/supabase/SupabaseDataSource.ts'), 'utf8')).toContain('context.origin ? { origin: context.origin } : {}');
  });
  const client = (r: { data?: unknown; error?: unknown }) => { const rpc = vi.fn(async () => ({ data: r.data ?? null, error: r.error ?? null })); return { rpc, s: new SupabaseFlowerService({ rpc } as never) }; };
  it('gọi đúng hàm, đúng tham số', async () => {
    const a = client({ data: [{ userId: 'x', balance: 1, spent: 0, sources: {} }] });
    expect(await a.s.stats('c1', { from: 'F', to: 'T' })).toHaveLength(1);
    expect(a.rpc).toHaveBeenCalledWith('flower_stats', { p_class: 'c1', p_from: 'F', p_to: 'T' });
    const b = client({ data: null });
    expect(await b.s.log('c1', { userId: 'u1' })).toEqual({ rows: [], more: false });
    expect(b.rpc).toHaveBeenCalledWith('flower_log', { p_class: 'c1', p_user: 'u1', p_from: null, p_to: null });
  });
  it('chưa chạy SQL 62 thì nói rõ; lỗi quyền giữ nguyên lời máy chủ; lỗi lạ thì nói dễ hiểu', async () => {
    await expect(client({ error: { code: 'PGRST202', message: 'Could not find the function v2.flower_stats' } }).s.stats('c', {})).rejects.toThrow('Cần chạy tệp SQL 62');
    await expect(client({ error: { code: '42501', message: 'Chỉ thầy/cô của lớp mới xem được thống kê bông hoa.' } }).s.stats('c', {})).rejects.toThrow('Chỉ thầy/cô của lớp');
    await expect(client({ error: { message: 'TypeError: Failed to fetch' } }).s.stats('c', {})).rejects.toThrow('Chưa tải được thống kê bông hoa');
  });
});
