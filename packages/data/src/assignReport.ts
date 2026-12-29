/**
 * Báo cáo bài giao (docs/BAO_CAO_BAI_GIAO.md) — hàm thuần, chạy được cả demo lẫn Supabase.
 * Nguồn: learning_events 'answered' (máy chủ chấm) có assignment_id = lần giao. Mỗi câu lấy kết quả LẦN CUỐI
 * (điểm bài) và LẦN ĐẦU (đúng ngay lần đầu). "Xong" = đã trả lời đủ mọi câu của bài; "muộn" = xong sau hạn nộp.
 * Câu không chấm (vẽ, ghi âm, viết, bình chọn): phải làm mới tính là xong bài, nhưng không tính vào điểm.
 * Gói câu hỏi, bài đọc: nguồn là báo cáo gói (v2.qpack_report) → buildQPackAssignmentReport.
 * Gói HTML5 giao riêng: sự kiện 'started' / 'completed' của gói → buildPackageAssignmentReport.
 */
import type { Assignment, LearningEvent, LessonInfo, Profile, QPackReport, SchoolTerms } from '@openedu/contracts';

/* ------------------------------ đợt báo cáo ------------------------------ */
export type ReportPeriod = 'ngay' | 'tuan' | 'thang' | 'hoc-ki';
export const PERIOD_LABEL: Record<ReportPeriod, string> = { ngay: 'Ngày', tuan: 'Tuần', thang: 'Tháng', 'hoc-ki': 'Học kì' };

const VN = 7 * 3_600_000;
const DAY = 86_400_000;
/** Ngày theo giờ Việt Nam: { y, m (1–12), d, dow (0 = CN) }. */
function vnParts(t: number) {
  const x = new Date(t + VN);
  return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), dow: x.getUTCDay() };
}
/** 0 giờ (giờ VN) của ngày y-m-d → mốc UTC. */
const vnMidnight = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) - VN;
const fmt = (t: number) => { const p = vnParts(t); return `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.y}`; };

/**
 * Khoảng thời gian của một đợt chứa ngày `at` (giờ Việt Nam). Tuần: thứ Hai → Chủ nhật.
 * Học kì: theo ngày quản trị đặt cho từng năm học (`terms`); năm chưa đặt thì HK I từ 01/09, HK II từ 16/01.
 * HK II kéo tới ngày bắt đầu HK I năm sau, nên kì nghỉ hè tính vào HK II.
 */
export function periodRange(kind: ReportPeriod, at: Date, terms?: SchoolTerms): { from: string; to: string; label: string } {
  const p = vnParts(at.getTime());
  let from: number; let to: number; let label: string;
  if (kind === 'ngay') {
    from = vnMidnight(p.y, p.m, p.d); to = from + DAY;
    label = `Ngày ${fmt(from)}`;
  } else if (kind === 'tuan') {
    const back = (p.dow + 6) % 7;
    from = vnMidnight(p.y, p.m, p.d) - back * DAY; to = from + 7 * DAY;
    label = `Tuần ${fmt(from)} – ${fmt(to - DAY)}`;
  } else if (kind === 'thang') {
    from = vnMidnight(p.y, p.m, 1); to = p.m === 12 ? vnMidnight(p.y + 1, 1, 1) : vnMidnight(p.y, p.m + 1, 1);
    label = `Tháng ${p.m}/${p.y}`;
  } else {
    const t = at.getTime();
    const own = (y: number, k: 'hk1' | 'hk2') => { const v = Date.parse(`${terms?.[`${y}-${y + 1}`]?.[k] ?? ''}T00:00:00+07:00`); return Number.isNaN(v) ? null : v; };
    const start = (y: number) => own(y, 'hk1') ?? vnMidnight(y, 9, 1);
    const sy = t >= start(p.y) ? p.y : p.y - 1; // năm học sy–sy+1
    const hk1From = start(sy); const hk2From = own(sy, 'hk2') ?? vnMidnight(sy + 1, 1, 16); const end = start(sy + 1);
    if (t < hk2From) { from = hk1From; to = hk2From; label = `Học kì I năm học ${sy}–${sy + 1}`; }
    else { from = hk2From; to = end; label = `Học kì II năm học ${sy}–${sy + 1}`; }
  }
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString(), label };
}

/** Lần giao thuộc đợt: ngày mở nằm trong đợt. */
export function inPeriod(a: Pick<Assignment, 'openAt'>, range: { from: string; to: string }): boolean {
  const t = Date.parse(a.openAt);
  return t >= Date.parse(range.from) && t < Date.parse(range.to);
}

/* ------------------------------ báo cáo một lần giao ------------------------------ */
export type StudentStatus = 'chua-lam' | 'dang-lam' | 'hoan-thanh';
export interface StudentResult {
  studentId: string;
  name: string;
  status: StudentStatus;
  /** Số câu đã trả lời / tổng số câu của bài. Gói câu hỏi không có số này (để 0), xem `attempts`. */
  answered: number;
  total: number;
  /** Điểm theo lần trả lời cuối của từng câu (câu nhiều ý tính điểm từng phần). */
  points: number;
  /** 0–100, làm tròn; null khi chưa trả lời câu nào. */
  percent: number | null;
  /** Số câu đúng ngay lần đầu. */
  firstTry: number;
  startedAt?: string;
  finishedAt?: string;
  /** Xong sau hạn nộp. */
  late: boolean;
  /** Quá hạn mà chưa xong. */
  overdue: boolean;
  /** Phút từ câu đầu tới câu cuối (ước lượng thời gian làm). */
  minutes?: number;
  /** Gói câu hỏi: số lần đã nộp. */
  attempts?: number;
  /** Gói câu hỏi: số câu viết chờ thầy/cô chấm (điểm còn có thể tăng). */
  pending?: number;
}
export interface QuestionResult { itemId: string; index: number; answered: number; correct: number; percent: number | null; /** Câu không chấm: chỉ đếm số em đã nộp. */ ungraded?: boolean }
/** Trang HTML5 trong bài giảng: số em đã làm xong, điểm trung bình (khi gói có báo điểm). */
export interface PackagePageResult { packageId: string; done: number; percent: number | null }
export interface AssignmentReport {
  assignment: Assignment;
  total: number;
  /** Số câu có chấm điểm (bài giảng). */
  graded?: number;
  students: StudentResult[];
  questions: QuestionResult[];
  pages?: PackagePageResult[];
  summary: { assigned: number; started: number; completed: number; late: number; overdue: number; avgPercent: number | null; /** Số em có câu chờ chấm (gói câu hỏi). */ pending?: number };
}

/** Câu của bài theo thứ tự trang (bài giảng); không có bài thì theo các câu HS đã trả lời. */
export function orderedItemIds(lesson: Pick<LessonInfo, 'slides'> | null | undefined, events: LearningEvent[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const add = (id?: string) => { if (id && !seen.has(id)) { seen.add(id); ids.push(id); } };
  for (const s of lesson?.slides ?? []) { add(s.itemId); for (const q of s.video?.questions ?? []) add(q.itemId); }
  if (!ids.length) for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) if (e.verb === 'answered' && e.objectType === 'item') add(e.objectId);
  return ids;
}

const scoreOf = (e: LearningEvent) => (typeof e.result?.score === 'number' ? Math.max(0, Math.min(1, e.result.score)) : e.result?.correct ? 1 : 0);

export function buildAssignmentReport(input: {
  assignment: Assignment;
  lesson?: Pick<LessonInfo, 'slides'> | null;
  /** HS của lớp (lọc theo assignment.studentIds nếu có). */
  students: Pick<Profile, 'id' | 'name'>[];
  events: LearningEvent[];
  /** Câu không chấm của bài (biết từ dạng câu); câu nào sự kiện ghi graded = false cũng được tính vào đây. */
  ungraded?: ReadonlySet<string>;
  now?: Date;
}): AssignmentReport {
  const { assignment: a } = input;
  const now = (input.now ?? new Date()).getTime();
  const evs = input.events.filter((e) => e.assignmentId === a.id && e.verb === 'answered' && e.objectType === 'item');
  const itemIds = orderedItemIds(input.lesson, evs);
  const total = itemIds.length;
  const inLesson = new Set(itemIds);
  const free = new Set([...(input.ungraded ?? []), ...evs.filter((e) => e.result?.graded === false).map((e) => e.objectId)]);
  const graded = itemIds.filter((id) => !free.has(id)).length;
  const due = a.dueAt ? Date.parse(a.dueAt) : null;
  const who = a.studentIds.length ? input.students.filter((s) => a.studentIds.includes(s.id)) : input.students;

  const byStudent = new Map<string, LearningEvent[]>();
  for (const e of evs) if (inLesson.has(e.objectId)) (byStudent.get(e.userId) ?? byStudent.set(e.userId, []).get(e.userId)!).push(e);

  const qAgg = new Map<string, { answered: number; correct: number }>();
  const students: StudentResult[] = who.map((s) => {
    const list = (byStudent.get(s.id) ?? []).sort((x, y) => x.at.localeCompare(y.at));
    const first = new Map<string, LearningEvent>();
    const last = new Map<string, LearningEvent>();
    let finishedAt: string | undefined;
    for (const e of list) {
      if (!first.has(e.objectId)) {
        first.set(e.objectId, e);
        if (first.size === total) finishedAt = e.at;
      }
      last.set(e.objectId, e);
    }
    let points = 0;
    let scored = 0;
    let firstTry = 0;
    for (const [id, e] of last) {
      const sc = free.has(id) ? 0 : scoreOf(e);
      if (!free.has(id)) scored++;
      points += sc;
      const q = qAgg.get(id) ?? { answered: 0, correct: 0 };
      q.answered++; if (sc >= 1) q.correct++;
      qAgg.set(id, q);
    }
    for (const [id, e] of first) if (!free.has(id) && scoreOf(e) >= 1) firstTry++;
    const answered = first.size;
    const status: StudentStatus = !answered ? 'chua-lam' : total > 0 && answered >= total ? 'hoan-thanh' : 'dang-lam';
    const startedAt = list[0]?.at;
    const endAt = list[list.length - 1]?.at;
    return {
      studentId: s.id, name: s.name, status, answered, total, points: Math.round(points * 100) / 100,
      percent: scored ? Math.round((points / Math.max(1, graded)) * 100) : null,
      firstTry,
      ...(startedAt ? { startedAt } : {}),
      ...(finishedAt ? { finishedAt } : {}),
      late: !!finishedAt && due !== null && Date.parse(finishedAt) > due,
      overdue: status !== 'hoan-thanh' && due !== null && now > due,
      ...(startedAt && endAt ? { minutes: Math.max(1, Math.round((Date.parse(endAt) - Date.parse(startedAt)) / 60_000)) } : {}),
    };
  });

  const questions: QuestionResult[] = itemIds.map((itemId, index) => {
    const q = qAgg.get(itemId) ?? { answered: 0, correct: 0 };
    if (free.has(itemId)) return { itemId, index, answered: q.answered, correct: 0, percent: null, ungraded: true };
    return { itemId, index, answered: q.answered, correct: q.correct, percent: q.answered ? Math.round((q.correct / q.answered) * 100) : null };
  });
  const pages = packagePages(input.events.filter((e) => e.assignmentId === a.id && who.some((s) => s.id === e.userId)));
  return { assignment: a, total, graded, students, questions, ...(pages.length ? { pages } : {}), summary: summarizeResults(students) };
}

const mean = (v: number[]) => (v.length ? Math.round((v.reduce((x, y) => x + y, 0) / v.length) * 100) : null);

/** Trang HTML5 trong bài giảng: sự kiện 'viewed' của gói có correct = true là em đã làm xong trang đó. */
function packagePages(events: LearningEvent[]): PackagePageResult[] {
  const by = new Map<string, Map<string, number | null>>();
  for (const e of events) {
    if (e.verb !== 'viewed' || e.objectType !== 'package' || !e.result?.correct) continue;
    const m = by.get(e.objectId) ?? by.set(e.objectId, new Map()).get(e.objectId)!;
    const s = e.result.score;
    m.set(e.userId, typeof s === 'number' ? Math.max(s, m.get(e.userId) ?? 0) : m.get(e.userId) ?? null);
  }
  return [...by].map(([packageId, m]) => ({ packageId, done: m.size, percent: mean([...m.values()].filter((x): x is number => x !== null)) }));
}

/** Gói HTML5 giao riêng: xong = gói báo xong hoặc em bấm “Em làm xong rồi”; điểm lấy lần cao nhất, gói không báo điểm thì để trống. */
export function buildPackageAssignmentReport(input: { assignment: Assignment; students: Pick<Profile, 'id' | 'name'>[]; events: LearningEvent[]; now?: Date }): AssignmentReport {
  const { assignment: a } = input;
  const now = (input.now ?? new Date()).getTime();
  const due = a.dueAt ? Date.parse(a.dueAt) : null;
  const evs = input.events.filter((e) => e.assignmentId === a.id && e.objectType === 'package' && e.objectId === a.targetId).sort((x, y) => x.at.localeCompare(y.at));
  const who = a.studentIds.length ? input.students.filter((s) => a.studentIds.includes(s.id)) : input.students;
  const students = who.map((s): StudentResult => {
    const mine = evs.filter((e) => e.userId === s.id);
    const done = mine.filter((e) => e.verb === 'completed');
    const scores = done.map((e) => e.result?.score).filter((x): x is number => typeof x === 'number');
    const best = scores.length ? Math.max(0, Math.min(1, Math.max(...scores))) : null;
    const status: StudentStatus = done.length ? 'hoan-thanh' : mine.length ? 'dang-lam' : 'chua-lam';
    const startedAt = mine[0]?.at;
    const finishedAt = done[0]?.at;
    return {
      studentId: s.id, name: s.name, status, answered: 0, total: 0, firstTry: 0, points: best ?? 0, percent: best === null ? null : Math.round(best * 100),
      ...(startedAt ? { startedAt } : {}), ...(finishedAt ? { finishedAt } : {}),
      late: !!finishedAt && due !== null && Date.parse(finishedAt) > due,
      overdue: status !== 'hoan-thanh' && due !== null && now > due,
      ...(startedAt && finishedAt ? { minutes: Math.max(1, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 60_000)) } : {}),
    };
  });
  return { assignment: a, total: 0, students, questions: [], summary: summarizeResults(students) };
}

export function summarizeResults(students: StudentResult[]): AssignmentReport['summary'] {
  const done = students.filter((s) => s.percent !== null);
  const pending = students.filter((s) => s.pending).length;
  return {
    assigned: students.length,
    started: students.filter((s) => s.status !== 'chua-lam').length,
    completed: students.filter((s) => s.status === 'hoan-thanh').length,
    late: students.filter((s) => s.late).length,
    overdue: students.filter((s) => s.overdue).length,
    avgPercent: done.length ? Math.round(done.reduce((t, s) => t + (s.percent ?? 0), 0) / done.length) : null,
    ...(pending ? { pending } : {}),
  };
}

/**
 * Gói câu hỏi, bài đọc: đổi báo cáo gói (thang 10, lấy lần làm TỐT NHẤT) sang cùng dạng với bài giảng.
 * "Xong" = đã nộp ít nhất một lần, dù đang làm lại. "Muộn" = lần nộp ĐẦU TIÊN sau hạn; báo cáo gói chỉ có lần nộp cuối,
 * nên em làm lại sau hạn cần thêm `firstAt` (id em → lúc nộp lần đầu), xem qpackRedoAfterDue.
 */
export function buildQPackAssignmentReport(input: { assignment: Assignment; report: QPackReport; firstAt?: Record<string, string>; now?: Date }): AssignmentReport {
  const { assignment: a, report } = input;
  const now = (input.now ?? new Date()).getTime();
  const due = a.dueAt ? Date.parse(a.dueAt) : null;
  const total = report.pack.itemIds.length;
  const students: StudentResult[] = report.students.map((s) => {
    const status: StudentStatus = s.attempts > 0 ? 'hoan-thanh' : s.inProgress ? 'dang-lam' : 'chua-lam';
    const first = input.firstAt?.[s.studentId] ?? (s.attempts === 1 ? s.lastAt : undefined);
    return {
      studentId: s.studentId, name: s.name, status, answered: 0, total, firstTry: 0,
      points: s.best ?? 0, percent: s.best === undefined ? null : Math.round(s.best * 10),
      ...(s.lastAt ? { finishedAt: s.lastAt } : {}),
      late: !!first && due !== null && Date.parse(first) > due,
      overdue: status !== 'hoan-thanh' && due !== null && now > due,
      attempts: s.attempts, ...(s.pending ? { pending: s.pending } : {}),
    };
  });
  const questions: QuestionResult[] = report.itemStats.map((q, index) => (
    { itemId: q.itemId, index, answered: q.done, correct: q.correct, percent: q.done ? Math.round((q.correct / q.done) * 100) : null }));
  return { assignment: a, total, students, questions, summary: summarizeResults(students) };
}

/** Em nộp nhiều lần mà lần cuối sau hạn: phải xem lần nộp đầu mới biết em có nộp muộn không. */
export function qpackRedoAfterDue(r: QPackReport): string[] {
  const due = r.dueAt ? Date.parse(r.dueAt) : NaN;
  return r.students.filter((s) => s.attempts > 1 && !!s.lastAt && Date.parse(s.lastAt) > due).map((s) => s.studentId);
}

/** Các lượt của cùng một chuỗi giao (lần đầu + các lần giao lại), theo thứ tự lượt. */
export function roundsOf(a: Assignment, all: Assignment[]): Assignment[] {
  const root = a.parentId ?? a.id;
  return all.filter((x) => x.id === root || x.parentId === root).sort((x, y) => (x.round ?? 1) - (y.round ?? 1) || x.openAt.localeCompare(y.openAt));
}

/** Em cần giao lại: chưa xong, hoặc điểm dưới ngưỡng (mặc định 80%). */
export function needsRetry(r: AssignmentReport, threshold = 80): string[] {
  return r.students.filter((s) => s.status !== 'hoan-thanh' || (s.percent !== null && s.percent < threshold)).map((s) => s.studentId);
}

