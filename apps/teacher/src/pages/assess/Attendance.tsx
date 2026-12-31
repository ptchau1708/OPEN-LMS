/**
 * Điểm danh (/diem-danh). docs/DIEM_DANH.md
 * - Điểm danh: chấm từng ngày, chỉ chạm em vắng hoặc đi muộn.
 * - Thống kê (?xem=thong-ke): từng em theo tuần, tháng. Xuất Excel, nhập Excel (AttendanceStats, AttendanceImport: tải lười).
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ATTENDANCE_LABEL, type AttendanceStatus, type Profile } from '@openedu/contracts';
import { attendancePeriod, attendanceRateText, classAttendance, isRealDay, useAttendance, useSaveAttendance, type AttendancePeriod } from '@openedu/data';
import { Avatar, Btn, DateInput, DraftNote, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { ClassPicker, useClassPick, useRoster, vnToday } from '../../lib/assess';
import { dropDraft, readDraft, writeDraft } from '../../lib/draft';
import { cx } from '../../lib/format';

const AttendanceStats = lazy(() => import('./AttendanceStats'));
const AttendanceImport = lazy(() => import('./AttendanceImport'));

const STATUSES: AttendanceStatus[] = ['co-mat', 'muon', 'vang-co-phep', 'vang-khong-phep'];
const SHORT: Record<AttendanceStatus, string> = { 'co-mat': 'Có mặt', muon: 'Muộn', 'vang-co-phep': 'Vắng P', 'vang-khong-phep': 'Vắng KP' };
const CODE: Record<AttendanceStatus, string> = { 'co-mat': '', muon: 'M', 'vang-co-phep': 'P', 'vang-khong-phep': 'K' };

export default function Attendance({ user }: { user: Profile }) {
  const { list, cls, classId, setClassId, classes } = useClassPick(user);
  const { roster, isLoading: rl } = useRoster(cls);
  // Trang đang xem, ngày, đợt nằm trên địa chỉ: mở hồ sơ một em rồi quay lại vẫn đúng chỗ.
  const [sp, setSp] = useSearchParams();
  const put = useCallback((v: Record<string, string>) => setSp((p) => { const n = new URLSearchParams(p); for (const [k, x] of Object.entries(v)) if (x) n.set(k, x); else n.delete(k); return n; }, { replace: true }), [setSp]);
  const stats = sp.get('xem') === 'thong-ke';
  const kind: AttendancePeriod = sp.get('dot') === 'tuan' ? 'tuan' : 'thang';
  const today = vnToday();
  const ngay = sp.get('ngay') ?? '';
  const date = isRealDay(ngay) && ngay <= today ? ngay : today;
  const setDate = (d: string) => put({ ngay: d >= today ? '' : d });
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState('');
  const range = useMemo(() => attendancePeriod('thang', date), [date]);
  const q = useAttendance(classId, { from: range.from, to: range.to });
  // Nút Xuất Excel lấy đúng đợt đang xem; ở phần điểm danh từng ngày là tháng của ngày đó (cùng một lần tải với q).
  const shown = useMemo(() => attendancePeriod(stats ? kind : 'thang', date), [stats, kind, date]);
  const shownQ = useAttendance(classId, { from: shown.from, to: shown.to });
  const save = useSaveAttendance();
  const [entries, setEntries] = useState<Record<string, AttendanceStatus>>({});
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const rec = q.data?.find((r) => r.date === date);

  // Chưa bấm Lưu mà rời trang: giữ trên máy (lib/draft.ts), quay lại thì hiện tiếp.
  const draftOf = (d: string) => `${user.id}.diem-danh.${classId}.${d}`;
  const draftKey = draftOf(date);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const d = classId ? readDraft<Record<string, AttendanceStatus>>(draftKey) : null;
    setEntries(d ?? rec?.entries ?? {}); setDirty(!!d); setRestored(!!d); setSaved(false);
  }, [rec, draftKey, classId]);
  const dropLocal = () => { dropDraft(draftKey); setRestored(false); };
  const st = (id: string): AttendanceStatus => entries[id] ?? 'co-mat';
  const set = (id: string, s: AttendanceStatus) => { const next = { ...entries, [id]: s }; setEntries(next); writeDraft(draftKey, next); setDirty(true); setSaved(false); };
  // Buổi đã ghi mà thiếu vài em (em mới vào lớp, dòng lỗi khi nhập tệp): cho lưu bổ sung.
  const gap = rec ? roster.filter((r) => !rec.entries[r.id]).map((r) => r.name) : [];
  const counts = STATUSES.map((s) => ({ s, n: roster.filter((r) => st(r.id) === s).length }));
  const onSave = () => save.mutate({ classId, date, entries: Object.fromEntries(roster.map((r) => [r.id, st(r.id)])) }, { onSuccess: () => { dropLocal(); setDirty(false); setSaved(true); } });

  const sum = useMemo(() => classAttendance(roster, q.data ?? []), [roster, q.data]);
  const exportXlsx = async () => { const { downloadAttendance } = await import('./attendanceFile'); downloadAttendance({ className: cls!.name, students: roster, records: shownQ.data ?? [], kind: stats ? kind : 'thang', range: shown }); };
  const isWeekend = date ? [0, 6].includes(new Date(`${date}T12:00:00`).getDay()) : false;

  return (
    <div className="tc-page tc-page--wide">
      <PageHead title="Điểm danh" sub={stats ? 'Từng em có mặt, đi muộn, vắng bao nhiêu buổi trong tuần hoặc tháng.' : 'Mặc định mọi em có mặt — chỉ chạm vào em vắng hoặc đi muộn rồi bấm Lưu.'} actions={<>
        <ClassPicker list={list} value={classId} onChange={(id) => { setNotice(''); setClassId(id); }} />
        {!stats ? <label className="tc-row tc-small">Ngày <DateInput className="tc-input tc-input--sm" type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} /></label> : null}
        <Btn icon="upload" className={cx(!stats && 'tc-att__xl')} disabled={!cls || !roster.length} onClick={() => { setNotice(''); setImporting(true); }} data-testid="att-import">Nhập Excel</Btn>
        <Btn icon="download" className={cx(!stats && 'tc-att__xl')} disabled={!cls || !roster.length || !shownQ.data?.length} title={`Tải bảng điểm danh ${shown.label.toLowerCase()}`} onClick={() => void exportXlsx()} data-testid="att-export">Xuất Excel</Btn>
      </>} />
      <div className="tc-tabs" role="tablist" aria-label="Xem điểm danh">
        <button type="button" role="tab" aria-selected={!stats} onClick={() => put({ xem: '' })} data-testid="att-tab-day">Điểm danh</button>
        <button type="button" role="tab" aria-selected={stats} onClick={() => put({ xem: 'thong-ke' })} data-testid="att-tab-stats">Thống kê tuần, tháng</button>
      </div>
      {notice ? <div className="tc-alert tc-alert--ok" role="status" data-testid="att-notice"><span>{notice}</span><Btn size="sm" onClick={() => setNotice('')}>Đóng</Btn></div> : null}
      <ErrorNote error={classes.error ?? q.error ?? save.error} onRetry={() => void q.refetch()} />
      {rl || q.isLoading ? <Loading /> : !cls || !roster.length ? <Empty icon="team" title="Lớp chưa có học sinh" /> : stats ? (
        <Suspense fallback={<Loading />}>
          <AttendanceStats key={classId} cls={cls} roster={roster} day={date} kind={kind} onKind={(k) => put({ dot: k === 'thang' ? '' : k })} onDay={setDate} onOpenDay={(d) => put({ xem: '', ngay: d >= today ? '' : d })} />
        </Suspense>
      ) : (
        <>
          <div className="tc-toolbar">
            {counts.map((c) => <span key={c.s} className={cx('tc-chip', c.s === 'co-mat' ? 'tc-chip--ok' : c.n ? 'tc-chip--warn' : '')}>{ATTENDANCE_LABEL[c.s]}: {c.n}</span>)}
            {isWeekend ? <span className="tc-small tc-muted">Ngày nghỉ cuối tuần</span> : null}
            <span className="tc-ebar__spacer" />
            {rec && !dirty && gap.length ? <span className="tc-small tc-warn" data-testid="att-gap">Còn {gap.length} em chưa ghi ({gap.length > 3 ? `${gap.slice(0, 3).join(', ')}…` : gap.join(', ')}). Đang để sẵn Có mặt, bấm Lưu để ghi.</span> : rec && !dirty ? <span className="tc-small tc-ok">Đã điểm danh ngày này</span> : saved ? <span className="tc-small tc-ok" role="status">Đã lưu</span> : dirty ? <span className="tc-small tc-warn">Chưa lưu</span> : <span className="tc-small tc-muted">Chưa điểm danh</span>}
            <Btn kind="primary" icon="check" size="lg" disabled={save.isPending || (!dirty && !!rec && !gap.length)} onClick={onSave}>{save.isPending ? 'Đang lưu…' : 'Lưu điểm danh'}</Btn>
          </div>
          {restored ? <DraftNote onDrop={() => { dropLocal(); setEntries(rec?.entries ?? {}); setDirty(false); }}>Phần thầy/cô chấm dở lần trước vẫn còn, chưa lưu. Bấm Lưu điểm danh để ghi lại.</DraftNote> : null}
          <p className="tc-att__legend tc-small tc-muted">M muộn · P vắng có phép · K vắng không phép</p>
          <ul className="tc-attgrid">
            {roster.map((s) => {
              const v = st(s.id);
              return (
                <li key={s.id} className={cx('tc-att', `tc-att--${v}`)}>
                  <button type="button" className="tc-att__who" onClick={() => set(s.id, v === 'co-mat' ? 'vang-co-phep' : 'co-mat')} aria-label={`${s.name}: ${ATTENDANCE_LABEL[v]}. Chạm để đổi`}>
                    <Avatar mascot={s.avatarMascot} color={s.avatarColor} size={36} />
                    <strong>{s.name}</strong>
                  </button>
                  <span className="tc-att__opts" role="radiogroup" aria-label={`Trạng thái của ${s.name}`}>
                    {STATUSES.map((x) => <button key={x} type="button" role="radio" aria-checked={v === x} aria-label={SHORT[x]} title={ATTENDANCE_LABEL[x]} className={cx(v === x && 'is-on', `is-${x}`)} onClick={() => set(s.id, x)}><span className="tc-att__full">{SHORT[x]}</span><span className="tc-att__code">{CODE[x] || 'Có'}</span></button>)}
                  </span>
                </li>
              );
            })}
          </ul>
          {dirty ? <div className="tc-att__save"><Btn kind="primary" icon="check" size="lg" disabled={save.isPending} onClick={onSave}>{save.isPending ? 'Đang lưu…' : 'Lưu điểm danh'}</Btn></div> : null}

          <p className="tc-small tc-muted">
            {range.label}: {sum.dates.length ? `${sum.dates.length} buổi đã điểm danh, chuyên cần ${attendanceRateText(sum.total.rate)}.` : 'chưa điểm danh buổi nào.'}{' '}
            <button type="button" className="tc-linkbtn" onClick={() => put({ xem: 'thong-ke' })} data-testid="att-more">Xem thống kê tuần, tháng</button>
          </p>
        </>
      )}
      {importing && cls ? (
        <Suspense fallback={null}>
          <AttendanceImport cls={cls} roster={roster} day={date} kind={stats ? kind : 'thang'} draftKey={draftOf} onClose={() => setImporting(false)}
            onDone={(text, last) => { setImporting(false); setNotice(text); put({ xem: 'thong-ke', ngay: last >= today ? '' : last }); }} />
        </Suspense>
      ) : null}
    </div>
  );
}
