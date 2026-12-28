/**
 * Sơ đồ chỗ ngồi của lớp (docs/SO_DO_LOP.md, SQL 50): chạm em rồi chạm chỗ để xếp, đổi chỗ; xếp nhanh theo tên, tổ,
 * ngẫu nhiên; đổi dãy; in, chiếu toàn màn hình. Chủ nhiệm và quản trị sửa, giáo viên cùng dạy xem.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  cleanSeatPlan, deskKey, fillByTeams, fillSeats, newSeatPlan, placeStudent, resizeSeatPlan, seatedCount, seatKey, seatKeys, seatNames, seatOf, SEAT_MAX, SEAT_PER,
  shiftSeats, shuffled, sortByVnName, toggleDesk, togglePin, uid, unseatStudent, type ClassInfo, type ClassSeats, type Profile, type SeatPlan,
} from '@openedu/contracts';
import { useClassSeats, useSaveClassSeats, useStudents } from '@openedu/data';
import { Avatar, Btn, ConfirmBar, Dialog, DraftNote, Empty, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { useClasses } from '../../lib/focusGrade';
import { cx } from '../../lib/format';
import { teamsFor, useTeamsStore } from '../../lib/teams';
import { useDraftState } from '../../lib/useDraftState';
import '../../styles/so-do.css';

const PER_LABEL: Record<number, string> = { 1: '1 em', 2: '2 em', 4: 'nhóm 4', 6: 'nhóm 6' };
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Sơ đồ xem lần trước, nhớ theo máy. */
const OPEN_KEY = 'oe.so-do.';
const readOpen = (classId: string): string | null => { try { return localStorage.getItem(OPEN_KEY + classId); } catch { return null; } };
type Pupil = Pick<Profile, 'id' | 'name' | 'username' | 'avatarMascot' | 'avatarColor'>;

export default function SoDoLop({ user }: { user: Profile }) {
  const { classId = '' } = useParams();
  const nav = useNavigate();
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const cls = classes.data?.find((c) => c.id === classId);
  const students = useStudents(cls?.id);
  const seats = useClassSeats(cls?.id);
  const mine = user.role === 'admin' || cls?.teacherId === user.id;
  const pick = (classes.data?.length ?? 0) > 1 ? <Seg label="Chọn lớp" value={classId} onChange={(v) => nav(`/lop/${v}/so-do`)} options={(classes.data ?? []).map((c) => ({ value: c.id, label: `Lớp ${c.name}` }))} /> : null;
  if (classes.isLoading) return <Loading />;
  if (!cls) return <div className="tc-page"><PageHead title="Sơ đồ lớp" actions={pick} /><Empty icon="team" title="Không tìm thấy lớp này" /></div>;
  if (seats.error || students.error || seats.isLoading || students.isLoading || !students.data?.length || (!seats.data && !mine)) {
    return (
      <div className="tc-page">
        <PageHead title={`Sơ đồ lớp ${cls.name}`} actions={<><Link className="tc-btn" to={`/lop?c=${cls.id}`}>Danh sách lớp</Link>{pick}</>} />
        <ErrorNote error={seats.error ?? students.error} />
        {seats.error || students.error ? null : seats.isLoading || students.isLoading ? <Loading />
          : !students.data?.length ? <Empty icon="team" title="Lớp chưa có học sinh">Thêm học sinh ở trang Lớp học rồi quay lại xếp chỗ.</Empty>
            : <Empty icon="team" title="Lớp chưa có sơ đồ">Giáo viên chủ nhiệm xếp chỗ xong thì sơ đồ hiện ở đây.</Empty>}
      </div>
    );
  }
  return <Room key={cls.id} user={user} cls={cls} pupils={students.data} saved={seats.data ?? null} mine={mine} pick={pick} />;
}

function Room({ user, cls, pupils, saved, mine, pick }: { user: Profile; cls: ClassInfo; pupils: Pupil[]; saved: ClassSeats | null; mine: boolean; pick: React.ReactNode }) {
  const save = useSaveClassSeats();
  const local = useTeamsStore((s) => s.byClass);
  const teams = useMemo(() => teamsFor(cls, local), [cls, local]);
  const byName = useMemo(() => sortByVnName(pupils, 'ten'), [pupils]);
  const ids = useMemo(() => byName.map((p) => p.id), [byName]);
  const who = useMemo(() => new Map(pupils.map((p) => [p.id, p])), [pupils]);
  const label = useMemo(() => seatNames(pupils), [pupils]);
  const teamOf = useMemo(() => new Map(teams.flatMap((t) => t.studentIds.map((id) => [id, t] as const))), [teams]);

  // Lớp chưa có sơ đồ: gợi ý sẵn một bản xếp theo tên, thầy/cô chỉ việc sửa.
  const first = () => (saved ? saved.plans : [fillSeats(newSeatPlan('sd-1', 'Ngày thường', ids.length), ids)]).map((p) => cleanSeatPlan(p, ids));
  const [plans, setPlans, draft] = useDraftState<SeatPlan[]>(`so-do.${user.id}.${cls.id}`, first, { strict: true });
  const [base, setBase] = useState(() => (saved ? JSON.stringify(first()) : ''));
  const [active, setActive] = useState(() => readOpen(cls.id) ?? saved?.active ?? 'sd-1');
  const [back, setBack] = useState<SeatPlan[][]>([]);
  const [held, setHeld] = useState<string | null>(null);
  const [cutting, setCutting] = useState(false);
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const [askDel, setAskDel] = useState(false);
  const [note, setNote] = useState('');
  const [podium, setPodium] = useState(false);
  const roomRef = useRef<HTMLDivElement>(null);

  const plan = useMemo(() => cleanSeatPlan(plans.find((p) => p.id === active) ?? plans[0]!, ids), [plans, active, ids]);
  const waiting = byName.filter((p) => !seatOf(plan, p.id));
  const dirty = JSON.stringify(plans) !== base;
  const heldPupil = held ? who.get(held) : undefined;
  const heldSeat = held ? seatOf(plan, held) : undefined;
  const capacity = seatKeys(plan).length;

  useEffect(() => {
    if (!held) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setHeld(null); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [held]);

  const open = (id: string) => { setHeld(null); setActive(id); try { localStorage.setItem(OPEN_KEY + cls.id, id); } catch { /* máy không cho lưu */ } };
  const commit = (next: SeatPlan[]) => { setBack((b) => [...b.slice(-29), plans]); setPlans(next); setNote(''); save.reset(); };
  const change = (next: SeatPlan) => { if (next !== plan) commit(plans.map((p) => (p.id === plan.id ? cleanSeatPlan(next, ids) : p))); };
  const quick = (next: SeatPlan) => { setHeld(null); change(next); };
  const undo = () => { const last = back[back.length - 1]; if (last) { setPlans(last); setBack(back.slice(0, -1)); setHeld(null); } };
  const drop = () => { draft.reset(); setBack([]); setHeld(null); };
  const store = () => save.mutate({ classId: cls.id, doc: { plans, active: plan.id } }, {
    onSuccess: () => { setBase(JSON.stringify(plans)); setBack([]); draft.clear(); setNote('Đã lưu sơ đồ.'); },
  });
  const tapSeat = (key: string) => {
    if (!mine) return;
    const cur = plan.seats[key];
    if (held && held !== cur) { change(placeStudent(plan, held, key)); setHeld(null); } else setHeld(cur && held !== cur ? cur : null);
  };
  const dropOn = (e: React.DragEvent, key: string | null) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    if (!who.has(id)) return;
    change(key ? placeStudent(plan, id, key) : unseatStudent(plan, id));
    setHeld(null);
  };
  const size = (k: 'rows' | 'cols' | 'per', v: number) => quick(resizeSeatPlan(plan, { [k]: v } as Partial<SeatPlan>));
  const addPlan = (name: string) => { const p = { ...plan, id: uid('sd'), name }; commit([...plans, p]); open(p.id); setNaming(null); };
  const canFull = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
  const flip = <T,>(a: T[]) => (podium ? [...a].reverse() : a);

  const drag = (id: string) => (mine ? { draggable: true, onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } } : {});
  const board = (
    <div className="sd-front" key="bang">
      {plan.teacher === (podium ? 'phai' : 'trai') ? <TeacherDesk /> : <span />}
      <span className="sd-board">BẢNG</span>
      {plan.teacher === (podium ? 'trai' : 'phai') ? <TeacherDesk /> : <span />}
    </div>
  );
  const heads = <div className="sd-cols sd-heads" key="day" aria-hidden="true">{flip(range(plan.cols)).map((c) => <span key={c}>Dãy {c + 1}</span>)}</div>;
  const desks = (
    <div className="sd-cols" key="ban">
      {flip(range(plan.rows)).flatMap((r) => flip(range(plan.cols)).map((c) => {
        const d = deskKey(r, c);
        const off = plan.off.includes(d);
        if (off || cutting) {
          return off && !cutting ? <div key={d} className="sd-desk is-off" aria-hidden="true" />
            : <button key={d} type="button" className={cx('sd-desk sd-cut', off && 'is-off')} aria-pressed={off} onClick={() => quick(toggleDesk(plan, d))} aria-label={`${off ? 'Đặt lại' : 'Bớt'} bàn ${r + 1} dãy ${c + 1}`} data-testid="sd-ban"><strong>{off ? 'Đặt lại' : 'Bớt bàn này'}</strong><span>{range(plan.per).map((s) => label.get(plan.seats[seatKey(r, c, s)] ?? '')).filter(Boolean).join(', ')}</span></button>;
        }
        return (
          <div key={d} className={`sd-desk sd-desk--${plan.per}`}>
            {flip(range(plan.per)).map((s) => {
              const key = seatKey(r, c, s);
              const p = plan.seats[key] ? who.get(plan.seats[key]!) : undefined;
              const t = p ? teamOf.get(p.id) : undefined;
              const pinned = !!p && plan.pins.includes(p.id);
              return (
                <button key={key} type="button" className={cx('sd-seat', !p && 'is-empty', !!p && held === p.id && 'is-held', !!held && held !== p?.id && 'is-target')} disabled={!mine}
                  style={t ? { borderColor: t.color } : undefined} title={p ? `${p.name}${t ? ` · ${t.name}` : ''}${pinned ? ' · đã ghim chỗ' : ''}` : undefined} aria-pressed={!!p && held === p.id}
                  aria-label={`Dãy ${c + 1}, bàn ${r + 1}, chỗ ${s + 1}: ${p ? `${p.name}${pinned ? ', đã ghim' : ''}` : 'trống'}`} data-testid="sd-cho" data-key={key}
                  onClick={() => tapSeat(key)} onDragOver={mine ? (e) => e.preventDefault() : undefined} onDrop={mine ? (e) => dropOn(e, key) : undefined} {...(p ? drag(p.id) : {})}>
                  {p ? <><Avatar mascot={p.avatarMascot} color={p.avatarColor} size={34} /><span className="sd-name">{label.get(p.id)}</span>{pinned ? <span className="sd-pin" aria-hidden="true">Ghim</span> : null}</> : <span className="sd-name">Trống</span>}
                </button>
              );
            })}
          </div>
        );
      }))}
    </div>
  );

  return (
    <div className="tc-page tc-page--wide sd-page">
      <PageHead title={`Sơ đồ lớp ${cls.name}`} sub={mine ? 'Chạm một em rồi chạm chỗ mới để đổi chỗ. Trên máy tính kéo thả cũng được.' : 'Giáo viên chủ nhiệm xếp chỗ; thầy/cô xem, in và chiếu được.'} actions={<>
        {mine ? <Btn kind="primary" icon="check" disabled={!dirty || save.isPending} onClick={store} data-testid="sd-save">{save.isPending ? 'Đang lưu…' : dirty ? 'Lưu sơ đồ' : 'Đã lưu'}</Btn> : null}
        <Btn icon="print" onClick={() => window.print()}>In</Btn>
        {canFull ? <Btn icon="tv" onClick={() => void roomRef.current?.requestFullscreen().catch(() => undefined)}>Toàn màn hình</Btn> : null}
        <Link className="tc-btn" to={`/lop?c=${cls.id}`}>Danh sách lớp</Link>
        {pick}
      </>} />
      <div className="tc-stack tc-noprint">
        <ErrorNote error={save.error} />
        {note ? <div className="tc-alert tc-alert--ok" role="status"><span>{note}</span></div> : null}
        {draft.restored && mine ? <DraftNote onDrop={drop}>Đang mở lại sơ đồ thầy/cô sửa dở, chưa lưu.</DraftNote>
          : !saved && !base ? <div className="tc-alert tc-alert--info" data-testid="sd-goi-y"><span>Lớp chưa có sơ đồ nên app xếp sẵn theo tên. Thầy/cô chỉnh lại rồi bấm <strong>Lưu sơ đồ</strong>.</span></div> : null}
      </div>

      {mine ? (
        <section className="tc-card sd-tools tc-noprint" aria-label="Công cụ xếp chỗ">
          <div className="sd-tools__row">
            <label className="tc-row tc-small">Sơ đồ
              <select className="tc-input tc-input--sm" value={plan.id} onChange={(e) => open(e.target.value)} data-testid="sd-chon">{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <Btn size="sm" icon="pencil" title="Đổi tên sơ đồ" aria-label="Đổi tên sơ đồ" onClick={() => setNaming('rename')} />
            {plans.length < SEAT_MAX.plans ? <Btn size="sm" icon="plus" onClick={() => setNaming('new')} data-testid="sd-them">Thêm sơ đồ</Btn> : null}
            {plans.length > 1 ? <Btn size="sm" kind="ghost" icon="trash" title="Xoá sơ đồ này" aria-label="Xoá sơ đồ này" onClick={() => setAskDel(true)} data-testid="sd-xoa" /> : null}
            <span className="sd-tools__gap" />
            <Num label="Số dãy" value={plan.cols} max={SEAT_MAX.cols} onChange={(v) => size('cols', v)} />
            <Num label="Bàn mỗi dãy" value={plan.rows} max={SEAT_MAX.rows} onChange={(v) => size('rows', v)} />
            <label className="tc-row tc-small">Mỗi bàn
              <select className="tc-input tc-input--sm" value={plan.per} onChange={(e) => size('per', Number(e.target.value))} data-testid="sd-per">{SEAT_PER.map((n) => <option key={n} value={n}>{PER_LABEL[n]}</option>)}</select>
            </label>
          </div>
          {askDel ? <ConfirmBar text={`Xoá sơ đồ “${plan.name}”?`} onCancel={() => setAskDel(false)} onConfirm={() => { const left = plans.filter((p) => p.id !== plan.id); setAskDel(false); commit(left); open(left[0]!.id); }} /> : null}
          <div className="sd-tools__row">
            <span className="tc-small tc-muted">Xếp nhanh</span>
            <Btn size="sm" onClick={() => quick(fillSeats(plan, ids))} data-testid="sd-ten">Theo tên</Btn>
            {teams.some((t) => t.studentIds.length) ? <Btn size="sm" onClick={() => quick(fillByTeams(plan, teams.map((t) => ids.filter((id) => t.studentIds.includes(id))), ids.filter((id) => !teamOf.has(id))))} data-testid="sd-to">Theo tổ</Btn> : null}
            <Btn size="sm" onClick={() => quick(fillSeats(plan, shuffled(ids)))} data-testid="sd-ngau-nhien">Ngẫu nhiên</Btn>
            <Btn size="sm" title="Mỗi dãy chuyển sang bên phải một dãy, dãy cuối về đầu" onClick={() => quick(shiftSeats(plan, 'day'))} disabled={plan.cols < 2} data-testid="sd-doi-day">Đổi dãy</Btn>
            <Btn size="sm" title="Mỗi em lùi xuống một bàn, bàn cuối lên đầu" onClick={() => quick(shiftSeats(plan, 'ban'))} disabled={plan.rows < 2} data-testid="sd-lui-ban">Lùi bàn</Btn>
            <span className="sd-tools__gap" />
            <Btn size="sm" onClick={() => change({ ...plan, teacher: plan.teacher === 'trai' ? 'phai' : 'trai' })}>Đổi bên bàn GV</Btn>
            <Btn size="sm" kind={cutting ? 'primary' : 'default'} aria-pressed={cutting} onClick={() => { setHeld(null); setCutting(!cutting); }} data-testid="sd-bot-ban">{cutting ? 'Xong bớt bàn' : 'Bớt bàn'}</Btn>
            <Btn size="sm" icon="retry" disabled={!back.length} onClick={undo} data-testid="sd-undo">Hoàn tác</Btn>
          </div>
        </section>
      ) : null}

      {heldPupil && mine ? (
        <div className="sd-held tc-noprint" role="status" data-testid="sd-held">
          <strong>{heldPupil.name}: {heldSeat ? 'chạm chỗ mới để đổi' : 'chạm một chỗ để xếp'}</strong>
          <span className="tc-row tc-wrap">
            {heldSeat ? <Btn size="sm" title="Xếp nhanh, đổi dãy không dời em này" onClick={() => { change(togglePin(plan, heldPupil.id)); setHeld(null); }} data-testid="sd-ghim">{plan.pins.includes(heldPupil.id) ? 'Bỏ ghim' : 'Ghim chỗ này'}</Btn> : null}
            {heldSeat ? <Btn size="sm" onClick={() => { change(unseatStudent(plan, heldPupil.id)); setHeld(null); }} data-testid="sd-ra">Ra khỏi chỗ</Btn> : null}
            <Link className="tc-btn tc-btn--sm" to={`/hoc-sinh/${heldPupil.id}`}>Hồ sơ</Link>
            <Btn size="sm" kind="ghost" onClick={() => setHeld(null)}>Thôi</Btn>
          </span>
        </div>
      ) : null}

      {waiting.length ? (
        <section className="tc-card sd-wait" onDragOver={mine ? (e) => e.preventDefault() : undefined} onDrop={mine ? (e) => dropOn(e, null) : undefined} data-testid="sd-cho-xep">
          <h2>Chưa có chỗ: {waiting.length} em</h2>
          <div className="tc-chips">
            {waiting.map((p) => <button key={p.id} type="button" className={cx('tc-chip tc-chip--btn tc-chip--student', held === p.id && 'is-held')} aria-pressed={held === p.id} disabled={!mine} onClick={() => setHeld(held === p.id ? null : p.id)} {...drag(p.id)}><Avatar mascot={p.avatarMascot} color={p.avatarColor} size={18} />{p.name}</button>)}
          </div>
          {mine && capacity < pupils.length ? <p className="tc-small tc-warn">Sơ đồ có {capacity} chỗ mà lớp có {pupils.length} em. Thêm bàn, thêm dãy hoặc đặt lại bàn đã bớt.</p> : null}
        </section>
      ) : null}

      <section className="tc-card sd-room" ref={roomRef} data-testid="sd-phong">
        <header className="sd-room__head">
          <h2>Lớp {cls.name}{plans.length > 1 ? ` · ${plan.name}` : ''} <span className="tc-muted tc-small">{seatedCount(plan)}/{pupils.length} em</span></h2>
          {!mine && plans.length > 1 ? <select className="tc-input tc-input--sm tc-noprint" value={plan.id} aria-label="Chọn sơ đồ" onChange={(e) => open(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select> : null}
          <Seg<'lop' | 'buc'> label="Nhìn từ" value={podium ? 'buc' : 'lop'} onChange={(v) => setPodium(v === 'buc')} options={[{ value: 'lop', label: 'Nhìn từ dưới lớp' }, { value: 'buc', label: 'Nhìn từ bục giảng' }]} />
        </header>
        {teams.some((t) => t.studentIds.some((id) => seatOf(plan, id))) ? <p className="sd-legend">{teams.filter((t) => t.studentIds.length).map((t) => <span key={t.id}><i style={{ background: t.color }} />{t.name}</span>)}</p> : null}
        <div className="sd-scroll">
          <div className="sd-plan" style={{ ['--day' as string]: plan.cols, ['--cho' as string]: plan.per === 1 ? 1 : plan.per === 6 ? 3 : 2, ['--hang' as string]: plan.rows * (plan.per > 2 ? 2 : 1) }}>
            {podium ? [desks, heads, board] : [board, heads, desks]}
          </div>
        </div>
      </section>
      {naming ? <NameDialog title={naming === 'new' ? 'Thêm sơ đồ' : 'Đổi tên sơ đồ'} initial={naming === 'new' ? '' : plan.name} help={naming === 'new' ? `Sơ đồ mới chép từ “${plan.name}”, thầy/cô sửa lại tuỳ ý. Ví dụ: Học nhóm, Kiểm tra.` : undefined}
        onClose={() => setNaming(null)} onOk={(n) => { if (naming === 'new') addPlan(n); else { change({ ...plan, name: n }); setNaming(null); } }} /> : null}
    </div>
  );
}

const TeacherDesk = () => <span className="sd-teacher">Bàn giáo viên</span>;

function Num({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <span className="tc-row tc-small sd-num" role="group" aria-label={label}>{label}
      <button type="button" className="tc-btn tc-btn--sm" aria-label={`Bớt: ${label}`} disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button>
      <strong>{value}</strong>
      <button type="button" className="tc-btn tc-btn--sm" aria-label={`Thêm: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </span>
  );
}

function NameDialog({ title, initial, help, onClose, onOk }: { title: string; initial: string; help?: string; onClose: () => void; onOk: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const v = name.trim().replace(/\s+/g, ' ');
  const ready = !!v && v !== initial;
  return (
    <Dialog open onClose={onClose} title={title} footer={<><Btn onClick={onClose}>Hủy</Btn><Btn kind="primary" disabled={!ready} onClick={() => onOk(v)} data-testid="sd-ten-ok">{initial ? 'Đổi tên' : 'Thêm'}</Btn></>}>
      <Field label="Tên sơ đồ" help={help}><input className="tc-input" value={name} maxLength={SEAT_MAX.name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ready && !e.nativeEvent.isComposing) onOk(v); }} data-testid="sd-ten-moi" /></Field>
    </Dialog>
  );
}
