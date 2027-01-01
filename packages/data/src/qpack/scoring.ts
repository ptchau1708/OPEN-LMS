/**
 * Chấm một lần làm gói câu hỏi (thuần — dùng ở demo; bản Deno giống hệt ở supabase/functions/grade/qpack.ts).
 * Thang 10: mỗi câu có chấm được 10 / (số câu có chấm) điểm, có điểm từng phần (ScoreResult.score 0..1).
 * Câu không chấm (vẽ, ghi âm, bình chọn) không tính vào điểm. Câu chưa làm xong (isComplete = false) là bỏ qua.
 * Câu thầy/cô chấm (Trả lời viết, `manual`): có tính điểm; đã viết → "chờ chấm" (0 điểm tới khi chấm), chưa viết → bỏ trống.
 * Thầy/cô chấm / sửa từng câu: `applyItemGrades` (bản SQL: v2._qpack_rescore).
 */
import { TEACHER_GRADED_TYPES, type AnyResponse, type Item, type QPackItemGrade, type QPackItemResult, type ScoreResult } from '@openedu/contracts';

export const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Câu viết trong một lần làm: mấy câu chờ, mấy câu thầy/cô đã chấm (không tính câu máy chấm mà thầy/cô sửa lại). */
export function writtenCount(items: QPackItemResult[] | undefined): { pending: number; graded: number } {
  const list = items ?? [];
  return { pending: list.filter((r) => r.pending).length, graded: list.filter((r) => r.manual && TEACHER_GRADED_TYPES.includes(r.type)).length };
}

/**
 * Em làm nhiều lần: thầy/cô chấm đủ câu viết của MỘT lần là cả bài đã chấm, các lần khác thôi chờ.
 * Chưa lần nào chấm đủ thì số câu chờ là của lần ít câu chờ nhất (chấm xong lần đó là xong). Bản SQL: v2._qpack_mark (SQL 65).
 */
export function writtenMark(tries: { attemptNo: number; pending?: number; graded?: number }[]): { pending?: number; gradedNo?: number } {
  const ok = tries.filter((t) => t.graded && !t.pending).map((t) => t.attemptNo);
  if (ok.length) return { gradedNo: Math.max(...ok) };
  const wait = tries.map((t) => t.pending ?? 0).filter((n) => n > 0);
  return wait.length ? { pending: Math.min(...wait) } : {};
}

export interface QPackGraded {
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  /** Câu viết chờ thầy/cô chấm. */
  pending: number;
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
  /** Dạng thầy/cô chấm (OPEN_RESPONSE): tính điểm, chờ chấm. */
  manual?: (i: Item) => boolean;
}): QPackGraded {
  const get = (id: string) => (x.items instanceof Map ? x.items.get(id) : x.items[id]);
  const gradedIds = x.itemIds.filter((id) => { const it = get(id); return !!it && !(x.ungraded?.(it) ?? false); });
  const points = gradedIds.length ? 10 / gradedIds.length : 0;
  const out: QPackItemResult[] = [];
  let total = 0;
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let pending = 0;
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
    const isManual = !!it && isGraded && (x.manual?.(it) ?? false);
    const fraction = answered && res.graded ? Math.max(0, Math.min(1, Number(res.score) || 0)) : 0;
    const ok = answered && res.graded && res.correct;
    const earned = isGraded ? r2(fraction * points) : 0;
    if (!answered) skipped++;
    else if (isManual) pending++;
    else if (ok || (!isGraded && answered)) correct++;
    else wrong++;
    total += isGraded ? fraction * points : 0;
    out.push({
      itemId: id, type: it?.type ?? 'MCQ', answered, correct: ok || (!isGraded && answered), fraction, earned, points: isGraded ? r2(points) : 0,
      ...(isManual && answered ? { pending: true } : {}), ...(res.spelling ? { spelling: res.spelling } : {}),
    });
  }
  return { score: r1(total), correct, wrong, skipped, pending, items: out };
}

/** Tỉ lệ điểm hợp lệ khi thầy/cô chấm: làm tròn về bội 0,25 trong 0..1. */
export function cleanGradeFraction(f: number): number {
  if (!Number.isFinite(f)) throw new Error('Điểm câu không hợp lệ.');
  return Math.max(0, Math.min(1, Math.round(f * 4) / 4));
}

/**
 * Thầy/cô chấm câu viết / sửa kết quả máy chấm (giống v2._qpack_rescore). `fraction: null` = về kết quả máy chấm.
 * Tính lại điểm thang 10, số câu đúng / sai / bỏ trống / chờ chấm.
 */
export function applyItemGrades(items: QPackItemResult[], grades: Record<string, QPackItemGrade>, manualTypes: (type: string) => boolean): Omit<QPackGraded, 'items'> & { items: QPackItemResult[] } {
  const next = items.map((r): QPackItemResult => {
    const g = grades[r.itemId];
    if (!g || r.points <= 0) return r;
    const isManualType = manualTypes(r.type);
    const base: QPackItemResult = { itemId: r.itemId, type: r.type, answered: r.answered, correct: r.correct, fraction: r.fraction, earned: r.earned, points: r.points, ...(r.spelling ? { spelling: r.spelling } : {}) };
    const auto = r.autoFraction ?? (isManualType ? 0 : r.fraction);
    if (g.fraction === null) {
      // Về kết quả máy chấm (câu viết thì về "chờ chấm").
      return { ...base, fraction: auto, earned: r2(auto * r.points), correct: !isManualType && auto >= 1, ...(isManualType && r.answered ? { pending: true } : {}) };
    }
    const f = cleanGradeFraction(g.fraction);
    const comment = g.comment?.trim() ? g.comment.trim().slice(0, 1000) : '';
    return { ...base, fraction: f, earned: r2(f * r.points), correct: f >= 1, manual: true, autoFraction: auto, ...(comment ? { comment } : {}) };
  });
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let pending = 0;
  let total = 0;
  for (const r of next) {
    total += r.earned;
    if (!r.answered && !r.manual) skipped++;
    else if (r.pending) pending++;
    else if (r.correct) correct++;
    else wrong++;
  }
  return { score: r1(Math.max(0, Math.min(10, total))), correct, wrong, skipped, pending, items: next };
}

/** Điểm thang 10 hiển thị kiểu Việt Nam: 8,5 · 10 · 7,3. */
export function fmtScore10(n: number): string {
  return String(r1(n)).replace('.', ',');
}
