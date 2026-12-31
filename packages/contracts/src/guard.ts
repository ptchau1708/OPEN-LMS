/**
 * Chế độ phòng thi: thầy/cô bật cho từng đề kiểm tra, từng bài giao. Em làm bài toàn màn hình; rời bài thì máy nhắc và ghi lại
 * cho thầy/cô; tắt gợi ý AI; chặn chép, dán. Trình duyệt không chặn hẳn được mở tab mới hay dùng máy khác, nên đây là nhắc và ghi,
 * không phải khoá máy (docs/PHONG_THI.md).
 */
export interface GuardSettings {
  on: boolean;
  /** Rời quá ngần này lần thì máy thu bài. 0 = chỉ nhắc và ghi lại. Bài giảng, trò chơi không có nộp bài nên không dùng. */
  maxLeaves: number;
  /** Cho em bấm nghe đọc đề. */
  listen: boolean;
}

export const GUARD_LIMITS = [0, 3, 5, 10] as const;
/** Đề kiểm tra mới: bật sẵn. */
export const GUARD_ON: GuardSettings = { on: true, maxLeaves: 0, listen: true };
/** Bài luyện tập: tắt sẵn. */
export const GUARD_OFF: GuardSettings = { on: false, maxLeaves: 0, listen: true };

/** Bài kiểm tra (`exam`), bài ôn thi được giao (`onthi`), còn lại (`asg`: bài giảng, gói câu hỏi, trò chơi). */
export type GuardWork = 'exam' | 'asg' | 'onthi';
export interface GuardRef { work: GuardWork; id: string }

/**
 * `hidden`: mở tab, ứng dụng khác hoặc tắt màn hình. `blur`: bấm ra cửa sổ, thanh bên khác mà bài vẫn hiện. `left`: đóng bài rồi vào lại.
 * Ba loại này là "rời bài". Còn lại chỉ ghi cho biết: `picker` mở máy ảnh, chọn tệp, hộp xin micro; `fullscreen-exit` thoát toàn màn
 * hình; `no-fullscreen` máy không bật được toàn màn hình; `copy` thử chép, dán.
 */
export type GuardEventKind = 'hidden' | 'blur' | 'left' | 'picker' | 'fullscreen-exit' | 'no-fullscreen' | 'copy';
export const GUARD_EVENT_KINDS: readonly GuardEventKind[] = ['hidden', 'blur', 'left', 'picker', 'fullscreen-exit', 'no-fullscreen', 'copy'];
export const GUARD_LEAVE_KINDS: readonly GuardEventKind[] = ['hidden', 'blur', 'left'];

export interface GuardEvent {
  /** Mã do máy em đặt: gửi lại nhiều lần vẫn là một lần. */
  cid: string;
  kind: GuardEventKind;
  at: string;
  /** Rời bao lâu. Chưa có = em chưa quay lại. */
  awayMs?: number;
  itemId?: string;
}
/** Sự kiện thầy/cô xem: kèm lần làm (đề, gói câu hỏi) hoặc vòng (ôn thi). */
export interface GuardLogRow extends GuardEvent { attemptId?: string; part?: number }

export interface GuardState {
  /** null = bài này không bật. */
  settings: GuardSettings | null;
  serverNow: string;
  /** Những lần đã ghi của lần làm này (tải lại trang không mất). */
  events: GuardEvent[];
  /** Bài giảng, trò chơi: em đã làm xong, mở lại để xem thì không theo dõi nữa. */
  done?: boolean;
}

export interface GuardService {
  /** Em mở bài. Có `attemptId` hoặc `enter` thì máy chủ ghi nhận em đang làm (để tắt AI). */
  state(ref: GuardRef, opts?: { attemptId?: string; enter?: boolean }): Promise<GuardState>;
  /** Gửi thêm sự kiện; mảng rỗng = báo em vẫn đang làm. `done`: em đã xong bài giảng, trò chơi. */
  log(ref: GuardRef, events: GuardEvent[], opts?: { attemptId?: string; done?: boolean }): Promise<void>;
  /** Thầy/cô: mọi lần rời bài của từng em. */
  report(ref: GuardRef): Promise<Record<string, GuardLogRow[]>>;
}

/** Đọc cấu hình từ dữ liệu lưu; sai hoặc trống = null (không bật). */
export function readGuard(v: unknown): GuardSettings | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  const n = Math.round(Number(x.maxLeaves));
  return { on: x.on === true, maxLeaves: Number.isFinite(n) ? Math.max(0, Math.min(50, n)) : 0, listen: x.listen !== false };
}

/** Bài không tính giờ (bài giảng, trò chơi, gói câu hỏi không đặt giờ): rời quá chừng này là em nghỉ, làm tiếp lúc khác. */
export const GUARD_BREAK_MS = 30 * 60_000;

export interface GuardCount {
  leaves: number;
  awayMs: number;
  /** Đang rời, chưa quay lại. */
  open: boolean;
  fullscreenExits: number;
  noFullscreen: boolean;
  copies: number;
  pickerMs: number;
  /** Nghỉ rồi làm tiếp: không tính là rời bài. */
  breaks: number;
}
/** `breakMs`: bài không tính giờ thì truyền GUARD_BREAK_MS. */
export function countGuard(events: readonly GuardEvent[], breakMs = Infinity): GuardCount {
  const c: GuardCount = { breaks: 0, leaves: 0, awayMs: 0, open: false, fullscreenExits: 0, noFullscreen: false, copies: 0, pickerMs: 0 };
  for (const e of events) {
    if (GUARD_LEAVE_KINDS.includes(e.kind) && (e.awayMs ?? 0) >= breakMs) c.breaks++;
    else if (GUARD_LEAVE_KINDS.includes(e.kind)) {
      c.leaves++;
      c.awayMs += e.awayMs ?? 0;
      if (e.awayMs === undefined) c.open = true;
    } else if (e.kind === 'picker') c.pickerMs += e.awayMs ?? 0;
    else if (e.kind === 'fullscreen-exit') c.fullscreenExits++;
    else if (e.kind === 'no-fullscreen') c.noFullscreen = true;
    else c.copies++;
  }
  return c;
}
