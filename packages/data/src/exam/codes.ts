/**
 * Trộn đề thành nhiều mã đề (thuần). docs/PHASE6_EXAM.md §9
 * Cùng một đề gốc (A hoặc B) → 1–10 mã đề cùng nội dung, khác thứ tự câu (trong phần / trong nhóm)
 * và thứ tự đáp án A–D. Kết quả xác định theo `seed` — "Trộn lại" chỉ đổi seed.
 * Mã đề dùng cho bản in / Word; làm trực tuyến vẫn xáo riêng cho từng em (arrangeForStudent).
 */
import type { Exam, ExamCodePaper, ExamCodesConfig, ExamSlot, ExamSortMode, Item, ItemType, Passage } from '@openedu/contracts';
import { renumber } from './arrange';
import { groupSlotsByPassage } from './printdoc';
import { hashString, seededOrder, shuffleOptions } from './shuffle';

export const CODES_MAX = 10;
const OPTION_TYPES: ItemType[] = ['MCQ', 'MCQ_MULTIPLE', 'LISTEN_CHOOSE'];

export function defaultCodesConfig(exam: Pick<Exam, 'id' | 'title'>): ExamCodesConfig {
  return { count: 4, first: 101, base: 'A', shuffle: 'part', shuffleOptions: true, seed: hashString(exam.id || exam.title || 'de') };
}

/** Giới hạn cấu hình về khoảng hợp lệ. */
export function cleanCodesConfig(c: Partial<ExamCodesConfig> | undefined, exam: Pick<Exam, 'id' | 'title'>): ExamCodesConfig {
  const d = defaultCodesConfig(exam);
  const int = (v: unknown, lo: number, hi: number, def: number) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : def);
  return {
    count: int(c?.count, 1, CODES_MAX, d.count),
    first: int(c?.first, 1, 9990, d.first),
    base: c?.base === 'B' ? 'B' : 'A',
    shuffle: c?.shuffle === 'none' || c?.shuffle === 'group' ? c.shuffle : 'part',
    shuffleOptions: c?.shuffleOptions ?? true,
    seed: Number.isFinite(c?.seed) ? (c!.seed as number) >>> 0 : d.seed,
  };
}

export function codeLabels(c: ExamCodesConfig): string[] {
  return Array.from({ length: c.count }, (_, i) => String(c.first + i).padStart(3, '0'));
}

/** Khoá nhóm khi xáo "trong từng nhóm": cùng phần + cùng mức / dạng / mạch tuỳ cách xếp đề. */
function groupKey(s: ExamSlot, sort: ExamSortMode, typeOf: (id: string) => ItemType | undefined): string {
  if (sort === 'level') return `${s.qtype}:${s.level}`;
  if (sort === 'type') return `${s.qtype}:${s.itemId ? typeOf(s.itemId) ?? '' : ''}`;
  if (sort === 'matrix') return `${s.qtype}:${s.rowId}`;
  return s.qtype;
}

/** Cắt danh sách thành các đoạn liền nhau cùng khoá, xáo trong từng đoạn. */
function shuffleRuns(slots: ExamSlot[], key: (s: ExamSlot) => string, seed: number): ExamSlot[] {
  const out: ExamSlot[] = [];
  let run: ExamSlot[] = [];
  let k = '';
  let n = 0;
  const flush = () => {
    if (run.length) out.push(...seededOrder(run, (seed ^ hashString(`${k}#${n++}`)) >>> 0));
    run = [];
  };
  for (const s of slots) {
    const sk = key(s);
    if (sk !== k) { flush(); k = sk; }
    run.push(s);
  }
  flush();
  return out;
}

function optionOrder(item: Item | undefined, seed: number): string[] | null {
  if (!item || !OPTION_TYPES.includes(item.type)) return null;
  const opts = (item.payload as { options: { id: string }[] }).options;
  const sh = (shuffleOptions(item, seed).payload as { options: { id: string }[] }).options.map((o) => o.id);
  return sh.join() === opts.map((o) => o.id).join() ? null : sh;
}

const signature = (p: ExamCodePaper) => `${p.slots.map((s) => s.id).join()}|${Object.entries(p.options).map(([k, v]) => `${k}:${v.join('')}`).join()}`;

/**
 * Sinh các mã đề. Câu thiếu (ô chưa có câu) bị bỏ. Hai mã trùng hệt nhau → thử hạt giống khác (tối đa 12 lần).
 */
/** `passages` (đọc hiểu): sau khi trộn, câu cùng bài đọc vẫn đứng liền nhau. */
export function buildCodes(exam: Pick<Exam, 'paper' | 'setup'>, cfg: ExamCodesConfig, items: Record<string, Item | undefined>, passages?: Passage[]): ExamCodePaper[] {
  const base = exam.paper[cfg.base].filter((s) => s.itemId);
  const sort = exam.setup?.sort ?? 'matrix';
  const typeOf = (id: string) => items[id]?.type;
  const seen = new Set<string>();
  return codeLabels(cfg).map((code) => {
    let best: ExamCodePaper | null = null;
    for (let t = 0; t < 12; t++) {
      const seed = (cfg.seed ^ hashString(`${code}~${t}`)) >>> 0;
      const order = groupSlotsByPassage(cfg.shuffle === 'none' ? base : shuffleRuns(base, cfg.shuffle === 'part' ? (s) => s.qtype : (s) => groupKey(s, sort, typeOf), seed), passages);
      const options: Record<string, string[]> = {};
      if (cfg.shuffleOptions) {
        for (const s of order) {
          const o = optionOrder(items[s.itemId!], seed);
          if (o) options[s.itemId!] = o;
        }
      }
      best = { code, slots: renumber(order), options };
      if (!seen.has(signature(best))) break;
    }
    seen.add(signature(best!));
    return best!;
  });
}

/** Câu hỏi với thứ tự đáp án của một mã đề. */
export function applyOptionOrder(item: Item, order: string[] | undefined): Item {
  if (!order || !OPTION_TYPES.includes(item.type)) return item;
  const opts = (item.payload as { options: { id: string }[] }).options;
  const by = new Map(opts.map((o) => [o.id, o]));
  const next = order.map((id) => by.get(id)).filter((o): o is NonNullable<typeof o> => !!o);
  if (next.length !== opts.length) return item;
  return { ...item, payload: { ...item.payload, options: next } } as Item;
}

/** Bộ câu hỏi (đã đảo đáp án) của một mã đề. */
export function codeItems(p: ExamCodePaper, items: Record<string, Item | undefined>): Record<string, Item> {
  const out: Record<string, Item> = {};
  for (const s of p.slots) {
    const it = s.itemId ? items[s.itemId] : undefined;
    if (it) out[it.id] = applyOptionOrder(it, p.options[it.id]);
  }
  return out;
}

/** Số câu ở đề gốc của từng câu trong mã đề (slotId → số câu gốc). */
export function baseNumbers(exam: Pick<Exam, 'paper'>, base: ExamCodesConfig['base'], passages?: Passage[]): Record<string, number> {
  return Object.fromEntries(groupSlotsByPassage(exam.paper[base], passages).filter((s) => s.itemId).map((s, i) => [s.id, i + 1]));
}
