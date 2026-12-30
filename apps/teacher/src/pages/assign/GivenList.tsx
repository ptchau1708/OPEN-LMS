/** Danh sách bài đã giao: tìm, lọc, xếp theo tuần / tháng; mỗi bài một dòng, mở ra thấy từng em và các nút sửa, rút, giao lại. */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router';
import { SUBJECTS, type Assignment, type ClassInfo, type NewsItem, type Profile, type SubjectId } from '@openedu/contracts';
import {
  GIVEN_LABEL, GIVEN_STATE_LABEL, givenMatches, givenState, groupGiven, inPeriod, periodRange, sortGiven, useSchoolSettings, type AssignmentReport, type GivenKind, type GivenSort, type GivenState, type ReportPeriod,
} from '@openedu/data';
import { Icon, type IconName } from '@openedu/ui';
import { Avatar, Btn, Empty, FoldBtn, Loading } from '../../components/common';
import { NewsBar } from '../../components/NewsBar';
import { C, tint } from '../../lib/nav';
import { useTodayWork } from '../../lib/todayWork';
import { cx, fmtDateTime } from '../../lib/format';
import { GivenActions } from './GivenActions';
import { NoticeBar, type GivenNotice } from './RutXoa';
import { isOther, useGivenReports, type GivenRow } from './given';
import { roundLabel, StudentChip } from './report';

export const KIND_LOOK: Record<GivenKind, { icon: IconName; color: string }> = {
  lesson: { icon: 'book', color: C.indigo }, qpack: { icon: 'layers', color: C.violet }, package: { icon: 'puzzle', color: C.cyan }, practice: { icon: 'star', color: C.slate },
  onthi: { icon: 'target', color: C.amber }, exam: { icon: 'file', color: C.red }, work: { icon: 'pencil', color: C.orange }, drop: { icon: 'inbox', color: C.teal },
};
/** Biểu tượng ở đầu trang kết quả. */
export const headIcon = (kind: GivenKind) => ({ icon: KIND_LOOK[kind].icon, color: KIND_LOOK[kind].color });
export function KindIcon({ kind, size = 36 }: { kind: GivenKind; size?: number }) {
  const l = KIND_LOOK[kind];
  return <span className="gb-ico" aria-hidden="true" style={{ width: size, height: size, ['--c' as string]: l.color, ['--c-soft' as string]: tint(l.color, 0.14) } as CSSProperties}><Icon name={l.icon} size={Math.round(size * 0.52)} /></span>;
}

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** "còn 3 ngày", "còn 5 giờ". */
const leftText = (ms: number) => (ms >= 2 * DAY ? `còn ${Math.floor(ms / DAY)} ngày` : ms >= HOUR ? `còn ${Math.floor(ms / HOUR)} giờ` : `còn ${Math.max(1, Math.round(ms / MIN))} phút`);
export function dueLine(a: Assignment, now = Date.now()): { text: string; tone: '' | 'soon' | 'past' } {
  const st = givenState(a, now);
  if (st === 'hen') return { text: `Mở ${fmtDateTime(a.openAt)}${a.dueAt ? ` · hạn ${fmtDateTime(a.dueAt)}` : ''}`, tone: '' };
  if (!a.dueAt) return { text: 'Không hạn', tone: '' };
  const left = Date.parse(a.dueAt) - now;
  return left < 0 ? { text: `Hết hạn ${fmtDateTime(a.dueAt)}`, tone: 'past' } : { text: `Hạn ${fmtDateTime(a.dueAt)} · ${leftText(left)}`, tone: left < 2 * DAY ? 'soon' : '' };
}

type Tab = 'tat-ca' | GivenState | 'cham' | 'moi';
/** Bài mới (chưa xem) của một dòng. Hộp mở nhiều đợt: báo ở đợt mới nhất. */
export const newsOf = (r: GivenRow, news: NewsItem[]) => (r.kind === 'drop' && r.drop && r.drop.box.rounds[0]?.id !== r.drop.round.id ? undefined
  : news.find((x) => x.ref === (r.drop ? r.drop.box.id : isOther(r.kind) ? r.a.targetId : r.a.id) && (!x.classId || x.classId === r.a.classId)));
const STEP = 20;

function Row({ row, r, fresh, bad, me, students, all, onNotice, from }: { row: GivenRow; r?: AssignmentReport; fresh?: NewsItem; bad: boolean; me: Profile; students: Profile[]; all: Assignment[]; onNotice: (n: GivenNotice | null) => void; from: string }) {
  const { a, kind } = row;
  const [open, setOpen] = useState(false);
  const due = dueLine(a);
  const s = r?.summary;
  const part = s && s.assigned ? Math.round((s.completed / s.assigned) * 100) : 0;
  const notes = [s?.late ? `${s.late} muộn` : '', s?.overdue ? `${s.overdue} quá hạn` : ''].filter(Boolean).join(' · ');
  return (
    <article className={cx('gb-row', open && 'is-open', !!a.withdrawnAt && 'is-gone')} data-testid="given-row" data-id={a.id}>
      <div className="gb-row__head">
        <KindIcon kind={kind} />
        <div className="gb-row__main">
          <Link to={row.href} state={{ from }} className="gb-row__title">{a.title}</Link>
          <div className="gb-row__meta">
            <span>{GIVEN_LABEL[kind]}{row.subject ? ` · ${SUBJECTS[row.subject]?.name ?? ''}` : ''}</span>
            <span>{a.studentIds.length ? `${a.studentIds.length} em` : 'Cả lớp'}</span>
            <span className={cx(due.tone === 'soon' && 'tc-warn')}>{due.text}</span>
            {(a.round ?? 1) > 1 ? <span className="tc-chip tc-chip--ok">{roundLabel(a)}</span> : null}
            {a.latePolicy === 'lock' && (kind === 'lesson' || kind === 'qpack' || kind === 'package') ? <span className="tc-chip" title="Quá hạn thì khóa bài">Khóa khi quá hạn</span> : null}
            {a.withdrawnAt ? <span className="tc-chip tc-chip--warn">Đã rút {fmtDateTime(a.withdrawnAt)}</span> : null}
            {fresh ? <span className="tc-fresh" data-testid="given-new-n">{fresh.n} {kind === 'drop' ? 'bài mới' : 'em mới xong'}</span> : null}
            {s?.pending ? <span className="tc-chip tc-chip--warn" data-testid="given-pending">Chờ chấm {s.pending} em</span> : null}
          </div>
        </div>
        <div className="gb-row__prog" data-testid="given-prog">
          {s ? <>
            <span className="gb-bar" aria-hidden="true"><i className={cx(part === 100 && 'is-full')} style={{ width: `${part}%` }} /></span>
            <span className="tc-small"><b>{s.completed}/{s.assigned}</b> {kind === 'drop' || kind === 'work' ? 'em đã nộp' : 'em xong'}{notes ? <span className="tc-muted"> · {notes}</span> : null}</span>
          </> : <span className="tc-small tc-muted">{bad ? 'Chưa tải được kết quả' : 'Đang tính…'}</span>}
        </div>
        <div className="gb-row__avg" data-testid="given-avg">{s && kind !== 'drop' ? <><b>{s.avgPercent != null ? `${s.avgPercent}%` : '—'}</b><small>điểm TB</small></> : null}</div>
        <div className="gb-row__btns">
          <Link to={kind === 'work' && s?.pending ? `/cham-bai?bai=${encodeURIComponent(a.targetId)}&lop=${encodeURIComponent(a.classId)}` : row.href} state={{ from }} className={cx('tc-btn tc-btn--sm', s?.pending ? 'tc-btn--primary' : 'tc-btn--default')} data-testid="given-open">{s?.pending ? 'Chấm bài' : 'Xem kết quả'}</Link>
          <Btn size="sm" kind="ghost" className="gb-more" aria-expanded={open} aria-label={`Từng em và tuỳ chọn của bài ${a.title}`} onClick={() => setOpen((v) => !v)} data-testid="given-more">Tuỳ chọn<Icon name="chevron" size={14} /></Btn>
        </div>
      </div>
      {open ? (
        <div className="gb-row__more">
          {r ? <div className="tc-chips" data-testid="given-kids">{r.students.map((x) => <StudentChip key={x.studentId} s={x} fresh={!!fresh && !!x.finishedAt && Date.parse(x.finishedAt) >= Date.parse(fresh.since) - 2000} profile={students.find((p) => p.id === x.studentId)} />)}</div> : null}
          <GivenActions row={row} me={me} students={students} all={all} onNotice={onNotice} />
        </div>
      ) : null}
    </article>
  );
}

export function GivenList({ rows, all, me, students, sp, put, classes }: {
  rows: GivenRow[]; all: Assignment[]; me: Profile; students: Profile[] | undefined; classes: ClassInfo[];
  sp: URLSearchParams; put: (v: Record<string, string>) => void;
}) {
  const here = useLocation();
  const now = Date.now();
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const [fold, setFold] = useState(false);
  // Ô tìm gõ tới đâu lọc tới đó; ghi lên địa chỉ sau khi ngừng gõ để quay lại vẫn còn.
  const [q, setQ] = useState(() => sp.get('q') ?? '');
  useEffect(() => { const t = window.setTimeout(() => { if ((sp.get('q') ?? '') !== q.trim()) put({ q: q.trim(), so: '' }); }, 350); return () => window.clearTimeout(t); }, [q, sp, put]);
  const kind = (sp.get('loai') ?? '') as GivenKind | '';
  const subject = (sp.get('mon') ?? '') as SubjectId | '';
  const when = (sp.get('luc') ?? '') as ReportPeriod | '';
  const sort: GivenSort = sp.get('xep') === 'han' ? 'han' : sp.get('xep') === 'ten' ? 'ten' : 'moi';
  const tab = (sp.get('tt') || 'tat-ca') as Tab;
  const size = Math.max(STEP, Number(sp.get('so')) || STEP);
  const terms = useSchoolSettings().data?.terms;
  const range = useMemo(() => (when ? periodRange(when, new Date(), terms) : null), [when, terms]);

  const kinds = [...new Set(rows.map((r) => r.kind))];
  const subjects = [...new Set(rows.map((r) => r.subject).filter((x): x is SubjectId => !!x))];
  const base = rows.filter((r) => (!kind || r.kind === kind) && (!subject || r.subject === subject) && (!range || inPeriod(r.a, range))
    && givenMatches(q, r.a.title, r.words, GIVEN_LABEL[r.kind], r.subject ? SUBJECTS[r.subject]?.name : ''));
  const work = useTodayWork().news;
  const news = useMemo(() => [...work.done, ...work.drop], [work]);
  const isNew = (r: GivenRow) => !!newsOf(r, news);
  const count = (t: Tab) => base.filter((r) => (t === 'moi' ? isNew(r) : t === 'tat-ca' ? !r.a.withdrawnAt : givenState(r.a, now) === t)).length;
  const live = sortGiven(base.filter((r) => (tab === 'moi' ? isNew(r) : tab === 'tat-ca' || tab === 'cham' ? !r.a.withdrawnAt : givenState(r.a, now) === tab)), sort);
  // Mục "Chờ chấm" phải xem kết quả của mọi bài mới biết; các mục khác chỉ tải bài đang hiện.
  const need = tab === 'cham' ? live : live.slice(0, size);
  const rep = useGivenReports(need, students);
  const waiting = live.filter((r) => rep.reports[r.a.id]?.summary.pending);
  const list = tab === 'cham' ? waiting : live;
  const shown = list.slice(0, size);
  const busy = tab === 'cham' && rep.settled < need.length;
  const groups = sort === 'moi' ? groupGiven(shown, now) : [{ id: 'mot', label: '', rows: shown }];
  const kids = q.trim() ? (students ?? []).filter((s) => givenMatches(q, s.name)) : [];
  const filters = [kind, subject, when, sort === 'moi' ? '' : sort].filter(Boolean).length;
  const from = `${here.pathname}${here.search}`;
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'tat-ca', label: 'Tất cả', n: count('tat-ca') }, { id: 'moi', label: 'Mới làm xong', n: count('moi') }, { id: 'dang', label: GIVEN_STATE_LABEL.dang, n: count('dang') },
    { id: 'cham', label: 'Chờ chấm', ...(tab === 'cham' || (rep.settled >= need.length && need.length === live.length && tab === 'tat-ca') ? { n: waiting.length } : {}) },
    { id: 'hen', label: GIVEN_STATE_LABEL.hen, n: count('hen') }, { id: 'het', label: GIVEN_STATE_LABEL.het, n: count('het') }, { id: 'rut', label: GIVEN_STATE_LABEL.rut, n: count('rut') },
  ];
  const clear = () => { setQ(''); put({ q: '', loai: '', mon: '', luc: '', xep: '', tt: '', so: '' }); };

  return (
    <div className="tc-stack">
      <div className="gb-filters">
        <label className="gb-find"><Icon name="search" size={18} /><input className="tc-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên bài, môn, tên học sinh…" aria-label="Tìm bài đã giao" data-testid="given-find" /></label>
        <FoldBtn open={fold} onToggle={() => setFold((v) => !v)} icon="list" testId="given-fold">Lọc{filters ? ` (${filters})` : ''}</FoldBtn>
        <div className={cx('tc-fold', fold && 'is-open')}>
          <select className="tc-input gb-sel" value={kind} onChange={(e) => put({ loai: e.target.value, so: '' })} aria-label="Loại bài" data-testid="given-kind">
            <option value="">Mọi loại bài</option>{kinds.map((k) => <option key={k} value={k}>{GIVEN_LABEL[k]} ({rows.filter((r) => r.kind === k).length})</option>)}
          </select>
          {subjects.length > 1 ? (
            <select className="tc-input gb-sel" value={subject} onChange={(e) => put({ mon: e.target.value, so: '' })} aria-label="Môn">
              <option value="">Mọi môn</option>{subjects.map((s) => <option key={s} value={s}>{SUBJECTS[s]?.name ?? s}</option>)}
            </select>
          ) : null}
          <select className="tc-input gb-sel" value={when} onChange={(e) => put({ luc: e.target.value, so: '' })} aria-label="Thời gian giao" data-testid="given-when">
            <option value="">Mọi lúc</option><option value="ngay">Giao hôm nay</option><option value="tuan">Giao tuần này</option><option value="thang">Giao tháng này</option><option value="hoc-ki">Giao học kì này</option>
          </select>
          <select className="tc-input gb-sel" value={sort} onChange={(e) => put({ xep: e.target.value === 'moi' ? '' : e.target.value })} aria-label="Xếp theo" data-testid="given-sort">
            <option value="moi">Mới giao trước</option><option value="han">Hạn gần trước</option><option value="ten">Tên bài A–Z</option>
          </select>
        </div>
      </div>
      <div className="gb-states" role="group" aria-label="Tình trạng">
        {tabs.filter((t) => t.id === tab || t.n || t.id === 'tat-ca' || t.id === 'dang' || t.id === 'cham').map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === tab} onClick={() => put({ tt: t.id === 'tat-ca' ? '' : t.id, so: '' })} data-testid={`given-tab-${t.id}`}>{t.label}{t.n !== undefined ? <em>{t.n}</em> : null}</button>
        ))}
      </div>
      <NoticeBar notice={notice} all={all} onNotice={setNotice} />
      {tab === 'moi' ? <NewsBar news={news} classId={rows[0]?.a.classId ?? sp.get('lop') ?? ''} classes={classes} to={(id) => `/giao-bai?tt=moi&lop=${encodeURIComponent(id)}`} what="bài mới" /> : null}
      {kids.length ? (
        <p className="gb-kids tc-small" data-testid="given-find-kids">Xem mọi kết quả của: {kids.slice(0, 6).map((s) => <Link key={s.id} to={`/hoc-sinh/${encodeURIComponent(s.id)}`} state={{ from }} className="tc-chip tc-chip--student"><Avatar mascot={s.avatarMascot} color={s.avatarColor} size={20} />{s.name}</Link>)}</p>
      ) : null}
      {rep.bad.size ? <div className="tc-alert tc-alert--warn" role="status"><span>Chưa tải được kết quả của {rep.bad.size} bài.</span><Btn size="sm" onClick={rep.refetch}>Thử lại</Btn></div> : null}
      {!shown.length ? (busy ? <Loading label={`Đang xem ${rep.settled}/${need.length} bài…`} /> : !rows.length ? (
        <Empty icon="check" title="Lớp này chưa có bài nào được giao"><Link className="tc-btn tc-btn--primary" to={`/giao-bai/moi${sp.get('lop') ? `?lop=${encodeURIComponent(sp.get('lop')!)}` : ''}`}>Giao bài đầu tiên</Link></Empty>
      ) : (
        <Empty icon="search" title={tab === 'cham' ? 'Không còn bài nào chờ chấm' : tab === 'moi' ? 'Thầy/cô đã xem hết bài mới' : 'Không có bài nào khớp'}>{q || filters || tab !== 'tat-ca' ? <Btn size="sm" onClick={clear} data-testid="given-clear">Xem tất cả bài</Btn> : null}</Empty>
      )) : groups.map((g) => (
        <section key={g.id} className="tc-card tc-card--flush gb-group">
          {g.label ? <h2>{g.label} <small>{g.rows.length} bài</small></h2> : null}
          {g.rows.map((r) => <Row key={r.a.id} row={r} r={rep.reports[r.a.id]} fresh={newsOf(r, news)} bad={rep.bad.has(r.a.id)} me={me} students={students ?? []} all={all} onNotice={setNotice} from={from} />)}
        </section>
      ))}
      {busy && shown.length ? <Loading label={`Đang xem ${rep.settled}/${need.length} bài…`} /> : null}
      {list.length > shown.length ? <Btn className="gb-next" onClick={() => put({ so: String(size + STEP) })} data-testid="given-next">Xem thêm {Math.min(STEP, list.length - shown.length)} bài (còn {list.length - shown.length})</Btn> : null}
    </div>
  );
}
