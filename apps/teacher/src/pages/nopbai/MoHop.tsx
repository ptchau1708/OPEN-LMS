import { useState } from 'react';
import { dropRoundNow, type DropBox, type Profile } from '@openedu/contracts';
import { dropNow, useDropAction } from '@openedu/data';
import { Btn, DateInput, Dialog, ErrorNote, Field, GroupField, Seg } from '../../components/common';
import { cx, toLocalInput } from '../../lib/format';

type Until = '15' | '45' | 'toi' | 'chon' | 'mo';
const UNTIL: { value: Until; label: string }[] = [
  { value: '15', label: '15 phút' }, { value: '45', label: '45 phút' }, { value: 'toi', label: 'Hết ngày' }, { value: 'chon', label: 'Chọn ngày giờ' }, { value: 'mo', label: 'Khi tôi đóng' },
];
function endOf(u: Until, from: Date, pick: string): string | null {
  if (u === 'mo') return null;
  if (u === 'chon') return pick ? new Date(pick).toISOString() : null;
  if (u === 'toi') { const d = new Date(from); d.setHours(23, 59, 0, 0); return d.toISOString(); }
  return new Date(from.getTime() + Number(u) * 60_000).toISOString();
}
const inDays = (n: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return toLocalInput(d); };

/** Mở hộp cho học sinh nộp: mở lúc nào, đóng lúc nào, cả lớp hay vài em. Nhiều hộp (cùng tên, nhiều lớp) thì mở một lượt. */
export function MoHopDialog({ boxes, roster, unsent, onClose }: { boxes: DropBox[]; roster?: Profile[]; unsent?: string[]; onClose: () => void }) {
  const act = useDropAction();
  const box = boxes[0];
  const [when, setWhen] = useState<'ngay' | 'hen'>('ngay');
  const [opens, setOpens] = useState(() => inDays(1, 7));
  const [until, setUntil] = useState<Until>('toi');
  const [closes, setCloses] = useState(() => inDays(2, 20));
  const [who, setWho] = useState<'lop' | 'em'>('lop');
  const [ids, setIds] = useState<string[]>([]);
  const [name, setName] = useState('');
  const from = when === 'ngay' ? new Date(dropNow()) : new Date(opens);
  const end = Number.isNaN(from.getTime()) ? null : endOf(until, from, closes);
  const problem = when === 'hen' && (!opens || from.getTime() <= dropNow()) ? 'Giờ mở phải sau lúc này.'
    : until === 'chon' && !closes ? 'Chọn giờ đóng.'
      : end && Date.parse(end) <= Math.max(from.getTime(), dropNow()) ? 'Giờ đóng phải sau giờ mở.'
        : who === 'em' && !ids.length ? 'Chọn ít nhất một em.' : null;
  const [error, setError] = useState<unknown>(null);
  const go = async () => {
    setError(null);
    try {
      for (const b of boxes) {
        await act.mutateAsync({ do: 'open', id: b.id, o: { opensAt: when === 'hen' ? from.toISOString() : null, closesAt: endOf(until, when === 'hen' ? from : new Date(dropNow()), closes), studentIds: who === 'em' ? ids : [], name: name.trim() } });
      }
      onClose();
    } catch (e) { setError(e); }
  };
  const again = box.rounds.length > 0;
  return (
    <Dialog open title={boxes.length > 1 ? `Mở hộp cho ${boxes.length} lớp` : `Mở hộp: ${box.title}`} onClose={onClose} footer={<>
      {problem ? <span className="tc-small tc-warn">{problem}</span> : null}
      <Btn onClick={onClose}>Để sau</Btn>
      <Btn kind="primary" icon="check" disabled={!!problem || act.isPending} onClick={() => void go()} data-testid="nb-open-go">{act.isPending ? 'Đang mở…' : when === 'hen' ? 'Hẹn mở' : 'Mở hộp'}</Btn>
    </>}>
      <div className="tc-stack">
        {boxes.length > 1 ? <p className="tc-small tc-muted">{boxes.map((b) => `Lớp ${b.className}`).join(', ')}</p> : null}
        {boxes.length === 1 && dropRoundNow(box, dropNow()) ? <p className="tc-alert tc-alert--info"><span>Hộp đang có một đợt mở. Mở đợt mới thì đợt đó đóng lại, bài đã nộp vẫn còn.</span></p> : null}
        <GroupField label="Mở lúc nào">
          <Seg label="Mở lúc nào" value={when} onChange={setWhen} options={[{ value: 'ngay', label: 'Ngay bây giờ' }, { value: 'hen', label: 'Hẹn giờ' }]} />
          {when === 'hen' ? <DateInput className="tc-input" type="datetime-local" value={opens} onChange={(e) => setOpens(e.target.value)} aria-label="Giờ mở" data-testid="nb-opens" /> : null}
        </GroupField>
        <GroupField label="Đóng khi nào">
          <Seg label="Đóng khi nào" value={until} onChange={setUntil} options={UNTIL} />
          {until === 'chon' ? <DateInput className="tc-input" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} aria-label="Giờ đóng" data-testid="nb-closes" /> : null}
        </GroupField>
        {boxes.length === 1 && roster?.length ? (
          <GroupField label="Ai được nộp" help={who === 'em' ? 'Các em khác thấy hộp đang đóng.' : undefined}>
            <Seg label="Ai được nộp" value={who} onChange={setWho} options={[{ value: 'lop', label: 'Cả lớp' }, { value: 'em', label: 'Vài em' }]} />
            {who === 'em' ? <>
              <div className="tc-chips">
                {roster.map((s) => <button key={s.id} type="button" className={cx('tc-chip', 'tc-chip--btn', ids.includes(s.id) && 'is-on')} aria-pressed={ids.includes(s.id)} onClick={() => setIds((x) => (x.includes(s.id) ? x.filter((i) => i !== s.id) : [...x, s.id]))}>{s.name}</button>)}
              </div>
              {unsent?.length ? <button type="button" className="tc-linkbtn" onClick={() => setIds(unsent)} data-testid="nb-pick-unsent">Chọn {unsent.length} em chưa nộp</button> : null}
            </> : null}
          </GroupField>
        ) : null}
        {again || name ? <Field label="Tên đợt (không bắt buộc)"><input className="tc-input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Vd: Nộp bù, Bài sửa, Tuần 16" data-testid="nb-round-name" /></Field> : null}
        <ErrorNote error={error} />
      </div>
    </Dialog>
  );
}

/** Đổi giờ đóng của đợt đang mở. */
export function GiaHanDialog({ box, onClose }: { box: DropBox; onClose: () => void }) {
  const act = useDropAction();
  const r = dropRoundNow(box, dropNow());
  const [until, setUntil] = useState<Until>('chon');
  const [closes, setCloses] = useState(() => (r?.closesAt ? toLocalInput(new Date(Date.parse(r.closesAt) + 86400_000)) : inDays(1, 20)));
  const base = () => new Date(Math.max(dropNow(), r ? Date.parse(r.opensAt) : 0));
  const end = endOf(until, base(), closes);
  const problem = until === 'chon' && (!closes || Date.parse(end!) <= base().getTime()) ? 'Giờ đóng phải sau lúc này.' : null;
  return (
    <Dialog open title="Đổi giờ đóng" onClose={onClose} footer={<>
      {problem ? <span className="tc-small tc-warn">{problem}</span> : null}
      <Btn onClick={onClose}>Huỷ</Btn>
      <Btn kind="primary" icon="check" disabled={!!problem || act.isPending} onClick={() => act.mutate({ do: 'until', id: box.id, closesAt: endOf(until, base(), closes) }, { onSuccess: onClose })} data-testid="nb-until-go">{act.isPending ? 'Đang lưu…' : 'Lưu'}</Btn>
    </>}>
      <div className="tc-stack">
        <GroupField label="Đóng khi nào" help="Tính từ bây giờ.">
          <Seg label="Đóng khi nào" value={until} onChange={setUntil} options={UNTIL} />
          {until === 'chon' ? <DateInput className="tc-input" type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} aria-label="Giờ đóng" /> : null}
        </GroupField>
        <ErrorNote error={act.error} />
      </div>
    </Dialog>
  );
}
