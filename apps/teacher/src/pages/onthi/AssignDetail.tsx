/**
 * Một bài ôn đã giao (app GV): tiến độ từng em × từng vòng, cho làm thêm lượt, xem bài làm từng câu, xuất Excel.
 */
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Item, OnThiAssignReport, OnThiAssignReportRow, OnThiResult, Profile } from '@openedu/contracts';
import { ActivityView } from '@openedu/activity-engine';
import {
  bridge, fmtDuration, guardLines, guardSettingsText, slugId, useExtendOnThiDue, useGrantOnThiAttempts, useGrantOnThiAttemptsMany, useGuardReport, useItemsByIds, useOnThiAssignReport, useOnThiResult,
  useOnThiStudentAttempts, useRemindOnThi,
} from '@openedu/data';
import { Icon, KidShell } from '@openedu/ui';
import { Btn, DateInput, Dialog, Empty, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { fmtDateTime, toLocalInput, typeLabel } from '../../lib/format';
import { GuardCell } from '../../components/Guard';
import { AssignDialog } from './AssignDialog';
import { ShareLinkButton } from '../../components/ShareLink';
import { STYLE_LABEL } from './OnThiHome';
import { NoticeBar, useRutXoa, type GivenNotice } from '../assign/RutXoa';
import './onthi.css';

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

function rowState(r: OnThiAssignReportRow): { text: string; tone: '' | 'ok' | 'warn' | 'late' } {
  if (r.state === 'done') return { text: 'Xong', tone: 'ok' };
  if (r.state === 'upcoming') return { text: 'Chưa mở', tone: '' };
  const tried = r.rounds.some((x) => x.attempts > 0 || x.inProgress);
  if (r.state === 'closed') return { text: tried ? `Đã khóa (${r.done}/${r.total} vòng)` : 'Đã khóa — chưa làm', tone: 'late' };
  if (r.state === 'late') return { text: tried ? `Quá hạn (${r.done}/${r.total} vòng)` : 'Quá hạn — chưa làm', tone: 'late' };
  if (r.rounds.some((x) => x.inProgress)) return { text: 'Đang làm bài', tone: 'warn' };
  return tried ? { text: `Đang ôn (${r.done}/${r.total} vòng)`, tone: 'warn' } : { text: 'Chưa làm', tone: '' };
}

type Filter = 'all' | 'todo' | 'doing' | 'done' | 'late';
const FILTER_LABEL: Record<Filter, string> = { all: 'Tất cả', todo: 'Chưa làm', doing: 'Đang ôn', done: 'Xong', late: 'Quá hạn / khóa' };
const tried = (r: OnThiAssignReportRow) => r.rounds.some((x) => x.attempts > 0 || x.inProgress);
function inFilter(r: OnThiAssignReportRow, f: Filter): boolean {
  if (f === 'all') return true;
  if (f === 'done') return r.state === 'done';
  if (f === 'late') return r.state === 'late' || r.state === 'closed';
  if (r.state === 'done' || r.state === 'late' || r.state === 'closed') return false;
  return f === 'doing' ? tried(r) : !tried(r);
}
const notDone = (r: OnThiAssignReportRow) => r.state === 'open' || r.state === 'late';

export default function AssignDetail({ user }: { user: Profile }) {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const q = useOnThiAssignReport(id);
  const grant = useGrantOnThiAttempts();
  const grantMany = useGrantOnThiAttemptsMany();
  const remind = useRemindOnThi();
  const extend = useExtendOnThiDue();
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const [edit, setEdit] = useState(false);
  const [view, setView] = useState<OnThiAssignReportRow | null>(null);
  const [cls, setCls] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [extOpen, setExtOpen] = useState(false);
  const shown = useMemo(() => (q.data?.students ?? []).filter((r) => (!cls || r.classId === cls) && inFilter(r, filter)), [q.data, cls, filter]);
  const a0 = q.data?.assignment;
  const guardLog = useGuardReport(a0?.guard ? { work: 'onthi', id } : null);
  const { buttons, ask } = useRutXoa({
    t: { kind: 'onthi', id, title: a0?.title ?? '', ...(a0 ? { onthi: a0 } : {}), ...(a0?.withdrawnAt ? { withdrawnAt: a0.withdrawnAt } : {}) },
    me: user, onNotice: setNotice, onDeleted: () => nav('/on-thi', { replace: true }),
  });
  if (q.isLoading) return <div className="tc-page"><Loading /></div>;
  if (q.error || !q.data) return <div className="tc-page"><ErrorNote error={q.error ?? new Error('Không tìm thấy bài giao.')} onRetry={() => void q.refetch()} /></div>;
  const r = q.data;
  const a = r.assignment;
  const mine = a.createdBy === user.id || user.role === 'admin';
  const rounds = r.students[0]?.rounds ?? [];
  const n = r.students.length;
  const done = r.students.filter((x) => x.state === 'done').length;
  const started = r.students.filter((x) => x.state !== 'done' && tried(x)).length;
  const due = a.dueAt ? `hạn ${fmtDateTime(a.dueAt)}${a.latePolicy === 'lock' ? ' (khóa sau hạn)' : ''}` : 'không hạn';
  const classes = [...new Map(r.students.filter((x) => x.classId).map((x) => [x.classId!, x.className ?? x.classId!])).entries()];
  const waiting = r.students.filter(notDone);
  const selRows = r.students.filter((x) => sel.includes(x.studentId));
  const allShownSel = shown.length > 0 && shown.every((x) => sel.includes(x.studentId));
  const toggle = (sid: string) => setSel((v) => (v.includes(sid) ? v.filter((x) => x !== sid) : [...v, sid]));
  const busy = grantMany.isPending || remind.isPending || extend.isPending;
  const after = (text: string) => { setMsg(text); setSel([]); };
  const doRemind = (ids?: string[]) => remind.mutate({ assignmentId: a.id, ...(ids ? { studentIds: ids } : {}) }, {
    onSuccess: (x) => after(x.sent ? `Đã nhắc ${x.sent} em${a.notifyParents ? ' (và phụ huynh)' : ''}.${x.skipped ? ` Bỏ qua ${x.skipped} em đã xong, đã khóa hoặc vừa được nhắc trong 30 phút.` : ''}` : 'Không có em nào cần nhắc (đã xong, đã khóa hoặc vừa được nhắc trong 30 phút).'),
  });

  // Tổng hợp từng vòng: số em đã làm, số em đạt, điểm trung bình (điểm cao nhất của mỗi em).
  const summary = rounds.map((_, i) => {
    const best = r.students.map((x) => x.rounds[i]?.best).filter((b): b is NonNullable<typeof b> => !!b);
    const avg = best.length ? best.reduce((t, b) => t + b.score, 0) / best.length : null;
    return { did: best.length, passed: best.filter((b) => b.passed).length, avg, top: best.length ? Math.max(...best.map((b) => b.score)) : null };
  });

  const exportXlsx = () => {
    const head = ['STT', 'Học sinh', 'Lớp', ...rounds.flatMap((x, i) => [`Vòng ${i + 1}: điểm cao nhất (/${fmt(x.maxScore)})`, `Vòng ${i + 1}: số lần`]), 'Số vòng xong', 'Trạng thái', 'Hạn riêng', ...(a.guard ? ['Rời bài'] : [])];
    const rows = r.students.map((s, i) => [
      i + 1, s.name, s.className ?? '',
      ...s.rounds.flatMap((x) => [x.best ? x.best.score : '', x.attempts]),
      `${s.done}/${s.total}`, rowState(s).text, s.dueExt ? fmtDateTime(s.dueExt) : '', ...(a.guard ? [guardLines(guardLog.data?.[s.studentId] ?? []).join('; ')] : []),
    ]);
    bridge.downloadBytes(`on-thi-${slugId(a.title, [], 'bai-giao')}.xlsx`, bridge.writeXlsx([
      { name: 'Tiến độ', header: 2, rows: [[`${a.title} — Ôn thi ${STYLE_LABEL[a.style]} khối ${a.grade}`], [`Mở ${fmtDateTime(a.openAt)} · ${due} · ${a.unlock === 'pass' ? 'đạt vòng trước mới mở vòng sau' : 'nộp vòng trước là mở vòng sau'}`], head, ...rows] },
    ]));
  };

  return (
    <div className="tc-page ot-page">
      <PageHead
        title={a.title}
        sub={`Ôn thi ${STYLE_LABEL[a.style]} · khối ${a.grade} · ${a.setIds.length} vòng · ${a.unlock === 'pass' ? 'đạt vòng trước mới mở vòng sau' : 'nộp vòng trước là mở vòng sau'} · ${a.maxAttempts ? `tối đa ${a.maxAttempts} lần mỗi vòng` : 'không giới hạn số lần'} · mở ${fmtDateTime(a.openAt)}, ${due}${a.guard?.on ? ` · ${guardSettingsText(a.guard)}` : ''}`}
        actions={<>
          <Btn icon="back" onClick={() => nav('/on-thi')}>Danh sách</Btn>
          <Btn icon="bell" kind="primary" disabled={busy || !!a.withdrawnAt || !waiting.length || Date.now() < Date.parse(a.openAt)} onClick={() => doRemind()} title="Gửi thông báo cho các em chưa xong" data-testid="ot-asg-remind-all">Nhắc em chưa xong ({waiting.length})</Btn>
          <ShareLinkButton info={{ kind: 'onthi', id: a.id, title: a.title, openAt: a.openAt, dueAt: a.dueAt ?? null, note: `${a.setIds.length} vòng, ${a.unlock === 'pass' ? 'đạt vòng trước mới mở vòng sau' : 'nộp vòng trước là mở vòng sau'}`, students: r.students.map((x) => ({ id: x.studentId, name: x.name, role: 'student' }) as Profile) }} />
          <Btn icon="download" onClick={exportXlsx} disabled={!n} data-testid="ot-asg-xlsx">Xuất Excel</Btn>
          {mine ? <Btn icon="settings" onClick={() => setEdit(true)}>Sửa</Btn> : null}
          {buttons}
        </>}
      />
      {ask}
      <NoticeBar notice={notice} onNotice={setNotice} />
      {a.withdrawnAt && !notice ? <div className="tc-alert tc-alert--warn" role="status" data-testid="withdrawn-note">Bài đã rút lại lúc {fmtDateTime(a.withdrawnAt)}: học sinh không thấy bài, bài làm vẫn giữ.</div> : null}
      {msg ? <div className="tc-alert tc-alert--ok" role="status" data-testid="ot-asg-msg">{msg}</div> : null}
      <ErrorNote error={grant.error ?? grantMany.error ?? remind.error ?? extend.error} />
      {guardLog.error ? <ErrorNote error="Chưa tải được số lần rời bài." onRetry={() => void guardLog.refetch()} /> : null}

      <section className="tc-card tc-card--flush">
        <div className="tc-card__head ot-pad">
          <h2 className="ot-h2">Tiến độ từng em</h2>
          <span className="tc-row ot-stats">
            <span className="tc-chip">Được giao {n}</span>
            <span className="tc-chip tc-chip--ok">Xong mọi vòng {done}</span>
            <span className="tc-chip">Đang ôn {started}</span>
            <span className="tc-chip">Chưa làm {n - done - started}</span>
          </span>
        </div>
        {n ? (
          <div className="ot-pad ot-progfilters">
            <Seg label="Lọc theo trạng thái" value={filter} onChange={(f) => { setFilter(f); }} options={(Object.keys(FILTER_LABEL) as Filter[]).map((f) => ({ value: f, label: FILTER_LABEL[f] }))} />
            {classes.length > 1 ? (
              <select className="tc-input tc-input--sm" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Lọc theo lớp">
                <option value="">Mọi lớp</option>
                {classes.map(([cid, name]) => <option key={cid} value={cid}>Lớp {name}</option>)}
              </select>
            ) : null}
            <button type="button" className="tc-linkbtn" disabled={!waiting.length} onClick={() => setSel(waiting.map((x) => x.studentId))} data-testid="ot-asg-selwaiting">Chọn em chưa xong</button>
          </div>
        ) : null}
        {sel.length ? (
          <div className="ot-bulk" role="toolbar" aria-label="Thao tác với các em đã chọn" data-testid="ot-asg-bulk">
            <b>Đã chọn {sel.length} em</b>
            <Btn size="sm" icon="bell" disabled={busy} onClick={() => doRemind(sel)} data-testid="ot-asg-remind">Nhắc nhở</Btn>
            {a.maxAttempts > 0 ? <Btn size="sm" icon="plus" disabled={busy} onClick={() => grantMany.mutate({ assignmentId: a.id, studentIds: sel }, { onSuccess: (k) => after(`Đã cho ${k} em làm thêm 1 lượt mỗi vòng.`) })} data-testid="ot-asg-grant-many">Cho làm thêm 1 lượt</Btn> : null}
            <Btn size="sm" icon="clock" disabled={busy || !a.dueAt} title={a.dueAt ? 'Đặt hạn riêng cho các em đã chọn' : 'Bài không có hạn nộp'} onClick={() => setExtOpen(true)} data-testid="ot-asg-extend">Gia hạn riêng</Btn>
            <button type="button" className="tc-linkbtn" onClick={() => setSel([])}>Bỏ chọn</button>
          </div>
        ) : null}
        {!n ? <Empty icon="team" title="Chưa có học sinh">Không có em nào trong phạm vi thầy/cô được xem.</Empty> : !shown.length ? <Empty icon="team" title="Không có em nào khớp bộ lọc" /> : (
          <div className="tc-tablewrap">
            <table className="tc-table ot-prog" data-testid="ot-asg-progress">
              <thead>
                <tr>
                  <th className="ot-checkcol"><input type="checkbox" aria-label="Chọn tất cả em đang hiện" checked={allShownSel} onChange={() => setSel(allShownSel ? sel.filter((x) => !shown.some((y) => y.studentId === x)) : [...new Set([...sel, ...shown.map((x) => x.studentId)])])} /></th>
                  <th>Học sinh</th><th>Lớp</th>
                  {rounds.map((x, i) => <th key={x.setId} title={x.title}>Vòng {i + 1}<div className="tc-muted tc-small ot-thsub">{x.title}</div></th>)}
                  <th>Trạng thái</th>{a.guard ? <th>Rời bài</th> : null}<th />
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const st = rowState(s);
                  return (
                    <tr key={s.studentId} className={sel.includes(s.studentId) ? 'is-sel' : ''}>
                      <td className="ot-checkcol"><input type="checkbox" aria-label={`Chọn ${s.name}`} checked={sel.includes(s.studentId)} onChange={() => toggle(s.studentId)} /></td>
                      <td><b>{s.name}</b></td>
                      <td>{s.className ?? ''}</td>
                      {s.rounds.map((x) => (
                        <td key={x.setId} className={`ot-cell${x.done ? ' is-done' : !x.open && !x.attempts ? ' is-locked' : ''}`}>
                          {x.best ? <><b>{fmt(x.best.score)}</b> <span className={x.best.passed ? 'ot-ok' : 'ot-no'}>{x.best.passed ? 'đạt' : 'chưa đạt'}</span></>
                            : x.inProgress ? <span className="ot-no">đang làm</span>
                              : x.open ? <span className="tc-muted">chưa làm</span>
                                : <span className="tc-muted" title="Chưa mở"><Icon name="lock" size={14} /></span>}
                          {x.attempts ? <div className="tc-muted tc-small">{x.attempts}{x.attemptsLeft !== null ? `/${x.attempts + x.attemptsLeft}` : ''} lần</div> : null}
                        </td>
                      ))}
                      <td>
                        <span className={`tc-chip${st.tone === 'ok' ? ' tc-chip--ok' : st.tone ? ' tc-chip--warn' : ''}`}>{st.text}</span>
                        {s.dueExt ? <div className="tc-small ot-note" data-testid="ot-asg-dueext">Hạn riêng {fmtDateTime(s.dueExt)}</div> : null}
                        {s.remindedAt ? <div className="tc-small tc-muted">Đã nhắc {fmtDateTime(s.remindedAt)}</div> : null}
                      </td>
                      {a.guard ? <td><GuardCell name={s.name} events={guardLog.data?.[s.studentId]} part="Vòng" /></td> : null}
                      <td className="ot-right">
                        <span className="tc-row ot-endrow">
                          {s.rounds.some((x) => x.attempts > 0) ? <Btn size="sm" onClick={() => setView(s)} data-testid="ot-asg-view">Xem bài</Btn> : null}
                          {a.maxAttempts > 0 ? (
                            <Btn size="sm" kind="ghost" icon="plus" disabled={grant.isPending} onClick={() => grant.mutate({ assignmentId: a.id, studentId: s.studentId })}
                              title="Thêm 1 lượt làm cho mỗi vòng" data-testid="ot-asg-grant">Cho làm thêm{s.extra ? ` (+${s.extra})` : ''}</Btn>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="ot-sum" data-testid="ot-asg-summary">
                  <td /><td colSpan={2}><b>Tổng hợp</b><div className="tc-muted tc-small">{n} em được giao</div></td>
                  {summary.map((x, i) => (
                    <td key={rounds[i]!.setId} className="tc-small">
                      Đã làm <b>{x.did}</b>/{n} · đạt <b>{x.passed}</b>
                      {x.avg !== null ? <div className="tc-muted">TB {fmt(x.avg)} · cao nhất {fmt(x.top ?? 0)}/{fmt(rounds[i]!.maxScore)}</div> : null}
                    </td>
                  ))}
                  <td colSpan={a.guard ? 3 : 2} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
      {view ? <StudentWork r={r} row={view} onClose={() => setView(null)} /> : null}
      {extOpen ? <ExtendDialog a={a} rows={selRows} busy={extend.isPending} onClose={() => setExtOpen(false)}
        onSave={(dueAt) => extend.mutate({ assignmentId: a.id, studentIds: sel, dueAt }, {
          onSuccess: (k) => { setExtOpen(false); after(dueAt ? `Đã gia hạn riêng cho ${k} em tới ${fmtDateTime(dueAt)}.` : `Đã bỏ hạn riêng của ${k} em (về hạn chung).`); },
        })} /> : null}
      <AssignDialog open={edit} onClose={() => setEdit(false)} user={user} style={a.style} grade={a.grade} editing={a} started={started + done} onSaved={() => setEdit(false)} />
    </div>
  );
}

/** Gia hạn riêng cho các em đã chọn (em vắng, ốm…). */
function ExtendDialog({ a, rows, busy, onClose, onSave }: { a: OnThiAssignReport['assignment']; rows: OnThiAssignReportRow[]; busy: boolean; onClose: () => void; onSave: (dueAt: string | null) => void }) {
  const base = Math.max(Date.now(), a.dueAt ? Date.parse(a.dueAt) : Date.now());
  const def = new Date(base + 2 * 86_400_000);
  def.setHours(20, 0, 0, 0);
  const [v, setV] = useState(toLocalInput(def));
  const bad = !v || Number.isNaN(Date.parse(v)) ? 'Chọn hạn mới.' : Date.parse(v) <= Date.parse(a.openAt) ? 'Hạn riêng phải sau lúc mở bài.' : null;
  return (
    <Dialog open onClose={onClose} title={`Gia hạn riêng cho ${rows.length} em`}
      footer={<>
        {rows.some((x) => x.dueExt) ? <Btn kind="ghost" disabled={busy} onClick={() => onSave(null)} data-testid="ot-ext-clear">Bỏ hạn riêng</Btn> : null}
        <Btn onClick={onClose}>Huỷ</Btn>
        <Btn kind="primary" icon="check" disabled={busy || !!bad} onClick={() => onSave(new Date(v).toISOString())} data-testid="ot-ext-save">Gia hạn</Btn>
      </>}>
      <div className="ot-asg">
        <p className="tc-small">{rows.map((x) => x.name).join(', ')}</p>
        <p className="tc-small tc-muted">Hạn chung: {a.dueAt ? fmtDateTime(a.dueAt) : 'không hạn'}{a.latePolicy === 'lock' ? ' (khóa sau hạn)' : ''}. Các em này làm được tới hạn riêng, kể cả khi bài đã khóa với cả lớp.</p>
        <Field label="Hạn mới"><DateInput className="tc-input" type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} data-testid="ot-ext-due" /></Field>
        {bad && v ? <p className="tc-alert tc-alert--warn tc-small">{bad}</p> : null}
      </div>
    </Dialog>
  );
}

/** Bài làm của một em: các lần nộp; chọn một lần để xem từng câu (kèm đáp án). */
function StudentWork({ r, row, onClose }: { r: OnThiAssignReport; row: OnThiAssignReportRow; onClose: () => void }) {
  const q = useOnThiStudentAttempts(r.assignment.id, row.studentId);
  const [pick, setPick] = useState<string | null>(null);
  const cur = pick ?? q.data?.[0]?.attemptId ?? null;
  const roundOf = (setId: string) => r.assignment.setIds.indexOf(setId) + 1;
  return (
    <Dialog open onClose={onClose} wide title={`Bài làm của ${row.name}`}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} /> : !q.data?.length ? <Empty icon="book" title="Em chưa nộp lần nào" /> : (
        <div className="ot-work">
          <ul className="ot-work__list" aria-label="Các lần nộp">
            {q.data.map((x) => (
              <li key={x.attemptId}>
                <button type="button" className={x.attemptId === cur ? 'is-on' : ''} onClick={() => setPick(x.attemptId)} aria-pressed={x.attemptId === cur}>
                  <b>Vòng {roundOf(x.setId)}</b> · {fmt(x.score)}/{fmt(x.maxScore)} <span className={x.passed ? 'ot-ok' : 'ot-no'}>{x.passed ? 'đạt' : 'chưa đạt'}</span>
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
  const q = useOnThiResult(attemptId);
  const ids = useMemo(() => (q.data?.items ?? []).map((x) => x.itemId), [q.data]);
  const items = useItemsByIds(ids);
  const [open, setOpen] = useState<string | null>(null);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorNote error={q.error ?? new Error('Chưa tải được bài làm.')} />;
  const res: OnThiResult = q.data;
  const byId = items.data ?? {};
  return (
    <ol className="ot-review" data-testid="ot-asg-review">
      {res.items.map((x, i) => {
        const it: Item | undefined = byId[x.itemId];
        const isOpen = open === x.itemId;
        return (
          <li key={x.itemId} className={x.correct ? 'is-ok' : x.answered ? 'is-no' : 'is-skip'}>
            <button type="button" className="ot-review__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : x.itemId)}>
              <span>Câu {i + 1}</span><span className="tc-muted">{typeLabel(x.type)}</span>
              <b>{x.correct ? 'Đúng' : x.answered ? 'Sai' : 'Bỏ qua'} · {fmt(x.earned)}/{fmt(x.points)}</b>
            </button>
            {isOpen ? (it ? (
              <KidShell className="ot-review__kid" bigText={false}>
                <ActivityView item={it} value={res.responses[it.id] ?? undefined} onChange={() => undefined} disabled reveal />
              </KidShell>
            ) : <Loading />) : null}
          </li>
        );
      })}
    </ol>
  );
}
