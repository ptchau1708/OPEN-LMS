import { SPELLING_HINT, SPELLING_HINT_NORMAL, SPELLING_LABEL, SPELLING_MODES, type SpellingMode, type SubjectId } from '@openedu/contracts';
import { Seg } from './CommonFieldsEditor';

/** GV chọn cách chấm chính tả cho câu gõ chữ. Chỉ hiện với môn Tiếng Việt (hoặc câu đã chọn sẵn). */
export function SpellingField({ subject, value, onChange }: { subject: SubjectId; value: SpellingMode | undefined; onChange: (v: SpellingMode | undefined) => void }) {
  if (subject !== 'tieng-viet' && !value) return null;
  return (
    <div className="ae-ed-field ae-ed-span" data-testid="spelling-field">
      <span className="ae-ed-label">Chấm chính tả</span>
      <Seg<SpellingMode | 'normal'>
        label="Chấm chính tả"
        value={value ?? 'normal'}
        onChange={(v) => onChange(v === 'normal' ? undefined : v)}
        options={[{ value: 'normal', label: 'Bình thường' }, ...SPELLING_MODES.map((m) => ({ value: m, label: SPELLING_LABEL[m] }))]}
      />
      <span className="ae-ed-help">{value ? SPELLING_HINT[value] : SPELLING_HINT_NORMAL}</span>
    </div>
  );
}
