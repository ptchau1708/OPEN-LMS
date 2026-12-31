import type { FlowerOrigin } from './flowers';
import type { GuardSettings } from './guard';
import type { QPackSettings } from './qpack';
import type { ReadingChoice } from './readingMode';
import type { Grade } from './items';
import type { MascotId } from './mascots';
import type { SubjectId } from './subjects';

export type Role = 'student' | 'teacher' | 'admin' | 'parent';

export interface Profile {
  id: string;
  role: Role;
  /** Tên hiển thị, vd "Minh An". */
  name: string;
  /** Tên đăng nhập ngắn của HS (an2a1). */
  username?: string;
  grade?: Grade;
  classId?: string;
  avatarMascot: MascotId;
  avatarColor: string;
  /** Cài đặt hiển thị của HS. */
  settings?: StudentSettings;
  /** Mã học sinh ở phần mềm quản lí trường (VnEdu / mã định danh) — để ghép khi xuất, nhập Excel. */
  externalCode?: string;
  /** Đang dùng mật khẩu tạm do thầy/cô / quản trị cấp → phải đổi trước khi dùng tiếp (docs/MAT_KHAU.md). */
  mustChangePassword?: boolean;
  /** Tự đăng kí, quản trị CHƯA duyệt (SQL 39, docs/DUYET_TAI_KHOAN.md) → app chỉ hiện màn chờ. Đã duyệt thì không có trường này. */
  approval?: AccountApproval;
}

/** Vai trò người mới xin khi tự đăng kí (không bao giờ là quản trị). */
export type SignupRole = 'student' | 'teacher' | 'parent';

export interface AccountApproval {
  /** 'locked': tài khoản đã có hồ sơ nhưng quản trị khoá (SQL 42, docs/QUAN_LI_TAI_KHOAN.md). */
  status: 'pending' | 'rejected' | 'locked';
  wantRole: SignupRole;
  /** Lí do từ chối / khoá (nếu quản trị có ghi). */
  reason?: string;
  requestedAt: string;
}

export interface StudentSettings {
  /** Chữ to (mặc định bật với lớp 1–2). */
  bigText: boolean;
  /** Tự đọc to đề bài khi mở. */
  autoRead: boolean;
  sound: boolean;
  reducedMotion: boolean;
  /** Hỗ trợ nghe (thầy/cô bật cho em đọc chậm): bài đọc mở sẵn thanh "Nghe và dò theo", tốc độ đọc chậm hơn. */
  listenAlong?: boolean;
  /** Chế độ dễ đọc mặc định: chữ thưa, dòng ngắn, nền dịu. Em vẫn tự tắt / bật được trên máy. */
  easyRead?: boolean;
  /** Bài đọc hai mức: bài có bản dễ thì em đọc bản dễ trước (vẫn chuyển sang bản đầy đủ được). */
  simpleText?: boolean;
  /** Cách đọc mặc định của em (thầy/cô đặt trong hồ sơ; bài giao có thể đổi). Không có = theo bài đọc. */
  readingMode?: ReadingChoice;
}

export interface ClassInfo {
  id: string;
  name: string;
  grade: Grade;
  /** Giáo viên chủ nhiệm. */
  teacherId: string;
  /** Giáo viên cùng dạy (không gồm chủ nhiệm) — thấy và làm việc với lớp như chủ nhiệm, trừ việc cấp tài khoản. */
  coTeacherIds?: string[];
  studentIds: string[];
  /** Tổ/nhóm để thi đua. */
  teams: { id: string; name: string; color: string; studentIds: string[] }[];
}

/** Thầy/cô có dạy lớp này không (chủ nhiệm hoặc cùng dạy). */
export function teachesClass(c: Pick<ClassInfo, 'teacherId' | 'coTeacherIds'>, userId: string): boolean {
  return !!userId && (c.teacherId === userId || !!c.coTeacherIds?.includes(userId));
}

/** Nhiệm vụ trên trang "Hôm nay". */
export interface Task {
  id: string;
  kind: 'lesson' | 'practice' | 'arena' | 'package' | 'qpack';
  title: string;
  subject: SubjectId;
  /** Mô tả ngắn: "bài giảng 8 slide", "còn 3 lượt". */
  subtitle: string;
  /** 0..1 */
  progress: number;
  isNew: boolean;
  /** lessonId / practice set id / ... */
  targetId: string;
  dueAt?: string;
  /** Lần giao tạo ra việc này (mở bài kèm ?giao=<id> để ghi kết quả theo lần giao). */
  assignmentId?: string;
  /** Quá hạn và lần giao không cho nộp muộn. */
  locked?: boolean;
}

/** Quá hạn nộp: 'allow' — vẫn làm được (ghi nhận muộn); 'lock' — khóa bài. */
export type LatePolicy = 'allow' | 'lock';

export interface Assignment {
  id: string;
  targetType: 'lesson' | 'practice' | 'package' | 'qpack';
  targetId: string;
  title: string;
  classId: string;
  /** Rỗng = cả lớp. */
  studentIds: string[];
  openAt: string;
  dueAt?: string;
  createdBy: string;
  /** Mặc định 'allow'. */
  latePolicy?: LatePolicy;
  /** Giao lại: id lần giao ĐẦU TIÊN của chuỗi (các lượt cùng một bài). */
  parentId?: string;
  /** Lượt thứ mấy (1 = lần đầu). */
  round?: number;
  /** Cài đặt khi giao gói câu hỏi (targetType 'qpack'). */
  qpack?: QPackSettings;
  /** Chế độ phòng thi (SQL 60). Không có = không bật. */
  guard?: GuardSettings;
  /** Đã rút lại (SQL 51): học sinh, phụ huynh không thấy; bài làm và điểm còn nguyên, hiện lại được. */
  withdrawnAt?: string;
}

export interface Wallet {
  userId: string;
  stars: number;
  coins: number;
  xp: number;
  level: number;
  /** Số ngày học liên tiếp. */
  streakDays: number;
}

export interface RewardEntry {
  id: string;
  userId: string;
  stars: number;
  coins: number;
  xp: number;
  reason: string;
  /** 'shop' = đổi hoa lấy đồ cho linh vật (số hoa âm, không sao). */
  sourceType: 'item' | 'lesson' | 'live' | 'arena' | 'behavior' | 'bonus' | 'work' | 'shop';
  sourceId?: string;
  /** Mục em tự luyện lúc nhận hoa (docs/BONG_HOA.md). */
  origin?: FlowerOrigin;
  at: string;
}

export interface Passport {
  userId: string;
  unlocked: MascotId[];
  /** Linh vật đang đồng hành (hiện trên trang Hôm nay). */
  companion: MascotId;
  /** Tên em đặt và màu lông của từng bạn (SQL 48; chưa chạy thì không có). */
  names?: Partial<Record<MascotId, string>>;
  skins?: Partial<Record<MascotId, string>>;
}

export type LearningVerb = 'started' | 'viewed' | 'answered' | 'completed' | 'joined' | 'awarded';

/** Hoạt động học của một lớp, đã đếm sẵn (trang Tổng quan). Supabase: RPC class_activity (SQL 41). */
export interface ClassActivity {
  /** Cũ → mới, ngày cuối là hôm nay. date: YYYY-MM-DD. */
  days: { date: string; correct: number; wrong: number; other: number; users: number }[];
  /** 7 ngày gần nhất, tính cả hôm nay. */
  week: { userIds: string[]; correct: number; wrong: number; offline: number };
  /** Mã HS → lần học gần nhất (ISO). Không có khóa = chưa học lần nào. */
  lastSeen: Record<string, string>;
  /** Mã bài giao → các em đã xong (5 bài giao gần nhất). */
  doneBy: Record<string, string[]>;
}

/** Số đếm "Việc hôm nay" của một lớp. Supabase: RPC today_work (SQL 41). */
export interface TodayCounts {
  classId: string;
  review: number;
  parentUnread: number;
  parentQueue: number;
  attendanceDone: boolean;
  dueSoon: number;
}

export interface LearningEvent {
  id: string;
  userId: string;
  verb: LearningVerb;
  /** 'qpack' / 'onthi' (verb 'completed'): em nộp một lần làm gói câu hỏi, bài đọc / bài ôn thi (SQL 53). */
  objectType: 'slide' | 'item' | 'lesson' | 'package' | 'live' | 'arena' | 'remediation' | 'work' | 'exam' | 'external' | 'qpack' | 'onthi';
  objectId: string;
  lessonId?: string;
  assignmentId?: string;
  liveSessionId?: string;
  /** Khóa chống ghi trùng (hàng đợi offline). */
  clientEventId?: string;
  /** true: HS làm khi mất mạng, đồng bộ sau (GV thấy dấu "nộp khi offline"). */
  offline?: boolean;
  /**
   * skills / misconceptions: ghi kèm lúc trả lời (verb 'answered') để tính mức thành thạo không cần đọc lại item.
   * Với objectType 'remediation' (verb 'completed'): correct = đạt (≥ 80%), score = tỉ lệ đúng, skills = [kĩ năng, gốc].
   * Với objectType 'work' (verb 'answered', ghi khi GV duyệt bài làm): objectId = 'work:<submissionId>[:sai]',
   * score = điểm/thang, weight = số "câu" tương đương (mặc định 2).
   */
  result?: {
    correct?: boolean;
    score?: number;
    /** false: câu không chấm (vẽ, ghi âm, viết, bình chọn). */
    graded?: boolean;
    /** Câu trả lời trong lần làm gói câu hỏi / bài ôn thi. */
    source?: 'qpack' | 'onthi';
    durationMs?: number;
    response?: unknown;
    skills?: string[];
    misconceptions?: string[];
    /** Số câu đúng / tổng (bộ ôn tập). */
    correctCount?: number;
    total?: number;
    /** Bộ máy thành thạo tính sự kiện này như `weight` câu (bài làm viết: 2). */
    weight?: number;
    /** Mức gợi ý cao nhất HS đã xin cho lần trả lời này (1–3, docs/PHASE7_AI_HINT.md). Vắng = không dùng gợi ý. */
    hintsUsed?: number;
  };
  at: string;
}
