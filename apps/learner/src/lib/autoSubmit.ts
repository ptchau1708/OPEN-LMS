import { useEffect, useRef } from 'react';

/** Khoảng chờ giữa các lần tự nộp lại khi lần trước lỗi (ms). Hết danh sách thì thôi, em bấm Nộp bài. */
export const AUTO_SUBMIT_BACKOFF = [5_000, 15_000, 30_000, 60_000];

/**
 * Tự nộp khi hết giờ — MỘT lần, lỗi thì thử lại theo AUTO_SUBMIT_BACKOFF rồi dừng.
 * (Trước đây hiệu ứng gọi lại `submit` mỗi khi đồng hồ nhảy: máy chủ không nhận là gửi liên tục hàng nghìn lần.)
 * `submit` trả về true khi đã nộp xong.
 */
export function useAutoSubmit(expired: boolean, submit: () => Promise<boolean>, backoff: number[] = AUTO_SUBMIT_BACKOFF): void {
  const fn = useRef(submit);
  fn.current = submit;
  const st = useRef<{ started: boolean; timer: number | null }>({ started: false, timer: null });

  useEffect(() => {
    if (!expired || st.current.started) return;
    st.current.started = true;
    let tries = 0;
    const run = async () => {
      st.current.timer = null;
      const ok = await fn.current().catch(() => false);
      if (ok || tries >= backoff.length) return;
      st.current.timer = window.setTimeout(() => { void run(); }, backoff[tries++]);
    };
    void run();
  }, [expired, backoff]);

  useEffect(() => () => {
    if (st.current.timer !== null) window.clearTimeout(st.current.timer);
  }, []);
}
