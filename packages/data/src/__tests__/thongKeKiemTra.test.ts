/** Thống kê bài kiểm tra: đợt, lớp, một em, hướng hỗ trợ, bản demo và bản Supabase (docs/THONG_KE_KIEM_TRA.md, SQL 64). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SKILLS, type ExamStatsAttempt, type ExamStatsExam, type ExamStatsQuestion, type ExamStatsRaw, type SubjectId } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { DemoExamService, DEMO_EXAM_ID } from '../exam/demo';
import {
  buildExamStats, buildPupilExams, discriminationText, examSpan, examSpans, examTimeline, medianOf, needOf, NO_TOPIC, pickExams, pupilTrend, sdOf, topicOf, trendOf,
} from '../exam/stats';
import { SupabaseExamService } from '../exam/supabase';
import { examStatsBook, pupilExamBook } from '../export/examStatsXlsx';
import { readXlsx } from '../export/xlsx';
import { MemoryStorage } from '../storage';

const PS = SKILLS.find((s) => s.subject === 'toan' && s.grade === 4 && s.topic === 'Phân số')!;
const HH = SKILLS.find((s) => s.subject === 'toan' && s.grade === 4 && /Hình học/.test(s.topic))!;
const NOW = Date.parse('2026-12-31T05:00:00Z');
const q = (no: number, level: 1 | 2 | 3, skills?: string[], more: Partial<ExamStatsQuestion> = {}): ExamStatsQuestion => ({ variant: 'A', slotId: `s${no}`, no, itemId: `i${no}`, rowId: 'r1', level, qtype: 'tn', points: 1, ...(skills ? { skills } : {}), ...more });
const ex = (id: string, day: string, more: Partial<ExamStatsExam> = {}): ExamStatsExam => ({
  id, title: `Bài ${id}`, subject: 'toan', grade: 4, classId: 'c', openAt: `${day}T01:00:00Z`, closeAt: `${day}T10:00:00Z`, durationMin: 40, rows: [{ id: 'r1', label: 'Hàng ma trận' }],
  questions: [q(1, 1, [PS.code]), q(2, 2, [PS.code]), q(3, 3, [HH.code], { qtype: 'tl' }), q(4, 1)], ...more,
});
const at = (examId: string, studentId: string, score10: number | undefined, r: number[] = [], more: Partial<ExamStatsAttempt> = {}): ExamStatsAttempt => ({
  id: `${examId}-${studentId}`, examId, studentId, attemptNo: 1, variant: 'A', status: 'submitted', startedAt: '2026-12-01T01:00:00Z', deadlineAt: '2026-12-01T01:40:00Z', submittedAt: '2026-12-01T01:30:00Z',
  ...(score10 !== undefined ? { score10, score: score10, maxScore: 10 } : {}), results: Object.fromEntries(r.map((v, i) => [`s${i + 1}`, v])), ...more,
});
const kids = (...ids: string[]) => ids.map((id) => ({ id, name: id.toUpperCase() }));

describe('đợt thống kê', () => {
  it('tuần, tháng, học kì, năm học theo giờ Việt Nam; nhận ngày học kì do trường đặt', () => {
    const d = new Date('2026-12-31T05:00:00Z');
    expect(examSpan('tuan', d)).toMatchObject({ label: 'Tuần 28/12/2026 – 03/01/2027', short: '28/12' });
    expect(examSpan('thang', d)).toMatchObject({ from: '2026-11-30T17:00:00.000Z', to: '2026-12-31T17:00:00.000Z', label: 'Tháng 12/2026', short: '12/2026' });
    expect(examSpan('hoc-ki', d)).toMatchObject({ label: 'Học kì I năm học 2026–2027', short: 'HK I 2026–2027' });
    expect(examSpan('nam-hoc', d)).toMatchObject({ from: '2026-08-31T17:00:00.000Z', to: '2027-08-31T17:00:00.000Z', label: 'Năm học 2026–2027', short: '2026–2027' });
    expect(examSpan('nam-hoc', new Date('2027-05-10T05:00:00Z'))).toEqual(examSpan('nam-hoc', d));
    expect(examSpan('nam-hoc', d, { '2026-2027': { hk1: '2026-09-05', hk2: '2027-01-18' } })!.from).toBe('2026-09-04T17:00:00.000Z');
    expect(examSpan('het', d)).toBeNull();
  });
  it('các đợt liền nhau, không hở, không quá số đợt cho phép', () => {
    const list = examSpans('thang', new Date('2026-09-10T05:00:00Z'), new Date('2026-12-31T05:00:00Z'));
    expect(list.map((s) => s.short)).toEqual(['9/2026', '10/2026', '11/2026', '12/2026']);
    list.slice(1).forEach((s, i) => expect(s.from).toBe(list[i]!.to));
    expect(examSpans('tuan', new Date('2020-01-01'), new Date('2026-12-31'), undefined, 8)).toHaveLength(8);
    expect(examSpans('nam-hoc', new Date('2024-10-01'), new Date('2026-12-31')).map((s) => s.short)).toEqual(['2024–2025', '2025–2026', '2026–2027']);
  });
});

describe('số liệu của lớp', () => {
  const raw: ExamStatsRaw = {
    exams: [ex('b', '2026-12-10', { termId: 'CK1' }), ex('a', '2026-10-05'), ex('tv', '2026-12-12', { subject: 'tieng-viet' as SubjectId, questions: [] }), ex('mo', '2026-12-31', { closeAt: '2027-01-05T00:00:00Z', questions: [] }), ex('rut', '2026-12-01', { withdrawn: true }), ex('rut2', '2026-12-02', { withdrawn: true })],
    attempts: [
      at('a', 'an', 9, [1, 1, 1, 1]), at('a', 'binh', 4, [1, 0, 0, 1]), at('a', 'cu', 8, [1, 1, 0, 1]),
      at('b', 'an', 10, [1, 1, 1, 1]), at('b', 'binh', 3, [0, 0, 0, 1]), at('b', 'chi', undefined, [1, 1, 0, 0], { essayPending: true }),
      at('tv', 'binh', 7), at('rut', 'an', 6, [1, 0, 0, 0]),
    ],
    students: [...kids('an', 'binh', 'chi'), { id: 'cu', name: 'CU', left: true }, { id: 'moi', name: 'MOI', joinedAt: '2026-12-11T00:00:00Z' }],
  };
  const s = buildExamStats(raw, { subject: 'toan' }, NOW);
  const row = (id: string) => s.exams.find((x) => x.exam.id === id)!;
  it('đề xếp theo ngày; đề rút chưa ai làm thì bỏ, đã có người làm thì chỉ tính các em đó', () => {
    expect(s.exams.map((x) => x.exam.id)).toEqual(['a', 'rut', 'b', 'mo']);
    expect(row('rut')).toMatchObject({ assigned: 1, done: 1, missing: 0 });
  });
  it('số em phải làm: tính em đã chuyển lớp có bài, không tính em vào lớp sau khi đề đóng', () => {
    expect(row('a')).toMatchObject({ assigned: 4, done: 3, missing: 1, scored: 3, pending: 0 });
    expect(row('b')).toMatchObject({ assigned: 3, done: 3, scored: 2, pending: 1, missing: 0 });
    expect(row('mo')).toMatchObject({ assigned: 4, done: 0, missing: 0, mean: null, p: null });
  });
  it('trung bình, trung vị, độ lệch chuẩn, mức đạt', () => {
    expect(row('a')).toMatchObject({ mean: 7, median: 8, min: 4, max: 9, pass: 2, levels: { T: 1, H: 1, C: 1 }, sd: 2.16 });
    expect(s).toMatchObject({ scored: 6, pending: 1, pass: 4, mean: 6.67, median: 7 });
    expect(s.distribution[3]! + s.distribution[4]!).toBe(2);
    expect([medianOf([]), medianOf([3, 1]), sdOf([5]), sdOf([5, 5])]).toEqual([null, 2, null, 0]);
  });
  it('nội dung: theo mạch của kĩ năng, rồi tên hàng ma trận; phần yếu đứng trước', () => {
    expect(s.topics.map((t) => t.label)).toEqual([HH.topic, 'Hàng ma trận', 'Phân số']);
    const ps = s.topics.find((t) => t.label === 'Phân số')!;
    expect(ps.levels[1]).toEqual({ n: 7, p: 0.86 });
    expect(ps.weak).toEqual(['binh']);
    expect(topicOf(ex('x', '2026-12-01'), q(1, 1))).toBe('Hàng ma trận');
    expect(topicOf({ subject: 'toan', rows: [{ id: 'tn', label: 'Trắc nghiệm' }] }, { rowId: 'tn' })).toBe(NO_TOPIC);
  });
  it('từng em: số bài thiếu, xu hướng, mức cần quan tâm', () => {
    const p = (id: string) => s.pupils.find((x) => x.id === id)!;
    expect(p('binh')).toMatchObject({ assigned: 3, done: 2, missing: 0, mean: 3.5, trend: 'giam', delta: -1, need: 'ho-tro' });
    expect(p('an')).toMatchObject({ mean: 8.33, best: 10, worst: 6, need: 'on' });
    expect(p('chi')).toMatchObject({ mean: null, pending: 1, missing: 1, need: 'chua-co' });
    expect(p('cu')).toMatchObject({ left: true, done: 1 });
    expect(p('binh').weak?.label).toBe('Phân số');
  });
  it('lọc theo kì đánh giá, theo ngày', () => {
    expect(pickExams(raw, { term: 'CK1' }).map((e) => e.id)).toEqual(['b']);
    expect(pickExams(raw, { term: 'khac', subject: 'toan' }).map((e) => e.id)).toEqual(['a', 'rut', 'mo']);
    const dec = examSpan('thang', new Date(NOW))!;
    expect(pickExams(raw, { from: dec.from, to: dec.to }).map((e) => e.id)).toEqual(['rut', 'b', 'tv', 'mo']);
  });
  it('so các đợt: đợt không có đề vẫn hiện để thấy chỗ trống', () => {
    const t = examTimeline(raw, 'thang', { subject: 'toan' }, undefined, new Date(NOW));
    expect(t.map((x) => [x.short, x.exams, x.mean])).toEqual([['10/2026', 1, 7], ['11/2026', 0, null], ['12/2026', 3, 6.33]]);
    expect(examTimeline(raw, 'het', { subject: 'toan' }, undefined, new Date(NOW))).toEqual(t);
    expect(examTimeline({ ...raw, exams: [] }, 'thang', {})).toEqual([]);
  });
});

describe('độ khó, độ phân biệt, độ tin cậy', () => {
  const ids = Array.from({ length: 12 }, (_, i) => `k${i}`);
  const exam = ex('d', '2026-12-10', { questions: [1, 2, 3, 4, 5].map((n) => q(n, 1, [PS.code])) });
  // Câu 1 tách đúng em giỏi, em yếu; câu 5 thì ngược lại.
  const raw: ExamStatsRaw = { exams: [exam], students: kids(...ids), attempts: ids.map((id, i) => at('d', id, 11 - Math.min(10, i + 1), [i < 6 ? 1 : 0, i < 7 ? 1 : 0, i < 5 ? 1 : 0, 1, i < 6 ? 0 : 1])) };
  const s = buildExamStats(raw, {}, NOW);
  it('tính khi đủ 10 bài', () => {
    expect(s.questions.map((x) => x.d)).toEqual([1, 1, 1, 0, -1]);
    expect(s.questions.map((x) => x.p)).toEqual([0.5, 0.58, 0.42, 1, 0.5]);
    expect(s.exams[0]!.alpha).not.toBeNull();
    expect(s.questions.map((x) => discriminationText(x.d))).toEqual(['Tốt', 'Tốt', 'Tốt', 'Nên xem lại câu', 'Xem lại đáp án']);
    const few = buildExamStats({ ...raw, attempts: raw.attempts.slice(0, 9) }, {}, NOW);
    expect(few.questions.every((x) => x.d === null)).toBe(true);
    expect([few.exams[0]!.alpha, discriminationText(null)]).toEqual([null, '']);
  });
  it('đề A và đề B tính riêng từng câu', () => {
    const ab = { ...exam, questions: [...exam.questions!, ...exam.questions!.map((x) => ({ ...x, variant: 'B' as const, itemId: `${x.itemId}b` }))] };
    const t = buildExamStats({ ...raw, exams: [ab], attempts: raw.attempts.map((a, i) => ({ ...a, variant: i % 2 ? 'B' as const : 'A' as const })) }, {}, NOW);
    expect(t.questions.filter((x) => x.variant === 'B').map((x) => x.n)).toEqual([6, 6, 6, 6, 6]);
  });
});

describe('một em và hướng hỗ trợ', () => {
  it('xu hướng so từng môn với chính môn đó', () => {
    expect(trendOf([5])).toEqual({ trend: null, delta: null });
    expect(trendOf([5, 8])).toEqual({ trend: 'tang', delta: 3 });
    expect(trendOf([8, 8, 6, 6, 5])).toEqual({ trend: 'giam', delta: -1.8 });
    const s = (subject: string, score10: number) => ({ examId: 'x', title: '', subject: subject as SubjectId, at: '', score10 });
    expect(pupilTrend([s('toan', 5), s('tieng-viet', 9), s('toan', 5), s('tieng-viet', 9)])).toEqual({ trend: 'deu', delta: 0 });
  });
  it('cả lớp cùng giảm thì nhắc xem lại đề, không kết luận về em; điểm cao giảm nhẹ không bị xếp cần theo dõi', () => {
    const two = [ex('a', '2026-09-10', { classMean: 8.5 }), ex('b', '2026-10-10', { classMean: 7 })];
    const p = buildPupilExams({ exams: two, students: kids('an'), attempts: [at('a', 'an', 10, [1, 1, 1, 1]), at('b', 'an', 8, [1, 1, 1, 1])] }, 'an', {}, NOW);
    expect(p.advice.find((a) => a.id === 'giam:toan')).toMatchObject({ tone: 'nhac', detail: expect.stringContaining('Cả lớp cũng giảm 1,5') });
    expect(needOf({ mean: 9.5, missing: 0, delta: -1, scores: [{ score10: 10 }, { score10: 9 }] as never })).toBe('vung');
    expect(needOf({ mean: 7.5, missing: 0, delta: -1, scores: [{ score10: 9 }, { score10: 6 }] as never })).toBe('theo-doi');
    expect(needOf({ mean: 9, missing: 0, delta: -2, scores: [{ score10: 10 }, { score10: 8 }] as never })).toBe('theo-doi');
  });
  const exams = [ex('a', '2026-09-10', { classMean: 7 }), ex('b', '2026-10-10', { classMean: 6 }), ex('c', '2026-11-10', { classMean: 7.5 }), ex('d', '2026-12-10', { classMean: 7 }), ex('e', '2026-12-20')];
  it('em yếu từ gốc: nhắc làm bù, ôn phần yếu kèm mã kĩ năng, báo điểm giảm', () => {
    const p = buildPupilExams({ exams, students: kids('an'), attempts: [
      at('a', 'an', 8, [1, 1, 1, 1]), at('b', 'an', 6, [0, 0, 1, 1], { answered: 2, submittedAt: '2026-12-01T01:08:00Z' }), at('c', 'an', 4, [0, 0, 0, 1]), at('d', 'an', 3, [0, 0, 0, 1], { attemptNo: 2 })] }, 'an', {}, NOW);
    expect(p).toMatchObject({ assigned: 5, done: 4, missing: 1, mean: 5.25, classMean: 6.88, best: 8, worst: 3, trend: 'giam', need: 'ho-tro' });
    expect(p.rows.map((r) => r.state)).toEqual(['thieu', 'da-nop', 'da-nop', 'da-nop', 'da-nop']);
    expect(p.advice.map((a) => a.id)).toEqual(['thieu', 'mach:toan|Phân số', `mach:toan|${HH.topic}`, 'giam:toan', 'bo-trong', 'nhanh']);
    expect(p.advice[1]).toMatchObject({ tone: 'gap', topic: 'Phân số', skills: [PS.code] });
    expect(p.advice[1]!.detail).toContain('sai cả câu Mức 1');
    expect(p.advice[3]!.title).toBe('Toán: điểm đang giảm 3,5');
  });
  it('em giỏi: khen, giao bài nâng cao; em chưa làm bài nào thì không đoán', () => {
    const good = buildPupilExams({ exams: exams.slice(0, 3), students: kids('an'), attempts: ['a', 'b', 'c'].map((e) => at(e, 'an', 10, [1, 1, 1, 1])) }, 'an', {}, NOW);
    expect(good.advice.map((a) => a.id)).toEqual(['nang-cao']);
    expect(good.need).toBe('vung');
    const none = buildPupilExams({ exams: exams.slice(4), students: kids('an'), attempts: [] }, 'an', {}, Date.parse('2026-12-20T05:00:00Z'));
    expect(none).toMatchObject({ done: 0, mean: null, need: 'chua-co', advice: [] });
    expect(none.rows[0]!.state).toBe('chua-lam');
  });
  it('ít câu quá thì chưa kết luận phần yếu; câu chưa gắn kĩ năng không thành lời khuyên', () => {
    const one = buildPupilExams({ exams: [ex('a', '2026-09-10', { rows: [{ id: 'tn', label: 'Trắc nghiệm' }], questions: [q(1, 1, [PS.code]), ...[2, 3, 4, 5].map((n) => q(n, 1, undefined, { rowId: 'tn' }))] })], students: kids('an'), attempts: [at('a', 'an', 5, [0, 0, 0, 0, 0])] }, 'an', {}, NOW);
    expect(one.topics.map((t) => t.label)).toEqual(['Phân số', NO_TOPIC]);
    expect(one.advice.some((a) => a.topic)).toBe(false);
  });
});

describe('bản demo và bản Supabase', () => {
  it('demo: đủ đề, đúng quyền; khớp trang kết quả của đề', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), sharedStorage: new MemoryStorage() } as never);
    await ds.signIn('cothu', '123456');
    const svc = new DemoExamService(ds);
    const raw = await svc.classStats('c-4a');
    const rep = await svc.getReport(DEMO_EXAM_ID);
    const s = buildExamStats(raw);
    expect(s.exams).toHaveLength(1);
    expect(s.exams[0]).toMatchObject({ done: rep.submitted, assigned: rep.students.length });
    expect(s.exams[0]!.mean).toBeCloseTo(rep.mean!, 0);
    expect(s.topics.length).toBeGreaterThan(2);
    expect(JSON.stringify(raw)).not.toMatch(/"(key|correct|prompt|response)"/);
    const kid = raw.attempts[0]!.studentId;
    const one = await svc.pupilStats(kid);
    expect(one.attempts.map((a) => a.studentId)).toEqual([kid]);
    expect(one.exams[0]!.classDone).toBe(rep.submitted);
    await expect(svc.classStats('c-5a')).rejects.toThrow(/Chỉ thầy\/cô của lớp/);
    await ds.signIn('minhanh', '123456').catch(() => ds.signIn('khang5a1', '123456'));
    await expect(svc.classStats('c-4a')).rejects.toThrow();
  });
  it('Supabase: gọi đúng hàm, nhờ chấm bài quá giờ rồi đọc lại; chưa chạy SQL 64 thì nói rõ', async () => {
    const late = at('a', 'an', undefined, [], { status: 'in-progress', deadlineAt: '2026-01-01T00:00:00Z' });
    const rpc = vi.fn().mockResolvedValueOnce({ data: { exams: [], attempts: [late], students: [] }, error: null }).mockResolvedValueOnce({ data: { exams: [], attempts: [], students: [] }, error: null })
      .mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    const invoke = vi.fn().mockResolvedValue({ data: {}, error: null });
    const svc = new SupabaseExamService({} as never);
    (svc as unknown as { db: () => Promise<unknown> }).db = async () => ({ rpc, functions: { invoke } });
    expect(await svc.classStats('c1')).toEqual({ exams: [], attempts: [], students: [] });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['exam_stats', 'exam_stats']);
    expect(invoke).toHaveBeenCalledWith('grade', { body: { action: 'exam-finalize', attemptId: late.id } });
    await expect(svc.pupilStats('u1')).rejects.toMatchObject({ code: 'need_sql', message: expect.stringContaining('SQL 64') });
    const sql = readFileSync(resolve(__dirname, '../../../../supabase/migrations/20270111000001_v2_thong_ke_kiem_tra.sql'), 'utf8');
    expect(sql).toContain('function v2.exam_stats(p_class text)');
    expect(sql).toContain('function v2.exam_stats_student(p_student uuid)');
  });
});

describe('tệp Excel', () => {
  const raw: ExamStatsRaw = { exams: [ex('a', '2026-10-05'), ex('b', '2026-12-10', { termId: 'CK1' })], students: [...kids('an', 'binh'), { id: 'cu', name: 'CU', left: true }], attempts: [at('a', 'an', 9.5, [1, 1, 1, 1], { answered: 4 }), at('a', 'binh', 4, [0, 0, 0, 1]), at('b', 'an', 8, [1, 1, 0, 1]), at('b', 'cu', undefined, [1, 0, 0, 0], { essayPending: true })] };
  it('tệp của lớp: số giữ dạng số, khớp thống kê, câu có đề bài', () => {
    const stats = buildExamStats(raw, {}, NOW);
    const x = readXlsx(examStatsBook({ className: '4A', label: 'Học kì I', scope: 'Mọi môn', stats, timeline: examTimeline(raw, 'thang', {}, undefined, new Date(NOW)), itemText: (id) => `Đề bài ${id}` })).sheets;
    const s = (n: string) => x.find((y) => y.name === n)!.rows;
    expect(x.map((y) => y.name)).toEqual(['Tổng hợp', 'Phổ điểm', 'Từng bài', 'Từng em', 'Điểm từng bài', 'Nội dung', 'Từng câu', 'Qua các đợt']);
    expect(s('Tổng hợp').find((r) => r[0] === 'Điểm trung bình')![1]).toBe(7.17);
    expect(s('Từng bài')[2]!.slice(0, 9)).toEqual(['Bài a', 'Toán', 'Bài thường xuyên', '05/10/2026', 2, 2, 0, 0, 6.75]);
    expect(s('Điểm từng bài').at(-1)!.slice(1)).toEqual(['Trung bình lớp', 6.75, 8, 7.17]);
    expect(s('Từng em').map((r) => r[1])).toContain('CU (đã chuyển lớp)');
    expect(s('Từng câu')[2]![5]).toMatch(/^Đề bài i/);
    expect(s('Qua các đợt').slice(2).map((r) => r[0])).toEqual(['Tháng 10/2026', 'Tháng 11/2026', 'Tháng 12/2026']);
  });
  it('tệp của một em', () => {
    const x = readXlsx(pupilExamBook({ name: 'An', className: '4A', label: 'Năm học 2026–2027', stats: buildPupilExams(raw, 'an', {}, NOW) })).sheets;
    expect(x.map((y) => y.name)).toEqual(['Các bài kiểm tra', 'Nội dung', 'Hướng hỗ trợ']);
    expect(x[0]!.rows[0]![0]).toContain('AN — LỚP 4A');
    expect(x[0]!.rows.slice(2).map((r) => r[4])).toEqual([8, 9.5, 8.75]);
    expect(x[2]!.rows.length).toBeGreaterThan(2);
  });
});
