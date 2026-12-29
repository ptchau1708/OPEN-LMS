/**
 * Lần làm gói câu hỏi, bài đọc, bài ôn thi → nhật ký học tập (thuần, dùng ở bản demo).
 * Bản SQL giống hệt: v2._practice_log (SQL 53). Sửa một nơi thì sửa cả hai.
 * Mỗi câu em đã trả lời và đã có điểm: một dòng 'answered'; cả lần làm: một dòng 'completed'. Không cộng sao.
 */
import type { LearningEvent, SpellingResult } from '@openedu/contracts';

export interface PracticeRow {
  itemId: string;
  answered: boolean;
  correct: boolean;
  earned: number;
  points: number;
  fraction?: number;
  pending?: boolean;
  ms?: number;
  spelling?: SpellingResult;
}

export const practiceKey = (kind: 'qpack' | 'onthi', attemptId: string) => `${kind === 'qpack' ? 'qp' : 'ot'}:${attemptId}:`;

const r2 = (x: number) => Math.round(x * 100) / 100;

export function practiceLog(x: {
  kind: 'qpack' | 'onthi';
  attemptId: string;
  userId: string;
  /** Id gói hoặc id bài luyện. */
  objectId: string;
  assignmentId?: string;
  at: string;
  durationMs?: number;
  /** 0..1 */
  score: number;
  items: PracticeRow[];
  notes?: (itemId: string, correct: boolean) => { skills: string[]; misconceptions: string[] };
}): LearningEvent[] {
  const key = practiceKey(x.kind, x.attemptId);
  const base = { userId: x.userId, at: x.at, ...(x.assignmentId ? { assignmentId: x.assignmentId } : {}) };
  const rows = x.items.filter((r) => r.answered && !r.pending && r.points > 0).map((r): LearningEvent => {
    const n = x.notes?.(r.itemId, r.correct);
    return {
      ...base, id: `${key}${r.itemId}`, verb: 'answered', objectType: 'item', objectId: r.itemId,
      result: {
        graded: true, correct: r.correct, score: r2(Math.max(0, Math.min(1, r.fraction ?? r.earned / r.points))), source: x.kind,
        ...(r.ms ? { durationMs: r.ms } : {}), ...(n?.skills.length ? { skills: n.skills } : {}), ...(n?.misconceptions.length ? { misconceptions: n.misconceptions } : {}),
      },
    };
  });
  return [...rows, {
    ...base, id: `${key}xong`, verb: 'completed', objectType: x.kind, objectId: x.objectId,
    result: { score: r2(Math.max(0, Math.min(1, x.score || 0))), ...(x.durationMs ? { durationMs: x.durationMs } : {}) },
  }];
}
