/** Phần dùng chung của các trang bài đã giao: chip từng em, hộp Giao lại, ô "Khi quá hạn nộp". docs/BAO_CAO_BAI_GIAO.md */
import { useState } from 'react';
import type { Assignment, LatePolicy, Profile } from '@openedu/contracts';
import { needsRetry, useCreateAssignment, type AssignmentReport, type StudentResult } from '@openedu/data';
import { Avatar, Btn, DateInput, Dialog, ErrorNote, Field, Seg } from '../../components/common';
import { cx, dueProblem, toLocalInput } from '../../lib/format';

export const STATUS: Record<StudentResult['status'], string> = { 'chua-lam': 'Chưa làm', 'dang-lam': 'Đang làm', 'hoan-thanh': 'Hoàn thành' };
export const roundLabel = (a: Assignment) => ((a.round ?? 1) > 1 ? `Lượt ${a.round}` : 'Lượt 1');

/** Chip trạng thái từng em trên thẻ bài đã giao. */
export function StudentChip({ s, profile, fresh }: { s: StudentResult; profile?: Profile; fresh?: boolean }) {
  const cls = s.status === 'hoan-thanh' ? (s.late ? 'tc-chip--warn' : 'tc-chip--ok') : s.overdue ? 'tc-chip--bad' : s.status === 'dang-lam' ? 'tc-chip--warn' : '';
  const label = s.status === 'hoan-thanh' ? `${s.percent === null ? 'Đã xong' : `${s.percent}%`}${s.late ? ' · muộn' : ''}` : s.status === 'dang-lam' ? (s.total ? `${s.answered}/${s.total} câu` : 'Đang làm') : s.overdue ? 'Quá hạn' : 'Chưa làm';
  return (
    <span className={cx('tc-chip tc-chip--student', cls)} title={`${s.name}: ${STATUS[s.status]}`}>
      {profile ? <Avatar mascot={profile.avatarMascot} color={profile.avatarColor} size={20} /> : null}
      {s.name} · {label}{fresh ? <em className="tc-fresh">mới</em> : null}
    </span>
  );
}

/* --------------------------------- giao lại --------------------------------- */
export function RetryDialog({ base, rounds, report, students, me, onClose, onDone }: {
  base: Assignment; rounds: Assignment[]; report?: AssignmentReport; students: Profile[]; me: Profile; onClose: () => void; onDone: (a: Assignment) => void;
}) {
  const create = useCreateAssignment();
  const weak = report ? needsRetry(report) : [];
  const [who, setWho] = useState<'all' | 'weak' | 'some'>(weak.length && weak.length < students.length ? 'weak' : 'all');
  const [picked, setPicked] = useState<string[]>(weak);
  const [openAt, setOpenAt] = useState(() => toLocalInput(new Date()));
  const [dueAt, setDueAt] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 3); d.setHours(20, 0, 0, 0); return toLocalInput(d); });
  const [late, setLate] = useState<LatePolicy>(base.latePolicy ?? 'allow');
  const nextRound = Math.max(...rounds.map((r) => r.round ?? 1), 1) + 1;
  const root = rounds[0] ?? base;
  const [title, setTitle] = useState(root.title.replace(/\s*\(lượt \d+\)$/i, ''));
  const ids = who === 'all' ? [] : who === 'weak' ? weak : picked;
  const bad = (who !== 'all' && !ids.length) || !dueAt || !!dueProblem(openAt, dueAt);
  const submit = () => create.mutate({
    targetType: base.targetType, targetId: base.targetId, title: title.trim() || root.title, classId: base.classId, studentIds: ids,
    openAt: new Date(openAt).toISOString(), dueAt: new Date(dueAt).toISOString(), createdBy: me.id,
    latePolicy: late, parentId: root.id, round: nextRound, ...(base.guard?.on ? { guard: base.guard } : {}),
  }, { onSuccess: onDone });
  return (
    <Dialog open title={`Giao lại “${root.title}” — lượt ${nextRound}`} onClose={onClose} footer={<>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="check" disabled={bad || create.isPending} onClick={submit} data-testid="retry-go">{create.isPending ? 'Đang giao…' : `Giao lượt ${nextRound}`}</Btn>
    </>}>
      <div className="tc-stack">
        <p className="tc-muted tc-small">Học sinh làm lại <strong>từ đầu</strong> (lượt mới). Kết quả các lượt trước vẫn giữ để so sánh.</p>
        <Field label="Tên hiển thị cho HS"><input className="tc-input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="tc-field">
          <span className="tc-field__label">Giao cho</span>
          <Seg label="Giao cho" value={who} onChange={(v) => { setWho(v); if (v === 'some' && !picked.length) setPicked(weak); }} options={[
            { value: 'all', label: 'Cả lớp' },
            { value: 'weak', label: `Em chưa đạt (${weak.length})` },
            { value: 'some', label: 'Chọn từng em' },
          ]} />
          {who === 'weak' ? <p className="tc-small tc-muted">Chưa xong hoặc dưới 80%: {weak.map((id) => students.find((s) => s.id === id)?.name).filter(Boolean).join(', ') || 'không có em nào'}.</p> : null}
          {who === 'some' ? (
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
          <Field label="Hạn nộp"><DateInput className="tc-input" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></Field>
        </div>
        {dueProblem(openAt, dueAt) ? <p className="tc-small tc-warn" role="alert">{dueProblem(openAt, dueAt)}</p> : null}
        <LateField value={late} onChange={setLate} />
        <ErrorNote error={create.error} />
      </div>
    </Dialog>
  );
}

export function LateField({ value, onChange }: { value: LatePolicy; onChange: (v: LatePolicy) => void }) {
  return (
    <div className="tc-field">
      <span className="tc-field__label">Khi quá hạn nộp</span>
      <Seg label="Khi quá hạn nộp" value={value} onChange={onChange} options={[{ value: 'allow', label: 'Cho nộp muộn (ghi “muộn”)' }, { value: 'lock', label: 'Khóa bài' }]} />
    </div>
  );
}
