/**
 * Hồ sơ học sinh › Đấu trường và leo tháp (docs/DAU_TRUONG.md mục 6, SQL 66): em leo tới tầng mấy, đấu với ai, vào giải nào,
 * phần kiến thức em hay sai khi chơi, việc thầy/cô nên làm.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { subjectLabelFor, type ClassInfo, type Grade, type Profile } from '@openedu/contracts';
import {
  arenaAdvice, arenaAnswered, arenaPlays, arenaRate, arenaTopics, cupResultText, examSpan, medalText, meanFloors, pctText, useArenaBoard, useArenaPupil, useSchoolSettings,
  type ExamPeriodKind,
} from '@openedu/data';
import { cx, fmtDate } from '../lib/format';
import { Btn, ErrorNote, Loading, Seg } from './common';
import { Columns, n1, RateBar } from './ExamCharts';
import { AdviceRow } from './StudentExams';

const KINDS: { value: ExamPeriodKind; label: string }[] = [{ value: 'hoc-ki', label: 'Học kì này' }, { value: 'nam-hoc', label: 'Năm học này' }, { value: 'het', label: 'Từ trước tới nay' }];
const OUTCOME = { win: 'Thắng', draw: 'Hoà', lose: 'Thua' } as const;

export function StudentArenaCard({ student, user, cls, parentView }: { student: Pick<Profile, 'id' | 'name' | 'grade'>; user: Profile; cls?: Pick<ClassInfo, 'id' | 'name' | 'grade'>; parentView?: boolean }) {
  const terms = useSchoolSettings().data?.terms;
  const [kind, setKind] = useState<ExamPeriodKind>('nam-hoc');
  const [all, setAll] = useState(false);
  const [xls, setXls] = useState<unknown>(null);
  const ref = useRef<HTMLElement>(null);
  const grade = (cls?.grade ?? student.grade ?? 1) as Grade;
  const span = useMemo(() => examSpan(kind, new Date(), terms), [kind, terms]);
  const label = span?.label ?? 'Từ trước tới nay';
  const q = useArenaPupil(student.id, useMemo(() => (span ? { from: span.from, to: span.to } : {}), [span]));
  const board = useArenaBoard(cls?.id);
  const s = q.data;
  const advice = useMemo(() => (s ? arenaAdvice(s) : []), [s]);
  const topics = useMemo(() => (s ? arenaTopics(s.tallies) : []), [s]);
  const ready = !!s;
  // Mở từ trang thống kê của lớp (…#dau-truong): cuộn tới đúng phần này khi đã có số liệu.
  useEffect(() => { if (ready && window.location.hash.endsWith('#dau-truong')) ref.current?.scrollIntoView({ block: 'start' }); }, [ready]);

  const exportXlsx = async () => {
    if (!s) return;
    setXls(null);
    try { (await import('../pages/arena/arenaFile')).downloadPupilArena({ name: student.name, ...(cls ? { className: cls.name } : {}), label, stats: s, advice }); } catch (e) { setXls(e); }
  };
  const t = s?.totals;
  const a = t ? arenaAnswered(t) : { n: 0, correct: 0 };
  const p = arenaRate(a.correct, a.n);
  const any = !!t && (arenaPlays(t) > 0 || t.cup.cups > 0);
  const runs = (s?.runs ?? []).slice(0, 12).reverse();
  const top = Math.max(3, ...runs.map((r) => r.floors));
  const duels = all ? s?.duels ?? [] : (s?.duels ?? []).slice(0, 6);
  const mine = board.data?.rows.find((r) => r.userId === student.id);
  return (
    <section className="tc-card tc-stack tk" id="dau-truong" ref={ref} data-testid="profile-arena">
      <header className="tc-card__head">
        <h2>Đấu trường và leo tháp</h2>
        <span className="tc-row tc-wrap tc-noprint">
          <Seg label="Khoảng thời gian chơi" value={kind} onChange={setKind} options={KINDS} />
          <Btn size="sm" icon="download" disabled={!any} onClick={() => void exportXlsx()} data-testid="pa-export">Xuất Excel</Btn>
        </span>
      </header>
      <ErrorNote error={xls} />
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : !s || !t ? null : !any ? (
        <p className="tc-muted tc-small">{kind === 'het' ? 'Em chưa leo tháp, chưa đấu trận nào.' : 'Em chưa chơi trong khoảng thời gian này. Chọn “Từ trước tới nay” để xem các lượt cũ.'}</p>
      ) : (
        <>
          <dl className="gb-sum" data-testid="pa-sum">
            <div><dt>Leo tháp cao nhất</dt><dd>{t.tower.runs ? `Tầng ${t.tower.best}` : '—'}<small>{t.tower.runs ? `${t.tower.runs} lượt, trung bình ${n1(meanFloors(t))} tầng` : 'chưa leo'}</small></dd></div>
            <div><dt>Đấu 1–1</dt><dd>{t.duel.played ? `${t.duel.wins} thắng` : '—'}<small>{t.duel.played ? `trên ${t.duel.played} trận, hoà ${t.duel.draws}, thua ${t.duel.losses}` : 'chưa đấu'}</small></dd></div>
            <div><dt>Giải đấu</dt><dd>{t.cup.cups ? `${t.cup.cups} giải` : '—'}<small>{t.cup.cups ? [medalText(t.cup), t.cup.played ? `thắng ${t.cup.wins}/${t.cup.played} trận` : ''].filter(Boolean).join(', ') : 'chưa vào giải'}</small></dd></div>
            <div><dt>Trả lời đúng khi chơi</dt><dd>{p === null ? '—' : pctText(p)}<small>{a.n} câu</small></dd></div>
            {mine?.points && !parentView ? <div className="tc-noprint" data-testid="pa-season"><dt>Mùa đấu này</dt><dd>{mine.points} điểm<small>hạng {mine.rank} của lớp</small></dd></div> : null}
          </dl>
          {advice.length ? <div className="tc-stack"><h3>Nhận xét, hướng hỗ trợ</h3><ul className="tk-todo" data-testid="pa-advice">{advice.map((x) => <AdviceRow key={x.id} a={x} student={student} user={user} cls={cls} grade={grade} used={[]} />)}</ul></div> : null}
          {runs.length || topics.length ? (
            <div className="tk-two">
              {runs.length ? (
                <div>
                  <h3>{s.runs.length > runs.length ? `${runs.length} lượt leo tháp gần đây` : 'Các lượt leo tháp'}</h3>
                  <Columns testId="pa-runs" label="Số tầng của từng lượt leo tháp" max={top} rows={runs.map((r) => ({
                    key: r.id, label: fmtDate(r.at).slice(0, 5), value: r.floors, text: String(r.floors), tip: `${fmtDate(r.at)}: ${r.floors} tầng\nĐúng ${r.correct} trên ${r.answered} câu${r.done ? '' : ', em dừng giữa chừng'}`,
                  }))} />
                </div>
              ) : null}
              {topics.length ? (
                <div>
                  <h3>Phần kiến thức em gặp khi chơi</h3>
                  <div className="tc-tablewrap"><table className="tc-table tc-table--compact tk-table" data-testid="pa-topics">
                    <thead><tr><th>Mạch</th><th>Đúng</th><th className="tk-n">Số câu</th></tr></thead>
                    <tbody>{topics.slice(0, 8).map((x) => <tr key={x.key}><td>{x.label} <small>{subjectLabelFor(x.subject, grade)}</small></td><td><RateBar p={x.p} /></td><td className="tk-n">{x.n}</td></tr>)}</tbody>
                  </table></div>
                </div>
              ) : null}
            </div>
          ) : null}
          {duels.length ? (
            <div>
              <h3>Các trận đấu 1–1</h3>
              <div className="tc-tablewrap"><table className="tc-table tc-table--compact tk-table" data-testid="pa-duels">
                <thead><tr><th>Đấu với</th><th className="tk-n">Ngày</th><th>Môn</th><th>Kết quả</th><th className="tk-n">Em đúng</th><th className="tk-n">Bạn đúng</th></tr></thead>
                <tbody>{duels.map((d) => (
                  <tr key={d.id}>
                    <td>{d.opponent}{d.opponentClass && d.opponentClass !== cls?.name ? <small> lớp {d.opponentClass}</small> : null}</td><td className="tk-n">{fmtDate(d.at)}</td><td>{subjectLabelFor(d.subject, grade)}</td>
                    <td><span className={cx('tc-chip', d.outcome === 'win' && 'tc-chip--ok')}>{OUTCOME[d.outcome]}</span>{d.left ? <small> {d.left === 'em' ? 'em rời trận' : 'bạn rời trận'}</small> : null}</td>
                    <td className="tk-n">{d.correct}/{d.total}</td><td className="tk-n">{d.opponentCorrect}/{d.total}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              {s.duels.length > duels.length ? <p className="tk-foot tc-noprint"><Btn size="sm" onClick={() => setAll(true)}>Xem cả {s.duels.length} trận</Btn></p> : null}
            </div>
          ) : null}
          {s.cups.length ? (
            <div>
              <h3>Giải đấu em tham gia</h3>
              <div className="tc-tablewrap"><table className="tc-table tc-table--compact tk-table" data-testid="pa-cups">
                <thead><tr><th>Giải</th><th className="tk-n">Ngày</th><th>Môn</th><th>Thành tích</th><th className="tk-n">Trận thắng</th><th>Đúng</th></tr></thead>
                <tbody>{s.cups.map((c) => (
                  <tr key={c.id}>
                    <td><Link to={`/dau-truong/giai/${encodeURIComponent(c.id)}`}>{c.title}</Link></td><td className="tk-n">{fmtDate(c.at)}</td><td>{subjectLabelFor(c.subject, grade)}</td>
                    <td>{c.place ? <span className="tc-chip tc-chip--ok">{cupResultText(c)}</span> : cupResultText(c)}</td><td className="tk-n">{c.played ? `${c.wins}/${c.played}` : ''}</td><td><RateBar p={arenaRate(c.correct, c.answered)} /></td>
                  </tr>
                ))}</tbody>
              </table></div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
