import { describe, expect, it } from 'vitest';
import type { AnyResponse, AttendanceRecord, AttendanceStatus, Item, ScoreResult } from '@openedu/contracts';
import { addDays, attendancePeriod, attendanceRateText, attendanceTally, classAttendance, isRealDay } from '../attendance';
import { DemoDataSource } from '../demo/DemoDataSource';
import {
  attendanceBook, attendanceChangeText, attendanceDayText, attendanceSheet, parseAttendance, parseHeadDay, parseMark, planAttendance, readXlsx, rowsToSave, schoolDaysOf, writeXlsx,
  type AttendanceStudent, type XCell,
} from '../export';
import { MemoryStorage } from '../storage';
import type { V2Client } from '../supabase/client';
import { SupabaseDataSource } from '../supabase/SupabaseDataSource';

const TODAY = '2026-12-31';
const S: AttendanceStudent[] = [
  { id: 'a', name: 'Nguyễn Minh An', username: 'an4a1', externalCode: '0012345' },
  { id: 'b', name: 'Trần Thị Bình', username: 'binh4a2' },
  { id: 'c', name: 'Tống Khánh Chi', username: 'chi4a3' },
];
const rec = (date: string, entries: Record<string, AttendanceStatus>): AttendanceRecord => ({ classId: 'k', date, entries });
const RECS = [
  rec('2026-12-28', { a: 'co-mat', b: 'vang-co-phep', c: 'muon' }),
  rec('2026-12-29', { a: 'co-mat', b: 'vang-khong-phep' }), // em c chưa có dòng của buổi này
];
const ctx = { className: '4A', students: S, records: RECS };
/** Trang tính tự soạn: tiêu đề rồi các dòng. */
const file = (head: XCell[], rows: XCell[][], title?: string) => writeXlsx([{ name: 'Sheet1', header: title ? 1 : 0, rows: [...(title ? [[title]] : []), head, ...rows] }]);
const plan = (bytes: Uint8Array, c = ctx) => planAttendance(parseAttendance(bytes, TODAY), c);

describe('thống kê điểm danh', () => {
  it('khoảng tuần (thứ Hai đến Chủ nhật), tháng; qua năm mới, tháng Hai', () => {
    expect(attendancePeriod('tuan', '2026-12-31')).toEqual({ from: '2026-12-28', to: '2027-01-03', label: 'Tuần 28/12/2026 – 03/01/2027' });
    expect(attendancePeriod('tuan', '2027-01-03').from).toBe('2026-12-28'); // Chủ nhật thuộc tuần trước đó
    expect(attendancePeriod('thang', '2026-12-31')).toEqual({ from: '2026-12-01', to: '2026-12-31', label: 'Tháng 12/2026' });
    expect(attendancePeriod('thang', '2028-02-10').to).toBe('2028-02-29');
    // Bấm lùi, tiến: ngày liền trước, liền sau luôn rơi vào đợt kề bên.
    for (const kind of ['tuan', 'thang'] as const) {
      const p = attendancePeriod(kind, '2027-01-01');
      expect(attendancePeriod(kind, addDays(p.from, -1)).to).toBe(addDays(p.from, -1));
      expect(attendancePeriod(kind, addDays(p.to, 1)).from).toBe(addDays(p.to, 1));
    }
  });

  it('đếm từng em theo bốn trạng thái; buổi chưa ghi cho em thì không coi là có mặt', () => {
    const r = classAttendance(S, [...RECS, rec('2026-12-30', { cu: 'co-mat' })]);
    expect(r.dates).toEqual(['2026-12-28', '2026-12-29']); // buổi chỉ có em đã chuyển lớp thì bỏ
    expect(r.left).toBe(1);
    expect(r.students.map((s) => [s.studentId, s.present, s.late, s.excused, s.unexcused, s.days, s.rate])).toEqual([
      ['a', 2, 0, 0, 0, 2, 1], ['b', 0, 0, 1, 1, 2, 0], ['c', 0, 1, 0, 0, 1, 1],
    ]);
    expect(r.byDate['2026-12-28']).toMatchObject({ present: 1, late: 1, excused: 1, unexcused: 0, days: 3 });
    expect(r.total).toMatchObject({ present: 2, late: 1, excused: 1, unexcused: 1, days: 5, rate: 3 / 5 });
    expect(r.mark('2026-12-29', 'c')).toBeUndefined();
  });

  it('chưa có buổi nào: tỉ lệ để trống; 99,96% không hiện thành 100%', () => {
    expect(classAttendance(S, []).total.rate).toBeNull();
    expect([null, 1, 29 / 30, 0.9996, 0].map(attendanceRateText)).toEqual(['–', '100%', '96,7%', '99,9%', '0%']);
    expect(attendanceTally(['co-mat', undefined, 'xyz' as AttendanceStatus]).days).toBe(1);
  });
});

describe('xuất Excel điểm danh', () => {
  it('mỗi em một dòng, mỗi buổi một cột, đủ dấu tiếng Việt, có dòng tổng của lớp', () => {
    const wb = readXlsx(attendanceBook({ className: '4A', label: 'Tuần 28/12/2026 – 03/01/2027', students: S, records: RECS }));
    const r = wb.sheets[0]!.rows;
    expect(wb.sheets.map((s) => s.name)).toEqual(['Điểm danh', 'Cách điền']);
    expect(r[0]![0]).toBe('ĐIỂM DANH LỚP 4A — TUẦN 28/12/2026 – 03/01/2027');
    expect(r[3]).toEqual(['STT', 'Mã học sinh', 'Họ và tên', 'T2\n28/12\n2026', 'T3\n29/12\n2026', 'Có mặt', 'Đi muộn', 'Vắng có phép', 'Vắng không phép', 'Chuyên cần']);
    expect(r[4]).toEqual([1, '0012345', 'Nguyễn Minh An', 'x', 'x', 2, 0, 0, 0, '100%']);
    expect(r[5]).toEqual([2, 'binh4a2', 'Trần Thị Bình', 'P', 'K', 0, 0, 1, 1, '0%']);
    expect(r[6]).toEqual([3, 'chi4a3', 'Tống Khánh Chi', 'M', '-', 0, 1, 0, 0, '100%']);
    expect(r[7]!.slice(2, 5)).toEqual(['Số em vắng', 1, 1]);
    expect(r[8]!.slice(2, 5)).toEqual(['Số em đi muộn', 1, 0]);
    expect(r[9]!.slice(2)).toEqual(['Cả lớp (lượt)', null, null, 2, 1, 1, 1, '60%']);
  });

  it('tệp mẫu: thêm cột trống cho ngày học chưa điểm danh, không quá hôm nay, không có cuối tuần', () => {
    expect(schoolDaysOf('2026-12-24', '2027-01-08', TODAY)).toEqual(['2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    const r = readXlsx(attendanceBook({ className: '4A', label: 'x', students: S, records: RECS, blankDays: schoolDaysOf('2026-12-28', '2027-01-03', TODAY) })).sheets[0]!.rows;
    expect(r[3]!.slice(3, 7).map((h) => String(h).split('\n')[1])).toEqual(['28/12', '29/12', '30/12', '31/12']);
    expect(r[4]!.slice(3, 7)).toEqual(['x', 'x', null, null]);
  });
});

describe('nhập tệp điểm danh', () => {
  it('xuất rồi nhập lại chính tệp đó: khớp hết, không có gì để ghi', () => {
    const p = plan(attendanceBook({ className: '4A', label: 'Tháng 12/2026', students: S, records: RECS }));
    expect(p.error).toBeUndefined();
    expect(p.problems).toEqual([]);
    expect(p.matched.map((m) => [m.line, m.studentId])).toEqual([[5, 'a'], [6, 'b'], [7, 'c']]);
    expect(p.days.map((d) => [d.date, d.isNew, d.same, d.changes.length, Object.keys(d.add).length, d.missing])).toEqual([['2026-12-28', false, 3, 0, 0, []], ['2026-12-29', false, 2, 0, 0, ['Tống Khánh Chi']]]);
    expect(rowsToSave(p, 'k', new Set(p.days.map((d) => d.date)))).toEqual([]);
  });

  it('điền tệp mẫu: buổi mới được lưu, ô trống là có mặt, cột trống bỏ qua', () => {
    const wb = readXlsx(attendanceBook({ className: '4A', label: 'x', students: S, records: RECS, blankDays: ['2026-12-30', '2026-12-31'] })).sheets[0]!;
    wb.rows[5]![5] = 'k'; // Bình vắng không phép ngày 30/12, các em khác bỏ trống
    const p = plan(writeXlsx([{ name: wb.name, header: 3, rows: wb.rows }]));
    expect(p.blankDays).toEqual(['2026-12-31']);
    const d = p.days.find((x) => x.date === '2026-12-30')!;
    expect(d).toMatchObject({ isNew: true, add: { a: 'co-mat', b: 'vang-khong-phep', c: 'co-mat' }, changes: [], missing: [] });
    expect(d.tally).toMatchObject({ present: 2, unexcused: 1 });
    expect(rowsToSave(p, 'k', new Set())).toEqual([{ classId: 'k', date: '2026-12-30', entries: { a: 'co-mat', b: 'vang-khong-phep', c: 'co-mat' } }]);
  });

  it('buổi đã điểm danh mà tệp ghi khác: không đè, chỉ đổi khi chọn; em còn thiếu thì ghi thêm', () => {
    const p = plan(file(['STT', 'Họ và tên', '29/12/2026'], [[1, 'Nguyễn Minh An', 'M'], [2, 'Trần Thị Bình', 'K'], [3, 'Tống Khánh Chi', 'P']]));
    const d = p.days[0]!;
    expect(d).toMatchObject({ isNew: false, same: 1, add: { c: 'vang-co-phep' } });
    expect(d.changes.map(attendanceChangeText)).toEqual(['Nguyễn Minh An (có mặt → đi muộn)']);
    expect(rowsToSave(p, 'k', new Set())[0]!.entries).toEqual({ c: 'vang-co-phep' });
    expect(rowsToSave(p, 'k', new Set(['2026-12-29']))[0]!.entries).toEqual({ a: 'muon', c: 'vang-co-phep' });
  });

  it('sai tên, thiếu tên, trùng dòng, mã của em khác: báo đúng dòng, các dòng còn lại vẫn nhận', () => {
    const p = plan(file(['STT', 'Mã học sinh', 'Họ và tên', '30/12/2026'], [
      [1, '0012345', 'Nguyễn Minh An', 'x'], [2, '', 'Lê Văn Lạ', 'x'], [3, 'chi4a3', 'Trần Thị Bình', 'P'], [4, '', 'tran thi binh', 'P'], [5, '', 'Trần Thị Bình', 'K'], [6, '', '', 'K'],
    ]));
    expect(p.matched.map((m) => [m.line, m.studentId])).toEqual([[2, 'a'], [5, 'b']]);
    expect(p.problems.map((x) => [x.where, x.what])).toEqual([['Dòng 7', '(không có tên)'], ['Dòng 3', 'Lê Văn Lạ'], ['Dòng 4', 'Trần Thị Bình'], ['Dòng 6', 'Trần Thị Bình']]);
    expect(p.problems[1]!.reason).toContain('Không có em này trong lớp 4A');
    expect(p.problems[2]!.reason).toContain('Mã chi4a3 là của em Tống Khánh Chi');
    expect(p.problems[3]!.reason).toContain('đã có ở dòng 5');
    expect(p.absent).toEqual(['Tống Khánh Chi']);
    expect(p.days[0]).toMatchObject({ add: { a: 'co-mat', b: 'vang-co-phep' }, missing: ['Tống Khánh Chi'] });
  });

  it('hai em trùng tên trong lớp: đòi mã; có mã thì nhận; tên khác nhau ở dấu thì chọn em viết đúng dấu', () => {
    const students: AttendanceStudent[] = [...S, { id: 'a2', name: 'Nguyễn Minh An', username: 'an4a9' }, { id: 'h1', name: 'Lê Thị Hoa', username: 'hoa1' }, { id: 'h2', name: 'Lê Thị Hoà', username: 'hoa2' }];
    const c = { ...ctx, students };
    const p = plan(file(['Mã học sinh', 'Họ và tên', '30/12/2026'], [['', 'Nguyễn Minh An', 'P'], ['', 'Lê Thị Hoà', 'K'], ['an4a9', 'Nguyễn Minh An', 'M']]), c);
    expect(p.problems).toEqual([{ where: 'Dòng 2', what: 'Nguyễn Minh An', reason: expect.stringContaining('Trong lớp có 2 em tên giống thế này') }]);
    expect(p.days[0]!.add).toEqual({ h2: 'vang-khong-phep', a2: 'muon' });
  });

  it('sai trạng thái: báo đúng ô, không đoán; các ô khác vẫn nhận', () => {
    const p = plan(file(['STT', 'Họ và tên', '30/12/2026', '31/12/2026'], [[1, 'Nguyễn Minh An', 'V', 'x'], [2, 'Trần Thị Bình', 'P', 1], [3, 'Tống Khánh Chi', '', '']]));
    expect(p.problems.map((x) => [x.where, x.what])).toEqual([['Ô C2', 'Nguyễn Minh An, 30/12/2026'], ['Ô D3', 'Trần Thị Bình, 31/12/2026']]);
    expect(p.days.map((d) => [d.add, d.missing])).toEqual([[{ b: 'vang-co-phep', c: 'co-mat' }, ['Nguyễn Minh An']], [{ a: 'co-mat', c: 'co-mat' }, ['Trần Thị Bình']]]);
    expect(['X', 'có mặt', 'Muộn', 'đi  muộn', 'P', 'Vắng có phép', 'CP', 'k', 'KP', 'vắng không phép', '', '–', 'V', '0', 'abc'].map(parseMark))
      .toEqual(['co-mat', 'co-mat', 'muon', 'muon', 'vang-co-phep', 'vang-co-phep', 'vang-co-phep', 'vang-khong-phep', 'vang-khong-phep', 'vang-khong-phep', '', 'none', null, null, null]);
  });

  it('sai ngày: ngày không có thật, chưa tới, quá cũ, trùng cột, tiêu đề không phải ngày', () => {
    const p = plan(file(['STT', 'Họ và tên', '31/11/2026', '04/01/2027', '30/12/2016', '30/12/2026', 'Thứ Tư 30-12-2026', 'Buổi sáng', 'Ghi chú'], [[1, 'Nguyễn Minh An', 'x', 'x', 'x', 'P', 'K', 'x', 'em ốm']]));
    expect(p.problems.map((x) => [x.where, x.what, x.reason.split('.')[0]!.split(',')[0]])).toEqual([
      ['Cột C', '31/11/2026', 'Ngày này không có thật'], ['Cột D', '04/01/2027', 'Ngày này chưa tới'], ['Cột E', '30/12/2016', 'Ngày này cách đây hơn một năm'],
      ['Cột G', '30/12/2026', 'Trùng ngày với cột F'], ['Cột H', 'Buổi sáng', 'Có điểm danh nhưng tiêu đề không phải ngày'],
    ]);
    expect(p.days.map((d) => [d.date, d.add])).toEqual([['2026-12-30', { a: 'vang-co-phep' }]]);
    const day = (v: XCell) => { const r = parseHeadDay(v, TODAY); return r && ('day' in r ? r.day : 'sai'); };
    expect(['T2\n04/01\n2026', '4/1/2026', '04-01-26', '2026-01-04', '29/02/2027', '31/12', '05/01', 'Có mặt', 'Học kì 1', new Date(Date.UTC(2026, 0, 4))].map(day))
      .toEqual(['2026-01-04', '2026-01-04', '2026-01-04', '2026-01-04', 'sai', '2026-12-31', '2026-01-05', null, null, '2026-01-04']);
    expect([isRealDay('2028-02-29'), isRealDay('2027-02-29'), isRealDay('2027-13-01')]).toEqual([true, false, false]);
  });

  it('nhầm lớp, nhầm tệp, tệp trống, không phải Excel: nói rõ, không lưu gì', () => {
    const own = attendanceBook({ className: '4A', label: 'Tháng 12/2026', students: S, records: RECS });
    const b = plan(own, { className: '4B', students: [{ id: 'z', name: 'Nguyễn Minh An' }], records: [] });
    expect(b.error).toContain('Tệp này ghi lớp 4A, còn thầy/cô đang mở lớp 4B');
    expect([b.days, rowsToSave(b, 'k', new Set())]).toEqual([[], []]);
    expect(plan(file(['Họ và tên', '30/12/2026'], [['Người Lạ', 'x']])).error).toContain('Không em nào trong tệp có ở lớp 4A');
    expect(plan(file(['Môn', 'Điểm'], [['Toán', 9]])).error).toContain('Không thấy bảng điểm danh');
    expect(plan(file(['Họ và tên', 'Ngày sinh'], [['Nguyễn Minh An', '01/02/2017']])).error).toContain('Không thấy cột ngày nào');
    expect(plan(attendanceBook({ className: '4A', label: 'x', students: S, records: [], blankDays: ['2026-12-30'] })).error).toContain('đều để trống');
    expect(plan(new TextEncoder().encode('không phải excel')).error).toBeTruthy();
    expect(plan(new Uint8Array(6 * 1024 * 1024)).error).toContain('5 MB');
  });

  it('đọc được tệp chuyên cần tải ở Xuất / nhập dữ liệu; họ Tống không bị nhầm là dòng tổng', () => {
    const sheet = attendanceSheet({ cls: { id: 'k', name: '4A' }, students: S.map((s) => ({ ...s, role: 'student' })), month: '2026-12', attendance: RECS } as unknown as Parameters<typeof attendanceSheet>[0]);
    const p = plan(writeXlsx([sheet]), { ...ctx, records: [] });
    expect([p.error, p.problems]).toEqual([undefined, []]);
    expect(p.days.map((d) => d.date)).toEqual(['2026-12-28', '2026-12-29']);
    expect(p.days[0]!.add).toEqual({ a: 'co-mat', b: 'vang-co-phep', c: 'muon' });
    const t = plan(file(['Họ và tên', '30/12/2026'], [['Tống Khánh Chi', 'P'], ['Tổng cộng', 1]]));
    expect([t.problems, t.days[0]!.add]).toEqual([[], { c: 'vang-co-phep' }]);
  });

  it('tên ngày viết đủ thứ', () => {
    expect(attendanceDayText('2027-01-04')).toBe('Thứ Hai 04/01/2027');
    expect(attendanceDayText('2027-01-03')).toBe('Chủ nhật 03/01/2027');
  });
});

describe('ghi nhiều buổi', () => {
  const NOW = new Date('2026-11-13T10:00:00+07:00');
  const score = (_i: Item, _r: AnyResponse | undefined): ScoreResult => ({ graded: true, correct: true, score: 1 });
  const demo = () => new DemoDataSource({ storage: new MemoryStorage(), now: () => NOW, relayUrl: 'ws://127.0.0.1:1', score });

  it('bản dùng thử: xuất, sửa, nhập lại rồi lưu; em không có trong tệp giữ nguyên', async () => {
    const ds = demo();
    await ds.signIn('cothu', '123456');
    const students = await ds.listStudents('c-4a');
    const range = { from: '2026-11-09', to: '2026-11-13' };
    const before = await ds.listAttendance('c-4a', range);
    expect(before.length).toBeGreaterThan(3);
    const wb = readXlsx(attendanceBook({ className: '4A', label: 'Tuần', students, records: before })).sheets[0]!;
    wb.rows[4]![3] = 'K';
    const c = { className: '4A', students, records: before };
    const p = planAttendance(parseAttendance(writeXlsx([{ name: wb.name, header: 3, rows: wb.rows.filter((_r, i) => i !== 5) }]), '2026-11-13'), c);
    const d = p.days.find((x) => x.changes.length)!;
    expect(d.date).toBe('2026-11-09');
    expect(await ds.saveAttendanceDays('c-4a', rowsToSave(p, 'c-4a', new Set([d.date])))).toBe(1);
    const after = (await ds.listAttendance('c-4a', range)).find((r) => r.date === d.date)!;
    expect(after.entries).toEqual({ ...before.find((r) => r.date === d.date)!.entries, [d.changes[0]!.studentId]: 'vang-khong-phep' });
    expect(Object.keys(after.entries)).toHaveLength(8);
  });

  it('Supabase: gửi gộp nhiều buổi trong ít lần, không cắt đôi một buổi; hỏng giữa chừng thì báo', async () => {
    const calls: { class_id: string; date: string; student_id: string; status: string }[][] = [];
    let failAt = 99;
    const sb = { from: (t: string) => ({ upsert: (rows: never, o: { onConflict: string }) => { expect([t, o.onConflict]).toEqual(['attendance', 'class_id,date,student_id']); if (calls.length === failAt) return Promise.resolve({ error: { message: 'mất mạng' } }); calls.push(rows); return Promise.resolve({ error: null }); } }) };
    const ds = new SupabaseDataSource(sb as unknown as V2Client);
    const days = Array.from({ length: 30 }, (_, k) => ({ date: addDays('2026-11-01', k), entries: Object.fromEntries(Array.from({ length: 45 }, (_x, i) => [`s${i}`, 'co-mat' as const])) }));
    expect(await ds.saveAttendanceDays('k', days)).toBe(1350);
    expect(calls.map((c) => c.length)).toEqual([585, 585, 180]);
    expect(calls.every((c) => new Set(c.map((r) => r.date)).size * 45 === c.length)).toBe(true);
    expect(calls[0]![0]).toMatchObject({ class_id: 'k', date: '2026-11-01', student_id: 's0', status: 'co-mat' });
    calls.length = 0; failAt = 1;
    await expect(ds.saveAttendanceDays('k', days)).rejects.toThrow('Mới lưu được một phần điểm danh');
    expect(await ds.saveAttendanceDays('k', [])).toBe(0);
  });
});
