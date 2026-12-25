import { describe, expect, it } from 'vitest';
import type { Item } from '@openedu/contracts';
import { SupabaseDataSource } from '../supabase/SupabaseDataSource';

/** Máy chủ giả: get_items chặn quá 300 mã (như thật), trả câu kèm đáp án; "mat" là câu đã bị xoá. */
function fakeServer() {
  const calls: number[] = [];
  const client = {
    rpc: async (fn: string, args: { p_ids: string[] }) => {
      expect(fn).toBe('get_items');
      calls.push(args.p_ids.length);
      if (args.p_ids.length > 300) return { data: null, error: { message: 'Mỗi lần chỉ lấy tối đa 300 câu hỏi.' } };
      const data = args.p_ids.filter((id) => id !== 'mat').map((id) => ({
        id, type: 'MCQ', grade: 5, subject: 'toan', prompt: { text: `Câu ${id}` }, payload: { options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }] }, stars: 1, tags: [], key: { correct: 'b' },
      }));
      return { data, error: null };
    },
    from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }),
  };
  return { calls, ds: new SupabaseDataSource(client as never) };
}

describe('tải câu đầy đủ (kèm đáp án) từ máy chủ', () => {
  it('nhiều câu: chia lô không quá 300, giữ đúng thứ tự, câu nào cũng có đáp án', async () => {
    const { ds, calls } = fakeServer();
    const ids = Array.from({ length: 1735 }, (_, i) => `it-${i}`);
    const items = await ds.getItems([...ids, 'it-0', '']);
    expect(items.map((x) => x.id)).toEqual(ids);
    expect(items.every((x) => (x as Item & { key?: { correct?: string } }).key?.correct === 'b')).toBe(true);
    expect(Math.max(...calls)).toBeLessThanOrEqual(300);
    expect(calls.reduce((a, b) => a + b, 0)).toBe(ids.length);
  });
  it('một câu: có đáp án; câu đã bị xoá thì trả null', async () => {
    const { ds } = fakeServer();
    expect((await ds.getItem('it-7'))?.key).toEqual({ correct: 'b' });
    expect(await ds.getItem('mat')).toBeNull();
  });
});
