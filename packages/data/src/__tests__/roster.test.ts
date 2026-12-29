import { describe, expect, it } from 'vitest';
import { classKey, gradeOfClassName, planRoster, planTeachers, readRoster, readTeachers, studentListXlsx, studentTemplateXlsx, teacherListXlsx, teacherTemplateXlsx } from '../export/roster';
import { readXlsx, writeXlsx, type XCell } from '../export/xlsx';

const book = (...sheets: [string, XCell[][]][]) => writeXlsx(sheets.map(([name, rows]) => ({ name, rows })));
const short = (rows: { className: string; name: string }[]) => rows.map((r) => `${r.className}: ${r.name}`);

describe('tên lớp', () => {
  it('so tên lớp không kể cách viết', () => {
    expect([classKey('Lớp 5A1'), classKey(' 5a1 '), classKey('5/1'), classKey('')]).toEqual(['5a1', '5a1', '51', '']);
  });
  it('khối suy từ tên lớp tiểu học, tên lạ thì không đoán', () => {
    expect(['5A', '5a1', 'Lớp 4B', '3/2', '10A1', 'Mầm', '5A1, 5A2', '6A'].map(gradeOfClassName)).toEqual([5, 5, 4, 3, undefined, undefined, undefined, undefined]);
  });
});

describe('đọc danh sách học sinh', () => {
  it('một trang nhiều lớp theo cột Lớp, có dòng trống giữa các lớp', () => {
    const rows = readRoster(book(['DS', [['STT', 'Họ và tên', 'Lớp', 'Mã học sinh'], [1, 'Nguyễn An', '5A1', '001'], [2, 'Trần Bình', '5A1', '002'], [], [], [], [], [1, 'Lê Chi', '5A2', null]]]));
    expect(short(rows)).toEqual(['5A1: Nguyễn An', '5A1: Trần Bình', '5A2: Lê Chi']);
    expect(rows.map((r) => [r.line, r.code])).toEqual([[2, '001'], [3, '002'], [8, '']]);
  });
  it('mỗi lớp một trang tính: lấy lớp từ dòng tên bảng, không có thì từ tên trang tính', () => {
    const rows = readRoster(book(
      ['Sheet1', [['TRƯỜNG TH A'], ['DANH SÁCH HỌC SINH LỚP 5A1 NĂM HỌC 2026-2027'], [], ['STT', 'Họ đệm', 'Tên'], [1, 'Nguyễn Văn', 'An']]],
      ['5A2', [['STT', 'Họ và tên'], [1, 'Trần Bình']]],
      ['Hướng dẫn', [['STT', 'Họ và tên', 'Lớp'], [1, 'Ví Dụ', '5A9']]],
    ));
    expect(short(rows)).toEqual(['5A1: Nguyễn Văn An', '5A2: Trần Bình']);
  });
  it('nhiều bảng nối nhau trên một trang: không gộp nhầm lớp sau vào lớp trước', () => {
    const rows = readRoster(book(['Khối 5', [
      ['Lớp 5A1'], ['STT', 'Họ và tên'], [1, 'Nguyễn An'], [2, 'Trần Bình'],
      ['Lớp: 5A2'], ['STT', 'Họ và tên'], [1, 'Lê Chi'],
      [], ['Người lập bảng'], [null, 'Phạm Dung'],
    ]]));
    expect(short(rows)).toEqual(['5A1: Nguyễn An', '5A1: Trần Bình', '5A2: Lê Chi']);
  });
  it('bảng in lại dòng tiêu đề ở trang sau vẫn là lớp cũ; tệp không ghi lớp thì để trống', () => {
    expect(short(readRoster(book(['x', [['Lớp 4B'], ['STT', 'Họ và tên'], [1, 'Nguyễn An'], ['STT', 'Họ và tên'], [2, 'Trần Bình']]])))).toEqual(['4B: Nguyễn An', '4B: Trần Bình']);
    expect(short(readRoster(book(['Sheet1', [['Danh sách lớp 5 năm học 2026'], ['STT', 'Họ và tên'], [1, 'Nguyễn An']]])))).toEqual([': Nguyễn An']);
  });
  it('tệp mẫu chưa điền: báo rõ, không coi dòng số thứ tự là học sinh', () => {
    expect(() => readRoster(studentTemplateXlsx())).toThrow(/Không thấy học sinh/);
    expect(() => readTeachers(teacherTemplateXlsx())).toThrow(/Không thấy giáo viên/);
    expect(readXlsx(studentTemplateXlsx('5A1')).sheets.map((s) => s.name)).toEqual(['Lớp 5A1', 'Hướng dẫn']);
  });
});

describe('so với học sinh đang có', () => {
  const classes = [{ id: 'a1', name: '5A1' }, { id: 'a2', name: '5A2' }];
  const students = [
    { id: 's1', name: 'Nguyễn An', externalCode: '001', classId: 'a1' },
    { id: 's2', name: 'Trần Bình', classId: 'a1' },
    { id: 's3', name: 'Lê Chi', externalCode: '003', classId: 'a2' },
    { id: 's4', name: 'Vũ Giang' },
  ];
  const plan = (rows: XCell[][], target = {}) => planRoster(readRoster(book(['DS', [['STT', 'Họ và tên', 'Lớp', 'Mã học sinh'], ...rows]])), classes, students, target);
  it('đã có, thêm mã, em mới, em ở lớp khác, trùng dòng', () => {
    const [g] = plan([
      [1, 'Nguyễn An', '5A1', '001'], [2, 'Trần Bình', '5A1', '002'], [3, 'Lê Chi', '5A1', '003'], [4, 'Đỗ Em', '5A1', '005'],
      [5, 'Đỗ Em', '5A1', '005'], [6, 'Vũ Giang', '5A1', ''], [7, 'Hồ Hà', '5A1', ''], [8, 'Hồ Hà', '5A1', ''],
    ]);
    expect(g).toMatchObject({ classId: 'a1', className: '5A1' });
    expect(g!.rows.map((r) => r.state)).toEqual(['same', 'code', 'elsewhere', 'new', 'twice', 'elsewhere', 'new', 'unsure']);
    expect(g!.rows[2]!.student?.id).toBe('s3');
  });
  it('hai em trùng tên nhưng mã khác nhau: không tự đổi mã của em cũ', () => {
    expect(plan([[1, 'Nguyễn An', '5A1', '999']])[0]!.rows[0]).toMatchObject({ state: 'unsure', student: { id: 's1' } });
  });
  it('lớp chưa có: em nào cũng mới, nhắc em trùng tên ở lớp khác; thầy cô chọn được lớp khác cho cả nhóm', () => {
    const [g] = plan([[1, 'Trần Bình', '5A3', '']]);
    expect(g).toMatchObject({ className: '5A3', rows: [{ state: 'new', namesake: { id: 's2' } }] });
    expect(g!.classId).toBeUndefined();
    expect(plan([[1, 'Trần Bình', '5A3', '']], { '5a3': 'a1' })[0]).toMatchObject({ classId: 'a1', rows: [{ state: 'same' }] });
  });
  it('tải danh sách về rồi nhập lại: không tạo thêm ai', () => {
    const bytes = studentListXlsx(classes.map((c) => ({ name: c.name, students: students.filter((s) => s.classId === c.id) })));
    expect(planRoster(readRoster(bytes), classes, students).flatMap((g) => g.rows.map((r) => r.state))).toEqual(['same', 'same', 'same']);
  });
});

describe('danh sách giáo viên', () => {
  const classes = [{ id: 'a1', name: '5A1', teacherId: 't1' }, { id: 'a2', name: '5A2' }];
  it('nhận tên đăng nhập, lớp chủ nhiệm và việc sẽ làm', () => {
    const rows = readTeachers(book(['GV', [['STT', 'Họ tên GV', 'Tên đăng nhập', 'Lớp chủ nhiệm'],
      [1, 'Nguyễn Thu', '', '5A1'], [2, 'Trần Lan', 'CoLan', '5A2'], [3, 'Lê Mai', 'admin', ''], [4, 'Phạm Nga', '', 'Lớp 4B'], [5, 'Đỗ Oanh', '', '5A2'], [6, 'Hồ Phú', '', 'Tổ 1'], [7, 'Hồ Phú', '', '']]]));
    const plan = planTeachers(rows, [{ name: 'Vũ Quang', username: 'quangv' }, { name: 'Quản trị', username: 'admin' }], ['admin', 'quangv'], classes);
    expect(plan.map((t) => [t.username, t.state, t.homeroom?.kind])).toEqual([
      ['', 'new', 'has'], ['colan', 'new', 'assign'], ['admin', 'taken', undefined], ['', 'new', 'create'], ['', 'new', 'has'], ['', 'new', 'bad'], ['', 'twice', undefined]]);
    expect(plan[3]!.homeroom).toEqual({ kind: 'create', name: '4B', grade: 4 });
  });
  it('cùng họ tên với thầy cô đã có nhưng tên đăng nhập khác: để quản trị quyết', () => {
    const rows = readTeachers(book(['GV', [['STT', 'Họ và tên', 'Tên đăng nhập'], [1, 'Vũ Quang', 'thayquang'], [2, 'Vũ Quang', '']]]));
    expect(planTeachers(rows, [{ name: 'Vũ Quang', username: 'quangv' }], ['quangv'], classes).map((t) => t.state)).toEqual(['unsure', 'same']);
  });
  it('tải danh sách về rồi nhập lại: ai cũng đã có', () => {
    const list = [{ name: 'Vũ Quang', username: 'quangv', homeroom: ['5A1', '5A2'], coTeach: [] }];
    expect(planTeachers(readTeachers(teacherListXlsx(list)), list, ['quangv'], classes).map((t) => t.state)).toEqual(['same']);
  });
});
