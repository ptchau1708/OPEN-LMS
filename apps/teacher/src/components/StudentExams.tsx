/**
 * Hồ sơ học sinh › Kiểm tra và hướng hỗ trợ (docs/THONG_KE_KIEM_TRA.md, SQL 64): điểm qua từng bài so với lớp, phần mạnh, phần yếu,
 * việc thầy/cô nên làm. Giao được ngay một bộ ôn đúng phần em yếu. Gồm cả bài của các năm trước, lớp trước.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { EXAM_LEVELS, EXAM_LEVEL_HINT, EXAM_LEVEL_LABEL, subjectLabelFor, type ClassInfo, type Grade, type Profile, type SubjectId } from '@openedu/contracts';
import {
  buildPupilExams, examSpan, examTermName, NO_TOPIC, pctText, practicePick, PUPIL_EXAM_STATE_LABEL, useDataSource, useDocHieuService, usePupilExamStats, useSchoolSettings,
  type ExamAdvice, type ExamPeriodKind,
} from '@openedu/data';
import { Icon } from '@openedu/ui';
import { useRemediate } from '../lib/remediate';
import { cx, fmtDate } from '../lib/format';
import { Btn, ErrorNote, Loading, Seg } from './common';
import { n1, NeedTag, PracticeLink, RateBar, ScoreLine } from './ExamCharts';

const KINDS: { value: ExamPeriodKind; label: string }[] = [{ value: 'hoc-ki', label: 'Học kì này' }, { value: 'nam-hoc', label: 'Năm học này' }, { value: 'het', label: 'Từ trước tới nay' }];

export function StudentExamsCard({ student, user, cls }: { student: Pick<Profile, 'id' | 'name' | 'grade'>; user: Profile; cls?: Pick<ClassInfo, 'id' | 'name' | 'grade'> }) {
  const q = usePupilExamStats(student.id);
  const terms = useSchoolSettings().data?.terms;
  const [kind, setKind] = useState<ExamPeriodKind>('nam-hoc');
  const [mon, setMon] = useState<SubjectId | ''>('');
  const [all, setAll] = useState(false);
  const [xls, setXls] = useState<unknown>(null);
  const ref = useRef<HTMLElement>(null);
  const grade = (cls?.grade ?? student.grade ?? 1) as Grade;
  const span = useMemo(() => examSpan(kind, new Date(), terms), [kind, terms]);
  const label = span?.label ?? 'Từ trước tới nay';
  const subjects = useMemo(() => [...new Set((q.data?.exams ?? []).map((e) => e.subject))], [q.data]);
  const s = useMemo(() => (q.data ? buildPupilExams(q.data, student.id, { ...(span ? { from: span.from, to: span.to } : {}), subject: mon }) : null), [q.data, student.id, span, mon]);
  const ready = !!q.data;
  // Mở từ trang thống kê của lớp (…#kiem-tra): cuộn tới đúng phần này khi đã có số liệu.
  useEffect(() => { if (ready && window.location.hash.endsWith('#kiem-tra')) ref.current?.scrollIntoView({ block: 'start' }); }, [ready]);

  const exportXlsx = async () => {
    if (!s) return;
    setXls(null);
    try {
      const { downloadPupilExams } = await import('../pages/exam/examStatsFile');
      downloadPupilExams({ name: student.name, ...(cls ? { className: cls.name } : {}), label: mon ? `${label}, ${subjectLabelFor(mon, grade)}` : label, stats: s });
    } catch (e) { setXls(e); }
  };
  const points = (s?.rows ?? []).filter((r) => r.score10 !== undefined).reverse().slice(-16).map((r) => ({
    key: r.exam.id, label: fmtDate(r.exam.openAt).slice(0, 5), you: r.score10!, ...(r.classMean !== undefined ? { cls: r.classMean } : {}),
    tip: `${r.exam.title}\n${subjectLabelFor(r.exam.subject, grade)}, ${fmtDate(r.exam.openAt)}\nEm ${n1(r.score10)}${r.classMean !== undefined ? `, lớp ${n1(r.classMean)}` : ''}`,
  }));
  const rows = all ? s?.rows ?? [] : (s?.rows ?? []).slice(0, 6);
  return (
    <section className="tc-card tc-stack tk" id="kiem-tra" ref={ref} data-testid="profile-exams">
      <header className="tc-card__head">
        <h2>Kiểm tra và hướng hỗ trợ</h2>
        <span className="tc-row tc-wrap tc-noprint">
          {subjects.length > 1 ? <select className="tc-input" value={mon} onChange={(e) => setMon(e.target.value as SubjectId | '')} aria-label="Lọc theo môn" data-testid="px-subject"><option value="">Mọi môn</option>{subjects.map((x) => <option key={x} value={x}>{subjectLabelFor(x, grade)}</option>)}</select> : null}
          <Seg label="Khoảng thời gian" value={kind} onChange={setKind} options={KINDS} />
          <Btn size="sm" icon="download" disabled={!s?.rows.length} onClick={() => void exportXlsx()} data-testid="px-export">Xuất Excel</Btn>
        </span>
      </header>
      <ErrorNote error={xls} />
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : !s ? null : !s.rows.length ? (
        <p className="tc-muted tc-small">{q.data?.exams.length ? `${label} em chưa có bài kiểm tra${mon ? ' môn này' : ''}. Chọn “Từ trước tới nay” để xem các bài cũ.` : 'Em chưa được giao bài kiểm tra nào.'}</p>
      ) : (
        <>
          <dl className="gb-sum" data-testid="px-sum">
            <div><dt>Nhận định</dt><dd><NeedTag need={s.need} /></dd></div>
            <div><dt>Điểm trung bình</dt><dd>{n1(s.mean)}{s.classMean !== null ? <small>lớp {n1(s.classMean)}</small> : null}</dd></div>
            <div><dt>Cao nhất, thấp nhất</dt><dd>{s.best === null ? '—' : `${n1(s.best)} – ${n1(s.worst)}`}</dd></div>
            <div><dt>Xu hướng</dt><dd>{s.trend === null ? '—' : s.trend === 'deu' ? 'Giữ đều' : `${s.trend === 'tang' ? 'Tăng' : 'Giảm'} ${n1(Math.abs(s.delta!))}`}</dd></div>
            <div className={cx(s.missing > 0 && 'is-warn')}><dt>Đã làm</dt><dd>{s.done}<small>trên {s.assigned} bài{s.missing ? `, bỏ ${s.missing}` : ''}</small></dd></div>
          </dl>
          {s.advice.length ? (
            <div className="tc-stack">
              <h3>Hướng hỗ trợ</h3>
              <ul className="tk-todo" data-testid="px-advice">{s.advice.map((a) => <AdviceRow key={a.id} a={a} student={student} user={user} cls={cls} grade={grade} used={q.data!.exams.flatMap((e) => (e.questions ?? []).map((x) => x.itemId))} />)}</ul>
            </div>
          ) : null}
          <div className="tk-two">
            {points.length ? <div><h3>Điểm qua từng bài</h3><ScoreLine points={points} name={student.name} /></div> : null}
            {s.topics.length ? (
              <div>
                <h3>Nội dung em đã làm</h3>
                <div className="tc-tablewrap"><table className="tc-table tc-table--compact tk-table" data-testid="px-topics">
                  <thead><tr><th>Mạch</th><th>Đạt</th>{EXAM_LEVELS.map((l) => <th key={l} className="tk-n" title={EXAM_LEVEL_HINT[l]}>{EXAM_LEVEL_LABEL[l]}</th>)}</tr></thead>
                  <tbody>{s.topics.slice(0, 10).map((t) => <tr key={t.key}><td>{t.label === NO_TOPIC ? <span className="tc-muted">{t.label}</span> : t.label} <small>{mon || subjects.length < 2 ? '' : `${subjectLabelFor(t.subject, grade)}, `}{t.n} câu</small></td><td><RateBar p={t.p} n={t.n} /></td>{EXAM_LEVELS.map((l) => <td key={l} className="tk-n">{t.levels[l].p === null ? '' : pctText(t.levels[l].p!)}</td>)}</tr>)}</tbody>
                </table></div>
              </div>
            ) : null}
          </div>
          <div>
            <h3>Các bài kiểm tra</h3>
            <div className="tc-tablewrap"><table className="tc-table tc-table--compact tk-table" data-testid="px-exams">
              <thead><tr><th>Bài</th><th className="tk-n">Ngày</th><th className="tk-n">Điểm</th><th className="tk-n">Lớp</th><th className="tk-n">Câu đã trả lời</th><th className="tk-n">Thời gian làm</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.exam.id}>
                  <td><Link to={`/de-kiem-tra/${encodeURIComponent(r.exam.id)}/ket-qua`} state={{ from: `/hoc-sinh/${student.id}` }}>{r.exam.title}</Link> <small>{subjectLabelFor(r.exam.subject, grade)} · {examTermName(r.exam.termId)}{r.exam.className && r.exam.className !== cls?.name ? ` · lớp ${r.exam.className}` : ''}</small></td>
                  <td className="tk-n">{fmtDate(r.exam.openAt)}</td><td className="tk-n"><b>{n1(r.score10)}</b></td><td className="tk-n">{n1(r.classMean)}</td>
                  <td className="tk-n">{r.answered === undefined ? '' : `${r.answered}/${r.questions}`}</td><td className="tk-n">{r.minutes === undefined ? '' : `${r.minutes}/${r.exam.durationMin} phút`}</td>
                  <td><span className={cx('tc-chip', r.state === 'da-nop' && 'tc-chip--ok', (r.state === 'thieu' || r.state === 'cho-cham') && 'tc-chip--warn')}>{PUPIL_EXAM_STATE_LABEL[r.state]}</span></td>
                  <td className="tc-noprint">{r.state === 'da-nop' || r.state === 'cho-cham' ? <Link data-testid="px-work" to={`/de-kiem-tra/${encodeURIComponent(r.exam.id)}/ket-qua?hs=${encodeURIComponent(student.id)}`} state={{ from: `/hoc-sinh/${student.id}` }}>Xem bài làm</Link> : null}</td>
                </tr>
              ))}</tbody>
            </table></div>
            {s.rows.length > rows.length ? <p className="tk-foot tc-noprint"><Btn size="sm" onClick={() => setAll(true)}>Xem cả {s.rows.length} bài</Btn></p> : null}
          </div>
        </>
      )}
    </section>
  );
}

/** Một việc nên làm. Phần yếu thì có nút giao ngay bộ ôn 8 câu lấy từ ngân hàng, hoặc chọn gói có sẵn. */
export function AdviceRow({ a, student, user, cls, grade, used }: { a: ExamAdvice; student: Pick<Profile, 'id' | 'name'>; user: Profile; cls?: Pick<ClassInfo, 'id'>; grade: Grade; used: string[] }) {
  const ds = useDataSource();
  const reading = useDocHieuService();
  const r = useRemediate(user);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const go = async () => {
    if (!cls || !a.subject || !a.topic) return;
    setBusy(true);
    setErr(null);
    try {
      const bank = await ds.listItems({ subject: a.subject, grade });
      let ids = practicePick(bank, { topic: a.topic, skills: a.skills ?? [], used: new Set(used), max: 16 });
      // Câu đi kèm bài đọc thì không tách riêng ra được.
      if (ids.length && a.subject === 'tieng-viet') { const tied = new Set((await reading.forItems(ids)).flatMap((p) => p.itemIds)); ids = ids.filter((i) => !tied.has(i)); }
      if (ids.length < 3) throw Object.assign(new Error(`Ngân hàng chưa đủ câu mới cho phần “${a.topic}”. Thầy/cô bấm “Chọn gói có sẵn” hoặc thêm câu vào Ngân hàng câu hỏi.`), { friendly: true });
      await r.run({ key: a.id, title: `Ôn lại: ${a.topic}`, note: a.detail, itemIds: ids.slice(0, 8), studentIds: [student.id], classId: cls.id, subject: a.subject, grade }, 'assign');
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const done = r.done[a.id];
  return (
    <li className={`is-${a.tone}`}>
      <div><strong>{a.title}</strong><p className="tc-small tc-muted">{a.detail}</p></div>
      {a.topic && a.subject && cls ? (
        <span className="tk-acts tc-noprint">
          {done ? <span className="tc-ok tc-small" role="status" data-testid="px-done"><Icon name="check" size={16} /> {done}</span> : <Btn size="sm" kind="primary" disabled={busy || !!r.busy} onClick={() => void go()} data-testid="px-practice">{busy ? 'Đang giao…' : 'Giao bộ ôn'}</Btn>}
          <PracticeLink classId={cls.id} subject={a.subject} topic={a.topic} pupils={[student.id]}>Chọn gói có sẵn</PracticeLink>
        </span>
      ) : null}
      {err || r.errorFor(a.id) ? <div className="tk-full"><ErrorNote error={err ?? r.errorFor(a.id)} /></div> : null}
    </li>
  );
}
