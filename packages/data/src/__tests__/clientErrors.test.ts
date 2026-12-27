import { afterEach, describe, expect, it, vi } from 'vitest';
import { installClientErrorHandlers, isChunkLoadError, isNetworkNoise, readClientErrors, reloadForNewVersion, toClientError } from '../clientErrors';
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
  it('không tải được sw.js vì mạng hay bị chặn thì không ghi; sw.js hỏng thật và lỗi khác vẫn ghi', () => {
    const sw = (why: string, verb = 'register') => new TypeError(`Failed to ${verb} a ServiceWorker for scope ('https://x/') with script ('https://x/sw.js'): ${why}`);
    expect(isNetworkNoise(sw('An unknown error occurred when fetching the script.'))).toBe(true);
    expect(isNetworkNoise(sw('An unknown error occurred when fetching the script.', 'update'))).toBe(true);
    expect(isNetworkNoise(new TypeError('Failed to fetch'))).toBe(true);
    expect(isNetworkNoise(sw('A bad HTTP response code (404) was received when fetching the script.'))).toBe(false);
    expect(isNetworkNoise(sw("The script has an unsupported MIME type ('text/html')."))).toBe(false);
    expect(isNetworkNoise(sw('ServiceWorker script evaluation failed'))).toBe(false);
    expect(isNetworkNoise(new Error('An unknown error occurred when fetching the script.'))).toBe(false);
    expect(isNetworkNoise(undefined)).toBe(false);

    // Qua đúng chỗ app bắt lỗi bị bỏ rơi.
    const store = new Map<string, string>();
    const on = new Map<string, (e: unknown) => void>();
    vi.stubGlobal('window', { addEventListener: (k: string, f: (e: unknown) => void) => void on.set(k, f) });
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    installClientErrorHandlers('teacher');
    const reject = (reason: unknown) => on.get('unhandledrejection')!({ reason });
    reject(sw('An unknown error occurred when fetching the script.'));
    expect(readClientErrors()).toHaveLength(0);
    reject(sw('A bad HTTP response code (404) was received when fetching the script.'));
    reject(new Error("Cannot read properties of undefined (reading 'id')"));
    expect(readClientErrors().map((e) => e.message.slice(0, 11))).toEqual(['Cannot read', 'Failed to r']);
  });
  it('cắt ngắn và không ném lỗi với giá trị lạ', () => {
    const e = toClientError('learner', new Error('x'.repeat(2000)), 'at Component');
    expect(e.message.length).toBe(500);
    expect(e.stack).toContain('at Component');
    expect(toClientError('teacher', null).message).toBe('Lỗi không rõ');
    expect(toClientError('present', 'chuỗi lỗi').message).toBe('chuỗi lỗi');
  });
});
