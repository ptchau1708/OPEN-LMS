import { describe, expect, it } from 'vitest';
import type { DataSource } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { getExamService } from '../exam';
import { getOnThiService } from '../onthi';
import { MemoryStorage } from '../storage';
import { callWithdraw } from '../withdraw';

const make = () => new DemoDataSource({ storage: new MemoryStorage() });
const asKid = async (ds: DataSource, classId: string, i = 0) => {
  const kid = (await ds.listStudents(classId))[i]!;
  await ds.signIn(kid.username!, '123456');
  return kid;
};

describe('rút lại ôn thi, đề kiểm tra, bài viết (SQL 54)', () => {
  it('ôn thi: em thôi thấy, thầy/cô vẫn thấy số liệu; hiện lại thì như cũ', async () => {
    const ds = make();
    const svc = getOnThiService(ds);
    await ds.signIn('khang5a1', '123456');
    const seen = (await svc.myAssignments()).map((a) => a.assignment.id);
    expect(seen.length).toBeGreaterThan(0);
    const id = seen[0]!;
    await ds.signIn('thayquang', '123456');
    const before = await svc.assignmentReport(id);
    await svc.withdrawAssignment(id, true);
    const at = (await svc.listAssignments()).find((a) => a.id === id)!.withdrawnAt;
    expect(at).toBeTruthy();
    await svc.withdrawAssignment(id, true);
    expect((await svc.listAssignments()).find((a) => a.id === id)!.withdrawnAt).toBe(at);
    expect((await svc.assignmentReport(id)).students.map((s) => s.studentId)).toEqual(before.students.map((s) => s.studentId));
    await ds.signIn('khang5a1', '123456');
    expect((await svc.myAssignments()).some((a) => a.assignment.id === id)).toBe(false);
    await ds.signIn('thayquang', '123456');
    await svc.withdrawAssignment(id, false);
    await ds.signIn('khang5a1', '123456');
    expect((await svc.myAssignments()).map((a) => a.assignment.id)).toEqual(seen);
    await expect(svc.withdrawAssignment(id, true)).rejects.toThrow();
  });

  it('đề kiểm tra: em thôi thấy đề và điểm, thầy/cô vẫn thấy; hiện lại thì như cũ', async () => {
    const ds = make();
    const svc = getExamService(ds);
    await ds.signIn('cothu', '123456');
    const all = await svc.listExams({ classId: 'c-4a' });
    const kid = (await ds.listStudents('c-4a'))[0]!;
    await ds.signIn(kid.username!, '123456');
    const seen = (await svc.listMyExams(kid.id)).map((x) => x.examId);
    expect(seen.length).toBeGreaterThan(0);
    const id = seen[0]!;
    await ds.signIn('cothu', '123456');
    await svc.withdrawExam(id, true);
    expect((await svc.listExams({ classId: 'c-4a' })).length).toBe(all.length);
    expect((await svc.getExam(id))!.withdrawnAt).toBeTruthy();
    await ds.signIn(kid.username!, '123456');
    expect((await svc.listMyExams(kid.id)).map((x) => x.examId)).not.toContain(id);
    await ds.signIn('cothu', '123456');
    await svc.withdrawExam(id, false);
    expect(await svc.getExam(id)).not.toHaveProperty('withdrawnAt');
    await ds.signIn(kid.username!, '123456');
    expect((await svc.listMyExams(kid.id)).map((x) => x.examId)).toEqual(seen);
  });

  it('bài viết: em thôi thấy đề, bài đã nộp vẫn còn cho thầy/cô chấm', async () => {
    const ds = make();
    await ds.signIn('cothu', '123456');
    const tasks = await ds.listWorkTasks({ classId: 'c-4a' });
    const t = tasks.find((x) => !x.withdrawnAt)!;
    const subs = (await ds.listSubmissions({ taskId: t.id })).length;
    await ds.withdrawWorkTask(t.id, true);
    expect((await ds.listWorkTasks({ classId: 'c-4a' })).find((x) => x.id === t.id)?.withdrawnAt).toBeTruthy();
    expect((await ds.listSubmissions({ taskId: t.id })).length).toBe(subs);
    const kid = await asKid(ds, 'c-4a');
    expect((await ds.listWorkTasks({ studentId: kid.id })).some((x) => x.id === t.id)).toBe(false);
    await expect(ds.withdrawWorkTask(t.id, false)).rejects.toThrow();
    await ds.signIn('cothu', '123456');
    await ds.withdrawWorkTask(t.id, false);
    await asKid(ds, 'c-4a');
    expect((await ds.listWorkTasks({ studentId: kid.id })).some((x) => x.id === t.id)).toBe(true);
  });

  it('máy chủ chưa có SQL 54: nói rõ cần chạy tệp nào', async () => {
    const sb = { rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function v2.given_withdraw' } }) };
    await expect(callWithdraw(sb as never, 'exam', 'x', true)).rejects.toThrow('SQL 54');
  });
});
