import { describe, expect, it } from 'vitest';
import {
  cleanSeatPlan, fillByTeams, fillSeats, newSeatPlan, placeStudent, readClassSeats, resizeSeatPlan, seatKeys, seatNames, seatOf, seatedCount, shiftSeats, shuffled, toggleDesk, togglePin,
  unseatStudent, type SeatPlan,
} from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { DemoSchoolSource, SupabaseSchoolSource } from '../school';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `h${i + 1}`);
const plan = (o: Partial<SeatPlan> = {}): SeatPlan => ({ id: 'a', name: 'A', rows: 2, cols: 3, per: 2, teacher: 'trai', off: [], seats: {}, pins: [], ...o });
const sorted = (p: SeatPlan) => Object.values(p.seats).sort();

describe('sơ đồ chỗ ngồi: tính toán', () => {
  it('sơ đồ mới luôn đủ chỗ cho sĩ số', () => {
    for (let n = 1; n <= 60; n++) { const p = newSeatPlan('x', 'X', n); expect(seatKeys(p).length, `${n} em`).toBeGreaterThanOrEqual(n); expect(seatedCount(fillSeats(p, ids(n)))).toBe(n); }
  });
  it('xếp theo thứ tự: bàn đầu các dãy trước, bỏ qua bàn đã bớt', () => {
    const p = fillSeats(plan({ off: ['0.1'] }), ids(5));
    expect(p.seats).toEqual({ '0.0.0': 'h1', '0.0.1': 'h2', '0.2.0': 'h3', '0.2.1': 'h4', '1.0.0': 'h5' });
  });
  it('đổi chỗ, xếp em đang chờ, chạm lại chỗ cũ', () => {
    const p = fillSeats(plan(), ['h1', 'h2']);
    expect(placeStudent(p, 'h1', '0.0.0')).toBe(p);
    expect(placeStudent(p, 'h1', '0.0.1').seats).toEqual({ '0.0.0': 'h2', '0.0.1': 'h1' });
    expect(placeStudent(p, 'h1', '1.2.1').seats).toEqual({ '0.0.1': 'h2', '1.2.1': 'h1' });
    const q = placeStudent(togglePin(p, 'h1'), 'h9', '0.0.0');
    expect(q.seats).toEqual({ '0.0.0': 'h9', '0.0.1': 'h2' });
    expect(q.pins).toEqual([]);
    expect(unseatStudent(p, 'h1').seats).toEqual({ '0.0.1': 'h2' });
  });
  it('bớt bàn thì các em ở bàn đó ra chờ, đặt lại được', () => {
    const p = toggleDesk(togglePin(fillSeats(plan(), ids(3)), 'h1'), '0.0');
    expect([p.off, sorted(p), p.pins]).toEqual([['0.0'], ['h3'], []]);
    expect(toggleDesk(p, '0.0').off).toEqual([]);
  });
  it('đổi cỡ giữ em còn chỗ, em mất chỗ ra chờ', () => {
    const p = fillSeats(plan(), ids(12));
    expect(seatedCount(resizeSeatPlan(p, { rows: 1 }))).toBe(6);
    expect(resizeSeatPlan(p, { per: 1 }).seats['0.1.0']).toBe('h3');
    expect(resizeSeatPlan(plan({ off: ['1.2'] }), { cols: 2 }).off).toEqual([]);
  });
  it('xếp lại không dời em đã ghim', () => {
    const p = togglePin(fillSeats(plan(), ids(12)), 'h5');
    const at = seatOf(p, 'h5')!;
    for (const q of [fillSeats(p, [...ids(12)].reverse()), shiftSeats(p, 'day'), shiftSeats(p, 'ban'), fillByTeams(p, [ids(6), ids(12).slice(6)], [])]) {
      expect(seatOf(q, 'h5')).toBe(at);
      expect(sorted(q)).toEqual([...ids(12)].sort());
    }
  });
  it('đổi dãy, lùi bàn: đủ vòng thì về chỗ cũ', () => {
    const p = fillSeats(plan({ rows: 3 }), ids(11));
    expect(shiftSeats(p, 'day').seats['0.1.0']).toBe('h1');
    expect(shiftSeats(p, 'ban').seats['1.0.0']).toBe('h1');
    expect(shiftSeats(shiftSeats(shiftSeats(p, 'day'), 'day'), 'day').seats).toEqual(p.seats);
    expect(shiftSeats(shiftSeats(shiftSeats(p, 'ban'), 'ban'), 'ban').seats).toEqual(p.seats);
  });
  it('đổi dãy khi có bàn đã bớt, chỗ ghim: không em nào mất chỗ', () => {
    let p = togglePin(togglePin(fillSeats(plan({ rows: 4, cols: 4, off: ['0.1', '3.3', '2.0'] }), ids(24)), 'h3'), 'h8');
    for (let i = 0; i < 12; i++) { p = shiftSeats(p, i % 3 ? 'day' : 'ban'); expect(sorted(p)).toEqual([...ids(24)].sort()); expect(p.pins).toEqual(['h3', 'h8']); }
  });
  it('theo tổ: mỗi tổ một dãy; không đủ dãy thì ngồi nối tiếp; em chưa có tổ ngồi sau', () => {
    const p = fillByTeams(plan(), [['h1', 'h2', 'h3'], ['h4', 'h5']], ['h6', 'h7']);
    const day = (q: SeatPlan, c: number) => Object.keys(q.seats).filter((k) => k.split('.')[1] === String(c)).map((k) => q.seats[k]);
    expect(day(p, 0)).toEqual(expect.arrayContaining(['h1', 'h2', 'h3']));
    expect(day(p, 1)).toEqual(expect.arrayContaining(['h4', 'h5']));
    expect(seatedCount(p)).toBe(7);
    const q = fillByTeams(plan({ cols: 2 }), [['h1', 'h2'], ['h3', 'h4'], ['h5', 'h6']], ['h7']);
    expect(day(q, 0)).toEqual(['h1', 'h2', 'h3', 'h4']);
    expect(day(q, 1)).toEqual(['h5', 'h6', 'h7']);
  });
  it('đông hơn số chỗ: phần dư ra chờ, không lỗi', () => {
    expect(seatedCount(fillSeats(plan({ rows: 1, cols: 1 }), ids(9)))).toBe(2);
    expect(seatedCount(fillByTeams(plan({ rows: 1, cols: 1 }), [ids(5)], ['h8']))).toBe(2);
  });
  it('trộn ngẫu nhiên giữ đủ em', () => {
    const r = shuffled(ids(30), () => 0.3);
    expect([...r].sort()).toEqual([...ids(30)].sort());
    expect(r).not.toEqual(ids(30));
  });
  it('tên trên ghế: hai chữ cuối, trùng thì ghi cả họ tên', () => {
    const m = seatNames([{ id: '1', name: 'Nguyễn Minh An' }, { id: '2', name: 'Trần Minh An' }, { id: '3', name: 'Lê  Bảo Ngọc' }, { id: '4', name: 'Tí' }]);
    expect([...m.values()]).toEqual(['Nguyễn Minh An', 'Trần Minh An', 'Bảo Ngọc', 'Tí']);
  });
  it('soát sơ đồ: em ra khỏi lớp, em trùng, chỗ lạ; cùng nội dung thì cùng JSON', () => {
    const p = cleanSeatPlan(plan({ off: ['1.0', '9.9'], pins: ['h2', 'h1', 'h9'], seats: { '0.1.0': 'h2', '0.0.0': 'h1', '1.0.0': 'h3', '0.2.0': 'h1', '7.7.7': 'h4', '0.1.1': 'h9' } }), ids(4));
    expect(p).toMatchObject({ off: ['1.0'], seats: { '0.0.0': 'h1', '0.1.0': 'h2' }, pins: ['h1', 'h2'] });
    const q = cleanSeatPlan({ seats: { '0.0.0': 'h1', '0.1.0': 'h2' }, pins: ['h1', 'h2'], off: ['1.0'], teacher: 'trai', per: 2, cols: 3, rows: 2, name: 'A', id: 'a' }, ids(4));
    expect(JSON.stringify(q)).toBe(JSON.stringify(p));
  });
  it('đọc từ kho: dữ liệu lạ không làm hỏng trang', () => {
    for (const bad of [null, undefined, 3, {}, { plans: [] }, { plans: 'x' }, { plans: [null, 5] }]) expect(readClassSeats(bad)).toBeNull();
    expect(readClassSeats({ plans: [{ id: 'a', rows: 99, cols: 'x', per: 3, seats: { '0.0.0': 5, '0.0.1': 'h1' } }], active: 'z' })).toEqual({ active: 'a', plans: [{ id: 'a', name: 'Sơ đồ', rows: 5, cols: 4, per: 2, teacher: 'trai', off: [], pins: [], seats: { '0.0.1': 'h1' } }] });
  });
});

describe('sơ đồ chỗ ngồi: lưu', () => {
  it('chủ nhiệm lưu, cùng dạy xem, người khác thì không (SQL 50)', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage() });
    const school = new DemoSchoolSource(ds, { rand: () => 0.5 });
    await ds.signIn('admin', '123456');
    const cls = async (n: string) => (await ds.listClasses()).find((c) => c.name === n)!;
    const a = await cls('4A'), b = await cls('2A');
    await school.saveClass({ id: b.id, name: '2A', grade: 2, teacherId: b.teacherId, coTeacherIds: ['u-cothu'] });
    await ds.signIn('colan', '123456');
    expect(await school.getClassSeats(b.id)).toBeNull();
    const p = fillSeats(newSeatPlan('sd-1', '  Ngày   thường ', b.studentIds.length), [...b.studentIds, a.studentIds[0]!]);
    const saved = await school.saveClassSeats(b.id, { plans: [p], active: 'x' });
    expect(saved).toMatchObject({ active: 'sd-1', byName: 'Cô Lan' });
    expect(saved.plans[0]!.name).toBe('Ngày thường');
    expect(sorted(saved.plans[0]!)).toEqual([...b.studentIds].sort());
    await expect(school.saveClassSeats(b.id, { plans: [], active: '' })).rejects.toThrow('từ 1 đến 5');
    await expect(school.saveClassSeats(b.id, { plans: [{ ...p, name: ' ' }], active: '' })).rejects.toThrow('Tên sơ đồ');
    await expect(school.saveClassSeats(a.id, { plans: [p], active: '' })).rejects.toThrow('Chỉ giáo viên chủ nhiệm');
    await ds.signIn('cothu', '123456');
    expect((await school.getClassSeats(b.id))?.plans[0]!.seats).toEqual(saved.plans[0]!.seats);
    await expect(school.saveClassSeats(b.id, { plans: [p], active: '' })).rejects.toThrow('Chỉ giáo viên chủ nhiệm');
    await ds.signIn('an2a1', '123456');
    await expect(school.getClassSeats(b.id)).rejects.toThrow('Chỉ giáo viên của lớp');
  });
  it('chưa chạy SQL 50 thì báo rõ; chạy rồi thì gọi đúng hàm', async () => {
    const calls: unknown[] = [];
    let reply: unknown;
    const client = { rpc: async (fn: string, args: unknown) => { calls.push([fn, args]); return reply === undefined ? { data: null, error: { code: 'PGRST202', message: 'x' } } : { data: reply, error: null }; } };
    const src = new SupabaseSchoolSource({} as never, client as never);
    const doc = { plans: [plan()], active: 'a' };
    await expect(src.getClassSeats('l1')).rejects.toThrow('SQL 50');
    await expect(src.saveClassSeats('l1', doc)).rejects.toThrow('SQL 50');
    reply = null;
    expect(await src.getClassSeats('l1')).toBeNull();
    reply = { ...doc, updatedAt: '2026-12-29T01:00:00Z', byName: null };
    expect(await src.saveClassSeats('l1', { ...doc, byName: 'cũ' })).toEqual({ ...doc, updatedAt: '2026-12-29T01:00:00Z' });
    expect(calls.at(-1)).toEqual(['seat_plan_save', { p_class: 'l1', p_doc: doc }]);
  });
});
