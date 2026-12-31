/** Tải tệp Excel điểm danh về máy (docs/DIEM_DANH.md). Tệp riêng để trang Điểm danh hằng ngày không phải tải mã Excel. */
import type { AttendanceRecord, Profile } from '@openedu/contracts';
import { bridge, csvFileName, type AttendancePeriod } from '@openedu/data';
import { vnToday } from '../../lib/assess';

export function downloadAttendance(i: { className: string; students: Profile[]; records: AttendanceRecord[]; kind: AttendancePeriod; range: { from: string; to: string; label: string }; template?: boolean }): void {
  const d = i.range.from;
  const when = i.kind === 'thang' ? `thang ${d.slice(5, 7)} ${d.slice(0, 4)}` : `tuan ${d.slice(8)} ${d.slice(5, 7)} ${d.slice(0, 4)}`;
  bridge.downloadBytes(csvFileName(`${i.template ? 'mau ' : ''}diem danh ${i.className} ${when}`, 'xlsx'), bridge.attendanceBook({
    className: i.className, label: i.range.label, students: i.students, records: i.records,
    ...(i.template ? { blankDays: bridge.schoolDaysOf(i.range.from, i.range.to, vnToday()) } : {}),
  }));
}
