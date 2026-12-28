/**
 * Điều hướng app giáo viên: mục hay dùng ghim ở đầu, các mục khác gom theo nhóm mở / đóng được (NAV_GROUPS).
 * Mỗi mục có một màu riêng — dùng cho ô biểu tượng trên thanh bên và ô biểu tượng ở đầu trang.
 * Dùng chung cho thanh bên, đầu trang (PageHead) và ô tìm nhanh (Ctrl+K).
 */
import { arrangeMenu, type SiteMenuGv, type TeacherFeature } from '@openedu/contracts';
import type { IconName } from '@openedu/ui';

export interface NavItem {
  to: string;
  label: string;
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
  badge?: 'review' | 'parents' | 'attendance' | 'signups';
}

/** Bảng màu mục — tươi, rõ trên nền xanh mực của thanh bên và trên nền trắng. */
export const C = {
  sky: '#2d7ff9', indigo: '#5b6cf0', violet: '#8b5cf6', green: '#1ea566', teal: '#0d9c94', cyan: '#0ea5c6',
  red: '#e5484d', orange: '#f0702a', amber: '#e8a10a', lime: '#5a9e1c', pink: '#db4b8a', slate: '#7c8aa5',
} as const;

export type NavGroupId = 'day' | 'giao' | 'lop' | 'vui' | 'bao-cao' | 'quan-tri';
/** Nhóm trên thanh bên, theo thứ tự hiện. */
export const NAV_GROUPS: { id: NavGroupId; label: string }[] = [
  { id: 'day', label: 'Dạy học' },
  { id: 'giao', label: 'Giao và chấm' },
  { id: 'lop', label: 'Lớp và học sinh' },
  { id: 'vui', label: 'Thi đua, đấu trường' },
  { id: 'bao-cao', label: 'Báo cáo, dữ liệu' },
  { id: 'quan-tri', label: 'Quản trị' },
];
/** Mục ghim sẵn ở đầu thanh bên; mỗi người đổi được (lưu trên máy). */
export const DEFAULT_PINS = ['/giao-bai', '/cham-bai', '/diem-danh', '/phu-huynh', '/truc-tiep'];
export const MAX_PINS = 8;

export const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: 'home', color: C.sky, end: true, keywords: 'trang chu viec hom nay dashboard' },
  { group: 'day', to: '/bai-giang', feature: 'bai-giang', label: 'Bài giảng', icon: 'book', color: C.indigo, match: /^\/bai-giang/, keywords: 'soan bai slide' },
  { group: 'day', to: '/ngan-hang', feature: 'ngan-hang', label: 'Ngân hàng câu hỏi', icon: 'puzzle', color: C.violet, keywords: 'cau hoi de item' },
  { group: 'day', to: '/doc-hieu', feature: 'doc-hieu', label: 'Đọc hiểu', icon: 'scroll', color: C.orange, keywords: 'doc hieu bai doc tieng viet van ban tho' },
  { group: 'day', to: '/truc-tiep', feature: 'truc-tiep', label: 'Trực tiếp', icon: 'tv', color: C.red, match: /^\/truc-tiep/, keywords: 'lop truc tiep tv trinh chieu' },
  { group: 'day', to: '/on-thi', feature: 'on-thi', label: 'Ôn thi', icon: 'scroll', color: C.amber, match: /^\/on-thi/, keywords: 'on thi trang nguyen vioedu violympic luyen thi de word' },
  { group: 'day', to: '/trang-hoc', feature: 'trang-hoc', label: 'Trang học', icon: 'puzzle', color: C.indigo, keywords: 'trang noi dung nhung web' },
  { group: 'day', to: '/ung-dung-cua-toi', feature: 'ung-dung-rieng', label: 'Ứng dụng của tôi', icon: 'puzzle', color: C.violet, teacher: true, keywords: 'them app rieng lti ung dung ngoai ket noi' },
  { group: 'day', to: '/thao-luan', feature: 'thao-luan', label: 'Thảo luận', icon: 'team', color: C.cyan, match: /^\/thao-luan/, keywords: 'thao luan tro chuyen y kien' },
  { group: 'day', to: '/ki-nang', label: 'Danh mục kĩ năng', icon: 'puzzle', color: C.violet, keywords: 'ky nang chuong trinh' },
  { group: 'giao', to: '/giao-bai', label: 'Giao bài', icon: 'check', color: C.green, keywords: 'bai tap ve nha han nop' },
  { group: 'giao', to: '/bao-cao-bai-giao', label: 'Báo cáo bài giao', icon: 'map', color: C.teal, keywords: 'tien do bai giao' },
  { group: 'giao', to: '/de-kiem-tra', feature: 'de-kiem-tra', label: 'Đề kiểm tra', icon: 'check', color: C.red, match: /^\/de-kiem-tra/, keywords: 'kiem tra ma tran ra de' },
  { group: 'giao', to: '/bai-viet', feature: 'bai-viet', label: 'Bài viết', icon: 'pencil', color: C.orange, match: /^\/bai-viet/, keywords: 'tap lam van viet doan' },
  { group: 'giao', to: '/cham-bai', label: 'Chấm bài', icon: 'eye', color: C.amber, match: /^\/cham-bai/, badge: 'review', keywords: 'duyet bai cham ai' },
  { group: 'giao', to: '/nop-bai', feature: 'nop-bai', label: 'Hộp nộp bài', icon: 'image', color: C.cyan, match: /^\/nop-bai/, keywords: 'nop bai hop nop bai anh pdf mp3 am thanh ghi am google drive thu bai tim bai' },
  { group: 'giao', to: '/bai-nop', label: 'Bài nộp & lưu trữ', icon: 'upload', color: C.slate, match: /^\/bai-nop/, keywords: 'tai bai lam ca lop xoa bai nop bang cham dung luong luu tru zip' },
  { group: 'giao', to: '/rubric', label: 'Tiêu chí chấm', icon: 'settings', color: C.slate, keywords: 'rubric thang diem' },
  { group: 'lop', to: '/lop', label: 'Lớp học', icon: 'team', color: C.sky, match: /^\/lop(?!\/[^/]+\/ban-do)/, keywords: 'to nhom si so so do lop cho ngoi ban ghe' },
  { group: 'lop', to: '/hoc-sinh', label: 'Hồ sơ học sinh', icon: 'user', color: C.cyan, match: /^\/hoc-sinh/, keywords: 'ho so hoc sinh' },
  { group: 'lop', to: '/phan-quyen', label: 'Phân quyền', icon: 'lock', color: C.slate, keywords: 'phan quyen chan an tat mo khoa chuc nang ung dung cho hoc sinh giao vien duoc phep' },
  { group: 'lop', to: '/phu-huynh', feature: 'phu-huynh', label: 'Phụ huynh', icon: 'parent', color: C.pink, match: /^\/phu-huynh/, badge: 'parents', keywords: 'phu huynh tin nhan thong bao lien ket' },
  { group: 'lop', to: '/diem-danh', feature: 'diem-danh', label: 'Điểm danh', icon: 'clock', color: C.teal, badge: 'attendance', keywords: 'chuyen can vang' },
  { group: 'lop', to: '/tt27', feature: 'tt27', label: 'Nhận xét TT27', icon: 'passport', color: C.green, keywords: 'thong tu 27 danh gia nhan xet hoc ba' },
  { group: 'lop', to: '/kien-thuc', label: 'Kiến thức', icon: 'map', color: C.teal, match: /^\/(kien-thuc|lop\/[^/]+\/ban-do-kien-thuc)/, keywords: 'ban do kien thuc thanh thao lo hong' },
  { group: 'vui', to: '/thi-dua', feature: 'thi-dua', label: 'Thi đua', icon: 'trophy', color: C.amber, match: /^\/thi-dua/, keywords: 'khen nhac nho diem thi dua' },
  { group: 'vui', to: '/dau-truong', feature: 'dau-truong', label: 'Đấu trường', icon: 'trophy', color: C.orange, match: /^\/dau-truong/, keywords: 'giai dau leo thap doi khang' },
  { group: 'vui', to: '/vuon-lop', feature: 'vuon-lop', label: 'Vườn lớp & huy hiệu', icon: 'star', color: C.lime, keywords: 'huy hieu sao vuon' },
  { group: 'bao-cao', to: '/bao-cao', feature: 'bao-cao', label: 'Báo cáo', icon: 'map', color: C.sky, match: /^\/bao-cao(?!-bai-giao)/, keywords: 'bao cao truong khoi' },
  { group: 'bao-cao', to: '/xuat-nhap', feature: 'xuat-nhap', label: 'Xuất / nhập dữ liệu', icon: 'upload', color: C.slate, keywords: 'excel vnedu classroom xuat nhap' },
  { group: 'quan-tri', to: '/quan-tri', label: 'Bảng quản trị', icon: 'home', color: C.sky, end: true, admin: true, keywords: 'quan tri admin bang dieu khien control tong quan toan quyen' },
  { group: 'quan-tri', to: '/quan-tri/noi-dung', label: 'Nội dung toàn trường', icon: 'book', color: C.indigo, admin: true, keywords: 'quan tri sua xoa bai giang cau hoi goi bai giao de cua moi giao vien' },
  { group: 'quan-tri', to: '/quan-tri/giao-dien', label: 'Giao diện', icon: 'image', color: C.pink, admin: true, keywords: 'quan tri ten logo mau thuong hieu bang tin thuc don menu sua chu trang nha' },
  { group: 'quan-tri', to: '/quan-tri/danh-muc', label: 'Cửa hàng, huy hiệu', icon: 'gift', color: C.amber, admin: true, keywords: 'quan tri gia xu mon do huy hieu moc danh muc' },
  { group: 'quan-tri', to: '/quan-tri/nhat-ky', label: 'Nhật ký, thùng rác', icon: 'clock', color: C.teal, admin: true, keywords: 'quan tri lich su hoan tac khoi phuc thung rac loi app' },
  { group: 'quan-tri', to: '/quan-tri/duyet-tai-khoan', label: 'Duyệt tài khoản', icon: 'check', color: C.green, admin: true, badge: 'signups', keywords: 'quan tri duyet dang ky nguoi moi cho duyet' },
  { group: 'quan-tri', to: '/quan-tri/lop', label: 'Quản lí lớp', icon: 'team', color: C.indigo, admin: true, keywords: 'quan tri tao lop' },
  { group: 'quan-tri', to: '/quan-tri/tai-khoan', label: 'Tài khoản', icon: 'user', color: C.indigo, admin: true, keywords: 'quan tri tai khoan mat khau' },
  { group: 'quan-tri', to: '/quan-tri/luu-tru', label: 'Lưu trữ', icon: 'map', color: C.slate, admin: true, keywords: 'quan tri luu tru dung luong anh bai nop' },
  { group: 'quan-tri', to: '/quan-tri/cai-dat', label: 'Năm học & kì', icon: 'settings', color: C.slate, admin: true, keywords: 'nam hoc hoc ki' },
  { group: 'quan-tri', to: '/quan-tri/ung-dung', label: 'Ứng dụng kết nối', icon: 'puzzle', color: C.violet, admin: true, keywords: 'lti ung dung ngoai' },
];

/** Mục luôn phải có trên thanh bên: Tổng quan và nhóm Quản trị (ẩn mất thì không vào sửa lại được). */
export const navKeep = (to: string): boolean => to === '/' || to.startsWith('/quan-tri');
/** Thanh bên sau khi áp phần quản trị đặt: tên, thứ tự, nhóm, mục ẩn, mục tự thêm. */
export function buildNav(m: SiteMenuGv | undefined): { groups: { id: string; label: string }[]; items: NavItem[] } {
  const own = (m?.groups ?? []).filter((g) => !NAV_GROUPS.some((x) => x.id === g.id)).map((g) => ({ id: g.id, label: g.label ?? '' }));
  const groups = arrangeMenu([...NAV_GROUPS, ...own], m?.groups).map(({ id, label }) => ({ id: id as string, label }));
  const has = new Set(groups.map((g) => g.id));
  const moved = new Map((m?.items ?? []).map((i) => [i.id, i.group]));
  const links = (m?.links ?? []).filter((l) => !l.hidden).map((l): NavItem & { id: string } => ({ id: l.id, to: l.url, label: l.label, icon: l.icon ?? 'star', color: C.slate, group: l.group, ext: /^https?:/i.test(l.url) }));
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
