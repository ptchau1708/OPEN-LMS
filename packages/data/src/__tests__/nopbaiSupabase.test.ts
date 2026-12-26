import { afterEach, describe, expect, it, vi } from 'vitest';
import type { V2Client } from '../supabase/client';
import { dropNow, seeServerTime } from '../nopbai/clock';
import { SupabaseDropSource } from '../nopbai/supabase';

type Reply = { data?: unknown; error?: unknown };
const fake = (o: { rpc?: (name: string, args: Record<string, unknown>) => Reply; fn?: (name: string, body: unknown) => Reply }) => {
  const calls: { name: string; body: unknown }[] = [];
  const client = {
    rpc: async (n: string, a: Record<string, unknown>) => ({ data: null, error: null, ...o.rpc?.(n, a) }),
    functions: { invoke: async (n: string, { body }: { body: unknown }) => { calls.push({ name: n, body }); return { data: null, error: null, ...o.fn?.(n, body) }; } },
    storage: { from: () => ({ createSignedUrls: async (p: string[]) => ({ data: p.map((path) => (path.includes('hong') ? { path, signedUrl: '', error: 'x' } : { path, signedUrl: `https://kho/${path}` })) }) }) },
  };
  return { src: new SupabaseDropSource(client as unknown as V2Client), calls };
};
const httpError = (status: number, body?: unknown) => ({ name: 'FunctionsHttpError', context: new Response(body === undefined ? 'x' : JSON.stringify(body), { status }) });

afterEach(() => { vi.unstubAllGlobals(); seeServerTime(new Date().toISOString()); });

describe('nộp bài qua Supabase', () => {
  it('chưa chạy SQL 46: danh sách trống có cờ missing, việc khác nói rõ cần chạy gì', async () => {
    const { src } = fake({ rpc: () => ({ error: { code: 'PGRST202', message: 'Could not find the function' } }) });
    expect(await src.list('c', false)).toEqual({ ready: false, missing: true, boxes: [] });
    expect(await src.mine()).toEqual({ ready: false, missing: true, boxes: [] });
    await expect(src.close('b')).rejects.toThrow('SQL 46');
  });
  it('câu báo tiếng Việt của máy chủ được giữ, câu tiếng Anh thì thay', async () => {
    await expect(fake({ rpc: () => ({ error: { code: 'P0001', message: 'Giờ đóng phải sau giờ mở.' } }) }).src.close('b')).rejects.toThrow('Giờ đóng phải sau giờ mở.');
    await expect(fake({ rpc: () => ({ error: { code: '57014', message: 'canceling statement' } }) }).src.close('b')).rejects.toThrow('Chưa đóng được hộp nộp bài.');
    await expect(fake({ fn: () => ({ error: httpError(507, { error: 'Kho Google Drive đã đầy.', code: 'full' }) }) }).src.file({ id: 'f', mime: 'image/png' })).rejects.toMatchObject({ message: 'Kho Google Drive đã đầy.', code: 'full' });
  });
  it('hàm máy chủ chưa triển khai: trang quản trị vẫn mở, có lời giải thích', async () => {
    expect(await fake({ fn: () => ({ error: httpError(404) }) }).src.drive()).toMatchObject({ missing: true, connected: false, lastError: expect.stringContaining('nop-bai') });
  });
  it('đồng hồ máy chạy chậm 10 phút: vẫn tính theo giờ máy chủ', async () => {
    const now = new Date(Date.now() + 600_000).toISOString();
    await fake({ rpc: () => ({ data: { ready: true, boxes: [{ now }] } }) }).src.list(null, false);
    expect(Math.abs(dropNow() - Date.parse(now))).toBeLessThan(1000);
  });
  it('ảnh nhỏ được đổi thành địa chỉ xem; ảnh không kí được thì bỏ, tệp vẫn còn', async () => {
    const files = [{ id: '1', thumb: 'a/1.jpg' }, { id: '2', thumb: 'a/hong.jpg' }, { id: '3', thumb: null }];
    const { src } = fake({ rpc: (n) => (n === 'drop_find' ? { data: { total: 1, rows: [{ id: 'a', files }] } } : {}) });
    expect((await src.find({ q: '', kind: 'anh' })).rows[0].files).toEqual([{ id: '1', thumb: 'https://kho/a/1.jpg' }, { id: '2' }, { id: '3' }]);
  });
  it('mở tệp: gắn lại đúng kiểu', async () => {
    const { src } = fake({ fn: () => ({ data: new Blob(['x'], { type: 'application/octet-stream' }) }) });
    expect((await src.file({ id: 'f', mime: 'audio/mpeg' })).type).toBe('audio/mpeg');
  });
  it('địa chỉ gửi không phải của Google: không gửi tệp ra đó, đi qua máy chủ', async () => {
    const xhr = vi.fn();
    vi.stubGlobal('XMLHttpRequest', xhr);
    let sent = false;
    const { src, calls } = fake({ fn: (name, body) => {
      if (name.includes('?put=')) { sent = true; return { data: { ok: true } }; }
      return (body as { action: string }).action === 'begin' ? { data: { itemId: 'i', uploads: [{ id: 'f1', url: 'https://ke-xau.vn/x' }] } } : { data: { left: sent ? [] : ['f1'] } };
    } });
    await src.send({ boxId: 'b', note: '', files: [{ kind: 'pdf', name: 'a.pdf', mime: 'application/pdf', blob: new Blob(['%PDF']) }] });
    expect(xhr).not.toHaveBeenCalled();
    expect(calls.map((c) => c.name)).toEqual(['nop-bai', 'nop-bai', 'nop-bai?put=f1', 'nop-bai']);
  });
  it('gửi thẳng mà mạng đứng 45 giây: tự chuyển sang gửi qua máy chủ', async () => {
    vi.useFakeTimers();
    class Standstill {
      upload: { onprogress?: (e: { loaded: number }) => void } = {};
      onabort?: () => void; onloadend?: () => void;
      open() { /* */ } setRequestHeader() { /* */ }
      send() { setTimeout(() => this.upload.onprogress?.({ loaded: 2 }), 30_000); }
      abort() { this.onabort?.(); this.onloadend?.(); }
    }
    vi.stubGlobal('XMLHttpRequest', Standstill);
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    let sent = false;
    const { src, calls } = fake({ fn: (name, body) => {
      if (name.includes('?put=')) { sent = true; return { data: { ok: true } }; }
      return (body as { action: string }).action === 'begin' ? { data: { itemId: 'i', uploads: [{ id: 'f1', url: 'https://www.googleapis.com/x' }] } } : { data: { left: sent ? [] : ['f1'] } };
    } });
    const done = src.send({ boxId: 'b', note: '', files: [{ kind: 'pdf', name: 'a.pdf', mime: 'application/pdf', blob: new Blob(['%PDF']) }] });
    await vi.advanceTimersByTimeAsync(70_000);
    expect(sent).toBe(false); // có nhúc nhích ở giây 30 nên chưa tới 45 giây đứng yên
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    vi.useRealTimers();
    expect(calls.map((c) => c.name)).toEqual(['nop-bai', 'nop-bai', 'nop-bai?put=f1', 'nop-bai']);
  });
  it('xoá bài xong thì tự dọn tệp trên Drive tới hết', async () => {
    let left = 45;
    const { src, calls } = fake({ rpc: () => ({ data: 3 }), fn: () => { left = Math.max(0, left - 20); return { data: { left } }; } });
    expect(await src.removeItems(['a'])).toBe(3);
    await vi.waitFor(() => expect(left).toBe(0));
    expect(calls).toHaveLength(3);
  });
});
