import { useRef } from 'react';
import type { ResponseOf } from '@openedu/contracts';
import { useDictation } from '@openedu/ui';
import { AnswerPhotos, useAnswerTools, usePhotoPicker } from '../../shared/answerTools';
import { subjectColorVar } from '../../shared/PromptView';
import type { TypePlayerProps } from '../../shared/typeApi';
import { photosOf, wordCount } from './score';
import './style.css';

/** HS trả lời bằng câu văn: gõ, nói thay gõ, hoặc gửi ảnh bài viết tay; thầy/cô chấm sau. Khi xem lại: hiện đáp án mẫu (nếu bài cho xem). */
export function Player({ item, value, onChange, disabled, reveal, mode }: TypePlayerProps<'OPEN_RESPONSE'>) {
  const p = item.payload;
  const max = Math.min(2000, Math.max(50, p.maxChars ?? 600));
  const text = typeof value?.text === 'string' ? value.text : '';
  const photos = photosOf(value);
  const n = wordCount(text);
  const locked = disabled || reveal;
  const short = !!p.minWords && n > 0 && n < p.minWords && !photos.length;
  const english = item.prompt.lang === 'en-US';
  const tools = useAnswerTools();
  // Ảnh gửi mất vài giây, trong lúc đó em có thể gõ tiếp: luôn ghép vào câu trả lời mới nhất.
  const now = useRef<ResponseOf<'OPEN_RESPONSE'>>({ text });
  now.current = { text, ...(photos.length ? { photos } : {}), ...(value?.voice ? { voice: true } : {}) };
  const put = (v: Partial<ResponseOf<'OPEN_RESPONSE'>>) => {
    const next = { ...now.current, ...v };
    if (!next.photos?.length) delete next.photos;
    if (!next.text) delete next.voice;
    now.current = next;
    onChange(next);
  };
  const mic = useDictation({ value: text, onChange: (t) => put({ text: t, voice: true }), lang: english ? 'en-US' : 'vi-VN', max, disabled: locked, off: !tools?.voice });
  const pick = usePhotoPicker({ refs: photos, onAdd: (r) => put({ photos: [...(now.current.photos ?? []), r] }), off: locked });
  return (
    <div className={`ae-or ae-or--${mode}`} style={{ ['--ae-accent' as string]: subjectColorVar(item) }}>
      <textarea
        className={`ae-or__input${text ? ' has-value' : ''}`}
        value={text}
        rows={Math.max(3, Math.min(10, (p.lines ?? 3) + 1))}
        maxLength={max}
        readOnly={locked}
        placeholder={locked && photos.length ? 'Em gửi bài bằng ảnh.' : p.placeholder ?? 'Em viết câu trả lời ở đây…'}
        aria-label="Câu trả lời của em"
        lang={english ? 'en' : 'vi'}
        spellCheck={false}
        data-testid="or-input"
        onChange={(e) => put({ text: e.target.value.slice(0, max) })}
      />
      {mic.button || pick.buttons ? <div className="ae-or__tools">{mic.button}{pick.buttons}</div> : null}
      {mic.note}{pick.note}
      <AnswerPhotos refs={photos} onRemove={locked ? undefined : (i) => { const left = photos.filter((_, k) => k !== i); put({ photos: left }); if (!left.includes(photos[i]!)) tools?.dropPhoto?.(photos[i]!); }} />
      <div className="ae-or__meta" data-testid="or-count">
        <span>{n} chữ{photos.length ? ` · ${photos.length} ảnh` : ''}{p.minWords ? ` · nên viết từ ${p.minWords} chữ` : ''}</span>
        {reveal && value?.voice ? <span>Có đoạn nói thay gõ</span> : null}
        {short && !locked ? <span className="ae-or__warn">Em viết thêm cho đủ ý nhé.</span> : null}
        {!locked ? <span className="ae-or__note">Thầy/cô sẽ đọc và chấm câu này.</span> : null}
      </div>
      {reveal && item.key?.sample ? (
        <div className="ae-or__sample"><b>Gợi ý câu trả lời:</b> {item.key.sample}</div>
      ) : null}
    </div>
  );
}
