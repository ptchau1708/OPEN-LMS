import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Grade, ItemType, OnThiAssignmentInput, OnThiService, OnThiSetInput, OnThiStyle } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getOnThiService } from './service';

export function useOnThiService(): OnThiService {
  return getOnThiService(useDataSource());
}

export const onThiKeys = {
  all: ['onthi'] as const,
  sets: (f?: { style?: OnThiStyle; grade?: Grade }) => ['onthi', 'sets', f ?? {}] as const,
  report: (id?: string) => ['onthi', 'report', id] as const,
  cards: (style: OnThiStyle) => ['onthi', 'cards', style] as const,
  board: (id?: string) => ['onthi', 'board', id] as const,
  result: (id?: string) => ['onthi', 'result', id] as const,
  types: (style: OnThiStyle) => ['onthi', 'types', style] as const,
  assignments: (f?: { style?: OnThiStyle; grade?: Grade }) => ['onthi', 'assignments', f ?? {}] as const,
  assignReport: (id?: string) => ['onthi', 'assign-report', id] as const,
  studentAttempts: (id?: string, studentId?: string) => ['onthi', 'student-attempts', id, studentId] as const,
  mine: ['onthi', 'mine'] as const,
};

/* Thầy/cô */
export function useOnThiSets(filter?: { style?: OnThiStyle; grade?: Grade }) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.sets(filter), queryFn: () => s.listSets(filter) });
}
export function useSaveOnThiSet() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (x: OnThiSetInput) => s.saveSet(x), onSuccess: () => qc.invalidateQueries({ queryKey: onThiKeys.all }) });
}
export function useDeleteOnThiSet() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => s.deleteSet(id), onSuccess: () => qc.invalidateQueries({ queryKey: onThiKeys.all }) });
}
export function useOnThiReport(id?: string) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.report(id), queryFn: () => s.report(id as string), enabled: !!id, refetchInterval: 30_000 });
}

/* Thầy/cô — giao bài */
export function useOnThiAssignments(filter?: { style?: OnThiStyle; grade?: Grade }) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.assignments(filter), queryFn: () => s.listAssignments(filter) });
}
export function useSaveOnThiAssignment() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (x: OnThiAssignmentInput) => s.saveAssignment(x), onSuccess: () => qc.invalidateQueries({ queryKey: onThiKeys.all }) });
}
export function useDeleteOnThiAssignment() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => s.deleteAssignment(id), onSuccess: () => qc.invalidateQueries({ queryKey: onThiKeys.all }) });
}
export function useOnThiAssignReport(id?: string) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.assignReport(id), queryFn: () => s.assignmentReport(id as string), enabled: !!id, refetchInterval: 30_000 });
}
export function useGrantOnThiAttempts() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { assignmentId: string; studentId: string; add?: number }) => s.grantAttempts(x.assignmentId, x.studentId, x.add ?? 1),
    onSuccess: (_d, x) => qc.invalidateQueries({ queryKey: onThiKeys.assignReport(x.assignmentId) }),
  });
}
/** Cho nhiều em làm thêm cùng lúc (mỗi em +add lượt mỗi vòng). */
export function useGrantOnThiAttemptsMany() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { assignmentId: string; studentIds: string[]; add?: number }) => {
      for (const id of x.studentIds) await s.grantAttempts(x.assignmentId, id, x.add ?? 1);
      return x.studentIds.length;
    },
    onSettled: (_d, _e, x) => qc.invalidateQueries({ queryKey: onThiKeys.assignReport(x.assignmentId) }),
  });
}
export function useExtendOnThiDue() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { assignmentId: string; studentIds: string[]; dueAt: string | null }) => s.extendDue(x.assignmentId, x.studentIds, x.dueAt),
    onSuccess: (_d, x) => qc.invalidateQueries({ queryKey: onThiKeys.assignReport(x.assignmentId) }),
  });
}
export function useRemindOnThi() {
  const s = useOnThiService();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (x: { assignmentId: string; studentIds?: string[] }) => s.remind(x.assignmentId, x.studentIds),
    onSuccess: (_d, x) => qc.invalidateQueries({ queryKey: onThiKeys.assignReport(x.assignmentId) }),
  });
}
export function useOnThiStudentAttempts(assignmentId?: string, studentId?: string) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.studentAttempts(assignmentId, studentId), queryFn: () => s.studentAttempts(assignmentId as string, studentId as string), enabled: !!assignmentId && !!studentId });
}

/* Học sinh */
export function useMyOnThiAssignments(enabled = true) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.mine, queryFn: () => s.myAssignments(), enabled });
}
export function useOnThiCards(style: OnThiStyle, enabled = true) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.cards(style), queryFn: () => s.myCards(style), enabled });
}
export function useOnThiBoard(id?: string, enabled = true) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.board(id), queryFn: () => s.board(id as string), enabled: !!id && enabled });
}
export function useOnThiResult(attemptId?: string) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.result(attemptId), queryFn: () => s.result(attemptId as string), enabled: !!attemptId, staleTime: Infinity });
}
export function useOnThiPracticeTypes(style: OnThiStyle) {
  const s = useOnThiService();
  return useQuery({ queryKey: onThiKeys.types(style), queryFn: () => s.practiceTypes(style) });
}
export function usePracticeItems(style: OnThiStyle, type?: ItemType) {
  const s = useOnThiService();
  return useQuery({ queryKey: ['onthi', 'practice', style, type], queryFn: () => s.practiceItems(style, type as ItemType), enabled: !!type, staleTime: Infinity, gcTime: 0 });
}
