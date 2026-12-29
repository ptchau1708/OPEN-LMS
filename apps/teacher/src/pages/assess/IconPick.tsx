/** Ô chọn biểu tượng cho lí do thi đua (trang Thi đua, Quản trị → Mẫu dùng chung). */
import { useEffect, useRef, useState } from 'react';
import { cx } from '../../lib/format';

/** Biểu tượng gợi ý cho hành vi (vẫn gõ / dán emoji khác được). */
export const ICONS_POSITIVE = ['🙋', '🤝', '🤫', '✅', '✍️', '💎', '⭐', '🌟', '👏', '💡', '📚', '🧹', '🎨', '🏃', '🎵', '🌱', '❤️', '😊', '🏆', '👍', '🧠', '🗣️', '⏰', '🎯'];
export const ICONS_NEEDS = ['🎒', '💬', '📒', '⏰', '🙉', '😴', '📵', '🚫', '🗑️', '😠', '✏️', '🏃', '⚠️', '🔇', '📝', '🤚'];

export function IconPick({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="tc-iconpick" ref={ref}>
      <button type="button" className="tc-input tc-input--sm tc-bheditor__icon" aria-label="Đổi biểu tượng" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="bh-icon">{value || '＋'}</button>
      {open && (
        <div className="tc-iconpick__pop" role="dialog" aria-label="Chọn biểu tượng">
          <div className="tc-iconpick__grid">
            {options.map((ic) => (
              <button key={ic} type="button" className={cx('tc-iconpick__opt', ic === value && 'is-on')} onClick={() => { onChange(ic); setOpen(false); }} aria-label={`Biểu tượng ${ic}`}>{ic}</button>
            ))}
          </div>
          <label className="tc-iconpick__own">
            <span className="tc-small tc-muted">Hoặc dán emoji khác</span>
            <input className="tc-input tc-input--sm" value={value} maxLength={4} onChange={(e) => onChange(e.target.value)} aria-label="Emoji khác" />
          </label>
        </div>
      )}
    </div>
  );
}
