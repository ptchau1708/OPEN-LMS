import { useMemo } from 'react';
import { canSpell, spellIssues } from '@openedu/activity-engine';
import { SPELLING_HINT, SPELLING_LABEL, SPELLING_MODES, type Item, type QPack, type SpellingMode } from '@openedu/contracts';
import { useItemsByIds } from '@openedu/data';
import { Btn, Field } from './common';

/** Câu Tiếng Việt gõ chữ của gói (undefined: chưa tải xong hoặc không phải gói Tiếng Việt). */
export function useSpellItems(pack: QPack | undefined): Item[] | undefined {
  const q = useItemsByIds(pack?.subject === 'tieng-viet' ? pack.itemIds : []);
  return useMemo(() => (q.data ? Object.values(q.data).filter((i): i is Item => !!i && canSpell(i)) : undefined), [q.data]);
}

/** Cách chấm chính tả cho cả bài (bài luyện Ôn thi, gói câu hỏi). Bỏ trống = theo cách chọn ở từng câu. */
export function SpellingPick({ value, onChange, items }: { value: SpellingMode | undefined; onChange: (v: SpellingMode | undefined) => void; items?: Item[] }) {
  const n = items?.filter(canSpell).length;
  if (n === 0 && !value) return null;
  return (
    <Field label="Chấm chính tả câu gõ chữ" help={<>{value ? SPELLING_HINT[value] : 'Theo cách chọn ở từng câu. Câu chưa chọn: sai chữ hoặc sai dấu là sai, không xét viết hoa.'}{n ? ` Bài này có ${n} câu gõ chữ.` : ''}</>}>
      <select className="tc-input" value={value ?? ''} onChange={(e) => onChange((e.target.value || undefined) as SpellingMode | undefined)} data-testid="spelling-pick">
        <option value="">Theo từng câu</option>
        {SPELLING_MODES.map((m) => <option key={m} value={m}>{SPELLING_LABEL[m]}</option>)}
      </select>
    </Field>
  );
}

/** Máy soát sẵn chữ viết sai trong câu trả lời viết; thầy/cô quyết định trừ điểm hay không. */
export function SpellCheck({ text, sample, onAdd }: { text: string; sample?: string; onAdd?: (comment: string) => void }) {
  const list = useMemo(() => spellIssues(text, sample), [text, sample]);
  if (!text.trim()) return null;
  const words = list.filter((i) => i.fix && !/hoa đầu câu/.test(i.why));
  const caps = list.some((i) => /hoa đầu câu/.test(i.why));
  const end = list.some((i) => /dấu câu/.test(i.why));
  const unsure = list.filter((i) => !i.fix && !/dấu câu/.test(i.why));
  const comment = [
    words.length || unsure.length ? `Em xem lại chính tả: ${[...words.map((i) => `${i.word} → ${i.fix}`), ...unsure.map((i) => i.word)].join(', ')}.` : '',
    caps ? 'Đầu câu em nhớ viết hoa.' : '',
    end ? 'Cuối câu em nhớ đặt dấu câu.' : '',
  ].filter(Boolean).join(' ');
  return (
    <div className="sp-check" data-testid="spell-check">
      <b className="tc-small">Soát chính tả</b>
      {!list.length ? <p className="tc-small tc-muted">Máy không thấy chữ nào viết sai quy tắc. Từ dùng sai nghĩa thì máy không nhận ra.</p> : (
        <>
          <ul className="sp-check__list">
            {list.map((i, k) => <li key={k}><span className="sp-check__bad">{i.word}</span>{i.fix ? <> → <b>{i.fix}</b></> : null} <span className="tc-muted">{i.why}</span></li>)}
          </ul>
          <p className="tc-small tc-muted">Máy chỉ gợi ý, có thể báo nhầm tên nước ngoài. Thầy/cô quyết định trừ điểm.</p>
          {onAdd ? <Btn size="sm" icon="plus" onClick={() => onAdd(comment)} data-testid="spell-add">Đưa vào nhận xét</Btn> : null}
        </>
      )}
    </div>
  );
}
