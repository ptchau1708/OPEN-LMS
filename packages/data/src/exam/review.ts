/**
 * Bài làm của một em ở một đề (docs/PHASE6_EXAM.md §12) — THUẦN, có kiểm thử: ghép đề, câu trả lời, điểm máy chấm, điểm thầy/cô chấm
 * thành từng dòng để hiện. Điểm lấy từ kết quả đã lưu lúc nộp, không chấm lại.
 */
import { orderByPassage, type AnyResponse, type Exam, type ExamAttempt, type ExamEssay, type ExamEssayAnswer, type ExamEssayGrade, type ExamLevel, type ExamQType, type Item, type Passage } from '@openedu/contracts';
import { describeKey, describeResponse } from '../hint/hint';
import { blankKeys } from './printdoc';
import { autoPart, essayMax } from './scoring';
import { arrangeIds } from './shuffle';

/** da-lam: em đang làm, chưa nộp nên chưa có điểm. */
export type ExamWorkState = 'dung' | 'mot-phan' | 'sai' | 'bo-trong' | 'da-lam';
export const EXAM_WORK_LABEL: Record<ExamWorkState, string> = { dung: 'Đúng', 'mot-phan': 'Đúng một phần', sai: 'Sai', 'bo-trong': 'Bỏ trống', 'da-lam': 'Đã trả lời' };

export interface ExamWorkRow {
  slotId: string;
  /** Số câu trên đề gốc (máy em xáo thứ tự nên số câu em thấy có thể khác). */
  no: number;
  itemId: string;
  rowLabel: string;
  level: ExamLevel;
  qtype: ExamQType;
  points: number;
  earned?: number;
  /** 0..1 */
  score?: number;
  state: ExamWorkState;
  response?: AnyResponse;
  ms: number;
  flagged: boolean;
}
/** nop: đã nộp, chờ chấm; khong-nop: em không làm câu này, thầy/cô chưa cho điểm. */
export type ExamEssayState = 'da-cham' | 'cho-cham' | 'khong-nop' | 'dang-lam';
export interface ExamWorkEssay {
  essay: ExamEssay;
  no: number;
  answer?: ExamEssayAnswer;
  grade?: ExamEssayGrade;
  state: ExamEssayState;
}
export interface ExamWork {
  rows: ExamWorkRow[];
  essays: ExamWorkEssay[];
  count: Record<ExamWorkState, number>;
  auto: { score: number; max: number };
  essay: { score: number; max: number; pending: number };
  /** Thời gian từ lúc bắt đầu tới lúc nộp (ms). */
  usedMs?: number;
}

/** Câu trả lời rỗng: chưa chọn, chưa gõ, chưa nối gì. */
export function blankResponse(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return !v.trim();
  if (Array.isArray(v)) return v.every(blankResponse);
  if (typeof v === 'object') return Object.values(v).every(blankResponse);
  return false;
}

/** Câu nên xem lại: chưa được trọn điểm, hoặc tự luận chưa chấm / chưa trọn điểm. */
export const workNeedsLook = (r: ExamWorkRow): boolean => r.state !== 'dung' && r.state !== 'da-lam';
export const essayNeedsLook = (e: ExamWorkEssay): boolean => e.state !== 'da-cham' || (e.grade?.points ?? 0) < e.essay.points;

/** Số câu em thấy trên máy (câu đã xáo theo em, câu cùng bài đọc đứng liền nhau). */
export function seenNumbers(rows: Pick<ExamWorkRow, 'itemId' | 'qtype'>[], seed: number, passages: Passage[] = []): Record<string, number> {
  const order = orderByPassage(arrangeIds(rows.map((r) => ({ id: r.itemId, qtype: r.qtype })), seed), passages);
  return Object.fromEntries(order.map((id, i) => [id, i + 1]));
}

const tf = (v: boolean | undefined) => (v === true ? 'Đúng' : v === false ? 'Sai' : 'bỏ trống');
/** Câu trả lời của em thành một dòng chữ. Rỗng khi em bỏ trống. */
export function workAnswerText(item: Item, response: AnyResponse | undefined): string {
  if (blankResponse(response)) return '';
  const r = response as { blanks?: Record<string, string>; picks?: Record<string, boolean> };
  if (item.type === 'FILL_IN_PASSAGE' || item.type === 'INLINE_DROPDOWN') {
    const ids = [...item.payload.passage.matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)].map((m) => m[1]!);
    return blankKeys(item.payload.passage, ids.map((id) => {
      const v = String(r.blanks?.[id] ?? '').trim();
      return [id, (item.type === 'INLINE_DROPDOWN' ? item.payload.dropdowns[id]?.find((c) => c.id === v)?.text : v) || v || '(bỏ trống)'];
    }));
  }
  if (item.type === 'TRUE_FALSE_MULTI') return item.payload.statements.map((s, i) => `${'abcdefgh'[i] ?? i + 1}) ${tf(r.picks?.[s.id])}`).join(', ');
  const t = describeResponse(item, response);
  return item.type === 'SHORT_ANSWER' && t && item.payload.unit && !t.endsWith(item.payload.unit) ? `${t} ${item.payload.unit}` : t;
}
/** Đáp án, cùng cách viết với workAnswerText. */
export function workKeyText(item: Item): string {
  if (!item.key) return '';
  if (item.type === 'FILL_IN_PASSAGE') return blankKeys(item.payload.passage, Object.entries(item.key.blanks).map(([b, v]) => [b, v.join(' hoặc ')]));
  if (item.type === 'INLINE_DROPDOWN') {
    const dd = item.payload.dropdowns;
    return blankKeys(item.payload.passage, Object.entries(item.key.blanks).map(([b, v]) => [b, dd[b]?.find((c) => c.id === v)?.text || v]));
  }
  if (item.type === 'TRUE_FALSE_MULTI') { const k = item.key.truth; return item.payload.statements.map((s, i) => `${'abcdefgh'[i] ?? i + 1}) ${tf(k[s.id])}`).join(', '); }
  const t = describeKey(item);
  return item.type === 'SHORT_ANSWER' && t && item.payload.unit && !t.endsWith(item.payload.unit) ? `${t} ${item.payload.unit}` : t;
}

export function examWork(exam: Pick<Exam, 'paper' | 'rows' | 'essays'>, a: ExamAttempt): ExamWork {
  const done = a.status === 'submitted';
  const label = new Map(exam.rows.map((r) => [r.id, r.label]));
  const results = new Map((a.results ?? []).map((r) => [r.slotId, r]));
  const rows: ExamWorkRow[] = [];
  for (const s of exam.paper[a.variant]) {
    const res = results.get(s.id);
    // Đề sửa sau khi em nộp: câu em đã làm là câu ghi trong kết quả.
    const itemId = res?.itemId ?? s.itemId;
    if (!itemId) continue;
    const ans = a.answers[itemId];
    const blank = !ans || blankResponse(ans.response);
    rows.push({
      slotId: s.id, no: s.no, itemId, rowLabel: label.get(s.rowId) ?? '', level: s.level, qtype: s.qtype, points: res?.points ?? s.points,
      ...(done && res ? { earned: res.earned, score: res.score } : {}),
      state: blank && !res?.score ? 'bo-trong' : !done || !res ? 'da-lam' : res.correct ? 'dung' : res.score > 0 ? 'mot-phan' : 'sai',
      ...(blank ? {} : { response: ans!.response }), ms: ans?.ms ?? 0, flagged: !!ans?.flagged,
    });
  }
  rows.sort((x, y) => x.no - y.no);
  const last = rows.reduce((m, r) => Math.max(m, r.no), 0);
  const essays = (exam.essays ?? []).map((essay, i): ExamWorkEssay => {
    const answer = a.essayAnswers?.[essay.id], grade = a.essayGrades?.[essay.id];
    const wrote = !!answer?.text?.trim() || !!answer?.files.length;
    return { essay, no: last + i + 1, ...(answer ? { answer } : {}), ...(grade ? { grade } : {}), state: grade ? 'da-cham' : !done ? 'dang-lam' : wrote ? 'cho-cham' : 'khong-nop' };
  });
  const count: ExamWork['count'] = { dung: 0, 'mot-phan': 0, sai: 0, 'bo-trong': 0, 'da-lam': 0 };
  for (const r of rows) count[r.state]++;
  const auto = autoPart(a);
  return {
    rows, essays, count, auto: { score: auto.score, max: auto.maxScore || rows.reduce((x, r) => x + r.points, 0) },
    essay: { score: Math.round(essays.reduce((x, e) => x + (e.grade?.points ?? 0), 0) * 100) / 100, max: essayMax(exam.essays), pending: done ? essays.filter((e) => !e.grade).length : 0 },
    ...(a.submittedAt ? { usedMs: Math.max(0, Date.parse(a.submittedAt) - Date.parse(a.startedAt)) } : {}),
  };
}
