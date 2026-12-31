/**
 * Đếm lần rời bài (thuần, không đụng tới trình duyệt). Trang báo trạng thái ("bài có đang hiện không", "có tiêu điểm không", "đang mở
 * máy ảnh, chọn tệp, xin micro không") mỗi khi có sự kiện và mỗi giây; ở đây quyết định lúc nào là một lần rời.
 *
 *  - Rời thoáng qua (bấm nhầm rồi quay lại ngay) không tính.
 *  - Một lần rời hay làm trang chớp ẩn, hiện vài lượt (khoá máy, đổi ứng dụng, xoay máy): quay lại chưa quá 2 giây mà ẩn tiếp thì vẫn là
 *    lần đó.
 *  - Mở máy ảnh, chọn tệp, hộp xin micro: ghi là `picker`, không tính là rời bài.
 *  - Tải lại trang: lần rời đang mở được giữ trong máy; trang mở lại ngay thì không tính là rời.
 */
import type { GuardEvent, GuardEventKind } from '@openedu/contracts';

/** Bài bị ẩn (tab, ứng dụng khác, tắt màn hình) quá ngần này mới tính. */
export const HIDDEN_MS = 2_000;
/** Bài vẫn hiện nhưng em bấm sang cửa sổ, thanh bên khác. Máy cảm ứng hay mất tiêu điểm vì thanh thông báo, bàn phím nên chờ lâu hơn. */
export const BLUR_MS = 3_000;
export const BLUR_TOUCH_MS = 10_000;
/** Quay lại chưa quá ngần này mà rời tiếp thì vẫn là một lần. */
export const SETTLE_MS = 2_000;
/** Đóng bài rồi vào lại trong ngần này (tải lại trang, bấm nhầm nút lùi) thì không tính. */
export const REOPEN_MS = 10_000;

export interface GuardSignal { visible: boolean; focused: boolean; held?: boolean }

/** Lần rời đang mở; lưu trong máy để tải lại trang không mất. */
export interface OpenLeave {
  cid: string;
  kind: Extract<GuardEventKind, 'hidden' | 'blur' | 'left' | 'picker'>;
  since: number;
  /** Đã đủ lâu để tính, đã báo. */
  sure: boolean;
  hiddenSince?: number;
  /** Đã quay lại lúc này, đang chờ xem có rời tiếp không. */
  backAt?: number;
  itemId?: string;
}

export interface LeaveChange {
  /** `start`: đủ lâu để tính. `back`: em vừa quay lại. `end`: xong hẳn lần này. */
  type: 'start' | 'back' | 'end';
  event: GuardEvent;
}

const toEvent = (o: OpenLeave, end?: number): GuardEvent => ({
  cid: o.cid, kind: o.kind, at: new Date(o.since).toISOString(), ...(end !== undefined ? { awayMs: Math.max(0, Math.round(end - o.since)) } : {}), ...(o.itemId ? { itemId: o.itemId } : {}),
});

export class LeaveWatch {
  open: OpenLeave | null = null;
  constructor(private o: { newId: () => string; blurMs?: number; hiddenMs?: number; settleMs?: number }) {}

  private enough(l: OpenLeave, now: number): boolean {
    const hidden = this.o.hiddenMs ?? HIDDEN_MS;
    if (l.hiddenSince !== undefined && now - l.hiddenSince >= hidden) return true;
    return now - l.since >= (l.kind === 'picker' ? hidden : this.o.blurMs ?? BLUR_MS);
  }

  update(now: number, s: GuardSignal, itemId?: string): LeaveChange[] {
    const away = !s.visible || !s.focused;
    const out: LeaveChange[] = [];
    let l = this.open;
    if (!l) {
      if (away) {
        this.open = { cid: this.o.newId(), kind: s.held ? 'picker' : s.visible ? 'blur' : 'hidden', since: now, sure: false, ...(s.visible ? {} : { hiddenSince: now }), ...(itemId ? { itemId } : {}) };
      }
      return out;
    }
    if (l.backAt !== undefined) {
      if (!away) {
        if (now - l.backAt >= (this.o.settleMs ?? SETTLE_MS)) { out.push({ type: 'end', event: toEvent(l, l.backAt) }); this.open = null; }
        return out;
      }
      if (now - l.backAt >= (this.o.settleMs ?? SETTLE_MS)) {
        // Hẹn giờ của trang bị ngủ nên chưa kịp chốt lần trước: chốt rồi mở lần mới.
        out.push({ type: 'end', event: toEvent(l, l.backAt) });
        this.open = null;
        return [...out, ...this.update(now, s, itemId)];
      }
      l = this.open = { ...l, backAt: undefined };
    }
    if (away) {
      if (!s.visible && l.hiddenSince === undefined) l = this.open = { ...l, hiddenSince: now, ...(l.kind === 'blur' && !l.sure ? { kind: 'hidden' as const } : {}) };
      else if (s.visible && l.hiddenSince !== undefined && !l.sure) {
        // Hiện lại nhưng chưa có tiêu điểm: đã ẩn đủ lâu thì tính, chưa thì đếm theo cách của `blur`.
        if (!this.enough(l, now)) l = this.open = { ...l, hiddenSince: undefined, ...(l.kind === 'hidden' ? { kind: 'blur' as const } : {}) };
      }
      if (!l.sure && this.enough(l, now)) { l = this.open = { ...l, sure: true }; out.push({ type: 'start', event: toEvent(l) }); }
      return out;
    }
    if (!l.sure) {
      if (!this.enough(l, now)) { this.open = null; return out; }
      l = { ...l, sure: true };
      out.push({ type: 'start', event: toEvent(l) });
    }
    this.open = { ...l, backAt: now };
    out.push({ type: 'back', event: toEvent(l, now) });
    return out;
  }

  /** Em đóng bài (bấm sang trang khác trong app) khi chưa nộp. */
  close(now: number, itemId?: string): OpenLeave {
    if (!this.open || this.open.backAt !== undefined) this.open = { cid: this.o.newId(), kind: 'left', since: now, sure: false, ...(itemId ? { itemId } : {}) };
    return this.open;
  }
}

/**
 * Vào lại bài: lần rời còn mở lúc trang đóng thì chốt. `pageBorn`: lúc trang này bắt đầu tải; tải lại trang trên mạng chậm mất cả nửa
 * phút nên đo tới lúc đó, không đo tới lúc bài hiện.
 */
export function reopen(open: OpenLeave | null, now: number, pageBorn?: number): GuardEvent | null {
  if (!open || open.since > now) return null;
  if (open.backAt !== undefined) return open.sure ? toEvent(open, open.backAt) : null;
  if (open.sure) return toEvent(open, now);
  const until = pageBorn !== undefined && pageBorn > open.since ? pageBorn : now;
  if (until - open.since < REOPEN_MS) return null;
  return toEvent({ ...open, kind: open.kind === 'picker' ? 'picker' : 'left' }, now);
}
