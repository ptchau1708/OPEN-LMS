/** Ngân hàng câu hỏi → chuyển nhiều câu sang học kì, kĩ năng, môn, lớp hoặc mức độ khác. Đề bài và đáp án giữ nguyên. */
import { useMemo, useState } from 'react';
import { subjectInGrade, subjectOptionsFor, SUBJECTS, type Grade, type Item, type ItemBase, type ItemPlace, type PlaceResult, type SubjectId } from '@openedu/contracts';
import { planMove, TERM_LABEL, useSetItemPlaces, type MovePatch, type Term } from '@openedu/data';
import { Btn, Dialog, ErrorNote, Field, GroupField, Seg } from '../../components/common';
import { SkillOptions } from './SkillPicker';

type TermChoice = 'giu' | '1' | '2' | '0';
const one = <T,>(vals: T[]): T | undefined => (vals.length && vals.every((v) => v === vals[0]) ? vals[0] : undefined);

export function MoveDialog({ items, onClose, onMoved }: { items: Item[]; onClose: () => void; onMoved: (r: PlaceResult, plan: { next: ItemPlace[]; before: ItemPlace[] }, what: string) => void }) {
  const move = useSetItemPlaces();
  const subject0 = useMemo(() => one(items.map((i) => i.subject)), [items]);
  const grade0 = useMemo(() => one(items.map((i) => i.grade)), [items]);
  const [term, setTerm] = useState<TermChoice>('giu');
  const [subject, setSubject] = useState<SubjectId | ''>(subject0 ?? '');
  const [grade, setGrade] = useState<Grade | 0>(grade0 ?? 0);
  const [skill, setSkill] = useState('');
  const [keep, setKeep] = useState(false);
  const [difficulty, setDifficulty] = useState<ItemBase['difficulty'] | ''>('');

  const patch: MovePatch = {
    ...(term !== 'giu' ? { term: Number(term) as Term | 0 } : {}),
    ...(subject && subject !== subject0 ? { subject } : {}),
    ...(grade && grade !== grade0 ? { grade } : {}),
    ...(skill ? { skill, keepSkills: keep } : {}),
    ...(difficulty ? { difficulty } : {}),
  };
  const chosen = Object.keys(patch).length > 0;
  const plan = planMove(items, patch);
  const n = plan.next.length;
  const crossing = plan.next.filter((p, i) => p.subject !== plan.before[i].subject || p.grade !== plan.before[i].grade).length;
  const dropped = skill ? 0 : plan.next.filter((p, i) => p.skills.length < plan.before[i].skills.length).length;
  // Môn không dạy ở lớp đang chọn: chặn, tránh câu nằm ở chỗ không tìm lại được.
  const misfit = plan.next.find((p, i) => (p.subject !== plan.before[i].subject || p.grade !== plan.before[i].grade) && !subjectInGrade(p.subject, p.grade));

  const go = () => move.mutate(plan.next, {
    onSuccess: (r) => onMoved(r, plan, [
      term !== 'giu' ? (term === '0' ? 'bỏ học kì' : TERM_LABEL[Number(term) as Term].toLowerCase()) : '',
      skill ? 'kĩ năng mới' : crossing ? 'môn, lớp mới' : '',
      difficulty ? 'mức độ mới' : '',
    ].filter(Boolean).join(', ')),
  });

  return (
    <Dialog open title={`Chuyển ${items.length} câu`} onClose={onClose} footer={<>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="check" disabled={!n || !!misfit || move.isPending} onClick={go} data-testid="mv-go">{move.isPending ? 'Đang chuyển…' : `Chuyển ${n} câu`}</Btn>
    </>}>
      <div className="tc-stack" data-testid="mv-dialog">
        <p className="tc-small tc-muted">Chỉ đổi chỗ xếp của câu trong ngân hàng. Đề bài, đáp án, gói và bài đã giao giữ nguyên.</p>
        <GroupField label="Học kì">
          <Seg label="Học kì" value={term} onChange={setTerm} options={[{ value: 'giu', label: 'Giữ nguyên' }, { value: '1', label: 'Học kì 1' }, { value: '2', label: 'Học kì 2' }, { value: '0', label: 'Không xếp' }]} />
        </GroupField>
        <div className="tc-grid2 tc-grid2--tight">
          <Field label="Môn">
            <select className="tc-input" value={subject} onChange={(e) => { setSubject(e.target.value as SubjectId | ''); setSkill(''); }} data-testid="mv-subject">
              {!subject0 ? <option value="">Giữ nguyên (nhiều môn)</option> : null}
              {subjectOptionsFor(grade, [subject]).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Lớp">
            <select className="tc-input" value={grade} onChange={(e) => { setGrade(Number(e.target.value) as Grade | 0); setSkill(''); }} data-testid="mv-grade">
              {!grade0 ? <option value={0}>Giữ nguyên (nhiều lớp)</option> : null}
              {[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>Lớp {g}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Kĩ năng" help={subject && grade ? undefined : 'Chọn môn và lớp trước để hiện danh sách kĩ năng.'}>
          <select className="tc-input" value={skill} disabled={!subject || !grade} onChange={(e) => setSkill(e.target.value)} data-testid="mv-skill">
            <option value="">Giữ nguyên</option>
            {subject && grade ? <SkillOptions subject={subject} grade={grade} /> : null}
          </select>
        </Field>
        {skill ? (
          <label className="tc-switch"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} data-testid="mv-keep" /> Giữ cả kĩ năng cũ của câu</label>
        ) : null}
        <Field label="Mức độ">
          <select className="tc-input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as ItemBase['difficulty'] | '')} data-testid="mv-level">
            <option value="">Giữ nguyên</option>
            <option value="nhan-biet">Nhận biết</option><option value="ket-noi">Kết nối</option><option value="van-dung">Vận dụng</option>
          </select>
        </Field>
        {misfit ? <p className="tc-small tc-warn" role="status">{SUBJECTS[misfit.subject].name} không dạy ở lớp {misfit.grade}. Chọn lại môn hoặc lớp.</p>
          : chosen ? (
            <p className="tc-small" role="status" data-testid="mv-sum">
              {n ? <>Sẽ đổi <b>{n}</b> câu{n < items.length ? `, ${items.length - n} câu đã đúng chỗ này rồi` : ''}.</> : 'Các câu này đã ở đúng chỗ thầy/cô chọn.'}
              {crossing ? ` ${crossing} câu sang ${subject ? SUBJECTS[subject].name : 'môn cũ'}${grade ? ` lớp ${grade}` : ''}.` : ''}
              {dropped ? ` ${dropped} câu sẽ bỏ kĩ năng cũ vì khác môn, lớp; nên chọn luôn kĩ năng mới.` : ''}
            </p>
          ) : <p className="tc-small tc-muted" role="status">Chọn chỗ muốn chuyển tới.</p>}
        <ErrorNote error={move.error} />
      </div>
    </Dialog>
  );
}
