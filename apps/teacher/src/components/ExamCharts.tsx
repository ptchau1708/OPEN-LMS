/** Biểu đồ và mảnh dùng chung của thống kê bài kiểm tra (trang của lớp, hồ sơ một em) — docs/THONG_KE_KIEM_TRA.md */
import type { SubjectId } from '@openedu/contracts';
import { pctText, PUPIL_NEED_LABEL, type PupilNeed } from '@openedu/data';
import { Link } from 'react-router';
import { cx } from '../lib/format';
import '../pages/assign/giao.css';
import './exam-stats.css';

/** Một chữ số thập phân, dấu phẩy. */
export const n1 = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : String(Math.round(n * 10) / 10).replace('.', ','));

export interface Column { key: string; label: string; value: number | null; text: string; tip: string; on?: boolean; onClick?: () => void }
/** Cột đứng: mỗi cột một đợt hoặc một mức điểm. */
export function Columns({ rows, max, label, testId }: { rows: Column[]; max: number; label: string; testId?: string }) {
  const picked = rows.some((r) => r.on);
  return (
    <ul className={cx('tk-cols', picked && 'has-on')} aria-label={label} data-testid={testId}>
      {rows.map((r, i) => {
        const cls = cx('tk-col', 'tk-tip', i < 2 && 'is-first', i >= rows.length - 2 && i >= 2 && 'is-last');
        const inner = <><b aria-hidden="true">{r.text}</b>{r.value ? <i style={{ height: `${Math.max(1.5, (r.value / max) * 82)}%` }} /> : null}</>;
        return (
          <li key={r.key} className={cx(r.on && 'is-on')}>
            {r.onClick ? <button type="button" className={cls} data-tip={r.tip} aria-label={r.tip.replace(/\n/g, '. ')} aria-pressed={!!r.on} onClick={r.onClick}>{inner}</button>
              : <span className={cls} data-tip={r.tip} role="img" aria-label={r.tip.replace(/\n/g, '. ')} tabIndex={0}>{inner}</span>}
            <small aria-hidden="true">{r.label}</small>
          </li>
        );
      })}
    </ul>
  );
}

/** Thanh tỉ lệ đạt 0–100%. */
export function RateBar({ p, n }: { p: number | null; n?: number }) {
  if (p === null) return <span className="tc-muted">—</span>;
  return <span className="tk-bar" title={n !== undefined ? `Đạt ${pctText(p)} số điểm qua ${n} câu trả lời` : undefined}><i aria-hidden="true" style={{ ['--w' as string]: pctText(p) }} /><b>{pctText(p)}</b></span>;
}

export function NeedTag({ need }: { need: PupilNeed }) {
  return <span className={`tk-need tk-need--${need}`}>{PUPIL_NEED_LABEL[need]}</span>;
}

export interface LinePoint { key: string; label: string; tip: string; you?: number; cls?: number }
/** Điểm của em qua từng bài, kèm trung bình lớp. Thang 0–10 cố định để không phóng đại chênh lệch nhỏ. */
export function ScoreLine({ points, name }: { points: LinePoint[]; name: string }) {
  const n = points.length;
  const x = (i: number) => (n === 1 ? 50 : 3 + (i / (n - 1)) * 94);
  const y = (v: number) => 100 - v * 10;
  const line = (k: 'you' | 'cls') => points.map((p, i) => [p[k], i] as const).filter((t): t is readonly [number, number] => t[0] !== undefined).map(([v, i]) => `${x(i)},${y(v)}`).join(' ');
  const every = Math.max(1, Math.ceil(n / 9));
  const hasCls = points.some((p) => p.cls !== undefined);
  const w = n === 1 ? 60 : 94 / (n - 1);
  return (
    <div data-testid="tk-line">
      {hasCls ? <ul className="tk-key"><li><i />{name}</li><li><i className="is-cls" />Trung bình lớp</li></ul> : null}
      <div className="tk-line">
        {[0, 5, 10].map((v) => <div key={v} className="tk-line__grid" style={{ top: `${y(v)}%` }}><span>{v}</span></div>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {hasCls ? <polyline className="is-cls" points={line('cls')} /> : null}
          <polyline className="is-you" points={line('you')} />
        </svg>
        {points.map((p, i) => (
          <span key={p.key} className={cx('tk-pt', 'tk-tip', i < n / 4 && n > 1 && 'is-first', i > (n * 3) / 4 - 1 && n > 1 && 'is-last')} style={{ left: `${x(i)}%`, width: `${Math.min(w, 60)}%` }} data-tip={p.tip} role="img" aria-label={p.tip.replace(/\n/g, '. ')} tabIndex={0}>
            {p.cls !== undefined ? <i className="is-cls" style={{ top: `${y(p.cls)}%` }} /> : null}
            {p.you !== undefined ? <i style={{ top: `${y(p.you)}%` }} /> : null}
            {p.you !== undefined && (i === n - 1 || n <= 6) ? <b style={{ top: `${y(p.you)}%`, ...(p.you > 9 ? { transform: 'translate(-50%, 9px)' } : {}) }}>{n1(p.you)}</b> : null}
          </span>
        ))}
      </div>
      <div className="tk-x" aria-hidden="true">{points.map((p, i) => (i % every === 0 || i === n - 1) && !(i !== n - 1 && n - 1 - i < every && i % every === 0 && every > 1) ? <span key={p.key} style={{ left: `${x(i)}%` }}>{p.label}</span> : null)}</div>
    </div>
  );
}

/** Đường tới trang giao bài, đã lọc sẵn đúng môn, mạch và các em. */
export function practiceLink(o: { classId: string; subject?: SubjectId; topic?: string; pupils?: string[] }): string {
  const q = new URLSearchParams({ loai: 'qpack', lop: o.classId });
  if (o.subject) q.set('mon', o.subject);
  if (o.topic) q.set('mach', o.topic);
  if (o.pupils?.length) q.set('hs', o.pupils.join(','));
  return `/giao-bai/moi?${q.toString()}`;
}
export function PracticeLink(p: Parameters<typeof practiceLink>[0] & { children: React.ReactNode }) {
  const { children, ...o } = p;
  return <Link className="tc-btn tc-btn--default tc-btn--sm tc-noprint" to={practiceLink(o)} data-testid="tk-practice">{children}</Link>;
}
