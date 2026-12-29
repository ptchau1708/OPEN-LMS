import type { TypeEditorProps } from '../../shared/typeApi';
import { EdField, EdRoot, EdSection, EdWarn } from '../DRAG_DROP/edkit';

/** GV: đáp án mẫu, ý cần có / cách cho điểm, độ dài gợi ý, số dòng khi in. */
export function Editor({ item, onChange }: TypeEditorProps<'OPEN_RESPONSE'>) {
  const p = item.payload;
  const k = item.key ?? {};
  const setP = (patch: Partial<typeof p>) => onChange({ ...item, payload: { ...p, ...patch } });
  const setK = (patch: Partial<NonNullable<typeof item.key>>) => onChange({ ...item, key: { ...k, ...patch } });
  const num = (v: string, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : undefined; };
  return (
    <EdRoot type="OPEN_RESPONSE">
      <EdSection title="Đáp án mẫu" hint="Câu trả lời mẫu để thầy/cô đối chiếu khi chấm. Học sinh chỉ thấy khi bài cho xem đáp án.">
        <textarea className="ae-ed-textarea" rows={3} maxLength={2000} value={k.sample ?? ''} onChange={(e) => setK({ sample: e.target.value })} placeholder="Vd: Em học được tính trung thực…" aria-label="Đáp án mẫu" />
      </EdSection>
      <EdSection title="Ý cần có / cách cho điểm" hint="Chỉ thầy/cô thấy. Mỗi ý một dòng, có thể ghi điểm từng ý.">
        <textarea className="ae-ed-textarea" rows={3} maxLength={2000} value={k.criteria ?? ''} onChange={(e) => setK({ criteria: e.target.value })} placeholder={'Nêu được bài học: ½ điểm\nViết thành câu, đúng chính tả: ½ điểm'} aria-label="Ý cần có" />
      </EdSection>
      {item.subject === 'tieng-viet' || k.spelling ? (
        <EdSection title="Chính tả">
          <label className="ae-ed-check">
            <input type="checkbox" checked={!!k.spelling} onChange={(e) => setK({ spelling: e.target.checked || undefined })} data-testid="open-spelling" />
            Chấm cả chính tả: khi chấm, máy soát sẵn chữ viết sai để thầy/cô trừ điểm và nhận xét
          </label>
        </EdSection>
      ) : null}
      <EdSection title="Học sinh viết">
        <div className="ae-ed-inline">
          <EdField label="Nên viết từ (chữ)">
            <input className="ae-ed-input" type="number" min={0} max={300} value={p.minWords ?? ''} onChange={(e) => setP({ minWords: num(e.target.value, 1, 300) })} />
          </EdField>
          <EdField label="Tối đa (kí tự)">
            <input className="ae-ed-input" type="number" min={50} max={2000} value={p.maxChars ?? 600} onChange={(e) => setP({ maxChars: num(e.target.value, 50, 2000) })} />
          </EdField>
          <EdField label="Số dòng khi in đề">
            <input className="ae-ed-input" type="number" min={1} max={15} value={p.lines ?? 3} onChange={(e) => setP({ lines: num(e.target.value, 1, 15) })} />
          </EdField>
        </div>
      </EdSection>
      {!k.sample?.trim() && !k.criteria?.trim() ? <EdWarn>Nên có đáp án mẫu hoặc ý cần có để chấm cho thống nhất.</EdWarn> : null}
    </EdRoot>
  );
}
