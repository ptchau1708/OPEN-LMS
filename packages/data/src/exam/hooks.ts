import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Exam, ExamFilter, ExamMatrix, ExamReport, ExamService } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getExamService } from './service';

export function useExamService(): ExamService {
  return getExamService(useDataSource());
}

export const examKeys = {
  matrices: ['exam', 'matrices'] as const,
  exams: (f?: ExamFilter) => ['exam', 'list', f ?? {}] as const,
  exam: (id?: string) => ['exam', 'one', id] as const,
  report: (id?: string) => ['exam', 'report', id] as const,
  mine: (u?: string) => ['exam', 'mine', u] as const,
  result: (id?: string) => ['exam', 'result', id] as const,
};

export function useExamMatrices() {
  const s = useExamService();
  return useQuery({ queryKey: examKeys.matrices, queryFn: () => s.listMatrices() });
}

export function useSaveMatrix() {
  const s = useExamService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (m: ExamMatrix) => s.saveMatrix(m), onSuccess: () => qc.invalidateQueries({ queryKey: examKeys.matrices }) });
}

export function useDeleteMatrix() {
  const s = useExamService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => s.deleteMatrix(id), onSuccess: () => qc.invalidateQueries({ queryKey: examKeys.matrices }) });
}

export function useExams(filter?: ExamFilter) {
  const s = useExamService();
  return useQuery({ queryKey: examKeys.exams(filter), queryFn: () => s.listExams(filter) });
}

export function useExam(id?: string) {
  const s = useExamService();
  return useQuery({ queryKey: examKeys.exam(id), queryFn: () => s.getExam(id as string), enabled: !!id });
}

export function useSaveExam() {
  const s = useExamService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (e: Exam) => s.saveExam(e), onSuccess: () => qc.invalidateQueries({ queryKey: ['exam'] }) });
}

export function useExamReport(id?: string) {
  const s = useExamService();
  // Đề đã đóng và không còn em nào đang làm thì thôi hỏi lại máy chủ.
  const live = (r?: ExamReport) => !r || r.inProgress > 0 || Date.parse(r.exam.closeAt) > Date.now();
  return useQuery({ queryKey: examKeys.report(id), queryFn: () => s.getReport(id as string), enabled: !!id, refetchInterval: (q) => (live(q.state.data) ? 20_000 : false) });
}

/** Thống kê dài hạn: tải mọi đề của lớp (của em) một lần, đổi đợt hay môn không phải tải lại. */
const needSql = (e: unknown) => (e as { code?: string } | null)?.code === 'need_sql';
const statsOpts = { staleTime: 60_000, retry: (n: number, e: unknown) => n < 1 && !needSql(e) };
export function useClassExamStats(classId?: string, enabled = true) {
  const s = useExamService();
  return useQuery({ queryKey: ['exam', 'stats', 'lop', classId], queryFn: () => s.classStats(classId as string), enabled: !!classId && enabled, ...statsOpts });
}
export function usePupilExamStats(studentId?: string) {
  const s = useExamService();
  return useQuery({ queryKey: ['exam', 'stats', 'em', studentId], queryFn: () => s.pupilStats(studentId as string), enabled: !!studentId, ...statsOpts });
}

export function useReleaseResults() {
  const s = useExamService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => s.releaseResults(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['exam'] }) });
}

export function useAllowRetake() {
  const s = useExamService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { examId: string; studentId: string }) => s.allowRetake(v.examId, v.studentId), onSuccess: () => qc.invalidateQueries({ queryKey: ['exam'] }) });
}

/** GV chấm phần tự luận dài của một bài làm — điểm cộng vào phần máy chấm. */
export function useGradeEssays() {
  const s = useExamService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { attemptId: string; grades: Record<string, { points: number; comment?: string }> }) => s.gradeEssays(v.attemptId, v.grades),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exam'] }),
  });
}

/** Đề của HS cho trang Hôm nay. */
export function useMyExams(studentId?: string) {
  const s = useExamService();
  return useQuery({ queryKey: examKeys.mine(studentId), queryFn: () => s.listMyExams(studentId as string), enabled: !!studentId, staleTime: 15_000 });
}

export function useMyExamResult(examId?: string) {
  const s = useExamService();
  return useQuery({ queryKey: examKeys.result(examId), queryFn: () => s.getMyResult(examId as string), enabled: !!examId });
}
