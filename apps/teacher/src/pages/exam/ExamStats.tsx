/**
 * Thống kê bài kiểm tra của lớp (/de-kiem-tra/thong-ke) — docs/THONG_KE_KIEM_TRA.md, SQL 64.
 * Chọn đợt (tuần, tháng, học kì, năm học, tất cả), môn, kì đánh giá; mọi bảng, biểu đồ và tệp Excel cùng theo một bộ lọc.
 * Bộ lọc nằm trên địa chỉ (?lop, dot, ngay, mon, ky, xem, de) nên tải lại hay quay lại vẫn đúng chỗ. Mọi đề của lớp tải một lần, đổi đợt không phải chờ.
 */
import { useCallback, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { EXAM_LEVELS, EXAM_LEVEL_HINT, EXAM_LEVEL_LABEL, sortByVnName, subjectLabelFor, TT27_LEVEL_LABEL, type Grade, type Profile, type SubjectId, type Tt27TermId } from '@openedu/contracts';
import {
  buildExamStats, discriminationText, examSpan, examTermName, examTimeline, EXAM_PERIOD_LABEL, isRealDay, itemLine, NO_TOPIC, pctText, useClassExamStats, useDataSource, useItemsByIds, useSchoolSettings,
  type ExamClassStats, type ExamPeriodKind, type ExamPupilStat, type ExamSpanStat, type ExamTopicStat, type PupilNeed,
} from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn, DateInput, Empty, ErrorNote, Loading, PageHead, Seg } from '../../components/common';
import { Columns, n1, NeedTag, PracticeLink, RateBar } from '../../components/ExamCharts';
import { ClassPicker, useClassPick, vnToday } from '../../lib/assess';
import { cx, fmtDate } from '../../lib/format';
import { ExamTabs, LevelTag } from './shared';

type View = 'tong-quan' | 'bai' | 'em' | 'cau';
type Term = Tt27TermId | 'khac' | '';
const KINDS: ExamPeriodKind[] = ['tuan', 'thang', 'hoc-ki', 'nam-hoc', 'het'];
const TERMS: Exclude<Term, ''>[] = ['GK1', 'CK1', 'GK2', 'CN', 'khac'];
const NEED_ORDER: Record<PupilNeed, number> = { 'ho-tro': 0, 'theo-doi': 1, 'chua-co': 2, on: 3, vung: 4 };
const share = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

export default function ExamStats({ user }: { user: Profile }) {
  const ds = useDataSource();
  const { list, cls, classId, classes } = useClassPick(user);
  const [sp, setSp] = useSearchParams();
  const put = useCallback((v: Record<string, string>) => setSp((p) => { const n = new URLSearchParams(p); for (const [k, x] of Object.entries(v)) if (x) n.set(k, x); else n.delete(k); return n; }, { replace: true }), [setSp]);
  const kind: ExamPeriodKind = KINDS.find((k) => k === sp.get('dot')) ?? 'hoc-ki';
  const today = vnToday();
  const ngay = sp.get('ngay') ?? '';
  const day = isRealDay(ngay) && ngay <= today ? ngay : today;
  const terms = useSchoolSettings().data?.terms;
  const q = useClassExamStats(classId || undefined);
  const raw = q.data;
  const [xls, setXls] = useState<{ busy?: boolean; error?: unknown }>({});

  const subjects = useMemo(() => [...new Set((raw?.exams ?? []).map((e) => e.subject))], [raw]);
  const termIds = useMemo(() => TERMS.filter((t) => (raw?.exams ?? []).some((e) => (t === 'khac' ? !e.termId : e.termId === t))), [raw]);
  const mon = subjects.find((s) => s === sp.get('mon')) ?? '';
  const ky: Term = termIds.find((t) => t === sp.get('ky')) ?? '';
  const view: View = (['bai', 'em', 'cau'] as const).find((v) => v === sp.get('xem')) ?? 'tong-quan';
  const at = useMemo(() => new Date(`${day}T12:00:00+07:00`), [day]);
  const span = useMemo(() => examSpan(kind, at, terms), [kind, at, terms]);
  const label = span?.label ?? 'Từ trước tới nay';
  const s = useMemo(() => (raw ? buildExamStats(raw, { ...(span ? { from: span.from, to: span.to } : {}), subject: mon, term: ky }) : null), [raw, span, mon, ky]);
  const line = useMemo(() => (raw ? examTimeline(raw, kind, { subject: mon, term: ky }, terms, new Date(`${today}T12:00:00+07:00`), kind === 'tuan' ? 16 : 12) : []), [raw, kind, mon, ky, terms, today]);
  const grade = (cls?.grade ?? 1) as Grade;
  const scope = [mon ? subjectLabelFor(mon, grade) : 'Mọi môn', ky ? examTermName(ky) : ''].filter(Boolean).join(', ');
  const goDay = (iso: string) => { const d = vnToday(new Date(iso)); put({ ngay: d >= today ? '' : d }); };
  const word = EXAM_PERIOD_LABEL[kind];

  const exportXlsx = async () => {
    if (!cls || !s) return;
    setXls({ busy: true });
    try {
      const ids = [...new Set(s.questions.map((x) => x.itemId))];
      const [{ downloadExamStats }, items] = await Promise.all([import('./examStatsFile'), ids.length ? ds.getItems(ids) : []]);
      const text = new Map(items.map((i) => [i.id, itemLine(i)]));
      const pupils = sortByVnName(s.pupils, 'ten');
      const when = [kind === 'tuan' ? `tuan ${span!.label.slice(5, 15).replace(/\//g, ' ')}` : label, mon, ky && examTermName(ky)].filter(Boolean).join(' ');
      downloadExamStats({ when, className: cls.name, label, scope, stats: { ...s, pupils }, timeline: line, itemText: (id) => text.get(id) ?? '' });
      setXls({});
    } catch (error) { setXls({ error }); }
  };

  const head = (
    <>
      <PageHead title="Thống kê bài kiểm tra" sub="Kết quả các đề đã giao cho lớp, theo tuần, tháng, học kì hoặc cả năm học. Học sinh không thấy trang này." actions={cls ? <>
        <ClassPicker list={list} value={classId} onChange={(id) => put({ lop: id, mon: '', ky: '', de: '' })} />
        <Btn icon="download" disabled={!s?.exams.length || xls.busy} onClick={() => void exportXlsx()} data-testid="tk-export">{xls.busy ? 'Đang xuất…' : 'Xuất Excel'}</Btn>
      </> : null} />
      <ExamTabs />
    </>
  );
  if (classes.isLoading) return <Loading />;
  if (!cls) return <div className="tc-page">{head}<Empty icon="team" title="Chưa có lớp">Khi thầy/cô có lớp, kết quả các bài kiểm tra sẽ hiện ở đây.</Empty></div>;
  return (
    <div className="tc-page tc-page--wide ex-page tk">
      {head}
      <div className="tc-toolbar">
        <Seg label="Đợt" value={kind} onChange={(k) => put({ dot: k === 'hoc-ki' ? '' : k, ngay: '' })} options={KINDS.map((k) => ({ value: k, label: EXAM_PERIOD_LABEL[k] }))} />
        {span ? (
          <>
            <span className="gb-step">
              <Btn size="sm" kind="ghost" className="gb-step__back" icon="chevron" aria-label={`${word} trước`} onClick={() => goDay(new Date(Date.parse(span.from) - 3_600_000).toISOString())} data-testid="tk-prev" />
              <strong data-testid="tk-range">{label}</strong>
              <Btn size="sm" kind="ghost" icon="chevron" aria-label={`${word} sau`} disabled={Date.parse(span.to) > Date.now()} onClick={() => goDay(new Date(Date.parse(span.to) + 3_600_000).toISOString())} data-testid="tk-next" />
            </span>
            {kind === 'tuan' || kind === 'thang' ? <span className="gb-date"><DateInput className="tc-input" type="date" value={day} max={today} onChange={(e) => e.target.value && put({ ngay: e.target.value >= today ? '' : e.target.value })} aria-label="Ngày trong đợt" /></span> : null}
          </>
        ) : <strong data-testid="tk-range">{label}</strong>}
        {subjects.length > 1 || termIds.length > 1 ? (
          <span className="tc-row">
            {subjects.length > 1 ? <select className="tc-input gb-sel" value={mon} onChange={(e) => put({ mon: e.target.value, de: '' })} aria-label="Lọc theo môn" data-testid="tk-subject"><option value="">Mọi môn</option>{subjects.map((x) => <option key={x} value={x}>{subjectLabelFor(x, grade)}</option>)}</select> : null}
            {termIds.length > 1 ? <select className="tc-input gb-sel" value={ky} onChange={(e) => put({ ky: e.target.value, de: '' })} aria-label="Lọc theo kì đánh giá" data-testid="tk-term"><option value="">Mọi loại bài</option>{termIds.map((t) => <option key={t} value={t}>{examTermName(t)}</option>)}</select> : null}
          </span>
        ) : null}
      </div>
      <ErrorNote error={xls.error} onRetry={() => void exportXlsx()} />
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.isLoading ? <Loading /> : !s || !raw ? null : !raw.exams.length ? (
        <Empty icon="chart" title="Lớp chưa có bài kiểm tra nào"><Link className="tc-btn tc-btn--primary" to="/de-kiem-tra/ra-de">Ra đề mới</Link></Empty>
      ) : (
        <>
          <Tiles s={s} onNeed={() => put({ xem: 'em' })} />
          <Seg label="Xem theo" value={view} onChange={(v) => put({ xem: v === 'tong-quan' ? '' : v })} options={[
            { value: 'tong-quan' as const, label: 'Tổng quan' }, { value: 'bai' as const, label: `Từng bài (${s.exams.length})` }, { value: 'em' as const, label: `Từng em (${s.pupils.length})` }, { value: 'cau' as const, label: 'Câu hỏi' },
          ]} />
          {view === 'tong-quan' ? <Overview s={s} line={line} from={span?.from} kind={kind} onPick={(x) => goDay(x.to > new Date().toISOString() ? new Date().toISOString() : new Date(Date.parse(x.from) + 43_200_000).toISOString())} classId={classId} grade={grade} oneSubject={!!mon || subjects.length < 2} />
            : !s.exams.length ? <Empty icon="chart" title="Đợt này chưa có bài kiểm tra">Thầy/cô chọn đợt khác hoặc bỏ bớt bộ lọc.</Empty>
              : view === 'bai' ? <Exams s={s} grade={grade} /> : view === 'em' ? <Pupils s={s} classId={classId} grade={grade} oneSubject={!!mon || subjects.length < 2} /> : <Questions key={`${label}${mon}${ky}`} s={s} de={sp.get('de') ?? ''} onExam={(de) => put({ de })} />}
          <HowTo />
        </>
      )}
    </div>
  );
}

function Tiles({ s, onNeed }: { s: ExamClassStats; onNeed: () => void }) {
  const need = s.pupils.filter((p) => p.need === 'ho-tro').length;
  return (
    <dl className="gb-sum" data-testid="tk-sum">
      <div><dt>Bài kiểm tra</dt><dd>{s.exams.length}</dd></div>
      <div><dt>Lượt đã làm</dt><dd>{s.done}<small>trên {s.assigned}{s.missing ? `, ${s.missing} lượt bỏ` : ''}</small></dd></div>
      <div><dt>Điểm trung bình</dt><dd>{n1(s.mean)}{s.sd !== null ? <small>chênh lệch {n1(s.sd)}</small> : null}</dd></div>
      <div><dt>Từ 5 điểm trở lên</dt><dd>{share(s.pass, s.scored)}<small>{s.pass}/{s.scored} bài</small></dd></div>
      <div className={cx(need > 0 && 'is-warn')}><dt>Cần hỗ trợ</dt><dd>{need}<small>{need ? <button type="button" className="ex-link" onClick={onNeed}>xem các em</button> : 'em'}</small></dd></div>
      {s.pending ? <div className="is-warn"><dt>Chờ chấm tự luận</dt><dd>{s.pending}<small>bài, chưa tính điểm</small></dd></div> : null}
    </dl>
  );
}

function Overview({ s, line, from, kind, onPick, classId, grade, oneSubject }: { s: ExamClassStats; line: ExamSpanStat[]; from?: string; kind: ExamPeriodKind; onPick: (x: ExamSpanStat) => void; classId: string; grade: Grade; oneSubject: boolean }) {
  const top = Math.max(1, ...s.distribution);
  const sub = (x: SubjectId) => (oneSubject ? '' : `${subjectLabelFor(x, grade)} · `);
  const weakTopics = s.topics.filter((t) => t.label !== NO_TOPIC && t.p !== null && t.n >= 5 && t.p < 0.6).slice(0, 3);
  const needy = s.pupils.filter((p) => !p.left && (p.need === 'ho-tro' || p.need === 'theo-doi')).sort((a, b) => NEED_ORDER[a.need] - NEED_ORDER[b.need] || (a.mean ?? 11) - (b.mean ?? 11));
  return (
    <>
      <div className="tk-two">
        <section className="tc-card">
          <h2>Điểm trung bình qua các {kind === 'het' ? 'tháng' : EXAM_PERIOD_LABEL[kind].toLowerCase()}</h2>
          <p className="tc-muted tc-small tk-sub">{kind === 'het' ? 'Mỗi cột là một tháng có ngày mở đề.' : 'Bấm một cột để xem đợt đó.'}</p>
          <Columns label="Điểm trung bình qua các đợt" testId="tk-timeline" max={10} rows={line.map((x) => ({
            key: x.from, label: x.short, value: x.mean, text: x.mean === null ? '' : n1(x.mean), on: x.from === from, ...(kind === 'het' ? {} : { onClick: () => onPick(x) }),
            tip: x.exams ? `${x.label}\n${x.exams} bài, ${x.done}/${x.assigned} lượt làm\nTrung bình ${n1(x.mean)}, từ 5 điểm trở lên ${share(x.pass, x.scored)}` : `${x.label}\nKhông có bài kiểm tra`,
          }))} />
        </section>
        <section className="tc-card">
          <h2>Phổ điểm</h2>
          <p className="tc-muted tc-small tk-sub">{s.scored ? `${TT27_LEVEL_LABEL.T} ${s.levels.T} bài (${share(s.levels.T, s.scored)}), ${TT27_LEVEL_LABEL.H.toLowerCase()} ${s.levels.H} (${share(s.levels.H, s.scored)}), ${TT27_LEVEL_LABEL.C.toLowerCase()} ${s.levels.C} (${share(s.levels.C, s.scored)}).` : 'Đợt này chưa có bài nào có điểm.'}</p>
          <Columns label="Số bài ở từng mức điểm" testId="tk-dist" max={top} rows={s.distribution.map((n, i) => ({ key: String(i), label: String(i), value: n, text: n ? String(n) : '', tip: `${i} điểm: ${n} bài${s.scored ? ` (${share(n, s.scored)})` : ''}` }))} />
        </section>
      </div>
      {weakTopics.length || needy.length ? (
        <section className="tc-card tc-stack" data-testid="tk-todo">
          <h2>Việc nên làm</h2>
          <ul className="tk-todo">
            {weakTopics.map((t) => (
              <li key={t.key} className="is-gap"><div><strong>{sub(t.subject)}Ôn lại “{t.label}”</strong><p className="tc-small tc-muted">Cả lớp đạt {pctText(t.p!)} số điểm.{t.weak.length ? ` ${t.weak.length} em đạt dưới một nửa.` : ''} {levelHint(t)}</p></div>
                <span className="tk-acts">{t.weak.length && t.weak.length < s.pupils.length * 0.6 ? <PracticeLink classId={classId} subject={t.subject} topic={t.label} pupils={t.weak}>Giao bài ôn cho {t.weak.length} em</PracticeLink> : <PracticeLink classId={classId} subject={t.subject} topic={t.label}>Giao bài ôn cả lớp</PracticeLink>}</span></li>
            ))}
            {needy.length ? <li className="is-nhac"><div><strong>{needy.length} em cần quan tâm</strong><p className="tc-small tc-muted">Điểm trung bình thấp, điểm đang giảm hoặc bỏ nhiều bài. Bấm tên để xem phân tích và hướng hỗ trợ.</p>
              <p className="tk-who">{needy.slice(0, 20).map((p) => <Link key={p.id} to={`/hoc-sinh/${encodeURIComponent(p.id)}#kiem-tra`} title={why(p)}>{p.name}{p.mean !== null ? ` ${n1(p.mean)}` : ''}</Link>)}{needy.length > 20 ? <span className="tc-muted tc-small">và {needy.length - 20} em nữa</span> : null}</p></div></li> : null}
          </ul>
        </section>
      ) : null}
      <section className="tc-card tc-card--flush">
        <div className="gb-tablehead"><h2>Nội dung kiến thức</h2><span className="tc-muted tc-small">Phần yếu đứng trước</span></div>
        {!s.topics.length ? <p className="tc-muted tc-small tk-foot">Chưa có câu máy chấm nào trong đợt này.</p> : (
          <div className="tc-tablewrap"><table className="tc-table tk-table" data-testid="tk-topics">
            <thead><tr><th>Mạch nội dung</th><th className="tk-n">Số câu</th><th>Đạt chung</th>{EXAM_LEVELS.map((l) => <th key={l} className="tk-n" title={EXAM_LEVEL_HINT[l]}>{EXAM_LEVEL_LABEL[l]}</th>)}<th className="tk-n">Em yếu</th><th /></tr></thead>
            <tbody>{s.topics.map((t) => (
              <tr key={t.key}>
                <td>{t.label}{oneSubject ? null : <small> · {subjectLabelFor(t.subject, grade)}</small>}</td><td className="tk-n">{t.questions}</td><td><RateBar p={t.p} n={t.n} /></td>
                {EXAM_LEVELS.map((l) => <td key={l} className="tk-n">{t.levels[l].p === null ? '' : pctText(t.levels[l].p!)}</td>)}
                <td className="tk-n">{t.weak.length || ''}</td>
                <td>{t.label !== NO_TOPIC && t.weak.length ? <PracticeLink classId={classId} subject={t.subject} topic={t.label} pupils={t.weak}>Giao bài ôn ({t.weak.length} em)</PracticeLink> : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {s.topics.some((t) => t.label === NO_TOPIC) ? <p className="tc-muted tc-small tk-foot">Có câu chưa gắn kĩ năng. Gắn kĩ năng cho câu trong <Link to="/ngan-hang">Ngân hàng câu hỏi</Link> thì phần này chính xác hơn.</p> : null}
      </section>
    </>
  );
}
const levelHint = (t: ExamTopicStat): string => (t.levels[1].p !== null && t.levels[1].p < 0.6 ? 'Câu Mức 1 cũng còn sai nhiều, nên dạy lại từ kiến thức nền.' : t.levels[3].p !== null && t.levels[3].p < 0.4 ? 'Các em vướng chủ yếu ở câu vận dụng.' : '');
const why = (p: ExamPupilStat): string => [p.mean !== null ? `Trung bình ${n1(p.mean)}` : 'Chưa có điểm', p.trend === 'giam' ? `đang giảm ${n1(-p.delta!)}` : '', p.missing ? `bỏ ${p.missing} bài` : '', p.weak ? `yếu “${p.weak.label}”` : ''].filter(Boolean).join(', ');

function Exams({ s, grade }: { s: ExamClassStats; grade: Grade }) {
  return (
    <section className="tc-card tc-card--flush">
      <div className="tc-tablewrap"><table className="tc-table tk-table" data-testid="tk-exams">
        <thead><tr><th>Bài kiểm tra</th><th className="tk-n">Ngày</th><th className="tk-n">Đã làm</th><th className="tk-n">Trung bình</th><th className="tk-n">Trung vị</th><th className="tk-n">Thấp nhất, cao nhất</th><th className="tk-n">9–10</th><th className="tk-n">5–8</th><th className="tk-n">Dưới 5</th><th title="Tỉ lệ điểm đạt trung bình của các câu máy chấm: càng thấp đề càng khó">Độ khó của đề</th></tr></thead>
        <tbody>{[...s.exams].reverse().map((r) => (
          <tr key={r.exam.id}>
            <td><Link to={`/de-kiem-tra/${encodeURIComponent(r.exam.id)}/ket-qua`}>{r.exam.title}</Link><br /><small>{subjectLabelFor(r.exam.subject, grade)} · {examTermName(r.exam.termId)}{r.exam.withdrawn ? ' · đã rút lại' : ''}{r.pending ? ` · ${r.pending} bài chờ chấm` : ''}</small></td>
            <td className="tk-n">{fmtDate(r.exam.openAt)}</td><td className="tk-n">{r.done}/{r.assigned}</td><td className="tk-n"><b>{n1(r.mean)}</b></td><td className="tk-n">{n1(r.median)}</td>
            <td className="tk-n">{r.min === null ? '—' : `${n1(r.min)} đến ${n1(r.max)}`}</td><td className="tk-n">{r.levels.T || ''}</td><td className="tk-n">{r.levels.H || ''}</td><td className="tk-n">{r.levels.C || ''}</td>
            <td>{r.p === null ? '—' : <span title={`Các em đạt trung bình ${pctText(r.p)} số điểm mỗi câu`}>{r.p >= 0.8 ? 'Dễ' : r.p >= 0.5 ? 'Vừa sức' : 'Khó'} <small>{pctText(r.p)}</small></span>}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

const TREND_TEXT = { tang: 'Tăng', giam: 'Giảm', deu: 'Giữ đều' } as const;
function Pupils({ s, classId, grade, oneSubject }: { s: ExamClassStats; classId: string; grade: Grade; oneSubject: boolean }) {
  const [sort, setSort] = useState<'ten' | 'ho' | 'can' | 'thieu'>('ten');
  const { pathname, search } = useLocation();
  const here = pathname + search;
  const rows = useMemo(() => {
    const names = sortByVnName(s.pupils, sort === 'ho' ? 'ho' : 'ten');
    if (sort === 'can') return names.sort((a, b) => NEED_ORDER[a.need] - NEED_ORDER[b.need] || (a.mean ?? 11) - (b.mean ?? 11));
    if (sort === 'thieu') return names.sort((a, b) => b.missing - a.missing);
    return names;
  }, [s, sort]);
  return (
    <section className="tc-card tc-card--flush">
      <div className="gb-tablehead"><h2>Từng em</h2>
        <label className="tc-row tc-small">Xếp <select className="tc-input gb-sel" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Xếp học sinh" data-testid="tk-sort"><option value="ten">theo tên</option><option value="ho">theo họ</option><option value="can">cần hỗ trợ trước</option><option value="thieu">bỏ nhiều bài trước</option></select></label>
      </div>
      <div className="tc-tablewrap"><table className="tc-table tk-table" data-testid="tk-pupils">
        <thead><tr><th>Học sinh</th><th className="tk-n">Đã làm</th><th className="tk-n">Trung bình</th><th className="tk-n">Gần đây nhất</th><th className="tk-n">Xu hướng</th><th>Phần yếu nhất</th><th>Nhận định</th><th /></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}>
            <td><Link to={`/hoc-sinh/${encodeURIComponent(p.id)}#kiem-tra`}>{p.name}</Link>{p.left ? <small> đã chuyển lớp</small> : null}</td>
            <td className="tk-n">{p.done}/{p.assigned}{p.missing ? <small> bỏ {p.missing}</small> : null}</td><td className="tk-n"><b>{n1(p.mean)}</b></td>
            <td className="tk-n">{p.scores.length ? <Link to={`/de-kiem-tra/${encodeURIComponent(p.scores.at(-1)!.examId)}/ket-qua?hs=${encodeURIComponent(p.id)}`} title={`Xem bài làm: ${p.scores.at(-1)!.title}`} state={{ from: here }}>{n1(p.scores.at(-1)!.score10)}</Link> : p.pending ? <small>chờ chấm</small> : '—'}</td>
            <td className="tk-n">{p.trend ? <>{TREND_TEXT[p.trend]}{p.trend !== 'deu' ? ` ${n1(Math.abs(p.delta!))}` : ''}</> : <small>chưa đủ bài</small>}</td>
            <td>{p.weak ? <>{p.weak.label} <small>{oneSubject ? '' : `${subjectLabelFor(p.weak.subject, grade)}, `}{pctText(p.weak.p)}</small></> : ''}</td>
            <td><NeedTag need={p.need} /></td>
            <td>{p.weak && !p.left ? <PracticeLink classId={classId} subject={p.weak.subject} topic={p.weak.label} pupils={[p.id]}>Giao bài ôn</PracticeLink> : null}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </section>
  );
}

function Questions({ s, de, onExam }: { s: ExamClassStats; de: string; onExam: (id: string) => void }) {
  const [n, setN] = useState(30);
  const list = useMemo(() => s.questions.filter((q) => !de || q.examId === de).sort((a, b) => a.p - b.p), [s, de]);
  const rows = list.slice(0, n);
  const items = useItemsByIds([...new Set(rows.map((r) => r.itemId))]);
  const ab = list.some((x) => x.variant === 'B');
  return (
    <section className="tc-card tc-card--flush">
      <div className="gb-tablehead"><h2>Câu hỏi, câu sai nhiều đứng trước</h2>
        {s.exams.length > 1 ? <select className="tc-input gb-sel" value={de} onChange={(e) => { onExam(e.target.value); setN(30); }} aria-label="Chọn bài kiểm tra" data-testid="tk-pick-exam"><option value="">Mọi bài trong đợt</option>{[...s.exams].reverse().map((r) => <option key={r.exam.id} value={r.exam.id}>{r.exam.title}</option>)}</select> : null}
      </div>
      {!rows.length ? <p className="tc-muted tc-small tk-foot">Chưa có câu máy chấm nào.</p> : (
        <div className="tc-tablewrap"><table className="tc-table tk-table" data-testid="tk-questions">
          <thead><tr><th>Câu hỏi</th><th>Mức</th><th className="tk-n">Số em làm</th><th>Đạt</th><th title="So nhóm điểm cao với nhóm điểm thấp: câu tốt là câu em nắm bài làm được, em chưa nắm bài làm sai">Phân loại học sinh</th></tr></thead>
          <tbody>{rows.map((r) => {
            const it = items.data?.[r.itemId];
            return (
              <tr key={`${r.examId}|${r.variant}|${r.slotId}`}>
                <td className="tk-q">{it ? itemLine(it) : items.isLoading ? 'Đang tải câu…' : 'Câu không còn trong ngân hàng'}<br /><small>{de ? '' : `${r.examTitle} · `}{ab ? `đề ${r.variant}, ` : ''}câu {r.no} · {r.topic}</small></td>
                <td><LevelTag level={r.level} /></td><td className="tk-n">{r.n}</td><td><RateBar p={r.p} /></td>
                <td>{r.d === null ? <small>cần từ 10 bài</small> : <span className={cx(r.d < 0 && 'tc-warn')}>{discriminationText(r.d)} <small>{String(r.d).replace('.', ',')}</small></span>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      {list.length > n ? <p className="tk-foot"><Btn size="sm" onClick={() => setN(n + 50)}>Xem thêm ({list.length - n} câu)</Btn></p> : null}
    </section>
  );
}

function HowTo() {
  return (
    <details className="tk-help" data-testid="tk-help">
      <summary><Icon name="hint" size={16} /> Các số này tính thế nào?</summary>
      <ul>
        <li>Đề thuộc đợt nào là theo <b>ngày mở đề</b>. Đề nháp, đề chưa tới giờ không tính.</li>
        <li>Em được làm nhiều lần thì tính <b>lần mới nhất</b>, thang 10. Bài còn câu tự luận chờ chấm thì chưa vào điểm trung bình.</li>
        <li><b>Chênh lệch</b> là độ lệch chuẩn: dưới 1,5 thì cả lớp khá đều, trên 2,5 thì nên chia nhóm khi ôn.</li>
        <li><b>Cần hỗ trợ:</b> trung bình dưới 5, hoặc hai bài gần nhất đều dưới 5. <b>Cần theo dõi:</b> trung bình dưới 6,5, bài gần nhất dưới 5, điểm giảm từ 1 điểm mà bài gần nhất dưới 7, giảm từ 2 điểm, hoặc bỏ từ 2 bài.</li>
        <li><b>Xu hướng</b> so các bài gần đây với các bài trước đó của cùng một môn. Mỗi đề khó dễ khác nhau, nên xem kèm cột “Độ khó của đề” khi so các đợt.</li>
        <li><b>Em yếu</b> ở một nội dung: đạt dưới một nửa số điểm phần đó, có từ 2 câu trở lên.</li>
        <li><b>Phân loại học sinh</b> là độ phân biệt: nhóm 27% điểm cao trừ nhóm 27% điểm thấp, cần từ 10 bài. Số âm thì nên xem lại đáp án.</li>
        <li>Đề đã <b>rút lại</b> vẫn giữ điểm của các em đã làm. Đề đã <b>xoá</b> thì mất khỏi thống kê.</li>
      </ul>
    </details>
  );
}
