/**
 * Theo dõi em trong lúc làm bài ở chế độ phòng thi (docs/PHONG_THI.md): toàn màn hình, đếm lần rời bài, che bài, gửi về máy chủ.
 * Cách đếm nằm ở packages/data/src/guard/watch.ts; sổ ghi giữ trong máy em ở guard/book.ts.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { GUARD_BREAK_MS, GUARD_LEAVE_KINDS, countGuard, type GuardEvent, type GuardRef, type GuardSettings } from '@openedu/contracts';
import { BLUR_MS, BLUR_TOUCH_MS, GuardBook, LeaveWatch, REOPEN_MS, reopen, useGuardService } from '@openedu/data';
import { awayHeld, clearAwayHolds, holdAway } from '@openedu/ui';
import { antiCopy } from './antiCopy';
import { FULLSCREEN_EVENTS, canFullscreen, enterFullscreen, exitFullscreen, isFullscreen } from './fullscreen';

/** Tấm che bài. `away`: em bấm ra ngoài, bài chờ em. `back`: em vừa quay lại. `full`: cần vào lại toàn màn hình. `over`: quá số lần, thu bài. */
export type Cover =
  | { kind: 'start'; again: boolean; back?: { ms: number; n: number } }
  | { kind: 'away' }
  | { kind: 'back'; ms: number; n: number }
  | { kind: 'full'; soft: boolean }
  | { kind: 'over'; n: number };

const COVER_BLUR_MS = 1_000;
/** Chờ xem thoát toàn màn hình là do em rời bài, do mở máy ảnh, hay do em bấm thoát. */
const FS_DECIDE_MS = 700;
/** Máy cảm ứng văng khỏi toàn màn hình chừng này lần thì cho em làm tiếp không toàn màn hình. */
const FS_GIVE_UP = 3;
const PING_MS = 180_000;
const COPY_EVERY_MS = 20_000;
/** Mở máy ảnh, hộp chọn tệp: từ lúc bấm tới lúc trang mất tiêu điểm nhiều nhất chừng này. */
const PICK_MS = 8_000;

const isTouch = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
const newId = () => {
  const a = new Uint32Array(4);
  window.crypto.getRandomValues(a);
  return Array.from(a, (x) => x.toString(36)).join('').padEnd(12, '0').slice(0, 30);
};
const box = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const typing = () => { const a = document.activeElement; return a instanceof HTMLElement && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT'); };
/** Bài đang đóng giữa chừng, chờ xem em có vào lại ngay không. */
const leaving = new Map<string, number>();

export interface WorkGuardOpts {
  /** null = bài không bật, hoặc đã làm xong. */
  guard: GuardSettings | null;
  work: GuardRef | null;
  userId: string;
  attemptId?: string;
  itemId?: string;
  /** Bài chưa có trang giới thiệu riêng (bài giảng, trò chơi): che lại, cho em đọc cách làm rồi mới bắt đầu. */
  intro?: boolean;
  /** Bài không tính giờ: nghỉ lâu rồi làm tiếp thì không tính là rời bài. */
  canPause?: boolean;
  onAway?: (ms: number) => void;
}

export function useWorkGuard(o: WorkGuardOpts) {
  const on = !!o.guard?.on && !!o.work;
  const svc = useGuardService();
  const [cover, setCoverState] = useState<Cover | null>(() => (on && (o.intro || (canFullscreen() && !isFullscreen())) ? { kind: 'start', again: !o.intro } : null));
  const [nudge, setNudge] = useState(0);
  const [photo, setPhoto] = useState<string | null>(null);
  const [exits, setExits] = useState(0);
  const [over, setOver] = useState(false);
  const coverRef = useRef(cover);
  const opt = useRef(o);
  opt.current = o;
  const ctl = useRef<{ finish: (done?: boolean) => Promise<void>; resume: (full: boolean) => Promise<void>; book: GuardBook } | null>(null);
  const setCover = useCallback((c: Cover | null) => { coverRef.current = c; setCoverState(c); }, []);

  const key = on && o.work ? [o.userId, o.work.work, o.work.id, o.attemptId ?? ''].join('.') : '';
  useEffect(() => {
    if (!key) return;
    const { work, attemptId } = opt.current;
    const ref = work!;
    const t = window.setTimeout.bind(window);
    window.clearTimeout(leaving.get(key));
    leaving.delete(key);
    if (opt.current.intro || (canFullscreen() && !isFullscreen())) setCover({ kind: 'start', again: !opt.current.intro });

    const touch = isTouch();
    const watch = new LeaveWatch({ newId, blurMs: touch ? BLUR_TOUCH_MS : BLUR_MS });
    const book = new GuardBook(key, box());
    let skew = 0;
    let finished = false;
    let noFull = !canFullscreen();
    let fsTimer = 0;
    let fsLost = false;
    let blurAt = 0;
    let lastCopy = 0;
    let lastSend = Date.now();
    let fsExits = 0;
    const breakMs = () => (opt.current.canPause ? GUARD_BREAK_MS : Infinity);
    const leaves = () => countGuard(book.events, breakMs()).leaves;
    /** Chưa bấm bắt đầu thì chưa theo dõi. */
    const waiting = () => coverRef.current?.kind === 'start' && !coverRef.current.again;
    const limit = () => opt.current.guard?.maxLeaves ?? 0;

    const send = (events: GuardEvent[]) => svc.log(ref, events.map((e) => ({ ...e, at: new Date(Date.parse(e.at) + skew).toISOString() })), { attemptId });
    const flush = () => { lastSend = Date.now(); return book.flush(send); };
    const put = (e: GuardEvent) => { book.put(e); void flush(); };
    const note = (kind: GuardEvent['kind']) => { if (book.events.filter((e) => e.kind === kind).length < 40) put({ cid: newId(), kind, at: new Date().toISOString(), ...(opt.current.itemId ? { itemId: opt.current.itemId } : {}) }); };
    /** Quá số lần thầy/cô cho phép: thu bài. */
    const tooMany = () => {
      const n = leaves();
      if (!limit() || n <= limit()) return false;
      setCover({ kind: 'over', n });
      setOver(true);
      return true;
    };
    const noFullscreen = () => { noFull = true; if (!book.events.some((e) => e.kind === 'no-fullscreen')) note('no-fullscreen'); };

    /** Em quay lại. Bài kiểm tra chưa toàn màn hình thì nút "Làm bài tiếp" đưa em vào lại luôn. */
    const welcome = (e: GuardEvent) => {
      const ms = e.awayMs ?? 0;
      opt.current.onAway?.(ms);
      if (!GUARD_LEAVE_KINDS.includes(e.kind)) { clearAwayHolds(); return; }
      if (tooMany() || ms >= breakMs()) return;
      const c = coverRef.current;
      setCover(c?.kind === 'start' ? { ...c, back: { ms, n: leaves() } } : { kind: 'back', ms, n: leaves() });
    };
    const tick = () => {
      if (finished || waiting()) return;
      const now = Date.now();
      const visible = document.visibilityState === 'visible';
      // Danh sách chọn của máy mở ra thì trang báo mất tiêu điểm, em vẫn đang làm bài.
      const focused = document.hasFocus() || (document.activeElement?.tagName === 'SELECT' && visible);
      const changes = watch.update(now, { visible, focused, held: awayHeld(now) }, opt.current.itemId);
      for (const c of changes) {
        if (c.type === 'start') book.put(c.event);
        else put(c.event);
        if (c.type === 'back') welcome(c.event);
      }
      book.setOpen(watch.open);
      const open = watch.open && watch.open.backAt === undefined ? watch.open : null;
      if (open && open.kind !== 'picker') {
        blurAt ||= now;
        if (!coverRef.current && (open.sure || (!touch && now - blurAt >= COVER_BLUR_MS))) setCover({ kind: 'away' });
      } else if (!open) {
        blurAt = 0;
        if (coverRef.current?.kind === 'away') t(() => { if (coverRef.current?.kind === 'away' && !(watch.open && watch.open.backAt === undefined)) setCover(null); }, 200);
        if (fsLost && !coverRef.current && !noFull && !isFullscreen()) { fsLost = false; setCover({ kind: 'full', soft: true }); }
      }
      if (changes.some((c) => c.type === 'start')) void flush();
      else if (book.waiting && now - lastSend > 15_000) void flush();
      else if (visible && now - lastSend > PING_MS) { lastSend = now; void svc.log(ref, [], { attemptId }).catch(() => undefined); }
    };
    const onFull = () => {
      window.clearTimeout(fsTimer);
      if (isFullscreen()) { fsLost = false; return; }
      if (finished || noFull || coverRef.current?.kind === 'start') return;
      // iPad tự đóng toàn màn hình khi bàn phím hiện lên: không phải em bấm thoát.
      if (touch && typing()) { noFullscreen(); return; }
      fsTimer = t(() => {
        if (finished || isFullscreen()) return;
        const open = watch.open && watch.open.backAt === undefined;
        if (open || awayHeld()) { fsLost = true; return; }
        if (coverRef.current?.kind === 'back' || coverRef.current?.kind === 'over') return;
        fsExits += 1;
        setExits(fsExits);
        note('fullscreen-exit');
        setCover({ kind: 'full', soft: false });
      }, FS_DECIDE_MS);
    };
    const onHide = () => {
      if (finished || waiting()) return;
      watch.update(Date.now(), { visible: false, focused: false, held: awayHeld() }, opt.current.itemId);
      book.setOpen(watch.open);
    };
    const onPick = (e: Event) => { if (e.target instanceof HTMLInputElement && e.target.type === 'file') holdAway(PICK_MS); };
    let lock: { release: () => Promise<void> } | null = null;
    /** Giữ màn hình sáng: máy tự tắt màn hình thì không phải lỗi của em. */
    const keepOn = () => {
      if (finished || document.visibilityState !== 'visible') return;
      const w = (navigator as Navigator & { wakeLock?: { request: (k: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      void w?.request('screen').then((l) => { if (finished) void l.release(); else lock = l; }).catch(() => undefined);
    };
    const onVis = () => { tick(); keepOn(); };
    const online = () => void flush();

    // Vào lại bài: chốt lần rời còn mở lúc trang đóng.
    const was = book.open;
    const old = reopen(was, Date.now(), typeof performance !== 'undefined' ? performance.timeOrigin : undefined);
    book.setOpen(null);
    if (old) put(old);
    // Lần đã nhắc em trước khi tải lại trang thì không nhắc nữa.
    if (old && was?.backAt === undefined) welcome(old); else tooMany();
    if (noFull) noFullscreen();
    void svc.state(ref, { attemptId, enter: true }).then((st) => {
      if (finished) return;
      skew = Date.parse(st.serverNow) - Date.now() || 0;
      book.known(st.events);
      tooMany();
      void flush();
    }).catch(() => undefined);

    const stopCopy = antiCopy({
      onTry: () => { setNudge((n) => n + 1); if (Date.now() - lastCopy > COPY_EVERY_MS) { lastCopy = Date.now(); note('copy'); } },
      onImage: (src) => setPhoto(src),
    });
    const root = document.documentElement;
    root.classList.add('ln-guarded');
    if (opt.current.guard && !opt.current.guard.listen) root.classList.add('ln-guarded--quiet');
    const timer = window.setInterval(tick, 500);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', tick);
    window.addEventListener('focus', tick);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('online', online);
    document.addEventListener('click', onPick, true);
    for (const n of FULLSCREEN_EVENTS) document.addEventListener(n, onFull);
    keepOn();

    const stop = () => {
      window.clearInterval(timer);
      window.clearTimeout(fsTimer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', tick);
      window.removeEventListener('focus', tick);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('online', online);
      document.removeEventListener('click', onPick, true);
      for (const n of FULLSCREEN_EVENTS) document.removeEventListener(n, onFull);
      stopCopy();
      root.classList.remove('ln-guarded', 'ln-guarded--quiet');
      void lock?.release().catch(() => undefined);
      exitFullscreen();
    };
    const me = {
      book,
      // Em đã nộp, đã học xong: thôi theo dõi, gửi nốt.
      finish: async (done?: boolean) => {
        if (finished) return;
        tick();
        finished = true;
        book.setOpen(null);
        stop();
        setCover(null);
        setOver(false);
        for (let i = 0; i < 4 && !(await flush()); i++) await new Promise((r) => { t(r, 1500); });
        if (done) await svc.log(ref, [], { attemptId, done: true }).catch(() => undefined);
        if (!book.waiting && attemptId) book.drop();
      },
      resume: async (full: boolean) => {
        const was = coverRef.current?.kind;
        if (full && !noFull && !(await enterFullscreen())) noFullscreen();
        else if (!full) noFullscreen();
        fsLost = false;
        if (was !== 'over') setCover(null);
        tooMany();
      },
    };
    ctl.current = me;
    return () => {
      ctl.current = null;
      if (finished) return;
      const idle = waiting();
      finished = true;
      stop();
      if (idle) return;
      // Em đóng bài khi chưa nộp. Vào lại ngay (bấm nhầm) thì không tính.
      const open = watch.close(Date.now(), opt.current.itemId);
      book.setOpen(open);
      if (open.kind === 'left') leaving.set(key, t(() => { leaving.delete(key); put({ cid: open.cid, kind: 'left', at: new Date(open.since).toISOString(), ...(open.itemId ? { itemId: open.itemId } : {}) }); book.setOpen({ ...open, sure: true }); }, REOPEN_MS));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key gồm đủ em, bài, lần làm; phần còn lại đọc qua opt.current
  }, [key, svc]);

  return {
    on, cover, nudge, photo, over, exits,
    closePhoto: useCallback(() => setPhoto(null), []),
    resume: useCallback((full = true) => ctl.current?.resume(full) ?? Promise.resolve(), []),
    finish: useCallback((done?: boolean) => ctl.current?.finish(done) ?? Promise.resolve(), []),
    canGiveUp: exits >= FS_GIVE_UP && typeof window !== 'undefined' && isTouch(),
  };
}
