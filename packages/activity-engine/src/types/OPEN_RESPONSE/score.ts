// THUẦN: không import React/DOM. File này được chép sang Edge Function để chấm ở server.
import type { ItemOf, ResponseOf, ScoreResult } from '@openedu/contracts';

/** Không chấm tự động: thầy/cô đọc câu trả lời rồi cho điểm (gói câu hỏi: qpack_grade_items). */
export function score(_item: ItemOf<'OPEN_RESPONSE'>, _r: ResponseOf<'OPEN_RESPONSE'> | undefined): ScoreResult {
  return { graded: false, correct: false, score: 0 };
}

/** Số chữ (từ) trong câu trả lời. */
export function wordCount(text: string): number {
  return (text ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Đã viết ít nhất một chữ. */
export function isComplete(_item: ItemOf<'OPEN_RESPONSE'>, r: ResponseOf<'OPEN_RESPONSE'> | undefined): boolean {
  return !!r && typeof r.text === 'string' && wordCount(r.text) > 0;
}
