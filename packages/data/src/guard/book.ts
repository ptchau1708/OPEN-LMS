/**
 * Sổ ghi rời bài của một lần làm, giữ trong máy em: tải lại trang, mất mạng không mất. Mỗi sự kiện có mã riêng nên gửi lại bao nhiêu
 * lần máy chủ cũng chỉ ghi một.
 */
import type { GuardEvent } from '@openedu/contracts';
import type { OpenLeave } from './watch';

interface Saved { at: number; open: OpenLeave | null; all: GuardEvent[]; out: string[] }
type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export const BOOK_PREFIX = 'oe.pt.';
/** Tối đa một lần làm (máy chủ cũng giữ chừng này). */
export const MAX_GUARD_EVENTS = 300;
const KEEP_MS = 30 * 86_400_000;

export class GuardBook {
  private d: Saved = { at: 0, open: null, all: [], out: [] };
  private key: string;
  private sending = false;
  constructor(key: string, private box: Box | null, now = Date.now()) {
    this.key = BOOK_PREFIX + key;
    try {
      const old: string[] = [];
      for (let i = 0; box && i < box.length; i++) {
        const k = box.key(i);
        if (k?.startsWith(BOOK_PREFIX) && k !== this.key && now - Number((JSON.parse(box.getItem(k) ?? '{}') as Partial<Saved>).at ?? 0) > KEEP_MS) old.push(k);
      }
      old.forEach((k) => box?.removeItem(k));
      const s = JSON.parse(box?.getItem(this.key) ?? 'null') as Partial<Saved> | null;
      if (s) this.d = { at: Number(s.at) || 0, open: s.open ?? null, all: Array.isArray(s.all) ? s.all : [], out: Array.isArray(s.out) ? s.out : [] };
    } catch { /* máy chặn lưu trữ: vẫn đếm trong phiên này */ }
  }
  private save(): void {
    this.d.at = Date.now();
    try { this.box?.setItem(this.key, JSON.stringify(this.d)); } catch { /* đầy bộ nhớ */ }
  }
  get events(): readonly GuardEvent[] { return this.d.all; }
  get open(): OpenLeave | null { return this.d.open; }
  get waiting(): number { return this.d.out.length; }
  setOpen(o: OpenLeave | null): void {
    if (o === this.d.open) return;
    this.d.open = o;
    this.save();
  }
  private merge(e: GuardEvent): boolean {
    const i = this.d.all.findIndex((x) => x.cid === e.cid);
    if (i < 0) {
      if (this.d.all.length >= MAX_GUARD_EVENTS) return false;
      this.d.all = [...this.d.all, e];
      return true;
    }
    const old = this.d.all[i]!;
    if (e.awayMs === undefined || e.awayMs <= (old.awayMs ?? -1)) return false;
    this.d.all = this.d.all.map((x) => (x.cid === e.cid ? { ...old, awayMs: e.awayMs } : x));
    return true;
  }
  /** Ghi thêm, hoặc cập nhật thời gian rời của sự kiện đã có. */
  put(e: GuardEvent): void {
    if (!this.merge(e)) return;
    if (!this.d.out.includes(e.cid)) this.d.out = [...this.d.out, e.cid];
    this.save();
  }
  /** Những lần máy chủ đã ghi (làm tiếp trên máy khác, xoá dữ liệu trình duyệt). */
  known(list: readonly GuardEvent[]): void {
    list.forEach((e) => this.merge(e));
    this.save();
  }
  /** Gửi những gì chưa gửi. Lỗi thì để lại, lần sau gửi tiếp. */
  async flush(send: (events: GuardEvent[]) => Promise<void>): Promise<boolean> {
    if (!this.d.out.length) return true;
    if (this.sending) return false;
    this.sending = true;
    try {
      const batch = this.d.all.filter((e) => this.d.out.includes(e.cid));
      await send(batch);
      const same = new Set(batch.filter((e) => this.d.all.includes(e)).map((e) => e.cid));
      this.d.out = this.d.out.filter((c) => !same.has(c));
      this.save();
      return !this.d.out.length;
    } catch {
      return false;
    } finally {
      this.sending = false;
    }
  }
  /** Đã nộp và gửi hết: bỏ sổ. */
  drop(): void {
    try { this.box?.removeItem(this.key); } catch { /* bỏ qua */ }
  }
}
