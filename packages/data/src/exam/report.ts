/**
 * Báo cáo đề (thuần): phổ điểm, độ khó từng câu (p), kết quả theo ô ma trận, danh sách HS + ghi chú trung tính; CSV;
 * trạng thái đề trên trang Hôm nay của HS.
 */
import {
  EXAM_LEVEL_LABEL,
  EXAM_LEVELS,
  type Exam,
  type ExamAttempt,
  type ExamReport,
  type ExamReportCell,
  type ExamReportQuestion,
  type ExamReportStudent,
  type ExamStudentCard,
  type IntegritySummary,
  type Profile,
} from '@openedu/contracts';
import { toCsv, type Cell } from '../school/csv';
import { summarizeIntegrity } from './integrity';
import { levelFromScore10 } from './scoring';

/** Lần làm mới nhất của mỗi HS. */
export function latestAttempts(attempts: ExamAttempt[]): Map<string, ExamAttempt> {
  const m = new Map<string, ExamAttempt>();
  for (const a of attempts) {
    const cur = m.get(a.studentId);
    if (!cur || a.attemptNo > cur.attemptNo) m.set(a.studentId, a);
  }
  return m;
}

export function examAppliesTo(exam: Pick<Exam, 'studentIds'>, studentId: string): boolean {
  return !exam.studentIds?.length || exam.studentIds.includes(studentId);
}

/**
 * Lần này chờ chấm nhưng thầy/cô đã chấm xong một lần khác của em: không bắt chấm thêm, điểm theo lần đã chấm.
 * Lần làm lại (ngoài số lần của đề, do thầy/cô bấm Cho làm lại) thì vẫn chờ, trừ khi lần kia được chấm SAU lúc em nộp lần này. Bản SQL: v2._exam_skip (SQL 65).
 */
export function settledElsewhere(exam: Pick<Exam, 'maxAttempts'>, a: ExamAttempt, mine: ExamAttempt[]): boolean {
  if (a.status !== 'submitted' || !a.essayPending) return false;
  return mine.some((g) => {
    const marks = Object.values(g.essayGrades ?? {});
    if (g.id === a.id || g.status !== 'submitted' || g.essayPending || !marks.length) return false;
    return a.attemptNo <= exam.maxAttempts || marks.some((m) => Date.parse(m.gradedAt ?? '') > Date.parse(a.submittedAt ?? ''));
  });
}

/** Lần được tính điểm của mỗi HS: lần mới nhất, trừ khi lần đó chờ chấm mà thầy/cô đã chấm xong lần khác. */
export function countedAttempts(exam: Pick<Exam, 'maxAttempts'>, attempts: ExamAttempt[]): Map<string, ExamAttempt> {
  const by = new Map<string, ExamAttempt[]>();
  for (const a of attempts) by.set(a.studentId, [...(by.get(a.studentId) ?? []), a]);
  return new Map([...by].map(([id, mine]) => [id, [...mine].sort((x, y) => Number(settledElsewhere(exam, x, mine)) - Number(settledElsewhere(exam, y, mine)) || y.attemptNo - x.attemptNo)[0]!]));
}

/** Em có bài làm nhưng không có trong danh sách lớp được đưa vào. */
export function strayStudentIds(students: Pick<Profile, 'id'>[], attempts: Pick<ExamAttempt, 'studentId'>[]): string[] {
  const here = new Set(students.map((s) => s.id));
  return [...new Set(attempts.map((a) => a.studentId))].filter((id) => !here.has(id));
}

/** Ghi chú trung tính của một lần làm (rời màn hình, trả lời quá nhanh…). */
export function attemptIntegrity(exam: Pick<Exam, 'durationMin'>, a: ExamAttempt): IntegritySummary {
  const ratio = a.results?.length ? a.results.filter((r) => r.correct).length / a.results.length : undefined;
  return summarizeIntegrity({ events: a.integrity, answers: a.answers, startedAt: a.startedAt, submittedAt: a.submittedAt, durationMin: exam.durationMin, correctRatio: ratio });
}

/** `names`: tên các em đã rời lớp (strayStudentIds), thiếu thì ghi chung. */
export function buildExamReport(exam: Exam, students: Profile[], attempts: ExamAttempt[], now: Date = new Date(), names: Record<string, string> = {}): ExamReport {
  const roster = students.filter((s) => s.role === 'student' && examAppliesTo(exam, s.id));
  const mine = attempts.filter((a) => a.examId === exam.id);
  const counted = countedAttempts(exam, mine);
  const toRow = (student: Profile): ExamReportStudent => {
    const attempt = counted.get(student.id) ?? null;
    const tries = mine.filter((a) => a.studentId === student.id).sort((x, y) => y.attemptNo - x.attemptNo);
    const done = attempt?.status === 'submitted';
    return {
      student,
      attempt,
      ...(tries.length > 1 ? { tries } : {}),
      ...(done && typeof attempt?.score10 === 'number' ? { level: levelFromScore10(attempt.score10) } : {}),
      integrity: attempt ? attemptIntegrity(exam, attempt) : null,
      overdue: !!attempt && attempt.status === 'in-progress' && Date.parse(attempt.deadlineAt) < now.getTime(),
    };
  };
  const rows = roster.map(toRow);
  const inRoster = new Set(roster.map((s) => s.id));
  const known = new Map(students.map((s) => [s.id, s]));
  const others = [...counted.keys()].filter((id) => !inRoster.has(id))
    .map((id) => toRow(known.get(id) ?? { id, role: 'student', name: names[id] ?? 'Học sinh đã rời lớp', avatarMascot: 'nghe', avatarColor: '#94a3b8' }));
  const submittedRows = rows.filter((r) => r.attempt?.status === 'submitted');
  const distribution = Array.from({ length: 11 }, () => 0);
  const scored = submittedRows.filter((r) => typeof r.attempt?.score10 === 'number');
  for (const r of scored) distribution[r.attempt!.score10!]++;
  const mean = scored.length ? Math.round((scored.reduce((a, r) => a + (r.attempt?.score10 ?? 0), 0) / scored.length) * 10) / 10 : null;
  const essayPending = submittedRows.filter((r) => r.attempt?.essayPending).length;

  // Độ khó từng câu: theo đề A/B (cùng slot có thể khác câu).
  const stat = new Map<string, { n: number; sum: number }>();
  for (const r of submittedRows) {
    for (const res of r.attempt?.results ?? []) {
      const k = `${r.attempt?.variant}|${res.slotId}|${res.itemId}`;
      const s = stat.get(k) ?? { n: 0, sum: 0 };
      s.n++;
      s.sum += res.score;
      stat.set(k, s);
    }
  }
  const variants = exam.onlineVariants === 'AB' ? (['A', 'B'] as const) : (['A'] as const);
  const questions: ExamReportQuestion[] = [];
  for (const v of variants) {
    for (const slot of exam.paper[v]) {
      if (!slot.itemId) continue;
      const s = stat.get(`${v}|${slot.id}|${slot.itemId}`);
      questions.push({ slotId: slot.id, no: slot.no, variant: v, itemId: slot.itemId, rowId: slot.rowId, level: slot.level, qtype: slot.qtype, n: s?.n ?? 0, p: s?.n ? Math.round((s.sum / s.n) * 100) / 100 : null });
    }
  }
  const cells: ExamReportCell[] = [];
  for (const row of exam.rows) {
    for (const level of EXAM_LEVELS) {
      const qs = questions.filter((q) => q.rowId === row.id && q.level === level);
      if (!qs.length) continue;
      const n = qs.reduce((a, q) => a + q.n, 0);
      const sum = qs.reduce((a, q) => a + (q.p ?? 0) * q.n, 0);
      cells.push({ rowId: row.id, rowLabel: row.label, level, n, p: n ? Math.round((sum / n) * 100) / 100 : null });
    }
  }
  return {
    exam,
    students: rows,
    ...(others.length ? { others } : {}),
    submitted: submittedRows.length,
    inProgress: rows.filter((r) => r.attempt?.status === 'in-progress').length,
    notStarted: rows.filter((r) => !r.attempt).length,
    distribution,
    ...(essayPending ? { essayPending } : {}),
    mean,
    questions,
    cells,
  };
}

/** Bảng CSV kết quả: STT, mã HS, họ tên, đề, điểm, điểm thang 10, gợi ý mức, đúng/tổng, trạng thái, ghi chú. */
export function examReportRows(r: ExamReport): Cell[][] {
  const head: Cell[] = ['STT', 'Mã HS', 'Họ và tên', 'Đề', 'Điểm', 'Điểm KTĐK (thang 10)', 'Gợi ý mức', 'Số câu đúng', 'Trạng thái', 'Ghi chú (không trừ điểm)'];
  const body = r.students.map((s, i): Cell[] => {
    const a = s.attempt;
    const st = !a ? 'Chưa làm' : a.status === 'submitted' ? `${a.autoSubmitted ? 'Hết giờ, tự nộp' : 'Đã nộp'}${a.essayPending ? ' – chờ chấm tự luận' : ''}` : s.overdue ? 'Quá giờ, chưa nộp' : 'Đang làm';
    const correct = a?.results ? `${a.results.filter((x) => x.correct).length}/${a.results.length}` : '';
    return [i + 1, s.student.username ?? s.student.id, s.student.name, a?.variant ?? '', a?.status === 'submitted' ? a.score : '', a?.score10 ?? '', s.level ?? '', correct, st, (s.integrity?.lines ?? []).join('; ')];
  });
  return [head, ...body];
}

export function examReportCsv(r: ExamReport): string {
  return toCsv(examReportRows(r));
}

/** Nhãn ô: "Phân số · Mức 3". */
export function cellLabel(c: Pick<ExamReportCell, 'rowLabel' | 'level'>): string {
  return `${c.rowLabel} · ${EXAM_LEVEL_LABEL[c.level]}`;
}

/** Trạng thái đề cho thẻ trên trang Hôm nay. */
export function studentCard(exam: Exam, attempts: ExamAttempt[], studentId: string, now: Date = new Date()): ExamStudentCard {
  const mine = attempts.filter((a) => a.examId === exam.id && a.studentId === studentId);
  const last = latestAttempts(mine).get(studentId);
  const t = now.getTime();
  const open = Date.parse(exam.openAt) <= t && t < Date.parse(exam.closeAt);
  let state: ExamStudentCard['state'];
  if (last?.status === 'in-progress' && Date.parse(last.deadlineAt) > t) state = 'in-progress';
  else if (last && (last.status === 'submitted' || Date.parse(last.deadlineAt) <= t)) state = 'submitted';
  else state = t < Date.parse(exam.openAt) ? 'upcoming' : open ? 'open' : 'closed';
  const canRetake = !!last && last.status === 'submitted' && !!last.retakeAllowed && open;
  return {
    examId: exam.id,
    title: exam.title,
    subject: exam.subject,
    durationMin: exam.durationMin,
    openAt: exam.openAt,
    closeAt: exam.closeAt,
    questions: exam.paper.A.filter((s) => s.itemId).length + (exam.essays?.length ?? 0),
    state: canRetake ? 'open' : state,
    resultReady: state === 'submitted' && !canRetake && (exam.resultsPolicy === 'immediate' || !!exam.releasedAt),
    canRetake,
    ...(exam.guard?.on ? { guard: exam.guard } : {}),
  };
}

/** Hạn nộp của một lần làm: min(bắt đầu + thời gian, giờ đóng đề). */
export function attemptDeadline(startedAt: Date, durationMin: number, closeAt: string): string {
  return new Date(Math.min(startedAt.getTime() + durationMin * 60_000, Date.parse(closeAt))).toISOString();
}
