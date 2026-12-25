/** Phân quyền (SQL 44): cách tính, nguồn dữ liệu dùng thử, nguồn Supabase. Máy chủ: supabase/tests/database/phan_quyen.test.sql. */
import { describe, expect, it } from 'vitest';
import { accessOff, accessOffKeys, accessState, STUDENT_FEATURES, TEACHER_FEATURES, type AccessRule } from '@openedu/contracts';
import { DemoAccessSource } from '../access/demo';
import { SupabaseAccessSource } from '../access/supabase';
import { DemoDataSource } from '../demo/DemoDataSource';
import { DemoSchoolSource } from '../school';
import { MemoryStorage, readJson, writeJson } from '../storage';

const r = (who: AccessRule['who'], id: string, key: string, allow: boolean): AccessRule => ({ who, id, key, allow });
const an = { id: 'an', role: 'student' as const, classId: 'l1' };

describe('cách tính quyền', () => {
  it('học sinh: riêng em thắng lớp, cả trường tắt thì thắng tất cả', () => {
    expect(accessOff([], an, 'on-thi')).toBe(false);
    expect(accessOff([r('lop', 'l1', 'on-thi', false)], an, 'on-thi')).toBe(true);
    expect(accessOff([r('lop', 'l2', 'on-thi', false)], an, 'on-thi')).toBe(false);
    expect(accessOff([r('lop', 'l1', 'on-thi', false), r('hs', 'an', 'on-thi', true)], an, 'on-thi')).toBe(false);
    expect(accessOff([r('truong-hs', '', 'on-thi', false), r('hs', 'an', 'on-thi', true)], an, 'on-thi')).toBe(true);
  });
  it('giáo viên theo mức chung, có ngoại lệ; quản trị và phụ huynh không bị chặn', () => {
    const rules = [r('truong-gv', '', 'ai', false), r('gv', 'lan', 'ai', true), r('gv', 'lan', 'tt27', false), r('truong-hs', '', 'cua-hang', false)];
    expect(accessOffKeys(rules, { id: 'lan', role: 'teacher' })).toEqual(['tt27']);
    expect(accessOffKeys(rules, { id: 'hoa', role: 'teacher' })).toEqual(['ai']);
    expect(accessOffKeys(rules, { id: 'qt', role: 'admin' })).toEqual([]);
    expect(accessOffKeys(rules, { id: 'ph', role: 'parent' })).toEqual([]);
  });
  it('trạng thái của một nhóm', () => {
    const rules = [r('lop', 'l1', 'on-thi', false), r('hs', 'an', 'on-thi', true)];
    expect(accessState(rules, { who: 'lop', classId: 'l1' }, 'on-thi', ['an', 'binh'])).toEqual({ schoolOff: false, base: false, allowed: ['an'] });
    expect(accessState([r('truong-hs', '', 'on-thi', false)], { who: 'lop', classId: 'l1' }, 'on-thi', ['an']).schoolOff).toBe(true);
  });
  it('mã chức năng không trùng và đúng dạng máy chủ nhận', () => {
    for (const list of [STUDENT_FEATURES, TEACHER_FEATURES]) {
      const keys = list.map((f) => f.key as string);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.every((k) => /^[a-z0-9-]{2,40}$/.test(k))).toBe(true);
    }
  });
});

async function setup(who: string) {
  const storage = new MemoryStorage();
  const ds = new DemoDataSource({ storage, now: () => new Date('2026-12-25T09:00:00+07:00'), relayUrl: 'ws://127.0.0.1:1', score: () => ({ graded: true, correct: true, score: 1 }) });
  await ds.signIn(who, '123456');
  // Sổ ứng dụng của bản dùng thử: một app của trường, một app riêng của cô Lan.
  writeJson(storage, 'connect', { stamp: '', activities: [], apps: [
    { id: 'app-truong', name: 'App trường', description: '', scope: 'school', ownerId: null, enabled: true },
    { id: 'app-lan', name: 'App cô Lan', description: '', scope: 'teacher', ownerId: (readJson<{ id: string; username?: string }[]>(storage, 'users', []).find((u) => u.username === 'colan'))!.id, enabled: true }] });
  const acc = new DemoAccessSource(ds);
  const cls = async (name: string) => (await ds.listClasses()).find((c) => c.name === name)!;
  return { ds, acc, cls, school: new DemoSchoolSource(ds) };
}

describe('nguồn dùng thử', () => {
  it('chủ nhiệm tắt cả lớp, cho riêng một em; em đó vào được, bạn khác thì không', async () => {
    const { ds, acc, cls } = await setup('colan');
    const c = await cls('2A');
    const g = { who: 'lop' as const, classId: c.id };
    const pupils = await ds.listStudents(c.id);
    await acc.switchAll(g, 'dau-truong', false);
    await acc.pick(g, 'dau-truong', [pupils[0].id]);
    expect((await acc.board(c.id)).rules).toEqual([r('lop', c.id, 'dau-truong', false), r('hs', pupils[0].id, 'dau-truong', true)]);
    await ds.signIn(pupils[0].username!, '123456');
    expect(await acc.myOff()).toEqual([]);
    await expect(acc.switchAll(g, 'dau-truong', true)).rejects.toThrow('Chỉ thầy/cô');
    await ds.signIn(pupils[1].username!, '123456');
    expect(await acc.myOff()).toEqual(['dau-truong']);
    // Chọn hết = mở lại cho cả lớp, không còn dòng nào.
    await ds.signIn('colan', '123456');
    await acc.pick(g, 'dau-truong', pupils.map((p) => p.id));
    expect((await acc.board(c.id)).rules).toEqual([]);
  });
  it('chủ nhiệm không đặt được cho lớp khác, cho cả trường hay cho giáo viên', async () => {
    const { acc, cls } = await setup('colan');
    await expect(acc.switchAll({ who: 'lop', classId: (await cls('4A')).id }, 'on-thi', false)).rejects.toThrow('Chỉ thầy/cô');
    await expect(acc.switchAll({ who: 'truong-hs' }, 'on-thi', false)).rejects.toThrow('Chỉ quản trị');
    await expect(acc.pick({ who: 'truong-gv' }, 'on-thi', [])).rejects.toThrow('Chỉ quản trị');
    await expect(acc.board(null)).rejects.toThrow('Chỉ quản trị');
  });
  it('giáo viên cùng dạy chỉ đặt được cho app mình thêm, và không đổi được phần chủ nhiệm đã đặt', async () => {
    const { ds, acc, cls, school } = await setup('admin');
    const a = await cls('4A');
    await school.saveClass({ id: a.id, name: '4A', grade: 4, teacherId: a.teacherId, coTeacherIds: ['u-colan'] });
    const g = { who: 'lop' as const, classId: a.id };
    await ds.signIn('colan', '123456');
    const b = await acc.board(a.id);
    expect(b).toMatchObject({ full: false, mine: ['app:app-lan'] });
    await expect(acc.switchAll(g, 'on-thi', false)).rejects.toThrow('Chỉ giáo viên chủ nhiệm');
    await expect(acc.switchAll(g, 'app:app-truong', false)).rejects.toThrow('Chỉ giáo viên chủ nhiệm');
    await acc.switchAll(g, 'app:app-lan', false);
    await acc.switchAll(g, 'app:app-lan', true);
    await ds.signIn('admin', '123456');
    await acc.switchAll(g, 'app:app-lan', false);
    await ds.signIn('colan', '123456');
    await expect(acc.switchAll(g, 'app:app-lan', true)).rejects.toThrow('đã đặt quyền');
  });
  it('quản trị: tắt với mọi giáo viên trừ một người', async () => {
    const { ds, acc } = await setup('admin');
    await acc.switchAll({ who: 'truong-gv' }, 'thao-luan', false);
    await acc.pick({ who: 'truong-gv' }, 'thao-luan', ['u-colan']);
    expect((await acc.board(null)).rules).toEqual([r('truong-gv', '', 'thao-luan', false), r('gv', 'u-colan', 'thao-luan', true)]);
    expect(await acc.myOff()).toEqual([]);
    await ds.signIn('colan', '123456');
    expect(await acc.myOff()).toEqual([]);
    await ds.signIn('admin', '123456');
    await acc.pick({ who: 'truong-gv' }, 'thao-luan', []);
    await ds.signIn('colan', '123456');
    expect(await acc.myOff()).toEqual(['thao-luan']);
  });
});

describe('nguồn Supabase', () => {
  const src = (reply: (fn: string) => { data: unknown; error: { code: string; message: string } | null }) => {
    const calls: unknown[] = [];
    return { calls, s: new SupabaseAccessSource({ rpc: async (fn: string, args: unknown) => { calls.push([fn, args]); return reply(fn); } } as never) };
  };
  it('chưa chạy SQL 44: app mở như cũ, trang Phân quyền báo rõ', async () => {
    const { s } = src(() => ({ data: null, error: { code: 'PGRST202', message: 'x' } }));
    expect(await s.myOff()).toEqual([]);
    await expect(s.board('c1')).rejects.toThrow('SQL 44');
    await expect(s.switchAll({ who: 'truong-hs' }, 'on-thi', false)).rejects.toThrow('SQL 44');
  });
  it('lỗi khác khi đọc quyền thì báo lỗi, không coi là mở', async () => {
    await expect(src(() => ({ data: null, error: { code: '57014', message: 'timeout' } })).s.myOff()).rejects.toThrow('Chưa đọc được');
  });
  it('gọi đúng hàm, giữ câu báo của máy chủ', async () => {
    const ok = src((fn) => ({ data: fn === 'my_access' ? { off: ['ai'] } : null, error: null }));
    expect(await ok.s.myOff()).toEqual(['ai']);
    await ok.s.switchAll({ who: 'lop', classId: 'c1' }, 'on-thi', false);
    await ok.s.pick({ who: 'truong-gv' }, 'ai', ['g1']);
    expect(ok.calls.slice(1)).toEqual([
      ['access_switch', { p_who: 'lop', p_class: 'c1', p_key: 'on-thi', p_allow: false }],
      ['access_pick', { p_who: 'truong-gv', p_class: null, p_key: 'ai', p_allowed: ['g1'] }]]);
    await expect(src(() => ({ data: null, error: { code: '42501', message: 'Chỉ giáo viên chủ nhiệm được đặt.' } })).s.switchAll({ who: 'truong-gv' }, 'ai', true)).rejects.toThrow('Chỉ giáo viên chủ nhiệm được đặt.');
  });
});
