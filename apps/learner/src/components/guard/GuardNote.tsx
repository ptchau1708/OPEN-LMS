import type { GuardSettings } from '@openedu/contracts';
import { SpeakButton } from '@openedu/ui';
import { canFullscreen } from './fullscreen';
import './guard.css';

/** Cách làm bài ở chế độ phòng thi, nói với em trước khi bắt đầu. `collect`: bài có nộp nên có thể thu bài. */
export function guardRules(g: GuardSettings, collect: boolean): string[] {
  return [
    canFullscreen() ? 'Bài mở toàn màn hình. Em ở lại trong bài tới khi làm xong nhé.' : 'Em ở lại trong bài tới khi làm xong nhé.',
    'Em mở tab khác hay ứng dụng khác thì máy nhắc em và ghi lại cho thầy/cô biết.',
    ...(collect && g.maxLeaves ? [`Em rời bài quá ${g.maxLeaves} lần thì máy thu bài.`] : []),
    'Bài này không có gợi ý, không chép và dán. Em tự làm nhé.',
    'Em chụp ảnh bài làm hay thu âm trong bài thì không sao.',
  ];
}

export function GuardNote({ guard, collect = true }: { guard: GuardSettings; collect?: boolean }) {
  const rules = guardRules(guard, collect);
  return (
    <section className="ln-pt-note" aria-label="Cách làm bài này" data-testid="guard-note">
      <h2 className="ln-pt-note__title">Bài này làm như trong phòng thi</h2>
      <ul>{rules.map((r) => <li key={r}>{r}</li>)}</ul>
      <SpeakButton text={rules.join(' ')} label="Nghe đọc cách làm" showLabel />
    </section>
  );
}
