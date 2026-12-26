/** Chia sẻ câu hỏi, gói, bài đọc (SQL 45): bản dùng thử, nguồn Supabase, ánh xạ. Máy chủ: supabase/tests/database/chia_se_cau_hoi.test.sql. */
import { describe, expect, it } from 'vitest';
import { bankOwnerOf, bankState, canEditBank, type Item, type QPackInput } from '@openedu/contracts';
import { getBankSource } from '../bank';
import { SupabaseBankSource } from '../bank/supabase';
import { getDocHieuService } from '../dochieu/service';
import { DemoDataSource } from '../demo/DemoDataSource';
import { getQPackService } from '../qpack';
import { MemoryStorage } from '../storage';
import { fromItem, toItemJson } from '../supabase/mapping';

const cau = (id: string, grade = 5): Item => ({ id, type: 'MCQ', grade, subject: 'toan', prompt: { text: `Câu ${id}` }, payload: { options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }] }, key: { correct: ['a'] } } as unknown as Item);
const goi = (itemIds: string[], id?: string): QPackInput => ({ ...(id ? { id } : {}), title: 'Gói thử', subject: 'toan', grade: 5, topics: ['Số thập phân'], itemIds });

async function setup() {
  const storage = new MemoryStorage();
  const ds = new DemoDataSource({ storage, now: () => new Date('2026-12-26T09:00:00+07:00'), relayUrl: 'ws://127.0.0.1:1', score: () => ({ graded: true, correct: true, score: 1 }) });
  const as = async (u: string) => { await ds.signOut(); await ds.signIn(u, '123456'); };
  const sees = async (...ids: string[]) => { const have = new Set((await ds.listItems()).map((i) => i.id)); return ids.filter((id) => have.has(id)); };
  return { ds, as, sees, bank: await getBankSource(ds), packs: getQPackService(ds) };
}

describe('quy tắc chung', () => {
  it('chỉ người soạn và quản trị sửa được; chưa biết người soạn thì để máy chủ quyết định', () => {
    const lan = { id: 'lan', role: 'teacher' as const };
    expect([canEditBank(lan, 'lan'), canEditBank(lan, 'hoa'), canEditBank(lan, null), canEditBank(lan, undefined)]).toEqual([true, false, false, true]);
    expect(canEditBank({ id: 'qt', role: 'admin' }, 'hoa')).toBe(true);
    expect(canEditBank({ id: 'an', role: 'student' }, undefined)).toBe(false);
    expect(canEditBank(undefined, 'lan')).toBe(false);
  });
  it('trạng thái chia sẻ; gói không có chủ khác với máy chủ chưa có chức năng', () => {
    expect([bankState({}), bankState({ shared: false }), bankState({ shared: true }), bankState({ shared: false, sharedByPack: true })]).toEqual([undefined, 'rieng', 'chia-se', 'theo-goi']);
    expect([bankOwnerOf({ createdBy: 'lan', shared: false }), bankOwnerOf({ shared: true }), bankOwnerOf({})]).toEqual(['lan', null, undefined]);
  });
});

describe('bản dùng thử', () => {
  it('câu mới chỉ người soạn thấy; chia sẻ thì thầy cô khác thấy nhưng không sửa, xoá, chuyển được', async () => {
    const { ds, as, sees, bank } = await setup();
    await as('colan');
    const saved = await ds.saveItem({ ...cau('cs-1'), shared: true, ownerId: 'ai-do' } as Item);
    expect([saved.shared, saved.ownerId]).toEqual([false, (await ds.getCurrentUser())!.id]);
    await as('cohoa');
    expect(await sees('cs-1')).toEqual([]);
    expect(await bank.share('cau', ['cs-1'], true)).toEqual({ done: [], denied: ['cs-1'], viaPack: [] });
    await as('colan');
    expect(await bank.share('cau', ['cs-1', 'khong-co'], true)).toEqual({ done: ['cs-1'], denied: ['khong-co'], viaPack: [] });
    await as('cohoa');
    expect(await sees('cs-1')).toEqual(['cs-1']);
    expect((await bank.authors()).map((a) => a.name)).toEqual(['Cô Lan']);
    await expect(ds.saveItem({ ...cau('cs-1'), prompt: { text: 'Đổi đề' } } as Item)).rejects.toThrow('không sửa được');
    await expect(ds.deleteItem('cs-1')).rejects.toThrow('chỉ xoá được câu do mình soạn');
    expect(await ds.setItemPlaces([{ id: 'cs-1', subject: 'toan', grade: 4, tags: [], skills: [] }])).toEqual({ done: [], denied: ['cs-1'] });
    // Người soạn sửa thì vẫn giữ trạng thái chia sẻ.
    await as('colan');
    expect((await ds.saveItem({ ...cau('cs-1'), prompt: { text: 'Đề mới' } } as Item)).shared).toBe(true);
    expect((await bank.share('cau', ['cs-1'], false)).done).toEqual(['cs-1']);
    await as('cohoa');
    expect(await sees('cs-1')).toEqual([]);
  });

  it('chia sẻ gói thì câu của người soạn trong gói đi theo; người nhận không sửa gói; thôi chia sẻ thì ẩn lại', async () => {
    const { ds, as, sees, bank, packs } = await setup();
    await as('colan');
    await ds.saveItem(cau('g-1')); await ds.saveItem(cau('g-2')); await ds.saveItem(cau('le'));
    const p = await packs.save(goi(['g-1', 'g-2']));
    expect(p.shared).toBe(false);
    await as('cohoa');
    expect((await packs.list()).some((x) => x.id === p.id)).toBe(false);
    await expect(packs.save(goi(['g-1']))).rejects.toThrow('câu riêng của thầy/cô khác');
    await as('colan');
    await bank.share('goi', [p.id], true);
    expect(await bank.share('cau', ['g-1'], false)).toEqual({ done: ['g-1'], denied: [], viaPack: ['g-1'] });
    await as('cohoa');
    expect((await packs.list()).find((x) => x.id === p.id)?.shared).toBe(true);
    expect(await sees('g-1', 'g-2', 'le')).toEqual(['g-1', 'g-2']);
    await expect(packs.save(goi(['g-1'], p.id))).rejects.toThrow('mới sửa được');
    await expect(packs.remove(p.id)).rejects.toThrow('mới xoá được');
    const mine = await packs.save(goi(['g-1', 'g-2']));
    await as('colan');
    expect(await bank.usage('goi', [p.id])).toEqual({ uses: 1, teachers: ['Cô Hoa'] });
    expect(await bank.usage('cau', ['le'])).toEqual({ uses: 0, teachers: [] });
    await bank.share('goi', [p.id], false);
    await as('cohoa');
    expect(await sees('g-1', 'g-2')).toEqual([]);
    // Gói cô Hoa đã làm từ trước vẫn mở, vẫn lưu lại được.
    expect((await packs.save({ ...goi(['g-1', 'g-2'], mine.id), title: 'Đổi tên' })).title).toBe('Đổi tên');
    expect((await ds.getItems(['g-1', 'g-2'])).length).toBe(2);
  });

  it('bài đọc: riêng của người soạn, chia sẻ thì câu của bài đi theo', async () => {
    const { ds, as, sees, bank } = await setup();
    const psg = getDocHieuService(ds);
    await as('colan');
    await ds.saveItem({ ...cau('d-1'), subject: 'tieng-viet' } as Item);
    const p = await psg.save({ title: 'Bài thử', genre: 'van-xuoi', body: 'Đoạn một.\nĐoạn hai.', subject: 'tieng-viet', grade: 5, topics: [], itemIds: ['d-1'] });
    await as('cohoa');
    expect((await psg.list()).some((x) => x.id === p.id)).toBe(false);
    await as('colan');
    await bank.share('bai-doc', [p.id], true);
    await as('cohoa');
    expect((await psg.list()).find((x) => x.id === p.id)?.shared).toBe(true);
    expect(await sees('d-1')).toEqual(['d-1']);
  });

  it('học sinh chỉ gặp câu đã chia sẻ và câu của thầy cô dạy mình; quản trị thấy hết', async () => {
    const { ds, as, sees } = await setup();
    await as('thayquang');
    await ds.saveItem(cau('q-1'));
    await as('colan');
    await ds.saveItem(cau('l-1'));
    await as('admin');
    expect(await sees('q-1', 'l-1')).toEqual(['q-1', 'l-1']);
    const kid = (await ds.listStudents('c-5a'))[0];
    await as(kid.username!);
    expect(await sees('q-1', 'l-1')).toEqual(['q-1']);
  });
});

describe('Supabase', () => {
  const client = (reply: (fn: string, a: Record<string, unknown>) => { data?: unknown; error?: unknown }) => {
    const calls: [string, Record<string, unknown>][] = [];
    return { calls, c: { rpc: async (fn: string, a: Record<string, unknown>) => { calls.push([fn, a]); const r = reply(fn, a); return { data: r.data ?? null, error: r.error ?? null }; } } as never };
  };
  it('gửi đúng tham số, chia phần khi quá 2000 mục và cộng kết quả', async () => {
    const { calls, c } = client((_f, a) => ({ data: { done: a.p_ids, denied: [], viaPack: [] } }));
    const ids = Array.from({ length: 2300 }, (_, i) => `it${i}`);
    const r = await new SupabaseBankSource(c).share('cau', [...ids, 'it0'], true);
    expect(calls.map(([f, a]) => [f, a.p_kind, a.p_on, (a.p_ids as string[]).length])).toEqual([['bank_share', 'cau', true, 2000], ['bank_share', 'cau', true, 300]]);
    expect(r.done.length).toBe(2300);
  });
  it('chưa chạy SQL 45: báo rõ khi chia sẻ, còn lại vẫn chạy', async () => {
    const s = new SupabaseBankSource(client(() => ({ error: { code: 'PGRST202', message: 'Could not find the function' } })).c);
    await expect(s.share('goi', ['x'], true)).rejects.toThrow('SQL 45');
    expect(await s.authors()).toEqual([]);
    expect(await s.usage('goi', ['x'])).toEqual({ uses: 0, teachers: [] });
  });
  it('đưa nguyên câu báo tiếng Việt của máy chủ, giấu lỗi kĩ thuật', async () => {
    await expect(new SupabaseBankSource(client(() => ({ error: { code: '22023', message: 'Mỗi lần chia sẻ tối đa 2000 mục.' } })).c).share('cau', ['x'], true)).rejects.toThrow('tối đa 2000');
    await expect(new SupabaseBankSource(client(() => ({ error: { code: '57014', message: 'canceling statement' } })).c).share('cau', ['x'], false)).rejects.toThrow('Chưa thôi chia sẻ được');
  });
  it('đọc người soạn, chia sẻ từ dòng bảng và từ get_items; không ghi ngược lên', () => {
    const base = { id: 'x', type: 'MCQ', grade: 5, subject: 'toan', prompt: { text: 'a' }, payload: {} };
    const row = fromItem({ ...base, owner_id: 'lan', shared: false, shared_by_pack: true });
    expect([row.ownerId, row.shared, row.sharedByPack]).toEqual(['lan', false, true]);
    expect(fromItem({ ...base, owner_id: null, shared: true }).ownerId).toBeNull();
    expect(fromItem({ ...base, ownerId: 'hoa', shared: true }).ownerId).toBe('hoa');
    const old = fromItem(base);
    expect([old.ownerId, old.shared]).toEqual([undefined, undefined]);
    expect(Object.keys(toItemJson(row)).filter((k) => /owner|shared/i.test(k))).toEqual([]);
  });
});
