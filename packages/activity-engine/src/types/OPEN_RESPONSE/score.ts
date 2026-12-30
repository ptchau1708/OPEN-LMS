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

/** Ảnh em gửi kèm: chỉ nhận mã tệp trong kho của em (hs/<mã em>/…) hoặc ảnh nhúng (bản dùng thử), bỏ mọi địa chỉ khác. */
export function photosOf(r: { photos?: unknown } | null | undefined): string[] {
  return Array.isArray(r?.photos) ? r.photos.filter((x): x is string => typeof x === 'string' && /^(hs\/[0-9a-f-]{36}\/[\w.-]+|data:image\/(jpeg|png|webp);base64,.+)$/.test(x)).slice(0, 3) : [];
}

/** Đã viết ít nhất một chữ, hoặc đã gửi ảnh bài viết tay. */
export function isComplete(_item: ItemOf<'OPEN_RESPONSE'>, r: ResponseOf<'OPEN_RESPONSE'> | undefined): boolean {
  return !!r && ((typeof r.text === 'string' && wordCount(r.text) > 0) || photosOf(r).length > 0);
}
