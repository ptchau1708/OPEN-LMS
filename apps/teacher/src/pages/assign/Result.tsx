/**
 * Kết quả một bài giảng / gói HTML5 đã giao (/giao-bai/xem/:id): từng em, câu sai nhiều, bài vẽ - ghi âm - viết, so sánh các lượt.
 * Bấm một em để xem em trả lời từng câu (?hs=<id> mở sẵn). Gói câu hỏi, bài đọc xem ở pages/qpack/AssignTrack. docs/BAO_CAO_BAI_GIAO.md
 */
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { Item, LearningEvent, Profile } from '@openedu/contracts';
import { ActivityView } from '@openedu/activity-engine';
import {
  bridge, GIVEN_LABEL, guardSettingsText, roundsOf, useAssignments, useDataSource, useGuardReport, useItemsByIds, useLessons, usePackages, useStudents, type AssignmentReport, type StudentResult,
} from '@openedu/data';
import { KidShell } from '@openedu/ui';
import { Btn, Dialog, Empty, ErrorNote, Loading, PageHead, Seg } from '../../components/common';
import { GuardCell, guardBreak } from '../../components/Guard';
import { LessonWorks } from '../../components/LessonWorks';
import { NoSkillNote } from '../../components/SkillTag';
import { useClasses } from '../../lib/focusGrade';
import { useFresh } from '../../lib/news';
import { resultPath } from '../../lib/givenPath';
import { cx, fmtDateTime, shorten, typeLabel } from '../../lib/format';
import { GivenActions } from './GivenActions';
import { NoticeBar, type GivenNotice } from './RutXoa';
import { rowOf, useGivenReports } from './given';
import { headIcon } from './GivenList';
import { roundLabel, STATUS } from './report';
import '../onthi/onthi.css';
import './giao.css';

/** Từng câu của một em: câu trả lời cuối, đúng / sai, số lần trả lời. */
function KidWork({ kid, r, events, items, onClose }: { kid: StudentResult; r: AssignmentReport; events: LearningEvent[]; items: Record<string, Item | null | undefined>; onClose: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const mine = events.filter((e) => e.userId === kid.studentId && e.verb === 'answered').sort((x, y) => x.at.localeCompare(y.at));
  return (
    <Dialog open wide title={`Bài làm của ${kid.name}`} onClose={onClose} footer={<Btn onClick={onClose}>Đóng</Btn>}>
      <div className="tc-stack" data-testid="kid-work">
        <p><b>{kid.percent !== null ? `${kid.percent}%` : STATUS[kid.status]}</b> <span className="tc-muted">· trả lời {kid.answered}/{kid.total} câu{r.graded ? ` · đúng ngay lần đầu ${kid.firstTry} câu` : ''}{kid.minutes ? ` · ${kid.minutes} phút` : ''}{kid.late ? ' · nộp muộn' : ''}</span></p>
        <ol className="ot-review">
          {r.questions.map((q) => {
            const all = mine.filter((e) => e.objectId === q.itemId);
            const last = all[all.length - 1];
            const it = items[q.itemId];
            const score = last?.result?.score ?? (last?.result?.correct ? 1 : 0);
            const isOpen = open === q.itemId;
            const word = !last ? 'Chưa trả lời' : q.ungraded ? 'Đã nộp, không tính điểm' : score >= 1 ? 'Đúng' : score > 0 ? `Đúng một phần (${Math.round(score * 100)}%)` : 'Sai';
            return (
              <li key={q.itemId} className={!last ? 'is-skip' : q.ungraded || score >= 1 ? 'is-ok' : 'is-no'}>
                <button type="button" className="ot-review__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : q.itemId)}>
                  <span>Câu {q.index + 1}</span>
                  <span className="tc-muted gb-kidq">{it ? `${typeLabel(it.type)} · ${shorten(it.prompt.text, 80)}` : ''}{all.length > 1 ? ` · trả lời ${all.length} lần` : ''}</span>
                  <b>{word}</b>
                </button>
                {isOpen ? (!it ? <p className="tc-small tc-muted">Câu này không còn trong ngân hàng.</p> : q.ungraded ? <p className="tc-small tc-muted">Xem ở mục Bài vẽ, ghi âm, viết, bình chọn cuối trang.</p> : (
                  <>
                    {last && last.result?.response === undefined ? <p className="tc-small tc-muted">Lần làm này không lưu câu trả lời, chỉ biết đúng hay sai.</p> : null}
                    <KidShell className="ot-review__kid" bigText={false}><ActivityView item={it} value={last?.result?.response as never} onChange={() => undefined} disabled reveal /></KidShell>
                  </>
                )) : null}
              </li>
            );
          })}
        </ol>
      </div>
    </Dialog>
  );
}

export default function AssignmentResult({ user }: { user: Profile }) {
  const { id = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const here = useLocation();
  const ds = useDataSource();
  const lop = sp.get('lop') ?? '';
  const inClass = useAssignments({ classId: lop || undefined });
  const missing = !lop || (!!inClass.data && !inClass.data.some((x) => x.id === id));
  // Link không kèm lớp: tìm trong mọi bài thầy/cô xem được.
  const wide = useQuery({ queryKey: ['assignments', 'moi-lop'], queryFn: () => ds.listAssignments({}), enabled: missing });
  const all = useMemo(() => (missing ? wide.data : inClass.data) ?? [], [missing, wide.data, inClass.data]);
  const a = all.find((x) => x.id === id);
  const rounds = a ? roundsOf(a, all) : [];
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const className = classes.data?.find((c) => c.id === a?.classId)?.name ?? '';
  const students = useStudents(a?.classId);
  const lessons = useLessons();
  const pkgs = usePackages();
  const rep = useGivenReports(rounds.map(rowOf), students.data);
  const r = rep.reports[id];
  const items = useItemsByIds(r?.questions.map((q) => q.itemId) ?? []);
  const byId: Record<string, Item | null | undefined> = items.data ?? {};
  const ev = useQuery({ queryKey: ['assign-report-events', id], queryFn: () => ds.listEvents({ assignmentIds: [id], limit: 50_000 }), enabled: !!a && a.targetType !== 'package', staleTime: 30_000 });
  const guardLog = useGuardReport(a?.guard ? { work: 'asg', id } : null);
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const fresh = useFresh('gv-lam-xong', id);
  const kid = r?.students.find((s) => s.studentId === sp.get('hs'));
  const setKid = (hs: string | null) => setSp((p) => { const n = new URLSearchParams(p); if (hs) n.set('hs', hs); else n.delete('hs'); return n; }, { replace: true, state: here.state });
  const home = { to: `/giao-bai${a ? `?lop=${encodeURIComponent(a.classId)}` : ''}`, label: 'Bài đã giao' };

  if ((lop && inClass.isLoading) || (missing && wide.isLoading)) return <div className="tc-page"><Loading /></div>;
  if (!a) return <div className="tc-page"><PageHead title="Kết quả bài giao" back={home} /><ErrorNote error={inClass.error ?? wide.error} /><NoticeBar notice={notice} all={all} onNotice={setNotice} />{inClass.error || wide.error || notice ? null : <Empty icon="search" title="Không tìm thấy bài này">Bài có thể đã bị xoá.</Empty>}</div>;

  const isPkg = a.targetType === 'package';
  const lesson = lessons.data?.find((l) => l.id === a.targetId);
  const label = (x: string) => shorten(byId[x]?.prompt.text ?? x, 90);
  const exportXlsx = () => {
    const list = rounds.map((x) => rep.reports[x.id]).filter((x): x is AssignmentReport => !!x);
    bridge.downloadBytes(`bao-cao-${rounds[0]!.title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.xlsx`, bridge.reportXlsx({ title: `Báo cáo “${rounds[0]!.title}”`, className, reports: list, itemLabel: label }));
  };
  const who = a.studentIds.length ? `${a.studentIds.length} em` : 'cả lớp';

  return (
    <div className="tc-page tc-page--wide gb-page" data-testid="assign-detail">
      <PageHead title={a.title} back={home} {...headIcon(a.targetType)}
        sub={`${GIVEN_LABEL[a.targetType]}${className ? ` · Lớp ${className}, ${who}` : ''} · Mở ${fmtDateTime(a.openAt)}${a.dueAt ? ` · Hạn ${fmtDateTime(a.dueAt)}, ${a.latePolicy === 'lock' ? 'khóa bài khi quá hạn' : 'cho nộp muộn'}` : ' · Không hạn'}${a.guard?.on ? ` · ${guardSettingsText({ ...a.guard, maxLeaves: 0 })}` : ''}`}
        actions={<Btn icon="download" disabled={!r} onClick={exportXlsx} data-testid="detail-export">Xuất Excel</Btn>} />
      {a.withdrawnAt ? <p><span className="tc-chip tc-chip--warn">Đã rút {fmtDateTime(a.withdrawnAt)}, học sinh không thấy</span></p> : null}
      <GivenActions row={rowOf(a)} me={user} students={students.data ?? []} all={all} onNotice={setNotice} onDeleted={() => nav(home.to, { replace: true })} />
      <NoticeBar notice={notice} all={all} onNotice={setNotice} />
      {rounds.length > 1 ? (
        <section className="tc-card tc-stack">
          <Seg label="Lượt" value={id} onChange={(x) => nav(resultPath(rounds.find((y) => y.id === x) ?? a), { replace: true, state: here.state })} options={rounds.map((x) => ({ value: x.id, label: roundLabel(x) }))} />
          <table className="tc-table tc-table--compact" data-testid="detail-rounds">
            <thead><tr><th>Lượt</th><th>Mở</th><th>Hạn</th><th>Số em</th><th>Hoàn thành</th><th>Điểm TB</th></tr></thead>
            <tbody>{rounds.map((x) => { const s = rep.reports[x.id]?.summary; return <tr key={x.id} className={cx(x.id === id && 'is-active')}><td>{roundLabel(x)}</td><td>{fmtDateTime(x.openAt)}</td><td>{x.dueAt ? fmtDateTime(x.dueAt) : '—'}</td><td>{s?.assigned ?? '…'}</td><td>{s ? `${s.completed}/${s.assigned}` : '…'}</td><td>{s?.avgPercent ?? '—'}{s?.avgPercent != null ? '%' : ''}</td></tr>; })}</tbody>
          </table>
        </section>
      ) : null}
      {rep.bad.size ? <ErrorNote error="Chưa tải được kết quả." onRetry={rep.refetch} /> : null}
      <ErrorNote error={students.error} onRetry={() => void students.refetch()} />
      {guardLog.error ? <ErrorNote error="Chưa tải được số lần rời bài." onRetry={() => void guardLog.refetch()} /> : null}
      {!r ? (rep.bad.size || students.error ? null : <Loading />) : (
        <>
          <dl className="gb-sum">
            <div><dt>Hoàn thành</dt><dd>{r.summary.completed}/{r.summary.assigned}<small>em</small></dd></div>
            <div><dt>Đang làm</dt><dd>{r.summary.started - r.summary.completed}</dd></div>
            <div><dt>Điểm trung bình</dt><dd>{r.summary.avgPercent ?? '—'}{r.summary.avgPercent != null ? '%' : ''}</dd></div>
            <div className={cx(r.summary.late > 0 && 'is-warn')}><dt>Nộp muộn</dt><dd>{r.summary.late}</dd></div>
            <div className={cx(r.summary.overdue > 0 && 'is-warn')}><dt>Quá hạn chưa xong</dt><dd>{r.summary.overdue}</dd></div>
          </dl>
          {items.data ? <NoSkillNote me={user} items={r.questions.filter((q) => !q.ungraded).map((q) => byId[q.itemId]).filter((i): i is Item => !!i)} /> : null}
          <div className={cx('gb-result', isPkg && 'is-one')}>
            <section className="tc-card">
              <h2>Từng học sinh</h2>
              <table className="tc-table" data-testid="detail-students">
                <thead><tr><th>Học sinh</th><th>Trạng thái</th><th>Điểm</th>{isPkg ? null : <th>Đúng ngay</th>}<th>Xong lúc</th>{a.guard ? <th>Rời bài</th> : null}{isPkg ? null : <th />}</tr></thead>
                <tbody>{[...r.students].sort((x, y) => (y.percent ?? -1) - (x.percent ?? -1)).map((s) => (
                  <tr key={s.studentId}>
                    <td>{s.name}{fresh(s.finishedAt) ? <em className="tc-fresh">mới</em> : null}</td>
                    <td>{s.overdue ? <span className="tc-bad">Quá hạn</span> : STATUS[s.status]}{s.late ? <span className="tc-warn"> · muộn</span> : null}</td>
                    <td>{s.percent !== null ? `${s.percent}%` : '—'} {isPkg ? null : <span className="tc-muted tc-small">(làm {s.answered}/{s.total} câu)</span>}</td>
                    {isPkg ? null : <td>{s.answered && r.graded ? `${s.firstTry}/${r.graded}` : '—'}</td>}
                    <td className="tc-small">{s.finishedAt ? fmtDateTime(s.finishedAt) : ''}{s.minutes ? <span className="tc-muted"> · {s.minutes}′</span> : null}</td>
                    {a.guard ? <td><GuardCell name={s.name} events={guardLog.data?.[s.studentId]} breakMs={guardBreak(a)} /></td> : null}
                    {isPkg ? null : <td>{s.answered ? <Btn size="sm" onClick={() => setKid(s.studentId)} aria-label={`Xem bài của ${s.name}`} data-testid="detail-kid">Xem bài</Btn> : null}</td>}
                  </tr>
                ))}</tbody>
              </table>
            </section>
            {isPkg ? <p className="tc-small tc-muted">Gói HTML5: em xong khi gói báo xong hoặc em bấm “Em làm xong rồi”. Điểm lấy lần cao nhất; gói không báo điểm thì để trống.</p> : (
              <section className="tc-card">
                <h2>Câu hỏi <small className="tc-muted tc-small">sai nhiều lên trước</small></h2>
                <ol className="tc-qstats" data-testid="detail-questions">
                  {[...r.questions].sort((x, y) => (x.percent ?? 101) - (y.percent ?? 101)).map((q) => (
                    <li key={q.itemId}>
                      {q.ungraded ? null : <span className="tc-qstats__bar" style={{ ['--p' as string]: `${q.percent ?? 0}%` }} aria-hidden="true" />}
                      <span><strong>Câu {q.index + 1}.</strong> {label(q.itemId)}</span>
                      <span className={cx('tc-small', (q.percent ?? 100) < 50 ? 'tc-bad' : 'tc-muted')}>{q.ungraded ? `${q.answered} em đã nộp, không tính điểm` : q.percent !== null ? `${q.correct}/${q.answered} em đúng (${q.percent}%)` : 'Chưa em nào làm'}</span>
                    </li>
                  ))}
                </ol>
                {r.pages?.length ? <p className="tc-small tc-muted" data-testid="detail-pages">Trang tương tác HTML5: {r.pages.map((p) => `${pkgs.data?.find((x) => x.id === p.packageId)?.title ?? 'Trang tương tác'}, ${p.done} em đã xong${p.percent !== null ? `, trung bình ${p.percent}%` : ''}`).join('; ')}. Không tính vào điểm bài.</p> : null}
              </section>
            )}
          </div>
          {lesson && items.data && r.questions.some((q) => q.ungraded) ? (
            <section className="tc-card"><LessonWorks lessonId={a.targetId} assignmentId={id} itemIds={r.questions.filter((q) => q.ungraded).map((q) => q.itemId)} items={byId as Record<string, Item>} students={students.data ?? []} /></section>
          ) : null}
        </>
      )}
      {kid && r && !isPkg && ev.data ? <KidWork kid={kid} r={r} events={ev.data} items={byId} onClose={() => setKid(null)} /> : null}
    </div>
  );
}
