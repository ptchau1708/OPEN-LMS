/** Chế độ phòng thi trên Supabase: gọi đúng RPC, chưa chạy SQL 60, mất mạng. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseGuardService } from '../guard/supabase';

type Reply = { data?: unknown; error?: unknown };
const calls: { name: string; args: Record<string, unknown> }[] = [];
let reply: (name: string) => Reply = () => ({});
vi.mock('../supabase/client', () => ({
  getSupabaseClient: async () => ({ rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return { data: null, error: null, ...reply(name) }; } }),
}));

const REF = { work: 'exam' as const, id: 'ex-1' };
const ON = { on: true, maxLeaves: 3, listen: true };
beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal('window', { localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } });
  calls.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe('Chế độ phòng thi trên Supabase', () => {
  const s = new SupabaseGuardService();
  it('mở bài: đọc cấu hình, các lần đã ghi; có lần làm thì báo máy chủ là em đang làm', async () => {
    reply = () => ({ data: { settings: ON, serverNow: '2026-12-31T01:00:00Z', events: [{ cid: 'cid-00000001', kind: 'hidden', at: '2026-12-31T00:59:00Z', awayMs: 5000, itemId: null }, { cid: 'la', kind: 'kieu-la', at: 'x' }] } });
    expect(await s.state(REF, { attemptId: 'a-1' })).toEqual({ settings: ON, serverNow: '2026-12-31T01:00:00Z', events: [{ cid: 'cid-00000001', kind: 'hidden', at: '2026-12-31T00:59:00Z', awayMs: 5000 }] });
    expect(calls).toEqual([{ name: 'guard_state', args: { p_work: 'exam', p_id: 'ex-1', p_attempt: 'a-1', p_enter: true } }]);
    await s.state(REF);
    expect(calls[1]!.args).toMatchObject({ p_attempt: null, p_enter: false });
  });
  it('chưa chạy SQL 60: coi như không bật, em vẫn làm bài, thầy/cô vẫn xem kết quả', async () => {
    reply = () => ({ error: { code: 'PGRST202', message: 'Could not find the function' } });
    expect((await s.state(REF)).settings).toBeNull();
    await expect(s.log(REF, [])).resolves.toBeUndefined();
    expect(await s.report(REF)).toEqual({});
  });
  it('mất mạng lúc tải lại trang: vẫn giữ chế độ đã thấy lần trước; bài chưa mở bao giờ thì báo lỗi', async () => {
    reply = () => ({ error: { message: 'Failed to fetch' } });
    await expect(s.state(REF)).rejects.toThrow('Em kiểm tra mạng nhé');
    reply = () => ({ data: { settings: ON, events: [] } });
    await s.state(REF);
    reply = () => ({ error: { message: 'Failed to fetch' } });
    expect((await s.state(REF)).settings).toEqual(ON);
    // Gửi lỗi thì phải báo lỗi để sổ trong máy em giữ lại, gửi sau.
    await expect(s.log(REF, [])).rejects.toThrow();
  });
  it('thầy/cô xem: gom theo em, kèm lần làm', async () => {
    reply = () => ({ data: { hs1: [{ cid: 'cid-00000001', kind: 'left', at: '2026-12-31T00:59:00Z', awayMs: null, attemptId: 'a-1', part: 2 }] } });
    expect(await s.report(REF)).toEqual({ hs1: [{ cid: 'cid-00000001', kind: 'left', at: '2026-12-31T00:59:00Z', attemptId: 'a-1', part: 2 }] });
    reply = () => ({ error: { code: 'P0002', message: 'Không tìm thấy bài này, hoặc thầy/cô không dạy lớp này.' } });
    await expect(s.report(REF)).rejects.toThrow('không dạy lớp này');
  });
});
