import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Grade, QPackInput, QPackItemGrade, QPackService, SubjectId } from '@openedu/contracts';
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
