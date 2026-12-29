import type { ActivityViewProps, ItemType } from '@openedu/contracts';
import { scoreItem } from './scoring';
import { REGISTRY } from './registry';
import type { TypeModule } from './shared/typeApi';
import { PromptView } from './shared/PromptView';

/** Dòng "Sai chính tả: …": chỉ ra chữ em viết sai, không nói đáp án. */
export function SpellingNote({ words }: { words?: string[] }) {
  if (!words?.length) return null;
  return <p className="ae-spell" data-testid="ae-spell">Sai chính tả: {words.map((w, i) => <span key={i}>{i ? ', ' : ''}<b>{w}</b></span>)}</p>;
}

/** Hiển thị đề bài + phần tương tác theo dạng. */
export function ActivityView({ item, value, onChange, disabled = false, reveal = false, result, mode = 'player', bigText = false }: ActivityViewProps) {
  const mod = REGISTRY[item.type] as unknown as TypeModule<ItemType>;
  const P = mod.Player;
  // Chấm chính tả: chỉ ra chữ em viết sai (không nói đáp án).
  const misspelt = reveal ? (result ? result.spelling : item.key ? scoreItem(item, value).spelling : undefined)?.words : undefined;
  return (
    <div className={`ae-activity ae-activity--${mode} ae-type-${item.type.toLowerCase()}${bigText ? ' k-big' : ''}`}>
      <PromptView item={item} mode={mode} />
      <div className="ae-body">
        <P item={item as never} value={value as never} onChange={onChange as never} disabled={disabled} reveal={reveal} result={result} mode={mode} bigText={bigText} />
      </div>
      <SpellingNote words={misspelt} />
    </div>
  );
}
