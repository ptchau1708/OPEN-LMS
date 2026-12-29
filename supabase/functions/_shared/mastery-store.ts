/**
 * Tính lại & lưu v2.skill_mastery cho một HS (dùng chung Edge Function `grade` và `ai-grade`).
 * Đọc learning_events: câu hỏi ('item'), bộ ôn ('remediation'), bài làm đã duyệt ('work', weight = số câu tương đương).
 */
import { SKILL_BY_CODE, type LearningEvent, type SkillMastery } from './scoring/contracts.ts';
import { computeMastery, masteryToRow } from './mastery/index.ts';
import { fromPgError, type AdminClient } from './supabase.ts';

/** Ngày lấy sự kiện để tính lại mức thành thạo (trọng số độ mới bán rã 10 ngày → 180 ngày là đủ). */
const MASTERY_WINDOW_DAYS = 180;
/** Tối đa bao nhiêu sự kiện gần nhất. PostgREST trả tối đa 1000 dòng mỗi lần nên phải đọc theo trang, MỚI NHẤT trước. */
const MASTERY_MAX_EVENTS = 5000;
const PAGE = 1000;

/**
 * Mã kĩ năng hợp lệ: có trong danh mục gốc, hoặc là kĩ năng thầy/cô tự thêm (có trong v2.skills — danh mục mở, SQL 19).
 */
export async function knownSkillCodes(admin: AdminClient, skills: string[]): Promise<string[]> {
  const uniq = [...new Set(skills)].filter((c) => typeof c === 'string' && c.length <= 80);
  const unknown = uniq.filter((c) => !SKILL_BY_CODE[c]);
  if (!unknown.length) return uniq;
  const { data, error } = await admin.from('skills').select('code').in('code', unknown.slice(0, 200));
  if (error) return uniq.filter((c) => SKILL_BY_CODE[c]);
  const found = new Set(((data ?? []) as { code: string }[]).map((r) => r.code));
  return uniq.filter((c) => SKILL_BY_CODE[c] || found.has(c));
}

/** Nộp gói câu hỏi, bài ôn thi: tính lại mức thành thạo các kĩ năng có trong bài (lỗi thì em vẫn nộp được bài). */
export async function refreshForItems(admin: AdminClient, userId: string, itemIds: string[]): Promise<void> {
  try {
    const t = await admin.from('item_skills').select('skill_code').in('item_id', itemIds);
    if (t.error) throw t.error;
    const skills = [...new Set(((t.data ?? []) as { skill_code: string }[]).map((x) => x.skill_code))];
    if (skills.length) await refreshMastery(admin, userId, skills);
  } catch (err) {
    console.warn('practice mastery update failed', userId, err);
  }
}

/** Tính lại và lưu skill_mastery cho `skills` của HS. */
export async function refreshMastery(admin: AdminClient, userId: string, skills: string[]): Promise<SkillMastery[]> {
  const codes = await knownSkillCodes(admin, skills);
  if (!codes.length) return [];
  const since = new Date(Date.now() - MASTERY_WINDOW_DAYS * 86_400_000).toISOString();
  const rows: Record<string, unknown>[] = [];
  const query = () => admin
    .from('learning_events')
    .select('id, verb, object_type, object_id, at, correct:result->correct, score:result->score, weight:result->weight, skills:result->skills, misconceptions:result->misconceptions')
    .eq('user_id', userId)
    .in('verb', ['answered', 'completed'])
    .in('object_type', ['item', 'arena', 'remediation', 'work', 'exam', 'external'])
    .gte('at', since)
    .order('at', { ascending: false })
    .order('id', { ascending: false });
  for (let from = 0; from < MASTERY_MAX_EVENTS; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) throw fromPgError(error);
    rows.push(...((data ?? []) as Record<string, unknown>[]));
    if ((data ?? []).length < PAGE) break;
  }
  // Tính theo thứ tự thời gian: cũ → mới.
  const events: LearningEvent[] = rows.reverse().map((r) => ({
    id: String(r.id),
    userId,
    verb: r.verb as LearningEvent['verb'],
    objectType: r.object_type as LearningEvent['objectType'],
    objectId: String(r.object_id),
    at: String(r.at),
    result: {
      correct: r.correct === true,
      ...(typeof r.score === 'number' ? { score: r.score } : {}),
      ...(typeof r.weight === 'number' ? { weight: r.weight } : {}),
      skills: Array.isArray(r.skills) ? (r.skills as string[]) : [],
      misconceptions: Array.isArray(r.misconceptions) ? (r.misconceptions as string[]) : [],
    },
  }));
  const list = computeMastery(userId, events, undefined, { onlySkills: codes });
  if (list.length) {
    const now = new Date().toISOString();
    const up = await admin.from('skill_mastery').upsert(list.map((m) => masteryToRow(m, now)), { onConflict: 'user_id,skill_code' });
    if (up.error) throw fromPgError(up.error);
  }
  return list;
}

