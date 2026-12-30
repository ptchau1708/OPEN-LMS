/**
 * Quản lí ngân hàng đề (thuần): tìm, lọc theo môn / lớp / kì / năm học / trạng thái; nhân bản đề cho lớp khác.
 * docs/PHASE6_EXAM.md §10
 */
import { schoolYearOf, type Exam, type SubjectId, type Tt27TermId } from '@openedu/contracts';

export type ExamState = 'draft' | 'upcoming' | 'open' | 'closed' | 'withdrawn';
export const EXAM_STATE_LABEL: Record<ExamState, string> = { draft: 'Nháp', upcoming: 'Sắp mở', open: 'Đang mở', closed: 'Đã đóng', withdrawn: 'Đã rút' };

export function examState(e: Pick<Exam, 'status' | 'openAt' | 'closeAt' | 'withdrawnAt'>, now = Date.now()): ExamState {
  if (e.withdrawnAt) return 'withdrawn';
  if (e.status === 'draft') return 'draft';
  if (now < Date.parse(e.openAt)) return 'upcoming';
  return now < Date.parse(e.closeAt) ? 'open' : 'closed';
}

/** Năm học của đề (theo giờ mở đề), vd "2026-2027". */
export const examSchoolYear = (e: Pick<Exam, 'openAt'>) => schoolYearOf(new Date(e.openAt));

export interface ExamListFilter {
  q?: string;
  subject?: SubjectId | '';
  classId?: string;
  termId?: Tt27TermId | '';
  /** 'none' = đề chưa gắn kì. */
  year?: string;
  state?: ExamState | '';
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export function filterExams<T extends Exam>(list: T[], f: ExamListFilter, now = Date.now()): T[] {
  const q = f.q?.trim() ? fold(f.q.trim()) : '';
  return list.filter((e) =>
    (!q || fold(e.title).includes(q)) &&
    (!f.subject || e.subject === f.subject) &&
    (!f.classId || e.classId === f.classId) &&
    (!f.termId || e.termId === f.termId) &&
    (!f.year || examSchoolYear(e) === f.year) &&
    (!f.state || examState(e, now) === f.state),
  );
}

/** Giá trị có trong danh sách (để dựng ô lọc). Năm học mới nhất trước. */
export function examFacets(list: Exam[]): { subjects: SubjectId[]; classIds: string[]; terms: Tt27TermId[]; years: string[] } {
  const u = <T,>(xs: T[]) => [...new Set(xs)];
  const order: Tt27TermId[] = ['GK1', 'CK1', 'GK2', 'CN'];
  return {
    subjects: u(list.map((e) => e.subject)),
    classIds: u(list.map((e) => e.classId)),
    terms: order.filter((t) => list.some((e) => e.termId === t)),
    years: u(list.map(examSchoolYear)).sort().reverse(),
  };
}

export interface CopyOptions {
  title?: string;
  /** Giữ giờ mở / đóng của đề gốc, hoặc đặt giờ mới. */
  openAt?: string;
  closeAt?: string;
  status: Exam['status'];
}

/** Bản sao của đề cho một lớp: id mới (để trống), bỏ danh sách HS riêng, chưa công bố điểm, ghi nguồn. */
export function copyExamFor(src: Exam, classId: string, o: CopyOptions): Exam {
  const { id: _id, createdAt: _c, updatedAt: _u, createdBy: _b, studentIds: _s, withdrawnAt: _w, ...rest } = src;
  void _w; void _id; void _c; void _u; void _b; void _s;
  return {
    ...rest,
    id: '',
    classId,
    title: (o.title ?? src.title).trim() || src.title,
    openAt: o.openAt ?? src.openAt,
    closeAt: o.closeAt ?? src.closeAt,
    status: o.status,
    releasedAt: null,
    setup: { ...src.setup, copyOf: src.setup?.copyOf ?? src.id },
  };
}
