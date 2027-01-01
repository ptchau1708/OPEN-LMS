import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { EXAM_LEVEL_LABEL, EXAM_LEVELS, type ExamReportStudent, type Profile } from '@openedu/contracts';
import { csvFileName, downloadText, examReportCsv, guardLines, guardSettingsText, useAllowRetake, useExamReport, useGuardReport, useItemsByIds, useReleaseResults } from '@openedu/data';
import { Avatar, Btn, ErrorNote, Loading, PageHead } from '../../components/common';
import { LevelBadge } from '../../lib/assess';
import { fmtDateTime, shorten } from '../../lib/format';
import { useFresh } from '../../lib/news';
import { ExamTabs, LevelTag, fmtPoints } from './shared';
import { EssayGrader } from './EssayGrader';
import { PupilWork } from './PupilWork';
import { NoticeBar, useRutXoa, type GivenNotice, type PullTarget } from '../assign/RutXoa';

const pTone = (p: number | null) => (p === null ? 'none' : p >= 0.8 ? 'hi' : p >= 0.5 ? 'mid' : 'lo');

export default function ExamResults({ user }: { user: Profile }) {
  const { examId } = useParams();
  const nav = useNavigate();
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const rq = useExamReport(examId);
  const release = useReleaseResults();
  const retake = useAllowRetake();
  // Bài làm đang mở nằm trong địa chỉ (?hs=): mở thẳng được từ hồ sơ học sinh, tải lại trang vẫn còn.
  const here = useLocation();
  const [sp, setSp] = useSearchParams();
  const work = sp.get('hs');
  const setWork = (hs: string | null) => setSp((p) => { const n = new URLSearchParams(p); if (hs) n.set('hs', hs); else n.delete('hs'); return n; }, { replace: true, state: here.state });
  const [msg, setMsg] = useState<string | null>(null);
  const [grading, setGrading] = useState<{ hs: string; lan?: string } | null>(null);
  const fresh = useFresh('gv-lam-xong', examId);
  // Đề bật chế độ phòng thi: thêm số lần rời bài của lần làm đang xem vào ghi chú từng em.
  const guardLog = useGuardReport(rq.data?.exam.guard ? { work: 'exam', id: rq.data.exam.id } : null, { live: !!rq.data?.inProgress });
  const r = useMemo(() => {
    if (!rq.data || !guardLog.data) return rq.data;
    const noted = (s: ExamReportStudent): ExamReportStudent => {
      const lines = guardLines((guardLog.data[s.student.id] ?? []).filter((x) => x.attemptId === s.attempt?.id));
      return lines.length && s.integrity ? { ...s, integrity: { ...s.integrity, lines: [...lines, ...s.integrity.lines] } } : s;
    };
    return { ...rq.data, students: rq.data.students.map(noted), ...(rq.data.others ? { others: rq.data.others.map(noted) } : {}) };
  }, [rq.data, guardLog.data]);
  const ids = useMemo(() => r?.questions.map((q) => q.itemId) ?? [], [r]);
  const items = useItemsByIds(ids);
  const e0 = r?.exam;
  const target: PullTarget = { kind: 'exam', id: examId ?? '', title: e0?.title ?? '', ...(e0?.withdrawnAt ? { withdrawnAt: e0.withdrawnAt } : {}) };
  const { buttons, ask } = useRutXoa({ t: target, me: user, onNotice: setNotice, onDeleted: () => nav('/de-kiem-tra', { replace: true }), ...(e0?.status === 'draft' ? { only: 'xoa' as const } : {}) });
  if (rq.isLoading) return <div className="tc-page"><Loading /></div>;
  if (!r) return <div className="tc-page"><ErrorNote error={rq.error} onRetry={() => void rq.refetch()} /></div>;
  const e = r.exam;
  const maxBar = Math.max(1, ...r.distribution);
  const flagged = r.students.filter((s) => s.integrity?.lines.length).length;
  const needsRelease = e.resultsPolicy === 'after-release' && !e.releasedAt;
  const variants = e.onlineVariants === 'AB' ? (['A', 'B'] as const) : (['A'] as const);
  const hasEssays = (e.essays?.length ?? 0) > 0;
  const rows = [...r.students, ...(r.others ?? [])];
  const inClass = r.students.length;
  const pendingList = r.students.filter((s) => s.attempt?.status === 'submitted' && s.attempt.essayPending);

  return (
    <div className="tc-page ex-page">
      <PageHead title={`Kết quả: ${e.title}`} sub={`${fmtDateTime(e.openAt)} → ${fmtDateTime(e.closeAt)} · ${e.durationMin} phút${e.guard?.on ? ` · ${guardSettingsText(e.guard)}` : ''}`}
        actions={<>
          <Btn icon="download" onClick={() => downloadText(csvFileName(`ket-qua-${e.title}`), examReportCsv(r))}>Xuất CSV</Btn>
          {needsRelease ? <Btn kind="primary" icon="eye" disabled={release.isPending} onClick={() => release.mutate(e.id, { onSuccess: () => setMsg('Đã công bố. Học sinh xem được điểm ở trang Hôm nay.') })}>Công bố kết quả</Btn>
            : <span className="tc-chip tc-chip--ok">{e.resultsPolicy === 'immediate' ? 'Học sinh thấy điểm ngay khi nộp' : 'Đã công bố'}</span>}
          {buttons}
        </>} />
      {ask}
      <NoticeBar notice={notice} onNotice={setNotice} />
      {e.withdrawnAt && !notice ? <div className="tc-alert tc-alert--warn" role="status" data-testid="withdrawn-note">Đề đã rút lại lúc {fmtDateTime(e.withdrawnAt)}: học sinh không thấy đề và điểm.</div> : null}
      <ExamTabs exam={e} />
      {guardLog.error ? <ErrorNote error="Chưa tải được số lần rời bài." onRetry={() => void guardLog.refetch()} /> : null}
      {msg ? <div className="tc-alert tc-alert--ok" role="status">{msg}</div> : null}
      <div className="ex-stats">
        <div className="tc-card"><span>Đã nộp</span><b>{r.submitted}/{r.students.length}</b></div>
        <div className="tc-card"><span>Đang làm</span><b>{r.inProgress}</b></div>
        <div className="tc-card"><span>Chưa làm</span><b>{r.notStarted}</b></div>
        <div className="tc-card"><span>Điểm trung bình</span><b>{r.mean === null ? '–' : String(r.mean).replace('.', ',')}</b></div>
        <div className="tc-card"><span>Có ghi chú</span><b>{flagged}</b></div>
        {hasEssays ? <div className="tc-card"><span>Chờ chấm tự luận</span><b data-testid="essay-pending-count">{pendingList.length}</b></div> : null}
      </div>
      {hasEssays && pendingList.length ? (
        <div className="tc-alert tc-alert--warn ex-row-between" role="status">
          <span>Còn {pendingList.length} bài chưa chấm phần tự luận — các em này chưa có điểm (điểm = máy chấm + tự luận, làm tròn theo TT27).</span>
          <Btn kind="primary" icon="pencil" onClick={() => setGrading({ hs: pendingList[0]!.student.id })} data-testid="essay-grade-start">Chấm tự luận</Btn>
        </div>
      ) : null}
      <div className="tc-grid2">
        <section className="tc-card">
          <h2 className="ex-h2">Phổ điểm</h2>
          <div className="ex-dist" role="img" aria-label={`Phổ điểm: ${r.distribution.map((n, i) => `${i} điểm: ${n} em`).join(', ')}`}>
            {r.distribution.map((n, i) => (
              <div key={i} className="ex-dist__col">
                <span className="ex-dist__n">{n || ''}</span>
                <i style={{ height: `${(n / maxBar) * 100}%` }} className={i >= 9 ? 'is-t' : i >= 5 ? 'is-h' : 'is-c'} />
                <span className="ex-dist__x">{i}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="tc-card">
          <h2 className="ex-h2">Theo ô ma trận <span className="tc-muted tc-small">(tỉ lệ điểm đạt)</span></h2>
          <table className="tc-table ex-cellmap">
            <thead><tr><th>Mạch</th>{EXAM_LEVELS.map((l) => <th key={l} className="ex-c">{EXAM_LEVEL_LABEL[l]}</th>)}</tr></thead>
            <tbody>
              {e.rows.map((row) => (
                <tr key={row.id}><td>{row.label}</td>{EXAM_LEVELS.map((l) => {
                  const c = r.cells.find((x) => x.rowId === row.id && x.level === l);
                  return <td key={l} className="ex-c">{c ? <span className={`ex-p ex-p--${pTone(c.p)}`}>{c.p === null ? '–' : `${Math.round(c.p * 100)}%`}</span> : <span className="tc-muted">·</span>}</td>;
                })}</tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <section className="tc-card tc-card--flush">
        <div className="ex-pad"><h2 className="ex-h2">Học sinh</h2><p className="tc-small tc-muted">Bấm tên hoặc “Xem bài” để xem em trả lời từng câu. Ghi chú chỉ để thầy/cô tham khảo và trò chuyện với em — hệ thống không trừ điểm.</p></div>
        <div className="tc-tablewrap">
          <table className="tc-table">
            <thead><tr><th>Học sinh</th><th>Đề</th><th>Trạng thái</th><th className="ex-c">Điểm</th><th className="ex-c">Gợi ý mức</th><th>Ghi chú</th><th /></tr></thead>
            <tbody>
              {rows.map((s, i) => {
                const a = s.attempt;
                const last = s.tries?.[0] ?? a; // lần mới nhất (lần được tính điểm có thể là lần trước đó)
                return (
                  <tr key={s.student.id}>
                    <td><span className="tc-row"><Avatar mascot={s.student.avatarMascot} color={s.student.avatarColor} size={28} />{a ? <button type="button" className="ex-namebtn" onClick={() => setWork(s.student.id)}>{s.student.name}</button> : s.student.name}{i >= inClass ? <small className="tc-muted">không còn trong danh sách</small> : null}{fresh(a?.submittedAt) ? <em className="tc-fresh">mới</em> : null}</span></td>
                    <td>{a?.variant ?? ''}{a && s.tries ? <span className="tc-muted tc-small"> · lần {a.attemptNo}{last !== a ? ` trên ${s.tries.length} lần` : ''}</span> : null}</td>
                    <td className="tc-small">{!a ? <span className="tc-muted">Chưa làm</span> : a.status === 'submitted' ? `${a.autoSubmitted ? 'Hết giờ, tự nộp' : 'Đã nộp'} ${fmtDateTime(a.submittedAt ?? undefined)}` : s.overdue ? 'Quá giờ' : 'Đang làm'}{last?.retakeAllowed ? <span className="tc-chip ex-ml">Được làm lại</span> : null}</td>
                    <td className="ex-c">{a?.status === 'submitted' ? (typeof a.score10 === 'number'
                      ? <><b className="ex-score">{a.score10}</b><span className="tc-muted tc-small"> ({fmtPoints(a.score ?? 0)}/{fmtPoints(a.maxScore ?? 0)})</span></>
                      : <span className="tc-chip tc-chip--warn" title="Điểm phần máy chấm — chờ thầy/cô chấm tự luận">Chờ chấm TL · {fmtPoints(a.score ?? 0)}/{fmtPoints(a.maxScore ?? 0)}</span>) : '–'}</td>
                    <td className="ex-c"><LevelBadge level={s.level ?? null} /></td>
                    <td className="ex-flags">{s.integrity?.lines.length ? s.integrity.lines.map((l) => <span key={l} className="ex-flag">{l}</span>) : a ? <span className="tc-muted tc-small">Không có</span> : null}</td>
                    <td className="ex-right"><span className="tc-row ex-endrow">
                      {a ? <Btn size="sm" icon="eye" onClick={() => setWork(s.student.id)} data-testid="view-work">Xem bài</Btn> : null}
                      {hasEssays && a?.status === 'submitted' ? <Btn size="sm" kind={a.essayPending ? 'primary' : 'default'} icon="pencil" onClick={() => setGrading({ hs: s.student.id })}>{a.essayPending ? 'Chấm TL' : 'Sửa điểm TL'}</Btn> : null}
                      {last?.status === 'submitted' && !last.retakeAllowed && i < inClass ? <Btn size="sm" disabled={retake.isPending} onClick={() => retake.mutate({ examId: e.id, studentId: s.student.id }, { onSuccess: () => setMsg(`Đã cho ${s.student.name} làm lại. Em sẽ thấy bài trên trang Hôm nay.`), onError: (x) => setMsg((x as Error).message) })}>Cho làm lại</Btn> : null}
                    </span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="tc-card tc-card--flush">
        <div className="ex-pad"><h2 className="ex-h2">Độ khó từng câu</h2><p className="tc-small tc-muted">p = điểm trung bình của câu (0–100%). Dưới 50%: câu khó với lớp — nên ôn lại kĩ năng này.</p></div>
        <div className="tc-tablewrap">
          <table className="tc-table">
            <thead><tr>{variants.length > 1 ? <th>Đề</th> : null}<th>Câu</th><th>Mức</th><th>Nội dung</th><th className="ex-c">Số em</th><th>Độ khó p</th></tr></thead>
            <tbody>
              {r.questions.map((q) => (
                <tr key={`${q.variant}${q.slotId}`}>
                  {variants.length > 1 ? <td>{q.variant}</td> : null}
                  <td>{q.no}</td><td><LevelTag level={q.level} /></td>
                  <td className="tc-small">{shorten(items.data?.[q.itemId]?.prompt.text ?? q.itemId, 90)}</td>
                  <td className="ex-c">{q.n}</td>
                  <td><span className="ex-pbar"><i className={`ex-p--${pTone(q.p)}`} style={{ width: `${Math.round((q.p ?? 0) * 100)}%` }} /></span> {q.p === null ? '–' : `${Math.round(q.p * 100)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <PupilWork exam={e} students={rows} id={work} leaves={guardLog.data ?? undefined} onPick={setWork} onClose={() => setWork(null)} onGrade={(hs, lan) => setGrading({ hs, ...(lan ? { lan } : {}) })} />
      {hasEssays ? <EssayGrader exam={e} students={rows} startId={grading?.hs ?? null} {...(grading?.lan ? { startTry: grading.lan } : {})} onClose={() => setGrading(null)} onSaved={setMsg} /> : null}
    </div>
  );
}
