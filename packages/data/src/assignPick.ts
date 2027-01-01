/**
 * Bộ lọc khi chọn nội dung để giao (/giao-bai/moi) — THUẦN, có kiểm thử. docs/THONG_KE_KIEM_TRA.md §5
 * Lọc theo khối, môn, mạch, học kì, đã giao hay chưa, của ai, dài ngắn; xếp "Gợi ý" theo việc lớp đang cần kèm lí do để thầy/cô hiểu vì sao.
 */
import { SKILL_BY_CODE, type ClassHeatmap, type Grade, type SubjectId } from '@openedu/contracts';
import { givenMatches } from './givenList';

export interface PickTarget {
  id: string;
  title: string;
  subject?: SubjectId;
  grade?: Grade;
  topics: string[];
  /** Số câu hoặc số trang. */
  count?: number;
  /** Của thầy/cô đang xem. */
  mine: boolean;
  updatedAt?: string;
  /** Chữ thêm để tìm (ghi chú, tên môn). */
  words?: string;
}
export type PickSize = 'ngan' | 'vua' | 'dai';
export const PICK_SIZE_LABEL: Record<PickSize, string> = { ngan: 'Ngắn, tới 10', vua: 'Vừa, 11–20', dai: 'Dài, trên 20' };
export interface PickFilter {
  q?: string;
  grade?: Grade | '';
  subject?: SubjectId | '';
  topic?: string;
  hk?: '1' | '2' | '';
  given?: 'chua' | 'roi' | '';
  who?: 'minh' | 'chia-se' | '';
  size?: PickSize | '';
}
export type PickSort = 'goi-y' | 'moi' | 'ten' | 'mach';
export interface PickContext {
  /** Bài đã giao cho lớp: id nội dung → lần giao gần nhất. */
  given: ReadonlyMap<string, { at: string; times: number }>;
  /** Mạch lớp còn yếu: "môn|mạch" → tỉ lệ đạt 0..1. */
  weak: ReadonlyMap<string, number>;
  /** Học kì đang học. */
  hk?: '1' | '2';
  now?: number;
}

/** Học kì ghi trong tên: "Toán 5 HK2 – …", "học kì I". */
export function semesterOf(title: string): '1' | '2' | undefined {
  const m = /(?:\bHK|học\s*k[ìỳ])\s*(II|I|2|1)(?![0-9A-Za-z])/i.exec(title);
  return m ? (/^(II|2)$/i.test(m[1]!) ? '2' : '1') : undefined;
}
export const sizeOf = (n?: number): PickSize | undefined => (n === undefined ? undefined : n <= 10 ? 'ngan' : n <= 20 ? 'vua' : 'dai');

type Facet = Exclude<keyof PickFilter, 'q'>;
const TEST: Record<Facet, (t: PickTarget, f: PickFilter, c: PickContext) => boolean> = {
  grade: (t, f) => t.grade === undefined || t.grade === f.grade,
  subject: (t, f) => t.subject === f.subject,
  topic: (t, f) => t.topics.includes(f.topic!),
  hk: (t, f) => semesterOf(t.title) === f.hk,
  given: (t, f, c) => c.given.has(t.id) === (f.given === 'roi'),
  who: (t, f) => t.mine === (f.who === 'minh'),
  size: (t, f) => sizeOf(t.count) === f.size,
};
const FACETS = Object.keys(TEST) as Facet[];
export function pickMatches(t: PickTarget, f: PickFilter, c: PickContext, skip?: Facet): boolean {
  return FACETS.every((k) => k === skip || !f[k] || TEST[k](t, f, c)) && (!f.q?.trim() || givenMatches(f.q, t.title, t.words, t.topics.join(' ')));
}

export interface PickFacets {
  grades: { value: Grade; n: number }[]; subjects: { value: SubjectId; n: number }[]; topics: { value: string; n: number }[]; hks: { value: '1' | '2'; n: number }[];
  given: { chua: number; roi: number }; who: { minh: number; chiaSe: number }; sizes: { value: PickSize; n: number }[];
}
/** Giá trị có thật kèm số bài, đếm theo các ô lọc còn lại nên bấm ô nào cũng biết trước còn mấy bài. */
export function pickFacets(list: readonly PickTarget[], f: PickFilter, c: PickContext): PickFacets {
  const count = <V extends string | number>(k: Facet, of: (t: PickTarget) => readonly (V | undefined)[]) => {
    const m = new Map<V, number>();
    for (const t of list) if (pickMatches(t, f, c, k)) for (const v of of(t)) if (v !== undefined) m.set(v, (m.get(v) ?? 0) + 1);
    const on = f[k] as V | undefined;
    if (on && !m.has(on)) m.set(on, 0);
    return [...m].map(([value, n]) => ({ value, n }));
  };
  const pair = (k: Facet, test: (t: PickTarget) => boolean) => { let a = 0, b = 0; for (const t of list) if (pickMatches(t, f, c, k)) { if (test(t)) a++; else b++; } return [a, b] as const; };
  const [roi, chua] = pair('given', (t) => c.given.has(t.id));
  const [minh, chiaSe] = pair('who', (t) => t.mine);
  const order: PickSize[] = ['ngan', 'vua', 'dai'];
  return {
    grades: count<Grade>('grade', (t) => [t.grade]).sort((a, b) => a.value - b.value),
    subjects: count<SubjectId>('subject', (t) => [t.subject]).sort((a, b) => b.n - a.n || a.value.localeCompare(b.value)),
    topics: count<string>('topic', (t) => t.topics).sort((a, b) => a.value.localeCompare(b.value, 'vi')),
    hks: count<'1' | '2'>('hk', (t) => [semesterOf(t.title)]).sort((a, b) => a.value.localeCompare(b.value)),
    given: { chua, roi }, who: { minh, chiaSe },
    sizes: count<PickSize>('size', (t) => [sizeOf(t.count)]).sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value)),
  };
}

export interface PickReason { id: 'yeu' | 'hk' | 'moi' | 'da-giao'; text: string }
export interface PickRow<T extends PickTarget> { t: T; score: number; reasons: PickReason[] }
const dm = (iso: string) => { const d = new Date(Date.parse(iso) + 7 * 3_600_000); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };

/** Điểm gợi ý: phần lớp yếu nặng nhất, rồi bài chưa giao, đúng học kì, mới soạn. */
export function pickRow<T extends PickTarget>(t: T, c: PickContext): PickRow<T> {
  const reasons: PickReason[] = [];
  let score = 0;
  const low = t.topics.map((x) => [x, c.weak.get(`${t.subject}|${x}`)] as const).filter((x): x is readonly [string, number] => x[1] !== undefined).sort((a, b) => a[1] - b[1])[0];
  if (low) { score += 60 + (1 - low[1]) * 60; reasons.push({ id: 'yeu', text: `Lớp còn yếu “${low[0]}” (đạt ${Math.round(low[1] * 100)}%)` }); }
  const g = c.given.get(t.id);
  if (g) { score -= 100; reasons.push({ id: 'da-giao', text: g.times > 1 ? `Đã giao ${g.times} lần, gần nhất ${dm(g.at)}` : `Đã giao ngày ${dm(g.at)}` }); }
  const hk = semesterOf(t.title);
  if (hk && hk === c.hk) { score += 20; reasons.push({ id: 'hk', text: 'Đúng học kì này' }); }
  const days = t.updatedAt ? ((c.now ?? Date.now()) - Date.parse(t.updatedAt)) / 86_400_000 : Infinity;
  if (days <= 7) { score += 10; reasons.push({ id: 'moi', text: 'Mới soạn' }); }
  return { t, score, reasons };
}

export function pickList<T extends PickTarget>(list: readonly T[], f: PickFilter, c: PickContext, sort: PickSort = 'goi-y'): PickRow<T>[] {
  const name = (a: PickTarget, b: PickTarget) => a.title.localeCompare(b.title, 'vi', { numeric: true });
  const at = (t: PickTarget) => (t.updatedAt ? Date.parse(t.updatedAt) : 0);
  const rows = list.filter((t) => pickMatches(t, f, c)).map((t) => pickRow(t, c));
  // Bài nào cũng đúng học kì này thì nhãn đó không giúp chọn được nữa.
  if (rows.length > 1 && rows.every((r) => r.reasons.some((x) => x.id === 'hk'))) for (const r of rows) r.reasons = r.reasons.filter((x) => x.id !== 'hk');
  return rows.sort((a, b) =>
    (sort === 'goi-y' ? b.score - a.score || at(b.t) - at(a.t) : sort === 'moi' ? at(b.t) - at(a.t) : sort === 'mach' ? (a.t.topics[0] ?? '~').localeCompare(b.t.topics[0] ?? '~', 'vi') : 0) || name(a.t, b.t));
}

/** Mạch lớp đạt dưới 60%: gộp bản đồ kiến thức (từ 3 em đã làm) với các bài kiểm tra (từ 10 lượt trả lời); bài kiểm tra tin cậy hơn nên ghi đè. */
export function weakTopics(heat: Pick<ClassHeatmap, 'subject' | 'skillSummary'> | undefined, exams: readonly { subject: SubjectId; label: string; n: number; p: number | null }[] = []): Map<string, number> {
  const out = new Map<string, number>();
  const by = new Map<string, number[]>();
  for (const [code, s] of Object.entries(heat?.skillSummary ?? {})) {
    const topic = SKILL_BY_CODE[code]?.topic;
    const did = (s.counts.vung ?? 0) + (s.counts['dang-hoc'] ?? 0) + (s.counts['can-on'] ?? 0);
    if (topic && s.avgP !== null && did >= 3) by.set(topic, [...(by.get(topic) ?? []), s.avgP]);
  }
  for (const [t, xs] of by) { const p = xs.reduce((a, b) => a + b, 0) / xs.length; if (p < 0.6) out.set(`${heat!.subject}|${t}`, p); }
  for (const t of exams) if (t.p !== null && t.n >= 10) { if (t.p < 0.6) out.set(`${t.subject}|${t.label}`, t.p); else out.delete(`${t.subject}|${t.label}`); }
  return out;
}
