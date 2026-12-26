/**
 * Chia sẻ câu hỏi, gói câu, bài đọc giữa thầy cô trong trường (docs/CHIA_SE_CAU_HOI.md, SQL 45).
 * Mặc định là của riêng người tạo. Người tạo chia sẻ thì thầy cô khác thấy và DÙNG được, không sửa, không xoá.
 */
import type { Profile } from './users';

/** Loại phần chia sẻ: từng câu, gói câu hỏi, bài đọc (đọc hiểu). */
export type BankKind = 'cau' | 'goi' | 'bai-doc';

/** denied: phần của thầy cô khác hoặc không còn. viaPack: câu vẫn đang chia sẻ vì nằm trong gói / bài đọc đã chia sẻ. */
export interface BankShareResult { done: string[]; denied: string[]; viaPack: string[] }
export interface BankAuthor { id: string; name: string }
/** Phần của mình đang được thầy cô khác dùng ở mấy chỗ (bài giao, gói, bài luyện, bài giảng). */
export interface BankUsage { uses: number; teachers: string[] }

export interface BankSource {
  /** Chia sẻ (on) hoặc thôi chia sẻ nhiều phần một lần. */
  share(kind: BankKind, ids: string[], on: boolean): Promise<BankShareResult>;
  /** Tên thầy cô có câu trong ngân hàng mà mình thấy được. */
  authors(): Promise<BankAuthor[]>;
  usage(kind: BankKind, ids: string[]): Promise<BankUsage>;
}

/** Người soạn: undefined = chưa biết (máy chủ cũ, bộ mẫu bản dùng thử), null = bộ chung không có chủ. */
export type BankOwner = string | null | undefined;

/** Người này sửa, xoá được phần này không. Chưa biết người soạn thì để máy chủ quyết định. */
export function canEditBank(me: Pick<Profile, 'id' | 'role'> | null | undefined, owner: BankOwner): boolean {
  if (!me) return false;
  if (me.role === 'admin') return true;
  return me.role === 'teacher' && (owner === undefined || owner === me.id);
}

/** Người soạn của gói câu, bài đọc: máy chủ bỏ trống createdBy khi không có chủ. */
export function bankOwnerOf(x: { createdBy?: string; shared?: boolean }): BankOwner {
  return x.createdBy ?? (x.shared === undefined ? undefined : null);
}

/** rieng: chỉ mình thấy; chia-se: đã chia sẻ; theo-goi: chia sẻ nhờ nằm trong gói đã chia sẻ; undefined: máy chủ chưa có chức năng này. */
export type BankState = 'rieng' | 'chia-se' | 'theo-goi';
export function bankState(x: { shared?: boolean; sharedByPack?: boolean }): BankState | undefined {
  if (x.shared === undefined) return undefined;
  return x.shared ? 'chia-se' : x.sharedByPack ? 'theo-goi' : 'rieng';
}
