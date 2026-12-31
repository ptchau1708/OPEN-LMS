import type { AnyResponse, Grade, Item, ItemBase, ItemType, ScoreResult } from './items';
import type { ContentPackage, Course, Lesson, LessonInfo, LessonProgress } from './lessons';
import type { LiveChannel, LiveGame, LiveGameMode, LiveResponse, LiveRole, LiveSessionInfo } from './live';
import type { MascotId } from './mascots';
import type { SubjectId } from './subjects';
import type { FlowerOrigin } from './flowers';
import type { ClassHeatmap, GapGroup, RemediationAnswer, RemediationOutcome, RemediationSet, SkillMastery } from './mastery';
import type { ParentSummary, StudentProfile } from './profile';
import type { GradeReview, Rubric, RubricFilter, StudentWorkEntry, SubmissionDetail, SubmissionFilter, SubmitWorkInput, WorkTask, WorkTaskFilter } from './assess';
import type { AttendanceRecord, Behavior, BehaviorLog, ClassLeaderboard, RecordBehaviorInput, Tt27Evaluation, Tt27Suggestion, Tt27TermId } from './engagement';
import type { Assignment, ClassActivity, ClassInfo, LearningEvent, Passport, Profile, RewardEntry, StudentSettings, Task, TodayCounts, Wallet } from './users';

export interface LessonFilter {
  subject?: SubjectId;
  grade?: Grade;
  ownerId?: string;
  status?: 'draft' | 'published';
  search?: string;
}

export interface ItemFilter {
  subject?: SubjectId;
  grade?: Grade;
  type?: ItemType;
  search?: string;
}

/**
 * Chỗ xếp đầy đủ của một câu trong ngân hàng. Ghi đè cả chỗ xếp (không phải phần thay đổi)
 * nên hoàn tác chỉ là ghi lại bản cũ.
 */
export interface ItemPlace {
  id: string;
  subject: SubjectId;
  grade: Grade;
  difficulty?: ItemBase['difficulty'];
  /** Thẻ của câu, gồm học kì `hk:1` / `hk:2`. */
  tags: string[];
  /** Kĩ năng dạng chữ tự do (câu cũ). */
  skill?: string;
  /** Mã kĩ năng, mục đầu là kĩ năng chính. */
  skills: string[];
}

/** denied: câu không được phép đổi (của thầy/cô khác, bộ mẫu chung) hoặc không còn. */
export interface PlaceResult { done: string[]; denied: string[] }

/** Bài vẽ, ghi âm, viết, bình chọn em nộp trong bài giảng (câu không chấm điểm). */
export interface LessonWork {
  id: string;
  userId: string;
  lessonId: string;
  assignmentId?: string;
  itemId: string;
  kind: 'DRAW' | 'RECORD_READ' | 'OPEN_RESPONSE' | 'POLL';
  response: { text?: string; photos?: string[]; voice?: boolean; choice?: string; durationSec?: number };
  /** Ảnh vẽ hoặc bản ghi âm (link có hạn). */
  fileUrl?: string;
  at: string;
}
export interface LessonWorkFilter { lessonId: string; assignmentIds?: string[]; userIds?: string[] }

/** Một buổi trực tiếp đã mở (danh sách Buổi đã dạy). */
export interface PastLive { sessionId: string; lessonId: string; classId?: string; startedAt: string; endedAt?: string; joined: number; mode?: LiveGameMode }
export interface PastLiveDetail extends PastLive {
  participants: { userId: string; name: string }[];
  stars: Record<string, number>;
  game?: LiveGame;
  responses: LiveResponse[];
}

/** Kết quả cộng thưởng sau khi trả lời / hoàn thành. */
export interface AwardResult {
  wallet: Wallet;
  /** Linh vật vừa mở khóa nhờ lần cộng sao này (để app chúc mừng). */
  newlyUnlocked: MascotId[];
}

/** Kết quả nộp một câu trả lời (tự học, luyện tập, Đấu trường). */
export interface SubmitAnswerResult {
  result: ScoreResult;
  /** Sao cộng thêm (chỉ lần đúng đầu tiên với cùng item trong cùng bài). */
  starsAwarded: number;
  award?: AwardResult;
  /** true: chưa có mạng — câu trả lời đã vào hàng đợi, sẽ chấm khi đồng bộ (docs/PHASE6_OFFLINE.md). */
  pending?: boolean;
}

export interface SubmitAnswerInput {
  userId: string;
  item: Item;
  response: AnyResponse;
  /** `origin`: mục em đang tự luyện, để thống kê bông hoa ghi rõ nguồn (docs/BONG_HOA.md). */
  context: { lessonId?: string; slideId?: string; assignmentId?: string; source?: 'lesson' | 'practice' | 'arena'; origin?: FlowerOrigin };
  /** Số lần thử của HS với câu này (để thống kê). */
  attempt?: number;
  /** Khóa chống ghi trùng khi gửi lại từ hàng đợi offline (server bỏ qua lần thứ hai). */
  clientEventId?: string;
  /** Thời điểm HS trả lời thật (ISO) — giữ nguyên khi đồng bộ muộn; server kiểm tra hợp lý (≤ 14 ngày, không ở tương lai). */
  answeredAt?: string;
}

/** Xin gợi ý sau khi làm sai một câu (docs/PHASE7_AI_HINT.md). */
export interface HintInput {
  /** HS đang làm (để ghi `hintsUsed` vào sự kiện trả lời gần nhất). */
  userId?: string;
  item: Item;
  /** Câu trả lời CHƯA ĐÚNG của HS. */
  response: AnyResponse;
  /** Mức gợi ý muốn xin: 1 (đọc lại / để ý điều gì) → 2 (bước đầu / chỗ hay nhầm) → 3 (cách làm với ví dụ nhỏ hơn). */
  attempt: number;
}

/** Gợi ý không bao giờ chứa đáp án. provider 'fallback' = gợi ý theo quy tắc (không có AI, hết lượt, lỗi, hoặc bị lọc). */
export interface HintResult {
  text: string;
  provider: 'ai' | 'fallback';
  level: 1 | 2 | 3;
}

/** Tùy chọn khi hoàn thành bài từ hàng đợi offline. */
export interface CompleteLessonOptions {
  clientEventId?: string;
  completedAt?: string;
}

/**
 * Nguồn dữ liệu duy nhất mà các app dùng. Hai bản cài đặt:
 * - DemoDataSource: localStorage + nội dung mẫu, chạy không cần server.
 * - SupabaseDataSource: schema v2 trên Supabase (gói Free dùng được).
 * App lấy instance qua getDataSource() trong @openedu/data và dùng các hook React Query ở đó.
 */
export interface EventFilter {
  userId?: string;
  userIds?: string[];
  lessonId?: string;
  assignmentIds?: string[];
  verb?: LearningEvent['verb'];
  /** Từ thời điểm này trở đi (ISO). */
  since?: string;
  limit?: number;
}

export interface DataSource {
  readonly mode: 'demo' | 'supabase';

  /* ---- đăng nhập ---- */
  getCurrentUser(): Promise<Profile | null>;
  /** HS dùng tên ngắn (an2a1) hoặc email; GV dùng email. */
  signIn(username: string, password: string): Promise<Profile>;
  signOut(): Promise<void>;
  /**
   * Đăng nhập chung (docs/DANG_NHAP_CHUNG.md): chuyển phiên sang app khác (origin khác) mà không bắt gõ lại mật khẩu.
   * Trả chuỗi phiên đóng gói và BỎ phiên ở app này (không thu hồi trên máy chủ — app nhận dùng tiếp). null = chưa đăng nhập.
   */
  exportSession?(): Promise<string | null>;
  /** Mật khẩu (docs/MAT_KHAU.md): tự đổi — kiểm tra mật khẩu hiện tại trước. */
  changePassword?(current: string, next: string): Promise<void>;
  /** Quên mật khẩu: gửi thư đặt lại — CHỈ với email thật (không phải địa chỉ hệ thống tự ghép). */
  requestPasswordReset?(email: string, redirectTo: string): Promise<void>;
  /** Đặt mật khẩu mới sau khi mở link trong thư (đang ở phiên khôi phục). */
  completePasswordReset?(next: string): Promise<void>;
  /** Nhận phiên do exportSession của app khác chuyển sang. Trả người dùng, hoặc null nếu phiên không hợp lệ. */
  importSession?(packed: string): Promise<Profile | null>;
  /**
   * Phiên mất ngoài ý app: đăng xuất ở tab khác, phiên bị thu hồi trên máy chủ (đăng xuất mọi thiết bị, đổi mật khẩu…).
   * Gọi onOut khi phát hiện; trả hàm huỷ theo dõi. App dùng để về ngay màn hình đăng nhập.
   */
  watchSignOut?(onOut: () => void): () => void;
  /** Chỉ chế độ demo: danh sách tài khoản mẫu để chọn nhanh. */
  listDemoUsers(): Promise<Profile[]>;
  updateSettings(userId: string, settings: Partial<StudentSettings>): Promise<Profile>;

  /* ---- lớp ---- */
  listClasses(teacherId?: string): Promise<ClassInfo[]>;
  getClass(classId: string): Promise<ClassInfo | null>;
  listStudents(classId: string): Promise<Profile[]>;

  /* ---- nội dung ---- */
  /** Danh sách bài, không kèm nội dung slide — bài đầy đủ lấy bằng getLesson. */
  listLessons(filter?: LessonFilter): Promise<LessonInfo[]>;
  getLesson(id: string): Promise<Lesson | null>;
  saveLesson(lesson: Lesson): Promise<Lesson>;
  deleteLesson(id: string): Promise<void>;
  listItems(filter?: ItemFilter): Promise<Item[]>;
  getItem(id: string): Promise<Item | null>;
  /** Lấy nhiều item một lần (slide activity tham chiếu itemId). */
  getItems(ids: string[]): Promise<Item[]>;
  saveItem(item: Item): Promise<Item>;
  deleteItem(id: string): Promise<void>;
  /** Đổi chỗ xếp (môn, lớp, học kì, kĩ năng, mức độ) nhiều câu một lần; đề bài và đáp án giữ nguyên. */
  setItemPlaces(rows: ItemPlace[]): Promise<PlaceResult>;
  listCourses(filter?: { subject?: SubjectId; grade?: Grade }): Promise<Course[]>;
  listPackages(): Promise<ContentPackage[]>;
  getPackage(id: string): Promise<ContentPackage | null>;
  /** Xoá gói khỏi danh sách (bài giảng đang dùng gói sẽ báo "không còn gói"). */
  deletePackage(id: string): Promise<void>;
  savePackage(pkg: ContentPackage): Promise<ContentPackage>;

  /* ---- giao bài & học ---- */
  /** Theo lớp: cả bài đã rút lại (withdrawnAt). Theo học sinh: chỉ bài em đang được giao. */
  listAssignments(filter: { classId?: string; studentId?: string }): Promise<Assignment[]>;
  /** Sửa bài đã giao (tên, học sinh, giờ mở, hạn nộp, nộp muộn). */
  updateAssignment(a: Assignment): Promise<Assignment>;
  /** Xoá bài đã giao (các lượt giao lại vẫn giữ, chỉ mất liên kết). */
  deleteAssignment(id: string): Promise<void>;
  /** Rút lại (on) / hiện lại bài đã giao (SQL 51). Bài làm và điểm không đổi. */
  withdrawAssignment(id: string, on: boolean): Promise<Assignment>;
  createAssignment(a: Omit<Assignment, 'id'>): Promise<Assignment>;
  getTodayTasks(userId: string): Promise<Task[]>;
  getProgress(userId: string, lessonId: string): Promise<LessonProgress | null>;
  saveProgress(p: LessonProgress): Promise<void>;
  recordEvent(e: Omit<LearningEvent, 'id' | 'at'>): Promise<void>;
  /**
   * Nộp câu trả lời. Demo: chấm bằng scoreItem trên máy, ghi sự kiện, cộng sao lần đúng đầu.
   * Supabase: gọi Edge Function `grade` — server chấm và cộng sao; máy HS không tự cộng.
   */
  submitAnswer(input: SubmitAnswerInput): Promise<SubmitAnswerResult>;
  /**
   * Gợi ý từng bước khi HS làm sai, KHÔNG lộ đáp án. Demo: gợi ý theo quy tắc tại máy. Supabase: Edge Function
   * `ai-gateway` (task 'hint'); lỗi / mất mạng → gợi ý chung tại máy. Không bao giờ ném lỗi.
   */
  getHint(input: HintInput): Promise<HintResult>;
  /** Hoàn thành bài giảng: thưởng một lần mỗi bài (Supabase: RPC complete_lesson). */
  completeLesson(userId: string, lessonId: string, opts?: CompleteLessonOptions): Promise<AwardResult & { starsAwarded: number; pending?: boolean }>;
  /** Luôn lọc theo HS, bài học hoặc bài giao: đọc nhật ký cả trường rất chậm (quyền được kiểm tra trên từng dòng). */
  listEvents(filter: EventFilter): Promise<LearningEvent[]>;
  /** Hoạt động của lớp trong 14 ngày, đếm sẵn. */
  getClassActivity(classId: string): Promise<ClassActivity>;
  /** Số đếm "Việc hôm nay" của nhiều lớp trong một lần gọi. Không có / trả null → app tự đếm từng lớp. day: YYYY-MM-DD. */
  getTodayCounts?(classIds: string[], day: string): Promise<TodayCounts[] | null>;
  /**
   * HS mở bài từ một lần giao: lượt mới (tiến độ cũ có trước ngày mở của lần giao) → làm lại từ đầu; quá hạn mà lần
   * giao khóa bài → lỗi. docs/BAO_CAO_BAI_GIAO.md
   */
  startAssignment?(assignmentId: string): Promise<void>;

  /* ---- phần thưởng ---- */
  getWallet(userId: string): Promise<Wallet>;
  /**
   * Cộng thưởng trực tiếp. Demo: dùng tự do. Supabase: chỉ GV thưởng cho HS (RPC award_bonus);
   * app HS KHÔNG dùng hàm này cho câu trả lời — dùng submitAnswer / completeLesson.
   */
  award(entry: Omit<RewardEntry, 'id' | 'at'>): Promise<AwardResult>;
  listRewards(userId: string, limit?: number): Promise<RewardEntry[]>;
  getPassport(userId: string): Promise<Passport>;
  setCompanion(userId: string, mascot: MascotId): Promise<Passport>;

  /* ---- trực tiếp ---- */
  createLiveSession(lessonId: string, classId?: string): Promise<LiveSessionInfo>;
  /** screen: màn hình lớp (TV) tìm phiên — không tính là HS vào lớp, không cần đăng nhập (SQL 21). */
  findLiveSession(pin: string, opts?: { screen?: boolean }): Promise<LiveSessionInfo | null>;
  /** pin: TV không đăng nhập xem phiên bằng mã lớp (role 'screen'). */
  openLiveChannel(sessionId: string, role: LiveRole, opts?: { pin?: string }): Promise<LiveChannel>;

  /** Buổi đã dạy, mới nhất trước: của mình và của các lớp mình dạy (quản trị: mọi buổi). */
  listPastLives?(limit?: number): Promise<PastLive[]>;
  getPastLive?(sessionId: string): Promise<PastLiveDetail | null>;
  /** Bài vẽ, ghi âm, viết, bình chọn trong bài giảng (SQL 53). */
  listLessonWorks?(filter: LessonWorkFilter): Promise<LessonWork[]>;

  /* ---- hồ sơ học sinh, thành thạo kĩ năng, lỗ hổng & ôn tập (docs/STUDENT_PROFILE_API.md) ---- */
  /** Mức thành thạo mọi kĩ năng HS đã làm ít nhất 1 câu (kĩ năng vắng = chua-hoc). */
  getSkillMastery(userId: string): Promise<SkillMastery[]>;
  /** Bản đồ nhiệt lớp × kĩ năng (mặc định môn Toán). */
  getClassHeatmap(classId: string, subject?: SubjectId): Promise<ClassHeatmap>;
  /** Nhóm HS có chung gốc lỗ hổng (≥ 2 HS), đông trước. */
  getGapGroups(classId: string, subject?: SubjectId): Promise<GapGroup[]>;
  /** Bộ ôn tập của HS: ôn lại đến hạn trước, rồi lỗ hổng mới; gồm cả lần ôn lại chưa đến hạn (dueAt tương lai). */
  getRemediationSets(userId: string): Promise<RemediationSet[]>;
  /**
   * Ghi nhận kết quả một bộ ôn tập (sau khi HS đã nộp từng câu bằng submitAnswer). Đạt (≥ 80%) → lên chặng ôn,
   * hẹn ôn lại +1/+3/+7 ngày; chưa đạt → quay lại 'can-on'. Supabase: server tự đếm đúng/sai từ learning_events.
   */
  submitRemediationResult(userId: string, setId: string, results: RemediationAnswer[]): Promise<RemediationOutcome>;
  /** Hồ sơ 360°: danh tính, lớp, ví, hộ chiếu, thành thạo, lỗ hổng, tiến độ bài, dòng thời gian, lớp trực tiếp. */
  getStudentProfile(userId: string): Promise<StudentProfile>;
  /** Tóm tắt lời lẽ đơn giản cho phụ huynh: tuần này, điểm mạnh, lỗ hổng + gợi ý ở nhà. */
  getParentSummary(childId: string): Promise<ParentSummary>;

  /* ---- Phase 4: bài làm & AI chấm (docs/PHASE4_API.md) ---- */
  listRubrics(filter?: RubricFilter): Promise<Rubric[]>;
  getRubric(id: string): Promise<Rubric | null>;
  saveRubric(r: Rubric): Promise<Rubric>;
  deleteRubric(id: string): Promise<void>;
  listWorkTasks(filter?: WorkTaskFilter): Promise<WorkTask[]>;
  getWorkTask(id: string): Promise<WorkTask | null>;
  saveWorkTask(t: WorkTask): Promise<WorkTask>;
  deleteWorkTask(id: string): Promise<void>;
  /** Rút lại (on) / hiện lại bài viết (SQL 54). */
  withdrawWorkTask(id: string, on: boolean): Promise<void>;
  /** HS nộp hoặc GV nộp hộ. Ảnh: demo nén JPEG ≤ 1600 px (dataURL); Supabase tải lên bucket `submissions`. */
  submitWork(input: SubmitWorkInput): Promise<SubmissionDetail>;
  /** Chấm bằng AI (Supabase: Edge Function `ai-grade`; demo: chấm mẫu, hoặc OpenRouter nếu có VITE_DEMO_AI_KEY). */
  requestAiGrade(submissionId: string): Promise<SubmissionDetail>;
  listSubmissions(filter?: SubmissionFilter): Promise<SubmissionDetail[]>;
  getSubmission(id: string): Promise<SubmissionDetail | null>;
  /** GV duyệt / sửa / chấm lại / trả bài. Duyệt → ghi learning_events (kĩ năng), cộng sao 1–3. */
  reviewGrade(review: Omit<GradeReview, 'at'> & { at?: string }): Promise<SubmissionDetail>;
  /** Bài đã duyệt của HS (mới trước) — cho hồ sơ, phụ huynh. */
  getStudentWork(studentId: string): Promise<StudentWorkEntry[]>;

  /* ---- Phase 4: TT27, thi đua, điểm danh ---- */
  listTt27(filter: { classId?: string; studentId?: string; termId?: Tt27TermId; schoolYear?: string }): Promise<Tt27Evaluation[]>;
  saveTt27(e: Tt27Evaluation): Promise<Tt27Evaluation>;
  /** Bản nháp từ thành thạo, bài làm đã duyệt, thi đua (thuần; GV luôn sửa). */
  suggestTt27(studentId: string, termId: Tt27TermId): Promise<Tt27Suggestion>;
  /** Hành vi của lớp (mặc định nếu lớp chưa có danh sách riêng). */
  listBehaviors(classId: string): Promise<Behavior[]>;
  saveBehavior(b: Behavior): Promise<Behavior>;
  /** Xoá một hành vi khỏi danh sách của lớp (nhật kí điểm đã ghi vẫn giữ). */
  deleteBehavior(classId: string, id: string): Promise<void>;
  /** Bỏ danh sách riêng của lớp, dùng lại danh sách chung của trường. */
  resetBehaviors(classId: string): Promise<void>;
  listBehaviorLogs(filter: { classId?: string; studentId?: string; from?: string; to?: string; limit?: number }): Promise<BehaviorLog[]>;
  /** Ghi cho 1 hoặc nhiều HS; điểm dương cộng sao (1 sao / điểm). */
  recordBehavior(input: RecordBehaviorInput): Promise<BehaviorLog[]>;
  /** Hoàn tác một lần ghi (và sao đã cộng). */
  undoBehavior(logId: string): Promise<void>;
  /** Bảng thi đua tuần (mặc định tuần hiện tại, thứ Hai → nay). */
  getClassLeaderboard(classId: string, range?: { from?: string; to?: string }): Promise<ClassLeaderboard>;
  listAttendance(classId: string, range?: { from?: string; to?: string }): Promise<AttendanceRecord[]>;
  saveAttendance(r: AttendanceRecord): Promise<AttendanceRecord>;
  /**
   * Ghi nhiều buổi một lần (nhập tệp Excel). Chỉ ghi những em có trong `entries`; em khác của buổi đó giữ nguyên.
   * Trả về số lượt đã ghi.
   */
  saveAttendanceDays(classId: string, days: Omit<AttendanceRecord, 'classId'>[]): Promise<number>;
}
