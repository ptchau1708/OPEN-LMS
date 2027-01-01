/**
 * Đấu trường › Thống kê (/dau-truong?the=thong-ke) — docs/DAU_TRUONG.md mục 6, SQL 66.
 * Cả lớp chơi leo tháp, đấu 1–1, giải đấu thế nào: chơi nhiều hay ít, từng em, phần kiến thức hay sai, việc nên làm.
 * Chỉ thầy/cô thấy; học sinh vẫn chỉ thấy top 10 và hạng của mình ở Bảng xếp hạng.
 */
import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { sortByVnName, subjectLabelFor, type ArenaPupilTotals, type ArenaRange, type ClassInfo } from '@openedu/contracts';
import {
  arenaAnswered, arenaBuckets, arenaClassTotals, arenaPlays, arenaRate, arenaSubjects, arenaTodo, arenaTopics, isRealDay, meanFloors, medalText, pctText, periodRange, useArenaStats, useSchoolSettings,
  type ArenaPeriod,
} from '@openedu/data';
import { Avatar, Btn, DateInput, Empty, ErrorNote, Loading, Seg } from '../../components/common';
import { Columns, n1, PracticeLink, RateBar } from '../../components/ExamCharts';
import { useRoster, vnToday } from '../../lib/assess';
import { cx, fmtDate } from '../../lib/format';

type Sort = 'ten' | 'ho' | 'nhieu' | 'it' | 'thap' | 'thang';
const KINDS: { value: ArenaPeriod; label: string }[] = [{ value: 'tuan', label: 'Tuần' }, { value: 'thang', label: 'Tháng' }, { value: 'hoc-ki', label: 'Học kì' }, { value: 'het', label: 'Tất cả' }];
const WORD: Record<ArenaPeriod, string> = { tuan: 'Tuần', thang: 'Tháng', 'hoc-ki': 'Học kì', het: '' };
const PER: Record<ArenaPeriod, string> = { tuan: 'từng ngày', thang: 'từng tuần', 'hoc-ki': 'từng tháng', het: 'từng tháng' };
const profile = (id: string) => `/hoc-sinh/${encodeURIComponent(id)}#dau-truong`;

/** Tên các em, bấm để mở hồ sơ. Nhiều quá thì gọn lại. */
function Who({ ids, names }: { ids: string[]; names: Map<string, string> }) {
  const [all, setAll] = useState(false);
  const list = all ? ids : ids.slice(0, 12);
  return <p className="tk-who">{list.map((id) => <Link key={id} to={profile(id)}>{names.get(id) ?? 'Học sinh'}</Link>)}{ids.length > list.length ? <button type="button" className="tc-linkbtn" onClick={() => setAll(true)}>thêm {ids.length - list.length} em</button> : null}</p>;
}

export function ArenaStats({ cls }: { cls: ClassInfo }) {
  const { roster, isLoading: rosterLoading, error: rosterError } = useRoster(cls);
  const [sp, setSp] = useSearchParams();
  const put = useCallback((v: Record<string, string>) => setSp((p) => { const n = new URLSearchParams(p); for (const [k, x] of Object.entries(v)) if (x) n.set(k, x); else n.delete(k); return n; }, { replace: true }), [setSp]);
  const kind: ArenaPeriod = KINDS.find((k) => k.value === sp.get('dot'))?.value ?? 'hoc-ki';
  const today = vnToday();
  const ngay = sp.get('ngay') ?? '';
  const day = isRealDay(ngay) && ngay <= today ? ngay : today;
  const terms = useSchoolSettings().data?.terms;
  const span = useMemo(() => (kind === 'het' ? null : periodRange(kind, new Date(`${day}T12:00:00+07:00`), terms)), [kind, day, terms]);
  const range = useMemo<ArenaRange>(() => (span ? { from: span.from, to: span.to } : {}), [span]);
  const label = span?.label ?? 'Từ trước tới nay';
  const q = useArenaStats(cls.id, range);
  const [sort, setSort] = useState<Sort>('ten');
  const [xls, setXls] = useState<unknown>(null);

  const people = useMemo(() => {
    const by = new Map((q.data?.pupils ?? []).map((p) => [p.userId, p]));
    return roster.flatMap((s) => { const t = by.get(s.id); return t ? [{ s, t, name: s.name }] : []; });
  }, [roster, q.data]);
  const names = useMemo(() => new Map(people.map((x) => [x.s.id, x.name])), [people]);
  const t = useMemo(() => arenaClassTotals(people.map((x) => x.t)), [people]);
  const todo = useMemo(() => (q.data ? arenaTodo({ ...q.data, pupils: people.map((x) => x.t) }) : null), [q.data, people]);
  const buckets = useMemo(() => arenaBuckets(q.data?.days ?? [], kind, range), [q.data, kind, range]);
  const subjects = useMemo(() => arenaSubjects(q.data?.tallies ?? []), [q.data]);
  const topics = useMemo(() => arenaTopics(q.data?.tallies ?? []), [q.data]);
  const rows = useMemo(() => {
    const list = sortByVnName(people, sort === 'ho' ? 'ho' : 'ten');
    const by: Partial<Record<Sort, (a: ArenaPupilTotals) => number>> = { nhieu: arenaPlays, it: (x) => -arenaPlays(x), thap: (x) => x.tower.best, thang: (x) => x.duel.wins + x.cup.wins };
    const f = by[sort];
    return f ? list.sort((a, b) => f(b.t) - f(a.t)) : list;
  }, [people, sort]);
  const step = (at: string, by1: number) => put({ ngay: (() => { const d = vnToday(new Date(Date.parse(at) + by1 * 3_600_000)); return d >= today ? '' : d; })() });
  const max = Math.max(1, ...buckets.map((b) => b.total));
  const all = arenaRate(t.correct, t.answered);
  const practice = (o: { subject?: (typeof topics)[number]['subject']; topic?: string }) => <PracticeLink classId={cls.id} {...o}>Giao bài ôn</PracticeLink>;

  const exportXlsx = async () => {
    if (!q.data) return;
    setXls(null);
    try { (await import('./arenaFile')).downloadArena({ className: cls.name, label, students: rows.map((x) => ({ id: x.s.id, name: x.name })), stats: q.data, buckets }); } catch (e) { setXls(e); }
  };

  return (
    <div className="tc-stack tk tc-arstat" data-testid="arena-stats">
      <div className="tc-toolbar">
        <Seg label="Đợt" value={kind} onChange={(k) => put({ dot: k === 'hoc-ki' ? '' : k, ngay: '' })} options={KINDS} />
        {span ? (
          <>
            <span className="gb-step">
              <Btn size="sm" kind="ghost" className="gb-step__back" icon="chevron" aria-label={`${WORD[kind]} trước`} onClick={() => step(span.from, -1)} data-testid="ar-prev" />
              <strong data-testid="ar-range">{label}</strong>
              <Btn size="sm" kind="ghost" icon="chevron" aria-label={`${WORD[kind]} sau`} disabled={Date.parse(span.to) > Date.now()} onClick={() => step(span.to, 1)} data-testid="ar-next" />
            </span>
            <span className="gb-date"><DateInput className="tc-input" type="date" value={day} max={today} onChange={(e) => e.target.value && put({ ngay: e.target.value >= today ? '' : e.target.value })} aria-label="Ngày trong đợt" /></span>
          </>
        ) : <strong data-testid="ar-range">{label}</strong>}
        <span className="tc-spacer" />
        <Btn icon="download" disabled={!q.data || !t.plays} onClick={() => void exportXlsx()} data-testid="ar-export">Xuất Excel</Btn>
      </div>
      <ErrorNote error={xls} onRetry={() => void exportXlsx()} />
      <ErrorNote error={q.error ?? rosterError} onRetry={() => void q.refetch()} />
      {q.isLoading || rosterLoading ? <Loading /> : !q.data || !todo ? null : !roster.length ? <Empty icon="team" title="Lớp chưa có học sinh" /> : !t.plays && !t.cup.pupils ? (
        <Empty icon="tower" title={kind === 'het' ? 'Chưa em nào chơi' : 'Chưa em nào chơi trong đợt này'}>
          <p>Khi các em leo tháp, đấu 1–1 hoặc vào giải đấu, số liệu sẽ hiện ở đây.</p>
          {kind !== 'het' ? <Btn onClick={() => put({ dot: 'het', ngay: '' })}>Xem từ trước tới nay</Btn> : null}
        </Empty>
      ) : (
        <>
          <dl className="gb-sum" data-testid="ar-sum">
            <div className={cx(t.played * 2 < people.length && 'is-warn')}><dt>Số em đã chơi</dt><dd>{t.played}<small>trên {people.length} em</small></dd></div>
            <div><dt>Leo tháp</dt><dd>{t.tower.runs}<small>lượt{t.tower.runs ? `, cao nhất tầng ${t.tower.best}` : ''}</small></dd></div>
            <div><dt>Đấu 1–1</dt><dd>{t.duel.played}<small>lượt, {t.duel.pupils} em</small></dd></div>
            <div><dt>Giải đấu</dt><dd>{t.cup.played}<small>lượt, {t.cup.pupils} em</small></dd></div>
            <div><dt>Trả lời đúng</dt><dd>{all === null ? '—' : pctText(all)}<small>{t.answered} câu</small></dd></div>
          </dl>

          {todo.topics.length || todo.hurried.length || todo.losing.length || todo.idle.length ? (
            <section className="tc-card tc-stack">
              <header className="tc-card__head"><h2>Việc nên làm</h2></header>
              <ul className="tk-todo" data-testid="ar-todo">
                {todo.topics.map((x) => (
                  <li key={x.key} className="is-gap"><div><strong>Ôn lại: {x.label}</strong><p className="tc-small tc-muted">{subjectLabelFor(x.subject, cls.grade)}. Khi chơi, cả lớp đúng {x.correct} trên {x.n} câu phần này.</p></div><span className="tk-acts">{practice({ subject: x.subject, topic: x.label })}</span></li>
                ))}
                {todo.hurried.length ? <li className="is-nhac"><div><strong>{todo.hurried.length} em trả lời vội</strong><p className="tc-small tc-muted">Khi đấu, các em bấm rất nhanh mà sai quá nửa. Nhắc các em đọc hết câu hỏi rồi mới chọn.</p><Who ids={todo.hurried} names={names} /></div></li> : null}
                {todo.losing.length ? <li className="is-nhac"><div><strong>{todo.losing.length} em chưa thắng bạn trận nào</strong><p className="tc-small tc-muted">Các em đã đấu từ 5 trận trở lên. Ghép các em với bạn vừa sức, hoặc để các em đấu với bạn Robo cho quen.</p><Who ids={todo.losing} names={names} /></div></li> : null}
                {todo.idle.length ? <li className="is-nhac"><div><strong>{todo.idle.length} em chưa chơi lần nào</strong><Who ids={todo.idle} names={names} /></div></li> : null}
              </ul>
            </section>
          ) : null}

          <div className="tk-two">
            <section className="tc-card">
              <header className="tc-card__head"><h2>Số lượt chơi {PER[kind]}</h2></header>
              <Columns testId="ar-chart" label={`Số lượt chơi ${PER[kind]}`} max={max} rows={buckets.map((b) => ({
                key: b.key, label: b.label, value: b.total, text: b.total ? String(b.total) : '', tip: `${b.title}: ${b.total} lượt\nLeo tháp ${b.tower}, đấu 1–1 ${b.duel}, giải đấu ${b.cup}`,
              }))} />
            </section>
            <section className="tc-card">
              <header className="tc-card__head"><h2>Đúng bao nhiêu theo môn</h2></header>
              <div className="tc-tablewrap"><table className="tc-table tc-table--compact tk-table" data-testid="ar-subjects">
                <thead><tr><th>Môn</th><th>Đúng</th><th className="tk-n">Số câu</th></tr></thead>
                <tbody>{subjects.map((s) => <tr key={s.subject}><td>{subjectLabelFor(s.subject, cls.grade)}</td><td><RateBar p={s.p} /></td><td className="tk-n">{s.n}</td></tr>)}</tbody>
              </table></div>
            </section>
          </div>

          <section className="tc-card tc-card--flush">
            <div className="gb-tablehead">
              <h2>Từng em</h2>
              <label className="tc-row tc-small">Xếp <select className="tc-input gb-sel" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Xếp học sinh" data-testid="ar-sort">
                <option value="ten">theo tên</option><option value="ho">theo họ</option><option value="nhieu">chơi nhiều trước</option><option value="it">chơi ít trước</option><option value="thap">leo tháp cao trước</option><option value="thang">thắng nhiều trước</option>
              </select></label>
            </div>
            <div className="gb-tablewrap" tabIndex={0} role="region" aria-label="Bảng thống kê của từng em, kéo ngang để xem hết">
              <table className="gb-table tc-arstat__table" data-testid="ar-table">
                <thead>
                  <tr><th scope="col" rowSpan={2} className="gb-table__name">Học sinh</th><th scope="colgroup" colSpan={4}>Leo tháp</th><th scope="colgroup" colSpan={3} className="is-g">Đấu 1–1</th><th scope="colgroup" colSpan={3} className="is-g">Giải đấu</th><th scope="col" rowSpan={2} className="is-g">Chơi gần nhất</th></tr>
                  <tr><th scope="col">Cao nhất</th><th scope="col">Số lượt</th><th scope="col" title="Trung bình mỗi lượt em qua mấy tầng">Trung bình</th><th scope="col">Đúng</th>
                    <th scope="col" className="is-g">Số trận</th><th scope="col">Thắng – hoà – thua</th><th scope="col">Đúng</th>
                    <th scope="col" className="is-g">Số giải</th><th scope="col">Trận thắng</th><th scope="col">Thành tích</th></tr>
                </thead>
                <tbody>{rows.map(({ s, t: p, name }) => {
                  const d = p.duel, c = p.cup, w = p.tower;
                  const per = (a: number, n: number) => (n ? pctText(a / n) : '');
                  return (
                    <tr key={s.id} className={cx(!arenaPlays(p) && !c.cups && 'is-idle')}>
                      <th scope="row" className="gb-table__name"><Link to={profile(s.id)} title={`Mở hồ sơ của ${name}`}><Avatar mascot={s.avatarMascot} color={s.avatarColor} size={24} />{name}</Link></th>
                      <td>{w.runs ? <b>{w.best}</b> : ''}</td><td>{w.runs || ''}</td><td>{w.runs ? n1(meanFloors(p)) : ''}</td><td>{per(w.correct, w.answered)}</td>
                      <td className="is-g" title={d.bot ? `${d.bot} trận với bạn Robo` : undefined}>{d.played || ''}</td><td>{d.played ? <><b>{d.wins}</b> – {d.draws} – {d.losses}</> : ''}</td><td>{per(d.correct, d.answered)}</td>
                      <td className="is-g">{c.cups || ''}</td><td>{c.played ? `${c.wins}/${c.played}` : ''}</td><td>{medalText(c)}</td>
                      <td className="is-g">{p.lastAt ? fmtDate(p.lastAt) : <span className="tc-muted">chưa chơi</span>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <p className="tc-muted tc-small tk-foot">Bấm tên một em để xem từng lượt leo, từng trận trong hồ sơ.</p>
          </section>

          {topics.length ? (
            <section className="tc-card">
              <header className="tc-card__head"><h2>Phần kiến thức các em gặp khi chơi</h2><span className="tc-muted tc-small">Phần sai nhiều đứng trước</span></header>
              <div className="tc-tablewrap"><table className="tc-table tc-table--compact tk-table" data-testid="ar-topics">
                <thead><tr><th>Mạch</th><th>Đúng</th><th className="tk-n">Số câu</th><th /></tr></thead>
                <tbody>{topics.slice(0, 12).map((x) => <tr key={x.key}><td>{x.label} <small>{subjectLabelFor(x.subject, cls.grade)}</small></td><td><RateBar p={x.p} /></td><td className="tk-n">{x.n}</td><td>{x.p < 0.7 ? practice({ subject: x.subject, topic: x.label }) : null}</td></tr>)}</tbody>
              </table></div>
            </section>
          ) : null}

          <details className="tk-help">
            <summary>Các con số được tính thế nào?</summary>
            <ul>
              <li><b>Một lượt</b> là một em chơi một lần. Trận đấu giữa hai bạn cùng lớp tính là hai lượt.</li>
              <li><b>Tầng:</b> trả lời xong 3 câu thì qua một tầng. Sai câu thứ ba thì hết lượt, tầng đang leo dở không tính.</li>
              <li><b>Lượt leo tháp</b> được lưu từ khi trường cập nhật phần thống kê này. Những lượt leo trước đó không có số liệu.</li>
              <li><b>Trận trong giải:</b> lượt miễn đấu và trận cả hai bạn đều vắng thì không tính.</li>
              <li>Học sinh không thấy trang này. Các em chỉ thấy 10 bạn dẫn đầu và hạng của mình.</li>
            </ul>
          </details>
        </>
      )}
    </div>
  );
}
