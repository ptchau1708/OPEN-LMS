/**
 * Edge Function `grade` — action 'qpack-finalize': chấm và nộp một lần làm gói câu hỏi được giao (docs/GOI_CAU_HOI.md).
 *
 * Vào: { action: 'qpack-finalize', attemptId }
 *   - HS chủ bài: nộp bài. Thầy/cô / quản trị: chỉ nộp hộ bài đã QUÁ GIỜ (hết giờ + 30 giây).
 * Làm: đọc lần làm + câu trả lời + đáp án bằng service role, chấm bằng scoreItem / isComplete (cùng mã với trình duyệt),
 *   quy ra thang 10 bằng qpackGrade (bản Deno của packages/data/src/qpack/scoring.ts — giữ hai bản giống nhau),
 *   ghi v2.qpack_record_results. Không cộng sao. Nhật ký học tập do trigger của SQL 53 ghi; ở đây tính lại mức thành thạo.
 * Ra: như v2.qpack_result của chính em (đáp án + lời giải chỉ có khi cài đặt bài giao cho xem).
 */
import { isComplete, scoreItem } from '../_shared/scoring/scoring.ts';
import { withSpelling } from '../_shared/scoring/shared/spelling.ts';
import type { AnyResponse, Item, ScoreResult, SpellingMode, SpellingResult } from '../_shared/scoring/contracts.ts';
import { HttpError, requireString } from '../_shared/http.ts';
import { refreshForItems } from '../_shared/mastery-store.ts';
import { fromPgError, isStaff, type AdminClient, type Caller } from '../_shared/supabase.ts';

type Row = Record<string, unknown>;
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
/** Dạng không chấm: không tính vào điểm, làm rồi coi như "đúng". */
const UNGRADED = new Set(['DRAW', 'RECORD_READ', 'POLL']);
/** Dạng thầy/cô chấm (Trả lời viết): có tính điểm, đã viết → chờ chấm. */
const MANUAL = new Set(['OPEN_RESPONSE']);

export interface QPackItemResult {
  itemId: string;
  type: string;
  answered: boolean;
  correct: boolean;
  fraction: number;
  earned: number;
  points: number;
  pending?: boolean;
  spelling?: SpellingResult;
}

/** Giống hệt packages/data/src/qpack/scoring.ts › qpackGrade. */
export function qpackGrade(x: {
  itemIds: string[];
  items: Map<string, Item>;
  answers: Map<string, AnyResponse | undefined>;
  score: (i: Item, r: AnyResponse) => ScoreResult;
  isComplete: (i: Item, r: AnyResponse) => boolean;
}): { score: number; correct: number; wrong: number; skipped: number; pending: number; items: QPackItemResult[] } {
  const gradedIds = x.itemIds.filter((id) => { const it = x.items.get(id); return !!it && !UNGRADED.has(String(it.type)); });
  const points = gradedIds.length ? 10 / gradedIds.length : 0;
  const out: QPackItemResult[] = [];
  let total = 0;
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let pending = 0;
  for (const id of x.itemIds) {
    const it = x.items.get(id);
    const resp = x.answers.get(id);
    let answered = false;
    let res: ScoreResult = { graded: false, correct: false, score: 0 };
    if (it && resp !== undefined) {
      try { answered = x.isComplete(it, resp); } catch { answered = true; }
      if (answered) {
        try { res = x.score(it, resp); } catch (err) { console.warn('qpack score error', id, err); res = { graded: true, correct: false, score: 0 }; }
      }
    }
    const isGraded = !!it && gradedIds.includes(id);
    const isManual = !!it && isGraded && MANUAL.has(String(it.type));
    const fraction = answered && res.graded ? Math.max(0, Math.min(1, Number(res.score) || 0)) : 0;
    const ok = answered && !!res.graded && !!res.correct;
    const earned = isGraded ? r2(fraction * points) : 0;
    if (!answered) skipped++;
    else if (isManual) pending++;
    else if (ok || (!isGraded && answered)) correct++;
    else wrong++;
    total += isGraded ? fraction * points : 0;
    out.push({
      itemId: id, type: it ? String(it.type) : 'MCQ', answered, correct: ok || (!isGraded && answered), fraction, earned, points: isGraded ? r2(points) : 0,
      ...(isManual && answered ? { pending: true } : {}), ...(res.spelling ? { spelling: res.spelling } : {}),
    });
  }
  return { score: r1(total), correct, wrong, skipped, pending, items: out };
}

export async function handleQPackFinalize(admin: AdminClient, caller: Caller, body: Row): Promise<unknown> {
  const attemptId = requireString(body.attemptId, 'attemptId', 64);
  const at = await admin.from('qpack_attempts').select('*').eq('id', attemptId).maybeSingle();
  if (at.error) throw fromPgError(at.error);
  const a = at.data as Row | null;
  if (!a) throw new HttpError(404, 'Không tìm thấy bài làm.', 'not_found');

  const overdue = a.deadline_at ? Date.parse(String(a.deadline_at)) + 30_000 < Date.now() : false;
  if (a.student_id !== caller.id) {
    if (!isStaff(caller)) throw new HttpError(403, 'Em chỉ nộp được bài của mình.', 'forbidden');
    if (!overdue) throw new HttpError(409, 'Bài của em này chưa hết giờ.', 'conflict');
  }

  if (a.status === 'in-progress') {
    const ids = ((a.item_ids ?? []) as unknown[]).filter((x): x is string => typeof x === 'string');
    const [items, keys, answers, asg] = await Promise.all([
      admin.from('items').select('id, type, grade, subject, prompt, payload, tags').in('id', ids),
      admin.from('item_keys').select('item_id, key').in('item_id', ids),
      admin.from('qpack_answers').select('item_id, response').eq('attempt_id', attemptId),
      admin.from('assignments').select('settings').eq('id', a.assignment_id).maybeSingle(),
    ]);
    for (const r of [items, keys, answers, asg]) if (r.error) throw fromPgError(r.error);
    const keyOf = new Map(((keys.data ?? []) as Row[]).map((k) => [String(k.item_id), k.key]));
    const itemOf = new Map(((items.data ?? []) as Row[]).map((r) => [String(r.id), { ...r, key: keyOf.get(String(r.id)) } as unknown as Item]));
    const ansOf = new Map<string, AnyResponse | undefined>(((answers.data ?? []) as Row[]).map((r) => [
      String(r.item_id), r.response === null || r.response === undefined ? undefined : (r.response as AnyResponse),
    ]));
    const spelling = (((asg.data as Row | null)?.settings as Row | null)?.spelling ?? null) as SpellingMode | null;
    const g = qpackGrade({ itemIds: ids, items: itemOf, answers: ansOf, score: (i, r) => scoreItem(withSpelling(i, spelling), r), isComplete });
    const rec = await admin.rpc('qpack_record_results', {
      p_attempt: attemptId, p_results: g.items, p_score: g.score, p_correct: g.correct, p_wrong: g.wrong, p_skipped: g.skipped,
    });
    if (rec.error) throw fromPgError(rec.error);
    await refreshForItems(admin, String(a.student_id), ids);
    return rec.data;
  }
  // Đã nộp: qpack_record_results không ghi lại, chỉ trả kết quả cũ.
  const rec = await admin.rpc('qpack_record_results', { p_attempt: attemptId, p_results: [], p_score: 0, p_correct: 0, p_wrong: 0, p_skipped: 0 });
  if (rec.error) throw fromPgError(rec.error);
  return rec.data;
}
