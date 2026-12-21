import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ME_KEY, dropSession, makeSessionFetch } from '../signedOut';

describe('dropSession (đăng xuất / phiên mất)', () => {
  it('báo ngay cho người đang theo dõi "me" (App) → null, bỏ dữ liệu khác', async () => {
    const qc = new QueryClient();
    qc.setQueryData(ME_KEY, { id: 'u-admin', role: 'admin' });
    qc.setQueryData(['classes', null], [{ id: 'c1' }]);
    // Như App: một người theo dõi đang gắn với truy vấn "me".
    const obs = new QueryObserver(qc, { queryKey: ME_KEY, queryFn: () => null, staleTime: Infinity });
    const seen: unknown[] = [];
    const off = obs.subscribe((r) => seen.push(r.data));
    dropSession(qc);
    await new Promise((r) => setTimeout(r, 0));
    expect(obs.getCurrentResult().data).toBeNull();
    expect(seen.at(-1)).toBeNull();
    expect(qc.getQueryData(['classes', null])).toBeUndefined();
    off();
  });

  it('qc.clear() (cách cũ) KHÔNG báo người theo dõi — lí do lỗi "không đăng xuất được"', async () => {
    const qc = new QueryClient();
    qc.setQueryData(ME_KEY, { id: 'u-admin' });
    const obs = new QueryObserver(qc, { queryKey: ME_KEY, queryFn: () => null, staleTime: Infinity });
    const off = obs.subscribe(() => undefined);
    qc.clear();
    qc.setQueryData(ME_KEY, null);
    await new Promise((r) => setTimeout(r, 0));
    expect(obs.getCurrentResult().data).toEqual({ id: 'u-admin' });
    off();
  });
});

describe('makeSessionFetch (Edge Function 401 → hỏi lại phiên)', () => {
  const res = (status: number) => new Response(null, { status });

  it('401 từ Edge Function → hỏi máy chủ một lần; vẫn trả nguyên phản hồi', async () => {
    const verify = vi.fn(() => Promise.resolve());
    const f = makeSessionFetch(() => async () => res(401), verify);
    const r = await f('https://x.supabase.co/functions/v1/school-admin', { method: 'POST' });
    expect(r.status).toBe(401);
    expect(verify).toHaveBeenCalledTimes(1);
  });

  it('nhiều 401 cùng lúc chỉ hỏi một lần; hỏi xong thì lần sau hỏi lại được', async () => {
    let done: () => void = () => undefined;
    const verify = vi.fn(() => new Promise<void>((r) => { done = r; }));
    const f = makeSessionFetch(() => async () => res(401), verify);
    await Promise.all([1, 2, 3].map(() => f(new Request('https://x.supabase.co/functions/v1/ai-grade'))));
    expect(verify).toHaveBeenCalledTimes(1);
    done();
    await new Promise((r) => setTimeout(r, 0));
    await f(new URL('https://x.supabase.co/functions/v1/ai-grade'));
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it('không hỏi khi thành công, hay khi 401 không phải từ Edge Function', async () => {
    const verify = vi.fn(() => Promise.resolve());
    await makeSessionFetch(() => async () => res(200), verify)('https://x.supabase.co/functions/v1/school-admin');
    await makeSessionFetch(() => async () => res(401), verify)('https://x.supabase.co/rest/v1/classes');
    expect(verify).not.toHaveBeenCalled();
  });

  it('hỏi lỗi (mất mạng) không làm hỏng lời gọi', async () => {
    const f = makeSessionFetch(() => async () => res(401), () => Promise.reject(new Error('offline')));
    await expect(f('https://x.supabase.co/functions/v1/google-tasks')).resolves.toHaveProperty('status', 401);
  });
});
