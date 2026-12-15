/**
 * Bài chuyển từ app cũ (tools/migrate-v1/06_history.sql) — THUẦN, chép sang supabase/functions/_shared/assess
 * bằng tools/sync-scoring.mjs. Tách riêng (không import gì ngoài kiểu) để trang Hôm nay của app HS dùng mà không kéo
 * cả luật chấm vào gói JS chính.
 */
import type { AiGrade } from '@openedu/contracts';

/** Bài giao `v1ex_<id đề cũ>`: điểm bài kiểm tra làm trên app cũ — chỉ xem lại, không nộp lại, không chấm lại bằng AI. */
export const LEGACY_TASK_PREFIX = 'v1ex_';
/** `AiGrade.model` của điểm chuyển sang: `v1:<mô hình cũ>` hoặc `v1:diem-cu`. */
export const LEGACY_MODEL_PREFIX = 'v1:';
export const LEGACY_LABEL = 'Từ app cũ';
export const LEGACY_NO_REGRADE = 'Bài chuyển từ app cũ chỉ để xem lại điểm — không chấm lại bằng AI.';
export const LEGACY_NO_REDO = 'Bài chuyển từ app cũ không trả lại cho học sinh làm lại được.';

export function isLegacyTaskId(taskId: string | undefined | null): boolean {
  return !!taskId && taskId.startsWith(LEGACY_TASK_PREFIX);
}

export function isLegacyGrade(g: Pick<AiGrade, 'model'> | undefined | null): boolean {
  return !!g && typeof g.model === 'string' && g.model.startsWith(LEGACY_MODEL_PREFIX);
}

/** Bài nộp chuyển từ app cũ: theo mã bài giao hoặc theo bản chấm. */
export function isLegacyWork(s: { taskId?: string; grade?: Pick<AiGrade, 'model'> } | undefined | null): boolean {
  return !!s && (isLegacyTaskId(s.taskId) || isLegacyGrade(s.grade));
}
