/**
 * Thống kê bài kiểm tra (docs/THONG_KE_KIEM_TRA.md) — THUẦN, có kiểm thử. Demo và Supabase (SQL 64) đưa về cùng một dạng ExamStatsRaw,
 * trang thống kê của lớp, phần kiểm tra trong hồ sơ và tệp Excel cùng tính từ đây.
 *  - Mỗi em tính lần làm mới nhất. Bài chờ chấm tự luận chưa có điểm thì chưa vào điểm trung bình.
 *  - Đề thuộc đợt nào là theo ngày mở đề. Đề đã rút chỉ tính những em đã làm.
 *  - Nội dung của câu: mạch kiến thức của kĩ năng gắn với câu; câu chưa gắn kĩ năng thì lấy tên hàng của ma trận.
 */
import {
  EXAM_LEVELS, SKILL_BY_CODE, subjectName, TT27_TERM_LABEL,
  type ExamLevel, type ExamStatsAttempt, type ExamStatsExam, type ExamStatsQuestion, type ExamStatsRaw, type ExamStatsStudent, type Item, type SchoolTerms, type SubjectId, type Tt27TermId,
} from '@openedu/contracts';
import { periodRange } from '../assignReport';
import { FREE_ROWS } from './freeExam';
import { EXAM_EXCLUDED_TYPES } from './matrix';
import { levelFromScore10 } from './scoring';

/* ------------------------------ đợt ------------------------------ */
export type ExamPeriodKind = 'tuan' | 'thang' | 'hoc-ki' | 'nam-hoc' | 'het';
export const EXAM_PERIOD_LABEL: Record<ExamPeriodKind, string> = { tuan: 'Tuần', thang: 'Tháng', 'hoc-ki': 'Học kì', 'nam-hoc': 'Năm học', het: 'Tất cả' };
export interface ExamSpan { from: string; to: string; label: string; /** Nhãn ngắn dưới cột biểu đồ. */ short: string }

const vnDate = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000);
const dm = (iso: string) => { const d = vnDate(iso); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };

/** Đợt chứa thời điểm `at`. 'het' không có mốc. Năm học = học kì I và II liền nhau. */
export function examSpan(kind: ExamPeriodKind, at: Date, terms?: SchoolTerms): ExamSpan | null {
  if (kind === 'het') return null;
  if (kind !== 'nam-hoc') {
    const r = periodRange(kind, at, terms);
    const d = vnDate(r.from);
    const short = kind === 'tuan' ? dm(r.from) : kind === 'thang' ? `${d.getUTCMonth() + 1}/${d.getUTCFullYear()}` : r.label.replace('Học kì ', 'HK ').replace(' năm học', '');
    return { ...r, short };
  }
  const r = periodRange('hoc-ki', at, terms);
  const second = r.label.startsWith('Học kì II ');
  const one = second ? periodRange('hoc-ki', new Date(Date.parse(r.from) - 1), terms) : r;
  const two = second ? r : periodRange('hoc-ki', new Date(Date.parse(r.to)), terms);
  const y = one.label.replace(/^.*năm học /, '');
  return { from: one.from, to: two.to, label: `Năm học ${y}`, short: y };
}

/** Các đợt liền nhau, cũ trước, kết thúc ở đợt chứa `last`, lùi tới đợt chứa `first` (tối đa `max` đợt). */
export function examSpans(kind: Exclude<ExamPeriodKind, 'het'>, first: Date, last: Date, terms?: SchoolTerms, max = 12): ExamSpan[] {
  const out: ExamSpan[] = [];
  let at = last;
  while (out.length < max) {
    const s = examSpan(kind, at, terms)!;
    out.unshift(s);
    at = new Date(Date.parse(s.from) - 1);
    if (at.getTime() < first.getTime()) break;
  }
  return out;
}

/* ------------------------------ số liệu ------------------------------ */
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const meanOf = (xs: readonly number[]): number | null => (xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
export function medianOf(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : round((s[m - 1]! + s[m]!) / 2);
}
/** Độ lệch chuẩn của cả nhóm (chia cho n): điểm các em chênh nhau nhiều hay ít. */
export function sdOf(xs: readonly number[]): number | null {
  if (xs.length < 2) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return round(Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length));
}

/* ------------------------------ lọc đề ------------------------------ */
export interface ExamStatsFilter {
  from?: string;
  to?: string;
  subject?: SubjectId | '';
  /** Kì đánh giá của đề; 'khac' = đề không gắn kì (bài kiểm tra thường xuyên). */
  term?: Tt27TermId | 'khac' | '';
}
export const EXAM_TERM_OTHER = 'Bài thường xuyên';
export const examTermName = (t?: Tt27TermId | 'khac' | ''): string => (!t || t === 'khac' ? EXAM_TERM_OTHER : TT27_TERM_LABEL[t]);

interface Index { by: Map<string, ExamStatsAttempt[]>; students: ExamStatsStudent[] }
const indexOf = (raw: ExamStatsRaw): Index => {
  const by = new Map<string, ExamStatsAttempt[]>();
  for (const a of raw.attempts) by.set(a.examId, [...(by.get(a.examId) ?? []), a]);
  return { by, students: raw.students };
};

/** Đề trong đợt, cũ trước. Đề đã rút mà chưa em nào nộp thì bỏ. */
export function pickExams(raw: ExamStatsRaw, f: ExamStatsFilter, ix = indexOf(raw)): ExamStatsExam[] {
  return raw.exams
    .filter((e) => (!f.from || Date.parse(e.openAt) >= Date.parse(f.from)) && (!f.to || Date.parse(e.openAt) < Date.parse(f.to))
      && (!f.subject || e.subject === f.subject) && (!f.term || (f.term === 'khac' ? !e.termId : e.termId === f.term))
      && (!e.withdrawn || (ix.by.get(e.id) ?? []).some((a) => a.status === 'submitted')))
    .sort((a, b) => Date.parse(a.openAt) - Date.parse(b.openAt) || a.id.localeCompare(b.id));
}

/** Các em phải làm đề này: em có bài làm, em đang trong lớp được giao và vào lớp trước khi đề đóng. */
function assignedOf(e: ExamStatsExam, ix: Index): string[] {
  const did = new Set((ix.by.get(e.id) ?? []).map((a) => a.studentId));
  return ix.students.filter((s) => did.has(s.id)
    || (!e.withdrawn && !s.left && (!e.studentIds?.length || e.studentIds.includes(s.id)) && !(s.joinedAt && Date.parse(s.joinedAt) > Date.parse(e.closeAt)))).map((s) => s.id);
}

/* ------------------------------ nội dung của câu ------------------------------ */
const FREE = new Set(FREE_ROWS.map((r) => r.id));
export const NO_TOPIC = 'Câu chưa gắn kĩ năng';
export function topicOf(e: Pick<ExamStatsExam, 'subject' | 'rows'>, q: Pick<ExamStatsQuestion, 'rowId' | 'skills'>): string {
  for (const c of q.skills ?? []) { const t = SKILL_BY_CODE[c]?.topic; if (t) return t; }
  const row = e.rows.find((r) => r.id === q.rowId);
  return row && !FREE.has(row.id) ? row.label : NO_TOPIC;
}

/* ------------------------------ thống kê của lớp ------------------------------ */
export interface Tally { n: number; p: number | null }
export interface ExamRowStat {
  exam: ExamStatsExam;
  assigned: number;
  done: number;
  scored: number;
  pending: number;
  /** Đề đã đóng mà em chưa nộp. */
  missing: number;
  mean: number | null; median: number | null; sd: number | null; min: number | null; max: number | null;
  /** Số em từ 5 điểm trở lên. */
  pass: number;
  levels: { T: number; H: number; C: number };
  distribution: number[];
  /** Tỉ lệ điểm đạt trung bình của các câu máy chấm (0..1): càng thấp đề càng khó. */
  p: number | null;
  /** Hệ số tin cậy Cronbach alpha của phần máy chấm; cần từ 10 bài và 5 câu. */
  alpha: number | null;
}
export type PupilNeed = 'ho-tro' | 'theo-doi' | 'on' | 'vung' | 'chua-co';
export const PUPIL_NEED_LABEL: Record<PupilNeed, string> = { 'ho-tro': 'Cần hỗ trợ', 'theo-doi': 'Cần theo dõi', on: 'Đang ổn', vung: 'Vững', 'chua-co': 'Chưa có điểm' };
export type ExamTrend = 'tang' | 'giam' | 'deu';
export interface PupilScore { examId: string; title: string; subject: SubjectId; at: string; score10: number; /** Trung bình của lớp ở bài đó. */ cls?: number }
export interface ExamPupilStat {
  id: string; name: string; left?: boolean;
  assigned: number; done: number; missing: number; pending: number;
  /** Theo thời gian, cũ trước. */
  scores: PupilScore[];
  mean: number | null; best: number | null; worst: number | null;
  trend: ExamTrend | null;
  /** Chênh lệch giữa các bài gần đây và các bài trước đó. */
  delta: number | null;
  weak?: { subject: SubjectId; label: string; p: number };
  need: PupilNeed;
}
export interface ExamTopicStat {
  key: string; subject: SubjectId; label: string;
  /** Lượt trả lời, số câu khác nhau. */
  n: number; questions: number; p: number | null;
  levels: Record<ExamLevel, Tally>;
  /** Các em đạt dưới một nửa điểm phần này (có từ 2 câu). */
  weak: string[];
}
export interface ExamQuestionStat {
  examId: string; examTitle: string; subject: SubjectId; variant: string; slotId: string; no: number; itemId: string; level: ExamLevel; qtype: string; topic: string;
  n: number; p: number;
  /** Độ phân biệt: nhóm 27% điểm cao trừ nhóm 27% điểm thấp; cần từ 10 bài. */
  d: number | null;
}
export interface ExamClassStats {
  exams: ExamRowStat[];
  pupils: ExamPupilStat[];
  topics: ExamTopicStat[];
  questions: ExamQuestionStat[];
  assigned: number; done: number; scored: number; pending: number; missing: number;
  mean: number | null; median: number | null; sd: number | null;
  pass: number; levels: { T: number; H: number; C: number }; distribution: number[];
}

const asTrend = (delta: number): ExamTrend => (delta >= 1 ? 'tang' : delta <= -1 ? 'giam' : 'deu');
/** Xu hướng: từ 4 bài thì so nửa sau với nửa trước, 2–3 bài thì so bài cuối với bài đầu. Đổi từ 1 điểm trở lên mới tính. */
export function trendOf(scores: readonly number[]): { trend: ExamTrend | null; delta: number | null } {
  if (scores.length < 2) return { trend: null, delta: null };
  const half = scores.length >= 4 ? Math.floor(scores.length / 2) : 1;
  const avg = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const delta = round(avg(scores.slice(-half)) - avg(scores.length >= 4 ? scores.slice(0, scores.length - half) : scores.slice(0, 1)), 1);
  return { trend: asTrend(delta), delta };
}
export interface SubjectTrend { subject: SubjectId; trend: ExamTrend; delta: number; n: number; /** Cả lớp thay đổi bao nhiêu qua chính các bài đó: lớp cùng giảm thì có thể do đề khó hơn. */ classDelta?: number }
/** Mỗi môn so với chính môn đó: không so bài Toán với bài Tiếng Việt. */
export function subjectTrends(scores: readonly PupilScore[]): SubjectTrend[] {
  const by = new Map<SubjectId, PupilScore[]>();
  for (const s of scores) by.set(s.subject, [...(by.get(s.subject) ?? []), s]);
  return [...by].flatMap(([subject, xs]) => {
    const t = trendOf(xs.map((x) => x.score10));
    if (!t.trend || t.delta === null) return [];
    const c = xs.every((x) => x.cls !== undefined) ? trendOf(xs.map((x) => x.cls!)).delta : null;
    return [{ subject, trend: t.trend, delta: t.delta, n: xs.length, ...(c !== null ? { classDelta: c } : {}) }];
  });
}
/** Xu hướng chung: trung bình các môn, môn nhiều bài nặng hơn. */
export function pupilTrend(scores: readonly PupilScore[]): { trend: ExamTrend | null; delta: number | null } {
  const list = subjectTrends(scores);
  const n = list.reduce((t, x) => t + x.n, 0);
  if (!n) return { trend: null, delta: null };
  const delta = round(list.reduce((t, x) => t + x.delta * x.n, 0) / n, 1);
  return { trend: asTrend(delta), delta };
}

export function needOf(s: Pick<ExamPupilStat, 'mean' | 'scores' | 'missing' | 'delta'>): PupilNeed {
  if (s.mean === null) return s.missing >= 2 ? 'theo-doi' : 'chua-co';
  const last = s.scores.slice(-2);
  if (s.mean < 5 || (last.length === 2 && last.every((x) => x.score10 < 5))) return 'ho-tro';
  const d = s.delta ?? 0, now = last.at(-1)!.score10;
  if (s.mean < 6.5 || now < 5 || (d <= -1 && now < 7) || d <= -2 || s.missing >= 2) return 'theo-doi';
  return s.mean >= 9 ? 'vung' : 'on';
}

function alphaOf(done: ExamStatsAttempt[], e: ExamStatsExam): number | null {
  const slots = [...new Set((e.questions ?? []).filter((q) => q.variant === 'A').map((q) => q.slotId))];
  const rows = done.filter((a) => a.results && slots.every((s) => a.results![s] !== undefined));
  if (rows.length < 10 || slots.length < 5) return null;
  const pts = new Map((e.questions ?? []).map((q) => [`${q.variant}|${q.slotId}`, q.points || 1]));
  const v = (xs: number[]) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length; };
  const val = (a: ExamStatsAttempt, s: string) => a.results![s]! * (pts.get(`${a.variant}|${s}`) ?? 1);
  const total = v(rows.map((a) => slots.reduce((t, s) => t + val(a, s), 0)));
  if (!total) return null;
  return round((slots.length / (slots.length - 1)) * (1 - slots.reduce((t, s) => t + v(rows.map((a) => val(a, s))), 0) / total));
}

/** Cộng dồn điểm theo nội dung, mức, dạng. */
class Bag {
  topics = new Map<string, { subject: SubjectId; label: string; sum: number; n: number; items: Set<string>; lv: Record<ExamLevel, { sum: number; n: number }>; by: Map<string, { sum: number; n: number }>; bad: Map<string, number> }>();
  levels: Record<ExamLevel, { sum: number; n: number }> = { 1: { sum: 0, n: 0 }, 2: { sum: 0, n: 0 }, 3: { sum: 0, n: 0 } };
  types: Record<'tn' | 'tl' | 'essay', { sum: number; n: number }> = { tn: { sum: 0, n: 0 }, tl: { sum: 0, n: 0 }, essay: { sum: 0, n: 0 } };
  add(e: ExamStatsExam, a: ExamStatsAttempt): void {
    for (const q of e.questions ?? []) {
      const v = q.variant === a.variant ? a.results?.[q.slotId] : undefined;
      if (v === undefined) continue;
      const label = topicOf(e, q);
      const key = `${e.subject}|${label}`;
      let t = this.topics.get(key);
      if (!t) this.topics.set(key, (t = { subject: e.subject, label, sum: 0, n: 0, items: new Set(), lv: { 1: { sum: 0, n: 0 }, 2: { sum: 0, n: 0 }, 3: { sum: 0, n: 0 } }, by: new Map(), bad: new Map() }));
      const lv = EXAM_LEVELS.includes(q.level) ? q.level : 1;
      const who = t.by.get(a.studentId) ?? { sum: 0, n: 0 };
      t.by.set(a.studentId, who);
      for (const x of [t, t.lv[lv], who, this.levels[lv], this.types[q.qtype === 'tl' ? 'tl' : 'tn']]) { x.sum += v; x.n++; }
      t.items.add(q.itemId);
      if (v < 0.5) for (const c of q.skills ?? []) if (SKILL_BY_CODE[c]) t.bad.set(c, (t.bad.get(c) ?? 0) + 1);
    }
    for (const s of e.essays ?? []) {
      const g = a.essays?.[s.id];
      if (g === undefined || !s.points) continue;
      this.types.essay.sum += Math.min(1, g / s.points); this.types.essay.n++;
    }
  }
  list(): (ExamTopicStat & { skills: string[] })[] {
    return [...this.topics].map(([key, t]) => ({
      key, subject: t.subject, label: t.label, n: t.n, questions: t.items.size, p: t.n ? round(t.sum / t.n) : null,
      levels: { 1: tally(t.lv[1]), 2: tally(t.lv[2]), 3: tally(t.lv[3]) },
      weak: [...t.by].filter(([, w]) => w.n >= 2 && w.sum / w.n < 0.5).map(([id]) => id),
      skills: [...t.bad].sort((a, b) => b[1] - a[1]).map(([c]) => c),
    })).sort((a, b) => Number(a.label === NO_TOPIC) - Number(b.label === NO_TOPIC) || (a.p ?? 2) - (b.p ?? 2) || a.label.localeCompare(b.label, 'vi'));
  }
}
const tally = (x: { sum: number; n: number }): Tally => ({ n: x.n, p: x.n ? round(x.sum / x.n) : null });
const zero11 = () => Array.from({ length: 11 }, () => 0);

export function buildExamStats(raw: ExamStatsRaw, f: ExamStatsFilter = {}, now = Date.now()): ExamClassStats {
  const ix = indexOf(raw);
  const exams = pickExams(raw, f, ix);
  const all = new Bag();
  const mine = new Map<string, { bag: Bag; s: ExamPupilStat }>(raw.students.map((s) => [s.id, {
    bag: new Bag(),
    s: { id: s.id, name: s.name, ...(s.left ? { left: true } : {}), assigned: 0, done: 0, missing: 0, pending: 0, scores: [], mean: null, best: null, worst: null, trend: null, delta: null, need: 'chua-co' },
  }]));
  const questions: ExamQuestionStat[] = [];
  const rows = exams.map((e): ExamRowStat => {
    const who = new Set(assignedOf(e, ix));
    const at = (ix.by.get(e.id) ?? []).filter((a) => who.has(a.studentId));
    const done = at.filter((a) => a.status === 'submitted');
    const closed = Date.parse(e.closeAt) <= now && !e.withdrawn;
    const did = new Set(done.map((a) => a.studentId));
    for (const id of who) {
      const m = mine.get(id)!.s;
      m.assigned++;
      if (did.has(id)) m.done++; else if (closed) m.missing++;
    }
    const scored = done.filter((a) => typeof a.score10 === 'number' && !a.essayPending);
    for (const a of done) {
      all.add(e, a);
      const m = mine.get(a.studentId)!;
      m.bag.add(e, a);
      if (typeof a.score10 === 'number' && !a.essayPending) m.s.scores.push({ examId: e.id, title: e.title, subject: e.subject, at: e.openAt, score10: a.score10 });
      else m.s.pending++;
    }
    const xs = scored.map((a) => a.score10!);
    const distribution = zero11();
    const levels = { T: 0, H: 0, C: 0 };
    for (const x of xs) { distribution[Math.max(0, Math.min(10, Math.round(x)))]!++; levels[levelFromScore10(x)]++; }
    // từng câu: độ khó và độ phân biệt trong cùng một đề A hoặc B
    let sum = 0, n = 0;
    for (const v of ['A', 'B'] as const) {
      const qs = (e.questions ?? []).filter((q) => q.variant === v);
      const as = done.filter((a) => a.variant === v && a.results);
      if (!qs.length || !as.length) continue;
      const rank = [...as].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      const k = Math.max(1, Math.round(as.length * 0.27));
      const avg = (g: ExamStatsAttempt[], s: string) => { const y = g.map((a) => a.results![s]).filter((z): z is number => z !== undefined); return y.length ? y.reduce((a, b) => a + b, 0) / y.length : null; };
      for (const q of qs) {
        const y = as.map((a) => a.results![q.slotId]).filter((z): z is number => z !== undefined);
        if (!y.length) continue;
        const s = y.reduce((a, b) => a + b, 0);
        sum += s; n += y.length;
        const hi = avg(rank.slice(0, k), q.slotId), lo = avg(rank.slice(-k), q.slotId);
        questions.push({ examId: e.id, examTitle: e.title, subject: e.subject, variant: v, slotId: q.slotId, no: q.no, itemId: q.itemId, level: q.level, qtype: q.qtype, topic: topicOf(e, q), n: y.length, p: round(s / y.length), d: as.length >= 10 && hi !== null && lo !== null ? round(hi - lo) : null });
      }
    }
    return {
      exam: e, assigned: who.size, done: done.length, scored: xs.length, pending: done.length - xs.length, missing: closed ? who.size - did.size : 0,
      mean: meanOf(xs), median: medianOf(xs), sd: sdOf(xs), min: xs.length ? Math.min(...xs) : null, max: xs.length ? Math.max(...xs) : null,
      pass: levels.T + levels.H, levels, distribution, p: n ? round(sum / n) : null, alpha: alphaOf(done, e),
    };
  });
  const pupils = [...mine.values()].filter(({ s }) => !s.left || s.done).map(({ s, bag }) => {
    const xs = s.scores.map((x) => x.score10);
    const weak = bag.list().find((t) => t.label !== NO_TOPIC && t.n >= 3 && t.p !== null && t.p < 0.6);
    const r = { ...s, mean: meanOf(xs), best: xs.length ? Math.max(...xs) : null, worst: xs.length ? Math.min(...xs) : null, ...pupilTrend(s.scores), ...(weak ? { weak: { subject: weak.subject, label: weak.label, p: weak.p! } } : {}) };
    return { ...r, need: needOf(r) };
  });
  const xs = pupils.flatMap((s) => s.scores.map((x) => x.score10));
  const add = (k: 'assigned' | 'done' | 'scored' | 'pending' | 'missing' | 'pass') => rows.reduce((t, r) => t + r[k], 0);
  return {
    exams: rows, pupils, topics: all.list(), questions,
    assigned: add('assigned'), done: add('done'), scored: add('scored'), pending: add('pending'), missing: add('missing'), pass: add('pass'),
    mean: meanOf(xs), median: medianOf(xs), sd: sdOf(xs),
    levels: rows.reduce((t, r) => ({ T: t.T + r.levels.T, H: t.H + r.levels.H, C: t.C + r.levels.C }), { T: 0, H: 0, C: 0 }),
    distribution: rows.reduce((t, r) => t.map((x, i) => x + r.distribution[i]!), zero11()),
  };
}

/** Độ phân biệt bằng lời: câu có tách được em nắm bài và em chưa nắm bài không. */
export function discriminationText(d: number | null): string {
  return d === null ? '' : d < 0 ? 'Xem lại đáp án' : d < 0.2 ? 'Nên xem lại câu' : d < 0.4 ? 'Khá' : 'Tốt';
}

/* ------------------------------ qua các đợt ------------------------------ */
export interface ExamSpanStat extends ExamSpan { exams: number; done: number; assigned: number; mean: number | null; scored: number; pass: number }
/** So các đợt liền nhau cùng loại; 'het' thì so theo tháng. Bắt đầu từ đợt có đề đầu tiên. */
export function examTimeline(raw: ExamStatsRaw, kind: ExamPeriodKind, f: Omit<ExamStatsFilter, 'from' | 'to'>, terms?: SchoolTerms, at = new Date(), max = 12): ExamSpanStat[] {
  const list = pickExams(raw, f);
  if (!list.length) return [];
  const first = new Date(list[0]!.openAt);
  const last = new Date(Math.max(at.getTime(), first.getTime()));
  return examSpans(kind === 'het' ? 'thang' : kind, first, last, terms, max).map((s) => {
    const exams = list.filter((e) => Date.parse(e.openAt) >= Date.parse(s.from) && Date.parse(e.openAt) < Date.parse(s.to));
    const ids = new Set(exams.map((e) => e.id));
    const x = buildExamStats({ ...raw, exams, attempts: raw.attempts.filter((a) => ids.has(a.examId)) }, f);
    return { ...s, exams: x.exams.length, done: x.done, assigned: x.assigned, mean: x.mean, scored: x.scored, pass: x.pass };
  });
}

/* ------------------------------ một em ------------------------------ */
export type PupilExamState = 'da-nop' | 'cho-cham' | 'dang-lam' | 'chua-lam' | 'thieu';
export const PUPIL_EXAM_STATE_LABEL: Record<PupilExamState, string> = { 'da-nop': 'Đã nộp', 'cho-cham': 'Chờ chấm tự luận', 'dang-lam': 'Đang làm', 'chua-lam': 'Chưa làm', thieu: 'Không làm' };
export interface PupilExamRow {
  exam: ExamStatsExam; state: PupilExamState; score10?: number; score?: number; maxScore?: number; submittedAt?: string;
  classMean?: number;
  /** Phút em làm bài. */
  minutes?: number;
  questions: number; answered?: number;
}
export type AdviceTone = 'gap' | 'nhac' | 'khen';
export interface ExamAdvice { id: string; tone: AdviceTone; title: string; detail: string; subject?: SubjectId; topic?: string; skills?: string[] }
export interface PupilExamStats {
  /** Mới trước. */
  rows: PupilExamRow[];
  assigned: number; done: number; missing: number; pending: number;
  mean: number | null; classMean: number | null; best: number | null; worst: number | null;
  trend: ExamTrend | null; delta: number | null; need: PupilNeed;
  trends: SubjectTrend[];
  topics: (ExamTopicStat & { skills: string[] })[];
  levels: Record<ExamLevel, Tally>;
  types: Record<'tn' | 'tl' | 'essay', Tally>;
  advice: ExamAdvice[];
}

export function buildPupilExams(raw: ExamStatsRaw, studentId: string, f: ExamStatsFilter = {}, now = Date.now()): PupilExamStats {
  const at = new Map(raw.attempts.filter((a) => a.studentId === studentId).map((a) => [a.examId, a]));
  const ix = indexOf({ ...raw, attempts: [...at.values()] });
  const exams = pickExams(raw, f, ix);
  const bag = new Bag();
  const scores: PupilScore[] = [];
  const means: number[] = [];
  const rows = exams.map((e): PupilExamRow => {
    const a = at.get(e.id);
    const questions = (e.questions ?? []).filter((q) => q.variant === (a?.variant ?? 'A')).length;
    if (!a || a.status !== 'submitted') return { exam: e, state: a && Date.parse(a.deadlineAt) > now ? 'dang-lam' : Date.parse(e.closeAt) <= now ? 'thieu' : 'chua-lam', questions, ...(e.classMean !== undefined ? { classMean: e.classMean } : {}) };
    bag.add(e, a);
    const ok = typeof a.score10 === 'number' && !a.essayPending;
    if (ok) { scores.push({ examId: e.id, title: e.title, subject: e.subject, at: e.openAt, score10: a.score10!, ...(e.classMean !== undefined ? { cls: e.classMean } : {}) }); if (e.classMean !== undefined) means.push(e.classMean); }
    return {
      exam: e, state: ok ? 'da-nop' : 'cho-cham', questions,
      ...(ok ? { score10: a.score10! } : {}), ...(a.score !== undefined ? { score: a.score } : {}), ...(a.maxScore !== undefined ? { maxScore: a.maxScore } : {}),
      ...(a.answered !== undefined ? { answered: a.answered } : {}), ...(e.classMean !== undefined ? { classMean: e.classMean } : {}),
      ...(a.submittedAt ? { submittedAt: a.submittedAt, minutes: Math.max(1, Math.round((Date.parse(a.submittedAt) - Date.parse(a.startedAt)) / 60_000)) } : {}),
    };
  });
  const xs = scores.map((s) => s.score10);
  const t = pupilTrend(scores);
  const count = (s: PupilExamState) => rows.filter((r) => r.state === s).length;
  const base = {
    rows: [...rows].reverse(), assigned: rows.length, done: count('da-nop') + count('cho-cham'), missing: count('thieu'), pending: count('cho-cham'),
    mean: meanOf(xs), classMean: means.length ? meanOf(means) : null, best: xs.length ? Math.max(...xs) : null, worst: xs.length ? Math.min(...xs) : null, ...t,
    need: needOf({ mean: meanOf(xs), scores, missing: count('thieu'), delta: t.delta }),
    trends: subjectTrends(scores), topics: bag.list(), levels: { 1: tally(bag.levels[1]), 2: tally(bag.levels[2]), 3: tally(bag.levels[3]) },
    types: { tn: tally(bag.types.tn), tl: tally(bag.types.tl), essay: tally(bag.types.essay) },
  };
  return { ...base, advice: examAdvice(base, xs) };
}

const vn1 = (n: number) => String(round(n, 1)).replace('.', ',');
export const pctText = (p: number) => `${Math.round(p * 100)}%`;
/** Ít câu quá thì chưa kết luận được. */
export const TOPIC_MIN = 3;

/** Hướng hỗ trợ: việc cần làm trước đứng trước, tối đa 6 việc. Chỉ nói điều số liệu đỡ được. */
export function examAdvice(s: Omit<PupilExamStats, 'advice'>, scores: readonly number[] = []): ExamAdvice[] {
  const out: ExamAdvice[] = [];
  if (s.missing) out.push({ id: 'thieu', tone: 'nhac', title: `Cho em làm bù ${s.missing} bài`, detail: 'Có bài đã đóng mà em chưa làm. Mở thêm giờ cho em hoặc in đề ra giấy để có đủ điểm đánh giá.' });
  if (!s.done) return out;
  const known = s.topics.filter((t) => t.label !== NO_TOPIC && t.n >= TOPIC_MIN && t.p !== null);
  const low = known.filter((t) => t.p! < 0.65).slice(0, 3);
  for (const t of low) {
    const [a, b] = [t.levels[1], t.levels[2]];
    const base = a.n && a.p! < 0.6, mid = b.n && b.p! < 0.6;
    const how = base ? 'Em sai cả câu Mức 1. Ôn lại kiến thức và ví dụ mẫu trước, sau đó mới luyện thêm.'
      : mid ? 'Em nhớ kiến thức nhưng còn lúng túng khi làm câu Mức 2. Cho em làm bài tương tự, vừa làm vừa nói cách nghĩ.'
        : 'Em làm được câu dễ, còn vướng câu Mức 3. Tập cho em đọc kĩ đề, gạch chân dữ kiện rồi giải từng bước.';
    out.push({ id: `mach:${t.key}`, tone: t.p! < 0.5 ? 'gap' : 'nhac', title: `Ôn lại “${t.label}”`, detail: `Đạt ${pctText(t.p!)} số điểm qua ${t.n} câu. ${how}`, subject: t.subject, topic: t.label, skills: t.skills });
  }
  for (const t of s.trends.filter((x) => x.trend === 'giam').sort((a, b) => a.delta - b.delta).slice(0, 2)) {
    const all = t.classDelta !== undefined && t.classDelta <= t.delta * 0.6;
    out.push({ id: `giam:${t.subject}`, tone: all ? 'nhac' : 'gap', title: `${subjectName(t.subject)}: điểm đang giảm ${vn1(-t.delta)}`, subject: t.subject,
      detail: all ? `Cả lớp cũng giảm ${vn1(-t.classDelta!)} qua các bài này, có thể đề khó hơn. Xem câu nào cả lớp sai nhiều trước khi kết luận về em.` : 'So các bài gần đây với các bài trước đó. Hỏi thăm em, xem lại bài sai cùng em và báo phụ huynh.' });
  }
  const L = s.levels;
  if (!low.length && L[3].n >= 3 && L[3].p! < 0.4 && (L[1].p ?? 0) >= 0.7) out.push({ id: 'muc3', tone: 'nhac', title: 'Luyện thêm câu vận dụng', detail: `Câu Mức 1 em đạt ${pctText(L[1].p!)}, câu Mức 3 mới đạt ${pctText(L[3].p!)}. Mỗi tuần cho em vài bài nhiều bước, yêu cầu em nói lại đề bằng lời của mình.` });
  const { tn, tl, essay } = s.types;
  const wr = { n: tl.n + essay.n, p: tl.n + essay.n ? ((tl.p ?? 0) * tl.n + (essay.p ?? 0) * essay.n) / (tl.n + essay.n) : null };
  if (tn.n >= 4 && wr.n >= 3 && tn.p! - wr.p! >= 0.25) out.push({ id: 'tu-luan', tone: 'nhac', title: 'Rèn phần tự luận', detail: `Trắc nghiệm em đạt ${pctText(tn.p!)}, tự luận đạt ${pctText(wr.p!)}. Tập cho em viết đủ phép tính, đơn vị và câu trả lời.` });
  const sat = s.rows.filter((r) => r.state === 'da-nop' || r.state === 'cho-cham');
  const blank = sat.filter((r) => r.questions >= 4 && r.answered !== undefined && (r.questions - r.answered) / r.questions >= 0.2);
  if (blank.length) out.push({ id: 'bo-trong', tone: 'nhac', title: 'Em hay bỏ trống câu', detail: `${blank.length} bài em bỏ trống từ 1/5 số câu trở lên. Nhắc em làm câu dễ trước, câu khó đánh dấu lại rồi quay lại làm.` });
  const fast = sat.filter((r) => r.minutes !== undefined && r.minutes < r.exam.durationMin * 0.35 && (r.score10 ?? 10) < 7);
  if (fast.length) out.push({ id: 'nhanh', tone: 'nhac', title: 'Nhắc em soát bài trước khi nộp', detail: `${fast.length} bài em nộp khi mới dùng khoảng 1/3 thời gian mà điểm dưới 7.` });
  const up = s.trends.filter((x) => x.trend === 'tang' && !(x.classDelta !== undefined && x.classDelta >= x.delta * 0.6)).sort((a, b) => b.delta - a.delta)[0];
  if (up) out.push({ id: `tang:${up.subject}`, tone: 'khen', title: `${subjectName(up.subject)}: điểm tăng ${vn1(up.delta)}, khen em`, detail: 'So các bài gần đây với các bài trước đó.', subject: up.subject });
  const top = [...known].sort((a, b) => b.p! - a.p!)[0];
  if (s.mean !== null && s.mean >= 9 && !low.length) out.push({ id: 'nang-cao', tone: 'khen', title: 'Giao thêm bài nâng cao', detail: `Em đạt trung bình ${vn1(s.mean)} điểm. Cho em thử câu Mức 3 hoặc nhờ em giúp bạn.` });
  else if (!out.some((x) => x.tone === 'khen') && top && top.p! >= 0.8) out.push({ id: 'manh', tone: 'khen', title: `Phần mạnh: “${top.label}”`, detail: `Em đạt ${pctText(top.p!)} số điểm. Khen em và dùng phần này để em tự tin hơn.` });
  if (!out.length && scores.length) out.push({ id: 'deu', tone: 'khen', title: 'Em đang học đều', detail: 'Chưa thấy phần nào yếu hẳn. Giữ nhịp ôn tập hằng tuần.' });
  return out.slice(0, 6);
}

/** Chọn câu cho bộ ôn: đúng kĩ năng em hay sai trước, rồi cùng mạch; câu dễ trước; bỏ câu em vừa làm trong đề và câu máy không chấm được. */
export function practicePick(items: readonly Item[], o: { topic: string; skills?: readonly string[]; used?: ReadonlySet<string>; max?: number }): string[] {
  const want = new Set(o.skills ?? []);
  const rank = { 'nhan-biet': 0, 'ket-noi': 1, 'van-dung': 2 } as const;
  return items
    .filter((i) => !EXAM_EXCLUDED_TYPES.includes(i.type) && !o.used?.has(i.id) && (i.skills ?? []).some((c) => want.has(c) || SKILL_BY_CODE[c]?.topic === o.topic))
    .map((i) => ({ i, hit: (i.skills ?? []).some((c) => want.has(c)) ? 0 : 1, lv: rank[i.difficulty ?? 'nhan-biet'] }))
    .sort((a, b) => a.hit - b.hit || a.lv - b.lv || a.i.id.localeCompare(b.i.id))
    .slice(0, o.max ?? 8).sort((a, b) => a.lv - b.lv).map((x) => x.i.id);
}
