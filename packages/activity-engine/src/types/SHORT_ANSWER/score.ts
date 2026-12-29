// THUẦN: không import React/DOM. File này được chép sang Edge Function để chấm ở server (cùng shared/text.ts).
import type { ItemOf, ResponseOf, ScoreResult } from '@openedu/contracts';
import { judgeText, spellingScore } from '../../shared/spelling';
import { answersMatch, normalizeText } from '../../shared/text';

/** Bỏ đơn vị em gõ thêm ở cuối ("52 cm" khi đơn vị là cm). */
function stripUnit(text: string, unit: string | undefined): string {
  if (!unit) return text;
  const t = normalizeText(text);
  const u = normalizeText(unit);
  if (u && t.length > u.length && t.endsWith(u)) return t.slice(0, t.length - u.length).trim();
  return text;
}

export function score(item: ItemOf<'SHORT_ANSWER'>, r: ResponseOf<'SHORT_ANSWER'> | undefined): ScoreResult {
  const key = item.key;
  if (!key || !Array.isArray(key.accepted)) return { graded: false, correct: false, score: 0 };
  const given = typeof r?.text === 'string' ? r.text : '';
  if (key.spelling && item.payload?.inputMode !== 'numeric') {
    const plain = judgeText(given, key.accepted);
    const v = plain.kind === 'right' ? plain : [plain, judgeText(stripUnit(given, item.payload?.unit), key.accepted)].sort((a, b) => spellingScore(b, 'half') - spellingScore(a, 'half'))[0]!;
    const s = spellingScore(v, key.spelling);
    return { graded: true, correct: s >= 1, score: s, parts: { answer: s >= 1 }, spelling: { mode: key.spelling, words: v.words, only: v.kind === 'misspelt' } };
  }
  const cs = !!key.caseSensitive;
  const correct = answersMatch(given, key.accepted, cs) || answersMatch(stripUnit(given, item.payload?.unit), key.accepted, cs);
  return { graded: true, correct, score: correct ? 1 : 0, parts: { answer: correct } };
}

export function isComplete(_item: ItemOf<'SHORT_ANSWER'>, r: ResponseOf<'SHORT_ANSWER'> | undefined): boolean {
  return !!r && typeof r.text === 'string' && normalizeText(r.text).length > 0;
}
