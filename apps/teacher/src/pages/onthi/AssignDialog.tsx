/**
 * Hộp "Giao bài ôn" (app GV): chọn các vòng (bài luyện cùng kiểu, cùng khối), lớp / từng em, mở – hạn,
 * số lần mỗi vòng, điều kiện mở vòng sau, xử lí quá hạn, báo phụ huynh. Dùng cả để sửa bài đã giao.
 */
import { useEffect, useMemo, useState } from 'react';
import { GUARD_OFF, type Grade, type GuardSettings, type OnThiAssignment, type OnThiStyle, type OnThiTarget, type Profile } from '@openedu/contracts';
import { GUARD_NEED_SQL, guardMissed, useOnThiSets, useSaveOnThiAssignment, useStudents, validateAssignment } from '@openedu/data';
import { Avatar, Btn, DateInput, Dialog, ErrorNote, Field, Seg } from '../../components/common';
import { GuardField } from '../../components/Guard';
import { useClasses } from '../../lib/focusGrade';
import { toLocalInput } from '../../lib/format';
import { STYLE_LABEL } from './OnThiHome';

const isoOrNull = (v: string) => (v ? new Date(v).toISOString() : null);

const DAY = 86_400_000;
/** Hạn = mở + n ngày, lúc 20:00. */
function dueFrom(openLocal: string, days: number): string {
  const d = new Date(openLocal ? new Date(openLocal).getTime() : Date.now());
  d.setDate(d.getDate() + days);
  d.setHours(20, 0, 0, 0);
  return toLocalInput(d);
}

export function AssignDialog({ open, onClose, user, style, grade, preset, editing, copyFrom, started = 0, onSaved }: {
  open: boolean;
  onClose: () => void;
  user: Profile;
  style: OnThiStyle;
  grade: Grade;
  /** Mở hộp với sẵn một bài luyện làm vòng 1. */
  preset?: string;
  editing?: OnThiAssignment;
  /** Nhân bản: lấy các vòng + cài đặt của bài này, chọn lại lớp / em. */
  copyFrom?: OnThiAssignment;
  /** Số em đã làm bài (khi sửa) — để cảnh báo khi đổi các vòng. */
  started?: number;
  onSaved: (a: OnThiAssignment) => void;
}) {
  const sets = useOnThiSets({ style, grade });
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const myClasses = useMemo(() => (classes.data ?? []).filter((c) => c.grade === grade), [classes.data, grade]);
  const save = useSaveOnThiAssignment();

  const [title, setTitle] = useState('');
  const [rounds, setRounds] = useState<string[]>([]);
  const [targets, setTargets] = useState<OnThiTarget[]>([]);
  const [openAt, setOpenAt] = useState(() => toLocalInput(new Date()));
  const [dueAt, setDueAt] = useState('');
  const [maxAttempts, setMax] = useState(3);
  const [unlock, setUnlock] = useState<'pass' | 'submit'>('pass');
  const [late, setLate] = useState<'allow' | 'lock'>('allow');
  const [notify, setNotify] = useState(true);
  const [pickClass, setPickClass] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [guard, setGuard] = useState<GuardSettings>(GUARD_OFF);
  /** Đã lưu nhưng máy chủ chưa có chế độ phòng thi: báo rồi mới đóng hộp. */
  const [saved, setSaved] = useState<OnThiAssignment | null>(null);

  useEffect(() => {
    if (!open) return;
    save.reset();
    setProblem(null);
    setSaved(null);
    setGuard((editing ?? copyFrom)?.guard ?? GUARD_OFF);
    if (editing) {
      setTitle(editing.title);
      setRounds(editing.setIds);
      setTargets(editing.targets);
      setOpenAt(toLocalInput(new Date(editing.openAt)));
      setDueAt(editing.dueAt ? toLocalInput(new Date(editing.dueAt)) : '');
      setMax(editing.maxAttempts);
      setUnlock(editing.unlock);
      setLate(editing.latePolicy);
      setNotify(editing.notifyParents);
    } else if (copyFrom) {
      const span = copyFrom.dueAt ? Math.max(DAY, Date.parse(copyFrom.dueAt) - Date.parse(copyFrom.openAt)) : 0;
      setTitle(`${copyFrom.title} (bản sao)`.slice(0, 120));
      setRounds(copyFrom.setIds);
      setTargets([]);
      setOpenAt(toLocalInput(new Date()));
      setDueAt(span ? dueFrom('', Math.max(1, Math.round(span / DAY))) : '');
      setMax(copyFrom.maxAttempts);
      setUnlock(copyFrom.unlock);
      setLate(copyFrom.latePolicy);
      setNotify(copyFrom.notifyParents);
    } else {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      d.setHours(20, 0, 0, 0);
      setTitle(`Ôn thi ${STYLE_LABEL[style]} – ${new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}`);
      setRounds(preset ? [preset] : []);
      setTargets([]);
      setOpenAt(toLocalInput(new Date()));
      setDueAt(toLocalInput(d));
      setMax(3);
      setUnlock('pass');
      setLate('allow');
      setNotify(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, copyFrom, preset, style]);
  useEffect(() => {
    if (open && !pickClass && myClasses[0]) setPickClass(myClasses[0].id);
  }, [open, pickClass, myClasses]);

  const setById = new Map((sets.data ?? []).map((s) => [s.id, s]));
  const unused = (sets.data ?? []).filter((s) => !rounds.includes(s.id));
  const move = (i: number, d: -1 | 1) => setRounds((r) => {
    const j = i + d;
    if (j < 0 || j >= r.length) return r;
    const n = [...r];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  const target = (classId: string) => targets.find((t) => t.classId === classId);
  const setTarget = (classId: string, t: OnThiTarget | null) => setTargets((all) => [...all.filter((x) => x.classId !== classId), ...(t ? [t] : [])]);

  const submit = () => {
    const input = {
      ...(editing ? { id: editing.id } : {}),
      title: title.trim(), style, grade, setIds: rounds, targets,
      openAt: isoOrNull(openAt) ?? new Date().toISOString(), dueAt: isoOrNull(dueAt),
      maxAttempts, unlock, latePolicy: late, notifyParents: notify,
      ...(guard.on || editing?.guard ? { guard } : {}),
    };
    const bad = validateAssignment(input);
    if (bad) { setProblem(bad); return; }
    setProblem(null);
    save.mutate(input, { onSuccess: (a) => (guardMissed(guard, a.guard) ? setSaved(a) : onSaved(a)) });
  };

  const roundsChanged = !!editing && started > 0 && rounds.join() !== editing.setIds.join();
  const total = targets.reduce((n, t) => n + (t.studentIds.length || (myClasses.find((c) => c.id === t.classId)?.studentIds.length ?? 0)), 0);
  if (saved) {
    const done = () => { setSaved(null); onSaved(saved); };
    return <Dialog open={open} onClose={done} title="Đã lưu bài giao" footer={<Btn kind="primary" onClick={done}>Đóng</Btn>}><p className="tc-alert tc-alert--warn" role="status">{GUARD_NEED_SQL}</p></Dialog>;
  }
  return (
    <Dialog open={open} onClose={onClose} wide title={editing ? 'Sửa bài đã giao' : copyFrom ? `Nhân bản bài giao · khối ${grade}` : `Giao bài ôn ${STYLE_LABEL[style]} · khối ${grade}`}
      footer={<>
        <span className="tc-muted tc-small ot-foot">{rounds.length} vòng · {total} học sinh</span>
        <Btn onClick={onClose}>Huỷ</Btn>
        <Btn kind="primary" icon="send" onClick={submit} disabled={save.isPending} data-testid="ot-asg-save">{editing ? 'Lưu thay đổi' : 'Giao bài'}</Btn>
      </>}>
      <div className="ot-asg">
        <Field label="Tên bài giao (học sinh thấy)"><input className="tc-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} data-testid="ot-asg-title" /></Field>

        <div className="tc-field">
          <span className="tc-field__label">Các vòng ôn — làm lần lượt từ trên xuống</span>
          {rounds.length ? (
            <ol className="ot-rounds" data-testid="ot-asg-rounds">
              {rounds.map((id, i) => {
                const s = setById.get(id);
                return (
                  <li key={id}>
                    <span className="ot-rounds__no">Vòng {i + 1}</span>
                    <span className="ot-rounds__name"><b>{s?.title ?? 'Bài luyện đã xoá'}</b>{s ? <span className="tc-muted tc-small"> · {s.itemIds.length} câu · {s.minutes} phút · đạt từ {s.passScore}/{s.itemIds.length * s.points}{s.status === 'draft' ? ' · chỉ dùng để giao' : ''}</span> : null}</span>
                    <span className="tc-row">
                      <Btn size="sm" kind="ghost" aria-label={`Đưa vòng ${i + 1} lên`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Btn>
                      <Btn size="sm" kind="ghost" aria-label={`Đưa vòng ${i + 1} xuống`} disabled={i === rounds.length - 1} onClick={() => move(i, 1)}>↓</Btn>
                      <Btn size="sm" kind="ghost" icon="close" aria-label={`Bỏ vòng ${i + 1}`} onClick={() => setRounds((r) => r.filter((x) => x !== id))} />
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : <p className="tc-muted tc-small">Chưa có vòng nào. Thêm bài luyện ở ô dưới.</p>}
          <div className="ot-addround">
            <select className="tc-input" value="" aria-label="Thêm vòng" data-testid="ot-asg-addround"
              onChange={(e) => { if (e.target.value) setRounds((r) => [...r, e.target.value]); }} disabled={!unused.length}>
              <option value="">{unused.length ? `+ Thêm vòng ${rounds.length + 1} từ bài luyện khối ${grade}` : 'Đã dùng hết bài luyện của khối này'}</option>
              {unused.map((s) => <option key={s.id} value={s.id}>{s.title} ({s.itemIds.length} câu{s.status === 'draft' ? ', nháp' : ''})</option>)}
            </select>
            {unused.length > 1 ? <Btn size="sm" icon="plus" onClick={() => setRounds((r) => [...r, ...unused.slice(0, 20 - r.length).map((x) => x.id)])} data-testid="ot-asg-addall">Thêm tất cả ({unused.length} bài)</Btn> : null}
          </div>
          {roundsChanged ? <p className="tc-alert tc-alert--warn tc-small" role="status">Đã có {started} em làm bài. Bỏ hoặc đổi thứ tự vòng: bài đã làm của vòng bị bỏ không còn tính; vòng mới thêm em làm từ đầu.</p> : null}
        </div>

        <div className="tc-field">
          <span className="tc-field__label">Giao cho</span>
          {!myClasses.length ? <p className="tc-alert tc-alert--warn">Thầy/cô chưa dạy lớp nào ở khối {grade}.</p> : (
            <>
              <div className="ot-classes" role="group" aria-label="Lớp">
                {myClasses.map((c) => {
                  const t = target(c.id);
                  return (
                    <button key={c.id} type="button" className={`ot-classbtn${pickClass === c.id ? ' is-cur' : ''}${t ? ' is-on' : ''}`} onClick={() => setPickClass(c.id)} aria-pressed={!!t}>
                      Lớp {c.name}<small>{t ? (t.studentIds.length ? `${t.studentIds.length} em` : 'cả lớp') : 'chưa giao'}</small>
                    </button>
                  );
                })}
              </div>
              {pickClass ? <ClassPick classId={pickClass} target={target(pickClass)} onChange={(t) => setTarget(pickClass, t)} /> : null}
            </>
          )}
        </div>

        <div className="tc-grid2 tc-grid2--tight tc-grid2--dates">
          <Field label="Mở lúc"><DateInput className="tc-input" type="datetime-local" value={openAt} onChange={(e) => setOpenAt(e.target.value)} /></Field>
          <Field label="Hạn nộp" help={<span className="ot-duechips">
            {[[3, '+3 ngày'], [7, '+1 tuần'], [14, '+2 tuần']].map(([d, l]) => <button key={l} type="button" className="tc-linkbtn" onClick={() => setDueAt(dueFrom(openAt, d as number))}>{l}</button>)}
            <button type="button" className="tc-linkbtn" onClick={() => setDueAt('')} data-testid="ot-asg-nodue">Không hạn</button>
          </span>}><DateInput className="tc-input" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} data-testid="ot-asg-due" /></Field>
        </div>
        <div className="tc-grid2 tc-grid2--tight">
          <Field label="Số lần làm mỗi vòng" help="0 = không giới hạn. Thầy/cô cho làm thêm từng em sau.">
            <input className="tc-input" type="number" min={0} max={20} value={maxAttempts} onChange={(e) => setMax(Math.max(0, Math.min(20, Math.round(Number(e.target.value) || 0))))} data-testid="ot-asg-max" />
          </Field>
          <div className="tc-field">
            <span className="tc-field__label">Mở vòng sau khi</span>
            <Seg label="Điều kiện mở vòng sau" value={unlock} onChange={setUnlock} options={[{ value: 'pass', label: 'Đạt vòng trước' }, { value: 'submit', label: 'Nộp vòng trước' }]} />
          </div>
        </div>
        <div className="tc-grid2 tc-grid2--tight">
          <div className="tc-field">
            <span className="tc-field__label">Sau hạn nộp</span>
            <Seg label="Sau hạn nộp" value={late} onChange={setLate} options={[{ value: 'allow', label: 'Vẫn cho làm' }, { value: 'lock', label: 'Khóa bài' }]} />
          </div>
          <label className="tc-check ot-notify">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
            <span>Báo phụ huynh khi giao bài và khi con nộp mỗi vòng</span>
          </label>
        </div>
        <GuardField value={guard} onChange={setGuard} collect help="Áp dụng cho mọi vòng." />
        {problem ? <p className="tc-alert tc-alert--warn" role="alert">{problem}</p> : null}
        <ErrorNote error={save.error} />
      </div>
    </Dialog>
  );
}

function ClassPick({ classId, target, onChange }: { classId: string; target?: OnThiTarget; onChange: (t: OnThiTarget | null) => void }) {
  const students = useStudents(classId);
  const picked = target?.studentIds ?? [];
  const mode: 'none' | 'all' | 'some' = !target ? 'none' : picked.length ? 'some' : 'all';
  // "Chọn từng em" khi chưa chọn em nào: vẫn hiện danh sách để chọn (chưa giao cho ai).
  const [pickMode, setPickMode] = useState(false);
  const shown = mode === 'none' && pickMode ? 'some' : mode;
  const all = (students.data ?? []).map((s) => s.id);
  const setPicked = (next: string[]) => { setPickMode(true); onChange(next.length ? { classId, studentIds: next } : null); };
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  return (
    <div className="ot-pick">
      <Seg label="Đối tượng trong lớp" value={shown}
        onChange={(m) => { setPickMode(m === 'some'); onChange(m === 'all' ? { classId, studentIds: [] } : m === 'some' && picked.length ? { classId, studentIds: picked } : null); }}
        options={[{ value: 'none', label: 'Không giao' }, { value: 'all', label: 'Cả lớp' }, { value: 'some', label: 'Chọn từng em' }]} />
      {shown === 'all' ? <p className="tc-muted tc-small">Giao cho cả lớp ({all.length} em) — em vào lớp sau cũng được giao.</p>
        : shown === 'none' ? <p className="tc-muted tc-small">Lớp này chưa được giao. Chọn <b>Cả lớp</b> hoặc <b>Chọn từng em</b>.</p> : (
        <>
          <div className="tc-row tc-small ot-picktools">
            <span>Đã chọn <b>{picked.length}</b>/{all.length} em</span>
            <button type="button" className="tc-linkbtn" onClick={() => setPicked(all)} disabled={picked.length === all.length} data-testid="ot-asg-pickall">Chọn hết</button>
            <button type="button" className="tc-linkbtn" onClick={() => setPicked([])} disabled={!picked.length}>Bỏ chọn</button>
          </div>
          <div className="tc-pickstudents" data-testid="ot-asg-students">
            {(students.data ?? []).map((s) => (
              <button key={s.id} type="button" aria-pressed={picked.includes(s.id)} onClick={() => toggle(s.id)}>
                <Avatar mascot={s.avatarMascot} color={s.avatarColor} size={26} /> {s.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
