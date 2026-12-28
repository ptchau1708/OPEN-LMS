import { describe, expect, it } from 'vitest';
import { QPACK_DEFAULT_SETTINGS } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { fromAssignment } from '../supabase/mapping';
import { getQPackService } from '../qpack';
import { SupabaseDataSource } from '../supabase/SupabaseDataSource';

const QP = 'as-5a-qpack', BAI = 'as-2a-toan';
const sleepless = () => new DemoDataSource({ storage: new MemoryStorage() });

describe('rút bài đã giao lại (SQL 51)', () => {
  it('bài giảng: học sinh thôi thấy, thầy/cô vẫn thấy; hiện lại thì như cũ', async () => {
    const ds = sleepless();
    await ds.signIn('colan', '123456');
    const cls = (await ds.listAssignments({ classId: 'c-2a' })).map((a) => a.id);
    const kid = (await ds.listStudents('c-2a'))[0]!;
    const has = async () => [(await ds.getTodayTasks(kid.id)).some((t) => t.assignmentId === BAI), (await ds.listAssignments({ studentId: kid.id })).some((a) => a.id === BAI)];
    expect(await has()).toEqual([true, true]);
    const done = (await ds.getStudentProfile(kid.id)).lessons.filter((l) => l.progress > 0);
    const at = (await ds.withdrawAssignment(BAI, true)).withdrawnAt;
    expect(at).toBeTruthy();
    expect((await ds.withdrawAssignment(BAI, true)).withdrawnAt).toBe(at);
    expect(await has()).toEqual([false, false]);
    expect((await ds.getStudentProfile(kid.id)).lessons.filter((l) => l.progress > 0).map((l) => l.lessonId).sort()).toEqual(done.map((l) => l.lessonId).sort());
    expect((await ds.listAssignments({ classId: 'c-2a' })).map((a) => a.id)).toEqual(cls);
    // sửa khi đang rút: vẫn đang rút
    const a = (await ds.listAssignments({ classId: 'c-2a' })).find((x) => x.id === BAI)!;
    expect((await ds.updateAssignment({ ...a, title: 'Tên mới' })).withdrawnAt).toBe(at);
    await ds.signIn(kid.username!, '123456');
    await expect(ds.startAssignment(BAI)).rejects.toThrow('đã rút bài này lại');
    await ds.signIn('colan', '123456');
    expect(await ds.withdrawAssignment(BAI, false)).not.toHaveProperty('withdrawnAt');
    expect(await has()).toEqual([true, true]);
    await expect(ds.withdrawAssignment('khong-co', true)).rejects.toThrow('Không tìm thấy');
  });

  it('gói câu hỏi: bài làm và điểm còn nguyên khi rút', async () => {
    const ds = sleepless();
    await ds.signIn('thayquang', '123456');
    const q = getQPackService(ds);
    const before = await q.report(QP);
    const top = before.students.find((s) => s.attempts > 0)!;
    await ds.withdrawAssignment(QP, true);
    const after = await q.report(QP);
    expect(after.withdrawnAt).toBeTruthy();
    expect(after.students).toEqual(before.students);
    expect((await q.studentHistory(top.studentId)).find((r) => r.assignmentId === QP)?.best).toBe(top.best);
    const kid = (await ds.listStudents('c-5a')).find((s) => s.id === top.studentId)!;
    await ds.signIn(kid.username!, '123456');
    await expect(q.start(QP)).rejects.toThrow('đã rút bài này lại');
    await expect(q.state(QP)).rejects.toThrow('đã rút bài này lại');
    await ds.signIn('thayquang', '123456');
    await ds.withdrawAssignment(QP, false);
    await ds.signIn(kid.username!, '123456');
    expect((await q.state(QP)).best?.score).toBe(top.best);
  });

  it('đọc từ máy chủ: danh sách em lấy ở phần đã cất, không lộ dấu "da-rut"', () => {
    const row = { id: 'a', target_type: 'qpack', target_id: 'p', title: 'T', class_id: 'c', student_ids: ['da-rut'], open_at: '2026-12-01T00:00:00Z', created_by: 'g', settings: QPACK_DEFAULT_SETTINGS };
    expect(fromAssignment({ ...row, withdrawn: { at: '2026-12-28T00:00:00Z', by: 'g', studentIds: ['h1'] } })).toMatchObject({ studentIds: ['h1'], withdrawnAt: '2026-12-28T00:00:00Z' });
    expect(fromAssignment({ ...row, withdrawn: { at: '2026-12-28T00:00:00Z', studentIds: [] } }).studentIds).toEqual([]);
    expect(fromAssignment({ ...row, withdrawn: {} }).withdrawnAt).toBeTruthy();
    expect(fromAssignment({ ...row, student_ids: ['h2'], withdrawn: null })).toEqual(expect.not.objectContaining({ withdrawnAt: expect.anything() }));
    expect(fromAssignment({ ...row, student_ids: ['h2'] }).studentIds).toEqual(['h2']);
  });

  it('chưa chạy SQL 51 thì báo rõ', async () => {
    const calls: unknown[] = [];
    let reply: unknown;
    const client = { rpc: async (fn: string, args: unknown) => { calls.push([fn, args]); return reply ? { data: reply, error: null } : { data: null, error: { code: 'PGRST202', message: 'x' } }; } };
    const ds = Object.create(SupabaseDataSource.prototype) as SupabaseDataSource;
    Object.assign(ds, { db: async () => client });
    await expect(ds.withdrawAssignment('a', true)).rejects.toThrow('SQL 51');
    reply = { id: 'a', target_type: 'lesson', target_id: 'l', title: 'T', class_id: 'c', student_ids: [], open_at: '2026-12-01T00:00:00Z', created_by: 'g', withdrawn: null };
    expect(await ds.withdrawAssignment('a', false)).toMatchObject({ id: 'a', studentIds: [] });
    expect(calls.at(-1)).toEqual(['assignment_withdraw', { p_id: 'a', p_on: false }]);
  });
});
