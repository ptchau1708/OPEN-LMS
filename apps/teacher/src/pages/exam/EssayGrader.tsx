/**
 * GV chấm phần tự luận dài của đề kiểm tra (docs/PHASE6_EXAM.md §7).
 * Xem bài gõ / ảnh / PDF của em, đối chiếu hướng dẫn chấm, nhập điểm (bội 0,25) + nhận xét.
 * Điểm cộng vào phần máy chấm; thang 10 làm tròn theo TT27 (thấp nhất 0).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Exam, ExamAttempt, ExamEssay, ExamEssayAnswer, ExamReportStudent } from '@openedu/contracts';
import { cleanEssayPoints, useGradeEssays } from '@openedu/data';
import { Avatar, Btn, Dialog, DraftNote, Seg } from '../../components/common';
import { dropDraft, readDraft, writeDraft } from '../../lib/draft';
import { fmtDateTime } from '../../lib/format';
import { fmtPoints } from './shared';

type Draft = Record<string, { points: string; comment: string }>;

const num = (s: string) => Number(s.replace(',', '.'));

function draftOf(exam: Exam, a: ExamAttempt | null): Draft {
  const out: Draft = {};
  for (const e of exam.essays ?? []) {
    const g = a?.essayGrades?.[e.id];
    out[e.id] = { points: g ? String(g.points).replace('.', ',') : '', comment: g?.comment ?? '' };
  }
  return out;
}

/** Đề bài một câu tự luận, kèm hướng dẫn chấm. */
export function EssayTask({ essay: e, title }: { essay: ExamEssay; title: string }) {
  return (
    <div className="ex-grade__task">
      <h3 className="tc-h3">{title} <span className="tc-muted tc-small">({fmtPoints(e.points)} điểm)</span></h3>
      <p className="ex-pre">{e.prompt}</p>
      {e.image ? <img className="ex-grade__img" src={e.image} alt="Hình của đề" /> : null}
      {e.guide ? <details open className="ex-guide"><summary>Hướng dẫn chấm (chỉ thầy/cô thấy)</summary><p className="ex-pre">{e.guide}</p></details> : null}
    </div>
  );
}

/** Bài em gõ, ảnh, PDF em nộp. */
export function EssayAnswer({ answer: ans, none }: { answer?: ExamEssayAnswer; none: string }) {
  return (
    <div className="ex-grade__ans">
      <h4 className="ex-h4">Bài của em</h4>
      {ans?.text?.trim() ? <div className="ex-pre ex-grade__text" data-testid="essay-student-text">{ans.text}</div> : null}
      {ans?.files?.length ? (
        <div className="ex-grade__files">
          {ans.files.map((f, k) => f.kind === 'image'
            ? <a key={k} href={f.url} target="_blank" rel="noreferrer" title={f.name}><img src={f.url} alt={`Ảnh bài làm ${k + 1}`} /></a>
            : <a key={k} className="tc-btn tc-btn--sm" href={f.url} target="_blank" rel="noreferrer">PDF: {f.name}</a>)}
        </div>
      ) : null}
      {!ans?.text?.trim() && !ans?.files?.length ? <p className="tc-muted">{none}</p> : null}
      {ans?.savedAt ? <p className="tc-small tc-muted">Lưu lần cuối {fmtDateTime(ans.savedAt)}</p> : null}
    </div>
  );
}

/** Em làm nhiều lần: chọn lần để xem, để chấm. Lần có dấu sao là lần được tính điểm. */
export function TryPicker({ tries, counted, value, onChange }: { tries: ExamAttempt[]; counted?: string; value: string; onChange: (id: string) => void }) {
  const text = (a: ExamAttempt) => (a.status !== 'submitted' ? 'đang làm' : typeof a.score10 === 'number' ? `${a.score10} điểm` : 'chưa chấm tự luận');
  return <div className="ex-tries"><Seg label="Lần làm" value={value} onChange={onChange} options={tries.map((x) => ({ value: x.id, label: `Lần ${x.attemptNo}: ${text(x)}${x.id === counted ? ', đang tính' : ''}` }))} /></div>;
}

/** Danh sách bài cần / đã chấm tự luận (đã nộp). */
export function essayQueue(students: ExamReportStudent[]): ExamReportStudent[] {
  return students.filter((s) => s.attempt?.status === 'submitted');
}

export function EssayGrader({ exam, students, startId, startTry, onClose, onSaved }: { exam: Exam; students: ExamReportStudent[]; startId: string | null; /** Mở đúng lần làm đang xem. */ startTry?: string; onClose: () => void; onSaved: (msg: string) => void }) {
  const queue = useMemo(() => essayQueue(students), [students]);
  const [cur, setCur] = useState<string | null>(startId);
  useEffect(() => setCur(startId), [startId]);
  const idx = queue.findIndex((s) => s.student.id === cur);
  const s = idx >= 0 ? queue[idx] : undefined;
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(startTry ?? null), [startId, startTry]);
  const tries = (s?.tries ?? []).filter((x) => x.status === 'submitted');
  const a = tries.find((x) => x.id === pick) ?? s?.attempt ?? null;
  const essays = exam.essays ?? [];
  const [draft, setDraft] = useState<Draft>({});
  const [err, setErr] = useState<string | null>(null);
  const grade = useGradeEssays();
  const draftKey = a ? `tu-luan:${exam.id}:${a.id}` : '';
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    const mine = draftKey ? readDraft<Draft>(draftKey) : null;
    setDraft(mine ?? draftOf(exam, a)); setRestored(!!mine); setErr(null);
  }, [exam, s?.student.id, a?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Giữ phần đang chấm trên máy tới khi bấm Lưu. */
  const put = (id: string, v: Draft[string]) => { const next = { ...draft, [id]: v }; setDraft(next); if (draftKey) writeDraft(draftKey, next); };
  const go = (d: number) => {
    const n = queue[idx + d];
    if (n) setCur(n.student.id);
  };
  const nextPending = () => queue.slice(idx + 1).find((x) => x.attempt?.essayPending) ?? queue.slice(0, Math.max(0, idx)).find((x) => x.attempt?.essayPending);

  const save = (andNext: boolean) => {
    if (!a) return;
    setErr(null);
    const grades: Record<string, { points: number; comment?: string }> = {};
    try {
      for (const e of essays) {
        const d = draft[e.id];
        if (!d || d.points.trim() === '') continue;
        const p = cleanEssayPoints(num(d.points), e.points);
        grades[e.id] = { points: p, ...(d.comment.trim() ? { comment: d.comment.trim().slice(0, 2000) } : {}) };
      }
    } catch (x) {
      setErr((x as Error).message);
      return;
    }
    if (!Object.keys(grades).length) { setErr('Nhập điểm ít nhất một câu.'); return; }
    grade.mutate({ attemptId: a.id, grades }, {
      onSuccess: (res) => {
        dropDraft(draftKey); setRestored(false);
        const name = s?.student.name ?? '';
        onSaved(res.essayPending ? `Đã lưu điểm tự luận của ${name} (còn câu chưa chấm).` : `Đã chấm xong ${name}: ${res.score10 ?? '–'} điểm.`);
        if (andNext) {
          const n = nextPending();
          if (n) setCur(n.student.id); else onClose();
        }
      },
      onError: (x) => setErr((x as Error).message),
    });
  };

  const autoScore = a?.results ? a.results.reduce((x, r) => x + r.earned, 0) : 0;
  const autoMax = a?.results ? a.results.reduce((x, r) => x + r.points, 0) : 0;
  const essaySum = essays.reduce((x, e) => { const v = num(draft[e.id]?.points ?? ''); return x + (Number.isFinite(v) && draft[e.id]?.points.trim() ? Math.min(e.points, Math.max(0, v)) : 0); }, 0);

  return (
    <Dialog open={!!s} onClose={onClose} title={s ? `Chấm tự luận — ${s.student.name}` : ''} full
      footer={s ? <>
        <span className="tc-small tc-muted ex-grow">Bài {idx + 1}/{queue.length} · Máy chấm {fmtPoints(autoScore)}/{fmtPoints(autoMax)} + tự luận {fmtPoints(essaySum)}</span>
        <Btn icon="back" disabled={idx <= 0} onClick={() => go(-1)}>Em trước</Btn>
        <Btn icon="next" disabled={idx >= queue.length - 1} onClick={() => go(1)}>Em sau</Btn>
        <Btn disabled={grade.isPending} onClick={() => save(false)}>Lưu</Btn>
        <Btn kind="primary" icon="check" disabled={grade.isPending} onClick={() => save(true)} data-testid="essay-save-next">Lưu &amp; em tiếp theo</Btn>
      </> : null}>
      {s && a ? (
        <div className="ex-grade">
          <p className="tc-row tc-small tc-muted"><Avatar mascot={s.student.avatarMascot} color={s.student.avatarColor} size={28} /> Nộp {fmtDateTime(a.submittedAt ?? undefined)} · đề {a.variant}{a.essayPending ? <span className="tc-chip tc-chip--warn ex-ml">Chờ chấm tự luận</span> : <span className="tc-chip tc-chip--ok ex-ml">Đã chấm · {a.score10} điểm</span>}</p>
          {err ? <div className="tc-alert tc-alert--error" role="alert">{err}</div> : null}
          {tries.length > 1 ? (
            <div className="tc-stack" data-testid="essay-tries">
              <TryPicker tries={tries} counted={s.attempt?.id} value={a.id} onChange={setPick} />
              <p className="tc-small tc-muted">Em làm {tries.length} lần. Thầy/cô chỉ cần chấm một lần, điểm của em lấy theo lần đã chấm. Chấm nhiều lần thì lấy lần mới nhất.</p>
            </div>
          ) : null}
          {restored ? <DraftNote onDrop={() => { dropDraft(draftKey); setDraft(draftOf(exam, a)); setRestored(false); }}>Còn phần chấm dở của em này, chưa lưu.</DraftNote> : null}
          {essays.map((e, i) => {
            const ans = a.essayAnswers?.[e.id];
            const d = draft[e.id] ?? { points: '', comment: '' };
            return (
              <section key={e.id} className="ex-grade__q">
                <EssayTask essay={e} title={`Câu tự luận ${i + 1}`} />
                <EssayAnswer answer={ans} none="Em không nộp bài câu này (có thể cho 0 điểm)." />
                <div className="ex-grade__mark">
                  <label className="tc-field">
                    <span className="tc-field__label">Điểm (0 – {fmtPoints(e.points)}, bội 0,25)</span>
                    <input className="tc-input" inputMode="decimal" value={d.points} placeholder="Chưa chấm" data-testid="essay-points"
                      onChange={(ev) => put(e.id, { ...d, points: ev.target.value })} />
                  </label>
                  <div className="ex-quick">
                    {[0, e.points / 2, e.points].map((v) => <Btn key={v} size="sm" onClick={() => put(e.id, { ...d, points: fmtPoints(v) })}>{fmtPoints(v)}</Btn>)}
                  </div>
                  <label className="tc-field">
                    <span className="tc-field__label">Nhận xét cho em (không bắt buộc)</span>
                    <textarea className="tc-input" rows={3} maxLength={2000} value={d.comment}
                      onChange={(ev) => put(e.id, { ...d, comment: ev.target.value })} />
                  </label>
                </div>
              </section>
            );
          })}
        </div>
      ) : null}
    </Dialog>
  );
}
