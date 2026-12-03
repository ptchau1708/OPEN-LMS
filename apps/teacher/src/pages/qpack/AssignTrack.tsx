/**
 * Theo dõi một bài giao gói câu hỏi (app GV): từng em (số lần, điểm cao nhất, lần gần nhất), cho làm thêm lượt,
 * xem bài làm từng câu (đáp án + lời giải), tỉ lệ đúng từng câu, xuất Excel. docs/GOI_CAU_HOI.md
 */
import { Fragment, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { SUBJECTS, type Item, type Passage, type Profile, type QPackReport, type QPackReportRow } from '@openedu/contracts';
import { ActivityView } from '@openedu/activity-engine';
import { PassageView } from '@openedu/activity-engine/reading';
import { bridge, fmtDuration, fmtScore10, slugId, useGrantQPack, useItemsByIds, usePassagesForItems, useQPackReport, useQPackResult, useQPackStudentAttempts } from '@openedu/data';
import { KidShell } from '@openedu/ui';
import { Btn, Dialog, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { ItemPreview } from '../../components/items';
import { cx, fmtDateTime, shorten, typeLabel } from '../../lib/format';
import { HintExplain, qpackSettingsText } from './packs';
import '../onthi/onthi.css';
import './qpack.css';

function rowState(r: QPackReportRow, overdue: boolean): { text: string; tone: '' | 'ok' | 'warn' } {
  if (r.inProgress) return { text: 'Đang làm', tone: 'warn' };
  if (r.attempts > 0) return { text: r.attemptsLeft === 0 ? 'Đã hết lượt' : 'Đã làm', tone: 'ok' };
  return { text: overdue ? 'Quá hạn — chưa làm' : 'Chưa làm', tone: overdue ? 'warn' : '' };
}

export default function AssignTrack({ user }: { user: Profile }) {
  void user;
  const { id = '' } = useParams();
  const nav = useNavigate();
  const q = useQPackReport(id, { live: true });
  const grant = useGrantQPack();
  const items = useItemsByIds(q.data?.pack.itemIds ?? []);
  const [view, setView] = useState<QPackReportRow | null>(null);
  const [openQ, setOpenQ] = useState<string | null>(null);
  if (q.isLoading) return <div className="tc-page"><Loading /></div>;
  if (q.error || !q.data) return <div className="tc-page"><ErrorNote error={q.error ?? new Error('Không tìm thấy bài giao.')} onRetry={() => void q.refetch()} /></div>;
  const r: QPackReport = q.data;
  const overdue = !!r.dueAt && Date.parse(r.dueAt) < Date.now();
  const n = r.students.length;
  const done = r.students.filter((s) => s.attempts > 0).length;
  const doing = r.students.filter((s) => !s.attempts && s.inProgress).length;
  const bests = r.students.map((s) => s.best).filter((x): x is number => x !== undefined);
  const avg = bests.length ? bests.reduce((a, b) => a + b, 0) / bests.length : null;
  const byId = items.data ?? {};

  const exportXlsx = () => {
    const head = ['STT', 'Học sinh', 'Số lần làm', 'Lượt còn', 'Điểm cao nhất (/10)', 'Điểm lần gần nhất', 'Nộp gần nhất', 'Trạng thái'];
    const rows = r.students.map((s, i) => [
      i + 1, s.name, s.attempts, s.attemptsLeft === null ? 'không giới hạn' : s.attemptsLeft,
      s.best ?? '', s.last ?? '', s.lastAt ? fmtDateTime(s.lastAt) : '', rowState(s, overdue).text,
    ]);
    const qrows = r.itemStats.map((x, i) => [i + 1, typeLabel(x.type), shorten(byId[x.itemId]?.prompt.text ?? x.itemId, 120), x.done, x.correct, x.done ? `${Math.round((x.correct / x.done) * 100)}%` : '']);
    bridge.downloadBytes(`goi-cau-hoi-${slugId(r.title, [], 'bai-giao')}.xlsx`, bridge.writeXlsx([
      { name: 'Từng em', header: 2, rows: [[`${r.title} — gói “${r.pack.title}” (${r.pack.itemIds.length} câu)`], [qpackSettingsText(r.settings) + (r.dueAt ? ` · hạn ${fmtDateTime(r.dueAt)}` : '')], head, ...rows] },
      { name: 'Từng câu', header: 1, rows: [['Câu', 'Dạng', 'Đề', 'Số em làm', 'Số em đúng', 'Tỉ lệ đúng'], ...qrows] },
    ]));
  };

  return (
    <div className="tc-page ot-page">
      <PageHead
        title={r.title}
        sub={`Gói “${r.pack.title}” · ${SUBJECTS[r.pack.subject]?.name ?? ''} lớp ${r.pack.grade} · ${r.pack.itemIds.length} câu · mạch: ${r.pack.topics.join(', ')} · ${qpackSettingsText(r.settings)}${r.dueAt ? ` · hạn ${fmtDateTime(r.dueAt)}` : ''}`}
        actions={<>
          <Btn icon="back" onClick={() => nav('/giao-bai')}>Giao bài</Btn>
          <Btn icon="upload" onClick={exportXlsx} disabled={!n} data-testid="qp-xlsx">Xuất Excel</Btn>
        </>}
      />
      <ErrorNote error={grant.error} />

      <section className="tc-card tc-card--flush">
        <div className="tc-card__head ot-pad">
          <h2 className="ot-h2">Từng em</h2>
          <span className="tc-row ot-stats">
            <span className="tc-chip">Được giao {n}</span>
            <span className="tc-chip tc-chip--ok">Đã làm {done}</span>
            <span className="tc-chip">Đang làm {doing}</span>
            <span className="tc-chip">Chưa làm {n - done - doing}</span>
            {avg !== null ? <span className="tc-chip">Điểm cao nhất trung bình {fmtScore10(avg)}</span> : null}
          </span>
        </div>
        {!n ? <Empty icon="team" title="Chưa có học sinh">Không có em nào trong bài giao này.</Empty> : (
          <div className="tc-tablewrap">
            <table className="tc-table ot-prog" data-testid="qp-progress">
              <thead><tr><th>Học sinh</th><th>Số lần</th><th>Điểm cao nhất</th><th>Lần gần nhất</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>
                {r.students.map((s) => {
                  const st = rowState(s, overdue);
                  return (
                    <tr key={s.studentId}>
                      <td><b>{s.name}</b></td>
                      <td>{s.attempts}{s.attemptsLeft !== null ? `/${s.attempts + s.attemptsLeft}` : ''}{s.extra ? <span className="tc-muted tc-small"> (+{s.extra})</span> : null}</td>
                      <td>{s.best !== undefined ? <b className={s.best >= 5 ? 'ot-ok' : 'ot-no'}>{fmtScore10(s.best)}</b> : <span className="tc-muted">—</span>}</td>
                      <td>{s.last !== undefined ? <>{fmtScore10(s.last)} <span className="tc-muted tc-small">{s.lastAt ? fmtDateTime(s.lastAt) : ''}</span></> : <span className="tc-muted">—</span>}</td>
                      <td><span className={cx('tc-chip', st.tone === 'ok' && 'tc-chip--ok', st.tone === 'warn' && 'tc-chip--warn')}>{st.text}</span></td>
                      <td className="ot-right">
                        <span className="tc-row ot-endrow">
                          {s.attempts ? <Btn size="sm" onClick={() => setView(s)} data-testid="qp-view">Xem bài</Btn> : null}
                          {r.settings.maxAttempts > 0 ? (
                            <Btn size="sm" kind="ghost" icon="plus" disabled={grant.isPending} onClick={() => grant.mutate({ assignmentId: r.assignmentId, studentId: s.studentId })} title="Cho em làm thêm 1 lần" data-testid="qp-grant">Cho làm thêm</Btn>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="tc-card tc-card--flush">
        <div className="tc-card__head ot-pad"><h2 className="ot-h2">Từng câu <span className="tc-muted tc-small">(lần làm tốt nhất của mỗi em)</span></h2></div>
        <ol className="qp-qstats" data-testid="qp-qstats">
          {r.itemStats.map((x, i) => {
            const it: Item | undefined = byId[x.itemId];
            const pct = x.done ? Math.round((x.correct / x.done) * 100) : null;
            const open = openQ === x.itemId;
            return (
              <li key={x.itemId}>
                <b className="tc-muted">{i + 1}</b>
                <button type="button" aria-expanded={open} onClick={() => setOpenQ(open ? null : x.itemId)}>
                  <span className="tc-small tc-muted">{typeLabel(x.type)} · </span>{it ? shorten(it.prompt.text, 120) : '…'}
                </button>
                <span className={cx('qp-bar', pct !== null && pct < 50 && 'is-low')} aria-hidden="true"><i style={{ width: `${pct ?? 0}%` }} /></span>
                <span className="tc-small" title={`${x.correct}/${x.done} em làm đúng`}>{pct === null ? '—' : `${pct}% đúng`}</span>
                {open && it ? <div className="qp-qstats__open"><ItemPreview item={it} compact /><HintExplain item={it} /></div> : null}
              </li>
            );
          })}
        </ol>
      </section>
      {view ? <StudentWork r={r} row={view} onClose={() => setView(null)} /> : null}
    </div>
  );
}

/** Bài làm của một em: các lần nộp; chọn một lần để xem từng câu (kèm đáp án + lời giải). */
function StudentWork({ r, row, onClose }: { r: QPackReport; row: QPackReportRow; onClose: () => void }) {
  const q = useQPackStudentAttempts(r.assignmentId, row.studentId);
  const [pick, setPick] = useState<string | null>(null);
  const cur = pick ?? q.data?.[0]?.attemptId ?? null;
  return (
    <Dialog open onClose={onClose} wide title={`Bài làm của ${row.name}`}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !q.data?.length ? <Empty icon="book" title="Em chưa nộp lần nào" /> : (
        <div className="ot-work">
          <ul className="ot-work__list" aria-label="Các lần nộp">
            {q.data.map((x) => (
              <li key={x.attemptId}>
                <button type="button" className={x.attemptId === cur ? 'is-on' : ''} onClick={() => setPick(x.attemptId)} aria-pressed={x.attemptId === cur}>
                  <b>Lần {x.attemptNo}</b> · {fmtScore10(x.score)} điểm
                  <small>{fmtDateTime(x.submittedAt)} · {fmtDuration(x.durationMs)} · đúng {x.correct}, sai {x.wrong}, bỏ {x.skipped}</small>
                </button>
              </li>
            ))}
          </ul>
          {cur ? <AttemptReview attemptId={cur} /> : null}
        </div>
      )}
    </Dialog>
  );
}

function AttemptReview({ attemptId }: { attemptId: string }) {
  const q = useQPackResult(attemptId);
  const ids = useMemo(() => (q.data?.items ?? []).map((x) => x.itemId), [q.data]);
  const items = useItemsByIds(ids);
  const psg = usePassagesForItems(ids);
  const passageOf = useMemo(() => {
    const m = new Map<string, Passage>();
    for (const p of psg.data ?? []) for (const id of p.itemIds) m.set(id, p);
    return m;
  }, [psg.data]);
  const [open, setOpen] = useState<string | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error('Chưa tải được bài làm.')} />;
  const res = q.data;
  const byId = items.data ?? {};
  return (
    <ol className="ot-review" data-testid="qp-review">
      {res.items.map((x, i) => {
        const it: Item | undefined = byId[x.itemId];
        const isOpen = open === x.itemId;
        const p = passageOf.get(x.itemId);
        const head = p && passageOf.get(res.items[i - 1]?.itemId ?? '') !== p;
        return (
          <Fragment key={x.itemId}>
          {head ? (
            <li className="qp-rvpsg-row">
              <details className="qp-rvpsg" data-testid="qp-review-passage">
                <summary>📖 Bài đọc: {p.title} — bấm để xem</summary>
                <KidShell className="qp-rvpsg__kid" bigText={false}><PassageView passage={p} headingLevel={3} /></KidShell>
              </details>
            </li>
          ) : null}
          <li className={x.correct ? 'is-ok' : x.answered ? 'is-no' : 'is-skip'}>
            <button type="button" className="ot-review__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.itemId)}>
              <span>Câu {i + 1}</span><span className="tc-muted">{typeLabel(x.type)}</span>
              <b>{x.correct ? 'Đúng' : x.answered ? (x.fraction > 0 ? `Đúng một phần` : 'Sai') : 'Bỏ qua'} · {fmtScore10(x.earned)}/{fmtScore10(x.points)}</b>
            </button>
            {isOpen ? (it ? (
              <>
                <KidShell className="ot-review__kid" bigText={false}>
                  <ActivityView item={it} value={res.responses[it.id] ?? undefined} onChange={() => undefined} disabled reveal />
                </KidShell>
                <div className="qp-review-he"><HintExplain item={it} /></div>
              </>
            ) : <Loading />) : null}
          </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
