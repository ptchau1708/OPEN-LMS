/** Một hộp trong danh sách: tình trạng, bao nhiêu em đã nộp, và tên từng em đã nộp / chưa nộp (bấm tên em để xem bài). */
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { dropRollCall, dropState, seatNames, subjectLabelFor, type DropBox, type DropWho, type Profile, type SubjectId } from '@openedu/contracts';
import { useDropAction, useDropWho } from '@openedu/data';
import { Icon, useMediaQuery } from '@openedu/ui';
import { Btn, ErrorNote } from '../../components/common';
import { cx, fmtDateTime } from '../../lib/format';
import { useFresh } from '../../lib/news';
import { StateChip, stateText } from './lib';

/** Điện thoại: hiện bấy nhiêu tên trước, còn lại sau nút. */
const FEW = 12;

interface Kid { id: string; name: string; at?: string; isNew?: boolean }
function Names({ list, short, to, phone, testId }: { list: Kid[]; short: Map<string, string>; to?: (id: string) => string; phone: boolean; testId: string }) {
  const [all, setAll] = useState(false);
  const shown = phone && !all ? list.slice(0, FEW) : list;
  return (
    <p className="tc-chips" data-testid={testId}>
      {shown.map((k) => {
        const text = short.get(k.id) ?? k.name;
        const title = `${k.name}${k.at ? `, nộp ${fmtDateTime(k.at)}` : ''}`;
        return to
          ? <Link key={k.id} to={to(k.id)} className={cx('tc-chip nb-kid is-sent', k.isNew && 'is-new')} title={title} aria-label={`${title}${k.isNew ? ', bài mới' : ''}`}>{text}{k.isNew ? <em>mới</em> : null}</Link>
          : <span key={k.id} className="tc-chip nb-kid" title={title}>{text}</span>;
      })}
      {shown.length < list.length ? <button type="button" className="tc-chip tc-chip--btn" onClick={() => setAll(true)}>+{list.length - shown.length} em nữa</button> : null}
    </p>
  );
}

export function TheHop({ box: b, now, grade, roster, onOpen }: { box: DropBox; now: number; grade?: number; roster: Pick<Profile, 'id' | 'name'>[]; onOpen: () => void }) {
  const st = dropState(b, now);
  const fresh = useFresh('gv-hop-nop', b.id);
  const phone = useMediaQuery('(max-width: 760px)');
  const act = useDropAction();
  const started = b.rounds.some((r) => Date.parse(r.opensAt) <= now);
  const hasNew = fresh(b.lastAt);
  // Hộp đang mở, hộp có bài mới: hiện tên sẵn. Hộp đã đóng: bấm mới hiện, cho trang gọn.
  const [pick, setPick] = useState<boolean | null>(null);
  const open = started && !b.archived && (pick ?? (st === 'mo' || hasNew));
  const { who, error, retry } = useDropWho(b, open || (started && b.rounds.length > 1));
  const roll = useMemo(() => (who && roster.length ? dropRollCall(b, who, roster, now) : null), [b, who, roster, now]);
  const short = useMemo(() => seatNames([...roster, ...(who ?? []).filter((w) => !roster.some((s) => s.id === w.id))]), [roster, who]);
  const kid = (w: DropWho): Kid => ({ id: w.id, name: w.name, at: w.at, isNew: fresh(w.at) });
  const sent = roll ? roll.sent.map(kid) : [];
  const news = sent.filter((k) => k.isNew).length;
  const n = roll ? roll.sent.length : b.sent;
  const total = roll ? Math.max(roll.total, roll.sent.length) : b.students;
  const full = total > 0 && n >= total;
  const to = (id: string) => `/nop-bai/${b.id}?em=${encodeURIComponent(id)}`;
  const id = `nb-who-${b.id}`;
  return (
    <li className={cx('nb-box', open && 'is-open')} data-testid="nb-box">
      <div className="nb-row">
        <Link to={`/nop-bai/${b.id}`} className="nb-row__main" data-testid="nb-box-link">
          <strong>{b.title}</strong>
          <small className="tc-muted">{[b.subject ? subjectLabelFor(b.subject as SubjectId, grade as never) : '', stateText(b, now), roll && b.rounds.length > 1 ? `đợt ${roll.round.no}${roll.round.name ? `: ${roll.round.name}` : ''}` : ''].filter(Boolean).join(' · ')}</small>
          {b.tags.length ? <span className="tc-chips">{b.tags.map((t) => <span key={t} className="tc-chip">{t}</span>)}</span> : null}
        </Link>
        <StateChip box={b} now={now} />
        {started ? (
          <button type="button" className="nb-count" aria-expanded={open} aria-controls={id} disabled={b.archived} onClick={() => setPick(!open)} title={open ? 'Ẩn tên học sinh' : 'Xem tên em đã nộp, chưa nộp'} data-testid="nb-who">
            <span><b>{n}</b>/{total} em đã nộp{news ? <em className="nb-new" data-testid="nb-new-n">{news} mới</em> : null}</span>
            <span className="nb-bar" aria-hidden="true"><i className={cx(full && 'is-full')} style={{ width: `${total ? Math.min(100, Math.round((n / total) * 100)) : 0}%` }} /></span>
            {b.archived ? null : <Icon name="chevron" size={16} />}
          </button>
        ) : null}
        {b.archived ? <Btn size="sm" disabled={act.isPending} onClick={() => act.mutate({ do: 'save', box: { ...b, archived: false } })} data-testid="nb-show">Hiện lại</Btn>
          : st === 'mo' || st === 'sap-mo' ? <Btn size="sm" disabled={act.isPending} onClick={() => act.mutate({ do: 'close', id: b.id })} data-testid="nb-close">{st === 'mo' ? 'Đóng hộp' : 'Bỏ hẹn'}</Btn>
            : <Btn size="sm" kind="primary" onClick={onOpen} data-testid="nb-open">{st === 'dong' ? 'Mở lại' : 'Mở hộp'}</Btn>}
      </div>
      <ErrorNote error={act.error} />
      {open ? (
        <div className="nb-who" id={id}>
          {error ? <ErrorNote error="Chưa tải được tên các em đã nộp." onRetry={retry} /> : !roll ? <p className="tc-small tc-muted" role="status">Đang xem ai đã nộp…</p> : full && !roll.missing.length ? (
            <div><h3 className="nb-ok"><Icon name="check" size={16} /> Cả lớp đã nộp đủ</h3><Names list={sent} short={short} to={to} phone={phone} testId="nb-who-sent" /></div>
          ) : <>
            <div>
              <h3>Đã nộp <b>{sent.length}</b></h3>
              {sent.length ? <Names list={sent} short={short} to={to} phone={phone} testId="nb-who-sent" /> : <p className="tc-small tc-muted">{st === 'mo' ? 'Chưa em nào. Em nộp là tên hiện ở đây.' : 'Không em nào nộp.'}</p>}
              {roll.earlier.length ? <><h3>Chỉ nộp ở đợt trước <b>{roll.earlier.length}</b></h3><Names list={roll.earlier.map(kid)} short={short} to={to} phone={phone} testId="nb-who-earlier" /></> : null}
            </div>
            <div>
              <h3 className="is-missing">Chưa nộp <b>{roll.missing.length}</b></h3>
              <Names list={roll.missing} short={short} phone={phone} testId="nb-who-missing" />
            </div>
          </>}
        </div>
      ) : null}
    </li>
  );
}
