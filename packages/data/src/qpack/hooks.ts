import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Grade, QPackInput, QPackItemGrade, QPackService, SubjectId } from '@openedu/contracts';
import { qpackRedoAfterDue } from '../assignReport';
import { useDataSource } from '../react';
import { getQPackService } from './service';

export const qpackKeys = {
  all: ['qpack'] as const,
  list: (f?: { subject?: SubjectId; grade?: Grade }) => ['qpack', 'list', f ?? {}] as const,
  one: (id?: string) => ['qpack', 'one', id] as const,
  report: (asg?: string) => ['qpack', 'report', asg] as const,
  attempts: (asg?: string, student?: string) => ['qpack', 'attempts', asg, student] as const,
  state: (asg?: string) => ['qpack', 'state', asg] as const,
  result: (attempt?: string) => ['qpack', 'result', attempt] as const,
};

export function useQPackService(): QPackService {
  return getQPackService(useDataSource());
}

/* Thầy/cô */
export function useQPacks(filter?: { subject?: SubjectId; grade?: Grade }) {
  const s = useQPackService();
  return useQuery({ queryKey: qpackKeys.list(filter), queryFn: () => s.list(filter) });
}
export function useQPack(id?: string) {
  const s = useQPackService();
  return useQuery({ queryKey: qpackKeys.one(id), queryFn: () => s.get(id as string), enabled: !!id });
}
export function useSaveQPack() {
  const s = useQPackService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (x: QPackInput) => s.save(x), onSuccess: () => qc.invalidateQueries({ queryKey: qpackKeys.all }) });
}
export function useDeleteQPack() {
  const s = useQPackService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => s.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: qpackKeys.all }) });
}
/** Báo cáo một bài giao. live: tự làm mới mỗi 30 giây (trang theo dõi). */
export function useQPackReport(assignmentId?: string, opts: { live?: boolean } = {}) {
  const s = useQPackService();
  return useQuery({
    queryKey: qpackKeys.report(assignmentId), queryFn: () => s.report(assignmentId as string), enabled: !!assignmentId,
    ...(opts.live ? { refetchInterval: 30_000 } : { staleTime: 30_000 }),
  });
}
/**
 * Báo cáo nhiều bài giao một lúc (trang Giao bài & kết quả), dùng chung bộ nhớ đệm với trang theo dõi.
 * `firstAt`: lúc nộp lần đầu của các em làm lại sau hạn, để biết em có nộp muộn không.
 */
export function useQPackReports(ids: string[]) {
  const s = useQPackService();
  const reps = useQueries({ queries: ids.map((id) => ({ queryKey: qpackKeys.report(id), queryFn: () => s.report(id), staleTime: 30_000 })) });
  const redo = reps.flatMap((q) => (q.data ? qpackRedoAfterDue(q.data).map((student) => ({ id: q.data.assignmentId, student })) : []));
  const runs = useQueries({ queries: redo.map((x) => ({ queryKey: qpackKeys.attempts(x.id, x.student), queryFn: () => s.studentAttempts(x.id, x.student), staleTime: 30_000 })) });
  const firstAt: Record<string, Record<string, string>> = {};
  const wait = new Set<string>();
  redo.forEach((x, i) => {
    const list = runs[i]?.data;
    if (!list) { wait.add(x.id); return; }
    const at = list.map((t) => t.submittedAt).sort()[0];
    if (at) (firstAt[x.id] ??= {})[x.student] = at;
  });
  const all = [...reps, ...runs];
  return {
    /** Chỉ có bài đã đủ dữ liệu. */
    data: Object.fromEntries(reps.flatMap((q) => (q.data && !wait.has(q.data.assignmentId) ? [[q.data.assignmentId, { report: q.data, firstAt: firstAt[q.data.assignmentId] ?? {} }]] : []))),
    error: all.find((q) => q.error)?.error ?? null,
    refetch: () => Promise.all(all.filter((q) => q.error).map((q) => q.refetch())),
  };
}
export function useQPackStudentAttempts(assignmentId?: string, studentId?: string) {
  const s = useQPackService();
  return useQuery({ queryKey: qpackKeys.attempts(assignmentId, studentId), queryFn: () => s.studentAttempts(assignmentId as string, studentId as string), enabled: !!assignmentId && !!studentId });
}
export function useGrantQPack() {
  const s = useQPackService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { assignmentId: string; studentId: string; add?: number }) => s.grant(x.assignmentId, x.studentId, x.add ?? 1),
    onSuccess: (_d, x) => qc.invalidateQueries({ queryKey: qpackKeys.report(x.assignmentId) }),
  });
}

/** Thầy/cô chấm câu viết / sửa kết quả máy chấm của một lần làm. */
export function useGradeQPackItems() {
  const s = useQPackService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { attemptId: string; assignmentId: string; grades: Record<string, QPackItemGrade> }) => s.gradeItems(x.attemptId, x.grades),
    onSuccess: (r, x) => {
      qc.setQueryData(qpackKeys.result(x.attemptId), r);
      void qc.invalidateQueries({ queryKey: qpackKeys.report(x.assignmentId) });
      void qc.invalidateQueries({ queryKey: ['qpack', 'attempts', x.assignmentId] });
      void qc.invalidateQueries({ queryKey: ['student-results'] });
    },
  });
}

/* Học sinh */
export function useQPackState(assignmentId?: string) {
  const s = useQPackService();
  return useQuery({ queryKey: qpackKeys.state(assignmentId), queryFn: () => s.state(assignmentId as string), enabled: !!assignmentId });
}
export function useQPackResult(attemptId?: string) {
  const s = useQPackService();
  return useQuery({ queryKey: qpackKeys.result(attemptId), queryFn: () => s.result(attemptId as string), enabled: !!attemptId });
}
