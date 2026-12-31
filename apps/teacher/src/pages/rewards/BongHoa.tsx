/**
 * Thống kê bông hoa (/bong-hoa) — docs/BONG_HOA.md
 * Cả lớp: hoa đến từ việc nào, từng em nhận bao nhiêu, đã đổi đồ, đang có. Bấm tên một em: nguồn hoa và từng việc của em.
 * Đợt, lớp, em đang xem nằm trên địa chỉ (?dot=, ?ngay=, ?lop=, ?em=) nên mở từ hồ sơ em hay tải lại trang vẫn đúng chỗ.
 */
import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { sortByVnName, subjectLabelFor, type FlowerRange, type FlowerSource, type FlowerStudent, type Profile } from '@openedu/contracts';
import {
  earnedOf, FLOWER_SOURCES, flowerRowDetail, flowerRowTitle, flowerSourceName, flowerTotals, getFlowerService, isRealDay, periodRange, useDataSource, useFlowerLog, useFlowerStats, useSchoolSettings,
} from '@openedu/data';
import { FlowerShape, Icon } from '@openedu/ui';
import { Avatar, Btn, DateInput, Dialog, Empty, ErrorNote, Loading, PageHead, Seg } from '../../components/common';
import { ClassPicker, useClassPick, useRoster, vnToday } from '../../lib/assess';
import { cx } from '../../lib/format';
import '../assign/giao.css';
import './bong-hoa.css';

type Kind = 'het' | 'tuan' | 'thang' | 'hoc-ki';
type Sort = 'ten' | 'ho' | 'nhan' | 'it' | 'co';
const KINDS: { value: Kind; label: string }[] = [{ value: 'het', label: 'Tất cả' }, { value: 'tuan', label: 'Tuần' }, { value: 'thang', label: 'Tháng' }, { value: 'hoc-ki', label: 'Học kì' }];
const KIND_WORD: Record<Kind, string> = { het: '', tuan: 'Tuần', thang: 'Tháng', 'hoc-ki': 'Học kì' };
const vnDate = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const pct = (n: number, all: number) => (all ? `${Math.round((n / all) * 100)}%` : '0%');
const HINT = new Map(FLOWER_SOURCES.map((s) => [s.id, s.hint]));

/** Mỗi việc một thanh, việc nhiều hoa đứng trước. Cùng một màu vì thanh chỉ so nhiều hay ít. */
function Sources({ rows, total, unit, picked, onPick }: { rows: { id: FlowerSource; name: string; coins: number; students?: number }[]; total: number; unit?: string; picked?: string; onPick?: (id: FlowerSource | '') => void }) {
  const list = [...rows].sort((a, b) => b.coins - a.coins);
  const max = list[0]?.coins ?? 1;
  return (
    <ul className="hoa-src" data-testid="hoa-sources">
      {list.map((s) => {
        const inner = (
          <>
            <span className="hoa-src__name"><strong>{s.name}</strong><small>{HINT.get(s.id)}</small></span>
            <span className="hoa-src__track" aria-hidden="true"><i style={{ width: `${Math.max(1.5, (s.coins / max) * 100)}%` }} /></span>
            <span className="hoa-src__num"><b>{s.coins}</b><small>{pct(s.coins, total)}{s.students !== undefined ? ` · ${s.students} ${unit ?? 'em'}` : ''}</small></span>
          </>
        );
        const tip = `${s.name}: ${s.coins} bông hoa, ${pct(s.coins, total)} tổng số`;
        return <li key={s.id}>{onPick ? <button type="button" className="hoa-src__row" title={`${tip}. Bấm để chỉ xem việc này`} aria-pressed={picked === s.id} onClick={() => onPick(picked === s.id ? '' : s.id)}>{inner}</button> : <span className="hoa-src__row" title={tip}>{inner}</span>}</li>;
      })}
    </ul>
  );
}

/** Một em: hoa từ đâu, đổi gì, từng việc theo ngày. */
function PupilDialog({ classId, who, f, range, label, onClose }: { classId: string; who: Profile; f: FlowerStudent; range: FlowerRange; label: string; onClose: () => void }) {
  const log = useFlowerLog(classId, who.id, range);
  const [src, setSrc] = useState<FlowerSource | 'doi-do' | ''>('');
  const [n, setN] = useState(60);
  const t = flowerTotals([f]);
  const all = log.data?.rows ?? [];
  const rows = src ? all.filter((r) => r.source === src) : all;
  return (
    <Dialog open wide onClose={onClose} title={`Bông hoa của ${who.name}`} footer={<><Link className="tc-btn" to={`/hoc-sinh/${encodeURIComponent(who.id)}`}>Mở hồ sơ</Link><Btn kind="primary" onClick={onClose}>Đóng</Btn></>}>
      <div className="tc-stack" data-testid="hoa-pupil">
        <p className="tc-muted">{label}</p>
        <dl className="gb-sum">
          <div><dt>Nhận được</dt><dd>{t.earned}</dd></div>
          <div><dt>Đã đổi đồ</dt><dd>{f.spent}</dd></div>
          <div><dt>Đang có</dt><dd className="hoa-now"><FlowerShape size={22} />{f.balance}</dd></div>
        </dl>
        {t.sources.length ? <section><h3 className="hoa-h">Hoa đến từ đâu</h3><Sources rows={t.sources.map(({ students: _n, ...s }) => s)} total={t.earned} picked={src} onPick={(v) => { setSrc(v); setN(60); }} /></section> : null}
        <section>
          <div className="gb-tablehead hoa-loghead">
            <h3 className="hoa-h">Từng việc</h3>
            {all.length ? (
              <select className="tc-input gb-sel" value={src} onChange={(e) => { setSrc(e.target.value as FlowerSource | 'doi-do' | ''); setN(60); }} aria-label="Lọc theo việc" data-testid="hoa-log-filter">
                <option value="">Mọi việc</option>
                {t.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                {f.spent ? <option value="doi-do">{flowerSourceName('doi-do')}</option> : null}
              </select>
            ) : null}
          </div>
          <ErrorNote error={log.error} onRetry={() => void log.refetch()} />
          {log.isLoading ? <Loading /> : !log.data ? null : !rows.length ? <p className="tc-muted">Em chưa nhận bông hoa nào {label === 'Từ trước tới nay' ? '' : 'trong đợt này'}.</p> : (
            <>
              <table className="tc-table tc-table--compact hoa-log" data-testid="hoa-log">
                <thead><tr><th>Ngày</th><th>Việc</th><th>Nội dung</th><th className="hoa-log__n">Bông hoa</th></tr></thead>
                <tbody>{rows.slice(0, n).map((r, i) => {
                  const sub = r.subject ? subjectLabelFor(r.subject, who.grade) : '';
                  const title = flowerRowTitle(r);
                  const more = [title ? sub : '', flowerRowDetail(r), r.by ?? ''].filter(Boolean).join(' · ');
                  return (
                    <tr key={`${r.at}-${i}`}>
                      <td className="hoa-log__d">{vnDate(r.day)}</td>
                      <td>{flowerSourceName(r.source)}</td>
                      <td>{title ?? (sub || '—')}{more ? <small className="tc-muted"> · {more}</small> : null}</td>
                      <td className="hoa-log__n"><b>{r.coins > 0 ? `+${r.coins}` : `−${-r.coins}`}</b></td>
                    </tr>
                  );
                })}</tbody>
              </table>
              {rows.length > n ? <Btn size="sm" onClick={() => setN(n + 100)}>Xem thêm ({rows.length - n} dòng)</Btn> : null}
              {log.data.more ? <p className="tc-muted tc-small">Chỉ hiện các dòng mới nhất. Chọn Tháng hoặc Học kì để xem các lượt cũ hơn.</p> : null}
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}

export default function BongHoa({ user }: { user: Profile }) {
  const ds = useDataSource();
  const { list, cls, classId, classes } = useClassPick(user);
  const { roster, isLoading: rosterLoading, error: rosterError } = useRoster(cls);
  const [sp, setSp] = useSearchParams();
  const put = useCallback((v: Record<string, string>) => setSp((p) => { const n = new URLSearchParams(p); for (const [k, x] of Object.entries(v)) if (x) n.set(k, x); else n.delete(k); return n; }, { replace: true }), [setSp]);
  const kind: Kind = KINDS.find((k) => k.value === sp.get('dot'))?.value ?? 'het';
  const today = vnToday();
  const ngay = sp.get('ngay') ?? '';
  const day = isRealDay(ngay) && ngay <= today ? ngay : today;
  const terms = useSchoolSettings().data?.terms;
  const span = useMemo(() => (kind === 'het' ? null : periodRange(kind, new Date(`${day}T12:00:00+07:00`), terms)), [kind, day, terms]);
  const range = useMemo<FlowerRange>(() => (span ? { from: span.from, to: span.to } : {}), [span]);
  const label = span?.label ?? 'Từ trước tới nay';
  const q = useFlowerStats(classId || undefined, range);
  const [sort, setSort] = useState<Sort>('ten');
  const [xls, setXls] = useState<{ busy?: boolean; error?: unknown }>({});

  const by = useMemo(() => new Map((q.data ?? []).map((s) => [s.userId, s])), [q.data]);
  const people = useMemo(() => roster.map((s) => ({ s, f: by.get(s.id) ?? { userId: s.id, balance: 0, spent: 0, sources: {} } })), [roster, by]);
  const t = useMemo(() => flowerTotals(people.map((x) => x.f)), [people]);
  const rows = useMemo(() => {
    const names = sortByVnName(people.map((x) => ({ ...x, name: x.s.name })), sort === 'ho' ? 'ho' : 'ten');
    if (sort === 'nhan') return names.sort((a, b) => earnedOf(b.f) - earnedOf(a.f));
    if (sort === 'it') return names.sort((a, b) => earnedOf(a.f) - earnedOf(b.f));
    if (sort === 'co') return names.sort((a, b) => b.f.balance - a.f.balance);
    return names;
  }, [people, sort]);
  const open = people.find((x) => x.s.id === sp.get('em'));
  const step = (at: string, by1: number) => put({ ngay: (() => { const d = vnToday(new Date(Date.parse(at) + by1 * 3_600_000)); return d >= today ? '' : d; })() });
  const word = KIND_WORD[kind];

  const exportXlsx = async () => {
    if (!cls) return;
    setXls({ busy: true });
    try {
      const [{ downloadFlowers }, log] = await Promise.all([import('./hoaFile'), getFlowerService(ds).then((s) => s.log(cls.id, range))]);
      const when = kind === 'het' ? 'tat ca' : kind === 'thang' ? `thang ${day.slice(5, 7)} ${day.slice(0, 4)}` : kind === 'tuan' ? `tuan ${vnToday(new Date(range.from!)).split('-').reverse().join(' ')}` : label;
      downloadFlowers({ when, className: cls.name, label, students: rows.map((x) => ({ id: x.s.id, name: x.s.name })), stats: people.map((x) => x.f), rows: log.rows, more: log.more });
      setXls({});
    } catch (error) { setXls({ error }); }
  };

  if (classes.isLoading) return <Loading />;
  if (!cls) return <div className="tc-page"><PageHead title="Thống kê bông hoa" /><Empty icon="team" title="Chưa có lớp">Khi thầy/cô có lớp, bông hoa của các em sẽ hiện ở đây.</Empty></div>;
  return (
    <div className="tc-page tc-page--wide">
      <PageHead title="Thống kê bông hoa" sub="Mỗi em nhận bao nhiêu bông hoa, từ việc nào. Học sinh không thấy bảng này." actions={<>
        <ClassPicker list={list} value={classId} onChange={(id) => put({ lop: id, em: '' })} />
        <Btn icon="download" disabled={!q.data || !t.earned && !t.balance || xls.busy} onClick={() => void exportXlsx()} data-testid="hoa-export">{xls.busy ? 'Đang xuất…' : 'Xuất Excel'}</Btn>
      </>} />
      <div className="tc-toolbar">
        <Seg label="Đợt" value={kind} onChange={(k) => put({ dot: k === 'het' ? '' : k, ngay: '' })} options={KINDS} />
        {span ? (
          <>
            <span className="gb-step">
              <Btn size="sm" kind="ghost" className="gb-step__back" icon="chevron" aria-label={`${word} trước`} onClick={() => step(span.from, -1)} data-testid="hoa-prev" />
              <strong data-testid="hoa-range">{label}</strong>
              <Btn size="sm" kind="ghost" icon="chevron" aria-label={`${word} sau`} disabled={Date.parse(span.to) > Date.now()} onClick={() => step(span.to, 1)} data-testid="hoa-next" />
            </span>
            <span className="gb-date"><DateInput className="tc-input" type="date" value={day} max={today} onChange={(e) => e.target.value && put({ ngay: e.target.value >= today ? '' : e.target.value })} aria-label="Ngày trong đợt" /></span>
          </>
        ) : <strong data-testid="hoa-range">{label}</strong>}
      </div>
      <ErrorNote error={xls.error} onRetry={() => void exportXlsx()} />
      <ErrorNote error={q.error ?? rosterError} onRetry={() => void q.refetch()} />
      {q.isLoading || rosterLoading ? <Loading /> : !q.data ? null : !roster.length ? <Empty icon="team" title="Lớp chưa có học sinh" /> : (
        <>
          <dl className="gb-sum" data-testid="hoa-sum">
            <div><dt>Cả lớp nhận được</dt><dd className="hoa-now"><FlowerShape size={24} />{t.earned}</dd></div>
            <div><dt>Số em có nhận</dt><dd>{t.students}<small>trên {roster.length} em</small></dd></div>
            <div><dt>Đã đổi đồ linh vật</dt><dd>{t.spent}</dd></div>
            <div><dt>Các em đang có</dt><dd>{t.balance}</dd></div>
          </dl>

          <section className="tc-card">
            <header className="tc-card__head"><h2>Hoa của cả lớp đến từ đâu</h2></header>
            {t.sources.length ? <Sources rows={t.sources} total={t.earned} /> : <p className="tc-muted">Chưa em nào nhận bông hoa {span ? `trong ${label.charAt(0).toLowerCase()}${label.slice(1)}` : ''}.</p>}
            <details className="hoa-help">
              <summary>Việc nào được bông hoa?</summary>
              <p>Mỗi sao em học được kèm một bông hoa. Một câu hỏi chỉ được hoa ở lần đúng đầu tiên trong mỗi bài; làm lại câu đã đúng thì không thêm hoa.</p>
              <ul>{FLOWER_SOURCES.filter((s) => s.id !== 'tu-luyen').map((s) => <li key={s.id}><b>{s.name}:</b> {s.hint.charAt(0).toLowerCase() + s.hint.slice(1)}.</li>)}</ul>
              <p><b>Chưa có hoa:</b> bài kiểm tra, gói câu hỏi, đọc hiểu, bài ôn thi được giao, hộp nộp bài.</p>
            </details>
          </section>

          <section className="tc-card tc-card--flush">
            <div className="gb-tablehead">
              <h2>Từng em</h2>
              <label className="tc-row tc-small">Xếp <select className="tc-input gb-sel" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Xếp học sinh" data-testid="hoa-sort">
                <option value="ten">theo tên</option><option value="ho">theo họ</option><option value="nhan">nhận nhiều trước</option><option value="it">nhận ít trước</option><option value="co">đang có nhiều trước</option>
              </select></label>
            </div>
            <div className="gb-tablewrap" tabIndex={0} role="region" aria-label="Bảng bông hoa của từng em, kéo ngang để xem hết các việc">
              <table className="gb-table hoa-table" data-testid="hoa-table">
                <thead><tr>
                  <th scope="col" className="gb-table__name">Học sinh</th><th scope="col">Nhận được</th>
                  {t.sources.map((s) => <th key={s.id} scope="col" className="hoa-table__src" title={HINT.get(s.id)}>{s.name}</th>)}
                  <th scope="col">Đã đổi đồ</th><th scope="col">Đang có</th>
                </tr></thead>
                <tbody>{rows.map(({ s, f }) => (
                  <tr key={s.id}>
                    <th scope="row" className="gb-table__name"><button type="button" className="hoa-name" onClick={() => put({ em: s.id })} title={`Xem hoa của ${s.name} đến từ đâu`}><Avatar mascot={s.avatarMascot} color={s.avatarColor} size={24} /><span>{s.name}</span></button></th>
                    <td><b className={cx(!earnedOf(f) && 'tc-muted')}>{earnedOf(f)}</b></td>
                    {t.sources.map((x) => <td key={x.id} className="hoa-table__src">{f.sources[x.id] || ''}</td>)}
                    <td>{f.spent || ''}</td><td><b>{f.balance}</b></td>
                  </tr>
                ))}</tbody>
                <tfoot><tr>
                  <th scope="row" className="gb-table__name">Cả lớp</th><td><b>{t.earned}</b></td>
                  {t.sources.map((s) => <td key={s.id} className="hoa-table__src">{s.coins}</td>)}
                  <td>{t.spent}</td><td><b>{t.balance}</b></td>
                </tr></tfoot>
              </table>
            </div>
            <p className="tc-muted tc-small hoa-note"><Icon name="hint" size={16} /> Bấm tên một em để xem từng việc em nhận hoa.</p>
          </section>
        </>
      )}
      {open && q.data ? <PupilDialog classId={classId} who={open.s} f={open.f} range={range} label={label} onClose={() => put({ em: '' })} /> : null}
    </div>
  );
}
