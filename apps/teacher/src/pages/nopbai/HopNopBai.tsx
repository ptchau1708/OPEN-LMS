/** /nop-bai/:id — một hộp: mở, đóng, gia hạn; em nào đã nộp, chưa nộp; xem bài. */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { DROP_KINDS, dropRoundNow, dropState, subjectLabelFor, type DropItem, type Profile, type SubjectId } from '@openedu/contracts';
import { useDropAction, useDropBox, useDropBoxItems } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { ShareLinkButton } from '../../components/ShareLink';
import { useRoster } from '../../lib/assess';
import { useClasses } from '../../lib/focusGrade';
import { cx, fmtDateTime } from '../../lib/format';
import { useFresh } from '../../lib/news';
import { GiaHanDialog, MoHopDialog } from './MoHop';
import { SoanHop } from './SoanHop';
import { NoticeBar, useRutXoa, type GivenNotice } from '../assign/RutXoa';
import { TaiHop } from './TaiHop';
import { XemBai } from './XemBai';
import { NotReady, StateChip, stateText, Thumb, useNow } from './lib';
import './nopbai.css';

const roundLabel = (r: { no: number; name: string }) => (r.name ? `Đợt ${r.no}: ${r.name}` : `Đợt ${r.no}`);

export default function HopNopBai({ user }: { user: Profile }) {
  const { id } = useParams();
  const nav = useNavigate();
  const now = useNow();
  const [round, setRound] = useState('');
  const [dlg, setDlg] = useState<'mo' | 'han' | 'sua' | null>(null);
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [sp, setSp] = useSearchParams();
  const em = sp.get('em');
  const fresh = useFresh('gv-hop-nop', id);
  const act = useDropAction();
  const q0 = useDropBox(id);
  const live = !!q0.data && dropState(q0.data, now) === 'mo';
  const items = useDropBoxItems(id, live);
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const box = q0.data;
  const cls = classes.data?.find((c) => c.id === box?.classId);
  const { roster } = useRoster(cls);
  const rows = useMemo(() => {
    const inRound = (items.data ?? []).filter((i) => !round || i.roundId === round);
    const by = new Map<string, DropItem[]>();
    for (const i of inRound) by.set(i.studentId, [...(by.get(i.studentId) ?? []), i]);
    const only = box?.rounds.find((r) => r.id === round)?.studentIds ?? [];
    const expected = roster.filter((s) => !only.length || only.includes(s.id));
    const order = [...expected.map((s) => ({ id: s.id, name: s.name })), ...[...by.keys()].filter((k) => !expected.some((s) => s.id === k)).map((k) => ({ id: k, name: by.get(k)![0].studentName }))];
    return { sent: order.filter((s) => by.has(s.id)).map((s) => ({ ...s, items: by.get(s.id)! })), missing: order.filter((s) => !by.has(s.id)) };
  }, [items.data, round, roster, box]);
  /** Thứ tự xem: lần lượt từng em theo danh sách lớp, mỗi em từ lần mới nhất. */
  const flat = useMemo(() => rows.sent.flatMap((s) => s.items), [rows]);
  // Bấm tên em ở danh sách hộp (?em=): mở luôn bài mới nhất của em.
  useEffect(() => {
    if (!em || !items.data) return;
    const mine = items.data.filter((i) => i.studentId === em).sort((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
    if (mine) setView(mine.id);
    setSp((p) => { const n = new URLSearchParams(p); n.delete('em'); return n; }, { replace: true });
  }, [em, items.data, setSp]);

  const { buttons, ask } = useRutXoa({
    t: { kind: 'drop', id: id ?? '', title: box?.title ?? '', ...(box ? { box } : {}), ...(box?.archived ? { withdrawnAt: box.createdAt } : {}) },
    me: user, onNotice: setNotice, onDeleted: () => nav(`/nop-bai?lop=${box?.classId ?? ''}`, { replace: true }),
  });

  if (q0.isLoading) return <Loading />;
  if (!box) return <div className="tc-page"><ErrorNote error={q0.error ?? new Error('Không tìm thấy hộp nộp bài này.')} onRetry={() => void q0.refetch()} /><Link to="/nop-bai">← Về Hộp nộp bài</Link></div>;
  const st = dropState(box, now);
  const cur = dropRoundNow(box, now);
  const unsentNow = roster.filter((s) => !(items.data ?? []).some((i) => i.studentId === s.id)).map((s) => s.id);
  const at = view ? flat.findIndex((i) => i.id === view) : -1;
  return (
    <div className="tc-page nb-page">
      <p className="nb-back"><Link to={`/nop-bai?lop=${box.classId}`}><Icon name="back" size={16} /> Hộp nộp bài lớp {box.className}</Link></p>
      <PageHead title={box.title} sub={[box.subject ? subjectLabelFor(box.subject as SubjectId, cls?.grade) : '', `nhận ${DROP_KINDS.filter((k) => box.kinds.includes(k.key)).map((k) => (k.key === 'pdf' ? 'PDF' : k.label.toLowerCase())).join(', ')}`, ...box.tags].filter(Boolean).join(' · ')} actions={<>
        <ShareLinkButton info={{ kind: 'drop', id: box.id, title: box.title, openAt: cur?.opensAt, dueAt: cur?.closesAt, students: roster }} />
        <Btn icon="pencil" onClick={() => setDlg('sua')} data-testid="nb-edit">Sửa</Btn>
        {buttons}
      </>} />
      {ask}
      <NoticeBar notice={notice} onNotice={setNotice} />
      <NotReady list={box} user={user} />
      <section className="tc-card nb-state">
        <div className="nb-state__text"><StateChip box={box} now={now} /> <span data-testid="nb-state-text">{box.archived ? 'học sinh không còn thấy hộp này, bài đã nộp vẫn giữ' : stateText(box, now)}</span>{cur?.studentIds.length ? <span className="tc-chip">Chỉ {cur.studentIds.length} em</span> : null}</div>
        <div className="tc-row tc-wrap">
          {box.archived ? null : cur ? <>
            <Btn icon="clock" onClick={() => setDlg('han')} data-testid="nb-until">Đổi giờ đóng</Btn>
            {st === 'sap-mo' ? <Btn kind="primary" disabled={act.isPending} onClick={() => act.mutate({ do: 'open', id: box.id, o: { closesAt: cur.closesAt, studentIds: cur.studentIds, name: cur.name } })}>Mở ngay</Btn> : null}
            <Btn kind={st === 'mo' ? 'primary' : 'default'} disabled={act.isPending} onClick={() => act.mutate({ do: 'close', id: box.id })} data-testid="nb-close">{st === 'mo' ? 'Đóng hộp' : 'Bỏ hẹn'}</Btn>
          </> : <Btn kind="primary" onClick={() => setDlg('mo')} data-testid="nb-open">{box.rounds.length ? 'Mở lại' : 'Mở hộp'}</Btn>}
        </div>
        <ErrorNote error={act.error} />
      </section>
      {box.rounds.length > 1 ? (
        <div className="tc-chips" role="group" aria-label="Xem theo đợt">
          <button type="button" className={`tc-chip tc-chip--btn${round ? '' : ' is-on'}`} aria-pressed={!round} onClick={() => setRound('')}>Mọi đợt</button>
          {box.rounds.map((r) => <button key={r.id} type="button" className={`tc-chip tc-chip--btn${round === r.id ? ' is-on' : ''}`} aria-pressed={round === r.id} title={`${fmtDateTime(r.opensAt)}${r.closesAt ? ` đến ${fmtDateTime(r.closesAt)}` : ''}`} onClick={() => setRound(r.id)}>{roundLabel(r)} ({r.sent})</button>)}
        </div>
      ) : null}
      <ErrorNote error={items.error} onRetry={() => void items.refetch()} />
      {items.isLoading ? <Loading /> : <>
        <div className="nb-headrow">
          <h2 className="tc-h3" data-testid="nb-sent-n">Đã nộp: {rows.sent.length} em</h2>
          <TaiHop box={box} rows={rows} roundName={round ? roundLabel(box.rounds.find((r) => r.id === round) ?? { no: 0, name: '' }) : ''} />
        </div>
        {rows.sent.length ? (
          <ul className="nb-grid" data-testid="nb-sent">
            {rows.sent.map((s) => (
              <li key={s.id} className={cx('nb-card', fresh(s.items[0].sentAt) && 'is-new')}>
                <button type="button" className="nb-card__open" onClick={() => setView(s.items[0].id)} data-testid="nb-item"><Thumb files={s.items[0].files} /><strong>{s.name}{fresh(s.items[0].sentAt) ? <em className="tc-fresh">mới</em> : null}</strong></button>
                <small className="tc-muted">{fmtDateTime(s.items[0].sentAt)}{s.items.length > 1 ? ` · ${s.items.length} lần` : ''}</small>
              </li>
            ))}
          </ul>
        ) : <Empty icon="image" title="Chưa có bài nào">{st === 'mo' ? 'Bài em gửi sẽ tự hiện ở đây.' : 'Mở hộp để học sinh gửi bài.'}</Empty>}
        {rows.missing.length ? <>
          <h2 className="tc-h3">Chưa nộp: {rows.missing.length} em</h2>
          <p className="tc-chips" data-testid="nb-missing">{rows.missing.map((s) => <span key={s.id} className="tc-chip">{s.name}</span>)}</p>
        </> : null}
      </>}
      {dlg === 'mo' ? <MoHopDialog boxes={[box]} roster={roster} unsent={unsentNow.length && unsentNow.length < roster.length ? unsentNow : undefined} onClose={() => setDlg(null)} /> : null}
      {dlg === 'han' ? <GiaHanDialog box={box} onClose={() => setDlg(null)} /> : null}
      {dlg === 'sua' ? <SoanHop value={{ id: box.id, classId: box.classId, title: box.title, note: box.note, subject: box.subject, tags: box.tags, kinds: box.kinds, maxFiles: box.maxFiles, resend: box.resend, archived: box.archived }} classes={classes.data ?? []} knownTags={[]} onClose={() => setDlg(null)} onSaved={() => setDlg(null)} /> : null}
      {at >= 0 ? <XemBai items={flat} index={at} onIndex={(i) => setView(flat[i]?.id ?? null)} onClose={() => setView(null)} /> : null}
    </div>
  );
}
