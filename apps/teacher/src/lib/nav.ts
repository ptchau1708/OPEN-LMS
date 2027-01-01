/**
 * Điều hướng app giáo viên: mục hay dùng ghim ở đầu; bấm một nhóm (NAV_GROUPS) thì mở bảng các mục của nhóm.
 * Mỗi mục có một màu riêng — dùng cho ô biểu tượng trên thanh bên và ô biểu tượng ở đầu trang.
 * Dùng chung cho thanh bên, đầu trang (PageHead) và ô tìm nhanh (Ctrl+K).
 */
import { arrangeMenu, type SiteMenuGv, type TeacherFeature } from '@openedu/contracts';
import type { IconName } from '@openedu/ui';

export interface NavItem {
  to: string;
  label: string;
  /** Một dòng ngắn: mục này để làm gì (bảng của nhóm trên thanh bên). */
  desc?: string;
  icon: IconName;
  /** Màu riêng của mục (hex). */
  color: string;
  end?: boolean;
  /** Mẫu đường dẫn để tô sáng mục (trang con). */
  match?: RegExp;
  /** Nhóm trên thanh bên; không có = luôn hiện trên cùng. Quản trị thêm được nhóm mới (docs/QUAN_TRI.md). */
  group?: string;
  /** Mục quản trị tự thêm, mở trang web khác. */
  ext?: boolean;
  admin?: boolean;
  /** Mục chỉ dành cho giáo viên (quản trị có trang riêng tương đương). */
  teacher?: boolean;
  /** Quản trị tắt được mục này với giáo viên (trang Phân quyền). */
  feature?: TeacherFeature;
  /** Từ khóa thêm cho ô tìm nhanh (không dấu). */
  keywords?: string;
  /** Khóa đếm việc cần làm (lib/todayWork). */
  badge?: NavBadge;
}
export type NavBadge = 'review' | 'parents' | 'attendance' | 'signups' | 'done' | 'drop';

/** Bảng màu mục — tươi, rõ trên nền xanh mực của thanh bên và trên nền trắng. */
export const C = {
  sky: '#2d7ff9', indigo: '#5b6cf0', violet: '#8b5cf6', green: '#1ea566', teal: '#0d9c94', cyan: '#0ea5c6',
  red: '#e5484d', orange: '#f0702a', amber: '#e8a10a', lime: '#5a9e1c', pink: '#db4b8a', slate: '#7c8aa5',
} as const;

export type NavGroupId = 'day' | 'giao' | 'lop' | 'vui' | 'bao-cao' | 'quan-tri';
/** Nhóm trên thanh bên, theo thứ tự hiện. */
export const NAV_GROUPS: { id: NavGroupId; label: string; icon: IconName }[] = [
  { id: 'day', label: 'Dạy học', icon: 'board' },
  { id: 'giao', label: 'Giao và chấm', icon: 'clip' },
  { id: 'lop', label: 'Lớp và học sinh', icon: 'team' },
  { id: 'vui', label: 'Thi đua, đấu trường', icon: 'trophy' },
  { id: 'bao-cao', label: 'Báo cáo, dữ liệu', icon: 'chart' },
  { id: 'quan-tri', label: 'Quản trị', icon: 'shield' },
];
/** Biểu tượng của nhóm; nhóm quản trị tự thêm dùng chung một hình. */
export const groupIcon = (id: string): IconName => NAV_GROUPS.find((g) => g.id === id)?.icon ?? 'grid';
/** Mục ghim sẵn ở đầu thanh bên; mỗi người đổi được (lưu trên máy). */
export const DEFAULT_PINS = ['/giao-bai', '/cham-bai', '/nop-bai', '/diem-danh', '/phu-huynh', '/truc-tiep'];
export const MAX_PINS = 8;

export const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', desc: 'Việc hôm nay, số liệu của lớp', icon: 'home', color: C.sky, end: true, keywords: 'trang chu viec hom nay dashboard' },
  { group: 'day', to: '/bai-giang', feature: 'bai-giang', label: 'Bài giảng', desc: 'Soạn bài, trò chơi, hoạt động', icon: 'book', color: C.indigo, match: /^\/bai-giang/, keywords: 'soan bai slide' },
  { group: 'day', to: '/ngan-hang', feature: 'ngan-hang', label: 'Ngân hàng câu hỏi', desc: 'Câu hỏi, gói câu hỏi, chia sẻ', icon: 'layers', color: C.violet, keywords: 'cau hoi de item' },
  { group: 'day', to: '/doc-hieu', feature: 'doc-hieu', label: 'Đọc hiểu', desc: 'Bài đọc kèm câu hỏi Tiếng Việt', icon: 'scroll', color: C.orange, keywords: 'doc hieu bai doc tieng viet van ban tho' },
  { group: 'day', to: '/truc-tiep', feature: 'truc-tiep', label: 'Trực tiếp', desc: 'Dạy trên TV, cả lớp cùng trả lời', icon: 'tv', color: C.red, match: /^\/truc-tiep/, keywords: 'lop truc tiep tv trinh chieu' },
  { group: 'day', to: '/on-thi', feature: 'on-thi', label: 'Ôn thi', desc: 'Luyện kiểu Trạng Nguyên, VioEdu', icon: 'target', color: C.amber, match: /^\/on-thi/, keywords: 'on thi trang nguyen vioedu violympic luyen thi de word' },
  { group: 'day', to: '/trang-hoc', feature: 'trang-hoc', label: 'Trang học', desc: 'Trang nội dung riêng cho lớp', icon: 'page', color: C.indigo, keywords: 'trang noi dung nhung web' },
  { group: 'day', to: '/ung-dung-cua-toi', feature: 'ung-dung-rieng', label: 'Ứng dụng của tôi', desc: 'Thêm ứng dụng ngoài cho lớp', icon: 'puzzle', color: C.violet, teacher: true, keywords: 'them app rieng lti ung dung ngoai ket noi' },
  { group: 'day', to: '/thao-luan', feature: 'thao-luan', label: 'Thảo luận', desc: 'Hỏi đáp, nêu ý kiến cùng lớp', icon: 'chat', color: C.cyan, match: /^\/thao-luan/, keywords: 'thao luan tro chuyen y kien' },
  { group: 'day', to: '/ki-nang', label: 'Danh mục kĩ năng', desc: 'Yêu cầu cần đạt của từng môn', icon: 'list', color: C.violet, keywords: 'ky nang chuong trinh' },
  { group: 'giao', to: '/giao-bai', label: 'Giao bài & kết quả', desc: 'Giao bài, xem ai xong, điểm, bảng điểm', icon: 'check', color: C.green, badge: 'done', keywords: 'giao bai tap ve nha han nop bai da giao bao cao bai giao tien do ket qua thong ke bang diem xem lai' },
  { group: 'giao', to: '/cham-bai', label: 'Chấm bài', desc: 'Chấm bài viết, câu tự luận', icon: 'eye', color: C.amber, match: /^\/cham-bai/, badge: 'review', keywords: 'duyet bai cham ai' },
  { group: 'giao', to: '/de-kiem-tra', feature: 'de-kiem-tra', label: 'Đề kiểm tra', desc: 'Ra đề từ tệp, ma trận, ngân hàng; in; làm trên máy', icon: 'file', color: C.red, match: /^\/de-kiem-tra(?!\/thong-ke)/, keywords: 'kiem tra ma tran ra de dac ta tao de tu tep file word pdf anh' },
  { group: 'giao', to: '/de-kiem-tra/thong-ke', feature: 'de-kiem-tra', label: 'Thống kê kiểm tra', desc: 'Điểm theo tuần, tháng, học kì; tải Excel', icon: 'chart', color: C.teal, keywords: 'thong ke bai kiem tra pho diem trung binh diem theo ki tuan thang nam hoc bao cao excel phan tich' },
  { group: 'giao', to: '/bai-viet', feature: 'bai-viet', label: 'Bài viết', desc: 'Giao đề viết, học sinh gửi bài', icon: 'pencil', color: C.orange, match: /^\/bai-viet/, keywords: 'tap lam van viet doan' },
  { group: 'giao', to: '/nop-bai', feature: 'nop-bai', label: 'Hộp nộp bài', desc: 'Thu ảnh, PDF, ghi âm của học sinh', icon: 'inbox', color: C.cyan, match: /^\/nop-bai/, badge: 'drop', keywords: 'nop bai hop nop bai anh pdf mp3 am thanh ghi am google drive thu bai tim bai' },
  { group: 'giao', to: '/bai-nop', label: 'Bài nộp & lưu trữ', desc: 'Tải về, dọn bài làm cũ', icon: 'folder', color: C.slate, match: /^\/bai-nop/, keywords: 'tai bai lam ca lop xoa bai nop bang cham dung luong luu tru zip' },
  { group: 'giao', to: '/rubric', label: 'Tiêu chí chấm', desc: 'Thang điểm để chấm bài viết', icon: 'clip', color: C.slate, keywords: 'rubric thang diem' },
  { group: 'lop', to: '/lop', label: 'Lớp học', desc: 'Danh sách, tổ, sơ đồ chỗ ngồi', icon: 'team', color: C.sky, match: /^\/lop(?!\/[^/]+\/ban-do)/, keywords: 'to nhom si so so do lop cho ngoi ban ghe' },
  { group: 'lop', to: '/hoc-sinh', label: 'Hồ sơ học sinh', desc: 'Kết quả và tiến bộ của từng em', icon: 'user', color: C.cyan, match: /^\/hoc-sinh/, keywords: 'ho so hoc sinh' },
  { group: 'lop', to: '/phan-quyen', label: 'Phân quyền', desc: 'Mở, tắt chức năng cho học sinh', icon: 'lock', color: C.slate, keywords: 'phan quyen chan an tat mo khoa chuc nang ung dung cho hoc sinh giao vien duoc phep' },
  { group: 'lop', to: '/phu-huynh', feature: 'phu-huynh', label: 'Phụ huynh', desc: 'Nhắn tin, gửi thông báo', icon: 'parent', color: C.pink, match: /^\/phu-huynh/, badge: 'parents', keywords: 'phu huynh tin nhan thong bao lien ket' },
  { group: 'lop', to: '/diem-danh', feature: 'diem-danh', label: 'Điểm danh', desc: 'Chấm hằng ngày, thống kê, Excel', icon: 'clock', color: C.teal, badge: 'attendance', keywords: 'chuyen can vang di muon thong ke tuan thang xuat nhap excel' },
  { group: 'lop', to: '/tt27', feature: 'tt27', label: 'Nhận xét TT27', desc: 'Viết nhận xét theo Thông tư 27', icon: 'passport', color: C.green, keywords: 'thong tu 27 danh gia nhan xet hoc ba' },
  { group: 'lop', to: '/kien-thuc', label: 'Kiến thức', desc: 'Lớp vững phần nào, hổng phần nào', icon: 'map', color: C.teal, match: /^\/(kien-thuc|lop\/[^/]+\/ban-do-kien-thuc)/, keywords: 'ban do kien thuc thanh thao lo hong' },
  { group: 'vui', to: '/thi-dua', feature: 'thi-dua', label: 'Thi đua', desc: 'Khen, nhắc nhở, điểm từng tổ', icon: 'trophy', color: C.amber, match: /^\/thi-dua/, keywords: 'khen nhac nho diem thi dua' },
  { group: 'vui', to: '/dau-truong', feature: 'dau-truong', label: 'Đấu trường', desc: 'Giải đấu, xếp hạng, thống kê leo tháp', icon: 'bolt', color: C.orange, match: /^\/dau-truong/, keywords: 'giai dau leo thap doi khang dau 1 1 mot mot thong ke dau truong' },
  { group: 'vui', to: '/vuon-lop', feature: 'vuon-lop', label: 'Vườn lớp & huy hiệu', desc: 'Cây của lớp lớn theo số sao', icon: 'sprout', color: C.lime, keywords: 'huy hieu sao vuon' },
  { group: 'vui', to: '/bong-hoa', label: 'Thống kê bông hoa', desc: 'Em nào có bao nhiêu hoa, từ việc nào', icon: 'flower', color: C.pink, keywords: 'bong hoa xu thong ke phan thuong nguon hoa doi do so hoa' },
  { group: 'bao-cao', to: '/bao-cao', feature: 'bao-cao', label: 'Báo cáo', desc: 'Kết quả theo lớp, khối, cả trường', icon: 'chart', color: C.sky, match: /^\/bao-cao(?!-bai-giao)/, keywords: 'bao cao truong khoi' },
  { group: 'bao-cao', to: '/xuat-nhap', feature: 'xuat-nhap', label: 'Xuất / nhập dữ liệu', desc: 'Excel, VnEdu, Google Classroom', icon: 'upload', color: C.slate, keywords: 'excel vnedu classroom xuat nhap' },
  { group: 'quan-tri', to: '/quan-tri', label: 'Bảng quản trị', desc: 'Tình hình chung của cả trường', icon: 'grid', color: C.sky, end: true, admin: true, keywords: 'quan tri admin bang dieu khien control tong quan toan quyen' },
  { group: 'quan-tri', to: '/quan-tri/noi-dung', label: 'Nội dung toàn trường', desc: 'Sửa, xoá bài của mọi giáo viên', icon: 'book', color: C.indigo, admin: true, keywords: 'quan tri sua xoa bai giang cau hoi goi bai giao de cua moi giao vien' },
  { group: 'quan-tri', to: '/quan-tri/giao-dien', label: 'Giao diện', desc: 'Tên trường, logo, màu, thực đơn', icon: 'image', color: C.pink, admin: true, keywords: 'quan tri ten logo mau thuong hieu bang tin thuc don menu sua chu trang nha' },
  { group: 'quan-tri', to: '/quan-tri/danh-muc', label: 'Tủ đồ, huy hiệu', desc: 'Số hoa đổi mỗi món, mốc đạt huy hiệu', icon: 'gift', color: C.amber, admin: true, keywords: 'quan tri cua hang tu do gia xu bong hoa linh vat mon do huy hieu moc danh muc' },
  { group: 'quan-tri', to: '/quan-tri/mau', label: 'Mẫu dùng chung', desc: 'Hành vi thi đua, mẫu tin, câu nhận xét', icon: 'scroll', color: C.orange, admin: true, keywords: 'quan tri mau thi dua hanh vi khen nhac nho mau tin phu huynh cau nhan xet' },
  { group: 'quan-tri', to: '/quan-tri/nhat-ky', label: 'Nhật ký, thùng rác', desc: 'Xem lại, hoàn tác, khôi phục', icon: 'clock', color: C.teal, admin: true, keywords: 'quan tri lich su hoan tac khoi phuc thung rac loi app' },
  { group: 'quan-tri', to: '/quan-tri/duyet-tai-khoan', label: 'Duyệt tài khoản', desc: 'Người mới đăng kí đang chờ', icon: 'check', color: C.green, admin: true, badge: 'signups', keywords: 'quan tri duyet dang ky nguoi moi cho duyet' },
  { group: 'quan-tri', to: '/quan-tri/lop', label: 'Quản lí lớp', desc: 'Tạo lớp, đổi chủ nhiệm', icon: 'team', color: C.indigo, admin: true, keywords: 'quan tri tao lop' },
  { group: 'quan-tri', to: '/quan-tri/tai-khoan', label: 'Tài khoản', desc: 'Mật khẩu, khoá, phiếu đăng nhập', icon: 'user', color: C.indigo, admin: true, keywords: 'quan tri tai khoan mat khau' },
  { group: 'quan-tri', to: '/quan-tri/luu-tru', label: 'Lưu trữ', desc: 'Dung lượng, bản sao lưu', icon: 'folder', color: C.slate, admin: true, keywords: 'quan tri luu tru dung luong anh bai nop' },
  { group: 'quan-tri', to: '/quan-tri/cai-dat', label: 'Cài đặt trường', desc: 'Học kì, hạn mức AI, môn học', icon: 'calendar', color: C.slate, admin: true, keywords: 'nam hoc hoc ki ngay bat dau han muc ai mon hoc them mon ten truong cai dat' },
  { group: 'quan-tri', to: '/quan-tri/ung-dung', label: 'Ứng dụng kết nối', desc: 'Ứng dụng ngoài của cả trường', icon: 'puzzle', color: C.violet, admin: true, keywords: 'lti ung dung ngoai' },
];

/** Mục luôn phải có trên thanh bên: Tổng quan và nhóm Quản trị (ẩn mất thì không vào sửa lại được). */
export const navKeep = (to: string): boolean => to === '/' || to.startsWith('/quan-tri');
/** Thanh bên sau khi áp phần quản trị đặt: tên, thứ tự, nhóm, mục ẩn, mục tự thêm. */
export function buildNav(m: SiteMenuGv | undefined): { groups: { id: string; label: string }[]; items: NavItem[] } {
  const own = (m?.groups ?? []).filter((g) => !NAV_GROUPS.some((x) => x.id === g.id)).map((g) => ({ id: g.id, label: g.label ?? '' }));
  const groups = arrangeMenu([...NAV_GROUPS, ...own], m?.groups).map(({ id, label }) => ({ id: id as string, label }));
  const has = new Set(groups.map((g) => g.id));
  const moved = new Map((m?.items ?? []).map((i) => [i.id, i.group]));
  const links = (m?.links ?? []).filter((l) => !l.hidden).map((l): NavItem & { id: string } => ({ id: l.id, to: l.url, label: l.label, icon: l.icon ?? 'star', color: C.slate, desc: /^https?:/i.test(l.url) ? 'Mở trang web khác' : undefined, group: l.group, ext: /^https?:/i.test(l.url) }));
  const items = arrangeMenu([...NAV.map((n) => ({ ...n, id: n.to })), ...links], m?.items, navKeep)
    .filter((n) => !n.hidden)
    .map(({ id, hidden: _h, ...n }): NavItem => {
      const g = navKeep(id) ? n.group : moved.get(id) ?? n.group;
      return { ...n, group: n.to === '/' ? undefined : g && has.has(g) ? g : 'day' };
    });
  return { groups, items };
}

/** Mục đang xem theo đường dẫn (mục khớp dài nhất). */
export function navFor(path: string): NavItem | undefined {
  let best: NavItem | undefined;
  for (const n of NAV) {
    const hit = n.match ? n.match.test(path) : n.end ? path === n.to : path === n.to || path.indexOf(n.to + '/') === 0;
    if (hit && (!best || n.to.length > best.to.length)) best = n;
  }
  return best;
}

/** Mục này (hoặc địa chỉ trong mục này) có được dùng không; `can` lấy từ useMyAccess. */
export const navOpen = (n: NavItem | undefined, can: (key: string) => boolean): boolean => !n?.feature || can(n.feature);
export const pathOpen = (to: string, can: (key: string) => boolean): boolean => navOpen(navFor(to.split('?')[0] ?? to), can);

/** "#2d7ff9" → "rgba(45, 127, 249, a)". */
export function tint(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Chuẩn hoá để tìm không dấu: "Điểm danh" → "diem danh". */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}
