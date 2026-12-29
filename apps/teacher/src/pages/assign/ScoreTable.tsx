/** Bảng điểm của lớp theo đợt: mỗi em một dòng, mỗi bài một cột; bấm vào ô để mở bài làm. Xuất Excel. */
import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { ClassInfo, Item, Profile } from '@openedu/contracts';
import {
  bridge, GIVEN_LABEL, givenState, inPeriod, PERIOD_LABEL, periodRange, scoreSummary, scoreTable, sortGiven, sortScores, useDataSource, useSchoolSettings,
  type AssignmentReport, type GivenKind, type ReportPeriod, type ScoreSort, type StudentResult,
} from '@openedu/data';
import { Avatar, Btn, DateInput, Empty, Loading, Seg } from '../../components/common';
import { cx, fmtDate, fmtDateTime, shorten } from '../../lib/format';
import { useGivenReports, type GivenRow } from './given';
import { KindIcon } from './GivenList';
import { STATUS } from './report';

/** Chữ và màu của một ô. */
function cellOf(c: StudentResult): { text: string; cls: string; title: string } {
  if (c.pending) return { text: c.percent !== null ? `${c.percent}*` : 'Chờ chấm', cls: 'is-wait', title: 'Còn câu chờ thầy/cô chấm' };
  if (c.percent !== null && c.status === 'hoan-thanh') return { text: String(c.percent), cls: c.percent >= 80 ? 'is-good' : c.percent >= 50 ? 'is-mid' : 'is-low', title: `${c.percent}%${c.late ? ', nộp muộn' : ''}` };
  if (c.status === 'hoan-thanh') return { text: '✓', cls: 'is-good', title: `Đã xong, bài không có điểm${c.late ? ', nộp muộn' : ''}` };
  if (c.overdue) return { text: 'Thiếu', cls: 'is-miss', title: c.status === 'dang-lam' ? 'Quá hạn, em làm dở' : 'Quá hạn, em chưa làm' };
  return c.status === 'dang-lam' ? { text: 'Đang làm', cls: 'is-doing', title: 'Em đang làm' } : { text: '–', cls: 'is-none', title: STATUS[c.status] };
}
/** Mở thẳng bài làm của một em (các trang kết quả hiểu ?hs=). */
const kidLink = (r: GivenRow, id: string) => (r.kind === 'lesson' || r.kind === 'qpack' ? `${r.href}${r.href.includes('?') ? '&' : '?'}hs=${encodeURIComponent(id)}` : r.href);

export function ScoreTable({ rows, cls, students, sp, put }: { rows: GivenRow[]; cls: ClassInfo; students: Profile[] | undefined; sp: URLSearchParams; put: (v: Record<string, string>) => void }) {
  const here = useLocation();
  const ds = useDataSource();
  const now = Date.now();
  const dot = sp.get('dot') as ReportPeriod | null;
  const period: ReportPeriod = dot && dot in PERIOD_LABEL ? dot : 'thang';
  const ngay = sp.get('ngay') ?? '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(ngay) && !Number.isNaN(Date.parse(ngay)) ? ngay : new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
  const terms = useSchoolSettings().data?.terms;
  const range = useMemo(() => periodRange(period, new Date(`${day}T12:00:00+07:00`), terms), [period, day, terms]);
  const step = (to: number) => put({ ngay: new Date((to > 0 ? Date.parse(range.to) + 12 * 3_600_000 : Date.parse(range.from) - 12 * 3_600_000) + 7 * 3_600_000).toISOString().slice(0, 10) });
  const loai = (sp.get('loai') ?? '') as GivenKind | '';
  const sort: ScoreSort = sp.get('xhs') === 'thap' ? 'thap' : sp.get('xhs') === 'thieu' ? 'thieu' : 'ten';
  const inRange = rows.filter((r) => inPeriod(r.a, range) && givenState(r.a, now) !== 'hen');
  const kinds = [...new Set(inRange.map((r) => r.kind))];
  const need = sortGiven(kinds.includes(loai as GivenKind) ? inRange.filter((r) => r.kind === loai) : inRange, 'moi');
  const rep = useGivenReports(need, students);
  // Bài đã rút khi chưa em nào làm thì không tính (thường là giao nhầm).
  const cols = need.filter((r) => { const x = rep.reports[r.a.id]; return x && (!r.a.withdrawnAt || x.summary.started > 0); });
  const reports = cols.map((r) => rep.reports[r.a.id]).filter((x): x is AssignmentReport => !!x);
  const sum = scoreSummary(reports);
  const table = sortScores(scoreTable(reports, students ?? []), sort);
  const ready = rep.settled >= need.length && !!students;
  const from = `${here.pathname}${here.search}`;
  const [busy, setBusy] = useState(false);
  const exportXlsx = async () => {
    setBusy(true);
    try {
      // Đề câu hỏi để trang tính “Câu hỏi” đọc được; tải không được thì vẫn xuất (ghi mã câu).
      const items = await ds.getItems([...new Set(reports.flatMap((r) => r.questions.map((q) => q.itemId)))]).catch(() => [] as Item[]);
      const text = new Map(items.map((i) => [i.id, i.prompt.text]));
      const list = [...reports].sort((x, y) => x.assignment.openAt.localeCompare(y.assignment.openAt));
      bridge.downloadBytes(`bao-cao-bai-giao-${cls.name}-${period}-${day}.xlsx`, bridge.reportXlsx({ title: `Báo cáo bài giao — ${range.label}`, className: cls.name, reports: list, itemLabel: (id) => shorten(text.get(id) || id, 90) }));
    } finally { setBusy(false); }
  };

  return (
    <div className="tc-stack">
      <div className="tc-toolbar">
        <Seg label="Đợt" value={period} onChange={(v) => put({ dot: v })} options={(Object.keys(PERIOD_LABEL) as ReportPeriod[]).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} />
        <span className="gb-step">
          <Btn size="sm" kind="ghost" className="gb-step__back" icon="chevron" aria-label="Đợt trước" onClick={() => step(-1)} data-testid="score-prev" />
          <strong data-testid="report-range">{range.label}</strong>
          <Btn size="sm" kind="ghost" icon="chevron" aria-label="Đợt sau" disabled={Date.parse(range.to) > now} onClick={() => step(1)} data-testid="score-next" />
        </span>
        <span className="gb-date"><DateInput className="tc-input" type="date" value={day} onChange={(e) => e.target.value && put({ ngay: e.target.value })} aria-label="Ngày trong đợt" /></span>
        {kinds.length > 1 ? (
          <select className="tc-input gb-sel" value={kinds.includes(loai as GivenKind) ? loai : ''} onChange={(e) => put({ loai: e.target.value })} aria-label="Loại bài" data-testid="report-kind">
            <option value="">Mọi loại bài ({inRange.length})</option>{kinds.map((k) => <option key={k} value={k}>{GIVEN_LABEL[k]} ({inRange.filter((x) => x.kind === k).length})</option>)}
          </select>
        ) : null}
        <span className="tc-ebar__spacer" />
        <Btn icon="download" disabled={!reports.length || !ready || busy} onClick={() => void exportXlsx()} data-testid="report-export">Xuất Excel</Btn>
      </div>
      {rep.bad.size ? <div className="tc-alert tc-alert--warn" role="status"><span>Chưa tải được kết quả của {rep.bad.size} bài.</span><Btn size="sm" onClick={rep.refetch}>Thử lại</Btn></div> : null}
      {!need.length ? <Empty icon="chart" title="Không có bài nào giao trong đợt này">Bấm mũi tên để xem đợt trước, hoặc chọn Học kì.</Empty> : !cols.length ? (ready ? <Empty icon="chart" title="Chưa có kết quả trong đợt này">Các bài đã rút khi chưa em nào làm thì không tính.</Empty> : <Loading label={`Đang tính ${rep.settled}/${need.length} bài…`} />) : (
        <>
          <dl className="gb-sum" data-testid="score-sum">
            <div><dt>Bài đã giao</dt><dd>{sum.count}</dd></div>
            <div><dt>Hoàn thành</dt><dd>{sum.donePercent ?? '—'}{sum.donePercent !== null ? '%' : ''}<small>{sum.done}/{sum.assigned} lượt</small></dd></div>
            <div><dt>Điểm trung bình</dt><dd>{sum.avg ?? '—'}{sum.avg !== null ? '%' : ''}</dd></div>
            <div className={cx(sum.overdue > 0 && 'is-warn')}><dt>Quá hạn chưa xong</dt><dd>{sum.overdue}<small>lượt</small></dd></div>
            <div className={cx(sum.pending > 0 && 'is-warn')}><dt>Chờ chấm</dt><dd>{sum.pending}<small>bài làm</small></dd></div>
          </dl>
          {!ready ? <Loading label={`Đang tính ${rep.settled}/${need.length} bài…`} /> : null}
          <section className="tc-card tc-card--flush">
            <div className="gb-tablehead">
              <h2>Từng em, từng bài</h2>
              <label className="tc-row tc-small">Xếp <select className="tc-input gb-sel" value={sort} onChange={(e) => put({ xhs: e.target.value === 'ten' ? '' : e.target.value })} aria-label="Xếp học sinh" data-testid="score-sort"><option value="ten">theo tên</option><option value="thap">điểm thấp trước</option><option value="thieu">thiếu bài nhiều trước</option></select></label>
            </div>
            <div className="gb-tablewrap" tabIndex={0} role="region" aria-label="Bảng điểm, kéo ngang để xem thêm bài">
              <table className="gb-table" data-testid="score-table">
                <thead><tr>
                  <th scope="col" className="gb-table__name">Học sinh</th><th scope="col" className="gb-table__sum">Xong</th><th scope="col" className="gb-table__sum">TB</th>
                  {cols.map((r) => (
                    <th key={r.a.id} scope="col"><Link to={r.href} state={{ from }} title={`${GIVEN_LABEL[r.kind]}: ${r.a.title}, giao ${fmtDateTime(r.a.openAt)}`}><KindIcon kind={r.kind} size={24} /><span>{r.a.title}</span><small>{fmtDate(r.a.openAt).slice(0, 5)}{r.a.withdrawnAt ? ', đã rút' : ''}</small></Link></th>
                  ))}
                </tr></thead>
                <tbody>{table.map((s) => {
                  const p = students?.find((x) => x.id === s.id);
                  return (
                    <tr key={s.id}>
                      <th scope="row" className="gb-table__name"><Link to={`/hoc-sinh/${encodeURIComponent(s.id)}`} state={{ from }}>{p ? <Avatar mascot={p.avatarMascot} color={p.avatarColor} size={24} /> : null}<span>{s.name}</span></Link></th>
                      <td className="gb-table__sum">{s.done}/{s.assigned}{s.missing ? <small className="tc-warn"> thiếu {s.missing}</small> : null}</td>
                      <td className="gb-table__sum"><b>{s.avg ?? '—'}</b></td>
                      {s.cells.map((c, i) => {
                        const r = cols[i]!;
                        if (!c) return <td key={r.a.id} className="is-off" title="Em không được giao bài này" />;
                        const v = cellOf(c);
                        return <td key={r.a.id}><Link to={kidLink(r, s.id)} state={{ from }} className={cx('gb-cell', v.cls)} title={`${s.name}, ${r.a.title}: ${v.title}`}>{v.text}</Link></td>;
                      })}
                    </tr>
                  );
                })}</tbody>
                <tfoot><tr>
                  <th scope="row" className="gb-table__name">Cả lớp</th><td className="gb-table__sum">{sum.done}/{sum.assigned}</td><td className="gb-table__sum"><b>{sum.avg ?? '—'}</b></td>
                  {reports.map((r) => <td key={r.assignment.id} className="gb-table__foot">{r.summary.completed}/{r.summary.assigned}{r.summary.avgPercent != null ? <small>{r.summary.avgPercent}%</small> : null}</td>)}
                </tr></tfoot>
              </table>
            </div>
            <p className="gb-legend tc-small tc-muted">Số trong ô là điểm %, * là còn câu chờ chấm. ✓: đã xong, bài không có điểm. Thiếu: quá hạn chưa xong. Ô xám: em không được giao. Bấm tên bài hoặc ô để xem kĩ.</p>
          </section>
        </>
      )}
    </div>
  );
}
