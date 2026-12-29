/** Câu chưa gắn kĩ năng thì kết quả không vào được Kiến thức, TT27: báo số câu và cho gắn ngay tại chỗ. */
import { useMemo, useState } from 'react';
import { canEditBank, skillsFor, type Item, type Profile } from '@openedu/contracts';
import { placeOf, useSetItemPlaces } from '@openedu/data';
import { SkillOptions, SkillPicker } from '../pages/itembank/SkillPicker';
import '../styles/itembank.css';
import { shorten, typeLabel } from '../lib/format';
import { Btn, Dialog, ErrorNote, Field } from './common';

const missing = (items: Item[]) => items.filter((i) => !i.skills?.length && skillsFor(i.subject, i.grade).length > 0);

export function NoSkillNote({ items, me }: { items: Item[]; me: Profile }) {
  const [open, setOpen] = useState<Item[] | null>(null);
  const [saved, setSaved] = useState(0);
  const list = useMemo(() => missing(items), [items]);
  const mine = list.filter((i) => canEditBank(me, i.ownerId));
  if (!list.length && !open) return saved ? <p className="tc-small tc-ok" role="status">Đã gắn kĩ năng cho {saved} câu.</p> : null;
  return (
    <div className="tc-alert tc-alert--warn" data-testid="no-skill">
      <span>{list.length === items.length ? `Cả ${list.length} câu` : `${list.length}/${items.length} câu`} chưa gắn kĩ năng, nên kết quả các câu này chưa vào Kiến thức và gợi ý TT27.</span>{' '}
      {mine.length ? <Btn size="sm" onClick={() => setOpen(mine)} data-testid="skill-tag">Gắn kĩ năng</Btn> : <span className="tc-small">Câu của thầy/cô khác, chỉ người soạn gắn được.</span>}
      {open ? <TagDialog items={open} onClose={() => setOpen(null)} onSaved={(n) => { setSaved((x) => x + n); setOpen(null); }} /> : null}
    </div>
  );
}

function TagDialog({ items, onClose, onSaved }: { items: Item[]; onClose: () => void; onSaved: (n: number) => void }) {
  const save = useSetItemPlaces();
  const [pick, setPick] = useState<Record<string, string[]>>({});
  const first = items[0]!;
  const same = items.every((i) => i.subject === first.subject && i.grade === first.grade);
  const rows = items.filter((i) => pick[i.id]?.length);
  const go = () => save.mutate(rows.map((i) => ({ ...placeOf(i), skills: pick[i.id]! })), { onSuccess: (r) => { if (!r.denied.length) onSaved(r.done.length); } });
  return (
    <Dialog open wide title={`Gắn kĩ năng cho ${items.length} câu`} onClose={onClose} footer={<>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="check" disabled={!rows.length || save.isPending} onClick={go} data-testid="skill-tag-go">{save.isPending ? 'Đang lưu…' : `Lưu ${rows.length} câu`}</Btn>
    </>}>
      <div className="tc-stack">
        <p className="tc-small tc-muted">Kết quả các em làm từ sau khi gắn sẽ được tính vào Kiến thức. Đề bài và đáp án giữ nguyên.</p>
        {same && items.length > 1 ? (
          <Field label="Đặt chung cho các câu chưa chọn">
            <select className="tc-input" value="" data-testid="skill-tag-all" onChange={(e) => { const v = e.target.value; if (v) setPick((p) => ({ ...Object.fromEntries(items.map((i) => [i.id, [v]])), ...Object.fromEntries(Object.entries(p).filter(([, x]) => x.length)) })); }}>
              <option value="">Chọn kĩ năng…</option>
              <SkillOptions subject={first.subject} grade={first.grade} />
            </select>
          </Field>
        ) : null}
        <ol className="tc-tagskills">
          {items.map((i, k) => (
            <li key={i.id}>
              <span><b>{k + 1}.</b> {shorten(i.prompt.text, 110)} <span className="tc-muted tc-small">{typeLabel(i.type)}</span></span>
              <SkillPicker subject={i.subject} grade={i.grade} value={pick[i.id] ?? []} onChange={(v) => setPick((p) => ({ ...p, [i.id]: v }))} />
            </li>
          ))}
        </ol>
        {save.data?.denied.length ? <p className="tc-small tc-warn" role="alert">{save.data.denied.length} câu không gắn được vì là câu của thầy/cô khác.</p> : null}
        <ErrorNote error={save.error} />
      </div>
    </Dialog>
  );
}
