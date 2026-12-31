import { useState } from 'react';
import { GUARD_OFF, QPACK_DEFAULT_SETTINGS, qpackSettingsError, type Assignment, type GuardSettings, type LatePolicy, type Profile, type QPackSettings } from '@openedu/contracts';
import { GUARD_NEED_SQL, guardMissed, useQPacks, useUpdateAssignment } from '@openedu/data';
import { Avatar, Btn, DateInput, Dialog, ErrorNote, Field, Seg } from '../../components/common';
import { GuardField } from '../../components/Guard';
import { ReadingModeDialog, readingStudents } from '../../components/ReadingMode';
import { useSpellItems } from '../../components/SpellingPick';
import { dueProblem, toLocalInput } from '../../lib/format';
import { QPackSettingsFields } from '../qpack/packs';
import { LateField } from './report';

/** Sửa bài đã giao: tên, đối tượng, giờ mở, hạn nộp, nộp muộn (+ cài đặt gói câu hỏi). Nội dung giữ nguyên — muốn đổi thì giao bài mới. */
export function EditAssignmentDialog({ a, students, onClose, onSaved }: { a: Assignment; students: Profile[]; onClose: () => void; onSaved: (a: Assignment) => void }) {
  const save = useUpdateAssignment();
  const [title, setTitle] = useState(a.title);
  const [all, setAll] = useState(!a.studentIds.length);
  const [picked, setPicked] = useState<string[]>(a.studentIds);
  const [openAt, setOpenAt] = useState(() => toLocalInput(new Date(a.openAt)));
  const [dueAt, setDueAt] = useState(() => (a.dueAt ? toLocalInput(new Date(a.dueAt)) : ''));
  const [late, setLate] = useState<LatePolicy>(a.latePolicy ?? 'allow');
  const [qs, setQs] = useState<QPackSettings>({ ...QPACK_DEFAULT_SETTINGS, ...(a.qpack ?? {}) });
  const isPack = a.targetType === 'qpack';
  const packs = useQPacks();
  const spellItems = useSpellItems(isPack ? packs.data?.find((p) => p.id === a.targetId) : undefined);
  const [readingOpen, setReadingOpen] = useState(false);
  const [guard, setGuard] = useState<GuardSettings>(a.guard ?? GUARD_OFF);
  const [guardOff, setGuardOff] = useState(false);
  const bad = !title.trim() || (!all && !picked.length) || !!dueProblem(openAt, dueAt) || (isPack && !!qpackSettingsError(qs));
  const submit = () => {
    const next: Assignment = { ...a, title: title.trim(), studentIds: all ? [] : picked, openAt: new Date(openAt).toISOString(), latePolicy: late, ...(isPack ? { qpack: qs } : {}), ...(guard.on || a.guard ? { guard } : {}) };
    if (dueAt) next.dueAt = new Date(dueAt).toISOString(); else delete next.dueAt;
    save.mutateAsync(next).then((x) => { if (guardMissed(next.guard, x.guard)) setGuardOff(true); else onSaved(x); }, () => undefined); // dòng có thể đổi chỗ trong danh sách ngay khi lưu
  };
  return (
    <Dialog open title="Sửa bài đã giao" onClose={onClose} footer={<>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" onClick={submit} disabled={bad || save.isPending} data-testid="assign-edit-save">{save.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}</Btn>
    </>}>
      <div className="tc-stack">
        <Field label="Tên hiển thị cho HS"><input className="tc-input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="tc-field">
          <span className="tc-field__label">Học sinh</span>
          <Seg label="Đối tượng" value={all ? 'all' : 'some'} onChange={(v) => setAll(v === 'all')} options={[{ value: 'all', label: 'Cả lớp' }, { value: 'some', label: 'Chọn từng em' }]} />
          {!all ? (
            <div className="tc-pickstudents">
              {students.map((s) => (
                <button key={s.id} type="button" aria-pressed={picked.includes(s.id)} onClick={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id]))}>
                  <Avatar mascot={s.avatarMascot} color={s.avatarColor} size={26} /> {s.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="tc-grid2 tc-grid2--tight tc-grid2--dates">
          <Field label="Mở lúc"><DateInput className="tc-input" type="datetime-local" value={openAt} onChange={(e) => setOpenAt(e.target.value)} /></Field>
          <Field label="Hạn nộp (để trống = không hạn)"><DateInput className="tc-input" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} aria-label="Hạn nộp" /></Field>
        </div>
        <LateField value={late} onChange={setLate} />
        <GuardField value={guard} onChange={setGuard} collect={isPack} help="Em đang làm dở thì mở lại bài mới thấy thay đổi." />
        {guardOff ? <p className="tc-alert tc-alert--warn" role="status">{GUARD_NEED_SQL}</p> : null}
        {isPack ? <QPackSettingsFields value={qs} onChange={setQs} spellItems={spellItems} /> : null}
        {isPack ? (
          <div className="tc-row tc-wrap">
            <Btn size="sm" icon="book" onClick={() => setReadingOpen(true)} data-testid="assign-edit-reading">Cách cho em đọc…</Btn>
            <span className="tc-small tc-muted">Bài có bài đọc: chọn cách đọc cho cả lớp, nhóm riêng, giữ cách đọc trong hồ sơ em (lưu ngay).</span>
          </div>
        ) : null}
        {readingOpen ? <ReadingModeDialog assignmentId={a.id} title={a.title} students={readingStudents(students.filter((s) => all || picked.includes(s.id)))} onClose={() => setReadingOpen(false)} /> : null}
        {dueProblem(openAt, dueAt) ? <p className="tc-small tc-warn" role="alert" data-testid="due-problem">{dueProblem(openAt, dueAt)}</p> : null}
        <ErrorNote error={save.error} />
      </div>
    </Dialog>
  );
}
