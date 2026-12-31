/**
 * Nhập điểm danh từ Excel (docs/DIEM_DANH.md): tải tệp mẫu (hoặc dùng tệp đã xuất) → điền → chọn tệp → xem trước → lưu.
 * Buổi chưa điểm danh thì lưu; buổi đã có mà tệp ghi khác thì giữ nguyên, chỉ đổi khi thầy/cô đánh dấu đúng buổi đó.
 */
import { useState } from 'react';
import type { ClassInfo, Profile } from '@openedu/contracts';
import { attendancePeriod, bridge, useAttendance, useDataSource, useSaveAttendanceDays, type AttendancePeriod } from '@openedu/data';
import { Btn, Dialog, ErrorNote, Seg } from '../../components/common';
import { vnToday } from '../../lib/assess';
import { dropDraft, readDraft } from '../../lib/draft';
import { errText, readFileBytes } from '../itembank/lib';
import { downloadAttendance } from './attendanceFile';

type Plan = bridge.AttendancePlan;
type Day = Plan['days'][number];

const counts = (d: Day) => [`${d.tally.present} có mặt`, d.tally.late && `${d.tally.late} muộn`, d.tally.excused && `${d.tally.excused} vắng có phép`, d.tally.unexcused && `${d.tally.unexcused} vắng không phép`].filter(Boolean).join(', ');
const some = (names: string[], n = 6) => (names.length > n ? `${names.slice(0, n).join(', ')} và ${names.length - n} em nữa` : names.join(', '));

export default function AttendanceImport({ cls, roster, day, kind: first, draftKey, onClose, onDone }: {
  cls: ClassInfo; roster: Profile[]; day: string; kind: AttendancePeriod; draftKey: (date: string) => string;
  onClose: () => void; onDone: (text: string, lastDay: string) => void;
}) {
  const ds = useDataSource();
  const save = useSaveAttendanceDays();
  const [kind, setKind] = useState(first);
  const range = attendancePeriod(kind, day);
  const recs = useAttendance(cls.id, { from: range.from, to: range.to });
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ReturnType<typeof bridge.parseAttendance> | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [over, setOver] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  /** Đối chiếu với điểm danh ĐANG có trên máy chủ. */
  const check = async (p: NonNullable<typeof parsed>): Promise<Plan> => {
    const records = p.error || !p.days.length ? [] : await ds.listAttendance(cls.id, { from: p.days[0], to: p.days[p.days.length - 1] });
    return bridge.planAttendance(p, { className: cls.name, students: roster, records });
  };
  const pick = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    if (!f) return;
    setBusy('Đang đọc tệp…'); setErr(''); setPlan(null); setParsed(null); setOver(new Set()); setFileName(f.name); save.reset();
    try {
      const p = bridge.parseAttendance(f.size > bridge.ATTENDANCE_MAX_BYTES ? new Uint8Array(bridge.ATTENDANCE_MAX_BYTES + 1) : await readFileBytes(f), vnToday());
      const next = await check(p);
      setParsed(p); setPlan(next); setErr(next.error ?? '');
    } catch (e) { setErr(errText(e)); } finally { setBusy(''); input.value = ''; } // chọn lại đúng tệp vừa sửa vẫn nhận
  };

  const todo = plan ? bridge.rowsToSave(plan, cls.id, over) : [];
  const fresh = (plan?.days ?? []).filter((d) => Object.keys(d.add).length);
  const differ = (plan?.days ?? []).filter((d) => d.changes.length);
  const same = (plan?.days ?? []).filter((d) => !d.changes.length && !Object.keys(d.add).length);
  // Máy chủ báo phụ huynh khi ghi vắng, muộn của hôm nay và hôm qua (như điểm danh tay).
  const today = vnToday();
  const yesterday = vnToday(new Date(Date.now() - 86_400_000));
  const tell = todo.filter((r) => r.date === today || r.date === yesterday).reduce((n, r) => n + Object.values(r.entries).filter((s) => s !== 'co-mat').length, 0);
  const drafts = todo.filter((r) => readDraft(draftKey(r.date))).map((r) => bridge.attendanceDayText(r.date));

  const run = async () => {
    if (!parsed || !plan) return;
    setBusy('Đang lưu…'); setErr('');
    try {
      const now = await check(parsed);
      if (JSON.stringify(now.days) !== JSON.stringify(plan.days)) {
        setPlan(now); setOver(new Set());
        setErr('Vừa có người điểm danh thêm ở một buổi trong tệp nên bảng dưới đây đã đổi. Thầy/cô xem lại rồi bấm Lưu.');
        return;
      }
      await save.mutateAsync({ classId: cls.id, days: todo });
      todo.forEach((r) => dropDraft(draftKey(r.date)));
      onDone(`Đã lưu ${todo.length} buổi điểm danh từ tệp ${fileName}.`, todo[todo.length - 1]!.date);
    } catch (e) {
      setErr(`${errText(e)} Thầy/cô chọn lại tệp để xem còn buổi nào chưa lưu.`);
      setPlan(null); setParsed(null);
    } finally { setBusy(''); }
  };
  const flip = (d: string) => setOver((s) => { const n = new Set(s); if (!n.delete(d)) n.add(d); return n; });

  return (
    <Dialog open wide title={`Nhập điểm danh từ Excel, lớp ${cls.name}`} onClose={busy === 'Đang lưu…' ? () => undefined : onClose} footer={<>
      <span className="tc-small tc-muted" role="status" data-testid="att-imp-foot">{busy || (plan && !plan.error ? (todo.length ? `Sẽ lưu ${todo.length} buổi` : 'Không có gì mới để lưu') : 'Chưa lưu gì. Chọn tệp rồi xem trước.')}</span>
      <Btn onClick={onClose} disabled={busy === 'Đang lưu…'}>Hủy</Btn>
      <Btn kind="primary" icon="check" disabled={!todo.length || !!busy} onClick={() => void run()} data-testid="att-imp-save">{todo.length ? `Lưu ${todo.length} buổi` : 'Lưu'}</Btn>
    </>}>
      <div className="tc-stack">
        <ol className="tc-attimp__steps">
          <li>
            <span><b>Tải tệp mẫu</b> có sẵn tên học sinh và các ngày học. Buổi đã điểm danh thì có sẵn kết quả. Tệp tải ở nút Xuất Excel cũng dùng được.</span>
            <span className="tc-row tc-wrap">
              <Seg label="Tệp mẫu cho" value={kind} onChange={setKind} options={[{ value: 'tuan', label: 'Tuần' }, { value: 'thang', label: 'Tháng' }]} />
              <span className="tc-small">{range.label}</span>
              <Btn icon="download" disabled={!recs.data} onClick={() => downloadAttendance({ className: cls.name, students: roster, records: recs.data ?? [], kind, range, template: true })} data-testid="att-template">Tải tệp mẫu</Btn>
            </span>
          </li>
          <li><span><b>Ghi vào từng ô</b>: <b>x</b> có mặt, <b>M</b> đi muộn, <b>P</b> vắng có phép, <b>K</b> vắng không phép. Cột nào đã ghi thì ô bỏ trống là có mặt; cột bỏ trống hết thì app bỏ qua.</span></li>
          <li>
            <span><b>Chọn tệp đã ghi</b> để xem trước. Chưa bấm Lưu thì chưa có gì thay đổi.</span>
            <label className="tc-btn tc-btn--primary">
              <input type="file" accept=".xlsx,.xls" className="tc-sr" onChange={(e) => void pick(e.target)} disabled={!!busy} data-testid="att-file" />
              {fileName ? 'Chọn tệp khác' : 'Chọn tệp Excel'}
            </label>
          </li>
        </ol>
        <ErrorNote error={recs.error} onRetry={() => void recs.refetch()} />
        {err ? <div className="tc-alert tc-alert--error" role="alert" data-testid="att-imp-error">{err}</div> : null}
        {plan && !plan.error ? (
          <>
            <p className="tc-small" data-testid="att-imp-sum">Tệp <b>{fileName}</b>: nhận ra {plan.matched.length}/{roster.length} em, {plan.days.length} buổi{plan.problems.length ? `, ${plan.problems.length} chỗ cần xem lại` : ', không có dòng lỗi'}.</p>
            {plan.problems.length ? (
              <section className="tc-attimp__bad" data-testid="att-imp-problems">
                <h3>Cần xem lại ({plan.problems.length})</h3>
                <p className="tc-small">Những chỗ này không được lưu. Thầy/cô sửa trong tệp rồi chọn lại tệp, hoặc cứ lưu phần đúng.</p>
                <ul>{plan.problems.map((p, i) => <li key={i}><b>{p.where}</b> {p.what}: {p.reason}</li>)}</ul>
              </section>
            ) : null}
            {plan.absent.length ? <p className="tc-small tc-warn" data-testid="att-imp-absent">Không có dòng đúng trong tệp: {some(plan.absent, 10)}. Các em này giữ nguyên như đang có.</p> : null}
            {fresh.length ? (
              <section data-testid="att-imp-new">
                <h3>Sẽ lưu ({fresh.length} buổi)</h3>
                <ul className="tc-attimp__days">{fresh.map((d) => (
                  <li key={d.date}>
                    <b>{bridge.attendanceDayText(d.date)}</b>
                    <span>{d.isNew ? counts(d) : `đã điểm danh, ghi thêm ${Object.keys(d.add).length} em còn thiếu`}{d.missing.length ? <span className="tc-warn">. Chưa có: {some(d.missing)}</span> : null}</span>
                  </li>
                ))}</ul>
              </section>
            ) : null}
            {differ.length ? (
              <section data-testid="att-imp-diff">
                <h3>Đã điểm danh, tệp ghi khác ({differ.length} buổi)</h3>
                <p className="tc-small">App giữ kết quả đang có. Muốn đổi theo tệp thì đánh dấu buổi đó.{differ.length > 1 ? <> <button type="button" className="tc-linkbtn" onClick={() => setOver(over.size === differ.length ? new Set() : new Set(differ.map((d) => d.date)))}>{over.size === differ.length ? 'Bỏ đánh dấu hết' : 'Đánh dấu hết'}</button></> : null}</p>
                <ul className="tc-attimp__days">{differ.map((d) => (
                  <li key={d.date}>
                    <label className="tc-switch"><input type="checkbox" checked={over.has(d.date)} onChange={() => flip(d.date)} data-testid={`att-over-${d.date}`} /> <b>{bridge.attendanceDayText(d.date)}</b></label>
                    <span>{over.has(d.date) ? 'Sẽ đổi' : 'Giữ nguyên. Tệp ghi khác'} {d.changes.length} em: {some(d.changes.map(bridge.attendanceChangeText), 5)}</span>
                  </li>
                ))}</ul>
              </section>
            ) : null}
            {same.length ? <p className="tc-small tc-muted" data-testid="att-imp-same">{same.length} buổi giống hệt trong app, bỏ qua.</p> : null}
            {plan.blankDays.length ? <p className="tc-small tc-muted">Cột bỏ trống, coi như chưa điểm danh: {plan.blankDays.map((d) => `${d.slice(8)}/${d.slice(5, 7)}`).join(', ')}.</p> : null}
            {tell ? <div className="tc-alert tc-alert--info" data-testid="att-imp-tell"><span>Có {tell} lượt vắng, đi muộn của hôm nay hoặc hôm qua. Lưu xong phụ huynh nhận thông báo như khi điểm danh tay (nếu lớp bật báo chuyên cần).</span></div> : null}
            {drafts.length ? <div className="tc-alert tc-alert--warn"><span>{drafts.join(', ')} đang chấm dở trên máy này, chưa lưu. Lưu tệp thì phần chấm dở được bỏ.</span></div> : null}
            <details className="tc-small">
              <summary>Xem {plan.matched.length} em đã nhận ra</summary>
              <ul className="tc-attimp__kids">{plan.matched.map((m) => <li key={m.line}>Dòng {m.line}: {m.studentName}{m.name !== m.studentName ? <span className="tc-muted"> (tệp ghi {m.name})</span> : null}</li>)}</ul>
            </details>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
