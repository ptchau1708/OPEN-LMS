import { describe, expect, it } from 'vitest';
import type { Assignment } from '@openedu/contracts';
import { summarizeResults, type AssignmentReport, type StudentResult } from '../assignReport';
import { givenMatches, givenState, groupGiven, scoreSummary, scoreTable, sortGiven, sortScores, type GivenItem } from '../givenList';

const NOW = Date.parse('2026-12-29T05:00:00Z'); // thứ Ba 29/12/2026, 12 giờ trưa
const bai = (id: string, openAt: string, o: Partial<Assignment> = {}): GivenItem => ({ kind: 'lesson', a: { id, targetType: 'lesson', targetId: 'l', title: `Bài ${id}`, classId: 'c', studentIds: [], openAt, createdBy: '', ...o } });

describe('danh sách bài đã giao', () => {
  it('tình trạng: đang giao, hẹn giờ, hết hạn, đã rút (rút thì luôn là đã rút)', () => {
    const s = (o: Partial<Assignment>) => givenState(bai('x', '2026-12-28T00:00:00Z', o).a, NOW);
    expect([s({}), s({ dueAt: '2026-12-30T00:00:00Z' }), s({ dueAt: '2026-12-28T10:00:00Z' }), s({ openAt: '2027-01-02T00:00:00Z' }), s({ withdrawnAt: '2026-12-28T01:00:00Z', dueAt: '2026-12-28T10:00:00Z' })])
      .toEqual(['dang', 'dang', 'het', 'hen', 'rut']);
  });
  it('tìm không cần dấu, gõ nhiều từ phải có đủ', () => {
    expect(givenMatches('doc hieu ga', 'Đọc hiểu: Mùa gặt', 'Tiếng Việt')).toBe(true);
    expect(givenMatches('TIẾNG gặt', 'Đọc hiểu: Mùa gặt', 'Tiếng Việt')).toBe(true);
    expect(givenMatches('toan gat', 'Đọc hiểu: Mùa gặt', 'Tiếng Việt')).toBe(false);
    expect(givenMatches('  ', undefined)).toBe(true);
  });
  it('chia nhóm theo giờ Việt Nam: 23 giờ Chủ nhật là tuần trước, 0 giờ thứ Hai là tuần này', () => {
    const rows = [
      bai('hen', '2027-01-03T00:00:00Z'), bai('t2', '2026-12-27T17:00:00Z'), bai('cn', '2026-12-27T16:00:00Z'), bai('truoc', '2026-12-20T17:00:00Z'),
      bai('dau12', '2026-12-05T00:00:00Z'), bai('11', '2026-11-30T16:00:00Z'), bai('12vn', '2026-11-30T17:00:00Z'),
    ];
    expect(groupGiven(sortGiven(rows, 'moi'), NOW).map((g) => [g.label, g.rows.map((r) => r.a.id)])).toEqual([
      ['Hẹn giờ mở', ['hen']], ['Tuần này', ['t2']], ['Tuần trước', ['cn', 'truoc']], ['Tháng 12/2026', ['dau12', '12vn']], ['Tháng 11/2026', ['11']],
    ]);
  });
  it('xếp theo hạn: gần nhất trước, bài không hạn cuối cùng; xếp theo tên có số', () => {
    const rows = [bai('10', '2026-12-01T00:00:00Z'), bai('9', '2026-12-02T00:00:00Z', { dueAt: '2027-01-05T00:00:00Z' }), bai('2', '2026-12-03T00:00:00Z', { dueAt: '2026-12-30T00:00:00Z' })];
    expect(sortGiven(rows, 'han').map((r) => r.a.id)).toEqual(['2', '9', '10']);
    expect(sortGiven(rows, 'ten').map((r) => r.a.id)).toEqual(['2', '9', '10']);
    expect(sortGiven(rows, 'moi').map((r) => r.a.id)).toEqual(['2', '9', '10']);
  });
});

describe('bảng điểm của lớp', () => {
  const kq = (studentId: string, o: Partial<StudentResult> = {}): StudentResult => ({ studentId, name: studentId, status: 'chua-lam', answered: 0, total: 0, points: 0, percent: null, firstTry: 0, late: false, overdue: false, ...o });
  const bc = (id: string, students: StudentResult[]): AssignmentReport => ({ assignment: bai(id, '2026-12-01T00:00:00Z').a, total: 0, students, questions: [], summary: summarizeResults(students) });
  const lop = [{ id: 'an', name: 'Nguyễn Văn An' }, { id: 'binh', name: 'Lê Bình' }, { id: 'chi', name: 'Trần Chi' }];
  const reports = [
    bc('1', [kq('an', { status: 'hoan-thanh', percent: 80 }), kq('binh', { overdue: true }), kq('chi', { status: 'hoan-thanh', percent: 40 })]),
    bc('2', [kq('an', { status: 'hoan-thanh', percent: null, pending: 1 }), kq('chi', { status: 'dang-lam', percent: 60 })]),
  ];
  const rows = scoreTable(reports, lop);
  it('mỗi em một dòng, em không được giao thì để trống; điểm TB chỉ tính bài có điểm', () => {
    expect(rows.map((r) => [r.id, r.done, r.assigned, r.missing, r.avg])).toEqual([['an', 2, 2, 0, 80], ['binh', 0, 1, 1, null], ['chi', 1, 2, 0, 50]]);
    expect(rows[1]!.cells[1]).toBeUndefined();
  });
  it('xếp theo tên gọi, điểm thấp trước, thiếu bài nhiều trước', () => {
    expect(sortScores(rows, 'ten').map((r) => r.id)).toEqual(['an', 'binh', 'chi']);
    expect(sortScores(rows, 'thap').map((r) => r.id)).toEqual(['chi', 'an', 'binh']);
    expect(sortScores(rows, 'thieu').map((r) => r.id)).toEqual(['binh', 'chi', 'an']);
  });
  it('số liệu chung', () => {
    expect(scoreSummary(reports)).toEqual({ count: 2, assigned: 5, done: 3, donePercent: 60, avg: 60, pending: 1, overdue: 1 });
    expect(scoreSummary([])).toMatchObject({ count: 0, donePercent: null, avg: null });
  });
});
