import { afterEach, describe, expect, it, vi } from 'vitest';
import { isChunkLoadError, reloadForNewVersion, toClientError } from '../clientErrors';
import { createQueryClient } from '../react';

/** Trình duyệt giả: đếm số lần tải lại trang. */
function fakeBrowser(online = true) {
  const store = new Map<string, string>();
  const reload = vi.fn();
  vi.stubGlobal('window', { location: { reload } });
  vi.stubGlobal('navigator', { onLine: online });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  return reload;
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('clientErrors', () => {
  it('nhận ra lỗi tải mảnh mã sau khi app cập nhật', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Shop-abc.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 12 failed'))).toBe(true);
    expect(isChunkLoadError(new Error("Cannot read properties of undefined (reading 'id')"))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
    // Firefox: tệp mã cũ bị thay bằng trang HTML
    expect(isChunkLoadError(new Error('Loading module from “https://x/assets/a.js” was blocked because of a disallowed MIME type (“text/html”).'))).toBe(true);
    expect(isChunkLoadError('Failed to fetch dynamically imported module: https://x/assets/supabase-By8uH5pt.js')).toBe(true);
  });
  it('bản cũ: tải lại trang một lần, 30 giây sau mới tải lại tiếp; mất mạng thì không', () => {
    vi.useFakeTimers();
    const reload = fakeBrowser();
    expect(reloadForNewVersion()).toBe(true);
    expect(reloadForNewVersion()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(31_000);
    expect(reloadForNewVersion()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
    const r2 = fakeBrowser(false);
    expect(reloadForNewVersion()).toBe(false);
    expect(r2).not.toHaveBeenCalled();
  });
  it('truy vấn gặp lỗi mảnh mã → tải lại trang, không thử lại; lỗi khác thì thử lại như cũ', async () => {
    const reload = fakeBrowser();
    const qc = createQueryClient();
    const stale = vi.fn(async () => { throw new TypeError('Failed to fetch dynamically imported module: https://x/assets/supabase-By8uH5pt.js'); });
    await qc.fetchQuery({ queryKey: ['a'], queryFn: stale, retryDelay: 0 }).catch(() => undefined);
    expect([stale.mock.calls.length, reload.mock.calls.length]).toEqual([1, 1]);
    const other = vi.fn(async () => { throw new Error('Mất kết nối'); });
    await qc.fetchQuery({ queryKey: ['b'], queryFn: other, retryDelay: 0 }).catch(() => undefined);
    expect([other.mock.calls.length, reload.mock.calls.length]).toEqual([2, 1]);
  });
  it('cắt ngắn và không ném lỗi với giá trị lạ', () => {
    const e = toClientError('learner', new Error('x'.repeat(2000)), 'at Component');
    expect(e.message.length).toBe(500);
    expect(e.stack).toContain('at Component');
    expect(toClientError('teacher', null).message).toBe('Lỗi không rõ');
    expect(toClientError('present', 'chuỗi lỗi').message).toBe('chuỗi lỗi');
  });
});
