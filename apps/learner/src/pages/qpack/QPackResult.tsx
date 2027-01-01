/**
 * Kết quả một lần làm gói câu hỏi (app HS): điểm thang 10, đúng / sai / bỏ, xem lại từng câu.
 * Đáp án + lời giải chi tiết chỉ hiện khi bài giao cho xem (theo cài đặt của thầy/cô).
 * Đọc hiểu: mỗi câu có "Câu trả lời ở đoạn N" + đoạn văn (câu trích tô màu khi được xem đáp án).
 * "Sửa các câu chưa đúng": làm lượt mới, các câu đã đúng điền sẵn (QPackRoom ?sua=).
 * Luyện đọc to (bài đọc có bật): đọc lặp lại 2–3 lần ngay tại trang kết quả.
 */
import { Fragment, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { readingSetup, type Item, type Passage, type QPackItemResult, type QPackResult, type QPackState } from '@openedu/contracts';
import { fmtScore10, useItemsByIds, useMyReadingPlan, useMyReads, usePassagesForItems, useQPackResult, useQPackState, useSaveRead } from '@openedu/data';
import { ActivityView, SpellingNote, withSpelling } from '@openedu/activity-engine';
import { AnswerDesk } from '../../components/AnswerDesk';
import { assistFromSetup, EvidenceView, PassageView } from '@openedu/activity-engine/reading';
import { Button, Confetti, Icon, MascotBubble, sfx } from '@openedu/ui';
import { ErrorState, LoadingScreen, TopBack } from '../../components/Common';
import { MissingWork } from '../../components/Gone';
import { resolveSettings, useMe } from '../../lib/util';
import { fmtTime, typeLabel } from '../onthi/shared';
import { revealLine } from './QPackPage';
import '../onthi/onthi.css';
import './qpack.css';

export default function QPackResultPage() {
  const { id = '', attemptId = '' } = useParams();
  const q = useQPackResult(attemptId);
  const st = useQPackState(id);
  if (q.isPending) return <LoadingScreen label="Đang chấm bài" />;
  if (q.isError || !q.data) return <MissingWork id={id} message={(q.error as Error | null)?.message}><ErrorState message={(q.error as Error | null)?.message ?? 'Chưa tải được kết quả.'} onRetry={() => void q.refetch()} /></MissingWork>;
  return <Body r={q.data} s={st.data} />;
}

function Body({ r, s }: { r: QPackResult; s?: QPackState }) {
  const me = useMe();
  const nav = useNavigate();
  const back = `/goi-cau-hoi/${encodeURIComponent(r.assignmentId)}`;
  const ids = useMemo(() => r.items.map((x) => x.itemId), [r.items]);
  const itemsQ = useItemsByIds(ids);
  const psq = usePassagesForItems(ids);
  const passageOf = useMemo(() => {
    const m = new Map<string, Passage>();
    for (const p of psq.data ?? []) for (const id of p.itemIds) if (!m.has(id)) m.set(id, p);
    return m;
  }, [psq.data]);
  const [open, setOpen] = useState<string | null>(null);
  const [onlyWrong, setOnlyWrong] = useState(!r.canReveal);
  const good = r.score >= 8;
  // Em làm nhiều lần: thầy/cô đã chấm lần khác thì câu viết của lần này không còn chờ nữa.
  const other = r.pending && r.gradedNo ? r.gradedNo : 0;
  const pend = other ? 0 : r.pending ?? 0;
  const msg = other ? `Em đã nộp bài! Câu viết thầy/cô đã chấm ở lần ${other} của em.` : pend ? `Em đã nộp bài! Còn ${pend} câu viết thầy/cô sẽ chấm sau, điểm có thể tăng thêm.`
    : r.score >= 10 ? 'Tuyệt vời! Em làm đúng hết rồi!'
    : good ? 'Em làm tốt lắm! Xem lại câu chưa đúng nhé.'
      : r.score >= 5 ? 'Em đã cố gắng! Xem lại các câu chưa đúng rồi làm lại nhé.'
        : 'Mình cùng xem lại bài nhé. Em làm lại sẽ tốt hơn!';
  const list = r.items.filter((x) => !onlyWrong || !x.correct);
  const canAgain = !!s?.canStart;
  const canFix = canAgain && !s?.inProgress && r.correct > 0 && r.wrong + r.skipped > 0;
  const left = s?.attemptsLeft !== null && s?.attemptsLeft !== undefined ? ` (còn ${s.attemptsLeft} lượt)` : '';

  return (
    <div className="ln-page ln-ot ln-qp">
      <TopBack title={r.title} to={back} />
      <Confetti show={r.score >= 10} />
      <section className="ln-ot-score" aria-label="Kết quả">
        <MascotBubble mascot={me.avatarMascot} mood={good ? 'happy' : 'think'}>{msg}</MascotBubble>
        <div className="ln-ot-score__big" data-testid="qp-score"><b>{fmtScore10(r.score)}</b><span>/10 điểm</span></div>
        <p className="ln-ot-score__tags">
          <span>Lần {r.attemptNo}</span>
          {r.best > 0 ? <span className="is-star"><Icon name="trophy" size={18} /> Cao nhất {fmtScore10(r.best)}</span> : null}
          <span><Icon name="clock" size={18} /> {fmtTime(r.durationMs)}</span>
        </p>
        <p className="ln-ot-score__counts"><span>Đúng <b>{r.correct}</b></span><span>Chưa đúng <b>{r.wrong}</b></span><span>Bỏ trống <b>{r.skipped}</b></span>{pend ? <span className="is-pend" data-testid="qp-pending">Chờ thầy/cô chấm <b>{pend}</b></span> : null}</p>
        {s ? <p className="ln-qp-reveal" data-testid="qp-result-reveal"><Icon name="eye" size={20} /> {revealLine(s)}</p> : null}
        <div className="ln-ex-introact">
          {canFix ? (
            <Button size="lg" icon={<Icon name="pencil" size={24} />} onClick={() => { sfx.tap(); nav(`${back}/lam?sua=${encodeURIComponent(r.attemptId)}`); }} data-testid="qp-fix"
              title="Làm lượt mới: các câu đã đúng được giữ nguyên, em chỉ cần sửa câu chưa đúng">
              Sửa {r.wrong + r.skipped} câu chưa đúng{left}
            </Button>
          ) : null}
          {canAgain ? (
            <Button size="lg" variant={canFix ? 'secondary' : 'primary'} icon={<Icon name="retry" size={24} />} onClick={() => { sfx.tap(); nav(`${back}/lam`); }} data-testid="qp-again">
              {s?.inProgress ? 'Làm tiếp' : `Làm lại từ đầu${left}`}
            </Button>
          ) : null}
          <Button size="lg" variant="secondary" onClick={() => nav(back)} data-testid="qp-back">Về bài được giao</Button>
        </div>
      </section>

      {(psq.data ?? []).filter((p) => p.fluency).map((p) => <FluencyPractice key={p.id} passage={p} assignmentId={r.assignmentId} />)}

      <h2 className="ln-h2 ln-ot-h">Xem lại bài{r.canReveal ? ' — có đáp án và lời giải' : ''}</h2>
      <label className="ln-ot-check"><input type="checkbox" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} /> Chỉ hiện câu chưa đúng và câu bỏ trống</label>
      {list.length === 0 ? <p className="k-muted">Em làm đúng hết rồi!</p> : null}
      <ol className="ln-ot-review" data-testid="qp-review">
        {list.map((x, li) => {
          const no = r.items.indexOf(x) + 1;
          const pg = passageOf.get(x.itemId);
          const pgHead = pg && passageOf.get(list[li - 1]?.itemId ?? '')?.id !== pg.id;
          const it = itemsQ.data?.[x.itemId];
          const isOpen = open === x.itemId;
          const state = x.pending ? (other ? `Đã chấm ở lần ${other}` : 'Chờ thầy/cô chấm') : x.correct ? 'Đúng' : !x.answered && !x.manual ? 'Bỏ trống' : x.spelling?.only && !x.manual ? 'Sai chính tả' : x.fraction > 0 ? 'Đúng một phần' : 'Chưa đúng';
          return (
            <Fragment key={x.itemId}>
            {pgHead && pg ? (
              <li className="ln-qp-rvpsgrow">
                <details className="ln-qp-rvpsg" data-testid="qp-review-passage">
                  <summary>📖 Bài đọc: {pg.title} — bấm để đọc lại</summary>
                  <PassageView passage={pg} headingLevel={3} />
                </details>
              </li>
            ) : null}
            <li className={`ln-ot-review__row ${x.pending ? 'is-pend' : x.correct ? 'is-ok' : x.answered || x.manual ? 'is-try' : 'is-skip'}`}>
              <button type="button" className="ln-ot-review__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.itemId)}>
                <span className="ln-ot-review__no">Câu {no}</span>
                <span className="ln-ot-review__type">{typeLabel(x.type)}</span>
                <span className="ln-ot-review__state">{state}{x.points && !x.pending ? ` · ${fmtScore10(x.earned)}/${fmtScore10(x.points)}` : ''}{x.comment ? ' 💬' : ''}</span>
                <Icon name="chevron" size={20} className="ln-ot-review__chev" />
              </button>
              {isOpen ? (it ? <ReviewItem item={it} r={r} showHint={!!s?.settings.showHints} res={x} passage={pg} /> : <p className="k-muted">Đang tải câu hỏi…</p>) : null}
            </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}

/** Luyện đọc to lại bài đọc (đọc lặp lại giúp đọc trôi chảy và hiểu bài hơn). */
function FluencyPractice({ passage, assignmentId }: { passage: Passage; assignmentId: string }) {
  const me = useMe();
  const settings = resolveSettings(me);
  const [open, setOpen] = useState(false);
  const plan = useMyReadingPlan(assignmentId);
  const setup = readingSetup(plan.data?.choice, { listenAlong: settings.listenAlong, easyRead: settings.easyRead, simpleText: settings.simpleText });
  const reads = useMyReads(passage.id, setup.fluency);
  const save = useSaveRead();
  // thầy/cô tắt luyện đọc to trong cách đọc của em (vd. đọc độc lập) → không hiện
  if (plan.isPending || !setup.fluency) return null;
  return (
    <section className="ln-qp-flu" aria-label={`Luyện đọc to: ${passage.title}`} data-testid="qp-fluency">
      <p>
        🎙 <b>Luyện đọc to “{passage.title}”</b> — đọc lại 2–3 lần, em sẽ đọc trôi chảy và hiểu bài hơn.
        {reads.data?.[0] ? <> Lần gần nhất: <b>{reads.data[0].rate} tiếng/phút</b>.</> : null}
      </p>
      {open ? (
        <PassageView passage={passage} headingLevel={3} openFluency assist={assistFromSetup(setup)}
          fluency={{
            grade: passage.grade, history: reads.data ?? [], onSave: (x) => save.mutateAsync({ passageId: passage.id, assignmentId, ...x }),
            ...(plan.data?.partners?.length ? { partners: plan.data.partners } : {}),
          }} />
      ) : (
        <Button size="lg" variant="secondary" icon={<Icon name="mic" size={22} />} onClick={() => { sfx.tap(); setOpen(true); }} data-testid="qp-fluency-open">Luyện đọc to</Button>
      )}
    </section>
  );
}

function ReviewItem({ item, r, showHint, res, passage }: { item: Item; r: QPackResult; showHint: boolean; res: QPackItemResult; passage?: Passage }) {
  const me = useMe();
  const settings = resolveSettings(me);
  // Chỉ dùng đáp án / lời giải do server trả về khi được xem; bỏ mọi đáp án có sẵn ở câu.
  const { key: _k, explanation: _e, ...rest } = item as Item & { key?: unknown };
  void _k; void _e;
  const key = r.canReveal ? r.keys?.[item.id] : undefined;
  const shown = withSpelling((key !== undefined && key !== null ? { ...rest, key } : rest) as Item, res.spelling?.mode);
  const expl = r.canReveal ? r.explanations?.[item.id] : undefined;
  const hint = showHint ? item.hint?.trim() : '';
  // bằng chứng: có câu trích khi được xem đáp án; không thì chỉ số đoạn (khi bài cho xem gợi ý)
  const ev = r.evidence?.[item.id] ?? (passage && (r.canReveal || showHint) ? passage.evidence?.[item.id] : undefined);
  return (
    <div className="ln-ot-review__body">
      <AnswerDesk readOnly><ActivityView item={shown} value={r.responses[item.id] ?? undefined} onChange={() => undefined} disabled reveal={key !== undefined && key !== null} bigText={settings.bigText} /></AnswerDesk>
      {shown.key ? null : <SpellingNote words={res.spelling?.words} />}
      {res.pending ? <p className="ln-qp-pend"><Icon name="clock" size={18} /> {r.gradedNo ? `Thầy/cô đã chấm câu viết ở lần ${r.gradedNo}.` : 'Thầy/cô sẽ đọc và chấm câu này.'}</p> : null}
      {res.comment ? <div className="ln-qp-cmt" data-testid="qp-comment"><b>Thầy/cô nhận xét</b><p>{res.comment}</p></div> : null}
      {hint ? <p className="ln-qp-hint"><Icon name="hint" size={18} /> <span><b>Gợi ý cách làm:</b> {hint}</span></p> : null}
      {passage && ev && (ev.blocks.length || ev.quote) ? <EvidenceView passage={passage} evidence={ev} /> : null}
      {expl ? <div className="ln-qp-expl" data-testid="qp-expl"><b>Lời giải chi tiết</b><p>{expl}</p></div> : null}
      {!r.canReveal ? <p className="k-muted">Chưa đến lúc xem đáp án của bài này.</p> : null}
    </div>
  );
}
