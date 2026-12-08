import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FluencyGrade, FluencyInput, ReadingNoteInput, ReadingPracticeService } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getReadingService } from './service';

export const readingKeys = {
  all: ['reading'] as const,
  mine: (passageId?: string) => ['reading', 'mine', passageId] as const,
  note: (passageId?: string, assignmentId?: string) => ['reading', 'note', passageId, assignmentId ?? ''] as const,
  report: (assignmentId?: string) => ['reading', 'report', assignmentId] as const,
  student: (studentId?: string) => ['reading', 'student', studentId] as const,
};

export function useReadingService(): ReadingPracticeService {
  return getReadingService(useDataSource());
}
/** Các lần đọc to của em với bài đọc. */
export function useMyReads(passageId?: string, enabled = true) {
  const s = useReadingService();
  return useQuery({ queryKey: readingKeys.mine(passageId), queryFn: () => s.myReads(passageId as string), enabled: !!passageId && enabled });
}
export function useSaveRead() {
  const s = useReadingService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (i: FluencyInput) => s.saveRead(i), onSuccess: (r) => qc.invalidateQueries({ queryKey: readingKeys.mine(r.passageId) }) });
}
export function useMyNote(passageId?: string, assignmentId?: string, enabled = true) {
  const s = useReadingService();
  return useQuery({ queryKey: readingKeys.note(passageId, assignmentId), queryFn: () => s.myNote(passageId as string, assignmentId), enabled: !!passageId && enabled });
}
export function useSaveNote() {
  const s = useReadingService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (n: ReadingNoteInput) => s.saveNote(n), onSuccess: (n) => qc.setQueryData(readingKeys.note(n.passageId, n.assignmentId), n) });
}
/** Thầy/cô: đọc to + ghi chép của bài giao. */
export function useReadingReport(assignmentId?: string, enabled = true) {
  const s = useReadingService();
  return useQuery({ queryKey: readingKeys.report(assignmentId), queryFn: () => s.report(assignmentId as string), enabled: !!assignmentId && enabled });
}
export function useGradeRead() {
  const s = useReadingService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (a: { id: string; grade: FluencyGrade }) => s.gradeRead(a.id, a.grade), onSuccess: () => qc.invalidateQueries({ queryKey: readingKeys.all }) });
}
export function useForgetAudio() {
  const s = useReadingService();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => s.forgetAudio(id), onSuccess: () => qc.invalidateQueries({ queryKey: readingKeys.all }) });
}
/** Hồ sơ học sinh: các lần đọc to gần đây. */
export function useStudentReads(studentId?: string) {
  const s = useReadingService();
  return useQuery({ queryKey: readingKeys.student(studentId), queryFn: () => s.studentReads(studentId as string), enabled: !!studentId });
}
export function useUploadModelAudio() {
  const s = useReadingService();
  return useMutation({ mutationFn: (b: Blob) => s.uploadModelAudio(b) });
}
