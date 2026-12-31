/** Bài giao mà giáo viên đã thu hồi (rút lại) hoặc xóa, để học sinh thấy rõ (SQL 63, docs/BAO_CAO_BAI_GIAO.md). Không có tên bài. */
export type GoneKind = 'lesson' | 'qpack' | 'package' | 'practice' | 'onthi' | 'exam' | 'work' | 'drop';
/** rut = thu hồi, còn hiện lại được; xoa = đã xóa hẳn. */
export type GoneHow = 'rut' | 'xoa';
export interface GoneItem {
  kind: GoneKind;
  /** Mã bài giao, mã ôn thi, mã đề, mã bài viết, mã hộp nộp bài. */
  id: string;
  how: GoneHow;
  /** Lúc em bắt đầu không thấy bài nữa. */
  at: string;
  /** Mã bài giảng / gói của bài giao. */
  target?: string;
  /** Lúc rút, xóa bài vốn không ở trang Hôm nay (hộp đã đóng, ôn thi đã khóa vì hết hạn): Hôm nay không thêm dòng. */
  quiet?: boolean;
}
