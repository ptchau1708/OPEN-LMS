import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { dropDraft, readDraft, writeDraft } from './draft';

export interface DraftCtl {
  /** Vừa lấy lại bản đang dở (hiện DraftNote). */
  restored: boolean;
  /** Đã lưu / bấm Hủy: bỏ bản nháp trên máy, giữ nguyên chữ trên màn hình. */
  clear: () => void;
  /** Bấm "Bỏ phần đang dở": về nội dung ban đầu. */
  reset: () => void;
}
interface Opts<T> {
  /** Sửa thứ đã có: chỉ lấy lại nháp khi bản gốc vẫn như lúc gõ (người khác đã sửa thì thôi). */
  strict?: boolean;
  /** Chỉnh nháp cũ trước khi dùng (vd hạn nộp đã qua). */
  revive?: (draft: T, initial: T) => T;
}

/**
 * Như useState, nhưng tự giữ bản đang gõ trên máy (lib/draft.ts): lỡ đóng hộp thoại, rời trang hay tải lại trang vẫn còn.
 * Chưa sửa gì thì không giữ. Khoá phải có mã tài khoản hoặc mã lớp.
 */
export function useDraftState<T>(key: string, initial: () => T, opts: Opts<T> = {}): [T, Dispatch<SetStateAction<T>>, DraftCtl] {
  const [first] = useState(() => {
    const init = initial();
    const base = JSON.stringify(init);
    const d = readDraft<{ b: string; v: T }>(key);
    const ok = !!d && typeof d === 'object' && 'v' in d && (!opts.strict || d.b === base);
    return { init, base, ok, v: ok ? (opts.revive ? opts.revive(d.v, init) : d.v) : init };
  });
  const [v, setV] = useState<T>(first.v);
  const [restored, setRestored] = useState(first.ok);
  const base = useRef(first.base);
  const latest = useRef(v);
  latest.current = v;
  useEffect(() => {
    if (JSON.stringify(v) === base.current) dropDraft(key); else writeDraft(key, { b: base.current, v });
  }, [key, v]);
  const clear = useCallback(() => { base.current = JSON.stringify(latest.current); setRestored(false); dropDraft(key); }, [key]);
  const reset = useCallback(() => { base.current = first.base; setV(first.init); setRestored(false); dropDraft(key); }, [first, key]);
  return [v, setV, { restored, clear, reset }];
}
