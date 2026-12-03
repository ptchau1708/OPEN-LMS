/**
 * Tải lên bảng chấm Excel (GV chấm tay): xem trước từng dòng → lưu & duyệt cho nhiều HS một lần.
 * Em chưa nộp bài trên máy: tạo bài nộp hộ (bài trên giấy) rồi chấm (tuỳ chọn).
 */
import { useState } from 'react';
import { isNoScore, TT27_LEVEL_LABEL, type Profile, type Rubric, type SubmissionDetail, type WorkTask } from '@openedu/contracts';
import { fmtScore, useReviewGrade, useSubmitWork } from '@openedu/data';
import type { GradeSheetPlan } from '@openedu/data/import';
import { Btn, Dialog, ErrorNote } from '../../components/common';
import { cx, shorten } from '../../lib/format';
import { errText, loadImportLib, readFileBytes } from '../itembank/lib';

export const PAPER_TEXT = 'Bài làm trên giấy — thầy/cô chấm trực tiếp, nhập kết quả từ bảng chấm.';

export function GradeSheetUpload({ user, task, className, rubric, roster, subs, onClose, onDone }: {
  user: Profile; task: WorkTask; className?: string; rubric?: Rubric; roster: { id: string; name: string }[]; subs: SubmissionDetail[];
  onClose: () => void; onDone: (text: string) => void;
}) {
  const [plan, setPlan] = useState<GradeSheetPlan | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [paper, setPaper] = useState(true);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [prog, setProg] = useState<{ done: number; total: number; failed: { name: string; msg: string }[] } | null>(null);
  const review = useReviewGrade();
  const submit = useSubmitWork();
  const noScore = isNoScore(rubric);

  const pick = async (f?: File) => {
    if (!f) return;
    setProg(null);
    try {
      const lib = await loadImportLib();
      const parsed = lib.parseGradeSheet(await readFileBytes(f));
      setFileName(f.name);
      setErrors(parsed.errors);
      setPlan(parsed.rows.length ? lib.planGradeSheet(parsed.rows, { subs, roster, ...(rubric ? { rubric } : {}) }) : null);
    } catch (e) {
      setErrors([errText(e)]);
      setPlan(null);
    }
  };

  const todo = (plan?.actions ?? []).filter((a) => (a.kind === 'paper' ? paper : !onlyChanged || a.changed));
  const run = async () => {
    const failed: { name: string; msg: string }[] = [];
    setProg({ done: 0, total: todo.length, failed });
    let ok = 0;
    for (let i = 0; i < todo.length; i++) {
      const a = todo[i]!;
      try {
        let subId = a.kind === 'grade' ? a.submissionId : '';
        if (a.kind === 'paper') subId = (await submit.mutateAsync({ taskId: task.id, studentId: a.studentId, text: PAPER_TEXT, submittedBy: 'teacher' })).id;
        await review.mutateAsync({ submissionId: subId, teacherId: user.id, decision: 'edited', manual: true, final: a.final });
        ok++;
      } catch (e) {
        failed.push({ name: a.name, msg: errText(e) });
      }
      setProg({ done: i + 1, total: todo.length, failed: [...failed] });
    }
    onDone(`Đã lưu & duyệt ${ok} bài từ bảng chấm${failed.length ? ` — ${failed.length} bài lỗi` : ''}.`);
  };
  const finished = !!prog && prog.done === prog.total;
  const shownLevel = (a: GradeSheetPlan['actions'][number]) => (a.final.level ? TT27_LEVEL_LABEL[a.final.level] : noScore ? '—' : 'theo điểm');

  return (
    <Dialog open wide title={`Tải lên bảng chấm — ${task.title}`} onClose={prog && !finished ? () => undefined : onClose} footer={<>
      <span className="tc-small tc-muted">{prog ? `${finished ? 'Xong' : 'Đang lưu'} ${prog.done}/${prog.total}${prog.failed.length ? ` · ${prog.failed.length} lỗi` : ''}` : plan ? `${todo.length} bài sẽ được lưu & duyệt` : 'Chọn bảng chấm Excel đã điền.'}</span>
      <Btn onClick={onClose} disabled={!!prog && !finished}>{finished ? 'Xong' : 'Hủy'}</Btn>
      {!finished ? <Btn kind="primary" icon="check" disabled={!todo.length || !!prog} onClick={() => void run()} data-testid="gs-save">{prog ? 'Đang lưu…' : `Lưu & duyệt ${todo.length} bài`}</Btn> : null}
    </>}>
      <div className="tc-stack">
        <div className="tc-rubfile">
          <p className="tc-small">Dùng <b>bảng chấm tải về</b> từ trang này (lớp {className}): ghi <b>Mức</b> T / H / C{noScore ? '' : <> hoặc <b>Điểm</b></>}, nhận xét cho học sinh, lời nhắn cho phụ huynh. Không sửa hai cột “Mã …”. Dòng để trống thì giữ nguyên.</p>
          <label className="tc-btn tc-btn--primary">
            <input type="file" accept=".xlsx" className="tc-sr" onChange={(e) => void pick(e.target.files?.[0])} data-testid="gs-file" disabled={!!prog} />
            {plan ? 'Chọn tệp khác' : 'Chọn bảng chấm (.xlsx)'}
          </label>
        </div>
        {errors.length ? <div className="tc-alert tc-alert--error" role="alert">{errors.join(' ')}</div> : null}
        <ErrorNote error={review.error ?? submit.error} />
        {plan ? (
          <>
            <p className="tc-small" data-testid="gs-summary">
              Đọc từ <b>{fileName}</b>: {plan.actions.filter((a) => a.kind === 'grade').length} bài sẽ chấm
              {plan.actions.some((a) => a.kind === 'paper') ? `, ${plan.actions.filter((a) => a.kind === 'paper').length} em chưa nộp trên máy` : ''}
              {plan.skipped.length ? `, ${plan.skipped.length} dòng cần xem lại` : ''}{plan.blank ? `, ${plan.blank} dòng để trống (giữ nguyên)` : ''}.
            </p>
            <div className="tc-row tc-wrap">
              {plan.actions.some((a) => a.kind === 'paper') ? <label className="tc-switch tc-small"><input type="checkbox" checked={paper} onChange={(e) => setPaper(e.target.checked)} data-testid="gs-paper" /> Em chưa nộp bài trên máy: tạo bài nộp hộ (bài trên giấy) để lưu kết quả</label> : null}
              {plan.actions.some((a) => a.kind === 'grade' && !a.changed) ? <label className="tc-switch tc-small"><input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} /> Bỏ qua bài đã duyệt mà không đổi gì ({plan.actions.filter((a) => a.kind === 'grade' && !a.changed).length})</label> : null}
            </div>
            <section className="tc-card tc-card--flush">
              <table className="tc-table tc-gs__table" data-testid="gs-table">
                <thead><tr><th>Dòng</th><th>Học sinh</th><th>Việc</th><th>Mức{noScore ? '' : ' / điểm'}</th><th>Nhận xét cho học sinh</th></tr></thead>
                <tbody>
                  {plan.actions.map((a) => {
                    const skip = a.kind === 'paper' ? !paper : onlyChanged && !a.changed;
                    const fail = prog?.failed.find((f) => f.name === a.name);
                    return (
                      <tr key={a.line} className={cx(skip && 'is-muted')} data-testid="gs-row">
                        <td className="ad-num">{a.line}</td>
                        <td>{a.name}</td>
                        <td className="tc-small">{fail ? <span className="tc-warn">Lỗi: {fail.msg}</span> : skip ? 'Giữ nguyên' : a.kind === 'paper' ? 'Tạo bài trên giấy & chấm' : 'Lưu & duyệt'}</td>
                        <td>{shownLevel(a)}{!noScore && a.final.total !== undefined ? <> · <b>{fmtScore(a.final.total)}</b></> : null}</td>
                        <td className="tc-small">{a.final.feedbackStudent ? shorten(a.final.feedbackStudent, 80) : <span className="tc-muted">câu mẫu theo mức</span>}</td>
                      </tr>
                    );
                  })}
                  {plan.skipped.map((s) => (
                    <tr key={`s${s.line}`} className="is-warn" data-testid="gs-skip">
                      <td className="ad-num">{s.line}</td><td>{s.name || '—'}</td><td colSpan={3} className="tc-small tc-warn">Bỏ qua: {s.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
