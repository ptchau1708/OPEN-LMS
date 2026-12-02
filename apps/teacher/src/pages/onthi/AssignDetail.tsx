/**
 * Một bài ôn đã giao (app GV): tiến độ từng em × từng vòng, cho làm thêm lượt, xem bài làm từng câu, xuất Excel.
 */
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { Item, OnThiAssignReport, OnThiAssignReportRow, OnThiResult, Profile } from '@openedu/contracts';
import { ActivityView } from '@openedu/activity-engine';
import {
  bridge, fmtDuration, slugId, useDeleteOnThiAssignment, useGrantOnThiAttempts, useItemsByIds, useOnThiAssignReport, useOnThiResult, useOnThiStudentAttempts,
} from '@openedu/data';
import { Icon, KidShell } from '@openedu/ui';
import { Btn, ConfirmBar, Dialog, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { fmtDateTime, typeLabel } from '../../lib/format';
import { AssignDialog } from './AssignDialog';
import { STYLE_LABEL } from './OnThiHome';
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

export default function AssignDetail({ user }: { user: Profile }) {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const q = useOnThiAssignReport(id);
  const del = useDeleteOnThiAssignment();
  const grant = useGrantOnThiAttempts();
  const [askDel, setAskDel] = useState(false);
  const [edit, setEdit] = useState(false);
  const [view, setView] = useState<OnThiAssignReportRow | null>(null);
  if (q.isLoading) return <div className="tc-page"><Loading /></div>;
  if (q.error || !q.data) return <div className="tc-page"><ErrorNote error={q.error ?? new Error('Không tìm thấy bài giao.')} onRetry={() => void q.refetch()} /></div>;
  const r = q.data;
  const a = r.assignment;
  const mine = a.createdBy === user.id || user.role === 'admin';
  const rounds = r.students[0]?.rounds ?? [];
  const n = r.students.length;
  const done = r.students.filter((x) => x.state === 'done').length;
  const started = r.students.filter((x) => x.state !== 'done' && x.rounds.some((y) => y.attempts > 0 || y.inProgress)).length;
  const due = a.dueAt ? `hạn ${fmtDateTime(a.dueAt)}${a.latePolicy === 'lock' ? ' (khóa sau hạn)' : ''}` : 'không hạn';

  const exportXlsx = () => {
    const head = ['STT', 'Học sinh', 'Lớp', ...rounds.flatMap((x, i) => [`Vòng ${i + 1}: điểm cao nhất (/${fmt(x.maxScore)})`, `Vòng ${i + 1}: số lần`]), 'Số vòng xong', 'Trạng thái'];
    const rows = r.students.map((s, i) => [
      i + 1, s.name, s.className ?? '',
      ...s.rounds.flatMap((x) => [x.best ? x.best.score : '', x.attempts]),
      `${s.done}/${s.total}`, rowState(s).text,
    ]);
    bridge.downloadBytes(`on-thi-${slugId(a.title, [], 'bai-giao')}.xlsx`, bridge.writeXlsx([
      { name: 'Tiến độ', header: 2, rows: [[`${a.title} — Ôn thi ${STYLE_LABEL[a.style]} khối ${a.grade}`], [`Mở ${fmtDateTime(a.openAt)} · ${due} · ${a.unlock === 'pass' ? 'đạt vòng trước mới mở vòng sau' : 'nộp vòng trước là mở vòng sau'}`], head, ...rows] },
    ]));
  };

  return (
    <div className="tc-page ot-page">
      <PageHead
        title={a.title}
        sub={`Ôn thi ${STYLE_LABEL[a.style]} · khối ${a.grade} · ${a.setIds.length} vòng · ${a.unlock === 'pass' ? 'đạt vòng trước mới mở vòng sau' : 'nộp vòng trước là mở vòng sau'} · ${a.maxAttempts ? `tối đa ${a.maxAttempts} lần mỗi vòng` : 'không giới hạn số lần'} · mở ${fmtDateTime(a.openAt)}, ${due}`}
        actions={<>
          <Btn icon="back" onClick={() => nav('/on-thi')}>Danh sách</Btn>
          <Btn icon="upload" onClick={exportXlsx} disabled={!n} data-testid="ot-asg-xlsx">Xuất Excel</Btn>
          {mine ? <Btn icon="settings" onClick={() => setEdit(true)}>Sửa</Btn> : null}
          {mine ? <Btn kind="ghost" icon="trash" onClick={() => setAskDel(true)}>Xoá</Btn> : null}
        </>}
      />
      {askDel ? <ConfirmBar text={`Xoá bài giao “${a.title}”? Bài làm của học sinh vẫn giữ (tính vào luyện tự do).`} busy={del.isPending} onCancel={() => setAskDel(false)} onConfirm={() => del.mutate(a.id, { onSuccess: () => nav('/on-thi') })} /> : null}
      <ErrorNote error={del.error ?? grant.error} />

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
        {!n ? <Empty icon="team" title="Chưa có học sinh">Không có em nào trong phạm vi thầy/cô được xem.</Empty> : (
          <div className="tc-tablewrap">
            <table className="tc-table ot-prog" data-testid="ot-asg-progress">
              <thead>
                <tr>
                  <th>Học sinh</th><th>Lớp</th>
                  {rounds.map((x, i) => <th key={x.setId} title={x.title}>Vòng {i + 1}<div className="tc-muted tc-small ot-thsub">{x.title}</div></th>)}
                  <th>Trạng thái</th><th />
                </tr>
              </thead>
              <tbody>
                {r.students.map((s) => {
                  const st = rowState(s);
                  return (
                    <tr key={s.studentId}>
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
                      <td><span className={`tc-chip${st.tone === 'ok' ? ' tc-chip--ok' : st.tone ? ' tc-chip--warn' : ''}`}>{st.text}</span></td>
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
            </table>
          </div>
        )}
      </section>
      {view ? <StudentWork r={r} row={view} onClose={() => setView(null)} /> : null}
      <AssignDialog open={edit} onClose={() => setEdit(false)} user={user} style={a.style} grade={a.grade} editing={a} onSaved={() => setEdit(false)} />
    </div>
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
