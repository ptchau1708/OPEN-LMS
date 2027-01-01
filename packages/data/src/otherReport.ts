/**
 * Đề kiểm tra, bài ôn thi, bài viết, hộp nộp bài → cùng dạng với báo cáo bài giao (thuần), để xem chung một bảng và xuất chung tệp Excel.
 * Mỗi loại vẫn có trang kết quả riêng, xem kĩ ở đó (`other.link`). docs/BAO_CAO_BAI_GIAO.md
 */
import type { Assignment, DropBox, DropItem, DropRound, Exam, ExamReport, OnThiAssignment, OnThiAssignReport, SubmissionDetail, WorkTask } from '@openedu/contracts';
import { settledWork } from './workWaiting';
import { summarizeResults, type AssignmentReport, type StudentResult, type StudentStatus } from './assignReport';

export type OtherKind = 'exam' | 'onthi' | 'work' | 'drop';
export const OTHER_LABEL: Record<OtherKind, string> = { exam: 'Đề kiểm tra', onthi: 'Ôn thi', work: 'Bài viết', drop: 'Hộp nộp bài' };
export type OtherReport = AssignmentReport & { other: { kind: OtherKind; link: string } };

type Roster = { id: string; name: string }[];
const pct = (x: number, max: number) => (max > 0 ? Math.round((Math.max(0, Math.min(max, x)) / max) * 100) : null);

/** Một lần giao của các loại bài trên, đủ để đưa vào danh sách Bài đã giao (chưa cần tải kết quả). `link`: trang kết quả riêng. */
export interface OtherGiven { kind: OtherKind; link: string; assignment: Assignment }
const given = (kind: OtherKind, link: string, a: { id: string; title: string; classId: string; studentIds?: string[]; openAt: string; dueAt?: string | null; lock?: boolean; createdBy?: string | null; withdrawnAt?: string | null }): OtherGiven => ({
  kind, link,
  assignment: {
    id: `${kind}:${a.id}`, targetType: 'practice', targetId: a.id, title: a.title, classId: a.classId, studentIds: a.studentIds ?? [], openAt: a.openAt,
    ...(a.dueAt ? { dueAt: a.dueAt } : {}), latePolicy: a.lock ? 'lock' : 'allow', createdBy: a.createdBy ?? '', ...(a.withdrawnAt ? { withdrawnAt: a.withdrawnAt } : {}),
  },
});
export const examGiven = (e: Exam): OtherGiven => given('exam', `/de-kiem-tra/${encodeURIComponent(e.id)}/ket-qua`, { ...e, dueAt: e.closeAt, lock: true, createdBy: null });
export const onThiGiven = (a: OnThiAssignment, classId: string): OtherGiven =>
  given('onthi', `/on-thi/giao/${encodeURIComponent(a.id)}`, { ...a, classId, studentIds: a.targets.find((t) => t.classId === classId)?.studentIds ?? [], lock: a.latePolicy === 'lock' });
export const workGiven = (t: WorkTask, now = Date.now()): OtherGiven =>
  given('work', `/bai-nop?xem=bai&bai=${encodeURIComponent(t.id)}&lop=${encodeURIComponent(t.classId)}`, { ...t, openAt: t.createdAt ?? t.dueAt ?? new Date(now).toISOString() });
export const dropGiven = (box: DropBox, round: DropRound): OtherGiven => given('drop', `/nop-bai/${encodeURIComponent(box.id)}`, {
  id: round.id, title: box.rounds.length > 1 ? `${box.title}, ${round.name || `đợt ${round.no}`}` : box.title, classId: box.classId, studentIds: round.studentIds, openAt: round.opensAt, dueAt: round.closesAt, lock: true,
  createdBy: box.createdBy,
  // Hộp chỉ rút cả hộp, không rút riêng từng đợt; máy chủ không ghi giờ rút nên lấy giờ đóng của đợt.
  ...(box.archived ? { withdrawnAt: round.closesAt } : {}),
});

function make(g: OtherGiven, students: StudentResult[]): OtherReport {
  return { assignment: g.assignment, total: 0, students, questions: [], summary: summarizeResults(students), other: { kind: g.kind, link: g.link } };
}

function row(x: { studentId: string; name: string; status: StudentStatus; percent?: number | null; startedAt?: string; finishedAt?: string; due?: string | null; now: number; attempts?: number; pending?: number; canBeLate?: boolean }): StudentResult {
  const due = x.due ? Date.parse(x.due) : null;
  const done = x.status === 'hoan-thanh';
  return {
    studentId: x.studentId, name: x.name, status: x.status, answered: 0, total: 0, firstTry: 0, points: 0, percent: x.percent ?? null,
    ...(x.startedAt ? { startedAt: x.startedAt } : {}), ...(x.finishedAt ? { finishedAt: x.finishedAt } : {}),
    late: x.canBeLate !== false && done && !!x.finishedAt && due !== null && Date.parse(x.finishedAt) > due,
    overdue: !done && due !== null && x.now > due,
    ...(x.attempts ? { attempts: x.attempts } : {}), ...(x.pending ? { pending: x.pending } : {}),
  };
}

/** Đề kiểm tra: lần làm mới nhất; bài còn câu tự luận chưa chấm thì chưa có điểm. */
export function examOtherReport(r: ExamReport, now = Date.now()): OtherReport {
  const e = r.exam;
  return make(examGiven(e), r.students.map((s) => {
    const a = s.attempt;
    const done = a?.status === 'submitted';
    const wait = done && !!a?.essayPending;
    return row({
      studentId: s.student.id, name: s.student.name, status: done ? 'hoan-thanh' : a ? 'dang-lam' : 'chua-lam', now, due: e.closeAt, canBeLate: false,
      percent: done && !wait && typeof a?.score === 'number' && a.maxScore ? pct(a.score, a.maxScore) : null,
      ...(a ? { startedAt: a.startedAt, attempts: a.attemptNo } : {}), ...(done && a?.submittedAt ? { finishedAt: a.submittedAt } : {}), ...(wait ? { pending: 1 } : {}),
    });
  }));
}

/** Bài ôn thi: xong khi qua hết các vòng; điểm là trung bình điểm cao nhất của các vòng em đã làm. */
export function onThiOtherReport(r: OnThiAssignReport, classId: string, now = Date.now()): OtherReport {
  const a = r.assignment;
  return make(onThiGiven(a, classId), r.students.filter((s) => s.classId === classId).map((s) => {
    const tried = s.rounds.filter((x) => x.best);
    const vals = tried.map((x) => pct(x.best!.score, x.maxScore)).filter((x): x is number => x !== null);
    const done = s.total > 0 && s.done >= s.total;
    const last = tried.map((x) => x.best!.at).sort().pop();
    return row({
      studentId: s.studentId, name: s.name, status: done ? 'hoan-thanh' : tried.length || s.rounds.some((x) => x.attempts || x.inProgress) ? 'dang-lam' : 'chua-lam', now,
      due: s.dueExt ?? a.dueAt, percent: vals.length ? Math.round(vals.reduce((x, y) => x + y, 0) / vals.length) : null,
      attempts: s.rounds.reduce((n, x) => n + x.attempts, 0), ...(done && last ? { finishedAt: last } : {}),
    });
  }));
}

/** Bài viết: xong khi em đã nộp; chỉ có điểm khi thầy/cô đã duyệt. */
export function workOtherReport(t: WorkTask, subs: SubmissionDetail[], roster: Roster, now = Date.now()): OtherReport {
  const who = t.studentIds.length ? roster.filter((s) => t.studentIds.includes(s.id)) : roster;
  const mine = subs.filter((s) => s.taskId === t.id).sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  return make(workGiven(t, now), who.map((s) => {
    const list = mine.filter((x) => x.studentId === s.id);
    const newest = list[list.length - 1];
    // Bản mới nhất còn chờ mà thầy/cô đã duyệt bản khác của em thì tính theo bản đã duyệt.
    const last = newest && settledWork(list).has(newest.id) ? [...list].reverse().find((x) => x.status === 'approved') : newest;
    const back = last?.status === 'returned';
    const ok = last?.status === 'approved' && last.final;
    return row({
      studentId: s.id, name: s.name, status: !last ? 'chua-lam' : back ? 'dang-lam' : 'hoan-thanh', now, due: t.dueAt, attempts: list.length,
      percent: ok ? pct(last.final!.total, last.final!.max) : null, ...(last ? { finishedAt: list[0]!.createdAt } : {}), ...(last && !ok && !back ? { pending: 1 } : {}),
    });
  }));
}

/** Một đợt mở hộp nộp bài: chỉ biết em nào đã nộp, không có điểm. */
export function dropOtherReport(box: DropBox, round: DropRound, items: DropItem[], roster: Roster, now = Date.now()): OtherReport {
  const who = round.studentIds.length ? roster.filter((s) => round.studentIds.includes(s.id)) : roster;
  return make(dropGiven(box, round), who.map((s) => {
    const list = items.filter((x) => x.roundId === round.id && x.studentId === s.id).map((x) => x.sentAt).sort();
    return row({ studentId: s.id, name: s.name, status: list.length ? 'hoan-thanh' : 'chua-lam', now, due: round.closesAt, canBeLate: false, attempts: list.length, ...(list.length ? { finishedAt: list[0]! } : {}) });
  }));
}
