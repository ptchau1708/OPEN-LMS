/**
 * Phase 5 — tài khoản phụ huynh thật, mã liên kết, báo cáo trường, quản trị (docs/PHASE5_API.md).
 * Tách khỏi DataSource: app lấy `SchoolSource` qua `getSchoolSource()` / hook trong `@openedu/data`.
 */
import type { SubjectOverrides } from './subjects';
import type { ClassSeats } from './sodo';
import type { Grade } from './items';
import type { SubjectId } from './subjects';
import type { StudentWorkEntry, Tt27Level } from './assess';
import type { Tt27Rating, Tt27TermId } from './engagement';
import type { MasteryLevel } from './mastery';
import type { Profile, Role, SignupRole } from './users';

/* ======================= mã liên kết phụ huynh ======================= */
/** 8 kí tự, bỏ 0/O/1/I/L cho dễ đọc khi in. */
export const GUARDIAN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const GUARDIAN_CODE_LENGTH = 8;
export const GUARDIAN_CODE_TTL_DAYS = 14;
export const MAX_GUARDIANS_PER_CHILD = 4;
/** Số lần nhập sai mã tối đa mỗi tài khoản / ngày (chống dò mã). */
export const MAX_CODE_ATTEMPTS_PER_DAY = 10;

export interface GuardianCode {
  code: string;
  studentId: string;
  studentName?: string;
  classId: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
  usedBy?: string;
  revokedAt?: string;
}
export type GuardianCodeStatus = 'active' | 'used' | 'expired' | 'revoked';
export const GUARDIAN_CODE_STATUS_LABEL: Record<GuardianCodeStatus, string> = {
  active: 'Còn hiệu lực',
  used: 'Đã dùng',
  expired: 'Hết hạn',
  revoked: 'Đã thu hồi',
};

export interface GuardianLinkInfo {
  parentId: string;
  parentName: string;
  /** Email hoặc số điện thoại đăng nhập (đã che bớt cho GV). */
  parentLogin?: string;
  studentId: string;
  studentName: string;
  relation?: string;
  createdAt: string;
}

export interface ParentRegisterInput {
  /** Email hoặc số điện thoại (dùng làm tên đăng nhập). */
  login: string;
  password: string;
  name: string;
  /** Mã liên kết của con (bắt buộc khi tự đăng ký). */
  code: string;
  relation?: string;
}

export interface RedeemResult {
  child: Profile;
  alreadyLinked: boolean;
}

/* ======================= bản tin tuần cho phụ huynh ======================= */
export interface ParentDigest {
  childId: string;
  childName: string;
  className?: string;
  /** Thứ Hai 0 giờ (giờ VN), ISO. */
  weekStart: string;
  /** Hết Chủ nhật (hoặc bây giờ nếu tuần hiện tại). */
  weekEnd: string;
  isCurrentWeek: boolean;
  headline: string;
  days: { date: string; label: string; active: boolean; answered: number; stars: number }[];
  totals: { daysActive: number; answered: number; correctRate: number | null; stars: number; lessonsCompleted: number; remediationPassed: number };
  /** Bài viết GV đã duyệt trong tuần (mới trước). */
  works: StudentWorkEntry[];
  attendance: { days: number; present: number; late: number; excused: number; unexcused: number } | null;
  behavior: { points: number; positive: number; needsWork: number; topPositive?: string } | null;
  /** Kết quả TT27 gần nhất đã chốt (status 'final'). */
  tt27: ParentTt27 | null;
  /** Gợi ý ở nhà (≤ 3). */
  tips: string[];
}

export interface ParentTt27 {
  termId: Tt27TermId;
  schoolYear: string;
  subjects: { subject: SubjectId; level: Tt27Level; comment: string; score?: number }[];
  qualities: { key: string; rating: Tt27Rating }[];
  competencies: { key: string; rating: Tt27Rating }[];
  /** "Lời nhắn của thầy/cô" = generalComment. */
  generalComment: string;
  teacherName?: string;
  updatedAt?: string;
}

/* ======================= báo cáo trường ======================= */
export interface ReportRange {
  /** ISO; mặc định thứ Hai tuần này. */
  from?: string;
  to?: string;
}

export interface ClassReportRow {
  classId: string;
  name: string;
  grade: Grade;
  teacherId?: string;
  teacherName?: string;
  students: number;
  /** HS có ít nhất 1 hoạt động trong khoảng. */
  activeStudents: number;
  lessonsCompleted: number;
  answered: number;
  correctRate: number | null;
  /** Trung bình p (0..1) các kĩ năng đã làm ≥ 3 lần; null nếu chưa có. */
  avgMastery: number | null;
  /** Số HS có ≥ 1 kĩ năng 'can-on'. */
  studentsWithGaps: number;
  /** 30 ngày: (có mặt + muộn) / số lượt điểm danh. */
  attendanceRate: number | null;
  tt27Final: number;
  worksApproved: number;
}

export interface MasteryByGradeSubject {
  grade: Grade;
  subject: SubjectId;
  students: number;
  avgMastery: number | null;
  /** Tỉ lệ ô (HS × kĩ năng đã làm) ở mức 'vung'. */
  secureRate: number | null;
}

export interface SchoolOverview {
  generatedAt: string;
  range: { from: string; to: string };
  schoolYear: string;
  termId: Tt27TermId;
  classes: number;
  teachers: number;
  students: number;
  activeStudents: number;
  lessonsCompleted: number;
  answered: number;
  correctRate: number | null;
  attendanceRate: number | null;
  /** % HS đã có TT27 'final' cho kì hiện tại. */
  tt27FinalRate: number | null;
  ai: { gradedInRange: number; usedToday: number; dailyQuota: number };
  mastery: MasteryByGradeSubject[];
  rows: ClassReportRow[];
}

export interface GradeHeatmapCell {
  /** Số HS đã làm kĩ năng này. */
  n: number;
  avgP: number;
  counts: Record<MasteryLevel, number>;
}
export interface GradeHeatmap {
  grade: Grade;
  subject: SubjectId;
  classes: { classId: string; name: string; students: number }[];
  skills: { code: string; short: string; topic: string }[];
  /** cells[classId][skillCode]; vắng = chưa ai làm. */
  cells: Record<string, Record<string, GradeHeatmapCell>>;
  /** Cả khối theo kĩ năng. */
  total: Record<string, GradeHeatmapCell>;
}

/* ======================= quản trị ======================= */
/** '2026-2027' → ngày bắt đầu hai học kì (yyyy-mm-dd). */
export type SchoolTerms = Record<string, { hk1: string; hk2: string }>;
export type AiLimitId = 'generate' | 'grade' | 'gradeHs' | 'hint' | 'encourage' | 'speak';
export type AiLimits = Partial<Record<AiLimitId, number>>;
/** `base`: mức có sẵn của máy chủ (biến AI_DAILY_LIMIT_… của hàm ai-gateway, ai-grade). */
export const AI_LIMITS: readonly { id: AiLimitId; label: string; who: string; base: number }[] = [
  { id: 'generate', label: 'Soạn câu hỏi, bài giảng', who: 'mỗi giáo viên', base: 60 },
  { id: 'grade', label: 'Chấm bài', who: 'mỗi giáo viên', base: 200 },
  { id: 'gradeHs', label: 'Tự nhờ AI chấm bài đã nộp', who: 'mỗi học sinh', base: 10 },
  { id: 'hint', label: 'Gợi ý khi làm bài', who: 'mỗi học sinh', base: 40 },
  { id: 'encourage', label: 'Lời động viên', who: 'mỗi học sinh', base: 30 },
  { id: 'speak', label: 'Giọng đọc bằng AI', who: 'mỗi người', base: 80 },
];
export interface SchoolSettings {
  schoolName: string;
  schoolYear: string;
  termId: Tt27TermId;
  /** Hạn mức chấm AI / GV / ngày, để so sánh ở Báo cáo trường (bằng aiLimits.grade khi trường đã đặt). */
  aiDailyQuota: number;
  /** Ngày bắt đầu học kì I, II theo năm học (SQL 52). Trống = 1/9 và 16/1. */
  terms?: SchoolTerms;
  /** Hạn mức AI mỗi người mỗi ngày, chặn ở máy chủ (SQL 52). Mục không có = theo mức của máy chủ; 0 = tắt. */
  aiLimits?: AiLimits;
  /** Môn học của trường: đổi tên, ẩn / hiện (SQL 19). Trống = theo CT GDPT 2018. */
  subjects?: SubjectOverrides;
}

export interface SchoolUser {
  id: string;
  role: Role;
  name: string;
  username?: string;
  classId?: string;
  className?: string;
  grade?: Grade;
  /** GV: các lớp chủ nhiệm. */
  classIds?: string[];
  /** GV: các lớp cùng dạy (không chủ nhiệm). */
  coClassIds?: string[];
  /** Đang bị khoá (SQL 42). */
  locked?: boolean;
  lockReason?: string;
  lockedAt?: string;
}

export interface SaveUserInput {
  id: string;
  name?: string;
  /** Học sinh: lớp mới; null = đưa ra khỏi lớp; không gửi = giữ nguyên. */
  classId?: string | null;
}

/** Học sinh đã xoá khỏi lớp, hiện chưa ở lớp nào (SQL 49). */
export interface RemovedStudent {
  id: string;
  name: string;
  username?: string;
  /** ISO. */
  removedAt: string;
  byName?: string;
}

export interface LockInput {
  userId: string;
  locked: boolean;
  /** Người bị khoá đọc được lí do này. */
  reason?: string;
  /** Đưa khỏi các lớp (học sinh chuyển trường, giáo viên nghỉ dạy). */
  leave?: boolean;
}

/** Thẻ QR đăng nhập vừa làm (mã chỉ có ở lần này; làm lại thì thẻ cũ hết dùng). */
export interface LoginCard {
  userId: string;
  name: string;
  username?: string;
  className?: string;
  token: string;
}
export interface LoginCardInfo {
  userId: string;
  issuedAt: string;
  lastUsedAt?: string;
}

export interface SaveClassInput {
  /** Rỗng = tạo mới. */
  id?: string;
  name: string;
  grade: Grade;
  teacherId?: string | null;
  /** Danh sách đầy đủ giáo viên cùng dạy; không gửi = giữ nguyên (chỉ bỏ chủ nhiệm cũ). */
  coTeacherIds?: string[];
}

/** Phiếu tài khoản để in (mật khẩu chỉ hiện một lần). */
export interface AccountSlip {
  userId: string;
  role: Role;
  name: string;
  username: string;
  password: string;
  /** Mật khẩu tạm: người dùng phải đổi ở lần đăng nhập sau (phụ huynh, giáo viên). */
  temporary?: boolean;
  classId?: string;
  className?: string;
}

export interface CreateTeacherInput {
  name: string;
  /** Tên đăng nhập ngắn (cothu) hoặc email. Rỗng = tự sinh từ tên. */
  username?: string;
  password?: string;
}

/* ======================= tự đăng kí, chờ duyệt (SQL 39) ======================= */
export interface SignupInput {
  wantRole: SignupRole;
  name: string;
  /** Email hoặc số điện thoại — dùng để đăng nhập. */
  login: string;
  password: string;
  /** Lời nhắn cho quản trị (dạy môn gì, lớp nào, con là ai…). */
  note?: string;
}
export type SignupStatus = 'pending' | 'approved' | 'rejected';
export interface SignupRequest {
  userId: string;
  name: string;
  login: string;
  wantRole: SignupRole;
  note?: string;
  status: SignupStatus;
  reason?: string;
  createdAt: string;
  decidedAt?: string;
  /** Tên quản trị đã duyệt / từ chối. */
  decidedBy?: string;
}
export interface SignupDecision {
  userId: string;
  ok: boolean;
  /** Duyệt thành vai trò nào (mặc định: vai trò người đó xin). */
  role?: SignupRole;
  /** Bắt buộc khi duyệt thành học sinh. */
  classId?: string;
  /** Phụ huynh: gắn luôn với con (không bắt buộc). */
  studentId?: string;
  name?: string;
  /** Từ chối: lí do cho người đăng kí đọc. */
  reason?: string;
}

/** Một bảng trong bản sao lưu dữ liệu. */
export interface BackupTable {
  name: string;
  rows: number;
}

/**
 * Nguồn dữ liệu Phase 5 (demo + Supabase). Quyền: GV chỉ lớp mình; admin toàn trường; phụ huynh chỉ con mình.
 */
export interface SchoolSource {
  /* ---- mã liên kết & phụ huynh ---- */
  /** Sinh mã mới (thu hồi mã còn hiệu lực cũ của cùng HS). Rỗng = cả lớp. */
  createGuardianCodes(classId: string, studentIds?: string[]): Promise<GuardianCode[]>;
  listGuardianCodes(classId: string): Promise<GuardianCode[]>;
  revokeGuardianCode(code: string): Promise<void>;
  listGuardianLinks(classId: string): Promise<GuardianLinkInfo[]>;
  revokeGuardianLink(parentId: string, studentId: string): Promise<void>;
  /** Phụ huynh tự đăng ký bằng mã của con → đăng nhập luôn. */
  registerParent(input: ParentRegisterInput): Promise<Profile>;
  /** Phụ huynh đã đăng nhập thêm con bằng mã. */
  redeemGuardianCode(code: string): Promise<RedeemResult>;
  getParentDigest(childId: string, weekStart?: string): Promise<ParentDigest>;

  /* ---- báo cáo ---- */
  getSchoolOverview(range?: ReportRange): Promise<SchoolOverview>;
  getGradeHeatmap(grade: Grade, subject?: SubjectId): Promise<GradeHeatmap>;

  /* ---- quản trị (admin) ---- */
  getSchoolSettings(): Promise<SchoolSettings>;
  saveSchoolSettings(s: SchoolSettings): Promise<SchoolSettings>;
  listSchoolUsers(filter?: { role?: Role; classId?: string }): Promise<SchoolUser[]>;
  saveClass(input: SaveClassInput): Promise<{ id: string; name: string; grade: Grade; teacherId?: string }>;
  createTeacher(input: CreateTeacherInput): Promise<AccountSlip>;
  /** Danh sách "Họ tên" → tài khoản HS (tên đăng nhập kiểu an4a1 + mật khẩu). */
  bulkCreateStudents(classId: string, names: string[]): Promise<AccountSlip[]>;
  resetPassword(userId: string): Promise<AccountSlip>;
  /** Sửa họ tên, chuyển lớp (SQL 42). */
  saveUser(input: SaveUserInput): Promise<SchoolUser>;
  /** Sửa họ tên một học sinh (SQL 43): GV chủ nhiệm của em, quản trị. */
  renameStudent(studentId: string, name: string): Promise<SchoolUser>;
  /** Chuyển nhiều em sang lớp khác (null = ra khỏi lớp). Trả về số em. */
  moveStudents(studentIds: string[], classId: string | null): Promise<number>;
  setLock(input: LockInput): Promise<SchoolUser>;
  /** Xoá học sinh khỏi lớp (SQL 49): GV chủ nhiệm, quản trị. Tài khoản và kết quả học giữ nguyên. Trả về số em. */
  removeFromClass(classId: string, studentIds: string[]): Promise<number>;
  listRemovedStudents(classId: string): Promise<RemovedStudent[]>;
  /** Đưa em đã xoá trở lại lớp; teamId = tổ cũ nếu tổ còn. */
  restoreToClass(classId: string, studentIds: string[]): Promise<{ id: string; teamId?: string }[]>;

  /* ---- sơ đồ chỗ ngồi (SQL 50): GV của lớp xem; GV chủ nhiệm, quản trị sửa ---- */
  /** null = lớp chưa có sơ đồ. */
  getClassSeats(classId: string): Promise<ClassSeats | null>;
  saveClassSeats(classId: string, doc: ClassSeats): Promise<ClassSeats>;

  /* ---- thẻ QR đăng nhập (SQL 42): GV chủ nhiệm, quản trị ---- */
  issueLoginCards(studentIds: string[]): Promise<LoginCard[]>;
  revokeLoginCards(studentIds: string[]): Promise<void>;
  listLoginCards(classId: string): Promise<LoginCardInfo[]>;
  /** Học sinh: đăng nhập bằng mã trên thẻ. */
  signInWithCard(token: string): Promise<Profile>;

  /* ---- tự đăng kí, chờ duyệt ---- */
  /** Người mới tự đăng kí → đăng nhập luôn, nhưng chỉ thấy màn chờ (Profile.approval) tới khi quản trị duyệt. */
  signUp(input: SignupInput): Promise<Profile>;
  /** Quản trị. */
  listSignups(status: SignupStatus): Promise<SignupRequest[]>;
  countSignups(): Promise<number>;
  decideSignup(d: SignupDecision): Promise<SignupRequest>;

  /* ---- sao lưu (quản trị) ---- */
  backupTables(): Promise<BackupTable[]>;
  backupRows(table: string, offset: number, limit: number): Promise<unknown[]>;
}
