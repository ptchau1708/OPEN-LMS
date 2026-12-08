import { useQuery } from '@tanstack/react-query';
import type { DataSource, StudentResults } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getExamService } from '../exam/service';
import { getOnThiService } from '../onthi/service';
import { getReadingService } from '../reading/service';
import { getQPackService } from '../qpack/service';

export const studentResultsKey = (studentId?: string) => ['student-results', studentId] as const;

/** Hồ sơ học sinh › Bài làm & kết quả: gói câu hỏi / đọc hiểu, đề kiểm tra, ôn thi của một em (thầy/cô). */
export async function getStudentResults(ds: DataSource, studentId: string): Promise<StudentResults> {
  const [packs, exams, onthi, skills] = await Promise.all([
    getQPackService(ds).studentHistory(studentId),
    getExamService(ds).studentHistory(studentId),
    getOnThiService(ds).studentHistory(studentId),
    getQPackService(ds).readingSkills(studentId).catch(() => []),
  ]);
  const fluency = await getReadingService(ds).studentReads(studentId).catch(() => []);
  return { packs, exams, onthi, ...(skills.length ? { skills } : {}), ...(fluency.length ? { fluency } : {}) };
}

export function useStudentResults(studentId?: string) {
  const ds = useDataSource();
  return useQuery({
    queryKey: studentResultsKey(studentId),
    queryFn: () => getStudentResults(ds, studentId as string),
    enabled: !!studentId,
    staleTime: 30_000,
    retry: false,
  });
}
