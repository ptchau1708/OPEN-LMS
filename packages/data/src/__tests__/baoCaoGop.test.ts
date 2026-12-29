import { describe, expect, it } from 'vitest';
import { scoreItem, withSpelling } from '@openedu/activity-engine';
import type { Assignment, ExamReport, Item, LearningEvent, Lesson, OnThiAssignReport, PastLiveDetail, Profile, SubmissionDetail, WorkTask } from '@openedu/contracts';
import { buildAssignmentReport, buildPackageAssignmentReport, needsRetry } from '../assignReport';
import { reportXlsx } from '../export/assignReportXlsx';
import { readXlsx } from '../export/xlsx';
import { buildPastLive } from '../live/past';
import { onThiPoints } from '../onthi';
import { dropOtherReport, examOtherReport, onThiOtherReport, workOtherReport } from '../otherReport';
import { practiceLog } from '../practiceLog';
import { buildTimeline } from '../profile';
import { openAssignmentFor } from '../tasks';
import { DemoDataSource } from '../demo/DemoDataSource';
import { getQPackService } from '../qpack';
import { MemoryStorage } from '../storage';

const an = { id: 'an', name: 'An' };
const binh = { id: 'binh', name: 'Bình' };
const T = '2026-12-01T';
const NOW = Date.parse('2026-12-10T00:00:00Z');
const giao = (o: Partial<Assignment> = {}): Assignment => ({ id: 'a1', targetType: 'lesson', targetId: 'l1', title: 'Bài', classId: 'c', studentIds: [], openAt: `${T}01:00:00Z`, dueAt: '2026-12-03T00:00:00Z', createdBy: 't', ...o });
const ev = (o: Partial<LearningEvent>): LearningEvent => ({ id: Math.random().toString(36), userId: 'an', verb: 'answered', objectType: 'item', objectId: 'i1', assignmentId: 'a1', at: `${T}02:00:00Z`, ...o });

describe('câu không chấm trong bài giảng', () => {
  const lesson = { slides: [{ id: 's1', layout: 'activity', itemId: 'i1' }, { id: 's2', layout: 'activity', itemId: 've' }] } as unknown as Lesson;
  it('1 câu đúng + 1 câu vẽ = 100%, vẫn phải vẽ mới xong bài', () => {
    const dung = ev({ result: { correct: true, score: 1 } });
    const ve = ev({ objectId: 've', at: `${T}02:05:00Z`, result: { correct: false, score: 0 } });
    const mot = buildAssignmentReport({ assignment: giao(), lesson, students: [an], events: [dung], ungraded: new Set(['ve']) });
    expect(mot.students[0]).toMatchObject({ status: 'dang-lam', percent: 100, answered: 1, total: 2 });
    const ca = buildAssignmentReport({ assignment: giao(), lesson, students: [an], events: [dung, ve], ungraded: new Set(['ve']) });
    expect(ca.students[0]).toMatchObject({ status: 'hoan-thanh', percent: 100, firstTry: 1 });
    expect(ca.graded).toBe(1);
    expect(ca.questions[1]).toEqual({ itemId: 've', index: 1, answered: 1, correct: 0, percent: null, ungraded: true });
  });
  it('sự kiện ghi graded = false thì không cần biết dạng câu; bài chỉ có câu vẽ: xong mà không có điểm, không bắt giao lại', () => {
    const chiVe = { slides: [{ id: 's', layout: 'activity', itemId: 've' }] } as unknown as Lesson;
    const r = buildAssignmentReport({ assignment: giao(), lesson: chiVe, students: [an], events: [ev({ objectId: 've', result: { graded: false } })] });
    expect(r.students[0]).toMatchObject({ status: 'hoan-thanh', percent: null });
    expect(needsRetry(r)).toEqual([]);
  });
  it('trang HTML5 trong bài giảng: em đã xong, điểm trung bình, không vào điểm bài', () => {
    const p = (userId: string, score: number | undefined, at: string) => ev({ userId, verb: 'viewed', objectType: 'package', objectId: 'p1', at, result: { correct: true, ...(score === undefined ? {} : { score }) } });
    const r = buildAssignmentReport({ assignment: giao(), lesson, students: [an, binh], events: [p('an', 0.4, `${T}02:00:00Z`), p('an', 0.8, `${T}02:01:00Z`), p('binh', undefined, `${T}02:02:00Z`)] });
    expect(r.pages).toEqual([{ packageId: 'p1', done: 2, percent: 80 }]);
    expect(r.students[0]!.percent).toBeNull();
  });
});

describe('gói HTML5 giao riêng', () => {
  const a = giao({ targetType: 'package', targetId: 'p1' });
  const p = (o: Partial<LearningEvent>) => ev({ objectType: 'package', objectId: 'p1', ...o });
  it('xong, điểm cao nhất, nộp muộn, đang làm, quá hạn', () => {
    const r = buildPackageAssignmentReport({ assignment: a, students: [an, binh, { id: 'chi', name: 'Chi' }], now: new Date(NOW), events: [
      p({ verb: 'started' }), p({ verb: 'completed', at: `${T}02:10:00Z`, result: { score: 0.5 } }), p({ verb: 'completed', at: '2026-12-05T00:00:00Z', result: { score: 0.9 } }),
      p({ userId: 'binh', verb: 'completed', at: '2026-12-04T00:00:00Z', result: {} }), p({ userId: 'chi', verb: 'started' }),
    ] });
    expect(r.students.map((s) => [s.status, s.percent, s.late, s.overdue])).toEqual([['hoan-thanh', 90, false, false], ['hoan-thanh', null, true, false], ['dang-lam', null, false, true]]);
    expect(r.summary).toMatchObject({ completed: 2, avgPercent: 90 });
    expect(needsRetry(r)).toEqual(['chi']);
  });
});

describe('mở bài không kèm lần giao', () => {
  const user = { id: 'an', role: 'student', classId: 'c', name: 'An' } as Profile;
  const find = (assignments: Assignment[], completedAt?: string) => openAssignmentFor({ user, assignments, targetType: 'lesson', targetId: 'l1', completedAt, now: new Date(`${T}12:00:00Z`) })?.id;
  it('lấy lần giao mới nhất còn mở của đúng bài đó', () => {
    expect(find([giao({ id: 'cu', openAt: '2026-11-01T00:00:00Z' }), giao(), giao({ id: 'khac', targetId: 'l2' }), giao({ id: 'chua-mo', openAt: '2026-12-09T00:00:00Z' })])).toBe('a1');
  });
  it('bỏ qua lần đã rút, đã khóa, giao cho em khác, hoặc em đã học xong', () => {
    expect(find([giao({ withdrawnAt: `${T}03:00:00Z` })])).toBeUndefined();
    expect(find([giao({ dueAt: `${T}02:00:00Z`, latePolicy: 'lock' })])).toBeUndefined();
    expect(find([giao({ studentIds: ['binh'] })])).toBeUndefined();
    expect(find([giao()], `${T}05:00:00Z`)).toBeUndefined();
    expect(find([giao()], '2026-11-20T05:00:00Z')).toBe('a1');
  });
});

describe('đề kiểm tra, ôn thi, bài viết, hộp nộp bài trong báo cáo chung', () => {
  const exam = { exam: { id: 'e1', title: 'KT giữa kì', classId: 'c', openAt: `${T}01:00:00Z`, closeAt: `${T}03:00:00Z` }, students: [
    { student: { id: 'an', name: 'An' }, attempt: { status: 'submitted', attemptNo: 1, startedAt: `${T}01:05:00Z`, submittedAt: `${T}01:40:00Z`, score: 7, maxScore: 8 } },
    { student: { id: 'binh', name: 'Bình' }, attempt: { status: 'submitted', attemptNo: 1, startedAt: `${T}01:05:00Z`, submittedAt: `${T}01:40:00Z`, score: 3, maxScore: 8, essayPending: true } },
    { student: { id: 'chi', name: 'Chi' }, attempt: null },
  ] } as unknown as ExamReport;
  const E = examOtherReport(exam, NOW);
  it('đề kiểm tra: còn tự luận chưa chấm thì chưa có điểm', () => {
    expect(E.students.map((s) => [s.status, s.percent, s.pending, s.overdue])).toEqual([['hoan-thanh', 88, undefined, false], ['hoan-thanh', null, 1, false], ['chua-lam', null, undefined, true]]);
    expect(E.other).toEqual({ kind: 'exam', link: '/de-kiem-tra/e1/ket-qua' });
    expect(E.summary).toMatchObject({ assigned: 3, completed: 2, avgPercent: 88, pending: 1 });
  });
  it('ôn thi: xong khi qua hết vòng, chỉ lấy em của lớp đang xem', () => {
    const v = (score?: number) => ({ setId: 's', maxScore: 300, attempts: score === undefined ? 0 : 1, ...(score === undefined ? {} : { best: { score, at: `${T}04:00:00Z` } }) });
    const r = onThiOtherReport({ assignment: { id: 'o1', title: 'TNTV', openAt: `${T}01:00:00Z`, dueAt: null, latePolicy: 'allow', targets: [{ classId: 'c', studentIds: [] }] }, students: [
      { studentId: 'an', name: 'An', classId: 'c', done: 2, total: 2, rounds: [v(300), v(150)] }, { studentId: 'binh', name: 'Bình', classId: 'c', done: 0, total: 2, rounds: [v(60), v()] }, { studentId: 'x', name: 'X', classId: 'k', done: 0, total: 2, rounds: [v(), v()] },
    ] } as unknown as OnThiAssignReport, 'c', NOW);
    expect(r.students.map((s) => [s.studentId, s.status, s.percent])).toEqual([['an', 'hoan-thanh', 75], ['binh', 'dang-lam', 20]]);
  });
  it('bài viết: có điểm khi đã duyệt, trả lại thì tính là đang làm', () => {
    const task = { id: 'w1', title: 'Tả cây', classId: 'c', studentIds: [], createdAt: `${T}01:00:00Z`, dueAt: '2026-12-02T00:00:00Z', createdBy: 't' } as unknown as WorkTask;
    const sub = (studentId: string, status: string, o = {}) => ({ taskId: 'w1', studentId, status, createdAt: '2026-12-02T05:00:00Z', ...o }) as unknown as SubmissionDetail;
    const r = workOtherReport(task, [sub('an', 'approved', { final: { total: 9, max: 10 } }), sub('binh', 'graded'), sub('chi', 'returned')], [an, binh, { id: 'chi', name: 'Chi' }], NOW);
    expect(r.students.map((s) => [s.status, s.percent, s.pending, s.late])).toEqual([['hoan-thanh', 90, undefined, true], ['hoan-thanh', null, 1, true], ['dang-lam', null, undefined, false]]);
  });
  it('hộp nộp bài: chỉ đếm em đã nộp trong đợt; xuất chung Excel có cột Loại bài', () => {
    const box = { id: 'b1', title: 'Vở Toán', classId: 'c', createdBy: null, rounds: [{ id: 'r2', no: 2, name: 'Tuần 2' }, { id: 'r1', no: 1, name: '' }] };
    const round = { id: 'r2', no: 2, name: 'Tuần 2', studentIds: [], opensAt: `${T}01:00:00Z`, closesAt: null, sent: 1 };
    const r = dropOtherReport(box as never, round, [{ roundId: 'r2', studentId: 'an', sentAt: `${T}05:00:00Z` }, { roundId: 'r1', studentId: 'binh', sentAt: `${T}05:00:00Z` }] as never, [an, binh], NOW);
    expect(r.assignment.title).toBe('Vở Toán, Tuần 2');
    expect(r.students.map((s) => s.status)).toEqual(['hoan-thanh', 'chua-lam']);
    const wb = readXlsx(reportXlsx({ title: 'Đợt', className: '5A', reports: [E, r] }));
    expect(wb.sheets[0]!.rows.slice(1).map((x) => String(x[1]))).toEqual(['Loại bài', 'Đề kiểm tra', 'Hộp nộp bài']);
    expect(wb.sheets[1]!.rows.find((x) => x[1] === 'Bình')!.slice(2, 4).map((c) => c ?? '')).toEqual(['Chờ chấm', '']);
  });
});

describe('buổi trực tiếp đã dạy', () => {
  const base = { sessionId: 's', lessonId: 'l1', startedAt: T, joined: 2, participants: [{ userId: 'an', name: 'An' }, { userId: 'binh', name: 'Bình' }], stars: { an: 2 } };
  it('lấy lần trả lời cuối, đếm tỉ lệ đúng, em không trả lời vẫn có trong bảng', () => {
    const r = (itemId: string, correct: boolean | undefined, at: string, slideIndex = 1) => ({ sessionId: 's', userId: 'an', itemId, slideIndex, response: {} as never, at, ...(correct === undefined ? {} : { correct }) });
    const b = buildPastLive({ ...base, responses: [r('i1', false, '1'), r('i1', true, '2'), r('ve', undefined, '3', 2)] } as PastLiveDetail, null);
    expect(b.students.map((s) => [s.name, s.answered, s.correct, s.stars])).toEqual([['An', 2, 1, 2], ['Bình', 0, 0, 0]]);
    expect(b.questions.map((q) => [q.itemId, q.percent, q.ungraded])).toEqual([['i1', 100, false], ['ve', null, true]]);
  });
  it('thẻ giấy: chấm theo chữ cái đúng của câu', () => {
    const lesson = { slides: [{ id: 'a' }, { id: 'b', itemId: 'i1' }] } as unknown as Lesson;
    const b = buildPastLive({ ...base, responses: [], game: { mode: 'paper', points: { an: 900 }, paper: { 1: { an: 'B', binh: 'C' } } } } as unknown as PastLiveDetail, lesson, () => 'B');
    expect(b.students.map((s) => [s.name, s.correct, s.cells.i1!.letter])).toEqual([['An', 1, 'B'], ['Bình', 0, 'C']]);
    expect(b.questions[0]).toMatchObject({ answered: 2, correct: 1, percent: 50 });
  });
});

describe('chấm chính tả vào điểm bài', () => {
  const it0 = { id: 'x', type: 'SHORT_ANSWER', grade: 5, subject: 'tieng-viet', prompt: { text: '?' }, payload: {}, key: { accepted: ['chăm chỉ'] } } as unknown as Item;
  const diem = (mode: 'strict' | 'half' | 'ignore', text: string) => onThiPoints('tn', 'SHORT_ANSWER', scoreItem(withSpelling(it0, mode), { text } as never), 10);
  it('sai thì nửa điểm, chấm chặt 0 điểm, bỏ qua lỗi đủ điểm; sai ý vẫn 0', () => {
    expect([diem('strict', 'trăm chỉ'), diem('half', 'trăm chỉ'), diem('ignore', 'trăm chỉ')]).toEqual([0, 5, 10]);
    expect([diem('strict', 'chăm chỉ'), diem('half', 'chăm chỉ')]).toEqual([10, 10]);
    expect([diem('half', 'lười biếng'), diem('ignore', 'lười biếng')]).toEqual([0, 0]);
  });
});

describe('gói câu hỏi vào nhật ký học tập', () => {
  it('chỉ ghi câu đã trả lời và đã chấm; dòng xong bài có điểm 0..1', () => {
    const list = practiceLog({ kind: 'qpack', attemptId: 'q1', userId: 'an', objectId: 'g', assignmentId: 'a1', at: T, score: 0.75, items: [
      { itemId: 'i1', answered: true, correct: true, earned: 5, points: 5 }, { itemId: 'i2', answered: true, correct: false, earned: 2.5, points: 5 },
      { itemId: 'i3', answered: false, correct: false, earned: 0, points: 5 }, { itemId: 'i4', answered: true, correct: false, earned: 0, points: 5, pending: true }, { itemId: 've', answered: true, correct: true, earned: 0, points: 0 },
    ] });
    expect(list.map((e) => [e.verb, e.objectId, e.result?.score])).toEqual([['answered', 'i1', 1], ['answered', 'i2', 0.5], ['completed', 'g', 0.75]]);
    const tl = buildTimeline(list, [], {});
    expect(tl.map((t) => [t.title, t.detail])).toEqual([['Làm gói câu hỏi, bài đọc', '7,5 điểm']]);
  });
  it('demo: Tổng quan đếm bài giao là gói câu hỏi, em làm gói có trong hoạt động 7 ngày', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    await ds.signIn('thayquang', '123456');
    const rep = await getQPackService(ds).report('as-5a-qpack');
    const lam = rep.students.filter((s) => s.attempts > 0);
    expect(lam.length).toBeGreaterThan(0);
    const log = await ds.listEvents({ assignmentIds: ['as-5a-qpack'], verb: 'completed' });
    expect(new Set(log.map((e) => e.userId))).toEqual(new Set(lam.map((s) => s.studentId)));
    const classId = (await ds.listAssignments({})).find((a) => a.id === 'as-5a-qpack')!.classId;
    const act = await ds.getClassActivity(classId);
    expect(new Set(act.doneBy['as-5a-qpack'])).toEqual(new Set(lam.map((s) => s.studentId)));
    for (const s of lam) expect(act.lastSeen[s.studentId]).toBeTruthy();
  });
});
