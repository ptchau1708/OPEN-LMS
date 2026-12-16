/**
 * Theo dõi bài giao gói câu hỏi › Đọc hiểu Đợt 2 (docs/DOC_HIEU.md › Đợt 2):
 *   FluencySection   Đọc to: từng em — số lần, tiếng/phút gần nhất / tốt nhất so với chuẩn lớp; nghe bản ghi, chấm số tiếng
 *                    đọc sai (→ tiếng đúng/phút), ngắt nghỉ, diễn cảm, nhận xét; bỏ bản ghi. Đọc theo cặp: bạn nghe chấm gì.
 *   NotesSection     Ghi chép đọc: dự đoán, ý chính từng đoạn (tỉ lệ chọn đúng lần đầu / câu em viết), sơ đồ ý, câu hỏi em tự đặt.
 *   SupportButton    đặt cách đọc mặc định "Đọc có hỗ trợ" (hồ sơ em) cho cả một nhóm học sinh.
 */
import { useMemo, useState } from 'react';
import {
  FLUENCY_LEVEL_LABEL, FLUENCY_NORM, FLUENCY_RATING_LABEL, FLUENCY_SCALE_LABEL, FLUENCY_SELF_LABEL, fluencyLevel, guideStops, PASSAGE_VERSION_LABEL, PEER_KEYS, PEER_LABEL,
  PEER_SCALE_LABEL, PREDICT_CHECK_LABEL, TEXT_STRUCTURE_LABEL, type FluencyRead, type FluencyRating, type Passage, type QPackReportRow, type ReadingNote,
} from '@openedu/contracts';
import { useForgetAudio, useGradeRead, useReadingReport, useUpdateSettings } from '@openedu/data';
import { Btn, ErrorNote, Loading } from '../../components/common';

const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');
const when = (iso: string) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function FluencySection({ assignmentId, passages, students }: { assignmentId: string; passages: Passage[]; students: QPackReportRow[] }) {
  const on = passages.filter((p) => p.fluency);
  const q = useReadingReport(assignmentId, on.length > 0);
  const [open, setOpen] = useState<string | null>(null);
  if (!on.length) return null;
  const reads = q.data?.reads ?? [];
  const byStudent = new Map<string, FluencyRead[]>();
  for (const r of reads) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r]);
  const grade = on[0]!.grade;
  const [lo, hi] = FLUENCY_NORM[grade];
  const peers = reads.some((r) => r.peer);
  return (
    <section className="tc-card tc-card--flush" data-testid="qp-fluency">
      <div className="tc-card__head ot-pad">
        <h2 className="ot-h2">Đọc to <span className="tc-muted tc-small">({on.map((p) => `“${p.title}”`).join(', ')} · chuẩn lớp {grade}: {lo}–{hi} tiếng/phút)</span></h2>
      </div>
      {q.isLoading ? <Loading /> : q.error ? <div className="ot-pad"><ErrorNote error={q.error} onRetry={() => void q.refetch()} /></div> : (
        <div className="tc-tablewrap">
          <table className="tc-table qp-flu-table" data-testid="qp-fluency-table">
            <thead><tr><th>Học sinh</th><th>Số lần</th><th>Gần nhất</th><th>Tốt nhất</th><th>Mức</th><th>Thầy/cô chấm</th>{peers ? <th>Bạn chấm</th> : null}<th /></tr></thead>
            <tbody>
              {students.map((s) => {
                const list = byStudent.get(s.studentId) ?? [];
                const last = list[0];
                const best = list.reduce((m, r) => Math.max(m, r.rate), 0);
                const lv = last ? fluencyLevel(last.correctRate ?? last.rate, grade) : null;
                const graded = list.find((r) => r.gradedAt);
                const peer = list.find((r) => r.peer)?.peer;
                return (
                  <FluRow key={s.studentId} name={s.name} list={list} open={open === s.studentId} onToggle={() => setOpen(open === s.studentId ? null : s.studentId)}
                    cells={<>
                      <td>{list.length || '—'}</td>
                      <td>{last ? <b>{last.rate}</b> : '—'}{last ? <span className="tc-small tc-muted"> · {when(last.createdAt)}</span> : null}</td>
                      <td>{best || '—'}</td>
                      <td>{lv ? <span className={cx('qp-flu-lv', `is-${lv}`)}>{FLUENCY_LEVEL_LABEL[lv]}</span> : <span className="tc-muted">Chưa đọc</span>}</td>
                      <td>{graded ? <>{graded.correctRate !== undefined ? `${graded.correctRate} tiếng đúng/phút` : 'Đã nhận xét'}</> : list.length ? <span className="tc-warn">Chưa chấm</span> : ''}</td>
                      {peers ? <td data-testid="qp-flu-peer">{peer ? <span title={peerLine(peer)}>{peer.name ?? 'Bạn'}: {peerShort(peer.rating)}</span> : ''}</td> : null}
                    </>} cols={peers ? 8 : 7} />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="ot-pad tc-small tc-muted">Bản ghi chỉ em và thầy/cô của em nghe được; máy giữ 3 bản ghi mới nhất mỗi bài. Tốc độ tính theo bản em đọc (đầy đủ / bản vừa / bản dễ).{peers ? ' Bạn chấm: đọc to rõ ràng · đọc đúng · ngắt nghỉ (3 = tốt, 2 = khá, 1 = cần cố gắng).' : ''}</p>
    </section>
  );
}

/** "3 · 3 · 2" (đọc to rõ ràng · đọc đúng · ngắt nghỉ). */
const peerShort = (r: NonNullable<FluencyRead['peer']>['rating']) => PEER_KEYS.map((k) => r[k] ?? '–').join(' · ');
const peerLine = (p: NonNullable<FluencyRead['peer']>) =>
  PEER_KEYS.filter((k) => p.rating[k]).map((k) => `${PEER_LABEL[k]}: ${PEER_SCALE_LABEL[p.rating[k]!]}`).join(' · ') + (p.note ? ` — “${p.note}”` : '');

function FluRow({ name, list, open, onToggle, cells, cols = 7 }: { name: string; list: FluencyRead[]; open: boolean; onToggle: () => void; cells: React.ReactNode; cols?: number }) {
  return (
    <>
      <tr className={cx(open && 'is-open')}>
        <td><b>{name}</b></td>
        {cells}
        <td>{list.length ? <Btn size="sm" kind="ghost" aria-expanded={open} onClick={onToggle} data-testid="qp-flu-open">{open ? 'Thu gọn' : 'Nghe & chấm'}</Btn> : null}</td>
      </tr>
      {open ? (
        <tr className="qp-flu-detail"><td colSpan={cols}>
          <ul className="qp-flu-reads">{list.map((r, i) => <ReadCard key={r.id} r={r} no={list.length - i} />)}</ul>
        </td></tr>
      ) : null}
    </>
  );
}

function ReadCard({ r, no }: { r: FluencyRead; no: number }) {
  const grade = useGradeRead();
  const forget = useForgetAudio();
  const [errors, setErrors] = useState(r.errors !== undefined ? String(r.errors) : '');
  const [rating, setRating] = useState<FluencyRating>(r.rating ?? {});
  const [comment, setComment] = useState(r.comment ?? '');
  const n = errors.trim() === '' ? null : Math.max(0, Math.min(r.syllables, Math.round(Number(errors) || 0)));
  const preview = n === null ? null : Math.round((Math.max(0, r.syllables - n) * 60) / r.seconds);
  return (
    <li className="qp-flu-read" data-testid="qp-flu-read">
      <p className="qp-flu-read__head">
        <b>Lần {no}</b> · {when(r.createdAt)} · {r.syllables} tiếng{r.version !== 'full' ? ` (${PASSAGE_VERSION_LABEL[r.version].toLowerCase()})` : ''} trong {mmss(r.seconds)} → <b>{r.rate} tiếng/phút</b>
        {r.self ? <span className="tc-muted"> · em tự thấy: {FLUENCY_SELF_LABEL[r.self]}</span> : null}
      </p>
      {r.peer ? <p className="tc-small" data-testid="qp-flu-read-peer">👂 Bạn <b>{r.peer.name ?? ''}</b> nghe chấm — {peerLine(r.peer)}</p> : null}
      {r.audioUrl ? (
        <div className="tc-row tc-wrap qp-flu-read__audio">
          <audio controls preload="none" src={r.audioUrl} data-testid="qp-flu-audio" />
          <Btn size="sm" kind="ghost" icon="trash" disabled={forget.isPending} onClick={() => forget.mutate(r.id)}>Bỏ bản ghi</Btn>
        </div>
      ) : <p className="tc-small tc-muted">{r.audioPath ? 'Đang tạo link nghe…' : 'Không có bản ghi (em chỉ bấm giờ, hoặc bản ghi đã được bỏ).'}</p>}
      <div className="tc-row tc-wrap qp-flu-grade">
        <label className="tc-field qp-flu-grade__n">
          <span className="tc-field__label">Số tiếng đọc sai / bỏ sót</span>
          <input className="tc-input" type="number" min={0} max={r.syllables} value={errors} onChange={(e) => setErrors(e.target.value)} data-testid="qp-flu-errors" />
        </label>
        {(Object.keys(FLUENCY_RATING_LABEL) as (keyof FluencyRating)[]).map((k) => (
          <label key={k} className="tc-field">
            <span className="tc-field__label">{FLUENCY_RATING_LABEL[k]}</span>
            <select className="tc-input" value={rating[k] ?? ''} onChange={(e) => setRating({ ...rating, [k]: e.target.value ? Number(e.target.value) as 1 | 2 | 3 : undefined })} data-testid={`qp-flu-${k}`}>
              <option value="">—</option>
              {([1, 2, 3] as const).map((v) => <option key={v} value={v}>{FLUENCY_SCALE_LABEL[v]}</option>)}
            </select>
          </label>
        ))}
        <label className="tc-field qp-flu-grade__c">
          <span className="tc-field__label">Nhận xét cho em</span>
          <input className="tc-input" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="qp-flu-comment" />
        </label>
        <Btn size="sm" kind="primary" disabled={grade.isPending} onClick={() => grade.mutate({ id: r.id, grade: { errors: n, rating, comment } })} data-testid="qp-flu-save">Lưu</Btn>
      </div>
      {preview !== null ? <p className="tc-small" data-testid="qp-flu-correct">→ {preview} tiếng đọc đúng / phút</p> : null}
      {grade.isSuccess ? <p className="tc-small tc-ok" role="status">Đã lưu.</p> : null}
      <ErrorNote error={grade.error ?? forget.error} />
    </li>
  );
}

export function NotesSection({ assignmentId, passages, students }: { assignmentId: string; passages: Passage[]; students: QPackReportRow[] }) {
  const q = useReadingReport(assignmentId, passages.length > 0);
  const [copied, setCopied] = useState(false);
  const notes = useMemo(() => q.data?.notes ?? [], [q.data]);
  // bài đọc đã soạn hướng dẫn / sơ đồ, hoặc có ghi chép (cách đọc thầy/cô chọn bật bước đoán / tự đặt câu hỏi)
  const guided = passages.filter((p) => p.guide || p.organizer || notes.some((n) => n.passageId === p.id));
  if (!guided.length) return null;
  const nameOf = (n: ReadingNote) => n.studentName ?? students.find((s) => s.studentId === n.studentId)?.name ?? '?';
  return (
    <section className="tc-card tc-card--flush" data-testid="qp-notes">
      <div className="tc-card__head ot-pad"><h2 className="ot-h2">Ghi chép đọc <span className="tc-muted tc-small">({notes.length}/{students.length} em)</span></h2></div>
      {q.isLoading ? <Loading /> : q.error ? <div className="ot-pad"><ErrorNote error={q.error} onRetry={() => void q.refetch()} /></div> : guided.map((p) => {
        const ns = notes.filter((n) => n.passageId === p.id);
        const unit = p.genre === 'tho' ? 'Khổ' : 'Đoạn';
        const qs = ns.filter((n) => n.ownQuestion);
        return (
          <div key={p.id} className="ot-pad qp-notes__psg">
            <h3 className="qp-skl-h3">“{p.title}”</h3>
            {p.guide?.predict || ns.some((n) => n.prediction) ? (
              <details className="qp-notes__block">
                <summary><b>Dự đoán trước khi đọc</b> · {ns.filter((n) => n.prediction).length} em
                  {ns.some((n) => n.predictCheck) ? <> · {(['dung', 'gan', 'khac'] as const).map((k) => `${PREDICT_CHECK_LABEL[k].toLowerCase()} ${ns.filter((n) => n.predictCheck === k).length}`).join(', ')}</> : null}
                </summary>
                <ul>{ns.filter((n) => n.prediction).map((n) => <li key={n.studentId}><b>{nameOf(n)}:</b> {n.prediction}{n.predictCheck ? <span className="tc-muted"> ({PREDICT_CHECK_LABEL[n.predictCheck].toLowerCase()})</span> : null}</li>)}</ul>
              </details>
            ) : null}
            {guideStops(p.guide).map((no) => {
              const c = p.guide?.mainIdeas?.[String(no)];
              const done = ns.filter((n) => n.mainIdeas?.[String(no)]);
              const ok = done.filter((n) => n.mainIdeas?.[String(no)]?.ok);
              return (
                <details key={no} className="qp-notes__block" data-testid="qp-notes-stop">
                  <summary><b>Ý chính {unit.toLowerCase()} {no}</b> · {c?.right ? `${ok.length}/${done.length} em chọn đúng ngay lần đầu` : `${done.length} em đã viết`}</summary>
                  {c?.right ? (
                    <>
                      <p className="tc-small">Ý đúng: “{c.right}”</p>
                      {done.length > ok.length ? <p className="tc-small">Chọn chưa đúng lần đầu: {done.filter((n) => !n.mainIdeas?.[String(no)]?.ok).map((n) => `${nameOf(n)} (“${n.mainIdeas?.[String(no)]?.pick ?? '—'}”)`).join(', ')}</p> : null}
                    </>
                  ) : <ul>{done.map((n) => <li key={n.studentId}><b>{nameOf(n)}:</b> {n.mainIdeas?.[String(no)]?.text}</li>)}</ul>}
                </details>
              );
            })}
            {p.organizer ? (
              <details className="qp-notes__block" data-testid="qp-notes-org">
                <summary><b>Sơ đồ ý — {TEXT_STRUCTURE_LABEL[p.organizer.kind]}</b> · {ns.filter((n) => n.organizer).length} em đã làm
                  {ns.some((n) => n.organizer) ? ` · đúng hết lần đầu: ${ns.filter((n) => n.organizer && n.organizer.correct === n.organizer.total).length} em` : ''}</summary>
                <ul>{ns.filter((n) => n.organizer).map((n) => <li key={n.studentId}><b>{nameOf(n)}:</b> đúng {n.organizer!.correct}/{n.organizer!.total} lần đầu{n.organizer!.tries > 1 ? ` · kiểm tra ${n.organizer!.tries} lần` : ''}</li>)}</ul>
              </details>
            ) : null}
            {p.guide?.ownQuestion || qs.length ? (
              <div className="qp-notes__block" data-testid="qp-notes-questions">
                <p><b>Câu hỏi các em tự đặt</b> ({qs.length}) — dùng để cả lớp thảo luận:</p>
                <ul>{qs.map((n) => <li key={n.studentId}><b>{nameOf(n)}:</b> {n.ownQuestion}</li>)}</ul>
                {qs.length ? (
                  <Btn size="sm" kind="ghost" onClick={() => { void navigator.clipboard?.writeText(qs.map((n) => `- ${n.ownQuestion} (${nameOf(n)})`).join('\n')).then(() => setCopied(true)); }}>
                    {copied ? 'Đã sao chép' : 'Sao chép các câu hỏi'}
                  </Btn>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/** Đặt cách đọc mặc định "Đọc có hỗ trợ" cho cả nhóm (hồ sơ từng em; dùng cho các bài đọc sau, đổi lại trong hồ sơ em). */
export function SupportButton({ students }: { students: { studentId: string; name: string }[] }) {
  const upd = useUpdateSettings();
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [err, setErr] = useState<unknown>(null);
  const run = async () => {
    setState('busy');
    setErr(null);
    try {
      for (const s of students) await upd.mutateAsync({ userId: s.studentId, settings: { readingMode: { mode: 'ho-tro' } } });
      setState('done');
    } catch (e) {
      setErr(e);
      setState('idle');
    }
  };
  return (
    <span className="qp-support-btn">
      <Btn size="sm" disabled={state !== 'idle'} onClick={() => void run()} data-testid="qp-support-on"
        title="Các bài đọc sau: các em trong nhóm đọc bản dễ trước, nghe và dò theo, đọc từng đoạn, dễ đọc… (đổi lại trong hồ sơ từng em)">
        {state === 'busy' ? 'Đang đặt…' : state === 'done' ? `Đã đặt “Đọc có hỗ trợ” cho ${students.length} em` : 'Cho nhóm này “Đọc có hỗ trợ” (các bài sau)'}
      </Btn>
      <ErrorNote error={err} />
    </span>
  );
}
