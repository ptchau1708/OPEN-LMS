/**
 * Chấm một lần làm bài (thuần): mỗi câu điểm từng phần × điểm của ô; quy về thang 10 kiểu KTĐK
 * (TT27: thang 10, không cho điểm thập phân — làm tròn 0,5 lên; thấp nhất 0 điểm).
 * Câu tự luận dài (GV chấm) cộng vào sau (combineEssays); chưa chấm xong thì chưa có điểm thang 10.
 * Demo chấm bằng hàm này; Edge Function `grade` (action exam-finalize) có bản Deno tương đương trong
 * supabase/functions/grade/exam.ts — sửa luật ở đây thì sửa cả bên đó.
 */
import type { AnyResponse, ExamAnswer, ExamAttempt, ExamEssay, ExamEssayGrade, ExamItemResult, ExamSlot, ExamStudentResult, Item, ScoreResult } from '@openedu/contracts';

export type ExamScoreFn = (item: Item, response: AnyResponse | undefined) => ScoreResult;

export interface AttemptScore {
  results: ExamItemResult[];
  score: number;
  maxScore: number;
  score10: number;
  correct: number;
  total: number;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Điểm thang 10: số nguyên 0–10, 0,5 làm tròn lên. */
export function toScore10(score: number, maxScore: number): number {
  if (!(maxScore > 0)) return 0;
  const x = (Math.max(0, score) / maxScore) * 10;
  return Math.min(10, Math.max(0, Math.floor(x + 0.5 + 1e-9)));
}

export interface CombinedScore {
  score: number;
  maxScore: number;
  /** Không có khi còn câu tự luận chưa chấm. */
  score10?: number;
  essayPending: boolean;
  autoScore: number;
  autoMax: number;
}

/** Điểm tối đa phần tự luận dài. */
export function essayMax(essays: ExamEssay[] | undefined): number {
  return r2((essays ?? []).reduce((a, e) => a + (e.points > 0 ? e.points : 0), 0));
}

/** Cộng điểm phần máy chấm với điểm GV chấm các câu tự luận (giới hạn 0..điểm câu). */
export function combineEssays(auto: { score: number; maxScore: number }, essays: ExamEssay[] | undefined, grades: Record<string, ExamEssayGrade> | undefined): CombinedScore {
  const list = essays ?? [];
  let score = auto.score;
  let pending = false;
  for (const e of list) {
    const g = grades?.[e.id];
    if (!g || !Number.isFinite(g.points)) { pending = true; continue; }
    score += Math.min(e.points, Math.max(0, g.points));
  }
  const maxScore = r2(auto.maxScore + essayMax(list));
  score = r2(score);
  return { score, maxScore, essayPending: pending, autoScore: auto.score, autoMax: auto.maxScore, ...(pending ? {} : { score10: toScore10(score, maxScore) }) };
}

/** Điểm phần máy chấm của một bài (từ kết quả từng câu). */
export function autoPart(a: Pick<ExamAttempt, 'results'>): { score: number; maxScore: number } {
  const res = a.results ?? [];
  return { score: r2(res.reduce((x, r) => x + r.earned, 0)), maxScore: r2(res.reduce((x, r) => x + r.points, 0)) };
}

/** Bài làm sau khi cộng phần tự luận (tính lại score / maxScore / score10 / essayPending). */
export function rescoreAttempt<T extends ExamAttempt>(a: T, essays: ExamEssay[] | undefined): T {
  if (a.status !== 'submitted' || !a.results) return a;
  const c = combineEssays(autoPart(a), essays, a.essayGrades);
  const { score10: _old, ...rest } = a;
  void _old;
  return { ...rest, score: c.score, maxScore: c.maxScore, ...(c.score10 !== undefined ? { score10: c.score10 } : {}), essayPending: c.essayPending } as T;
}

export function scoreAttempt(slots: ExamSlot[], items: Record<string, Item | undefined>, answers: Record<string, ExamAnswer | undefined>, score: ExamScoreFn): AttemptScore {
  const results: ExamItemResult[] = [];
  let total = 0;
  let max = 0;
  let correct = 0;
  for (const s of slots) {
    if (!s.itemId) continue;
    const item = items[s.itemId];
    max += s.points;
    const ans = answers[s.itemId];
    let res: ScoreResult = { graded: true, correct: false, score: 0 };
    if (item && ans?.response !== undefined && ans.response !== null) {
      try {
        res = score(item, ans.response);
      } catch {
        res = { graded: true, correct: false, score: 0 };
      }
    }
    const frac = Number.isFinite(res.score) ? Math.min(1, Math.max(0, res.score)) : 0;
    const ok = !!res.graded && !!res.correct;
    const earned = r2(frac * s.points);
    if (ok) correct++;
    total += earned;
    results.push({ itemId: s.itemId, slotId: s.id, correct: ok, score: frac, earned, points: s.points });
  }
  total = r2(total);
  max = r2(max);
  return { results, score: total, maxScore: max, score10: toScore10(total, max), correct, total: results.length };
}

/** Gợi ý mức cho GV từ điểm KTĐK (T ≥ 9, H ≥ 5, còn lại C) — chỉ tham khảo. */
export function levelFromScore10(s: number): 'T' | 'H' | 'C' {
  return s >= 9 ? 'T' : s >= 5 ? 'H' : 'C';
}

/** Kết quả cho HS: chưa công bố thì không có điểm. `order` = id câu theo thứ tự em đã làm. */
export function studentResultView(
  base: { examId: string; title: string; submittedAt?: string | null },
  released: boolean,
  scored: (Pick<AttemptScore, 'results' | 'score' | 'maxScore'> & { score10?: number }) | null,
  order: string[],
  essays?: { list: ExamEssay[]; grades?: Record<string, ExamEssayGrade> },
): ExamStudentResult {
  if (!released || !scored) return { ...base, released: false };
  const by = new Map(scored.results.map((r) => [r.itemId, r]));
  const perQuestion = order.filter((id) => by.has(id)).map((id, i) => ({ no: i + 1, correct: !!by.get(id)?.correct }));
  const auto = { score: r2(scored.results.reduce((x, r) => x + r.earned, 0)), maxScore: r2(scored.results.reduce((x, r) => x + r.points, 0)) };
  const list = essays?.list ?? [];
  const c = list.length ? combineEssays(auto, list, essays?.grades) : null;
  return {
    ...base,
    released: true,
    ...(c ? (c.score10 !== undefined ? { score10: c.score10 } : {}) : scored.score10 !== undefined ? { score10: scored.score10 } : {}),
    score: c ? c.score : scored.score,
    maxScore: c ? c.maxScore : scored.maxScore,
    correct: scored.results.filter((r) => r.correct).length,
    total: scored.results.length,
    perQuestion,
    ...(c ? {
      essayPending: c.essayPending, autoScore: c.autoScore, autoMax: c.autoMax,
      essays: list.map((e, i) => {
        const g = essays?.grades?.[e.id];
        return { id: e.id, no: perQuestion.length + i + 1, points: e.points, ...(g ? { earned: g.points, ...(g.comment ? { comment: g.comment } : {}) } : {}) };
      }),
    } : {}),
  };
}
