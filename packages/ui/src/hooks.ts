import { useEffect, useRef, useState } from 'react';

const RM = '(prefers-reduced-motion: reduce)';

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery(RM);
}

/** Điều kiện CSS @media đang đúng hay không (tự cập nhật khi xoay máy, đổi cỡ cửa sổ). */
export function useMediaQuery(query: string): boolean {
  const [r, setR] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const h = () => setR(m.matches);
    h();
    if (m.addEventListener) { m.addEventListener('change', h); return () => m.removeEventListener('change', h); }
    // Safari < 14
    m.addListener(h);
    return () => m.removeListener(h);
  }, [query]);
  return r;
}

/** Nhấn giữ (dùng cho cổng phụ huynh, nút nguy hiểm). Trải các handler lên phần tử. */
export function useLongPress(onLongPress: () => void, ms = 800) {
  const t = useRef<number | undefined>(undefined);
  const cb = useRef(onLongPress);
  cb.current = onLongPress;
  useEffect(() => () => window.clearTimeout(t.current), []);
  const start = () => {
    window.clearTimeout(t.current);
    t.current = window.setTimeout(() => cb.current(), ms);
  };
  const cancel = () => { window.clearTimeout(t.current); };
  return {
    onPointerDown: start,
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  };
}
