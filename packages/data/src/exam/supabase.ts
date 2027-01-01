/**
 * Đề kiểm tra trên Supabase: bảng v2.exam_matrices / v2.exams (GV đọc-ghi qua RLS), bài làm qua RPC exam_* (HS không đọc
 * thẳng bảng), nộp bài + chấm ở Edge Function `grade` (action 'exam-finalize'). Migration 20261115000001_v2_exam.sql.
 */
import type {
  DataSource,
  Exam,
  ExamAnswer,
  ExamAttempt,
  ExamEssay,
  ExamEssayAnswer,
  ExamEssayFile,
  ExamEssayGrade,
  ExamFilter,
  ExamMatrix,
  ExamReport,
  ExamScoreEntry,
  ExamService,
  ExamStatsRaw,
  ExamSession,
  ExamSlot,
  ExamStudentCard,
  ExamStudentResult,
  GenerateResult,
  IntegrityEvent,
  Item,
  Passage,
} from '@openedu/contracts';
import { orderByPassage, readGuard } from '@openedu/contracts';
import { fetchStudentResults } from '../results/supabase';
import { withdrawnAt } from '../supabase/assessMapping';
import { getSupabaseClient, type V2Client } from '../supabase/client';
import { callWithdraw } from '../withdraw';
import { fromItem } from '../supabase/mapping';
import { readRows } from '../supabase/pages';
import { generatePaper, slotCandidates } from './matrix';
import { buildExamReport, strayStudentIds } from './report';
import { studentResultView } from './scoring';
import { arrangeForStudent, arrangeIds } from './shuffle';
import { getDocHieuService } from '../dochieu/service';
import { fnError, SUBMIT_TEXT } from '../supabase/fnError';
import { essayFileKind } from './essay';
import { fileUrls } from '../workFiles';

const FILES = 'exam-files';
const NEED_SQL31 = 'Máy chủ chưa có phần tự luận dài — quản trị chạy SQL 31 (31_de-kiem-tra.sql) trong Supabase rồi thử lại.';

type Row = Record<string, unknown>;
const DAY = 86_400_000;

function err(e: unknown, fallback: string): Error {
  const m = (e as { message?: string } | null)?.message;
  const code = (e as { code?: string } | null)?.code;
  if (code === 'PGRST202' || code === 'PGRST204' || /could not find the (function|.*column)|schema cache/i.test(m ?? '')) return Object.assign(new Error(NEED_SQL31), { friendly: true });
  return Object.assign(new Error(m && /[à-ỹ]/i.test(m) ? m : fallback), { friendly: true });
}

/** Chưa chạy SQL 64 thì nói rõ, mã 'need_sql' để trang không thử lại mãi. */
export function statsError(e: { message?: string; code?: string }): Error {
  const m = e.message ?? '';
  const need = e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(m);
  return Object.assign(new Error(need ? 'Cần chạy tệp SQL 64 trên Supabase để xem thống kê bài kiểm tra. Thầy/cô nhờ quản trị trường chạy giúp.' : /[à-ỹ]/i.test(m) ? m : 'Chưa tải được thống kê bài kiểm tra. Thầy/cô thử lại nhé.'), { friendly: true, ...(need ? { code: 'need_sql' } : {}) });
}

const fileOf = (f: Row): ExamEssayFile => ({ ...(f.path ? { path: String(f.path) } : {}), url: String(f.url ?? ''), name: String(f.name ?? 'tep'), kind: f.kind === 'pdf' ? 'pdf' : 'image', bytes: Number(f.bytes) || 0 });
const answersOf = (j: unknown): Record<string, ExamEssayAnswer> => Object.fromEntries(Object.entries((j ?? {}) as Record<string, Row>).map(([k, v]) => [k, {
  ...(v.text ? { text: String(v.text) } : {}), files: (Array.isArray(v.files) ? (v.files as Row[]) : []).map(fileOf), savedAt: String(v.savedAt ?? ''),
}]));
const gradesOf = (j: unknown): Record<string, ExamEssayGrade> => Object.fromEntries(Object.entries((j ?? {}) as Record<string, Row>).map(([k, v]) => [k, {
  points: Number(v.points) || 0, ...(v.comment ? { comment: String(v.comment) } : {}), ...(v.gradedBy ? { gradedBy: String(v.gradedBy) } : {}), gradedAt: String(v.gradedAt ?? ''),
}]));

/** Đường dẫn xem có ký hạn (1 giờ) cho tệp tự luận. */
async function signAnswers(sb: V2Client, answers: Record<string, ExamEssayAnswer>): Promise<Record<string, ExamEssayAnswer>> {
  const paths = [...new Set(Object.values(answers).flatMap((a) => a.files.map((f) => f.path).filter((p): p is string => !!p)))];
  if (!paths.length) return answers;
  const url = await fileUrls(sb, FILES, paths).catch(() => new Map<string, string>());
  return Object.fromEntries(Object.entries(answers).map(([k, a]) => [k, { ...a, files: a.files.map((f) => (f.path && url.get(f.path) ? { ...f, url: url.get(f.path)! } : f)) }]));
}

const toMatrixRow = (m: ExamMatrix): Row => ({
  ...(m.id ? { id: m.id } : {}), title: m.title, subject: m.subject, grade: m.grade, term_id: m.termId ?? null, duration_min: m.durationMin, rows: m.rows, cells: m.cells,
});
const fromMatrixRow = (r: Row): ExamMatrix => ({
  id: String(r.id), title: String(r.title), subject: r.subject as ExamMatrix['subject'], grade: Number(r.grade) as ExamMatrix['grade'],
  ...(r.term_id ? { termId: r.term_id as ExamMatrix['termId'] } : {}), durationMin: Number(r.duration_min), rows: (r.rows ?? []) as ExamMatrix['rows'],
  cells: (r.cells ?? {}) as ExamMatrix['cells'], ...(r.owner_id ? { ownerId: String(r.owner_id) } : {}), updatedAt: String(r.updated_at ?? ''),
});
const toExamRow = (e: Exam): Row => ({
  ...(e.id ? { id: e.id } : {}), title: e.title, matrix_id: e.matrixId ?? null, subject: e.subject, grade: e.grade, term_id: e.termId ?? null,
  class_id: e.classId, student_ids: e.studentIds ?? [], duration_min: e.durationMin, open_at: e.openAt, close_at: e.closeAt,
  results_policy: e.resultsPolicy, released_at: e.releasedAt ?? null, max_attempts: e.maxAttempts, online_variants: e.onlineVariants,
  fullscreen_prompt: e.fullscreenPrompt, status: e.status, rows: e.rows, paper: e.paper,
  // Cột essays / setup có từ SQL 31 — chỉ gửi khi đề có (đề cũ vẫn lưu được khi chưa chạy SQL 31).
  ...(e.essays !== undefined ? { essays: e.essays } : {}),
  ...(e.setup !== undefined ? { setup: e.setup } : {}),
  // Cột guard có từ SQL 60.
  ...(e.guard ? { guard: e.guard } : {}),
});
const guardOf = (v: unknown): Pick<Exam, 'guard'> => { const guard = readGuard(v); return guard ? { guard } : {}; };
const fromExamRow = (r: Row): Exam => ({
  id: String(r.id), title: String(r.title), ...(r.matrix_id ? { matrixId: String(r.matrix_id) } : {}), subject: r.subject as Exam['subject'],
  grade: Number(r.grade) as Exam['grade'], ...(r.term_id ? { termId: r.term_id as Exam['termId'] } : {}), classId: String(r.class_id),
  studentIds: (r.student_ids ?? []) as string[], durationMin: Number(r.duration_min), openAt: String(r.open_at), closeAt: String(r.close_at),
  resultsPolicy: r.results_policy as Exam['resultsPolicy'], releasedAt: (r.released_at as string | null) ?? null, maxAttempts: Number(r.max_attempts),
  onlineVariants: r.online_variants as Exam['onlineVariants'], fullscreenPrompt: !!r.fullscreen_prompt, status: r.status as Exam['status'],
  rows: (r.rows ?? []) as Exam['rows'], paper: r.paper as Exam['paper'],
  ...(Array.isArray(r.essays) ? { essays: r.essays as ExamEssay[] } : {}),
  ...(r.setup && typeof r.setup === 'object' && Object.keys(r.setup as Row).length ? { setup: r.setup as Exam['setup'] } : {}),
  ...(r.created_by ? { createdBy: String(r.created_by) } : {}),
  createdAt: String(r.created_at ?? ''), updatedAt: String(r.updated_at ?? ''), ...withdrawnAt(r), ...guardOf(r.guard),
});

/** Kết quả (exam_my_result / grade exam-finalize) → ExamStudentResult. */
export function fromResultJson(j: Row | null, passages: Passage[] = []): ExamStudentResult | null {
  if (!j) return null;
  const base = { examId: String(j.examId), title: String(j.title ?? ''), submittedAt: (j.submittedAt as string | null) ?? null, ...(j.attempts ? { attemptNo: Number(j.attemptNo), attempts: Number(j.attempts) } : {}) };
  if (!j.released) return { ...base, released: false };
  const results = ((j.results ?? []) as { itemId: string; correct: boolean }[]).map((r) => ({ itemId: r.itemId, slotId: '', correct: !!r.correct, score: r.correct ? 1 : 0, earned: 0, points: 0 }));
  // Câu cùng bài đọc đứng liền nhau (như lúc em làm bài).
  const order = orderByPassage(arrangeIds((j.entries ?? []) as { id: string; qtype: 'tn' | 'tl' }[], Number(j.seed) >>> 0), passages);
  // Phần máy chấm lấy từ kết quả từng câu (earned / points) nếu server gửi; tự luận cộng ở studentResultView.
  const essays = Array.isArray(j.essays) ? (j.essays as Row[]).map((e) => ({ id: String(e.id), points: Number(e.points) || 0 })) as ExamEssay[] : [];
  if (essays.length) {
    const full = (j.results ?? []) as Row[];
    const auto = full.map((r, i) => ({ ...results[i]!, earned: Number(r.earned) || 0, points: Number(r.points) || 0 }));
    return studentResultView(base, true, { results: auto, score: Number(j.score), maxScore: Number(j.maxScore) }, order, { list: essays, grades: gradesOf(j.essayGrades) });
  }
  return studentResultView(base, true, { results, score: Number(j.score), maxScore: Number(j.maxScore), ...(j.score10 !== null && j.score10 !== undefined ? { score10: Number(j.score10) } : {}) }, order);
}

export class SupabaseExamService implements ExamService {
  constructor(private ds: DataSource) {}
  /* ---------------- thống kê (SQL 64) ---------------- */
  /** Bài quá giờ chưa nộp thì nhờ máy chủ chấm, nộp hộ rồi đọc lại (như trang kết quả của đề). */
  private async stats(fn: 'exam_stats' | 'exam_stats_student', args: Row): Promise<ExamStatsRaw> {
    const sb = await this.db();
    const read = async (): Promise<ExamStatsRaw> => {
      const { data, error } = await sb.rpc(fn, args);
      if (error) throw statsError(error);
      const x = (data ?? {}) as Partial<ExamStatsRaw>;
      return { exams: x.exams ?? [], attempts: x.attempts ?? [], students: x.students ?? [] };
    };
    const raw = await read();
    const late = raw.attempts.filter((a) => a.status === 'in-progress' && Date.parse(a.deadlineAt) + 30_000 < Date.now()).slice(0, 60);
    if (!late.length) return raw;
    for (let i = 0; i < late.length; i += 6) await Promise.all(late.slice(i, i + 6).map((a) => sb.functions.invoke('grade', { body: { action: 'exam-finalize', attemptId: a.id } }).catch(() => null)));
    return read();
  }
  classStats(classId: string): Promise<ExamStatsRaw> {
    return this.stats('exam_stats', { p_class: classId });
  }
  pupilStats(studentId: string): Promise<ExamStatsRaw> {
    return this.stats('exam_stats_student', { p_student: studentId });
  }

  async studentHistory(studentId: string) {
    return (await fetchStudentResults(studentId)).exams;
  }
  private db(): Promise<V2Client> {
    return getSupabaseClient();
  }
  private async rpc<T>(fn: string, args: Row, fallback: string): Promise<T> {
    const sb = await this.db();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw err(error, fallback);
    return data as T;
  }

  private async recent(): Promise<Record<string, number>> {
    const sb = await this.db();
    const { data } = await sb.from('exams').select('paper').gte('created_at', new Date(Date.now() - 60 * DAY).toISOString());
    const out: Record<string, number> = {};
    for (const r of (data ?? []) as Row[]) {
      const p = r.paper as Exam['paper'];
      for (const s of [...(p?.A ?? []), ...(p?.B ?? [])]) if (s.itemId) out[s.itemId] = (out[s.itemId] ?? 0) + 1;
    }
    return out;
  }

  recentUse(): Promise<Record<string, number>> { return this.recent(); }

  async listMatrices(): Promise<ExamMatrix[]> {
    const sb = await this.db();
    const { data, error } = await sb.from('exam_matrices').select('*').order('updated_at', { ascending: false });
    if (error) throw err(error, 'Không tải được ma trận đề.');
    return ((data ?? []) as Row[]).map(fromMatrixRow);
  }
  async saveMatrix(m: ExamMatrix): Promise<ExamMatrix> {
    const sb = await this.db();
    const { data, error } = await sb.from('exam_matrices').upsert(toMatrixRow(m)).select('*').single();
    if (error) throw err(error, 'Chưa lưu được ma trận.');
    return fromMatrixRow(data as Row);
  }
  async deleteMatrix(id: string): Promise<void> {
    const sb = await this.db();
    const { error } = await sb.from('exam_matrices').delete().eq('id', id);
    if (error) throw err(error, 'Chưa xoá được ma trận.');
  }
  async generate(matrix: ExamMatrix, opts: { seed?: number } = {}): Promise<GenerateResult> {
    const [bank, recent] = await Promise.all([this.ds.listItems({ subject: matrix.subject, grade: matrix.grade }), this.recent()]);
    return generatePaper(matrix, bank, { seed: opts.seed ?? Math.floor(Math.random() * 2 ** 31), recent });
  }
  async candidates(matrix: ExamMatrix, slot: ExamSlot, exclude: string[]): Promise<Item[]> {
    const [bank, recent] = await Promise.all([this.ds.listItems({ subject: matrix.subject, grade: matrix.grade }), this.recent()]);
    return slotCandidates(matrix, bank, slot, exclude, { seed: 7, recent });
  }

  async listExams(filter: ExamFilter = {}): Promise<Exam[]> {
    const sb = await this.db();
    let q = sb.from('exams').select('*').order('open_at', { ascending: false });
    if (filter.classId) q = q.eq('class_id', filter.classId);
    if (filter.status) q = q.eq('status', filter.status);
    const { data, error } = await q;
    if (error) throw err(error, 'Không tải được danh sách đề.');
    return ((data ?? []) as Row[]).map(fromExamRow);
  }
  async getExam(id: string): Promise<Exam | null> {
    const sb = await this.db();
    const { data, error } = await sb.from('exams').select('*').eq('id', id).maybeSingle();
    if (error) throw err(error, 'Không tải được đề.');
    return data ? fromExamRow(data as Row) : null;
  }
  async saveExam(e: Exam): Promise<Exam> {
    const sb = await this.db();
    const row = toExamRow(e);
    let { data, error } = await sb.from('exams').upsert(row).select('*').single();
    // Máy chủ chưa chạy SQL 60: vẫn lưu đề, trang tạo đề báo riêng phần phòng thi.
    if (error && row.guard && /guard/.test(error.message ?? '')) {
      delete row.guard;
      ({ data, error } = await sb.from('exams').upsert(row).select('*').single());
    }
    if (error) throw err(error, 'Chưa lưu được đề.');
    return fromExamRow(data as Row);
  }
  async deleteExam(id: string): Promise<void> {
    const sb = await this.db();
    const { error } = await sb.from('exams').delete().eq('id', id);
    if (error) throw err(error, 'Chưa xoá được đề.');
  }
  async withdrawExam(id: string, on: boolean): Promise<void> {
    await callWithdraw(await this.db(), 'exam', id, on);
  }
  async getReport(examId: string): Promise<ExamReport> {
    const exam = await this.getExam(examId);
    if (!exam) throw err(null, 'Không tìm thấy đề này.');
    const sb = await this.db();
    // Bài quá giờ chưa nộp → nộp hộ (server chấm).
    const { data: open } = await sb.from('exam_attempts').select('id, deadline_at').eq('exam_id', examId).eq('status', 'in-progress');
    for (const r of (open ?? []) as Row[]) {
      if (Date.parse(String(r.deadline_at)) + 30_000 < Date.now()) await sb.functions.invoke('grade', { body: { action: 'exam-finalize', attemptId: r.id } });
    }
    const [students, at] = await Promise.all([this.ds.listStudents(exam.classId), sb.from('exam_attempts').select('*').eq('exam_id', examId)]);
    if (at.error) throw err(at.error, 'Không tải được bài làm.');
    const rows = (at.data ?? []) as Row[];
    const ids = rows.map((r) => String(r.id));
    // Lớp 35 em × 30 câu đã quá 1000 dòng: đọc nối từng trang, không thì có em bị hiện thiếu câu trả lời.
    const [ans, ev] = ids.length
      ? await Promise.all([
        readRows(20_000, (x, y) => sb.from('exam_answers').select('*').in('attempt_id', ids).order('attempt_id').order('item_id').range(x, y)),
        readRows(20_000, (x, y) => sb.from('integrity_events').select('*').in('attempt_id', ids).order('at').order('id').range(x, y)),
      ])
      : [{ data: [] as Row[], error: null }, { data: [] as Row[], error: null }];
    if (ans.error || ev.error) throw err(ans.error ?? ev.error, 'Không tải được bài làm.');
    const attempts: ExamAttempt[] = rows.map((r) => ({
      id: String(r.id), examId, studentId: String(r.student_id), attemptNo: Number(r.attempt_no), variant: r.variant as ExamAttempt['variant'], seed: Number(r.seed),
      startedAt: String(r.started_at), deadlineAt: String(r.deadline_at), submittedAt: (r.submitted_at as string | null) ?? null, autoSubmitted: !!r.auto_submitted,
      status: r.status as ExamAttempt['status'], retakeAllowed: !!r.retake_allowed,
      ...(r.score !== null ? { score: Number(r.score), maxScore: Number(r.max_score) } : {}),
      ...(r.score10 !== null && r.score10 !== undefined ? { score10: Number(r.score10) } : {}),
      ...(r.results ? { results: r.results as ExamAttempt['results'] } : {}),
      ...(r.essay_answers && Object.keys(r.essay_answers as Row).length ? { essayAnswers: answersOf(r.essay_answers) } : {}),
      ...(r.essay_grades && Object.keys(r.essay_grades as Row).length ? { essayGrades: gradesOf(r.essay_grades) } : {}),
      ...(r.essay_pending ? { essayPending: true } : {}),
      answers: Object.fromEntries(((ans.data ?? []) as Row[]).filter((x) => x.attempt_id === r.id).map((x) => [String(x.item_id), { response: x.response, ms: Number(x.ms), flagged: !!x.flagged, savedAt: String(x.saved_at) } as ExamAnswer])),
      integrity: ((ev.data ?? []) as Row[]).filter((x) => x.attempt_id === r.id).map((x) => ({ kind: x.kind as IntegrityEvent['kind'], at: String(x.at), ...(x.away_ms !== null ? { awayMs: Number(x.away_ms) } : {}), ...(x.item_id ? { itemId: String(x.item_id) } : {}) })),
    }));
    const signed = await Promise.all(attempts.map(async (a) => (a.essayAnswers ? { ...a, essayAnswers: await signAnswers(sb, a.essayAnswers) } : a)));
    return buildExamReport(exam, students, signed, new Date(), strayStudentIds(students, attempts).length ? await this.oldNames(exam.classId) : {});
  }
  /** Tên các em đã chuyển lớp mà còn bài làm (SQL 64). Chưa có thì trang ghi chung "Học sinh đã rời lớp". */
  private async oldNames(classId: string): Promise<Record<string, string>> {
    const sb = await this.db();
    const { data } = await sb.rpc('exam_stats', { p_class: classId });
    return Object.fromEntries(((data as Partial<ExamStatsRaw> | null)?.students ?? []).map((s) => [s.id, s.name]));
  }
  async releaseResults(examId: string): Promise<Exam> {
    const sb = await this.db();
    const { data, error } = await sb.from('exams').update({ released_at: new Date().toISOString() }).eq('id', examId).select('*').single();
    if (error) throw err(error, 'Chưa công bố được kết quả.');
    return fromExamRow(data as Row);
  }
  async allowRetake(examId: string, studentId: string): Promise<void> {
    await this.rpc('exam_allow_retake', { p_exam: examId, p_student: studentId }, 'Chưa cho làm lại được.');
  }

  async listMyExams(): Promise<ExamStudentCard[]> {
    const list = await this.rpc<Row[]>('exam_my_list', {}, 'Chưa tải được bài kiểm tra.');
    const now = Date.now();
    return (list ?? []).map((x) => {
      const e = x.exam as Row;
      const a = x.attempt as Row | null;
      const open = Date.parse(String(e.openAt)) <= now && now < Date.parse(String(e.closeAt));
      const submitted = !!a && (a.status === 'submitted' || Date.parse(String(a.deadlineAt)) <= now);
      const canRetake = !!a && a.status === 'submitted' && open && (!!a.retakeAllowed || Number(a.count) < Number(x.maxAttempts));
      const state: ExamStudentCard['state'] = canRetake ? 'open' : a && !submitted ? 'in-progress' : submitted ? 'submitted' : now < Date.parse(String(e.openAt)) ? 'upcoming' : open ? 'open' : 'closed';
      return {
        examId: String(e.id), title: String(e.title), subject: e.subject as ExamStudentCard['subject'], durationMin: Number(e.durationMin),
        openAt: String(e.openAt), closeAt: String(e.closeAt), questions: Number(e.questions), state, canRetake,
        resultReady: submitted && !canRetake && (e.resultsPolicy === 'immediate' || !!e.releasedAt), ...guardOf(e.guard),
      };
    });
  }
  async startExam(examId: string, sessionId: string): Promise<ExamSession> {
    const j = await this.rpc<Row>('exam_start', { p_exam: examId, p_session: sessionId }, 'Chưa mở được bài kiểm tra.');
    const e = j.exam as Row;
    const items = ((j.items ?? []) as Row[]).map(fromItem);
    return {
      exam: { id: String(e.id), title: String(e.title), subject: e.subject as Exam['subject'], grade: Number(e.grade) as Exam['grade'], durationMin: Number(e.durationMin), closeAt: String(e.closeAt), resultsPolicy: e.resultsPolicy as Exam['resultsPolicy'], fullscreenPrompt: !!e.fullscreenPrompt, ...guardOf(e.guard) },
      attemptId: String(j.attemptId), attemptNo: Number(j.attemptNo), variant: j.variant as ExamSession['variant'], seed: Number(j.seed),
      startedAt: String(j.startedAt), deadlineAt: String(j.deadlineAt), serverNow: String(j.serverNow), status: j.status as ExamSession['status'],
      otherSession: !!j.otherSession, items: arrangeForStudent(items, Number(j.seed) >>> 0), points: (j.points ?? {}) as Record<string, number>,
      answers: (j.answers ?? {}) as Record<string, ExamAnswer>,
      ...(Array.isArray(j.essays) && (j.essays as Row[]).length ? {
        essays: j.essays as ExamSession['essays'],
        essayAnswers: await signAnswers(await this.db(), answersOf(j.essayAnswers)),
      } : {}),
    };
  }
  async saveAnswer(attemptId: string, itemId: string, a: Omit<ExamAnswer, 'savedAt'>): Promise<void> {
    await this.rpc('exam_save_answer', { p_attempt: attemptId, p_item: itemId, p_response: a.response, p_ms: Math.round(a.ms), p_flagged: !!a.flagged }, 'Chưa lưu được câu trả lời.');
  }
  async logIntegrity(attemptId: string, events: IntegrityEvent[]): Promise<void> {
    if (events.length) await this.rpc('exam_log_integrity', { p_attempt: attemptId, p_events: events }, 'Chưa ghi được.');
  }
  async heartbeat(attemptId: string, sessionId: string): Promise<{ otherSession: boolean; deadlineAt: string }> {
    return this.rpc('exam_heartbeat', { p_attempt: attemptId, p_session: sessionId }, 'Mất kết nối.');
  }
  async submitExam(attemptId: string): Promise<ExamStudentResult> {
    const sb = await this.db();
    const { data, error } = await sb.functions.invoke('grade', { body: { action: 'exam-finalize', attemptId } });
    if (error) throw await fnError(error, SUBMIT_TEXT);
    return fromResultJson(data as Row, await this.passagesOf(data as Row))!;
  }
  async getMyResult(examId: string): Promise<ExamStudentResult | null> {
    const j = await this.rpc<Row | null>('exam_my_result', { p_exam: examId }, 'Chưa tải được kết quả.');
    return fromResultJson(j, await this.passagesOf(j));
  }
  /** Bài đọc của các câu trong kết quả (để đánh số câu đúng như lúc em làm). Lỗi → bỏ qua. */
  private async passagesOf(j: Row | null): Promise<Passage[]> {
    const ids = ((j?.entries ?? []) as { id: string }[]).map((e) => e.id).filter(Boolean);
    return ids.length ? getDocHieuService(this.ds).forItems(ids).catch(() => []) : [];
  }
  async uploadEssayFile(attemptId: string, essayId: string, file: Blob, name: string): Promise<ExamEssayFile> {
    const kind = essayFileKind(file.type, name);
    if (!kind) throw err(null, 'Chỉ nộp được ảnh hoặc tệp PDF.');
    if (file.size > 10 * 1024 * 1024) throw err(null, 'Mỗi tệp tối đa 10 MB.');
    const sb = await this.db();
    const ext = kind === 'pdf' ? 'pdf' : /png$/i.test(file.type) ? 'png' : 'jpg';
    const path = `${attemptId}/${essayId.replace(/[^\w-]/g, '')}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await sb.storage.from(FILES).upload(path, file, { contentType: kind === 'pdf' ? 'application/pdf' : file.type || 'image/jpeg', upsert: false });
    if (error) throw err(/bucket not found/i.test(error.message) ? { code: 'PGRST202' } : error, 'Chưa tải được tệp lên. Em thử lại nhé.');
    const { data } = await sb.storage.from(FILES).createSignedUrl(path, 3600);
    return { path, url: data?.signedUrl ?? '', name: name.slice(0, 120), kind, bytes: file.size };
  }
  async saveEssay(attemptId: string, essayId: string, answer: { text?: string; files: ExamEssayFile[] }): Promise<ExamEssayAnswer> {
    const files = answer.files.map((f) => ({ path: f.path ?? '', name: f.name, kind: f.kind, bytes: f.bytes }));
    const j = await this.rpc<Row>('exam_save_essay', { p_attempt: attemptId, p_essay: essayId, p_text: answer.text ?? '', p_files: files }, 'Chưa lưu được bài tự luận.');
    const urls = new Map(answer.files.map((f) => [f.path ?? '', f.url]));
    return { ...(j?.text ? { text: String(j.text) } : {}), files: (Array.isArray(j?.files) ? (j.files as Row[]) : []).map((f) => ({ ...fileOf(f), url: urls.get(String(f.path ?? '')) ?? '' })), savedAt: String(j?.savedAt ?? new Date().toISOString()) };
  }
  async gradeEssays(attemptId: string, grades: Record<string, { points: number; comment?: string }>): Promise<ExamAttempt> {
    const r = await this.rpc<Row>('exam_grade_essays', { p_attempt: attemptId, p_grades: grades }, 'Chưa lưu được điểm tự luận.');
    return {
      id: String(r.id), examId: String(r.exam_id), studentId: String(r.student_id), attemptNo: Number(r.attempt_no), variant: r.variant as ExamAttempt['variant'], seed: Number(r.seed),
      startedAt: String(r.started_at), deadlineAt: String(r.deadline_at), submittedAt: (r.submitted_at as string | null) ?? null, status: r.status as ExamAttempt['status'],
      answers: {}, integrity: [], ...(r.score !== null ? { score: Number(r.score), maxScore: Number(r.max_score) } : {}),
      ...(r.score10 !== null && r.score10 !== undefined ? { score10: Number(r.score10) } : {}),
      essayGrades: gradesOf(r.essay_grades), essayPending: !!r.essay_pending,
    };
  }
  async examScores(studentId: string): Promise<ExamScoreEntry[]> {
    const list = await this.rpc<Row[]>('exam_scores', { p_student: studentId }, 'Chưa tải được điểm kiểm tra.');
    return (list ?? []).map((r) => ({ examId: String(r.examId), title: String(r.title), subject: r.subject as ExamScoreEntry['subject'], ...(r.termId ? { termId: r.termId as ExamScoreEntry['termId'] } : {}), score10: Number(r.score10), at: String(r.at) }));
  }
}
