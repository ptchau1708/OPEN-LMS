/**
 * Phân quyền dùng chức năng và ứng dụng (docs/PHAN_QUYEN.md). Mặc định mở hết; quy tắc chỉ ghi chỗ khác mặc định.
 * Cách tính ở đây phải khớp hàm v2._access_off trong SQL 44.
 */
import type { Role } from './users';

/** Học sinh cả trường · một lớp · một em · mọi giáo viên · một giáo viên. */
export type AccessWho = 'truong-hs' | 'lop' | 'hs' | 'truong-gv' | 'gv';
export interface AccessRule { who: AccessWho; id: string; key: string; allow: boolean }

export interface AccessFeature<K extends string = string> { key: K; label: string; /** Tắt thì chuyện gì xảy ra. */ text: string }

export type StudentFeature = 'dau-truong' | 'on-thi' | 'nop-bai' | 'thao-luan' | 'vuon-lop' | 'cua-hang' | 'ung-dung' | 'ban-do' | 'noi-thay-go' | 'ai';
export const STUDENT_FEATURES: AccessFeature<StudentFeature>[] = [
  { key: 'dau-truong', label: 'Đấu trường', text: 'Leo tháp, Đấu 1–1, giải đấu và bảng xếp hạng.' },
  { key: 'on-thi', label: 'Ôn thi tự luyện', text: 'Em tự chọn bài luyện. Bài ôn thi thầy/cô giao vẫn làm được.' },
  { key: 'nop-bai', label: 'Nộp bài', text: 'Gửi ảnh, PDF, âm thanh vào hộp nộp bài thầy/cô mở. Bài đã nộp vẫn còn.' },
  { key: 'thao-luan', label: 'Thảo luận', text: 'Đọc và viết trong phòng thảo luận của lớp.' },
  { key: 'ung-dung', label: 'Ứng dụng học', text: 'Cả góc Ứng dụng học: trang học của lớp và mọi ứng dụng ngoài.' },
  { key: 'ban-do', label: 'Bản đồ tự học', text: 'Em tự mở bài học trên bản đồ. Bài thầy/cô giao vẫn làm được.' },
  { key: 'vuon-lop', label: 'Vườn lớp', text: 'Trang vườn chung của lớp.' },
  { key: 'cua-hang', label: 'Linh vật, tủ đồ', text: 'Đổi linh vật, dùng hoa đổi đồ cho bạn ấy. Tắt thì em vẫn nhận sao và hoa.' },
  { key: 'noi-thay-go', label: 'Nói thay gõ', text: 'Nút micrô ở ô viết câu trả lời, bài viết. Tắt khi muốn em tự gõ để rèn chính tả.' },
  { key: 'ai', label: 'Gợi ý bằng AI', text: 'Tắt thì em vẫn có gợi ý soạn sẵn khi làm sai.' },
];

export type TeacherFeature =
  | 'bai-giang' | 'ngan-hang' | 'doc-hieu' | 'truc-tiep' | 'on-thi' | 'trang-hoc' | 'ung-dung-rieng' | 'thao-luan'
  | 'de-kiem-tra' | 'bai-viet' | 'nop-bai' | 'phu-huynh' | 'diem-danh' | 'tt27' | 'thi-dua' | 'dau-truong' | 'vuon-lop' | 'bao-cao' | 'xuat-nhap' | 'ai';
export const TEACHER_FEATURES: AccessFeature<TeacherFeature>[] = [
  { key: 'ung-dung-rieng', label: 'Tự thêm ứng dụng', text: 'Trang Ứng dụng của tôi. Ứng dụng đã thêm vẫn chạy; muốn dừng thì tắt ở Ứng dụng kết nối.' },
  { key: 'trang-hoc', label: 'Trang học', text: 'Thêm trang web, trang nội dung cho lớp.' },
  { key: 'ai', label: 'Trợ giúp AI', text: 'Soạn câu hỏi, chấm bài và đọc bằng AI.' },
  { key: 'bai-giang', label: 'Bài giảng', text: 'Soạn và sửa bài giảng.' },
  { key: 'ngan-hang', label: 'Ngân hàng câu hỏi', text: 'Xem, soạn, nhập câu hỏi.' },
  { key: 'doc-hieu', label: 'Đọc hiểu', text: 'Kho bài đọc và câu hỏi đọc hiểu.' },
  { key: 'truc-tiep', label: 'Trực tiếp', text: 'Mở lớp trực tiếp trên TV.' },
  { key: 'on-thi', label: 'Ôn thi', text: 'Tạo và giao bài ôn thi.' },
  { key: 'de-kiem-tra', label: 'Đề kiểm tra', text: 'Ma trận, ra đề và xem kết quả.' },
  { key: 'bai-viet', label: 'Bài viết', text: 'Tạo đề tập làm văn. Bài đã nộp vẫn chấm được.' },
  { key: 'nop-bai', label: 'Nộp bài', text: 'Tạo và mở hộp nộp bài. Bài đã nhận vẫn xem được.' },
  { key: 'thao-luan', label: 'Thảo luận', text: 'Mở phòng thảo luận cho lớp.' },
  { key: 'dau-truong', label: 'Đấu trường', text: 'Cài đặt Đấu trường và mở giải đấu.' },
  { key: 'thi-dua', label: 'Thi đua', text: 'Ghi điểm khen, nhắc nhở.' },
  { key: 'vuon-lop', label: 'Vườn lớp & huy hiệu', text: 'Mục tiêu sao, huy hiệu của lớp.' },
  { key: 'diem-danh', label: 'Điểm danh', text: 'Ghi chuyên cần hằng ngày.' },
  { key: 'tt27', label: 'Nhận xét TT27', text: 'Viết nhận xét, đánh giá theo Thông tư 27.' },
  { key: 'phu-huynh', label: 'Phụ huynh', text: 'Nhắn tin và gửi thông báo. Tắt thì thầy/cô không đọc được tin phụ huynh nhắn.' },
  { key: 'bao-cao', label: 'Báo cáo', text: 'Báo cáo của trường, khối.' },
  { key: 'xuat-nhap', label: 'Xuất / nhập dữ liệu', text: 'Tải dữ liệu ra tệp, nhập từ tệp.' },
];

export const appKey = (appId: string): string => `app:${appId}`;
export const pageKey = (pageId: string): string => `trang:${pageId}`;

export interface AccessPerson { id: string; role: Role; classId?: string }

/** Người này có bị tắt phần này không. */
export function accessOff(rules: AccessRule[], p: AccessPerson, key: string): boolean {
  const rule = (who: AccessWho, id: string) => rules.find((r) => r.key === key && r.who === who && r.id === id)?.allow;
  if (p.role === 'student') return rule('truong-hs', '') === false || !(rule('hs', p.id) ?? (p.classId ? rule('lop', p.classId) : undefined) ?? true);
  if (p.role === 'teacher') return !(rule('gv', p.id) ?? rule('truong-gv', '') ?? true);
  return false;
}

/** Mọi phần đang tắt với người này. */
export function accessOffKeys(rules: AccessRule[], p: AccessPerson): string[] {
  return [...new Set(rules.map((r) => r.key))].filter((k) => accessOff(rules, p, k)).sort();
}

/** Nhóm người đang phân quyền trên màn hình. */
export type AccessGroup = { who: 'lop'; classId: string } | { who: 'truong-hs' } | { who: 'truong-gv' };

export interface AccessBoard {
  /** Đặt được mọi phần (quản trị, chủ nhiệm). false = chỉ các phần trong `mine`. */
  full: boolean;
  rules: AccessRule[];
  apps: { id: string; name: string; description: string; scope: 'school' | 'teacher'; /** Giáo viên đã thêm (app riêng). */ owner?: string }[];
  mine: string[];
}

export interface AccessState {
  /** Quản trị tắt với học sinh cả trường: lớp không tự mở lại được. */
  schoolOff: boolean;
  /** Mức chung của nhóm (em mới vào lớp, giáo viên mới theo mức này). */
  base: boolean;
  /** Những người trong nhóm đang được dùng (chưa tính phần quản trị tắt cho cả trường). */
  allowed: string[];
}

export function accessState(rules: AccessRule[], g: AccessGroup, key: string, people: string[]): AccessState {
  const mine = rules.filter((r) => r.key === key);
  const schoolOff = g.who === 'lop' && mine.some((r) => r.who === 'truong-hs' && !r.allow);
  const base = mine.find((r) => r.who === g.who && r.id === (g.who === 'lop' ? g.classId : ''))?.allow ?? true;
  const one = g.who === 'lop' ? 'hs' : g.who === 'truong-gv' ? 'gv' : null;
  const special = new Map(mine.filter((r) => r.who === one).map((r) => [r.id, r.allow]));
  return { schoolOff, base, allowed: people.filter((id) => special.get(id) ?? base) };
}

export interface AccessSource {
  /** Những phần người đang đăng nhập không được dùng. */
  myOff(): Promise<string[]>;
  /** classId null = phần của quản trị (học sinh cả trường, giáo viên). */
  board(classId: string | null): Promise<AccessBoard>;
  /** Bật / tắt cho cả nhóm; bỏ các lựa chọn riêng từng người của phần này. */
  switchAll(g: AccessGroup, key: string, allow: boolean): Promise<void>;
  /** Đúng những người này được dùng. */
  pick(g: AccessGroup, key: string, allowed: string[]): Promise<void>;
}
