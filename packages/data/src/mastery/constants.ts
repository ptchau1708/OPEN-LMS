/**
 * Ngưỡng của bộ máy tính mức thành thạo. THUẦN — được chép sang Edge Function (tools/sync-scoring.mjs).
 * Đổi ngưỡng = đổi ở đây, chạy lại sync, cập nhật docs/STUDENT_PROFILE_API.md.
 */

/** Chu kì bán rã của trọng số độ mới: câu làm cách đây 10 ngày nặng bằng nửa câu làm hôm nay. */
export const HALF_LIFE_DAYS = 10;
/** Dưới số lần làm này: luôn 'dang-hoc' (chưa đủ bằng chứng). */
export const MIN_ATTEMPTS = 3;
/** p < 0.6 (khi đã ≥ MIN_ATTEMPTS lần) → 'can-on' (lỗ hổng). */
export const GAP_P = 0.6;
/** 'vung' cần p ≥ 0.85 … */
export const MASTERED_P = 0.85;
/** … và ≥ 3 câu đúng liên tiếp gần nhất … */
export const MASTERED_STREAK = 3;
/** … và làm ở ≥ 2 ngày khác nhau (… và nếu từng là lỗ hổng: đã qua chặng ôn 3). */
export const MASTERED_DAYS = 2;
/** Kĩ năng nền bị coi là "yếu" (ứng viên gốc rễ) khi 'can-on', hoặc 'dang-hoc' với p < 0.7. */
export const ROOT_WEAK_P = 0.7;
/** Đạt bộ ôn tập khi tỉ lệ đúng ≥ 80% (4/5, 3/4, 2/3 — làm tròn). */
export const PASS_RATIO = 0.8;
/** Khoảng cách ôn lại sau khi đạt chặng 1, 2, 3 (ngày). */
export const REVIEW_INTERVAL_DAYS = [1, 3, 7] as const;
/** Đang trong chặng ôn mà sai liên tiếp từng này câu → quay lại 'can-on' (tái phát). */
export const RELAPSE_WRONG_STREAK = 3;
/** Số câu tối đa / tối thiểu trong một bộ ôn tập. */
export const SET_MAX_ITEMS = 5;
export const SET_MIN_ITEMS = 3;
/** Số bộ ôn tập lỗ hổng mới tối đa mỗi lần (không tính các lần ôn lại theo lịch). */
export const MAX_REMEDIATION_SETS = 3;
/** Dạng câu không chấm — không tính vào thành thạo. */
export const UNGRADED_ITEM_TYPES = ['DRAW', 'RECORD_READ', 'POLL', 'OPEN_RESPONSE'] as const;

export const DAY_MS = 86_400_000;
