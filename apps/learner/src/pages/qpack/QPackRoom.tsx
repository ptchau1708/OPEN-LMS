/**
 * Phòng làm gói câu hỏi (app HS): làm hết rồi nộp. Đồng hồ cho cả bài (nếu thầy/cô đặt), bảng câu để nhảy qua lại,
 * nút Gợi ý cách làm (nếu bài cho xem), tự lưu từng câu, hết giờ tự nộp, nộp xong sang trang kết quả (thang 10).
 * Đọc hiểu: khi bài cho xem gợi ý, bấm Gợi ý ở câu có bằng chứng thấy thêm "Câu trả lời ở đoạn N" (bấm → bài đọc cuộn tới đoạn đó).
 * `?sua=<id lần trước>`: "Sửa các câu chưa đúng" — lần làm mới điền sẵn các câu đã đúng, mở ngay câu chưa đúng đầu tiên.
 * Cách đọc (thầy/cô chọn cho bài giao / nhóm / hồ sơ em — SQL 36): bật / tắt các bước đọc, nghe, bản dễ, gợi ý, đọc to.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { groupByPassage, guideStops, readingSetup, type AnyResponse, type Item, type Passage, type PassageVersion, type QPackSession } from '@openedu/contracts';
import { qpackKeys, useGuardOf, useMyNote, useMyReadingPlan, useMyReads, usePassagesForItems, useQPackService, useSaveNote, useSaveRead } from '@openedu/data';
import { ActivityView, isComplete } from '@openedu/activity-engine';
import { AnswerDesk } from '../../components/AnswerDesk';
import { WorkGuard, type WorkGuardHandle } from '../../components/guard/WorkGuard';
import { assistFromSetup, blockLabel, PassageBar, PassageSheet, PassageView, ReadingGate, useReadingLayout, type FluencyProps, type GuidedReading, type PassageFocus } from '@openedu/activity-engine/reading';
import { Button, Icon, Mascot, sfx } from '@openedu/ui';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorState, LoadingScreen } from '../../components/Common';
import { MissingWork, useGoneCheck } from '../../components/Gone';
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
  const [sp] = useSearchParams();
  const fixFrom = sp.get('sua');
  const [kept, setKept] = useState<Set<string>>(new Set());
  const nav = useNavigate();
  const qc = useQueryClient();
  const svc = useQPackService();
  const isGone = useGoneCheck(id);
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
  const guardQ = useGuardOf({ work: 'asg', id });
  const guard = guardQ.guard?.on ? guardQ.guard : null;
  const guardRef = useRef<WorkGuardHandle>(null);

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
        // "Sửa các câu chưa đúng": lần làm mới (chưa có câu trả lời) điền sẵn các câu đã đúng ở lần trước.
        let first = 0;
        if (fixFrom && Object.keys(r).length === 0) {
          try {
            const prev = await svc.result(fixFrom);
            if (off) return;
            const ok = new Set<string>();
            if (prev.assignmentId === id) {
              for (const x of prev.items) {
                const v = prev.responses[x.itemId];
                if (x.correct && v !== null && v !== undefined && sess.items.some((i) => i.id === x.itemId)) { r[x.itemId] = v; ok.add(x.itemId); pending.current.add(x.itemId); }
              }
            }
            setKept(ok);
            first = Math.max(0, sess.items.findIndex((i) => !ok.has(i.id)));
            if (ok.size) setNudge(`Em sửa ${sess.items.length - ok.size} câu chưa đúng nhé — ${ok.size} câu đã đúng được giữ nguyên.`);
          } catch { /* không lấy được lần trước: làm như lần mới */ }
        }
        setS(sess);
        setResp(r);
        setIdx(first);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svc, id, qc]);

  const items = useMemo(() => s?.items ?? [], [s]);
  const cur = items[idx];
  // Đọc hiểu: bài đọc của các câu; BẮT BUỘC đọc hết bài trước khi làm câu của bài đó.
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const psq = usePassagesForItems(ids);
  // cách đọc của em trong bài giao này (lỗi / chưa chạy SQL 36 → theo bài đọc + hồ sơ em)
  const planQ = useMyReadingPlan(id, !!psq.data?.length);
  const choice = planQ.data?.choice;
  const setup = useMemo(() => readingSetup(choice, { listenAlong: settings.listenAlong, easyRead: settings.easyRead, simpleText: settings.simpleText }),
    [choice, settings.listenAlong, settings.easyRead, settings.simpleText]);
  const noListen = guard?.listen === false;
  const assist = useMemo(() => ({ ...assistFromSetup(setup), ...(noListen ? { listen: false, listenOff: true } : {}) }), [setup, noListen]);
  const passageOf = useMemo(() => {
    const m = new Map<string, Passage>();
    for (const p of psq.data ?? []) for (const id of p.itemIds) if (!m.has(id)) m.set(id, p);
    return m;
  }, [psq.data]);
  const groups = useMemo(() => groupByPassage(items, psq.data ?? []), [items, psq.data]);
  const layout = useReadingLayout();
  const [read, setRead] = useState<Record<string, true>>({});
  const [sheet, setSheet] = useState(false);
  const readKey = s ? `oe.qp.read.${s.attemptId}` : '';
  useEffect(() => {
    if (!s || !psq.data) return;
    const r: Record<string, true> = {};
    try { for (const k of JSON.parse(sessionStorage.getItem(readKey) ?? '[]') as string[]) r[k] = true; } catch { /* bỏ qua */ }
    // làm tiếp bài đang dở: bài đọc đã có câu trả lời coi như đã đọc
    for (const p of psq.data) if (p.itemIds.some((id) => (s.answers[id]?.response !== null && s.answers[id]?.response !== undefined) || kept.has(id))) r[p.id] = true;
    setRead((x) => ({ ...r, ...x }));
  }, [s, psq.data, readKey, kept]);
  const markRead = (pid: string): void => {
    setRead((x) => {
      const n = { ...x, [pid]: true as const };
      try { sessionStorage.setItem(readKey, JSON.stringify(Object.keys(n))); } catch { /* bỏ qua */ }
      return n;
    });
    enteredAt.current = Date.now();
    window.scrollTo?.({ top: 0 });
  };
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
      if (await isGone()) setPhase('error');
    }
  }, [s, svc, resp, isGone]);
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
    setFocus(null);
    sfx.tap();
  };
  /* ---------- bằng chứng: "Câu trả lời ở đoạn N" ---------- */
  const [focus, setFocus] = useState<PassageFocus | null>(null);
  /* ---------- Đợt 2: ghi chép đọc (hướng dẫn đọc, sơ đồ ý) + luyện đọc to của bài đọc đang làm ---------- */
  const curPass = cur ? passageOf.get(cur.id) : undefined;
  const isGate = !!curPass && !read[curPass.id];
  const st = setup.steps;
  const wantsNote = !!curPass && isGate && (st
    ? st.predict || st.ownQuestion || (st.stops && guideStops(curPass.guide).length > 0) || (st.organizer && !!curPass.organizer)
    : !!(curPass.guide || curPass.organizer));
  const noteQ = useMyNote(curPass?.id, id, wantsNote);
  const saveNote = useSaveNote();
  const verRef = useRef<Record<string, PassageVersion>>({});
  const fluOn = !!curPass?.fluency && setup.fluency;
  const readsQ = useMyReads(curPass?.id, fluOn);
  const saveRead = useSaveRead();
  const guided: GuidedReading | undefined = curPass && wantsNote ? {
    note: noteQ.data ?? null,
    onNote: (patch) => saveNote.mutate({ passageId: curPass.id, assignmentId: id, version: verRef.current[curPass.id] ?? 'full', ...patch }),
  } : undefined;
  const fluency: FluencyProps | undefined = curPass && fluOn ? {
    grade: curPass.grade,
    history: readsQ.data ?? [],
    onSave: (x) => saveRead.mutateAsync({ passageId: curPass.id, assignmentId: id, ...x }),
    ...(planQ.data?.partners?.length ? { partners: planQ.data.partners } : {}),
  } : undefined;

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
      void guardRef.current?.finish();
      void qc.invalidateQueries({ queryKey: qpackKeys.all });
      void qc.invalidateQueries({ queryKey: ['todayTasks'] });
      qc.setQueryData(qpackKeys.result(r.attemptId), r);
      sfx.correct();
      nav(`${back}/ket-qua/${r.attemptId}`, { replace: true });
      return true;
    } catch (e) {
      if (await isGone()) { setPhase('error'); return false; }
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
  if (phase === 'loading' || guardQ.pending || (phase === 'taking' && ids.length > 0 && (psq.isPending || (planQ.isPending && !!psq.data?.length)))) return <LoadingScreen label="Đang mở bài" />;
  if (phase === 'error') return <MissingWork id={id} message={err}><ErrorState title="Chưa mở được bài này" message={err} extra={<Button size="lg" onClick={() => nav(back)} icon={<Icon name="back" size={24} />}>Quay lại</Button>} /></MissingWork>;
  if (!s || !cur) return <ErrorState message="Bài chưa có câu hỏi." extra={<Button size="lg" onClick={() => nav(back)} icon={<Icon name="back" size={24} />}>Quay lại</Button>} />;

  const doneCount = items.filter((it) => answered(it, resp[it.id])).length;
  const low = left !== null && left < 60_000 * 2;
  const onChange = (v: AnyResponse) => { setResp((r) => ({ ...r, [cur.id]: v })); touch(cur.id); };
  const hintsOn = s.showHints && setup.hints && !guard;
  const hint = hintsOn ? cur.hint?.trim() : '';
  const curP = passageOf.get(cur.id);
  const gate = !!curP && !read[curP.id];
  const evBlocks = hintsOn && curP ? curP.evidence?.[cur.id]?.blocks ?? [] : [];
  const showEvidence = () => {
    sfx.tap();
    setFocus({ blocks: evBlocks, ping: Date.now() });
    if (layout === 'stack') setSheet(true);
  };
  const split = !!curP && !gate && layout === 'split';
  const hasPassages = groups.some((g) => !!g.passage);

  return (
    <WorkGuard ref={guardRef} guard={guard} work={{ work: 'asg', id }} attemptId={s.attemptId} itemId={cur.id} onCollect={submit} canPause={!s.deadlineAt} onAway={(ms) => { enteredAt.current += ms; }}>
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
      <div className={`ln-ex-main${split ? ' is-split' : ''}`}>
        {gate && curP ? (
          <div className="ln-qp-gatewrap">
            {wantsNote && noteQ.isLoading ? <LoadingScreen label="Đang mở bài đọc" /> : (
              <ReadingGate key={curP.id} passage={curP} questions={curP.itemIds.filter((id) => ids.includes(id)).length} onDone={() => markRead(curP.id)} assist={assist}
                guided={guided} fluency={fluency} steps={setup.steps} onVersion={(v) => { verRef.current[curP.id] = v; }} />
            )}
          </div>
        ) : null}
        {split && curP ? <aside className="ln-qp-psg" aria-label="Bài đọc"><PassageView passage={curP} assist={assist} focus={focus} fluency={fluency} /></aside> : null}
        {!gate ? (
        <section className="ln-ex-q" aria-label={`Câu ${idx + 1}`}>
          {curP && layout === 'stack' ? <PassageBar passage={curP} onOpen={() => setSheet(true)} /> : null}
          <div className="ln-ex-q__head">
            <span className="ln-ex-q__no">Câu {idx + 1}<small>/{items.length}</small></span>
            <span className="ln-ot-qtype">{typeLabel(cur.type)}</span>
            {hint || evBlocks.length ? (
              <button type="button" className={`ln-qp-hintbtn${hintOpen[cur.id] ? ' is-on' : ''}`} aria-expanded={!!hintOpen[cur.id]} onClick={() => { sfx.tap(); setHintOpen((h) => ({ ...h, [cur.id]: !h[cur.id] })); }} data-testid="qp-hint">
                <Icon name="hint" size={20} /> Gợi ý
              </button>
            ) : null}
          </div>
          {kept.has(cur.id) ? <p className="ln-qp-kept" data-testid="qp-kept"><Icon name="check" size={18} /> Câu này em đã làm đúng ở lần trước — giữ nguyên câu trả lời.</p> : null}
          {hint && hintOpen[cur.id] ? <p className="ln-qp-hint" role="note" data-testid="qp-hint-text"><Icon name="hint" size={20} /> <span>{hint}</span></p> : null}
          {evBlocks.length && curP && hintOpen[cur.id] ? (
            <button type="button" className="ln-qp-ptr" onClick={showEvidence} data-testid="qp-evidence">
              <span aria-hidden="true">📍</span> Câu trả lời ở <b>{blockLabel(curP, evBlocks)}</b> — <u>xem trong bài</u>
            </button>
          ) : null}
          <div className="ln-ex-q__body">
            <AnswerDesk><ActivityView key={cur.id} item={cur} value={resp[cur.id]} onChange={onChange} bigText={settings.bigText} /></AnswerDesk>
          </div>
          <footer className="ln-ex-q__nav">
            <Button size="lg" variant="secondary" disabled={idx === 0} icon={<Icon name="back" size={24} />} onClick={() => goto(idx - 1)}>Câu trước</Button>
            {idx < items.length - 1
              ? <Button size="lg" onClick={() => goto(idx + 1)} data-testid="qp-next">Câu tiếp <Icon name="next" size={24} /></Button>
              : <Button size="lg" onClick={() => { leaveQuestion(); setConfirm(true); }} data-testid="qp-finish">Xong — Nộp bài</Button>}
          </footer>
        </section>
        ) : null}
        {/* Điện thoại: đang đọc bài thì ẩn bảng câu cho bài đọc chiếm trọn màn hình. */}
        <aside className={`ln-ex-nav${gate && layout === 'stack' ? ' is-reading' : ''}`} aria-label="Bảng câu hỏi">
          <p className="ln-ex-nav__sum">Đã làm <b>{doneCount}</b>/{items.length}</p>
          {groups.map((g) => (
            <div key={g.start} className="ln-qp-navgroup">
              {hasPassages ? <p className="ln-qp-navlabel">{g.passage ? `📖 ${g.passage.title}` : 'Câu khác'}</p> : null}
              <div className="ln-ex-grid ln-ot-grid">
                {g.items.map((it, k) => {
                  const i = g.start + k;
                  return (
                    <button key={it.id} type="button" onClick={() => goto(i)} aria-current={i === idx ? 'step' : undefined}
                      aria-label={`Câu ${i + 1}${answered(it, resp[it.id]) ? ', đã làm' : ', chưa làm'}`}
                      className={`${answered(it, resp[it.id]) ? 'is-done' : ''} ${i === idx ? 'is-cur' : ''} ${kept.has(it.id) ? 'is-kept' : ''}`}>{i + 1}</button>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="ln-ex-legend"><i className="is-done" /> đã làm</p>
        </aside>
      </div>
      {sheet && curP ? <PassageSheet passage={curP} backLabel={`Đóng — về câu ${idx + 1}`} onClose={() => setSheet(false)} assist={assist} focus={focus} fluency={fluency} /> : null}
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
    </WorkGuard>
  );
}
