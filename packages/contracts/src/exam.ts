/**
 * Phase 6 — Đề kiểm tra theo ma trận (kiểu TT27) và làm bài trực tuyến có chống gian lận nhẹ (docs/PHASE6_EXAM.md).
 *
 * Ma trận: hàng = mạch kiến thức / nhóm kĩ năng, cột = 3 mức (Mức 1 nhận biết, Mức 2 kết nối, Mức 3 vận dụng),
 * ô = số câu trắc nghiệm (TN) + tự luận ngắn (TL) và điểm mỗi câu. Mức của câu hỏi: thẻ `muc:1|2|3` (ưu tiên)
 * hoặc `difficulty` (nhan-biet → 1, ket-noi → 2, van-dung → 3); câu không có cả hai coi là Mức 1 (ước lượng).
 */
import type { AnyResponse, Grade, Item } from './items';
import type { SubjectId } from './subjects';
import type { Tt27TermId } from './engagement';
import type { Profile } from './users';
import type { StudentExamResult } from './profile';
import type { GuardSettings } from './guard';

export type ExamLevel = 1 | 2 | 3;
export const EXAM_LEVELS: ExamLevel[] = [1, 2, 3];
export const EXAM_LEVEL_LABEL: Record<ExamLevel, string> = { 1: 'Mức 1', 2: 'Mức 2', 3: 'Mức 3' };
export const EXAM_LEVEL_HINT: Record<ExamLevel, string> = { 1: 'Nhận biết', 2: 'Kết nối', 3: 'Vận dụng' };

/** tn = trắc nghiệm (chọn, nối, sắp xếp, kéo thả…), tl = tự luận ngắn (điền số / từ). */
export type ExamQType = 'tn' | 'tl';
export const EXAM_QTYPE_LABEL: Record<ExamQType, string> = { tn: 'trắc nghiệm', tl: 'tự luận' };

export interface MatrixRow {
  id: string;
  /** Tên mạch kiến thức hiển thị trên đề, vd 'Phân số'. */
  label: string;
  /** Mã kĩ năng (SKILLS) thuộc hàng này — câu hỏi khớp nếu có ít nhất một mã trùng. */
  skills: string[];
}

export interface MatrixCell {
  tn: number;
  tl: number;
  /** Điểm mỗi câu (bội của 0,25). */
  points: number;
  /** Điểm mỗi câu tự luận khi khác câu trắc nghiệm cùng ô; thiếu = như `points`. */
  pointsTl?: number;
}
/** Điểm mỗi câu của một dạng trong ô. */
export const cellPoints = (c: MatrixCell, qtype: ExamQType): number => Math.max(0, (qtype === 'tl' ? c.pointsTl ?? c.points : c.points) || 0);

/** Khóa ô: `${rowId}:${level}`. */
export function cellKey(rowId: string, level: ExamLevel): string {
  return `${rowId}:${level}`;
}

export interface ExamMatrix {
  id: string;
  title: string;
  subject: SubjectId;
  grade: Grade;
  termId?: Tt27TermId;
  rows: MatrixRow[];
  cells: Record<string, MatrixCell>;
  /** Thời gian làm bài gợi ý (phút). */
  durationMin: number;
  ownerId?: string;
  updatedAt?: string;
}

export interface ExamSlot {
  id: string;
  /** Số thứ tự câu trên đề (1…). */
  no: number;
  rowId: string;
  level: ExamLevel;
  qtype: ExamQType;
  points: number;
  /** null = chưa có câu phù hợp trong ngân hàng (thiếu). */
  itemId: string | null;
}

export type ExamVariant = 'A' | 'B';

/** Hai đề A/B cùng cấu trúc ô (cùng id slot), khác câu khi ngân hàng đủ. */
export interface ExamPaper {
  A: ExamSlot[];
  B: ExamSlot[];
}

export interface ExamShortfall {
  rowId: string;
  rowLabel: string;
  level: ExamLevel;
  qtype: ExamQType;
  /** Số câu còn thiếu cho đề A. */
  missing: number;
  /** Số câu đề B phải dùng lại của đề A (ngân hàng không đủ câu khác). */
  reusedInB: number;
  /** "Thiếu 2 câu Mức 3 – Phân số (tự luận)". */
  message: string;
}

export interface GenerateResult {
  paper: ExamPaper;
  shortfalls: ExamShortfall[];
}

export type ExamResultsPolicy = 'immediate' | 'after-release';

/* ================= tự luận dài — thầy/cô chấm tay ================= */
/**
 * Câu tự luận dài (bài giải trình bày, đoạn văn…): HS gõ bài và/hoặc tải ảnh / PDF; GV chấm tay ở trang Kết quả,
 * máy cộng với điểm phần máy chấm. Chưa chấm xong thì chưa có điểm thang 10 (HS thấy "chờ chấm phần tự luận").
 */
export interface ExamEssay {
  id: string;
  prompt: string;
  /** Ảnh minh hoạ (URL / dataURL), tuỳ chọn. */
  image?: string;
  /** Điểm tối đa (bội 0,25). */
  points: number;
  /** Hướng dẫn chấm / bài giải mẫu — CHỈ GV (không gửi xuống máy HS). */
  guide?: string;
  /** HS gõ bài trên máy. */
  allowText: boolean;
  /** HS tải ảnh chụp / tệp PDF bài làm. */
  allowFiles: boolean;
  /** Số dòng kẻ để làm bài trên đề in (mặc định 8). */
  lines?: number;
}
export const ESSAY_MAX_FILES = 6;
export const ESSAY_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const ESSAY_TEXT_MAX = 20000;

export interface ExamEssayFile {
  /** Đường dẫn trong kho (Supabase: bucket exam-files). */
  path?: string;
  /** Đường dẫn xem (có ký hạn) / dataURL (demo). */
  url: string;
  name: string;
  kind: 'image' | 'pdf';
  bytes: number;
}

export interface ExamEssayAnswer {
  text?: string;
  files: ExamEssayFile[];
  savedAt: string;
}

export interface ExamEssayGrade {
  points: number;
  comment?: string;
  gradedBy?: string;
  gradedAt: string;
}

/* ================= thứ tự câu, mã đề, trang in ================= */
/** Thứ tự câu trong mỗi phần: theo ma trận (mạch → mức), theo mức (1 → 3), theo dạng câu. */
export type ExamSortMode = 'matrix' | 'level' | 'type' | 'manual';
export const EXAM_SORT_LABEL: Record<ExamSortMode, string> = { matrix: 'Theo mạch nội dung (như ma trận)', level: 'Theo mức (Mức 1 → Mức 3)', type: 'Theo dạng câu hỏi', manual: 'Thầy/cô tự sắp' };
/** Xáo câu khi trộn mã đề: không xáo · trong cả phần · trong từng nhóm (cùng mức / cùng dạng / cùng mạch). */
export type ExamShuffleMode = 'none' | 'part' | 'group';

export interface ExamCodesConfig {
  /** Số mã đề (1–10). */
  count: number;
  /** Mã đầu (vd 101); các mã sau tăng dần. */
  first: number;
  /** Đề gốc để trộn. */
  base: ExamVariant;
  shuffle: ExamShuffleMode;
  shuffleOptions: boolean;
  /** Hạt giống trộn ("Trộn lại" đổi số này). */
  seed: number;
}

export interface ExamPrintSetup {
  /** Dòng trên cùng bên trái, vd "PHÒNG GD&ĐT HUYỆN …". */
  authority: string;
  school: string;
  /** Vd "BÀI KIỂM TRA CUỐI HỌC KÌ I". */
  examName: string;
  /** Vd "Năm học 2026 – 2027". */
  schoolYear: string;
  fontFamily: 'Times New Roman' | 'Arial';
  /** Cỡ chữ (pt). */
  fontSize: 12 | 13 | 14;
  margins: 'hep' | 'vua' | 'rong';
  /** Họ và tên, Lớp, Số báo danh. */
  studentInfo: boolean;
  /** Khung Điểm / Nhận xét. */
  scoreBox: boolean;
  /** Chữ kí giám thị / người chấm. */
  signatures: boolean;
  /** Hiện điểm từng câu trên đề. */
  showPoints: boolean;
  /** Số dòng kẻ cho câu tự luận dài (khi câu không ghi riêng). */
  essayLines: number;
  /** Số trang ở chân trang (Word). */
  pageNumbers: boolean;
  /** Đáp án kèm hướng dẫn chấm / lời giải. */
  keyGuide: boolean;
}

export interface ExamSetup {
  sort?: ExamSortMode;
  codes?: ExamCodesConfig;
  print?: ExamPrintSetup;
  /** Đề này nhân bản từ đề nào. */
  copyOf?: string;
}

export interface Exam {
  id: string;
  title: string;
  matrixId?: string;
  subject: SubjectId;
  grade: Grade;
  termId?: Tt27TermId;
  classId: string;
  /** Rỗng / không có = cả lớp. */
  studentIds?: string[];
  durationMin: number;
  openAt: string;
  closeAt: string;
  resultsPolicy: ExamResultsPolicy;
  releasedAt?: string | null;
  /** Số lần làm mặc định (1). GV cho làm lại từng em bằng allowRetake. */
  maxAttempts: number;
  /** 'A' = mọi em làm đề A; 'AB' = máy chia ngẫu nhiên đề A hoặc B cho từng em. */
  onlineVariants: 'A' | 'AB';
  /** Đề giao trước khi có chế độ phòng thi: gợi ý bật toàn màn hình khi bắt đầu. */
  fullscreenPrompt: boolean;
  /** Chế độ phòng thi (SQL 60). Không có = đề cũ, chỉ ghi chú nhẹ như trước. */
  guard?: GuardSettings;
  status: 'draft' | 'published';
  /** Tên hàng của ma trận lúc ra đề (để báo cáo theo ô). */
  rows: { id: string; label: string }[];
  paper: ExamPaper;
  /** Câu tự luận dài (GV chấm), sau phần máy chấm. */
  essays?: ExamEssay[];
  /** Thứ tự câu, mã đề, cài đặt trang in. */
  setup?: ExamSetup;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  /** Lúc thầy/cô rút đề lại (SQL 54): học sinh không thấy đề và điểm, bài làm vẫn giữ. */
  withdrawnAt?: string;
}

/* ================= chống gian lận nhẹ ================= */
export type IntegrityKind = 'blur' | 'hidden' | 'fullscreen-exit' | 'paste-blocked' | 'duplicate-session' | 'resume';

export interface IntegrityEvent {
  kind: IntegrityKind;
  at: string;
  /** Thời gian rời màn hình (ms) — có ở sự kiện quay lại. */
  awayMs?: number;
  /** id câu đang làm. */
  itemId?: string;
}

export interface IntegritySummary {
  leaves: number;
  awayMs: number;
  fullscreenExits: number;
  pasteBlocked: number;
  duplicateSessions: number;
  resumes: number;
  /** Số câu trả lời nhanh bất thường (< FAST_ANSWER_MS với câu đã trả lời). */
  fastAnswers: number;
  /** Cả bài nộp trong < 25% thời gian và đúng ≥ 90%. */
  veryFastFinish: boolean;
  /** Câu mô tả trung tính cho GV: "Rời màn hình 3 lần (tổng 1 phút 20 giây)". Rỗng = không có gì đáng chú ý. */
  lines: string[];
  /** Mốc thời gian (để GV xem lại), mới trước, tối đa 50. */
  timeline: IntegrityEvent[];
}

/* ================= bài làm ================= */
export interface ExamAnswer {
  response: AnyResponse;
  /** Tổng thời gian em ở câu này (ms, máy đo). */
  ms: number;
  flagged?: boolean;
  savedAt: string;
}

export type ExamAttemptStatus = 'in-progress' | 'submitted';

export interface ExamItemResult {
  itemId: string;
  slotId: string;
  correct: boolean;
  /** 0..1 */
  score: number;
  /** Điểm đạt được (= score × points). */
  earned: number;
  points: number;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  studentId: string;
  attemptNo: number;
  variant: ExamVariant;
  seed: number;
  startedAt: string;
  deadlineAt: string;
  submittedAt?: string | null;
  /** true = hết giờ, máy tự nộp. */
  autoSubmitted?: boolean;
  status: ExamAttemptStatus;
  answers: Record<string, ExamAnswer>;
  integrity: IntegrityEvent[];
  /** Có sau khi chấm (chỉ GV / server). */
  results?: ExamItemResult[];
  /** Tổng điểm (phần máy chấm + phần tự luận đã chấm). */
  score?: number;
  maxScore?: number;
  /** Điểm thang 10 làm tròn kiểu KTĐK (số nguyên 0–10). Chưa có khi phần tự luận chưa chấm xong. */
  score10?: number;
  retakeAllowed?: boolean;
  /** Bài tự luận dài của em (theo id câu tự luận). */
  essayAnswers?: Record<string, ExamEssayAnswer>;
  /** Điểm + nhận xét GV cho từng câu tự luận. */
  essayGrades?: Record<string, ExamEssayGrade>;
  /** Đã nộp nhưng còn câu tự luận chưa chấm. */
  essayPending?: boolean;
}

/** Thẻ đề trên trang Hôm nay của HS. */
export interface ExamStudentCard {
  examId: string;
  title: string;
  subject: SubjectId;
  durationMin: number;
  openAt: string;
  closeAt: string;
  questions: number;
  state: 'upcoming' | 'open' | 'in-progress' | 'submitted' | 'closed';
  /** Có thể xem điểm. */
  resultReady: boolean;
  canRetake: boolean;
  guard?: GuardSettings;
}

/** Phiên làm bài gửi xuống máy HS: KHÔNG có đáp án, câu và lựa chọn đã xáo theo `seed`. */
export interface ExamSession {
  exam: Pick<Exam, 'id' | 'title' | 'subject' | 'grade' | 'durationMin' | 'closeAt' | 'resultsPolicy' | 'fullscreenPrompt' | 'guard'>;
  attemptId: string;
  attemptNo: number;
  variant: ExamVariant;
  seed: number;
  startedAt: string;
  deadlineAt: string;
  /** Thời gian máy chủ lúc trả về (để tính lệch đồng hồ). */
  serverNow: string;
  /** Câu theo thứ tự hiển thị cho em này. */
  items: Item[];
  points: Record<string, number>;
  answers: Record<string, ExamAnswer>;
  status: ExamAttemptStatus;
  /** Bài đang mở ở một máy/tab khác cách đây < 45 giây. */
  otherSession: boolean;
  /** Câu tự luận dài (không có hướng dẫn chấm), sau các câu máy chấm. */
  essays?: Omit<ExamEssay, 'guide'>[];
  essayAnswers?: Record<string, ExamEssayAnswer>;
}

export interface ExamStudentResult {
  examId: string;
  title: string;
  released: boolean;
  /** Khi chưa công bố chỉ có `submittedAt`. */
  submittedAt?: string | null;
  score10?: number;
  score?: number;
  maxScore?: number;
  correct?: number;
  total?: number;
  /** Đúng/chưa đúng theo số câu (thứ tự em đã làm). */
  perQuestion?: { no: number; correct: boolean }[];
  /** Còn câu tự luận chưa chấm: chưa có điểm thang 10. */
  essayPending?: boolean;
  /** Điểm phần máy chấm. */
  autoScore?: number;
  autoMax?: number;
  /** Câu tự luận: điểm + nhận xét (khi đã chấm). */
  essays?: { id: string; no: number; points: number; earned?: number; comment?: string }[];
  /** Kết quả này của lần làm thứ mấy, em đã làm mấy lần. */
  attemptNo?: number;
  attempts?: number;
}

/* ================= báo cáo GV ================= */
export interface ExamReportStudent {
  student: Profile;
  attempt: ExamAttempt | null;
  /** Mọi lần làm, mới trước (chỉ có khi em làm từ 2 lần). `attempt` là lần được tính điểm. */
  tries?: ExamAttempt[];
  /** Gợi ý mức (T ≥ 9 · H ≥ 5 · C) — GV quyết định. */
  level?: 'T' | 'H' | 'C';
  integrity: IntegritySummary | null;
  /** Đang làm và đã quá hạn (chưa nộp). */
  overdue: boolean;
}

export interface ExamReportQuestion {
  slotId: string;
  no: number;
  variant: ExamVariant;
  itemId: string;
  rowId: string;
  level: ExamLevel;
  qtype: ExamQType;
  /** Số em làm câu này. */
  n: number;
  /** Độ khó p = điểm TB 0..1 (null khi chưa ai làm). */
  p: number | null;
}

export interface ExamReportCell {
  rowId: string;
  rowLabel: string;
  level: ExamLevel;
  n: number;
  p: number | null;
}

export interface ExamReport {
  exam: Exam;
  students: ExamReportStudent[];
  /** Em có bài làm nhưng không còn trong danh sách (chuyển lớp, bỏ khỏi đề): xem được bài, không tính vào số liệu của lớp. */
  others?: ExamReportStudent[];
  submitted: number;
  inProgress: number;
  notStarted: number;
  /** Số em theo điểm 0..10. */
  distribution: number[];
  /** Số bài còn câu tự luận chưa chấm. */
  essayPending?: number;
  mean: number | null;
  questions: ExamReportQuestion[];
  cells: ExamReportCell[];
}

/** Điểm KTĐK dùng cho gợi ý TT27. */
export interface ExamScoreEntry {
  examId: string;
  title: string;
  subject: SubjectId;
  termId?: Tt27TermId;
  score10: number;
  at: string;
}

export interface ExamFilter {
  classId?: string;
  status?: Exam['status'];
}

/** Một mã đề (trộn từ đề gốc): thứ tự câu + thứ tự lựa chọn MCQ. */
export interface ExamCodePaper {
  code: string;
  /** Câu theo thứ tự trên mã đề này (no = số câu). */
  slots: ExamSlot[];
  /** itemId → id lựa chọn theo thứ tự hiển thị (chỉ câu chọn đáp án). */
  options: Record<string, string[]>;
}

/**
 * Dịch vụ đề kiểm tra — tách khỏi DataSource: `getExamService(ds)` / hook `useExamService()`.
 * Demo: localStorage (chung kho với DemoDataSource). Supabase: bảng v2.exam_* + RPC exam_* + Edge Function grade (action exam-finalize).
 */
/* ================= thống kê dài hạn (SQL 64, docs/THONG_KE_KIEM_TRA.md) ================= */
/** Một câu của đề, đủ để thống kê: không có đề bài, đáp án. */
export interface ExamStatsQuestion {
  variant: ExamVariant;
  slotId: string;
  no: number;
  itemId: string;
  rowId: string;
  level: ExamLevel;
  qtype: ExamQType;
  points: number;
  /** Mã kĩ năng của câu, kĩ năng chính đứng đầu. */
  skills?: string[];
}
export interface ExamStatsExam {
  id: string;
  title: string;
  subject: SubjectId;
  grade: Grade;
  termId?: Tt27TermId;
  classId: string;
  className?: string;
  openAt: string;
  closeAt: string;
  durationMin: number;
  studentIds?: string[];
  withdrawn?: boolean;
  rows: { id: string; label: string }[];
  questions?: ExamStatsQuestion[];
  essays?: { id: string; points: number; text: string }[];
  /** Điểm trung bình, số em có điểm của cả lớp (chỉ khi xem một em). */
  classMean?: number;
  classDone?: number;
}
/** Lần làm mới nhất của một em ở một đề. */
export interface ExamStatsAttempt {
  id: string;
  examId: string;
  studentId: string;
  attemptNo: number;
  variant: ExamVariant;
  status: ExamAttemptStatus;
  startedAt: string;
  deadlineAt: string;
  submittedAt?: string;
  score?: number;
  maxScore?: number;
  score10?: number;
  essayPending?: boolean;
  /** Số câu máy chấm em đã trả lời. */
  answered?: number;
  /** Mã ô câu → 0..1. */
  results?: Record<string, number>;
  /** Mã câu tự luận dài → điểm thầy/cô cho. */
  essays?: Record<string, number>;
}
export interface ExamStatsStudent {
  id: string;
  name: string;
  joinedAt?: string;
  /** Em không còn trong lớp nhưng có bài làm. */
  left?: boolean;
}
export interface ExamStatsRaw {
  exams: ExamStatsExam[];
  attempts: ExamStatsAttempt[];
  students: ExamStatsStudent[];
}

export interface ExamService {
  /** Dữ liệu thống kê mọi đề đã giao của một lớp (thầy/cô của lớp). */
  classStats(classId: string): Promise<ExamStatsRaw>;
  /** Mọi đề của một em qua các năm, kèm điểm trung bình của lớp (hồ sơ học sinh). */
  pupilStats(studentId: string): Promise<ExamStatsRaw>;
  /** Hồ sơ học sinh: các đề kiểm tra của một em (thầy/cô). */
  studentHistory(studentId: string): Promise<StudentExamResult[]>;
  /* ma trận */
  listMatrices(): Promise<ExamMatrix[]>;
  saveMatrix(m: ExamMatrix): Promise<ExamMatrix>;
  deleteMatrix(id: string): Promise<void>;
  /** Sinh đề A/B từ ngân hàng (có đáp án — chỉ GV); tránh câu đã dùng trong 60 ngày. */
  generate(matrix: ExamMatrix, opts?: { seed?: number; classId?: string }): Promise<GenerateResult>;
  /** Câu có thể thay vào một ô (cùng hàng, mức, dạng), câu chưa dùng gần đây trước. */
  candidates(matrix: ExamMatrix, slot: ExamSlot, exclude: string[]): Promise<Item[]>;
  /** itemId → số lần dùng trong các đề 60 ngày qua (để ưu tiên câu lâu chưa dùng). */
  recentUse(): Promise<Record<string, number>>;
  /* đề */
  listExams(filter?: ExamFilter): Promise<Exam[]>;
  getExam(id: string): Promise<Exam | null>;
  saveExam(e: Exam): Promise<Exam>;
  deleteExam(id: string): Promise<void>;
  /** Rút lại (on) / hiện lại đề (SQL 54). */
  withdrawExam(id: string, on: boolean): Promise<void>;
  getReport(examId: string): Promise<ExamReport>;
  releaseResults(examId: string): Promise<Exam>;
  allowRetake(examId: string, studentId: string): Promise<void>;
  /* học sinh */
  listMyExams(studentId: string): Promise<ExamStudentCard[]>;
  /** Bắt đầu hoặc tiếp tục. `sessionId` ngẫu nhiên mỗi tab — phát hiện mở trùng. */
  startExam(examId: string, sessionId: string): Promise<ExamSession>;
  saveAnswer(attemptId: string, itemId: string, answer: Omit<ExamAnswer, 'savedAt'>): Promise<void>;
  logIntegrity(attemptId: string, events: IntegrityEvent[]): Promise<void>;
  /** Mỗi ~20 giây. otherSession = có máy/tab khác cũng đang mở bài. */
  heartbeat(attemptId: string, sessionId: string): Promise<{ otherSession: boolean; deadlineAt: string }>;
  submitExam(attemptId: string): Promise<ExamStudentResult>;
  getMyResult(examId: string): Promise<ExamStudentResult | null>;
  /** Điểm KTĐK đã công bố của HS (gợi ý TT27). */
  examScores(studentId: string): Promise<ExamScoreEntry[]>;
  /* tự luận dài */
  /** HS tải một tệp (ảnh đã nén / PDF) cho câu tự luận; trả về tệp để đưa vào saveEssay. */
  uploadEssayFile(attemptId: string, essayId: string, file: Blob, name: string): Promise<ExamEssayFile>;
  /** HS lưu bài tự luận (chữ + danh sách tệp). */
  saveEssay(attemptId: string, essayId: string, answer: { text?: string; files: ExamEssayFile[] }): Promise<ExamEssayAnswer>;
  /** GV chấm câu tự luận của một bài làm; máy cộng điểm, tính lại điểm thang 10. */
  gradeEssays(attemptId: string, grades: Record<string, { points: number; comment?: string }>): Promise<ExamAttempt>;
}
