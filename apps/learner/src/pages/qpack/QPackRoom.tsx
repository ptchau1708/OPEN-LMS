/**
 * Phòng làm gói câu hỏi (app HS): làm hết rồi nộp. Đồng hồ cho cả bài (nếu thầy/cô đặt), bảng câu để nhảy qua lại,
 * nút Gợi ý cách làm (nếu bài cho xem), tự lưu từng câu, hết giờ tự nộp, nộp xong sang trang kết quả (thang 10).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { AnyResponse, Item, QPackSession } from '@openedu/contracts';
import { qpackKeys, useQPackService } from '@openedu/data';
import { ActivityView, isComplete } from '@openedu/activity-engine';
import { Button, Icon, Mascot, sfx } from '@openedu/ui';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorState, LoadingScreen } from '../../components/Common';
import { errText, resolveSettings, useMe } from '../../lib/util';
import { useAutoSubmit } from '../../lib/autoSubmit';
import { fmtClock, typeLabel } from '../onthi/shared';
import '../exam/exam.css';
import '../onthi/onthi.css';
import './qpack.css';

const answered = (it: Item | undefined, r: AnyResponse | undefined) => {
  if (!it || r === undefined || r === null) return false;
  try { return isComplete(it, r); } catch { return true; }
};

export default function QPackRoom() {
  const { id = '' } = useParams();
  const me = useMe();
  const settings = resolveSettings(me);
  const nav = useNavigate();
  const qc = useQueryClient();
  const svc = useQPackService();
  const back = `/goi-cau-hoi/${encodeURIComponent(id)}`;

  const [phase, setPhase] = useState<'loading' | 'taking' | 'error'>('loading');
  const [err, setErr] = useState('');
  const [s, setS] = useState<QPackSession | null>(null);
  const [idx, setIdx] = useState(0);
  const [resp, setResp] = useState<Record<string, AnyResponse>>({});
  const [hintOpen, setHintOpen] = useState<Record<string, boolean>>({});
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [nudge, setNudge] = useState<string | null>(null);
  const skew = useRef(0);
  const msRef = useRef<Record<string, number>>({});
  const enteredAt = useRef(Date.now());
  const pending = useRef<Set<string>>(new Set());

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const sess = await svc.start(id);
        if (off) return;
        skew.current = Date.parse(sess.serverNow) - Date.now();
        const r: Record<string, AnyResponse> = {};
        for (const [k, a] of Object.entries(sess.answers)) {
          if (a.response !== null && a.response !== undefined) r[k] = a.response;
          msRef.current[k] = a.ms;
        }
        setS(sess);
        setResp(r);
        enteredAt.current = Date.now();
        setPhase('taking');
        void qc.invalidateQueries({ queryKey: qpackKeys.state(id) });
      } catch (e) {
        if (off) return;
        setErr(errText(e));
        setPhase('error');
      }
    })();
    return () => { off = true; };
  }, [svc, id, qc]);

  const items = s?.items ?? [];
  const cur = items[idx];
  const deadline = s?.deadlineAt ? Date.parse(s.deadlineAt) - skew.current : null;
  const left = deadline === null ? null : deadline - now;
  const startedAt = s ? Date.parse(s.startedAt) - skew.current : now;

  /* ---------- lưu ---------- */
  const flush = useCallback(async () => {
    if (!s) return;
    const ids = [...pending.current];
    if (!ids.length) return;
    setSaveState('saving');
    try {
      for (const k of ids) {
        await svc.saveAnswer(s.attemptId, k, { response: resp[k] ?? null, ms: msRef.current[k] ?? 0 });
        pending.current.delete(k);
      }
      setSaveState('saved');
    } catch {
      setSaveState('offline');
    }
  }, [s, svc, resp]);
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    if (phase !== 'taking' || !pending.current.size) return;
    const t = window.setTimeout(() => void flushRef.current(), 700);
    return () => window.clearTimeout(t);
  }, [resp, phase]);
  const touch = (k: string) => pending.current.add(k);

  const leaveQuestion = useCallback(() => {
    if (!cur) return;
    msRef.current[cur.id] = (msRef.current[cur.id] ?? 0) + (Date.now() - enteredAt.current);
    enteredAt.current = Date.now();
    touch(cur.id);
  }, [cur]);
  const goto = (i: number) => {
    if (!s || i < 0 || i >= items.length || i === idx) return;
    leaveQuestion();
    setIdx(i);
    sfx.tap();
  };

  /* ---------- đồng hồ, tự nộp ---------- */
  useEffect(() => {
    if (phase !== 'taking') return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [phase]);

  const submit = useCallback(async (): Promise<boolean> => {
    if (!s || submitting) return false;
    setSubmitting(true);
    leaveQuestion();
    try {
      await flushRef.current();
      const r = await svc.submit(s.attemptId);
      void qc.invalidateQueries({ queryKey: qpackKeys.all });
      void qc.invalidateQueries({ queryKey: ['todayTasks'] });
      qc.setQueryData(qpackKeys.result(r.attemptId), r);
      sfx.correct();
      nav(`${back}/ket-qua/${r.attemptId}`, { replace: true });
      return true;
    } catch (e) {
      setConfirm(false);
      setNudge(errText(e, 'Chưa nộp được bài. Em bấm Nộp bài lần nữa nhé.'));
      return false;
    } finally {
      setSubmitting(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, submitting, svc, leaveQuestion, qc, nav, back]);
  const warned = useRef<Record<number, boolean>>({});
  useEffect(() => {
    if (phase !== 'taking' || !s || left === null || left <= 0) return;
    for (const m of [5, 1]) if (left <= m * 60_000 && !warned.current[m] && (s.deadlineAt ? Date.parse(s.deadlineAt) - Date.parse(s.startedAt) : 0) > m * 60_000) { warned.current[m] = true; setNudge(`Còn ${m} phút nữa. Em kiểm tra lại các câu chưa làm nhé!`); }
  }, [left, phase, s]);
  useAutoSubmit(phase === 'taking' && !!s && left !== null && left <= 0, submit);

  /* ---------- giao diện ---------- */
  if (phase === 'loading') return <LoadingScreen label="Đang mở bài" />;
  if (phase === 'error') return <ErrorState message={err} onRetry={() => nav(back)} extra={null} />;
  if (!s || !cur) return <ErrorState message="Bài chưa có câu hỏi." onRetry={() => nav(back)} />;

  const doneCount = items.filter((it) => answered(it, resp[it.id])).length;
  const low = left !== null && left < 60_000 * 2;
  const onChange = (v: AnyResponse) => { setResp((r) => ({ ...r, [cur.id]: v })); touch(cur.id); };
  const hint = s.showHints ? cur.hint?.trim() : '';

  return (
    <div className="ln-ex-take ln-ot-room ln-qp">
      <header className="ln-ex-bar ln-ot-bar">
        <span className="ln-ex-bar__title">{s.title}{s.attemptNo > 1 ? ` · lần ${s.attemptNo}` : ''}</span>
        {left !== null ? (
          <span className={`ln-ex-clock ${low ? 'is-low' : ''}`} role="timer" aria-label={`Còn ${fmtClock(left)}`}><Icon name="clock" size={22} /> {fmtClock(left)}</span>
        ) : (
          <span className="ln-ex-clock" aria-label={`Đã làm ${fmtClock(now - startedAt)}`}><Icon name="clock" size={22} /> {fmtClock(now - startedAt)}</span>
        )}
        <span className="ln-ex-save" aria-live="polite">{saveState === 'saving' ? 'Đang lưu…' : saveState === 'saved' ? 'Đã lưu' : saveState === 'offline' ? 'Chưa lưu được — máy thử lại' : ''}</span>
        <Button size="md" variant="secondary" onClick={() => { leaveQuestion(); setConfirm(true); }} data-testid="qp-submit-open">Nộp bài</Button>
      </header>
      {nudge ? <div className="ln-alert ln-ex-nudge" role="status" onClick={() => setNudge(null)}><Icon name="hint" size={22} /> {nudge}</div> : null}
      <div className="ln-ex-main">
        <section className="ln-ex-q" aria-label={`Câu ${idx + 1}`}>
          <div className="ln-ex-q__head">
            <span className="ln-ex-q__no">Câu {idx + 1}<small>/{items.length}</small></span>
            <span className="ln-ot-qtype">{typeLabel(cur.type)}</span>
            {hint ? (
              <button type="button" className={`ln-qp-hintbtn${hintOpen[cur.id] ? ' is-on' : ''}`} aria-expanded={!!hintOpen[cur.id]} onClick={() => { sfx.tap(); setHintOpen((h) => ({ ...h, [cur.id]: !h[cur.id] })); }} data-testid="qp-hint">
                <Icon name="hint" size={20} /> Gợi ý
              </button>
            ) : null}
          </div>
          {hint && hintOpen[cur.id] ? <p className="ln-qp-hint" role="note" data-testid="qp-hint-text"><Icon name="hint" size={20} /> <span>{hint}</span></p> : null}
          <div className="ln-ex-q__body">
            <ActivityView key={cur.id} item={cur} value={resp[cur.id]} onChange={onChange} bigText={settings.bigText} />
          </div>
          <footer className="ln-ex-q__nav">
            <Button size="lg" variant="secondary" disabled={idx === 0} icon={<Icon name="back" size={24} />} onClick={() => goto(idx - 1)}>Câu trước</Button>
            {idx < items.length - 1
              ? <Button size="lg" onClick={() => goto(idx + 1)} data-testid="qp-next">Câu tiếp <Icon name="next" size={24} /></Button>
              : <Button size="lg" onClick={() => { leaveQuestion(); setConfirm(true); }} data-testid="qp-finish">Xong — Nộp bài</Button>}
          </footer>
        </section>
        <aside className="ln-ex-nav" aria-label="Bảng câu hỏi">
          <p className="ln-ex-nav__sum">Đã làm <b>{doneCount}</b>/{items.length}</p>
          <div className="ln-ex-grid ln-ot-grid">
            {items.map((it, i) => (
              <button key={it.id} type="button" onClick={() => goto(i)} aria-current={i === idx ? 'step' : undefined}
                aria-label={`Câu ${i + 1}${answered(it, resp[it.id]) ? ', đã làm' : ', chưa làm'}`}
                className={`${answered(it, resp[it.id]) ? 'is-done' : ''} ${i === idx ? 'is-cur' : ''}`}>{i + 1}</button>
            ))}
          </div>
          <p className="ln-ex-legend"><i className="is-done" /> đã làm</p>
        </aside>
      </div>
      {confirm ? (
        <div className="ln-ex-scrim" role="dialog" aria-modal="true" aria-label="Nộp bài">
          <div className="ln-ex-confirm">
            <Mascot id="nghe" mood="think" size={90} title="" />
            <h2 className="ln-h2">Em nộp bài nhé?</h2>
            <p>Em đã làm <b>{doneCount}</b>/{items.length} câu.{items.length - doneCount > 0 ? <> Còn <b>{items.length - doneCount}</b> câu chưa làm.</> : null}</p>
            <p className="ln-ex-hint">{left !== null ? `Còn ${fmtClock(left)}. ` : ''}Nộp rồi thì không sửa được nữa.</p>
            <div className="ln-ex-introact">
              <Button size="lg" variant="secondary" onClick={() => { enteredAt.current = Date.now(); setConfirm(false); }}>Làm tiếp</Button>
              <Button size="lg" disabled={submitting} onClick={() => void submit()} data-testid="qp-submit">{submitting ? 'Đang nộp…' : 'Nộp bài'}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
