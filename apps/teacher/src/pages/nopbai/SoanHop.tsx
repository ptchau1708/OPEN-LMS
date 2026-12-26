import { useState } from 'react';
import { DROP_KINDS, DROP_MAX_FILES, DROP_MAX_TAGS, dropBoxProblem, type ClassInfo, type DropBox, type DropBoxInput, type SubjectId } from '@openedu/contracts';
import { useDropAction } from '@openedu/data';
import { Btn, Dialog, DraftNote, ErrorNote, Field, GroupField, Seg } from '../../components/common';
import { SubjectOptions } from '../../components/SubjectOptions';
import { useDraftState } from '../../lib/useDraftState';
import { cx } from '../../lib/format';
import { fold } from '../../lib/nav';

const TAGS = ['Tập đọc', 'Tập làm văn', 'Vở bài tập', 'Dự án', 'Kiểm tra', 'Ôn tập', 'Ảnh hoạt động'];

/** Tạo hoặc sửa một hộp nộp bài. Tạo mới thì chọn được nhiều lớp: mỗi lớp một hộp riêng. */
export function SoanHop({ value, classes, knownTags, onClose, onSaved }: {
  value: DropBoxInput; classes: ClassInfo[]; knownTags: string[]; onClose: () => void; onSaved: (boxes: DropBox[], open: boolean) => void;
}) {
  const [d, setD, draft] = useDraftState<DropBoxInput>(`nop-bai:${value.classId}:${value.id ?? 'moi'}`, () => ({ ...value }), { strict: !!value.id });
  const [more, setMore] = useState<string[]>([]);
  const [tag, setTag] = useState('');
  const [error, setError] = useState<unknown>(null);
  const act = useDropAction();
  const set = (p: Partial<DropBoxInput>) => setD((x) => ({ ...x, ...p }));
  const cls = classes.find((c) => c.id === d.classId);
  const problem = dropBoxProblem(d);
  const addTag = (t: string) => {
    const v = t.trim().slice(0, 40);
    setTag('');
    if (v && d.tags.length < DROP_MAX_TAGS && !d.tags.some((x) => fold(x) === fold(v))) set({ tags: [...d.tags, v] });
  };
  const hints = [...new Set([...knownTags, ...TAGS])].filter((t) => !d.tags.some((x) => fold(x) === fold(t))).slice(0, 10);
  const toggle = (id: string) => setMore((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  const save = async (open: boolean) => {
    setError(null);
    const typed = tag.trim() && d.tags.length < DROP_MAX_TAGS ? { ...d, tags: [...d.tags, tag.trim()] } : d;
    const saved: DropBox[] = [];
    try {
      for (const classId of [d.classId, ...(d.id ? [] : more)]) saved.push(await act.mutateAsync({ do: 'save', box: { ...typed, classId } }) as DropBox);
      draft.clear();
      onSaved(saved, open);
    } catch (e) {
      setError(saved.length ? new Error(`Đã tạo hộp cho lớp ${saved.map((b) => b.className).join(', ')}. Các lớp còn lại chưa được: ${e instanceof Error ? e.message : ''}`) : e);
      setMore((m) => m.filter((id) => !saved.some((b) => b.classId === id)));
    }
  };
  return (
    <Dialog open wide title={d.id ? 'Sửa hộp nộp bài' : 'Tạo hộp nộp bài'} onClose={onClose} footer={<>
      {problem && d.title ? <span className="tc-small tc-warn">{problem}</span> : null}
      <Btn onClick={() => { draft.clear(); onClose(); }}>Huỷ</Btn>
      {d.id ? <Btn kind="primary" icon="check" disabled={!!problem || act.isPending} onClick={() => void save(false)} data-testid="nb-save">{act.isPending ? 'Đang lưu…' : 'Lưu'}</Btn> : <>
        <Btn disabled={!!problem || act.isPending} onClick={() => void save(false)} data-testid="nb-save">Lưu, chưa mở</Btn>
        <Btn kind="primary" icon="check" disabled={!!problem || act.isPending} onClick={() => void save(true)} data-testid="nb-save-open">{act.isPending ? 'Đang lưu…' : 'Lưu và mở hộp'}</Btn>
      </>}
    </>}>
      <div className="tc-stack">
        {draft.restored ? <DraftNote onDrop={draft.reset}>Đang mở lại phần soạn dở lần trước.</DraftNote> : null}
        <Field label="Tên hộp"><input className="tc-input" maxLength={160} value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="Vd: Vẽ tranh ngôi nhà của em" data-testid="nb-title" /></Field>
        <Field label="Lời dặn cho học sinh (không bắt buộc)"><textarea className="tc-input" rows={3} maxLength={4000} value={d.note} onChange={(e) => set({ note: e.target.value })} placeholder="Vd: Em chụp thẳng, đủ sáng, thấy hết trang giấy." data-testid="nb-note" /></Field>
        {!d.id && classes.length > 1 ? (
          <GroupField label="Lớp" help={more.length ? `Tạo ${more.length + 1} hộp giống nhau, mỗi lớp một hộp.` : undefined}>
            <div className="tc-chips">
              {classes.map((c) => { const on = c.id === d.classId || more.includes(c.id); return (
                <button key={c.id} type="button" className={cx('tc-chip', 'tc-chip--btn', on && 'is-on')} aria-pressed={on} disabled={c.id === d.classId} onClick={() => toggle(c.id)}>Lớp {c.name}</button>
              ); })}
            </div>
          </GroupField>
        ) : null}
        <div className="nb-two">
          <Field label="Môn"><select className="tc-input" value={d.subject ?? ''} onChange={(e) => set({ subject: e.target.value || null })} data-testid="nb-subject"><option value="">Không chọn môn</option><SubjectOptions grade={cls?.grade} present={d.subject ? [d.subject as SubjectId] : []} /></select></Field>
          <GroupField label="Loại tệp được nhận">
            <div className="tc-chips">
              {DROP_KINDS.map((k) => { const on = d.kinds.includes(k.key); return <button key={k.key} type="button" className={cx('tc-chip', 'tc-chip--btn', on && 'is-on')} aria-pressed={on} onClick={() => set({ kinds: on ? d.kinds.filter((x) => x !== k.key) : [...d.kinds, k.key] })}>{on ? '✓ ' : ''}{k.label}</button>; })}
            </div>
          </GroupField>
        </div>
        <GroupField label="Nhãn để phân loại" help="Nhãn giúp tìm lại bài sau này. Học sinh không thấy nhãn.">
          <div className="tc-chips">
            {d.tags.map((t) => <button key={t} type="button" className="tc-chip tc-chip--btn is-on" aria-label={`Bỏ nhãn ${t}`} onClick={() => set({ tags: d.tags.filter((x) => x !== t) })}>{t} ✕</button>)}
            {d.tags.length < DROP_MAX_TAGS ? <input className="tc-input tc-input--sm nb-tag" maxLength={40} value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(tag); } }} onBlur={() => addTag(tag)} placeholder="Gõ nhãn rồi Enter" aria-label="Thêm nhãn" data-testid="nb-tag" /> : null}
          </div>
          {d.tags.length < DROP_MAX_TAGS ? <div className="tc-chips nb-hints">{hints.map((t) => <button key={t} type="button" className="tc-chip tc-chip--btn" onMouseDown={(e) => e.preventDefault()} onClick={() => addTag(t)}>+ {t}</button>)}</div> : null}
        </GroupField>
        <div className="nb-two">
          <GroupField label="Mỗi lần nộp tối đa">
            <Seg label="Số tệp mỗi lần nộp" value={d.maxFiles} onChange={(v) => set({ maxFiles: v })} options={[1, 3, 5, DROP_MAX_FILES].concat([1, 3, 5, DROP_MAX_FILES].includes(d.maxFiles) ? [] : [d.maxFiles]).sort((a, b) => a - b).map((n) => ({ value: n, label: `${n} tệp` }))} />
          </GroupField>
          <GroupField label="Trong một đợt mở" help={d.resend ? 'Bài nộp trước vẫn còn, đánh số lần 1, lần 2…' : 'Muốn em nộp lại, thầy/cô mở đợt mới.'}>
            <Seg label="Nộp lại" value={d.resend ? 'nhieu' : 'mot'} onChange={(v) => set({ resend: v === 'nhieu' })} options={[{ value: 'nhieu', label: 'Nộp lại được' }, { value: 'mot', label: 'Chỉ một lần' }]} />
          </GroupField>
        </div>
        <ErrorNote error={error} />
      </div>
    </Dialog>
  );
}
