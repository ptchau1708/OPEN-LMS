/**
 * Thống kê điểm danh theo tuần, tháng (docs/DIEM_DANH.md) — THUẦN, demo và Supabase cùng dùng.
 * Mỗi buổi là một ngày đã bấm Lưu điểm danh. Em nào chưa có dòng điểm danh của buổi đó (vào lớp sau, chuyển đến)
 * thì buổi đó không tính cho em, không coi là có mặt.
 */
import type { AttendanceRecord, AttendanceStatus } from '@openedu/contracts';
import { periodRange } from './assignReport';
import { vnDayKey } from './mastery';

export type AttendancePeriod = 'tuan' | 'thang';

const DAY = 86_400_000;
/** Cộng trừ ngày trên chuỗi YYYY-MM-DD. */
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** 0 = Chủ nhật … 6 = thứ Bảy. */
export const dowOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();
export const DOW_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
/** Ngày có thật, viết YYYY-MM-DD (31/02 thì không). */
export const isRealDay = (day: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;

/** Tuần (thứ Hai → Chủ nhật) hoặc tháng chứa ngày `day`; from, to là ngày đầu, ngày cuối (tính cả hai). */
export function attendancePeriod(kind: AttendancePeriod, day: string): { from: string; to: string; label: string } {
  const r = periodRange(kind, new Date(`${day}T12:00:00+07:00`));
  return { from: vnDayKey(r.from), to: addDays(vnDayKey(r.to), -1), label: r.label };
}

export interface AttendanceTally {
  /** Có mặt đúng giờ (không gồm đi muộn). */
  present: number;
  late: number;
  excused: number;
  unexcused: number;
  /** Số buổi (lượt) có ghi điểm danh = present + late + excused + unexcused. */
  days: number;
  /** Đi học (đúng giờ + muộn) / số buổi, 0..1; null khi chưa có buổi nào. */
  rate: number | null;
}
const KEY: Record<AttendanceStatus, 'present' | 'late' | 'excused' | 'unexcused'> = { 'co-mat': 'present', muon: 'late', 'vang-co-phep': 'excused', 'vang-khong-phep': 'unexcused' };

export function attendanceTally(marks: Iterable<AttendanceStatus | undefined>): AttendanceTally {
  const t: AttendanceTally = { present: 0, late: 0, excused: 0, unexcused: 0, days: 0, rate: null };
  for (const m of marks) if (m && KEY[m]) { t[KEY[m]]++; t.days++; }
  if (t.days) t.rate = (t.present + t.late) / t.days;
  return t;
}
/** 0.9667 → "96,7%"; chỉ hiện 100% khi đúng là 100%. */
export function attendanceRateText(rate: number | null): string {
  if (rate === null) return '–';
  const v = Math.round(rate * 1000) / 10;
  return `${String(rate < 1 && v === 100 ? 99.9 : v).replace('.', ',')}%`;
}

export interface StudentAttendance extends AttendanceTally { studentId: string; name: string }
export interface ClassAttendance {
  /** Các ngày đã điểm danh, cũ trước. */
  dates: string[];
  /** Trạng thái của một em trong một ngày; không có = buổi đó chưa ghi cho em. */
  mark: (date: string, studentId: string) => AttendanceStatus | undefined;
  students: StudentAttendance[];
  byDate: Record<string, AttendanceTally>;
  /** Cộng cả lớp (tính theo lượt: 1 em × 1 buổi). */
  total: AttendanceTally;
  /** Số em có điểm danh trong đợt nhưng nay không còn trong lớp (không tính vào bảng). */
  left: number;
}

export function classAttendance(students: { id: string; name: string }[], records: AttendanceRecord[]): ClassAttendance {
  const ids = new Set(students.map((s) => s.id));
  const by = new Map(records.filter((r) => Object.keys(r.entries).some((id) => ids.has(id))).map((r) => [r.date, r.entries]));
  const dates = [...by.keys()].sort();
  const mark = (date: string, id: string) => by.get(date)?.[id];
  const left = new Set(records.flatMap((r) => Object.keys(r.entries)).filter((id) => !ids.has(id)));
  return {
    dates, mark,
    students: students.map((s) => ({ studentId: s.id, name: s.name, ...attendanceTally(dates.map((d) => mark(d, s.id))) })),
    byDate: Object.fromEntries(dates.map((d) => [d, attendanceTally(students.map((s) => mark(d, s.id)))])),
    total: attendanceTally(students.flatMap((s) => dates.map((d) => mark(d, s.id)))),
    left: left.size,
  };
}
