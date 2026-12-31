/** Thống kê bông hoa: em nào nhận bao nhiêu, từ việc nào (SQL 62, docs/BONG_HOA.md). */
import type { SubjectId } from './subjects';

/** Mục em tự luyện; ghi kèm mỗi lượt hoa từ SQL 62. */
export type FlowerOrigin = 'leo-thap' | 'on-lai' | 'luyen-dang';
/** 'tu-luyen' = lượt tự luyện trước SQL 62, sổ không ghi em làm ở mục nào. */
export type FlowerSource = 'bai-giang' | 'truc-tiep' | 'bai-viet' | 'khen' | 'dau' | FlowerOrigin | 'tu-luyen';

/** Khoảng thời gian [from, to), giờ ISO; để trống = từ trước tới nay. */
export interface FlowerRange { from?: string; to?: string }

export interface FlowerStudent {
  userId: string;
  /** Số hoa em đang có (nhận trừ đã đổi), tính từ trước tới nay. */
  balance: number;
  /** Số hoa đã đổi đồ trong đợt. */
  spent: number;
  /** Số hoa nhận trong đợt theo từng nguồn. */
  sources: Partial<Record<FlowerSource, number>>;
}

/** Một dòng nhật ký: gộp theo em, ngày, nguồn, tên bài. */
export interface FlowerRow {
  userId: string;
  /** YYYY-MM-DD, giờ Việt Nam. */
  day: string;
  /** Lần gần nhất trong dòng (ISO). */
  at: string;
  source: FlowerSource | 'doi-do';
  /** Tên bài giảng, lời khen, món đồ… Câu tự luyện thì không có. */
  title?: string;
  subject?: SubjectId;
  /** Thầy/cô đã khen. */
  by?: string;
  /** Âm = đổi hoa lấy đồ. */
  coins: number;
  /** Số câu đúng góp vào dòng này. */
  answers?: number;
  /** Số lần khen, thắng trận… góp vào dòng này. */
  times?: number;
  /** Có phần thưởng hoàn thành bài giảng. */
  done?: boolean;
}
export interface FlowerLog { rows: FlowerRow[]; /** Còn dòng cũ hơn chưa tải. */ more: boolean }

export interface FlowerService {
  stats(classId: string, range: FlowerRange): Promise<FlowerStudent[]>;
  /** Không có `userId` = cả lớp. */
  log(classId: string, opts: FlowerRange & { userId?: string }): Promise<FlowerLog>;
}
