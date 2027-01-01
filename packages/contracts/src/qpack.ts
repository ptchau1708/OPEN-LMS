/**
 * Gói câu hỏi (docs/GOI_CAU_HOI.md): một nhóm câu trong Ngân hàng câu hỏi, có tên chủ đề / bài / nhóm bài và 1–3 mạch
 * kiến thức (chủ đề trong Danh mục kĩ năng). Câu vẫn là câu riêng của ngân hàng — dùng tiếp cho bài giảng, đề, Ôn thi…
 *
 * Giao gói cho lớp / từng em ở trang Giao bài (Assignment.targetType 'qpack'), kèm cài đặt: thời gian mỗi lần làm,
 * số lần làm, cho xem gợi ý, khi nào cho xem đáp án + lời giải. HS làm hết rồi nộp; máy chủ chấm, thang 10.
 */
import type { AnyResponse, Grade, Item, ItemType, SpellingMode, SpellingResult } from './items';
import type { SubjectId } from './subjects';
import type { StudentPackResult } from './profile';
import type { PassageEvidence, ReadingSkillStat } from './dochieu';

export interface QPack {
  id: string;
  /** Tên chủ đề / bài / nhóm bài, vd "Phân số — ôn tập chương 1". */
  title: string;
  subject: SubjectId;
  grade: Grade;
  /** 1–3 mạch kiến thức (tên chủ đề trong Danh mục kĩ năng của môn + lớp). */
  topics: string[];
  /** Câu theo thứ tự trong gói (id câu của Ngân hàng câu hỏi). */
  itemIds: string[];
  note?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  /** Số lần đã giao (danh sách của thầy/cô). */
  assigned?: number;
  /** Đã chia sẻ cho cả trường (SQL 45). undefined: máy chủ chưa có chức năng chia sẻ. */
  shared?: boolean;
}

export type QPackInput = Omit<QPack, 'id' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt' | 'assigned' | 'shared'> & { id?: string };

export const QPACK_MAX_ITEMS = 100;
export const QPACK_MAX_TOPICS = 3;

/** Khi nào HS được xem đáp án + lời giải chi tiết. */
export type QPackReveal = 'never' | 'each' | 'before-last' | 'after-all';

export const QPACK_REVEAL_LABEL: Record<QPackReveal, string> = {
  never: 'Không cho xem',
  each: 'Sau mỗi lần nộp',
  'before-last': 'Trước lần làm cuối',
  'after-all': 'Khi đã hết lượt hoặc hết hạn',
};

export const QPACK_REVEAL_HELP: Record<QPackReveal, string> = {
  never: 'Em chỉ biết câu nào đúng, câu nào sai.',
  each: 'Nộp xong là xem được đáp án và lời giải.',
  'before-last': 'Khi chỉ còn 1 lượt, em xem đáp án và lời giải rồi làm lần cuối.',
  'after-all': 'Làm hết các lượt (hoặc quá hạn) mới xem được.',
};

/** Cài đặt khi giao một gói câu hỏi. */
export interface QPackSettings {
  /** Thời gian cho MỖI lần làm (phút); 0 = không giới hạn. */
  timeLimitMin: number;
  /** Số lần làm; 0 = không giới hạn. Thầy/cô cho thêm lượt từng em. */
  maxAttempts: number;
  /** Cho bấm "Gợi ý" (hướng dẫn cách làm, không có đáp án) khi làm bài. */
  showHints: boolean;
  reveal: QPackReveal;
  /** Cách chấm chính tả cho mọi câu gõ chữ của gói; bỏ trống = theo cách chọn ở từng câu. */
  spelling?: SpellingMode;
}

export const QPACK_DEFAULT_SETTINGS: QPackSettings = { timeLimitMin: 20, maxAttempts: 5, showHints: true, reveal: 'before-last' };

/** Thời gian gợi ý: 1,5 phút mỗi câu, làm tròn 5 phút, 5–90 phút. */
export function qpackDefaultMinutes(questions: number): number {
  return Math.max(5, Math.min(90, Math.ceil((questions * 1.5) / 5) * 5));
}

/** Số lượt được làm (kể cả lượt thầy/cô cho thêm); null = không giới hạn. */
export function qpackAllowed(s: Pick<QPackSettings, 'maxAttempts'>, extra = 0): number | null {
  return s.maxAttempts > 0 ? s.maxAttempts + Math.max(0, extra) : null;
}

/**
 * Được xem đáp án + lời giải chưa. `used` = số lần đã nộp; `closed` = đã quá hạn.
 * 'before-last' khi chỉ được làm 1 lần (hoặc không giới hạn) thì không có "lần cuối" để chờ: coi như 'after-all' / 'each'.
 */
export function qpackCanReveal(s: Pick<QPackSettings, 'reveal' | 'maxAttempts'>, used: number, extra = 0, closed = false): boolean {
  if (used < 1) return false;
  const allowed = qpackAllowed(s, extra);
  const left = allowed === null ? null : Math.max(0, allowed - used);
  switch (s.reveal) {
    case 'never': return false;
    case 'each': return true;
    case 'before-last': return allowed === null ? true : allowed < 2 ? left === 0 || closed : left! <= 1 || closed;
    case 'after-all': return left === 0 || closed;
    default: return false;
  }
}

/** Kiểm tra cài đặt trước khi giao; trả về câu báo lỗi đầu tiên hoặc null. */
export function qpackSettingsError(s: QPackSettings): string | null {
  if (!Number.isInteger(s.timeLimitMin) || s.timeLimitMin < 0 || s.timeLimitMin > 180) return 'Thời gian mỗi lần làm từ 0 (không giới hạn) đến 180 phút.';
  if (!Number.isInteger(s.maxAttempts) || s.maxAttempts < 0 || s.maxAttempts > 50) return 'Số lần làm từ 0 (không giới hạn) đến 50.';
  if (!QPACK_REVEAL_LABEL[s.reveal]) return 'Chưa chọn khi nào cho xem đáp án.';
  return null;
}

/** Kiểm tra gói trước khi lưu. */
export function qpackError(p: Pick<QPack, 'title' | 'topics' | 'itemIds'>): string | null {
  const t = p.title.trim();
  if (!t) return 'Gói câu hỏi cần có tên (chủ đề / bài / nhóm bài).';
  if (t.length > 150) return 'Tên gói tối đa 150 kí tự.';
  if (p.topics.length < 1) return 'Chọn ít nhất 1 mạch kiến thức.';
  if (p.topics.length > QPACK_MAX_TOPICS) return 'Chọn tối đa 3 mạch kiến thức.';
  if (!p.itemIds.length) return 'Gói chưa có câu hỏi nào.';
  if (p.itemIds.length > QPACK_MAX_ITEMS) return `Một gói tối đa ${QPACK_MAX_ITEMS} câu.`;
  if (new Set(p.itemIds).size !== p.itemIds.length) return 'Gói có câu bị lặp.';
  return null;
}

/* =============================== học sinh =============================== */
export interface QPackAttemptRow {
  attemptId: string;
  attemptNo: number;
  /** Thang 10. */
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  durationMs: number;
  submittedAt: string;
  /** Số câu viết chờ thầy/cô chấm. */
  pending?: number;
  /** Số câu viết thầy/cô đã chấm (SQL 65). */
  graded?: number;
}

/** Trạng thái một bài giao gói câu hỏi của em. */
export interface QPackState {
  assignmentId: string;
  /** Tên bài giao (thầy/cô đặt) và tên gói. */
  title: string;
  packTitle: string;
  subject: SubjectId;
  grade: Grade;
  topics: string[];
  questions: number;
  settings: QPackSettings;
  openAt: string;
  dueAt?: string | null;
  /** Đã quá hạn. */
  overdue: boolean;
  /** Quá hạn và thầy/cô khóa bài: không bắt đầu lần mới. */
  locked: boolean;
  attempts: QPackAttemptRow[];
  /** null = không giới hạn. */
  attemptsLeft: number | null;
  best?: { attemptId: string; score: number };
  inProgress?: { attemptId: string; deadlineAt: string | null };
  /** Đang được xem đáp án + lời giải (theo cài đặt). */
  canReveal: boolean;
  /** Bắt đầu được lần mới (hoặc làm tiếp lần đang dở). */
  canStart: boolean;
}

export interface QPackSession {
  attemptId: string;
  assignmentId: string;
  title: string;
  attemptNo: number;
  startedAt: string;
  /** null = không giới hạn thời gian. */
  deadlineAt: string | null;
  serverNow: string;
  showHints: boolean;
  /** Câu không có đáp án, không có lời giải; có gợi ý khi được phép. */
  items: Item[];
  answers: Record<string, { response: AnyResponse; ms: number }>;
}

export interface QPackItemResult {
  itemId: string;
  type: ItemType;
  answered: boolean;
  correct: boolean;
  /** 0..1 (có điểm từng phần). */
  fraction: number;
  /** Điểm câu này trên thang 10 của cả bài. */
  earned: number;
  points: number;
  /** Câu thầy/cô chấm (Trả lời viết) mà chưa chấm. */
  pending?: boolean;
  /** Thầy/cô đã chấm / sửa kết quả câu này. */
  manual?: boolean;
  /** Kết quả máy chấm trước khi thầy/cô sửa (0..1). */
  autoFraction?: number;
  /** Nhận xét của thầy/cô cho câu này. */
  comment?: string;
  spelling?: SpellingResult;
}

/** Thầy/cô chấm / sửa một câu: tỉ lệ điểm 0 · 0,25 · 0,5 · 0,75 · 1 (null = về kết quả máy chấm). */
export interface QPackItemGrade {
  fraction: number | null;
  comment?: string;
}
export const QPACK_GRADE_STEPS = [0, 0.25, 0.5, 0.75, 1] as const;

export interface QPackResult {
  attemptId: string;
  assignmentId: string;
  title: string;
  attemptNo: number;
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  durationMs: number;
  submittedAt: string;
  items: QPackItemResult[];
  /** Số câu viết chờ thầy/cô chấm. */
  pending?: number;
  /** Lần thầy/cô đã chấm đủ câu viết: em làm nhiều lần thì chấm một lần là xong (SQL 65). */
  gradedNo?: number;
  responses: Record<string, AnyResponse>;
  /** Có khi được xem đáp án (HS theo cài đặt; thầy/cô luôn có). */
  keys?: Record<string, unknown>;
  explanations?: Record<string, string>;
  /** Bằng chứng trong bài đọc (đoạn + câu trích) — có khi được xem đáp án. SQL 34. */
  evidence?: Record<string, PassageEvidence>;
  canReveal: boolean;
  best: number;
}

/* =============================== thầy/cô =============================== */
export interface QPackReportRow {
  studentId: string;
  name: string;
  attempts: number;
  /** null = không giới hạn. */
  attemptsLeft: number | null;
  extra: number;
  best?: number;
  last?: number;
  lastAt?: string;
  inProgress: boolean;
  /** Số câu viết còn chờ chấm. Làm nhiều lần thì chấm đủ một lần là hết chờ (SQL 65). */
  pending?: number;
  /** Lần đã chấm đủ câu viết (mới nhất). */
  gradedNo?: number;
  /** Kết quả từng câu ở lần làm tốt nhất (id câu → 0..1); câu chờ chấm không có. SQL 34. */
  bestItems?: Record<string, number>;
}

export interface QPackReport {
  assignmentId: string;
  title: string;
  pack: Pick<QPack, 'id' | 'title' | 'subject' | 'grade' | 'topics' | 'itemIds'>;
  settings: QPackSettings;
  dueAt?: string | null;
  /** Bài đang được rút lại (SQL 51). */
  withdrawnAt?: string;
  students: QPackReportRow[];
  /** Tỉ lệ đúng từng câu (lần làm tốt nhất của mỗi em). */
  itemStats: { itemId: string; type: ItemType; done: number; correct: number }[];
}

/** Thông tin rút gọn cho nhiệm vụ trang Hôm nay (theo id bài giao). */
export interface QPackTaskInfo {
  subject: SubjectId;
  questions: number;
  attempts: number;
  attemptsLeft: number | null;
  best?: number;
}

export interface QPackService {
  /* thầy/cô */
  /** Hồ sơ học sinh: các bài giao gói câu hỏi / đọc hiểu của một em (thầy/cô). */
  studentHistory(studentId: string): Promise<StudentPackResult[]>;
  /** Hồ sơ học sinh: kĩ năng đọc (câu gắn tag kn:…) gộp từ lần làm tốt nhất của mỗi bài giao (thầy/cô). SQL 34. */
  readingSkills(studentId: string): Promise<ReadingSkillStat[]>;
  list(filter?: { subject?: SubjectId; grade?: Grade }): Promise<QPack[]>;
  get(id: string): Promise<QPack>;
  save(input: QPackInput): Promise<QPack>;
  remove(id: string): Promise<void>;
  report(assignmentId: string): Promise<QPackReport>;
  studentAttempts(assignmentId: string, studentId: string): Promise<QPackAttemptRow[]>;
  /** Cho em làm thêm `add` lượt. */
  grant(assignmentId: string, studentId: string, add?: number): Promise<void>;
  /** Chấm câu viết / sửa kết quả máy chấm từng câu của một lần làm; tính lại điểm. SQL 33. */
  gradeItems(attemptId: string, grades: Record<string, QPackItemGrade>): Promise<QPackResult>;
  /* học sinh */
  state(assignmentId: string): Promise<QPackState>;
  start(assignmentId: string): Promise<QPackSession>;
  saveAnswer(attemptId: string, itemId: string, answer: { response: AnyResponse; ms: number }): Promise<void>;
  submit(attemptId: string): Promise<QPackResult>;
  result(attemptId: string): Promise<QPackResult>;
  taskInfo(assignmentIds: string[]): Promise<Record<string, QPackTaskInfo>>;
}

/* ---------- gợi ý không được lộ đáp án ---------- */
const normText = (s: string): string => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COMMON = new Set(['đúng', 'sai', 'có', 'không']);

/**
 * Gợi ý cách làm có lộ đáp án không? Trả về chữ đáp án bị lộ (để nhắc thầy/cô) hoặc null.
 * Chỉ dò dạng có đáp án chữ: Chọn 1 / nhiều đáp án, Điền đáp án; bỏ qua đáp án quá ngắn (1 kí tự) và Đúng/Sai.
 */
export function hintLeak(it: Item): string | null {
  const hint = normText(it.hint ?? '');
  if (!hint) return null;
  if (/đáp án (đúng )?(là|:)|chọn (đáp án )?[a-f]\b/u.test(hint)) return 'đáp án';
  const answers: string[] = [];
  if (it.type === 'MCQ') {
    const o = it.payload.options.find((x) => x.id === it.key?.correct);
    if (o?.text) answers.push(o.text);
  } else if (it.type === 'MCQ_MULTIPLE') {
    for (const o of it.payload.options) if (o.text && it.key?.correct.includes(o.id)) answers.push(o.text);
  } else if (it.type === 'SHORT_ANSWER') {
    answers.push(...(it.key?.accepted ?? []));
  }
  for (const a of answers) {
    const x = normText(a);
    if (x.length < 2 || COMMON.has(x)) continue;
    if (new RegExp(`(^|[^\\p{L}\\p{N}])${escRe(x)}($|[^\\p{L}\\p{N}])`, 'u').test(hint)) return a.trim();
  }
  return null;
}
