import { subjectColorVar } from '../../shared/PromptView';
import type { TypePlayerProps } from '../../shared/typeApi';
import { wordCount } from './score';
import './style.css';

/** HS gõ câu trả lời bằng câu văn; thầy/cô chấm sau. Khi xem lại: hiện đáp án mẫu (nếu bài cho xem). */
export function Player({ item, value, onChange, disabled, reveal, mode }: TypePlayerProps<'OPEN_RESPONSE'>) {
  const p = item.payload;
  const max = Math.min(2000, Math.max(50, p.maxChars ?? 600));
  const text = typeof value?.text === 'string' ? value.text : '';
  const n = wordCount(text);
  const locked = disabled || reveal;
  const short = !!p.minWords && n > 0 && n < p.minWords;
  return (
    <div className={`ae-or ae-or--${mode}`} style={{ ['--ae-accent' as string]: subjectColorVar(item) }}>
      <textarea
        className={`ae-or__input${text ? ' has-value' : ''}`}
        value={text}
        rows={Math.max(3, Math.min(10, (p.lines ?? 3) + 1))}
        maxLength={max}
        readOnly={locked}
        placeholder={p.placeholder ?? 'Em viết câu trả lời ở đây…'}
        aria-label="Câu trả lời của em"
        lang={item.prompt.lang === 'en-US' ? 'en' : 'vi'}
        spellCheck={false}
        data-testid="or-input"
        onChange={(e) => onChange({ text: e.target.value.slice(0, max) })}
      />
      <div className="ae-or__meta" data-testid="or-count">
        <span>{n} chữ{p.minWords ? ` · nên viết từ ${p.minWords} chữ` : ''}</span>
        {short && !locked ? <span className="ae-or__warn">Em viết thêm cho đủ ý nhé.</span> : null}
        {!locked ? <span className="ae-or__note">Thầy/cô sẽ đọc và chấm câu này.</span> : null}
      </div>
      {reveal && item.key?.sample ? (
        <div className="ae-or__sample"><b>Gợi ý câu trả lời:</b> {item.key.sample}</div>
      ) : null}
    </div>
  );
}
