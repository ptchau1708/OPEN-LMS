/** Cài đặt thêm của quản trị (SQL 52): học kì, môn của trường, hành vi thi đua chung, hạn mức AI. */
import { afterEach, describe, expect, it } from 'vitest';
import {
  applySubjectOverrides, customSkillCode, extraSubjectId, SUBJECT_LIST, SUBJECTS, subjectGradeNote, subjectOptionsFor, subjectsForGrade, type SchoolTerms, type SubjectId,
} from '@openedu/contracts';
import { periodRange } from '../assignReport';
import { classBehaviorStats } from '../behaviorStats';
import { DEFAULT_BEHAVIORS, defaultBehaviors, knownBehavior, setSchoolBehaviors } from '../engagement';
import { detectDocMeta, parseSubject } from '../import/meta';

const at = (d: string) => new Date(`${d}T12:00:00+07:00`);
const vn = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
const hk = (d: string, t?: SchoolTerms) => { const r = periodRange('hoc-ki', at(d), t); return [r.label, vn(r.from), vn(r.to)]; };

describe('học kì theo ngày của trường', () => {
  const terms: SchoolTerms = { '2026-2027': { hk1: '2026-09-07', hk2: '2027-01-18' } };
  it('chưa đặt: 1/9 và 16/1 như trước', () => {
    expect(hk('2026-12-29')).toEqual(['Học kì I năm học 2026–2027', '2026-09-01', '2027-01-16']);
    expect(hk('2027-01-16')).toEqual(['Học kì II năm học 2026–2027', '2027-01-16', '2027-09-01']);
    expect(hk('2026-08-31')).toEqual(['Học kì II năm học 2025–2026', '2026-01-16', '2026-09-01']);
  });
  it('đã đặt: theo ngày của năm học đó, năm khác vẫn theo mốc gốc', () => {
    expect(hk('2027-01-17', terms)).toEqual(['Học kì I năm học 2026–2027', '2026-09-07', '2027-01-18']);
    expect(hk('2027-01-18', terms)).toEqual(['Học kì II năm học 2026–2027', '2027-01-18', '2027-09-01']);
    // Trước ngày tựu trường của năm mới vẫn thuộc học kì II năm trước: không ngày nào bị rơi ra ngoài.
    expect(hk('2026-09-06', terms)).toEqual(['Học kì II năm học 2025–2026', '2026-01-16', '2026-09-07']);
    expect(hk('2025-10-10', terms)).toEqual(['Học kì I năm học 2025–2026', '2025-09-01', '2026-01-16']);
  });
  it('tựu trường từ tháng 8; mọi ngày trong ba năm đều nằm trong đúng một đợt', () => {
    const t: SchoolTerms = { ...terms, '2027-2028': { hk1: '2027-08-23', hk2: '2028-01-10' } };
    expect(hk('2027-08-25', t)[0]).toBe('Học kì I năm học 2027–2028');
    for (let d = Date.parse('2025-06-01T05:00:00Z'); d < Date.parse('2028-08-01T05:00:00Z'); d += 86_400_000) {
      const r = periodRange('hoc-ki', new Date(d), t);
      expect(Date.parse(r.from) <= d && d < Date.parse(r.to)).toBe(true);
    }
  });
  it('ngày hỏng thì dùng mốc gốc', () => { expect(hk('2026-12-29', { '2026-2027': { hk1: '', hk2: 'x' } })).toEqual(hk('2026-12-29')); });
});

describe('môn trường tự thêm', () => {
  afterEach(() => applySubjectOverrides({}));
  const gddp = 'mon-giao-duc-dia-phuong' as SubjectId;
  it('có trong ô chọn đúng lớp, đứng trước "Khác", gỡ thì hết', () => {
    applySubjectOverrides({ [gddp]: { name: 'Giáo dục địa phương', short: 'GDĐP', grades: [4, 5], color: 'nau' }, tnxh: { hidden: true } });
    expect(SUBJECTS[gddp]).toMatchObject({ name: 'Giáo dục địa phương', short: 'GDĐP', grades: [4, 5], colorVar: '--k-hist' });
    expect(subjectOptionsFor(4).map((s) => s.id).slice(-2)).toEqual([gddp, 'khac']);
    expect(subjectOptionsFor(2).map((s) => s.id)).not.toContain(gddp);
    expect(subjectsForGrade(4, { compulsory: true })).not.toContain(gddp);
    expect(subjectGradeNote(gddp)).toBe('lớp 4–5, tự chọn');
    expect(SUBJECT_LIST.at(-1)!.id).toBe('khac');
    applySubjectOverrides({});
    expect(Object.keys(SUBJECTS)).not.toContain(gddp);
    expect(SUBJECT_LIST.map((s) => s.id)).toContain('tnxh');
  });
  it('ẩn thì không còn trong ô chọn nhưng bài cũ vẫn đọc được tên', () => {
    applySubjectOverrides({ [gddp]: { name: 'Giáo dục địa phương', grades: [4], hidden: true } });
    expect(subjectOptionsFor(4).map((s) => s.id)).not.toContain(gddp);
    expect(subjectOptionsFor(4, [gddp]).map((s) => s.id)).toContain(gddp);
    expect(SUBJECTS[gddp].name).toBe('Giáo dục địa phương');
  });
  it('máy chưa tải kịp cài đặt: thẻ tạm, không lỗi; môn lạ khác vẫn là không có', () => {
    expect(SUBJECTS[gddp]).toMatchObject({ name: 'Môn khác', grades: [1, 2, 3, 4, 5] });
    expect((SUBJECTS as Record<string, unknown>)['vat-li']).toBeUndefined();
    expect(Object.keys(SUBJECTS)).toHaveLength(15);
  });
  it('mã môn, mã kĩ năng', () => {
    expect(extraSubjectId('Giáo dục địa phương', () => false)).toBe(gddp);
    expect(extraSubjectId('Giáo dục địa phương', (x) => x === gddp)).toBe(`${gddp}-2`);
    expect(extraSubjectId('***', () => false)).toBe('mon-moi');
    expect(extraSubjectId('Đọc sách thư viện cùng các bạn trong toàn trường', () => false)).toMatch(/^mon-[a-z0-9-]{1,30}$/);
    expect(customSkillCode(gddp, 4, 'Lễ hội')).toBe('MGDDP4.GV.LE-HOI');
  });
  it('nhập tệp nhận ra tên môn của trường', () => {
    applySubjectOverrides({ [gddp]: { name: 'Giáo dục địa phương', grades: [4] } });
    expect(parseSubject('giáo dục địa phương')).toBe(gddp);
    expect(detectDocMeta(['PHIẾU ÔN TẬP', 'Môn: Giáo dục địa phương', 'Lớp 4']).subject).toBe(gddp);
    expect(detectDocMeta(['ĐỀ ÔN TẬP MÔN TOÁN LỚP 4']).subject).toBe('toan');
  });
});

describe('hành vi thi đua chung', () => {
  afterEach(() => setSchoolBehaviors(null));
  it('trường đặt thì lớp chưa sửa riêng dùng theo; bỏ đi thì về danh sách gốc', () => {
    setSchoolBehaviors([{ id: 'bh-di-muon', label: 'Đi học muộn', points: -2, icon: '⏰', kind: 'positive' }]);
    expect(defaultBehaviors('4a')).toEqual([{ id: 'bh-di-muon', label: 'Đi học muộn', points: -2, icon: '⏰', kind: 'needs-work', classId: '4a' }]);
    setSchoolBehaviors([]);
    expect(defaultBehaviors('4a')).toHaveLength(DEFAULT_BEHAVIORS.length);
  });
  it('điểm ghi theo hành vi đã bỏ vẫn hiện đúng tên trong thống kê', () => {
    setSchoolBehaviors([{ id: 'bh-di-muon', label: 'Đi học muộn', points: -2, icon: '⏰', kind: 'needs-work' }]);
    expect(knownBehavior('bh-giup-ban')?.label).toBe('Giúp đỡ bạn');
    const r = classBehaviorStats({
      cls: { id: '4a', name: '4A', grade: 4, teacherId: 'gv', teams: [], studentIds: ['a'] } as never, students: [{ id: 'a', name: 'An' }] as never, behaviors: defaultBehaviors('4a'),
      logs: [{ id: '1', studentId: 'a', classId: '4a', behaviorId: 'bh-giup-ban', points: 2, at: '2026-12-01T02:00:00Z', by: 'gv' }],
    });
    expect(r.topBehaviors[0]!.label).toBe('Giúp đỡ bạn');
  });
});
