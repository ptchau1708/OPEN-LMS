/**
 * Nhân bản đề / giao một đề cho nhiều lớp: mỗi lớp được chọn nhận một bản sao riêng (kết quả tách riêng).
 */
import { useEffect, useState } from 'react';
import type { ClassInfo, Exam } from '@openedu/contracts';
import { copyExamFor, useSaveExam } from '@openedu/data';
import { Btn, DateInput, Dialog, Field, Seg } from '../../components/common';
import { toLocalInput } from '../../lib/format';

export function DuplicateDialog({ exam, classes, onClose, onDone }: { exam: Exam | null; classes: ClassInfo[]; onClose: () => void; onDone: (msg: string, ids: string[]) => void }) {
  const save = useSaveExam();
  const [pick, setPick] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [keepTime, setKeepTime] = useState(true);
  const [openAt, setOpenAt] = useState('');
  const [closeAt, setCloseAt] = useState('');
  const [status, setStatus] = useState<Exam['status']>('draft');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!exam) return;
    setPick([]);
    setTitle(exam.title);
    setKeepTime(true);
    setOpenAt(exam.openAt);
    setCloseAt(exam.closeAt);
    setStatus(exam.status === 'published' ? 'published' : 'draft');
    setErr(null);
  }, [exam]);
  if (!exam) return null;
  const toggle = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const run = async () => {
    if (!pick.length) { setErr('Chọn ít nhất một lớp.'); return; }
    if (!keepTime && Date.parse(closeAt) <= Date.parse(openAt)) { setErr('Giờ đóng đề phải sau giờ mở đề.'); return; }
    setBusy(true);
    setErr(null);
    const ids: string[] = [];
    try {
      for (const cid of pick) {
        const same = cid === exam.classId;
        const copy = copyExamFor(exam, cid, { title: same && title.trim() === exam.title ? `${exam.title} (bản sao)` : title, status, ...(keepTime ? {} : { openAt, closeAt }) });
        const saved = await save.mutateAsync(copy);
        ids.push(saved.id);
      }
      const names = pick.map((id) => classes.find((c) => c.id === id)?.name ?? id).join(', ');
      onDone(`Đã tạo ${ids.length} bản sao cho lớp ${names}${status === 'published' ? ' và giao cho học sinh' : ' (nháp — mở Soạn để giao)'}.`, ids);
    } catch (e) {
      setErr(`${ids.length ? `Đã tạo ${ids.length} bản; ` : ''}lỗi: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title={`Nhân bản / giao cho lớp khác — ${exam.title}`} wide
      footer={<>
        <Btn onClick={onClose}>Huỷ</Btn>
        <Btn kind="primary" icon="check" disabled={busy || !pick.length} onClick={() => void run()} data-testid="dup-run">{busy ? 'Đang tạo…' : `Tạo ${pick.length || ''} bản sao`}</Btn>
      </>}>
      <div className="ex-dup">
        <p className="tc-small tc-muted">Mỗi lớp nhận một đề riêng (cùng câu hỏi, phần tự luận, cài đặt trang, mã đề) — kết quả từng lớp tách riêng. Đề gốc giữ nguyên.</p>
        {err ? <div className="tc-alert tc-alert--error" role="alert">{err}</div> : null}
        <fieldset className="ex-dup__classes">
          <legend>Giao cho lớp</legend>
          {classes.map((c) => (
            <label key={c.id} className="tc-switch">
              <input type="checkbox" checked={pick.includes(c.id)} onChange={() => toggle(c.id)} data-testid="dup-class" />
              Lớp {c.name}
              {c.id === exam.classId ? <span className="tc-chip ex-ml">lớp của đề gốc</span> : null}
              {c.grade !== exam.grade ? <span className="tc-chip tc-chip--warn ex-ml">khối {c.grade} — đề lớp {exam.grade}</span> : null}
            </label>
          ))}
        </fieldset>
        <Field label="Tên đề bản sao"><input className="tc-input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <label className="tc-switch"><input type="checkbox" checked={keepTime} onChange={(e) => setKeepTime(e.target.checked)} /> Giữ giờ mở / đóng như đề gốc</label>
        {!keepTime ? (
          <div className="ex-dates ex-dates--row">
            <Field label="Mở đề"><DateInput type="datetime-local" className="tc-input" value={toLocalInput(new Date(openAt))} onChange={(e) => e.target.value && setOpenAt(new Date(e.target.value).toISOString())} /></Field>
            <Field label="Đóng đề"><DateInput type="datetime-local" className="tc-input" value={toLocalInput(new Date(closeAt))} onChange={(e) => e.target.value && setCloseAt(new Date(e.target.value).toISOString())} /></Field>
          </div>
        ) : null}
        <Field label="Sau khi tạo"><Seg label="Trạng thái bản sao" value={status} onChange={setStatus} options={[{ value: 'draft', label: 'Lưu nháp' }, { value: 'published', label: 'Giao ngay cho lớp' }]} /></Field>
      </div>
    </Dialog>
  );
}
