/**
 * Tiêu chí chấm từ tệp Word / Excel (mẫu tải về được): thanh "Điền từ tệp" trong cửa sổ soạn tiêu chí
 * và hộp "Tải lên từ tệp" (nhiều bộ một lần) ở trang Tiêu chí chấm. Mã đọc tệp tải lười (loadImportLib).
 */
import { useRef, useState } from 'react';
import { SUBJECTS, TT27_LEVEL_LABEL, type Grade, type Profile, type Rubric, type SubjectId } from '@openedu/contracts';
import { fmtScore, useSaveRubric } from '@openedu/data';
import type { RubricDraft } from '@openedu/data/import';
import { Btn, Dialog, Empty, ErrorNote } from '../../components/common';
import { downloadBytes, errText, loadImportLib, readFileBytes } from '../itembank/lib';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const ACCEPT = '.docx,.xlsx,.txt';

export async function downloadRubricTemplate(kind: 'word' | 'excel'): Promise<void> {
  const lib = await loadImportLib();
  if (kind === 'word') downloadBytes(lib.buildRubricTemplateDocx(), 'mau-tieu-chi-cham-word.docx', DOCX);
  else downloadBytes(lib.buildRubricTemplateXlsx(), 'mau-tieu-chi-cham-excel.xlsx', XLSX);
}

async function readRubricFile(f: File, d: { subject: SubjectId; grade: Grade; ownerId?: string }) {
  const lib = await loadImportLib();
  return lib.importRubricFile(f.name, await readFileBytes(f), d);
}

/** Hai nút tải mẫu (Word, Excel). */
export function RubricTemplateButtons({ size }: { size?: 'sm' }) {
  const [err, setErr] = useState<string | null>(null);
  const go = (k: 'word' | 'excel') => { setErr(null); downloadRubricTemplate(k).catch((e) => setErr(errText(e))); };
  return (
    <>
      <Btn size={size} kind="ghost" icon="download" onClick={() => go('word')} data-testid="rub-template-word">Tải mẫu Word</Btn>
      <Btn size={size} kind="ghost" icon="download" onClick={() => go('excel')} data-testid="rub-template-excel">Tải mẫu Excel</Btn>
      {err ? <span className="tc-small tc-warn" role="alert">{err}</span> : null}
    </>
  );
}

/** Thanh đầu cửa sổ soạn tiêu chí: điền bộ đầu tiên của tệp vào ô soạn. */
export function RubricFileBar({ current, onFill }: { current: Rubric; onFill: (r: Rubric, note: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; warn?: string[]; error?: boolean } | null>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await readRubricFile(f, { subject: current.subject, grade: current.grade, ...(current.ownerId ? { ownerId: current.ownerId } : {}) });
      const first = res.drafts[0];
      if (!first) { setMsg({ text: res.errors.join(' ') || 'Không đọc được tiêu chí nào.', error: true }); return; }
      const more = res.drafts.length > 1 ? ` Tệp có ${res.drafts.length} bộ — đã điền bộ đầu tiên; muốn lưu cả ${res.drafts.length} bộ thì dùng nút “Tải lên từ tệp” ở trang Tiêu chí chấm.` : '';
      onFill({ ...first.rubric, id: current.id, ...(current.ownerId ? { ownerId: current.ownerId } : {}) }, f.name);
      setMsg({ text: `Đã điền “${first.rubric.title}” (${first.rubric.criteria.length} tiêu chí) từ ${f.name}. Thầy/cô xem lại rồi bấm Lưu.${more}`, warn: first.warnings });
    } catch (e) {
      setMsg({ text: errText(e), error: true });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div className="tc-rubfile" data-testid="rub-filebar">
      <div className="tc-row tc-wrap">
        <span className="tc-small"><b>Có sẵn tiêu chí trong Word / Excel?</b></span>
        <label className="tc-btn tc-btn--sm tc-btn--primary">
          <input ref={input} type="file" accept={ACCEPT} className="tc-sr" onChange={(e) => void pick(e.target.files?.[0])} data-testid="rub-file" />
          {busy ? 'Đang đọc tệp…' : 'Điền từ tệp'}
        </label>
        <RubricTemplateButtons size="sm" />
      </div>
      {msg ? (
        <div className={msg.error ? 'tc-small tc-warn' : 'tc-small'} role={msg.error ? 'alert' : 'status'} data-testid="rub-file-msg">
          {msg.text}
          {msg.warn?.length ? <ul className="tc-bullets">{msg.warn.map((w) => <li key={w}>{w}</li>)}</ul> : null}
        </div>
      ) : null}
    </div>
  );
}

function scaleText(r: Rubric): string {
  return r.scoring === 'muc' ? 'Không tính điểm' : `Thang ${fmtScore(r.maxScore)}`;
}

/** Trang Tiêu chí chấm → Tải lên từ tệp: xem các bộ đọc được, chọn bộ cần lưu, sửa từng bộ trước khi lưu. */
export function RubricUploadDialog({ user, subject, grade, onClose, onEdit }: { user: Profile; subject: SubjectId; grade: Grade; onClose: () => void; onEdit: (r: Rubric, onSaved: () => void) => void }) {
  const [drafts, setDrafts] = useState<(RubricDraft & { on: boolean; saved?: boolean })[] | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const save = useSaveRubric();
  const [done, setDone] = useState<number | null>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setDone(null);
    try {
      const res = await readRubricFile(f, { subject, grade, ownerId: user.id });
      setName(f.name);
      setErrors(res.errors);
      setDrafts(res.drafts.map((d) => ({ ...d, on: true })));
    } catch (e) {
      setErrors([errText(e)]);
      setDrafts([]);
    } finally {
      setBusy(false);
    }
  };
  const chosen = (drafts ?? []).filter((d) => d.on && !d.saved);
  const saveAll = async () => {
    let n = 0;
    for (const d of chosen) {
      try {
        await save.mutateAsync(d.rubric);
        n++;
        setDrafts((xs) => xs?.map((x) => (x === d ? { ...x, saved: true } : x)) ?? xs);
      } catch { /* lỗi hiện ở ErrorNote */ }
    }
    setDone(n);
  };
  return (
    <Dialog open wide title="Tải tiêu chí chấm từ tệp" onClose={onClose} footer={<>
      {done !== null ? <span className="tc-small" role="status" data-testid="rub-upload-done">Đã lưu {done} bộ tiêu chí.</span> : <span className="tc-small tc-muted">{drafts ? `${chosen.length} bộ sẽ được lưu` : 'Chọn tệp Word hoặc Excel theo mẫu.'}</span>}
      <Btn onClick={onClose}>{done !== null ? 'Xong' : 'Hủy'}</Btn>
      <Btn kind="primary" icon="check" disabled={!chosen.length || save.isPending} onClick={() => void saveAll()} data-testid="rub-upload-save">{save.isPending ? 'Đang lưu…' : `Lưu ${chosen.length} bộ tiêu chí`}</Btn>
    </>}>
      <div className="tc-stack">
        <div className="tc-rubfile">
          <p className="tc-small">Mỗi bộ bắt đầu bằng <b>“Tên bộ tiêu chí: …”</b> (Word) hoặc một dòng có cột <b>Tên bộ tiêu chí</b> (Excel). Thang điểm ghi số (vd 10) hoặc <b>“Không tính điểm”</b> để chỉ đánh giá mức Hoàn thành tốt / Hoàn thành / Chưa hoàn thành. Một tệp nhiều bộ được.</p>
          <div className="tc-row tc-wrap">
            <label className="tc-btn tc-btn--primary">
              <input type="file" accept={ACCEPT} className="tc-sr" onChange={(e) => void pick(e.target.files?.[0])} data-testid="rub-upload-file" />
              {busy ? 'Đang đọc tệp…' : drafts ? 'Chọn tệp khác' : 'Chọn tệp Word / Excel'}
            </label>
            <RubricTemplateButtons />
          </div>
        </div>
        {errors.length ? <div className="tc-alert tc-alert--error" role="alert">{errors.join(' ')}</div> : null}
        <ErrorNote error={save.error} />
        {drafts && !drafts.length && !errors.length ? <Empty icon="check" title="Tệp không có tiêu chí nào" /> : null}
        {drafts?.length ? (
          <>
            <p className="tc-small tc-muted">Đọc từ <b>{name}</b>: {drafts.length} bộ tiêu chí.</p>
            <ul className="tc-rubdrafts" data-testid="rub-drafts">
              {drafts.map((d, i) => (
                <li key={i} className="tc-card tc-card--flat" data-testid="rub-draft">
                  <div className="tc-row tc-wrap">
                    <label className="tc-switch"><input type="checkbox" checked={d.on} disabled={d.saved} onChange={(e) => setDrafts((xs) => xs?.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) ?? xs)} /> <strong>{d.rubric.title}</strong></label>
                    <span className="tc-small tc-muted">{SUBJECTS[d.rubric.subject]?.name} · Lớp {d.rubric.grade} · {scaleText(d.rubric)} · {d.rubric.criteria.length} tiêu chí</span>
                    <span className="tc-ebar__spacer" />
                    {d.saved ? <span className="tc-chip tc-chip--ok">Đã lưu</span> : <Btn size="sm" icon="pencil" onClick={() => onEdit(d.rubric, () => setDrafts((xs) => xs?.map((x, j) => (j === i ? { ...x, saved: true } : x)) ?? xs))}>Xem / sửa rồi lưu</Btn>}
                  </div>
                  <ol className="tc-rubdrafts__crit">
                    {d.rubric.criteria.map((c) => (
                      <li key={c.id}>
                        <b>{c.name}</b>{d.rubric.scoring === 'muc' ? null : <span className="tc-muted"> · {fmtScore(c.points)} điểm</span>}
                        {c.levels?.length ? <span className="tc-muted tc-small"> · mô tả {c.levels.map((l) => (Object.values(TT27_LEVEL_LABEL).includes(l.label) ? l.label.toLowerCase() : l.label)).join(', ')}</span> : null}
                      </li>
                    ))}
                  </ol>
                  {d.warnings.length ? <ul className="tc-bullets tc-small tc-warn">{d.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
