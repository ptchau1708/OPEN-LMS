/** Em làm nhiều lần: thầy/cô chấm câu tự luận ở MỘT lần là bài đã chấm (SQL 65); bài làm từng em của đề kiểm tra (docs/PHASE6_EXAM.md §12, §13). */
import { describe, expect, it } from 'vitest';
import type { Exam, ExamAttempt, Item, QPackItemResult, Submission, SubmissionDetail, WorkTask } from '@openedu/contracts';
import { correctResponse } from '../seed/synthetic-4a';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { DEMO_EXAM_ID, blankResponse, buildExamReport, countedAttempts, examWork, getExamService, newEssay, seenNumbers, settledElsewhere, workAnswerText, workKeyText } from '../exam';
import { getQPackService, writtenCount, writtenMark } from '../qpack';
import { getStudentResults } from '../results';
import { workOtherReport } from '../otherReport';
import { settledWork } from '../workWaiting';

const mk = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });

describe('gói câu hỏi: chấm một lần là xong', () => {
  const r = (x: Partial<QPackItemResult>): QPackItemResult => ({ itemId: 'w', type: 'OPEN_RESPONSE', answered: true, correct: false, fraction: 0, earned: 0, points: 5, ...x });
  it('đếm câu viết: câu máy chấm mà thầy/cô sửa không tính là đã chấm câu viết', () => {
    expect(writtenCount([r({ pending: true }), r({ manual: true }), r({ type: 'MCQ', manual: true })])).toEqual({ pending: 1, graded: 1 });
    expect(writtenCount(undefined)).toEqual({ pending: 0, graded: 0 });
  });
  it('chưa lần nào chấm đủ → số câu của lần ít câu chờ nhất; chấm đủ một lần → hết chờ, báo lần mới nhất đã chấm', () => {
    expect(writtenMark([])).toEqual({});
    expect(writtenMark([{ attemptNo: 1 }, { attemptNo: 2 }])).toEqual({});
    expect(writtenMark([{ attemptNo: 1, pending: 3 }, { attemptNo: 2, pending: 1, graded: 2 }, { attemptNo: 3, pending: 3 }])).toEqual({ pending: 1 });
    expect(writtenMark([{ attemptNo: 1, pending: 3 }, { attemptNo: 2, graded: 3 }, { attemptNo: 3, pending: 3 }])).toEqual({ gradedNo: 2 });
    expect(writtenMark([{ attemptNo: 1, graded: 3 }, { attemptNo: 2, graded: 3 }])).toEqual({ gradedNo: 2 });
    // Lần em bỏ trống câu viết (không có gì để chấm) không tính là đã chấm.
    expect(writtenMark([{ attemptNo: 1, pending: 1 }, { attemptNo: 2 }])).toEqual({ pending: 1 });
  });
  it('demo: em làm 2 lần, chấm lần 1 thì báo cáo và hồ sơ hết chờ chấm; em thấy đã chấm ở lần 1', async () => {
    const ds = mk(), svc = getQPackService(ds), A = 'as-5a-dochieu', W = 'dh-tv5-lua-6';
    await ds.signIn('phuc5a3', '123456');
    const s = await svc.start(A);
    await svc.saveAnswer(s.attemptId, W, { response: { text: 'Em thích mùa gặt.' }, ms: 5000 });
    await svc.submit(s.attemptId);
    await ds.signOut(); await ds.signIn('thayquang', '123456');
    const em = async () => (await svc.report(A)).students.find((x) => x.studentId === 'u-phuc5a3')!;
    expect([(await em()).attempts, (await em()).pending, (await em()).gradedNo]).toEqual([2, 1, undefined]);
    const rows = await svc.studentAttempts(A, 'u-phuc5a3');
    const first = rows.find((x) => x.attemptNo === 1)!;
    const after = await svc.gradeItems(first.attemptId, { [W]: { fraction: 1 } });
    expect(after.gradedNo).toBe(1);
    expect([(await em()).pending, (await em()).gradedNo]).toEqual([undefined, 1]);
    expect((await svc.studentAttempts(A, 'u-phuc5a3')).map((x) => [x.attemptNo, x.pending ?? 0, x.graded ?? 0]).sort()).toEqual([[1, 0, 1], [2, 1, 0]]);
    const prof = (await getStudentResults(ds, 'u-phuc5a3')).packs.find((x) => x.assignmentId === A)!;
    expect([prof.pending, prof.gradedNo]).toEqual([undefined, 1]);
    await ds.signOut(); await ds.signIn('phuc5a3', '123456');
    const mine = await svc.result(rows.find((x) => x.attemptNo === 2)!.attemptId);
    expect([mine.pending, mine.gradedNo]).toEqual([1, 1]);
  });
});

const T = (h: number) => new Date(Date.UTC(2027, 0, 5, h)).toISOString();
const att = (no: number, x: Partial<ExamAttempt> = {}): ExamAttempt => ({
  id: `a${no}`, examId: 'e', studentId: 's1', attemptNo: no, variant: 'A', seed: no, startedAt: T(no), deadlineAt: T(no + 1), submittedAt: T(no), status: 'submitted', answers: {}, essayPending: true, ...x,
} as ExamAttempt);
const graded = (at: number, pts = 8): Partial<ExamAttempt> => ({ essayPending: false, essayGrades: { tl1: { points: pts, gradedAt: T(at) } }, score10: pts });

describe('đề kiểm tra: lần được tính điểm', () => {
  const two = { maxAttempts: 2 }, one = { maxAttempts: 1 };
  it('chấm lần nào thì điểm theo lần đó; chấm nhiều lần thì lấy lần mới nhất', () => {
    expect(countedAttempts(two, [att(1), att(2)]).get('s1')!.attemptNo).toBe(2);
    expect(countedAttempts(two, [att(1, graded(5)), att(2)]).get('s1')!.attemptNo).toBe(1);
    expect(countedAttempts(two, [att(1, graded(5)), att(2, graded(6))]).get('s1')!.attemptNo).toBe(2);
    expect(countedAttempts(two, [att(1), att(2, graded(5))]).get('s1')!.attemptNo).toBe(2);
  });
  it('lần đang làm vẫn là lần hiện tại; đề không có tự luận thì như cũ', () => {
    expect(countedAttempts(two, [att(1, graded(5)), att(2, { status: 'in-progress', submittedAt: null, essayPending: false })]).get('s1')!.attemptNo).toBe(2);
    expect(countedAttempts(two, [att(1, { essayPending: false, score10: 9 }), att(2, { essayPending: false, score10: 5 })]).get('s1')!.attemptNo).toBe(2);
  });
  it('thầy/cô cho làm lại sau khi đã chấm: lần làm lại vẫn chờ chấm, trừ khi chấm lần cũ sau lúc em nộp', () => {
    expect(settledElsewhere(one, att(2), [att(1, graded(1)), att(2)])).toBe(false);
    expect(settledElsewhere(one, att(2), [att(1, graded(9)), att(2)])).toBe(true);
    // Chưa chấm lần nào rồi cho làm lại, sau đó chấm lần 1.
    expect(countedAttempts(one, [att(1, graded(9)), att(2)]).get('s1')!.attemptNo).toBe(1);
  });
  it('báo cáo: giữ mọi lần làm, em đã rời danh sách vẫn xem được bài', () => {
    const exam = { id: 'e', maxAttempts: 2, rows: [], paper: { A: [], B: [] }, essays: [{ ...newEssay(1), id: 'tl1', points: 10 }], onlineVariants: 'A', closeAt: T(20), openAt: T(0) } as unknown as Exam;
    const rep = buildExamReport(exam, [{ id: 's1', name: 'An', role: 'student' }, { id: 's2', name: 'Bình', role: 'student' }] as never, [att(1, graded(5)), att(2), { ...att(1), id: 'x', studentId: 's9' }], new Date(T(10)), { s9: 'Chi' });
    const an = rep.students.find((x) => x.student.id === 's1')!;
    expect([an.attempt!.attemptNo, an.tries!.map((x) => x.attemptNo)]).toEqual([1, [2, 1]]);
    expect(rep.essayPending ?? 0).toBe(0);
    expect(rep.students.find((x) => x.student.id === 's2')!.tries).toBeUndefined();
    expect(rep.others!.map((x) => [x.student.name, x.attempt!.attemptNo])).toEqual([['Chi', 1]]);
    expect(buildExamReport(exam, [] as never, [{ ...att(1), studentId: 's9' }], new Date(T(10)), {}).others![0]!.student.name).toBe('Học sinh đã rời lớp');
  });
  it('demo: em làm 2 lần đề có tự luận, chấm lần 1 → điểm lần 1, em biết là kết quả lần nào', async () => {
    const ds = mk(), svc = getExamService(ds);
    await ds.signIn('cothu', '123456');
    await svc.saveExam({ ...(await svc.getExam(DEMO_EXAM_ID))!, maxAttempts: 2, essays: [{ ...newEssay(1), id: 'tl1', prompt: 'Viết', points: 2 }] });
    await ds.signOut(); await ds.signIn('lan4a2', '123456');
    for (const t of ['lần một', 'lần hai']) {
      const s = await svc.startExam(DEMO_EXAM_ID, 'tab-eeeeeeee');
      await svc.saveEssay(s.attemptId, 'tl1', { text: t, files: [] });
      await svc.submitExam(s.attemptId);
    }
    expect(await svc.getMyResult(DEMO_EXAM_ID)).toMatchObject({ attemptNo: 2, attempts: 2, essayPending: true });
    await ds.signOut(); await ds.signIn('cothu', '123456');
    const row = async () => (await svc.getReport(DEMO_EXAM_ID)).students.find((x) => x.student.id === 'u-lan4a2')!;
    const before = (await svc.getReport(DEMO_EXAM_ID)).essayPending!;
    const first = (await row()).tries!.find((x) => x.attemptNo === 1)!;
    await svc.gradeEssays(first.id, { tl1: { points: 2 } });
    expect([(await row()).attempt!.attemptNo, (await row()).attempt!.essayPending]).toEqual([1, false]);
    expect((await svc.getReport(DEMO_EXAM_ID)).essayPending ?? 0).toBe(before - 1);
    const h = (await svc.studentHistory('u-lan4a2')).find((x) => x.examId === DEMO_EXAM_ID)!;
    expect([h.attemptNo, h.essayPending]).toEqual([1, undefined]);
    await ds.signOut(); await ds.signIn('lan4a2', '123456');
    const mine = await svc.getMyResult(DEMO_EXAM_ID);
    expect([mine!.attemptNo, mine!.attempts, typeof mine!.score10]).toEqual([1, 2, 'number']);
  });
});

describe('bài viết: duyệt một bản là xong', () => {
  const s = (id: string, studentId: string, status: Submission['status'], taskId = 't') => ({ id, taskId, studentId, status, createdAt: T(Number(id.slice(1))) }) as unknown as SubmissionDetail;
  it('bản còn chờ của em đã có bản được duyệt thì thôi chờ; bài khác, em khác không ảnh hưởng', () => {
    const all = [s('b1', 'x', 'approved'), s('b2', 'x', 'graded'), s('b3', 'y', 'needs-review'), s('b4', 'x', 'submitted', 't2'), s('b5', 'z', 'returned'), s('b6', 'z', 'submitted')];
    expect([...settledWork(all)]).toEqual(['b2']);
  });
  it('báo cáo bài giao tính theo bản đã duyệt', () => {
    const t = { id: 't', title: 'Tả mẹ', studentIds: [], classId: 'c', subject: 'tieng-viet', createdAt: T(0) } as unknown as WorkTask;
    const ok = { ...s('b1', 'x', 'approved'), final: { total: 8, max: 10 } } as unknown as SubmissionDetail;
    const rep = workOtherReport(t, [ok, s('b2', 'x', 'graded'), s('b3', 'y', 'graded')], [{ id: 'x', name: 'An' }, { id: 'y', name: 'Bình' }] as never, Date.parse(T(9)));
    expect(rep.students.map((r) => [r.name, r.percent, r.pending ?? 0])).toEqual([['An', 80, 0], ['Bình', null, 1]]);
  });
});

describe('bài làm từng em', () => {
  it('câu trả lời rỗng', () => {
    for (const v of [null, undefined, '', ' ', [], {}, { text: ' ' }, { blanks: { a: '' } }, { choice: null }]) expect(blankResponse(v)).toBe(true);
    for (const v of ['a', 0, false, { choice: 'a' }, { picks: { a: false } }, { blanks: { a: '', b: '3' } }]) expect(blankResponse(v)).toBe(false);
  });
  it('đề mẫu: mọi câu có chữ cho câu trả lời đúng và đáp án; trả lời đúng thì hai bên khớp nhau', async () => {
    const ds = mk(), svc = getExamService(ds);
    await ds.signIn('cothu', '123456');
    const exam = (await svc.getExam(DEMO_EXAM_ID))!;
    const items = new Map((await ds.listItems()).map((i) => [i.id, i] as [string, Item]));
    const own = exam.paper.A.map((x) => items.get(x.itemId!)!).filter(Boolean);
    expect(own.length).toBeGreaterThan(10);
    for (const it of own) {
      expect(workKeyText(it), it.id).not.toBe('');
      expect(workAnswerText(it, correctResponse(it)!), it.id).not.toBe('');
    }
    const rep = await svc.getReport(DEMO_EXAM_ID);
    const done = rep.students.filter((x) => x.attempt?.status === 'submitted');
    expect(done.length).toBeGreaterThan(3);
    for (const d of done) {
      const w = examWork(exam, d.attempt!);
      expect(w.rows.length).toBe(exam.paper[d.attempt!.variant].length);
      expect(Object.values(w.count).reduce((a, b) => a + b, 0)).toBe(w.rows.length);
      expect(w.rows.reduce((a, r) => a + (r.earned ?? 0), 0)).toBeCloseTo(w.auto.score, 1);
      const seen = Object.values(seenNumbers(w.rows, d.attempt!.seed)).sort((a, b) => a - b);
      expect(seen).toEqual(w.rows.map((_, i) => i + 1));
    }
  });
  it('bỏ trống, đúng một phần, đang làm; đề đổi câu sau khi nộp thì vẫn hiện câu em đã làm; tự luận đủ bốn trạng thái', () => {
    const slot = (n: number) => ({ id: `s${n}`, no: n, rowId: 'r', level: 1 as const, qtype: 'tn' as const, points: 1, itemId: `i${n}` });
    const E = (i: number) => ({ ...newEssay(i), id: `t${i}`, points: 2 });
    const exam = { paper: { A: [slot(1), slot(2), slot(3), slot(4)], B: [] }, rows: [{ id: 'r', label: 'Phân số' }], essays: [E(1), E(2), E(3)] } as never;
    const a = att(1, {
      answers: { i1: { response: { choice: 'a' }, ms: 1000, flagged: true }, cu: { response: { choice: 'b' }, ms: 1 }, i3: { response: { choice: null }, ms: 5 } } as never,
      results: [{ itemId: 'i1', slotId: 's1', correct: true, score: 1, earned: 1, points: 1 }, { itemId: 'cu', slotId: 's2', correct: false, score: 0.5, earned: 0.5, points: 1 }, { itemId: 'i3', slotId: 's3', correct: false, score: 0, earned: 0, points: 1 }] as never,
      essayAnswers: { t1: { text: 'bài', files: [] }, t2: { text: 'bài', files: [] } } as never, essayGrades: { t1: { points: 1.5, gradedAt: T(9) } },
    });
    const w = examWork(exam, a);
    expect(w.rows.map((r) => [r.itemId, r.state])).toEqual([['i1', 'dung'], ['cu', 'mot-phan'], ['i3', 'bo-trong'], ['i4', 'bo-trong']]);
    expect(w.rows[0]).toMatchObject({ rowLabel: 'Phân số', flagged: true, earned: 1 });
    expect(w.essays.map((e) => [e.no, e.state])).toEqual([[5, 'da-cham'], [6, 'cho-cham'], [7, 'khong-nop']]);
    expect(w.essay).toEqual({ score: 1.5, max: 6, pending: 2 });
    const doing = examWork(exam, { ...a, status: 'in-progress', submittedAt: null, results: undefined, essayGrades: {} } as never);
    expect(doing.rows[0]!.state).toBe('da-lam');
    expect(doing.essays[0]!.state).toBe('dang-lam');
    expect(doing.essay.pending).toBe(0);
  });
});
