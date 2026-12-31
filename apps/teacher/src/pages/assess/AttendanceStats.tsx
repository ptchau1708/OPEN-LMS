/**
 * Thống kê điểm danh (/diem-danh?xem=thong-ke): theo tuần hoặc tháng, từng em có mặt, đi muộn, vắng bao nhiêu buổi,
 * tổng của lớp; bấm vào ngày thì mở buổi đó để sửa. Đợt đang xem nằm trên địa chỉ (?dot=, ?ngay=). docs/DIEM_DANH.md
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ATTENDANCE_LABEL, type AttendanceStatus, type ClassInfo, type Profile } from '@openedu/contracts';
import { addDays, attendancePeriod, attendanceRateText, classAttendance, DOW_SHORT, dowOf, useAttendance, type AttendancePeriod } from '@openedu/data';
import { Avatar, Btn, DateInput, Empty, ErrorNote, Loading, Seg } from '../../components/common';
import { vnToday } from '../../lib/assess';
import { cx } from '../../lib/format';
import '../assign/giao.css';

const CODE: Record<AttendanceStatus, string> = { 'co-mat': '·', muon: 'M', 'vang-co-phep': 'P', 'vang-khong-phep': 'K' };

export default function AttendanceStats({ cls, roster, day, kind, onKind, onDay, onOpenDay }: {
  cls: ClassInfo; roster: Profile[]; day: string; kind: AttendancePeriod;
  onKind: (k: AttendancePeriod) => void; onDay: (d: string) => void; onOpenDay: (d: string) => void;
}) {
  const today = vnToday();
  const range = useMemo(() => attendancePeriod(kind, day), [kind, day]);
  const q = useAttendance(cls.id, { from: range.from, to: range.to });
  const [sort, setSort] = useState<'lop' | 'vang'>('lop');
  const a = useMemo(() => classAttendance(roster, q.data ?? []), [roster, q.data]);
  const people = useMemo(() => new Map(roster.map((s) => [s.id, s])), [roster]);
  const rows = sort === 'lop' ? a.students : [...a.students].sort((x, y) => (y.excused + y.unexcused) - (x.excused + x.unexcused) || y.unexcused - x.unexcused || y.late - x.late);
  const t = a.total;

  return (
    <div className="tc-stack">
      <div className="tc-toolbar">
        <Seg label="Đợt" value={kind} onChange={onKind} options={[{ value: 'tuan', label: 'Tuần' }, { value: 'thang', label: 'Tháng' }]} />
        <span className="gb-step">
          <Btn size="sm" kind="ghost" className="gb-step__back" icon="chevron" aria-label={kind === 'tuan' ? 'Tuần trước' : 'Tháng trước'} onClick={() => onDay(addDays(range.from, -1))} data-testid="att-prev" />
          <strong data-testid="att-range">{range.label}</strong>
          <Btn size="sm" kind="ghost" icon="chevron" aria-label={kind === 'tuan' ? 'Tuần sau' : 'Tháng sau'} disabled={range.to >= today} onClick={() => onDay(addDays(range.to, 1))} data-testid="att-next" />
        </span>
        <span className="gb-date tc-attstat__jump"><DateInput className="tc-input" type="date" value={day} max={today} onChange={(e) => e.target.value && onDay(e.target.value)} aria-label="Ngày trong đợt" /></span>
      </div>
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.isLoading ? <Loading /> : !q.data ? null : !a.dates.length ? (
        <Empty icon="clock" title={`Chưa điểm danh buổi nào trong ${range.label.toLowerCase()}`}>Bấm mũi tên để xem {kind === 'tuan' ? 'tuần' : 'tháng'} khác, hoặc bấm Nhập Excel nếu đã ghi ở sổ khác.</Empty>
      ) : (
        <>
          <dl className="gb-sum" data-testid="att-sum">
            <div><dt>Đã điểm danh</dt><dd>{a.dates.length}<small>buổi</small></dd></div>
            <div><dt>Chuyên cần</dt><dd>{attendanceRateText(t.rate)}</dd></div>
            <div><dt>Có mặt</dt><dd>{t.present}<small>lượt</small></dd></div>
            <div><dt>Đi muộn</dt><dd>{t.late}<small>lượt</small></dd></div>
            <div><dt>Vắng có phép</dt><dd>{t.excused}<small>lượt</small></dd></div>
            <div className={cx(t.unexcused > 0 && 'is-warn')}><dt>Vắng không phép</dt><dd>{t.unexcused}<small>lượt</small></dd></div>
          </dl>
          <section className="tc-card tc-card--flush">
            <div className="gb-tablehead">
              <h2>Từng em, từng buổi</h2>
              <label className="tc-row tc-small">Xếp <select className="tc-input gb-sel" value={sort} onChange={(e) => setSort(e.target.value as 'lop' | 'vang')} aria-label="Xếp học sinh" data-testid="att-sort"><option value="lop">theo danh sách lớp</option><option value="vang">vắng nhiều trước</option></select></label>
            </div>
            <div className="gb-tablewrap" tabIndex={0} role="region" aria-label="Bảng điểm danh, kéo ngang để xem từng buổi">
              <table className="gb-table tc-attstat" data-testid="att-table">
                <thead><tr>
                  <th scope="col" className="gb-table__name">Học sinh</th>
                  <th scope="col">Có mặt</th><th scope="col">Đi muộn</th><th scope="col">Vắng có phép</th><th scope="col">Vắng không phép</th><th scope="col">Chuyên cần</th>
                  {a.dates.map((d) => <th key={d} scope="col" className="tc-attstat__day"><button type="button" onClick={() => onOpenDay(d)} title={`Mở buổi ${d.slice(8)}/${d.slice(5, 7)} để xem, sửa`} aria-label={`${DOW_SHORT[dowOf(d)]} ${d.slice(8)}/${d.slice(5, 7)}, mở buổi này`}><small>{DOW_SHORT[dowOf(d)]}</small>{kind === 'tuan' ? `${d.slice(8)}/${d.slice(5, 7)}` : d.slice(8)}</button></th>)}
                </tr></thead>
                <tbody>{rows.map((s) => {
                  const p = people.get(s.studentId);
                  return (
                    <tr key={s.studentId}>
                      <th scope="row" className="gb-table__name"><Link to={`/hoc-sinh/${encodeURIComponent(s.studentId)}`}>{p ? <Avatar mascot={p.avatarMascot} color={p.avatarColor} size={24} /> : null}<span>{s.name}</span></Link></th>
                      <td>{s.present}</td><td>{s.late || ''}</td><td>{s.excused || ''}</td><td className={cx(s.unexcused > 0 && 'tc-warn')}>{s.unexcused ? <b>{s.unexcused}</b> : ''}</td><td><b>{attendanceRateText(s.rate)}</b></td>
                      {a.dates.map((d) => { const m = a.mark(d, s.studentId); return <td key={d} className={cx('tc-attcell', m && m !== 'co-mat' && `is-${m}`)} title={m ? ATTENDANCE_LABEL[m] : 'Buổi này chưa ghi cho em'}>{m ? CODE[m] : '–'}</td>; })}
                    </tr>
                  );
                })}</tbody>
                <tfoot><tr>
                  <th scope="row" className="gb-table__name">Cả lớp</th>
                  <td>{t.present}</td><td>{t.late}</td><td>{t.excused}</td><td>{t.unexcused}</td><td><b>{attendanceRateText(t.rate)}</b></td>
                  {a.dates.map((d) => { const x = a.byDate[d]!; const n = x.excused + x.unexcused; return <td key={d} className="tc-attstat__sum" title={`Vắng ${n} em, đi muộn ${x.late} em`}>{n ? <b className="tc-warn">{n}</b> : 'đủ'}</td>; })}
                </tr></tfoot>
              </table>
            </div>
          </section>
          <p className="tc-small tc-muted">· có mặt, M đi muộn, P vắng có phép, K vắng không phép, – buổi đó chưa ghi cho em. Dòng Cả lớp ghi số em vắng từng buổi. Chuyên cần là số buổi đi học (cả đi muộn) trên số buổi có điểm danh.{a.left ? ` Có ${a.left} em đã rời lớp, không tính ở đây.` : ''}</p>
        </>
      )}
    </div>
  );
}
