/**
 * Sắp thứ tự câu trong đề + tìm câu thay thế trong ngân hàng (thuần). docs/PHASE6_EXAM.md §8
 * Đề luôn chia 2 phần: trắc nghiệm (TN) trước, tự luận ngắn (TL) sau; câu tự luận dài (GV chấm) ở cuối.
 */
import { EXAM_LEVELS, type ExamPaper, type ExamSlot, type ExamSortMode, type ExamVariant, type Item, type ItemType, type MatrixRow } from '@openedu/contracts';
import { itemLevel, itemQType, rankCandidates } from './matrix';
import { seededOrder } from './shuffle';

/** Thứ tự dạng câu khi xếp "theo dạng câu hỏi". */
export const EXAM_TYPE_ORDER: ItemType[] = [
  'MCQ', 'LISTEN_CHOOSE', 'MCQ_MULTIPLE', 'TRUE_FALSE_MULTI', 'INLINE_DROPDOWN', 'MATCHING', 'WORD_CLASSIFY', 'DRAG_DROP',
  'ORDERING', 'SENTENCE_SCRAMBLE', 'HOTSPOT', 'MATH_MANIPULATIVE', 'FILL_IN_PASSAGE', 'SHORT_ANSWER',
];

/** Tên nhóm dạng câu (tiêu đề nhỏ trên đề in khi xếp theo dạng). */
export const EXAM_TYPE_GROUP: Partial<Record<ItemType, string>> = {
  MCQ: 'Khoanh vào chữ đặt trước câu trả lời đúng', LISTEN_CHOOSE: 'Khoanh vào chữ đặt trước câu trả lời đúng',
  MCQ_MULTIPLE: 'Chọn các đáp án đúng', TRUE_FALSE_MULTI: 'Đúng ghi Đ, sai ghi S', INLINE_DROPDOWN: 'Chọn từ thích hợp',
  MATCHING: 'Nối cho phù hợp', WORD_CLASSIFY: 'Xếp vào nhóm', DRAG_DROP: 'Xếp vào chỗ thích hợp',
  ORDERING: 'Sắp xếp theo thứ tự', SENTENCE_SCRAMBLE: 'Sắp xếp thành câu', FILL_IN_PASSAGE: 'Điền vào chỗ trống', SHORT_ANSWER: 'Viết câu trả lời',
};

const part = (s: ExamSlot) => (s.qtype === 'tl' ? 1 : 0);
export const renumber = (list: ExamSlot[]): ExamSlot[] => list.map((s, i) => (s.no === i + 1 ? s : { ...s, no: i + 1 }));

/**
 * Xếp lại câu của một đề. `typeOf` cho biết dạng câu (cần khi xếp theo dạng).
 * 'manual' giữ nguyên thứ tự GV đã sắp (chỉ đánh lại số). Sắp ổn định: cùng khoá thì giữ thứ tự cũ.
 */
export function orderSlots(slots: ExamSlot[], rows: { id: string }[], mode: ExamSortMode, typeOf?: (itemId: string) => ItemType | undefined): ExamSlot[] {
  if (mode === 'manual') return renumber(slots);
  const rowIdx = new Map(rows.map((r, i) => [r.id, i]));
  const r = (s: ExamSlot) => rowIdx.get(s.rowId) ?? 99;
  const lv = (s: ExamSlot) => EXAM_LEVELS.indexOf(s.level);
  const ty = (s: ExamSlot) => { const t = s.itemId ? typeOf?.(s.itemId) : undefined; const i = t ? EXAM_TYPE_ORDER.indexOf(t) : -1; return i < 0 ? 99 : i; };
  const key: Record<Exclude<ExamSortMode, 'manual'>, (s: ExamSlot) => number[]> = {
    matrix: (s) => [part(s), r(s), lv(s)],
    level: (s) => [part(s), lv(s), r(s)],
    type: (s) => [part(s), ty(s), lv(s), r(s)],
  };
  const k = key[mode];
  const decorated = slots.map((s, i) => ({ s, i, k: k(s) }));
  decorated.sort((a, b) => {
    for (let j = 0; j < a.k.length; j++) if (a.k[j] !== b.k[j]) return a.k[j]! - b.k[j]!;
    return a.i - b.i;
  });
  return renumber(decorated.map((d) => d.s));
}

export function orderPaper(paper: ExamPaper, rows: { id: string }[], mode: ExamSortMode, typeOf?: (itemId: string) => ItemType | undefined): ExamPaper {
  return { A: orderSlots(paper.A, rows, mode, typeOf), B: orderSlots(paper.B, rows, mode, typeOf) };
}

/** Đưa một câu lên / xuống 1 bậc trong cùng phần (TN / TL). Trả về đề cũ nếu không đổi được. */
export function moveSlot(paper: ExamPaper, variant: ExamVariant, slotId: string, dir: -1 | 1): ExamPaper {
  const list = paper[variant].slice();
  const i = list.findIndex((s) => s.id === slotId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length || part(list[i]!) !== part(list[j]!)) return paper;
  [list[i], list[j]] = [list[j]!, list[i]!];
  return { ...paper, [variant]: renumber(list) };
}

export interface SwapFilter {
  /** Cùng mức (mặc định bật). */
  sameLevel: boolean;
  /** Cùng mạch nội dung (kĩ năng thuộc hàng ma trận). */
  sameRow: boolean;
  /** Có chung ít nhất một kĩ năng với câu đang ở ô. */
  sameSkill: boolean;
  /** Tìm trong đề bài / mã câu. */
  q?: string;
}

export const SWAP_DEFAULT: SwapFilter = { sameLevel: true, sameRow: true, sameSkill: false };

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/**
 * Câu thay thế cho một ô: cùng môn, lớp, dạng TN/TL (bắt buộc để giữ cấu trúc chấm), rồi lọc theo
 * mức / mạch / kĩ năng GV chọn. Bỏ câu đã có trong đề (`exclude`). Xếp: chưa dùng gần đây, khớp kĩ năng chính.
 */
export function swapCandidates(
  bank: Item[],
  exam: { subject: string; grade: number },
  slot: Pick<ExamSlot, 'rowId' | 'level' | 'qtype'>,
  row: Pick<MatrixRow, 'id' | 'skills'> | undefined,
  current: Item | undefined,
  f: SwapFilter,
  exclude: string[],
  recent?: Record<string, number>,
): Item[] {
  const ex = new Set(exclude);
  const curSkills = new Set(current?.skills ?? []);
  const q = f.q?.trim() ? fold(f.q.trim()) : '';
  const list = bank.filter((it) => {
    if (ex.has(it.id) || it.subject !== exam.subject || it.grade !== exam.grade) return false;
    if (itemQType(it) !== slot.qtype) return false;
    if (f.sameLevel && itemLevel(it).level !== slot.level) return false;
    if (f.sameRow && row && !(it.skills ?? []).some((s) => row.skills.includes(s))) return false;
    if (f.sameSkill && curSkills.size && !(it.skills ?? []).some((s) => curSkills.has(s))) return false;
    if (q && !fold(`${it.prompt.text} ${it.id} ${(it.skills ?? []).join(' ')}`).includes(q)) return false;
    return true;
  });
  if (row) return rankCandidates(list, { ...row, label: '' } as MatrixRow, { seed: 7, recent });
  return seededOrder(list, 7);
}
