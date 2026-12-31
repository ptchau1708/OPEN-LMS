/** Đề không theo ma trận: chọn nhiều câu trong ngân hàng, hoặc để máy chọn nhanh theo số câu từng mức (docs/DE_TU_TEP.md). */
import { useMemo, useState } from 'react';
import { EXAM_LEVELS, EXAM_QTYPE_LABEL, SUBJECTS, skillsFor, type Exam, type ExamLevel, type ExamQType, type Item } from '@openedu/contracts';
import { EXAM_EXCLUDED_TYPES, defaultRows, itemLevel, itemLine, itemQType, quickAvail, quickPick, quickTotal, skillLabel, useExamService, useItems, type QuickCounts } from '@openedu/data';
import { Btn, Dialog, Empty, ErrorNote, Loading } from '../../components/common';
import { BankItemPreview, TypeBadge } from '../../components/items';
import { shorten } from '../../lib/format';
import { LevelTag } from './shared';

const SHOW = 60;

export function BankPickDialog({ exam, onClose, onAdd }: { exam: Exam; onClose: () => void; onAdd: (items: Item[]) => void }) {
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<ExamLevel | 0>(0);
  const [qtype, setQtype] = useState<ExamQType | ''>('');
  const [skill, setSkill] = useState('');
  const [sel, setSel] = useState<Item[]>([]);
  const [show, setShow] = useState(SHOW);
  const [preview, setPreview] = useState<Item | null>(null);
  const bank = useItems({ subject: exam.subject, grade: exam.grade, ...(q.trim() ? { search: q.trim() } : {}) });
  const used = useMemo(() => new Set(exam.paper.A.map((s) => s.itemId)), [exam.paper.A]);
  const list = useMemo(() => (bank.data ?? []).filter((it) => {
    const t = itemQType(it);
    return !!t && !EXAM_EXCLUDED_TYPES.includes(it.type) && !used.has(it.id) && (!qtype || t === qtype) && (!level || itemLevel(it).level === level) && (!skill || (it.skills ?? []).includes(skill));
  }), [bank.data, used, qtype, level, skill]);
  const on = (it: Item) => sel.some((x) => x.id === it.id);
  return (
    <Dialog open wide onClose={onClose} title={`Chọn câu từ ngân hàng: ${SUBJECTS[exam.subject]?.name ?? ''} lớp ${exam.grade}`} footer={<>
      <span className="tc-small tc-muted">{sel.length ? `Đã chọn ${sel.length} câu` : 'Đánh dấu các câu cần đưa vào đề.'}</span>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="plus" disabled={!sel.length} onClick={() => onAdd(sel)} data-testid="fp-add">Thêm {sel.length || ''} câu vào đề</Btn>
    </>}>
      <div className="tc-stack">
        <div className="ex-filters" role="search" aria-label="Lọc câu">
          <input className="tc-input tc-input--sm" type="search" placeholder="Tìm trong đề bài…" value={q} onChange={(e) => { setQ(e.target.value); setShow(SHOW); }} aria-label="Tìm câu" />
          <select className="tc-input tc-input--sm" value={level} onChange={(e) => setLevel(Number(e.target.value) as ExamLevel | 0)} aria-label="Mức"><option value={0}>Mọi mức</option>{EXAM_LEVELS.map((l) => <option key={l} value={l}>Mức {l}</option>)}</select>
          <select className="tc-input tc-input--sm" value={qtype} onChange={(e) => setQtype(e.target.value as ExamQType | '')} aria-label="Dạng"><option value="">Mọi dạng</option><option value="tn">{EXAM_QTYPE_LABEL.tn}</option><option value="tl">{EXAM_QTYPE_LABEL.tl}</option></select>
          <select className="tc-input tc-input--sm fp-skill" value={skill} onChange={(e) => setSkill(e.target.value)} aria-label="Kĩ năng"><option value="">Mọi kĩ năng</option>{skillsFor(exam.subject, exam.grade).map((s) => <option key={s.code} value={s.code}>{skillLabel(s.code)}</option>)}</select>
        </div>
        {bank.isLoading ? <Loading /> : bank.error ? <ErrorNote error={bank.error} onRetry={() => void bank.refetch()} /> : !list.length ? <Empty title="Không có câu phù hợp">Bỏ bớt điều kiện lọc, đổi môn / lớp của đề, hoặc thêm câu vào Ngân hàng câu hỏi.</Empty> : (
          <ul className="ex-cands fp-list" data-testid="fp-list">
            {list.slice(0, show).map((it) => (
              <li key={it.id} className={on(it) ? 'is-on' : ''}>
                <label className="fp-row">
                  <input type="checkbox" checked={on(it)} onChange={(e) => setSel(e.target.checked ? [...sel, it] : sel.filter((x) => x.id !== it.id))} />
                  <span><span className="tc-row ex-wrap"><LevelTag level={itemLevel(it).level} /><TypeBadge type={it.type} /><span className="tc-small tc-muted">{(it.skills ?? []).map(skillLabel).join(' · ')}</span></span><span className="fp-q">{shorten(itemLine(it), 180)}</span></span>
                </label>
                <Btn size="sm" kind="ghost" icon="eye" aria-label="Xem câu" onClick={() => setPreview(it)} />
              </li>
            ))}
          </ul>
        )}
        {list.length > show ? <div><Btn size="sm" onClick={() => setShow(show + SHOW)}>Xem thêm ({list.length - show} câu)</Btn></div> : null}
      </div>
      <Dialog open={!!preview} onClose={() => setPreview(null)} title="Xem câu hỏi" wide>{preview ? <BankItemPreview item={preview} /> : null}</Dialog>
    </Dialog>
  );
}

export function QuickPickDialog({ exam, onClose, onAdd }: { exam: Exam; onClose: () => void; onAdd: (items: Item[]) => void }) {
  const svc = useExamService();
  const bank = useItems({ subject: exam.subject, grade: exam.grade });
  const rows = useMemo(() => defaultRows(exam.subject, exam.grade), [exam.subject, exam.grade]);
  const [topics, setTopics] = useState<string[]>([]);
  const [counts, setCounts] = useState<QuickCounts>({ 1: { tn: 4, tl: 0 }, 2: { tn: 2, tl: 1 }, 3: { tn: 0, tl: 1 } });
  const [busy, setBusy] = useState(false);
  const skills = rows.filter((r) => topics.includes(r.id)).flatMap((r) => r.skills);
  const avail = quickAvail(bank.data ?? [], exam, skills);
  const short = EXAM_LEVELS.flatMap((l) => (['tn', 'tl'] as const).filter((t) => counts[l][t] > avail[l][t]).map((t) => `Mức ${l} ${t.toUpperCase()}`));
  const total = quickTotal(counts);
  const go = async () => {
    setBusy(true);
    const recent = await svc.recentUse().catch(() => ({}));
    onAdd(quickPick(bank.data ?? [], exam, counts, { seed: Math.floor(Math.random() * 2 ** 31), recent }, skills));
  };
  return (
    <Dialog open onClose={onClose} title="Máy chọn câu nhanh" footer={<>
      <span className="tc-small tc-muted">{short.length ? `Ngân hàng chưa đủ: ${short.join(', ')}. Máy lấy hết số câu đang có.` : 'Máy ưu tiên câu lâu chưa dùng, trải đều các kĩ năng.'}</span>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="play" disabled={!total || busy || !bank.data} onClick={() => void go()} data-testid="qp-go">Chọn {total} câu</Btn>
    </>}>
      <div className="tc-stack">
        <table className="tc-table fp-quick">
          <thead><tr><th>Mức</th><th>{EXAM_QTYPE_LABEL.tn}</th><th>{EXAM_QTYPE_LABEL.tl}</th></tr></thead>
          <tbody>{EXAM_LEVELS.map((l) => (
            <tr key={l}><td><LevelTag level={l} /></td>{(['tn', 'tl'] as const).map((t) => (
              <td key={t}><label className="tc-row"><input className="tc-input tc-input--sm tc-input--num" inputMode="numeric" value={counts[l][t]} aria-label={`Số câu ${EXAM_QTYPE_LABEL[t]} mức ${l}`} onChange={(e) => setCounts({ ...counts, [l]: { ...counts[l], [t]: Math.max(0, Math.min(40, Math.round(Number(e.target.value) || 0))) } })} /> <span className={`tc-small ${counts[l][t] > avail[l][t] ? 'tc-warn' : 'tc-muted'}`}>có {avail[l][t]}</span></label></td>
            ))}</tr>
          ))}</tbody>
        </table>
        <fieldset className="fp-topics"><legend className="tc-small">Nội dung (không chọn gì là lấy tất cả)</legend>
          {rows.map((r) => <label key={r.id} className="tc-switch tc-small"><input type="checkbox" checked={topics.includes(r.id)} onChange={(e) => setTopics(e.target.checked ? [...topics, r.id] : topics.filter((x) => x !== r.id))} /> {r.label}</label>)}
        </fieldset>
      </div>
    </Dialog>
  );
}
