/**
 * Hồ sơ học sinh › Bài làm & kết quả — bản Supabase: một RPC v2.student_results (SQL 33) cho cả ba phần
 * (gói câu hỏi / đọc hiểu, đề kiểm tra, ôn thi). Ba dịch vụ gọi chung một lần (nhớ 5 giây theo em).
 */
import { READING_SKILLS, type ReadingSkill, type StudentExamResult, type StudentOnThiResult, type StudentPackResult, type StudentResults } from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';

type Row = Record<string, unknown>;
const TTL_MS = 5_000;
const cache = new Map<string, { at: number; p: Promise<StudentResults> }>();
const num = (v: unknown): number | undefined => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function pack(r: Row): StudentPackResult {
  return {
    assignmentId: String(r.assignmentId), title: String(r.title ?? ''), subject: r.subject as StudentPackResult['subject'],
    ...(r.reading ? { reading: true } : {}), questions: num(r.questions) ?? 0,
    ...(str(r.openAt) ? { openAt: str(r.openAt) } : {}), ...(str(r.dueAt) ? { dueAt: str(r.dueAt) } : {}),
    attempts: num(r.attempts) ?? 0,
    ...(num(r.best) !== undefined ? { best: num(r.best) } : {}), ...(num(r.last) !== undefined ? { last: num(r.last) } : {}),
    ...(str(r.lastAt) ? { lastAt: str(r.lastAt) } : {}), ...(num(r.pending) ? { pending: num(r.pending) } : {}), ...(num(r.gradedNo) ? { gradedNo: num(r.gradedNo) } : {}),
    ...(r.inProgress ? { inProgress: true } : {}),
  };
}
function exam(r: Row): StudentExamResult {
  const st = r.status === 'da-nop' || r.status === 'dang-lam' ? r.status : 'chua-lam';
  return {
    examId: String(r.examId), title: String(r.title ?? ''), subject: r.subject as StudentExamResult['subject'],
    ...(str(r.termId) ? { termId: r.termId as StudentExamResult['termId'] } : {}), status: st,
    ...(num(r.attemptNo) !== undefined ? { attemptNo: num(r.attemptNo) } : {}),
    ...(num(r.score) !== undefined ? { score: num(r.score) } : {}), ...(num(r.maxScore) !== undefined ? { maxScore: num(r.maxScore) } : {}),
    ...(num(r.score10) !== undefined ? { score10: num(r.score10) } : {}), ...(r.essayPending ? { essayPending: true } : {}),
    ...(str(r.submittedAt) ? { submittedAt: str(r.submittedAt) } : {}), ...(str(r.openAt) ? { openAt: str(r.openAt) } : {}),
    ...(str(r.closeAt) ? { closeAt: str(r.closeAt) } : {}),
  };
}
function onthi(r: Row): StudentOnThiResult {
  return {
    setId: String(r.setId), title: String(r.title ?? ''), style: r.style === 'vio' ? 'vio' : 'tn',
    ...(str(r.assignmentId) ? { assignmentId: str(r.assignmentId) } : {}),
    attempts: num(r.attempts) ?? 0, best: num(r.best) ?? 0, maxScore: num(r.maxScore) ?? 0, ...(str(r.lastAt) ? { lastAt: str(r.lastAt) } : {}),
  };
}

/** Chuyển kết quả RPC sang kiểu chung (dùng cả trong kiểm thử). */
export function fromStudentResultsJson(d: Row | null): StudentResults {
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Row[]) : []);
  const skills = arr(d?.skills).filter((x) => READING_SKILLS.includes(x.skill as ReadingSkill))
    .map((x) => ({ skill: x.skill as ReadingSkill, total: Number(x.total ?? 0) || 0, score: Number(x.score ?? 0) || 0 }));
  return { packs: arr(d?.packs).map(pack), exams: arr(d?.exams).map(exam), onthi: arr(d?.onthi).map(onthi), ...(skills.length ? { skills } : {}) };
}

export function fetchStudentResults(studentId: string): Promise<StudentResults> {
  const hit = cache.get(studentId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.p;
  const p = (async () => {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.rpc('student_results', { p_student: studentId });
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === 'PGRST202' || code === '42883') {
        throw Object.assign(new Error('Phần "Bài làm & kết quả" cần chạy SQL 33 (33_doc-hieu-cham-tay.sql) trong Supabase.'), { friendly: true });
      }
      const m = (error as { message?: string }).message;
      throw Object.assign(new Error(m && /[à-ỹ]/i.test(m) ? m : 'Chưa tải được bài làm của em.'), { friendly: true });
    }
    return fromStudentResultsJson(data as Row);
  })();
  cache.set(studentId, { at: Date.now(), p });
  p.catch(() => cache.delete(studentId));
  return p;
}

/** Xoá bộ nhớ tạm (sau khi thầy/cô chấm). */
export function forgetStudentResults(studentId?: string): void {
  if (studentId) cache.delete(studentId);
  else cache.clear();
}
