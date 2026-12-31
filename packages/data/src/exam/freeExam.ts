/**
 * Đề KHÔNG theo ma trận (docs/DE_TU_TEP.md): thầy/cô tự chọn câu, hoặc máy chọn nhanh theo số câu từng mức. THUẦN.
 * Chỉ có một đề (đề A); đề B luôn là bản sao để phần in, mã đề, chấm vẫn chạy như đề theo ma trận.
 */
import { EXAM_LEVELS, SUBJECTS, type Exam, type ExamLevel, type ExamQType, type ExamSlot, type Grade, type Item, type SubjectId, type Tt27TermId } from '@openedu/contracts';
import { renumber } from './arrange';
import { EXAM_EXCLUDED_TYPES, itemLevel, itemQType, rankCandidates, type RankOptions } from './matrix';

/** Một dòng tóm tắt câu hỏi trong danh sách: câu điền khuyết thì kèm phần có chỗ trống, không thì các câu "Viết vào chỗ chấm" trông y hệt nhau. */
export function itemLine(it: Pick<Item, 'type' | 'prompt' | 'payload'>): string {
  const body = it.type === 'FILL_IN_PASSAGE' ? String((it.payload as { passage?: string }).passage ?? '').replace(/\{\{\s*[\w-]+\s*\}\}/g, '……') : '';
  return [it.prompt.text.trim(), body.trim()].filter(Boolean).join(' ');
}

export const FREE_ROWS = [{ id: 'tn', label: 'Trắc nghiệm' }, { id: 'tl', label: 'Tự luận' }];
export const FREE_POINTS: Record<ExamQType, number> = { tn: 0.5, tl: 1 };

export function freeExam(o: { subject: SubjectId; grade: Grade; classId: string; termId?: Tt27TermId; now?: Date; guard?: Exam['guard'] }): Exam {
  const now = o.now ?? new Date();
  const open = new Date(Math.ceil(now.getTime() / 900_000) * 900_000);
  return {
    id: '', title: `Kiểm tra ${SUBJECTS[o.subject]?.name ?? ''} ${o.grade}`, subject: o.subject, grade: o.grade, ...(o.termId ? { termId: o.termId } : {}), classId: o.classId, durationMin: 40,
    openAt: open.toISOString(), closeAt: new Date(open.getTime() + 7 * 86_400_000).toISOString(), resultsPolicy: 'after-release', releasedAt: null, maxAttempts: 1, onlineVariants: 'A', fullscreenPrompt: true,
    ...(o.guard ? { guard: o.guard } : {}), status: 'draft', rows: FREE_ROWS, setup: { sort: 'manual' }, paper: { A: [], B: [] },
  };
}

/** Đề tự chọn câu hoặc tạo từ tệp (đề cũ mất ma trận vẫn có hàng riêng và đề B riêng, không tính). */
export const isFreeExam = (e: Pick<Exam, 'matrixId' | 'rows'>): boolean => !e.matrixId && e.rows.length > 0 && e.rows.every((r) => FREE_ROWS.some((f) => f.id === r.id));

/** Trắc nghiệm trước, tự luận sau (giữ thứ tự trong từng phần), đánh lại số, đề B = đề A. */
export function withSlots(e: Exam, slots: ExamSlot[]): Exam {
  const A = renumber([...slots.filter((s) => s.qtype !== 'tl'), ...slots.filter((s) => s.qtype === 'tl')]);
  return { ...e, onlineVariants: 'A', setup: { ...e.setup, sort: 'manual' }, paper: { A, B: A.map((s) => ({ ...s })) } };
}

const nextNo = (slots: ExamSlot[]): number => Math.max(0, ...slots.map((s) => Number(s.id.match(/\d+$/)?.[0] ?? 0))) + 1;
const rowFor = (e: Exam, q: ExamQType): string => e.rows.find((r) => r.id === q)?.id ?? e.rows[0]?.id ?? q;

/** Thêm câu vào cuối phần của nó. Câu đã có trong đề hoặc dạng không làm bài kiểm tra được thì bỏ qua. */
export function addToExam(e: Exam, items: Pick<Item, 'id' | 'type' | 'payload' | 'difficulty' | 'tags'>[], points?: Partial<Record<ExamQType, number>>): Exam {
  const slots = [...e.paper.A];
  let n = nextNo(slots);
  for (const it of items) {
    const q = itemQType(it);
    if (!q || EXAM_EXCLUDED_TYPES.includes(it.type) || slots.some((s) => s.itemId === it.id)) continue;
    slots.push({ id: `t${n++}`, no: 0, rowId: rowFor(e, q), level: itemLevel(it).level, qtype: q, points: points?.[q] ?? FREE_POINTS[q], itemId: it.id });
  }
  return withSlots(e, slots);
}

/** Chia `total` điểm cho các câu: tự luận nặng gấp đôi trắc nghiệm, mỗi câu bội 0,25, cộng lại đúng bằng `total`. */
export function spreadPoints(slots: ExamSlot[], total: number): ExamSlot[] {
  const units = Math.round(total * 4);
  if (!slots.length || units < slots.length) return slots;
  const w = slots.map((s) => (s.qtype === 'tl' ? 2 : 1));
  const all = w.reduce((a, b) => a + b, 0);
  const u = w.map((x) => Math.max(1, Math.floor((units * x) / all)));
  let left = units - u.reduce((a, b) => a + b, 0);
  // phần lẻ: cộng dần từ câu cuối (tự luận trước); thừa thì bớt ở câu nhiều điểm nhất
  for (let i = u.length - 1; left > 0; i = i > 0 ? i - 1 : u.length - 1) { u[i]!++; left--; }
  while (left < 0) { const i = u.indexOf(Math.max(...u)); u[i]!--; left++; }
  return slots.map((s, i) => ({ ...s, points: u[i]! / 4 }));
}

export type QuickCounts = Record<ExamLevel, Record<ExamQType, number>>;
export const quickTotal = (c: QuickCounts): number => EXAM_LEVELS.reduce((a, l) => a + c[l].tn + c[l].tl, 0);
/** Số câu ngân hàng có cho từng mức, dạng (trừ câu đã có trong đề). */
export function quickAvail(bank: Item[], e: Exam, skills: string[] = []): QuickCounts {
  const out: QuickCounts = { 1: { tn: 0, tl: 0 }, 2: { tn: 0, tl: 0 }, 3: { tn: 0, tl: 0 } };
  for (const it of usable(bank, e, skills)) out[itemLevel(it).level][itemQType(it)!]++;
  return out;
}
const usable = (bank: Item[], e: Exam, skills: string[]): Item[] => bank.filter((it) =>
  it.subject === e.subject && it.grade === e.grade && !!itemQType(it) && !EXAM_EXCLUDED_TYPES.includes(it.type) && !e.paper.A.some((s) => s.itemId === it.id)
  && (!skills.length || (it.skills ?? []).some((s) => skills.includes(s))));

/** Máy chọn nhanh: đủ số câu từng mức, dạng; ưu tiên câu lâu chưa dùng và trải đều các kĩ năng. */
export function quickPick(bank: Item[], e: Exam, counts: QuickCounts, opts: RankOptions, skills: string[] = []): Item[] {
  const pool = usable(bank, e, skills);
  const out: Item[] = [];
  const used = new Map<string, number>();
  for (const l of EXAM_LEVELS) for (const q of ['tn', 'tl'] as const) {
    const list = rankCandidates(pool.filter((it) => itemLevel(it).level === l && itemQType(it) === q), { id: 'nhanh', label: '', skills }, opts);
    for (let k = 0; k < counts[l][q] && list.length; k++) {
      // trong các câu xếp đầu, lấy câu có kĩ năng xuất hiện ít nhất trong đề
      let at = 0;
      let best = Infinity;
      list.slice(0, 40).forEach((it, i) => { const c = Math.min(...(it.skills?.length ? it.skills.map((s) => used.get(s) ?? 0) : [0])); if (c < best) { best = c; at = i; } });
      const [it] = list.splice(at, 1);
      out.push(it!);
      it!.skills?.forEach((s) => used.set(s, (used.get(s) ?? 0) + 1));
    }
  }
  return out;
}
