/**
 * Chấm một lần làm gói câu hỏi (thuần — dùng ở demo; bản Deno giống hệt ở supabase/functions/grade/qpack.ts).
 * Thang 10: mỗi câu có chấm được 10 / (số câu có chấm) điểm, có điểm từng phần (ScoreResult.score 0..1).
 * Câu không chấm (vẽ, ghi âm, bình chọn) không tính vào điểm. Câu chưa làm xong (isComplete = false) là bỏ qua.
 */
import type { AnyResponse, Item, QPackItemResult, ScoreResult } from '@openedu/contracts';

export const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

export interface QPackGraded {
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  items: QPackItemResult[];
}

export function qpackGrade(x: {
  itemIds: string[];
  items: Map<string, Item> | Record<string, Item>;
  answers: Record<string, { response: AnyResponse | null | undefined } | undefined>;
  score: (i: Item, r: AnyResponse | undefined) => ScoreResult;
  isComplete: (i: Item, r: AnyResponse | undefined) => boolean;
  /** Dạng không chấm (DRAW, RECORD_READ, POLL). */
  ungraded?: (i: Item) => boolean;
}): QPackGraded {
  const get = (id: string) => (x.items instanceof Map ? x.items.get(id) : x.items[id]);
  const gradedIds = x.itemIds.filter((id) => { const it = get(id); return !!it && !(x.ungraded?.(it) ?? false); });
  const points = gradedIds.length ? 10 / gradedIds.length : 0;
  const out: QPackItemResult[] = [];
  let total = 0;
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  for (const id of x.itemIds) {
    const it = get(id);
    const resp = x.answers[id]?.response ?? undefined;
    let answered = false;
    let res: ScoreResult = { graded: false, correct: false, score: 0 };
    if (it && resp !== undefined) {
      try { answered = x.isComplete(it, resp); } catch { answered = true; }
      if (answered) {
        try { res = x.score(it, resp); } catch { res = { graded: true, correct: false, score: 0 }; }
      }
    }
    const isGraded = !!it && gradedIds.includes(id);
    const fraction = answered && res.graded ? Math.max(0, Math.min(1, Number(res.score) || 0)) : 0;
    const ok = answered && res.graded && res.correct;
    const earned = isGraded ? r2(fraction * points) : 0;
    if (!answered) skipped++;
    else if (ok || (!isGraded && answered)) correct++;
    else wrong++;
    total += isGraded ? fraction * points : 0;
    out.push({ itemId: id, type: it?.type ?? 'MCQ', answered, correct: ok || (!isGraded && answered), fraction, earned, points: isGraded ? r2(points) : 0 });
  }
  return { score: r1(total), correct, wrong, skipped, items: out };
}

/** Điểm thang 10 hiển thị kiểu Việt Nam: 8,5 · 10 · 7,3. */
export function fmtScore10(n: number): string {
  return String(r1(n)).replace('.', ',');
}
