/**
 * Trang quản trị (SQL 47, docs/QUAN_TRI.md): những gì quản trị đổi được trên hai app mà không cần sửa mã nguồn —
 * thương hiệu, bảng tin, thực đơn, chữ trên màn hình, cửa hàng, huy hiệu — và kho nội dung toàn trường, nhật ký, thùng rác.
 */
import type { RankId } from './badges';

/* ======================= màu ======================= */
export type SiteColor = 'troi' | 'ngoc' | 'la' | 'tim' | 'cam' | 'do' | 'hong' | 'muc';
/** Màu chính app học sinh: nút, liên kết · đậm · nền nhạt. Chữ trắng trên màu đậm đọc rõ (từ 4,5:1). */
export const SITE_KID_COLORS: Record<SiteColor, [string, string, string]> = {
  troi: ['#2d7ff9', '#1f63cf', '#e2efff'],
  ngoc: ['#0d9c94', '#0b7a75', '#dcf4f1'],
  la: ['#1ea566', '#157a4b', '#dcf5e8'],
  tim: ['#7c5cf0', '#5b3fc7', '#ede8ff'],
  cam: ['#dd6b12', '#b4480a', '#ffeddc'],
  do: ['#e0484f', '#b4232f', '#ffe5e6'],
  hong: ['#d9488b', '#b02a6b', '#ffe4f0'],
  muc: ['#3f5f9e', '#2b3f66', '#e6ecf7'],
};

/** Màu nhấn app giáo viên: sáng [màu, nền nhạt], tối [màu, nền nhạt]. */
export const SITE_PRO_COLORS: Record<SiteColor, [string, string, string, string]> = {
  troi: ['#1f63cf', '#e4eefd', '#6ea8ff', '#19294a'],
  ngoc: ['#0b7a75', '#dcf4f1', '#4fd1c5', '#0f332f'],
  la: ['#157a4b', '#dcf5e8', '#5fd39a', '#10301f'],
  tim: ['#6d3fd4', '#efe9fd', '#b497ff', '#2a1f4d'],
  cam: ['#b4480a', '#fdeadd', '#ffa366', '#3d2211'],
  do: ['#b4232f', '#fde7e8', '#ff9096', '#401a1e'],
  hong: ['#b02a6b', '#fce6f0', '#ff92c2', '#3d1a2b'],
  muc: ['#2b3f66', '#e6eaf3', '#a9bce6', '#1c2740'],
};
export const SITE_COLOR_LABEL: Record<SiteColor, string> = { troi: 'Xanh trời', ngoc: 'Xanh ngọc', la: 'Xanh lá', tim: 'Tím', cam: 'Cam', do: 'Đỏ', hong: 'Hồng', muc: 'Xanh mực' };

/* ======================= các phần cài đặt ======================= */
export interface SiteBrand {
  /** Tên ứng dụng, thay cho OPEN-EDU trên thanh bên, trang đăng nhập, tên thẻ trình duyệt. */
  name?: string;
  /** Dòng nhỏ dưới tên: app học sinh, app giáo viên. */
  tagHs?: string;
  tagGv?: string;
  /** Ảnh nhỏ (data:image…), thay cho ô chữ OE. */
  logo?: string;
  /** Lời nhắn ở trang đăng nhập. */
  loginNote?: string;
  colorHs?: SiteColor;
  colorGv?: SiteColor;
}

export type SiteAudience = 'dang-nhap' | 'hs' | 'gv' | 'ph';
export const SITE_AUDIENCES: { id: SiteAudience; label: string }[] = [
  { id: 'hs', label: 'Học sinh' },
  { id: 'gv', label: 'Giáo viên' },
  { id: 'ph', label: 'Phụ huynh' },
  { id: 'dang-nhap', label: 'Trang đăng nhập' },
];
export type SiteTone = 'tin' | 'nhac' | 'vui';
export interface SiteBanner {
  id: string;
  text: string;
  tone: SiteTone;
  to: SiteAudience[];
  /** Từ lúc, đến lúc (ISO). Trống = hiện ngay, hiện tới khi tắt. */
  from?: string;
  until?: string;
  url?: string;
  urlLabel?: string;
  off?: boolean;
}

export interface SiteMenuItem { id: string; label?: string; hidden?: boolean; group?: string }
/** Mục quản trị tự thêm: mở trang web khác (https://…) hoặc một trang trong app (/…). */
export interface SiteLink { id: string; label: string; url: string; icon?: SiteIcon; group?: string; hidden?: boolean }
/** Thứ tự trong danh sách = thứ tự hiện. Mục không có trong danh sách giữ chỗ gốc. */
export interface SiteMenuGv { groups?: { id: string; label?: string }[]; items?: SiteMenuItem[]; links?: SiteLink[] }
export interface SiteMenuHs { tabs?: SiteMenuItem[]; tiles?: SiteMenuItem[]; links?: SiteLink[] }

/** Chữ gốc trên màn hình → chữ mới. Khớp nguyên cả cụm. */
export interface SiteWord { from: string; to: string }
export interface SiteWords { hs?: SiteWord[]; gv?: SiteWord[] }

export interface SiteShopRow { id: string; name: string; price: number; active: boolean }
export interface SiteBadgeRow { id: string; title: string; hint: string; min: number; active: boolean }

export interface SiteRankRow { id: RankId; stars: number }

/** Hành vi thi đua chung: lớp chưa tự sửa danh sách riêng thì dùng danh sách này. */
export interface SiteBehavior { id: string; label: string; points: number; icon: string; kind: 'positive' | 'needs-work' }
/** Mẫu tin gửi phụ huynh. `one`: mẫu gửi riêng từng gia đình; `ack`: nhờ phụ huynh bấm xác nhận. */
export interface SiteParentTpl { id: string; label: string; title: string; body: string; ack?: boolean; one?: boolean }
/** Câu nhận xét khi chấm bài, theo mức. Câu đầu của mỗi ô là câu dùng khi thầy/cô để trống. */
export type SiteComments = Record<'T' | 'H' | 'C', { student: string[]; parent: string[] }>;

export interface Site {
  brand?: SiteBrand;
  banners?: SiteBanner[];
  menuGv?: SiteMenuGv;
  menuHs?: SiteMenuHs;
  words?: SiteWords;
  /** Món đổi bằng xu và đồ cao cấp (giá 0). */
  shop?: SiteShopRow[];
  badges?: SiteBadgeRow[];
  /** Mốc sao của các hạng linh vật (SQL 48). */
  ranks?: SiteRankRow[];
  /** Mẫu dùng chung của trường (SQL 52). Học sinh, phụ huynh chỉ nhận `behaviors`. */
  behaviors?: SiteBehavior[];
  parentTpl?: SiteParentTpl[];
  comments?: SiteComments;
}
export type SiteKey = keyof Site;
export const SITE_KEY_LABEL: Record<SiteKey, string> = {
  brand: 'Tên, logo, màu', banners: 'Bảng tin', menuGv: 'Thực đơn giáo viên', menuHs: 'Trang nhà học sinh', words: 'Sửa chữ', shop: 'Cửa hàng', badges: 'Huy hiệu', ranks: 'Hạng linh vật',
  behaviors: 'Hành vi thi đua', parentTpl: 'Mẫu tin phụ huynh', comments: 'Câu nhận xét',
};

/** Biểu tượng chọn được cho mục tự thêm (có trong bộ biểu tượng của app). */
export const SITE_ICONS = ['star', 'book', 'map', 'puzzle', 'trophy', 'gift', 'pencil', 'image', 'video', 'tv', 'chat', 'bell', 'scroll', 'team', 'search', 'sprout', 'play', 'mic'] as const;
export type SiteIcon = (typeof SITE_ICONS)[number];

export const APP_NAME = 'OPEN-EDU';
export const SITE_LIMITS = { name: 30, tag: 60, note: 400, logo: 60_000, banner: 300, banners: 10, label: 40, links: 12, words: 300, word: 300 } as const;

/** Địa chỉ được phép đặt vào mục tự thêm: https://…, http://… hoặc /… trong app (không nhận javascript:, //…). */
export const siteUrlOk = (u: string): boolean => /^(https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/i.test(u) && u.length <= 1000;

/** Bảng tin đang hiện cho một nhóm người. */
export function activeBanners(list: readonly SiteBanner[] | undefined, who: SiteAudience, now: number = Date.now()): SiteBanner[] {
  return (list ?? []).filter((b) => !b.off && b.text.trim() && b.to.includes(who) && !(b.from && Date.parse(b.from) > now) && !(b.until && Date.parse(b.until) <= now));
}

/** Xếp lại, đổi tên, ẩn các mục có sẵn theo danh sách quản trị đặt. `keep`: mục không bao giờ ẩn. */
export function arrangeMenu<T extends { id: string; label: string }>(base: readonly T[], rules: readonly SiteMenuItem[] | undefined, keep: (id: string) => boolean = () => false): (T & { hidden: boolean })[] {
  const at = new Map((rules ?? []).map((r, i) => [r.id, { r, i }]));
  // Mục mới của bản sau (chưa có trong danh sách đã lưu) đứng ngay sau mục liền trước nó ở bản gốc.
  let last = -1;
  return base
    .map((b, n) => {
      const hit = at.get(b.id);
      last = hit ? hit.i : last;
      return { row: { ...b, label: hit?.r.label?.trim() || b.label, hidden: !!hit?.r.hidden && !keep(b.id) }, i: last, own: !!hit, n };
    })
    .sort((x, y) => x.i - y.i || Number(y.own) - Number(x.own) || x.n - y.n)
    .map((x) => x.row);
}


/* ======================= kho nội dung toàn trường ======================= */
export type ContentKind =
  | 'bai-giang' | 'cau-hoi' | 'goi' | 'bai-doc' | 'on-thi' | 'de' | 'tieu-chi' | 'bai-giao' | 'bai-viet' | 'trang-hoc' | 'thao-luan' | 'thong-bao' | 'hop-nop' | 'giai-dau' | 'nhan-xet';
/** Loại ô sửa nhanh. `gio?` = ngày giờ, để trống được. */
export type ContentFieldType = 'chu' | 'doan' | 'khoi' | 'mon' | 'co' | 'so' | 'gio' | 'gio?' | 'chon';
export interface ContentField { id: string; label: string; type: ContentFieldType; max?: number; options?: { value: string; label: string }[]; help?: string }
export interface ContentKindInfo {
  id: ContentKind;
  label: string;
  /** "3 bài giảng" */
  unit: string;
  owned: boolean;
  byClass: boolean;
  fields: ContentField[];
}

const NAME: ContentField = { id: 'title', label: 'Tên', type: 'chu', max: 150 };
const GRADE: ContentField = { id: 'grade', label: 'Lớp', type: 'khoi' };
const SUBJECT: ContentField = { id: 'subject', label: 'Môn', type: 'mon' };
const SHARED: ContentField = { id: 'shared', label: 'Chia sẻ cho cả trường', type: 'co' };
const NOTE: ContentField = { id: 'note', label: 'Ghi chú', type: 'doan', max: 2000 };
const STATUS: ContentField = { id: 'status', label: 'Trạng thái', type: 'chon', options: [{ value: 'published', label: 'Đang dùng' }, { value: 'draft', label: 'Bản nháp' }] };

/** Trùng với v2_private.content_kinds ở SQL 47: loại nào, sửa nhanh được những ô nào. */
export const CONTENT_KINDS: ContentKindInfo[] = [
  { id: 'bai-giang', label: 'Bài giảng', unit: 'bài giảng', owned: true, byClass: false, fields: [NAME, GRADE, SUBJECT, { id: 'description', label: 'Mô tả', type: 'doan', max: 2000 }, { id: 'minutes', label: 'Số phút', type: 'so' }, STATUS] },
  { id: 'cau-hoi', label: 'Câu hỏi', unit: 'câu hỏi', owned: true, byClass: false, fields: [{ id: 'difficulty', label: 'Mức', type: 'chon', options: [{ value: 'nhan-biet', label: 'Nhận biết' }, { value: 'ket-noi', label: 'Kết nối' }, { value: 'van-dung', label: 'Vận dụng' }] }, { id: 'hint', label: 'Gợi ý', type: 'doan', max: 2000 }, { id: 'explanation', label: 'Lời giải', type: 'doan', max: 4000 }, SHARED] },
  { id: 'goi', label: 'Gói câu hỏi', unit: 'gói', owned: true, byClass: false, fields: [NAME, GRADE, SUBJECT, NOTE, SHARED] },
  { id: 'bai-doc', label: 'Bài đọc', unit: 'bài đọc', owned: true, byClass: false, fields: [NAME, { id: 'author', label: 'Tác giả', type: 'chu', max: 200 }, GRADE, SUBJECT, { id: 'body', label: 'Nội dung', type: 'doan', max: 20000 }, NOTE, SHARED] },
  { id: 'on-thi', label: 'Đề ôn thi', unit: 'đề ôn thi', owned: true, byClass: false, fields: [{ ...NAME, max: 120 }, GRADE, { id: 'minutes', label: 'Số phút', type: 'so' }, STATUS] },
  { id: 'tieu-chi', label: 'Tiêu chí chấm', unit: 'bộ tiêu chí', owned: true, byClass: false, fields: [NAME, GRADE, SUBJECT, { id: 'model_answer', label: 'Bài mẫu', type: 'doan', max: 8000 }] },
  { id: 'nhan-xet', label: 'Mẫu nhận xét', unit: 'mẫu nhận xét', owned: true, byClass: false, fields: [{ id: 'text', label: 'Lời nhận xét', type: 'doan', max: 1000 }, SHARED] },
  { id: 'bai-giao', label: 'Bài đã giao', unit: 'bài giao', owned: true, byClass: true, fields: [NAME, { id: 'open_at', label: 'Mở lúc', type: 'gio' }, { id: 'due_at', label: 'Hạn nộp', type: 'gio?' }, { id: 'late_policy', label: 'Quá hạn', type: 'chon', options: [{ value: 'allow', label: 'Vẫn nộp được' }, { value: 'lock', label: 'Khoá' }] }] },
  { id: 'de', label: 'Đề kiểm tra', unit: 'đề', owned: true, byClass: true, fields: [{ ...NAME, max: 200 }, { id: 'open_at', label: 'Mở lúc', type: 'gio' }, { id: 'close_at', label: 'Đóng lúc', type: 'gio' }, { id: 'duration_min', label: 'Số phút làm bài', type: 'so' }, { id: 'max_attempts', label: 'Số lần làm', type: 'so' }] },
  { id: 'bai-viet', label: 'Bài viết', unit: 'bài viết', owned: true, byClass: true, fields: [NAME, { id: 'due_at', label: 'Hạn nộp', type: 'gio?' }, { id: 'allow_photo', label: 'Nộp bằng ảnh', type: 'co' }, { id: 'allow_text', label: 'Gõ trên máy', type: 'co' }] },
  { id: 'trang-hoc', label: 'Trang học', unit: 'trang', owned: true, byClass: true, fields: [{ ...NAME, max: 200 }, { id: 'description', label: 'Mô tả', type: 'doan', max: 500 }, { id: 'body', label: 'Nội dung', type: 'doan', max: 20000 }, { id: 'url', label: 'Địa chỉ trang (nếu là trang nhúng)', type: 'chu', max: 1000 }, { id: 'hidden', label: 'Đang ẩn với học sinh', type: 'co' }] },
  { id: 'thao-luan', label: 'Thảo luận', unit: 'phòng thảo luận', owned: true, byClass: true, fields: [{ ...NAME, max: 200 }, { id: 'prompt', label: 'Câu hỏi thảo luận', type: 'doan', max: 4000 }, { id: 'moderation', label: 'Duyệt ý kiến', type: 'chon', options: [{ value: 'pre', label: 'Duyệt trước khi hiện' }, { value: 'post', label: 'Hiện ngay, thầy/cô ẩn sau' }] }, { id: 'locked', label: 'Khoá, không gửi thêm', type: 'co' }, { id: 'pinned', label: 'Ghim lên đầu', type: 'co' }, { id: 'archived', label: 'Cất đi', type: 'co' }] },
  { id: 'thong-bao', label: 'Thông báo phụ huynh', unit: 'thông báo', owned: true, byClass: true, fields: [{ ...NAME, max: 200 }, { id: 'body', label: 'Nội dung', type: 'doan', max: 5000 }] },
  { id: 'hop-nop', label: 'Hộp nộp bài', unit: 'hộp', owned: true, byClass: true, fields: [{ ...NAME, max: 160 }, { id: 'note', label: 'Lời dặn', type: 'doan', max: 4000 }, { id: 'max_files', label: 'Số tệp mỗi lượt (tối đa 10)', type: 'so' }, { id: 'resend', label: 'Cho nộp lại', type: 'co' }, { id: 'archived', label: 'Rút lại', type: 'co' }] },
  { id: 'giai-dau', label: 'Giải đấu', unit: 'giải', owned: true, byClass: true, fields: [{ ...NAME, max: 80 }, { id: 'note', label: 'Ghi chú', type: 'chu', max: 200 }] },
];
export const CONTENT_KIND_BY_ID = /*#__PURE__*/ Object.fromEntries(CONTENT_KINDS.map((k) => [k.id, k])) as Record<ContentKind, ContentKindInfo>;

export interface ContentRow {
  id: string;
  title: string;
  owner: string | null;
  ownerName: string | null;
  classId: string | null;
  className: string | null;
  grade: number | null;
  subject: string | null;
  /** Lần sửa cuối (hoặc lúc tạo). */
  at: string | null;
  /** Giá trị hiện tại của các ô sửa nhanh. */
  fields: Record<string, unknown>;
}
export interface ContentQuery { kind: ContentKind; q?: string; owner?: string; classId?: string; grade?: number; offset?: number; limit?: number }
export interface ContentPage { total: number; rows: ContentRow[] }
/** Đổi gì cho nhiều mục cùng lúc; `owner` = giao cho thầy cô khác phụ trách. */
export type ContentPatch = Record<string, unknown> & { owner?: string };
/** Xoá thì mất theo những gì: số dòng theo bảng. */
export interface ContentImpact { total: number; parts: { table: string; rows: number }[]; use?: number; blocked?: string }

/* ======================= nhật ký, thùng rác, tổng quan ======================= */
export type AdminAction = 'cai-dat' | 'sua' | 'xoa' | 'them' | 'vai-tro' | 'hoan-tac';
export interface AdminLogRow {
  id: number;
  at: string;
  byName: string | null;
  action: AdminAction;
  /** Loại: SiteKey, ContentKind, 'lop', 'tai-khoan', 'truong'. */
  kind: string;
  target: string;
  title: string;
  /** Những ô đã đổi: trước → sau (chữ dài đã rút gọn). */
  changes: { field: string; from: unknown; to: unknown }[];
  /** Hoàn tác được không; đã hoàn tác lúc nào. */
  canUndo: boolean;
  undoneAt: string | null;
  /** Số dòng dữ liệu nằm trong thùng rác. */
  rows?: number;
}
export interface AdminErrorRow { id: number; at: string; app: string; message: string; url: string | null; who: string | null; version: string | null }
export interface AdminOverview {
  counts: Partial<Record<ContentKind | 'hoc-sinh' | 'giao-vien' | 'phu-huynh' | 'lop', number>>;
  todo: { signups: number; reports: number; errors: number; noTeacher: number; noClass: number };
  trash: number;
}

export interface SiteSource {
  /** Không có SQL 47: trả {} (mọi thứ như bản gốc). */
  get(): Promise<Site>;
  save<K extends SiteKey>(key: K, value: Site[K] | null): Promise<void>;
  overview(): Promise<AdminOverview>;
  content(q: ContentQuery): Promise<ContentPage>;
  saveContent(kind: ContentKind, ids: string[], patch: ContentPatch): Promise<number>;
  impact(kind: ContentKind, ids: string[]): Promise<ContentImpact>;
  removeContent(kind: ContentKind, ids: string[]): Promise<number>;
  log(f: { trash?: boolean; before?: number; limit?: number }): Promise<AdminLogRow[]>;
  /** Trả câu báo kết quả. */
  undo(id: number): Promise<string>;
  /** Xoá hẳn khỏi thùng rác. */
  purge(ids: number[]): Promise<number>;
  errors(): Promise<AdminErrorRow[]>;
  clearErrors(): Promise<void>;
  setRole(userId: string, role: 'teacher' | 'admin'): Promise<void>;
}
