/**
 * Danh sách "Bài đã giao" chung cho mọi loại bài và bảng điểm của lớp (hàm thuần). Trang Giao bài & kết quả dùng. docs/BAO_CAO_BAI_GIAO.md
 */
import type { Assignment, Profile, SubjectId } from '@openedu/contracts';
import { periodRange, type AssignmentReport, type StudentResult } from './assignReport';
import { OTHER_LABEL, type OtherKind } from './otherReport';

export type GivenKind = Assignment['targetType'] | OtherKind;
export const GIVEN_LABEL: Record<GivenKind, string> = { lesson: 'Bài giảng', qpack: 'Gói câu hỏi', package: 'Gói HTML5', practice: 'Luyện tập', ...OTHER_LABEL };

export interface GivenItem {
  a: Assignment;
  kind: GivenKind;
  subject?: SubjectId;
  /** Chữ tìm thêm ngoài tên bài: tên bài giảng gốc, mạch kiến thức, nhãn hộp nộp bài… */
  words?: string;
}

/* ------------------------------ tình trạng ------------------------------ */
export type GivenState = 'dang' | 'hen' | 'het' | 'rut';
export const GIVEN_STATE_LABEL: Record<GivenState, string> = { dang: 'Đang giao', hen: 'Hẹn giờ', het: 'Đã hết hạn', rut: 'Đã rút' };
export function givenState(a: Pick<Assignment, 'openAt' | 'dueAt' | 'withdrawnAt'>, now = Date.now()): GivenState {
  if (a.withdrawnAt) return 'rut';
  if (Date.parse(a.openAt) > now) return 'hen';
  return a.dueAt && Date.parse(a.dueAt) < now ? 'het' : 'dang';
}

/* ------------------------------ tìm, lọc, xếp ------------------------------ */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
/** Tìm không cần dấu; gõ nhiều từ thì phải có đủ các từ. */
export function givenMatches(q: string, ...texts: (string | undefined)[]): boolean {
  const hay = fold(texts.filter(Boolean).join(' '));
  return fold(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

export type GivenSort = 'moi' | 'han' | 'ten';
export function sortGiven<T extends GivenItem>(rows: readonly T[], by: GivenSort): T[] {
  const due = (x: T) => (x.a.dueAt ? Date.parse(x.a.dueAt) : Infinity);
  return [...rows].sort((x, y) => (by === 'ten' ? x.a.title.localeCompare(y.a.title, 'vi', { numeric: true }) : by === 'han' ? due(x) - due(y) || 0 : 0) || Date.parse(y.a.openAt) - Date.parse(x.a.openAt) || x.a.title.localeCompare(y.a.title, 'vi'));
}

/** Chia danh sách theo lúc mở bài (giờ Việt Nam): hẹn giờ, tuần này, tuần trước, rồi từng tháng. Giữ thứ tự đang có trong mỗi nhóm. */
export function groupGiven<T extends GivenItem>(rows: readonly T[], now = Date.now()): { id: string; label: string; rows: T[] }[] {
  const week = Date.parse(periodRange('tuan', new Date(now)).from);
  const last = week - 7 * 86_400_000;
  const by = new Map<string, { id: string; label: string; at: number; rows: T[] }>();
  for (const r of rows) {
    const t = Date.parse(r.a.openAt);
    const m = periodRange('thang', new Date(t));
    const g = t > now ? { id: 'hen', label: 'Hẹn giờ mở', at: Infinity } : t >= week ? { id: 'tuan', label: 'Tuần này', at: week } : t >= last ? { id: 'truoc', label: 'Tuần trước', at: last } : { id: m.from, label: m.label, at: Date.parse(m.from) };
    (by.get(g.id) ?? by.set(g.id, { ...g, rows: [] }).get(g.id)!).rows.push(r);
  }
  const rank = (id: string, at: number) => (id === 'hen' ? Infinity : id === 'tuan' ? 9e15 : id === 'truoc' ? 8e15 : at);
  return [...by.values()].sort((x, y) => rank(y.id, y.at) - rank(x.id, x.at)).map(({ id, label, rows: r }) => ({ id, label, rows: r }));
}

/* ------------------------------ bảng điểm của lớp ------------------------------ */
export interface ScoreRow {
  id: string;
  name: string;
  /** Kết quả của em ở từng bài, cùng thứ tự với danh sách báo cáo; không có = em không được giao. */
  cells: (StudentResult | undefined)[];
  assigned: number;
  done: number;
  /** Số bài quá hạn chưa xong. */
  missing: number;
  /** Trung bình các bài có điểm (%). */
  avg: number | null;
}
export function scoreTable(reports: readonly AssignmentReport[], students: readonly Pick<Profile, 'id' | 'name'>[]): ScoreRow[] {
  const maps = reports.map((r) => new Map(r.students.map((s) => [s.studentId, s])));
  return students.map((s) => {
    const cells = maps.map((m) => m.get(s.id));
    const have = cells.filter((c): c is StudentResult => !!c);
    const nums = have.map((c) => c.percent).filter((n): n is number => n !== null);
    return {
      id: s.id, name: s.name, cells, assigned: have.length, done: have.filter((c) => c.status === 'hoan-thanh').length, missing: have.filter((c) => c.overdue).length,
      avg: nums.length ? Math.round(nums.reduce((x, y) => x + y, 0) / nums.length) : null,
    };
  });
}

export type ScoreSort = 'ten' | 'thap' | 'thieu';
const lastName = (n: string) => n.trim().split(/\s+/).pop() ?? n;
export function sortScores(rows: readonly ScoreRow[], by: ScoreSort): ScoreRow[] {
  const name = (x: ScoreRow, y: ScoreRow) => lastName(x.name).localeCompare(lastName(y.name), 'vi') || x.name.localeCompare(y.name, 'vi');
  return [...rows].sort((x, y) => (by === 'thap' ? (x.avg ?? 101) - (y.avg ?? 101) : by === 'thieu' ? y.missing - x.missing || (y.assigned - y.done) - (x.assigned - x.done) : 0) || name(x, y));
}

/** Số liệu chung của các bài trong đợt. `donePercent`: số lượt đã xong trên số lượt được giao. */
export function scoreSummary(reports: readonly AssignmentReport[]): { count: number; assigned: number; done: number; donePercent: number | null; avg: number | null; pending: number; overdue: number } {
  const sum = (f: (r: AssignmentReport) => number) => reports.reduce((n, r) => n + f(r), 0);
  const assigned = sum((r) => r.summary.assigned);
  const done = sum((r) => r.summary.completed);
  const avgs = reports.map((r) => r.summary.avgPercent).filter((x): x is number => x !== null);
  return {
    count: reports.length, assigned, done, donePercent: assigned ? Math.round((done / assigned) * 100) : null,
    avg: avgs.length ? Math.round(avgs.reduce((x, y) => x + y, 0) / avgs.length) : null, pending: sum((r) => r.summary.pending ?? 0), overdue: sum((r) => r.summary.overdue),
  };
}
