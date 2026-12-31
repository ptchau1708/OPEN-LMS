/** Học sinh thấy bài nào giáo viên đã thu hồi, đã xóa, không còn tên bài (SQL 63, docs/BAO_CAO_BAI_GIAO.md). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { AppNotification, DataSource, GoneItem } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { getExamService } from '../exam';
import { findGone, getGone, GONE_KIND, GONE_TITLE, goneKey, goneRows, maskNotice } from '../gone';
import { supabaseGoneMine } from '../gone/supabase';
import { getDropSource } from '../nopbai';
import { getOnThiService } from '../onthi';
import { MemoryStorage } from '../storage';

const NOW = Date.parse('2026-12-31T12:00:00Z');
const g = (kind: GoneItem['kind'], id: string, how: GoneItem['how'], daysAgo = 0, more: Partial<GoneItem> = {}): GoneItem => ({ kind, id, how, at: new Date(NOW - daysAgo * 86_400_000).toISOString(), ...more });
const make = () => new DemoDataSource({ storage: new MemoryStorage() });
const short = (l: GoneItem[]) => l.map((x) => `${goneKey(x)}:${x.how}${x.quiet ? '*' : ''}`).sort();
const as = async (ds: DataSource, user: string) => { await ds.signIn(user, '123456'); return getGone(ds); };

describe('câu chữ và quy tắc', () => {
  it('đúng câu nhà trường muốn, không có tên bài', () => {
    expect(GONE_TITLE).toEqual({ rut: 'Giáo viên đã thu hồi đề', xoa: 'Giáo viên đã xóa đề' });
  });
  it('dòng báo: gộp cùng loại, mới nhất trước, ẩn bài cũ quá 7 ngày, bài im lặng và bài em đã bấm Đã hiểu', () => {
    const list = [g('qpack', 'a', 'rut', 1), g('qpack', 'b', 'rut', 2), g('exam', 'c', 'xoa', 0), g('qpack', 'd', 'xoa', 3), g('work', 'e', 'rut', 8), g('drop', 'f', 'rut', 1, { quiet: true })];
    const rows = goneRows(list, { now: NOW });
    expect(rows.map((r) => [r.title, r.sub])).toEqual([
      ['Giáo viên đã xóa đề', 'Bài kiểm tra. Em không cần làm nữa.'],
      ['Giáo viên đã thu hồi đề', '2 gói câu hỏi. Em không cần làm nữa.'],
      ['Giáo viên đã xóa đề', 'Gói câu hỏi. Em không cần làm nữa.'],
    ]);
    expect(goneRows(list, { now: NOW, hidden: new Set(rows[1]!.keys) }).map((r) => r.key)).toEqual(['xoa-exam', 'xoa-qpack']);
    expect(goneRows(list, { now: NOW, hidden: new Set(['qpack:a']) })[1]!.sub).toBe('Gói câu hỏi. Em không cần làm nữa.');
    expect(goneRows(list, { now: NOW, kinds: ['drop'] })).toEqual([]);
    expect(goneRows(list, { now: NOW, kinds: ['drop'], all: true }).map((r) => r.kind)).toEqual(['drop']);
  });
  it('nhận ra bài theo mã bài giao, hoặc theo mã bài giảng khi link không kèm mã', () => {
    const list = [g('lesson', 'as1', 'rut', 0, { target: 'l1' })];
    expect(findGone(list, 'as1')?.how).toBe('rut');
    expect(findGone(list, undefined, 'l1')?.id).toBe('as1');
    expect(findGone(list, 'as2')).toBeUndefined();
    expect(findGone(list, undefined, undefined)).toBeUndefined();
  });
  it('thông báo cũ: bỏ tên bài, không mở bài nữa; thông báo khác giữ nguyên', () => {
    const n = (x: Partial<AppNotification>): AppNotification => ({ id: 1, kind: 'hs-bai-moi', title: 'Bài mới: Phân số', body: 'Hạn: 20:00', link: '/', ref: {}, count: 1, at: '', readAt: null, ...x });
    const list = [g('lesson', 'as1', 'rut', 0, { target: 'l1' }), g('onthi', 'ot1', 'xoa'), g('work', 'w1', 'xoa'), g('qpack', 'q1', 'rut')];
    expect(maskNotice(n({ ref: { assignmentId: 'as1' }, link: '/bai/l1' }), list)).toMatchObject({ title: 'Giáo viên đã thu hồi đề', body: 'Bài giảng. Em không cần làm nữa.', link: null });
    expect(maskNotice(n({ ref: { onthiAssignmentId: 'ot1' }, link: '/on-thi/giao/ot1' }), list).title).toBe('Giáo viên đã xóa đề');
    expect(maskNotice(n({ ref: { taskId: 'w1' }, link: '/bai-viet/w1' }), list).body).toContain('Bài viết');
    expect(maskNotice(n({ link: '/goi-cau-hoi/q1' }), list).title).toBe('Giáo viên đã thu hồi đề');
    expect(maskNotice(n({ link: '/bai/l9?giao=as1' }), list).title).toBe('Giáo viên đã thu hồi đề');
    for (const x of [n({ ref: { assignmentId: 'khac' }, link: '/bai/l1' }), n({ link: '/' }), n({ link: null })]) expect(maskNotice(x, list)).toBe(x);
  });
  it('đủ tên cho mọi loại bài mà máy chủ ghi', () => {
    const sql = readFileSync(resolve(__dirname, '../../../../supabase/migrations/20270110000001_v2_bao_thu_hoi_de.sql'), 'utf8');
    const kinds = /kind text not null check \(kind in \(([^)]*)\)/.exec(sql)![1]!.split(',').map((x) => x.trim().replace(/'/g, ''));
    expect(kinds.sort()).toEqual(Object.keys(GONE_KIND).sort());
  });
});

describe('bản dùng thử: rút, hiện lại, xóa mọi loại bài', () => {
  it('bài giảng', async () => {
    const ds = make();
    await ds.signIn('colan', '123456');
    const kid = (await ds.listStudents('c-2a'))[0]!.username!;
    expect(await as(ds, kid)).toEqual([]);
    await ds.signIn('colan', '123456');
    await ds.withdrawAssignment('as-2a-toan', true);
    const seen = await as(ds, kid);
    expect(short(seen)).toEqual(['lesson:as-2a-toan:rut']);
    expect(JSON.stringify(seen)).not.toMatch(/Phép cộng|targets/);
    await expect(ds.startAssignment('as-2a-toan')).rejects.toThrow('đã rút');
    expect(await as(ds, 'khang5a1')).toEqual([]);
    expect(await as(ds, 'colan')).toEqual([]);
    await ds.withdrawAssignment('as-2a-toan', false);
    expect(await as(ds, kid)).toEqual([]);
    await ds.signIn('colan', '123456');
    await ds.withdrawAssignment('as-2a-toan', true);
    const at = (await as(ds, kid))[0]!.at;
    await ds.signIn('colan', '123456');
    await ds.deleteAssignment('as-2a-toan');
    expect((await as(ds, kid))[0]).toMatchObject({ how: 'xoa', at });
    await expect(ds.startAssignment('as-2a-toan')).rejects.toThrow('Không tìm thấy bài được giao');
  });
  it('gói câu hỏi hẹn giờ chưa mở: xóa thì không báo', async () => {
    const ds = make();
    await ds.signIn('thayquang', '123456');
    const a = await ds.createAssignment({ targetType: 'qpack', targetId: 'qp-toan5-stp', title: 'Hẹn giờ', classId: 'c-5a', studentIds: [], openAt: new Date(Date.now() + 86_400_000).toISOString(), createdBy: 'u-thayquang' });
    await ds.deleteAssignment(a.id);
    await ds.deleteAssignment('as-5a-qpack');
    expect(short(await as(ds, 'khang5a1'))).toEqual(['qpack:as-5a-qpack:xoa']);
  });
  it('ôn thi, đề kiểm tra, bài viết, hộp nộp bài', async () => {
    const ds = make();
    await ds.signIn('khang5a1', '123456');
    const ot = (await getOnThiService(ds).myAssignments())[0]!.assignment.id;
    await ds.signIn('thayquang', '123456');
    await getOnThiService(ds).withdrawAssignment(ot, true);
    expect(short(await as(ds, 'khang5a1')).map((x) => x.replace('*', ''))).toEqual([`onthi:${ot}:rut`]);
    await ds.signIn('thayquang', '123456');
    await getOnThiService(ds).deleteAssignment(ot);
    expect((await as(ds, 'khang5a1'))[0]!.how).toBe('xoa');

    const { boxes } = await (async () => { await ds.signIn('cothu', '123456'); return (await getDropSource(ds)).list('c-4a', false); })();
    const box = boxes.find((b) => b.id === 'hop-tranh-c-4a')!;
    const exam = (await getExamService(ds).listExams({ classId: 'c-4a' })).find((e) => e.status === 'published' && !e.studentIds?.length)!;
    const work = (await ds.listWorkTasks({ classId: 'c-4a' })).find((t) => !t.studentIds.length)!;
    const kid = (await ds.listStudents('c-4a'))[0]!.username!;
    await getExamService(ds).withdrawExam(exam.id, true);
    await ds.withdrawWorkTask(work.id, true);
    await (await getDropSource(ds)).save({ ...box, archived: true });
    const want = (how: string) => [`drop:${box.id}:${how}`, `exam:${exam.id}:${how}`, `work:${work.id}:${how}`].sort();
    expect(short(await as(ds, kid)).map((x) => x.replace('*', ''))).toEqual(want('rut'));
    await ds.signIn('cothu', '123456');
    await getExamService(ds).deleteExam(exam.id);
    await ds.deleteWorkTask(work.id);
    await (await getDropSource(ds)).remove(box.id);
    expect(short(await as(ds, kid)).map((x) => x.replace('*', ''))).toEqual(want('xoa'));
  });
});

describe('bản Supabase', () => {
  it('chưa chạy SQL 63 thì coi như không có bài nào; lỗi khác thì báo', async () => {
    const sb = (r: unknown) => ({ rpc: vi.fn(async () => r) }) as never;
    expect(await supabaseGoneMine(sb({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }))).toEqual([]);
    expect(await supabaseGoneMine(sb({ data: null, error: null }))).toEqual([]);
    expect(await supabaseGoneMine(sb({ data: [g('exam', 'x', 'rut')], error: null }))).toHaveLength(1);
    await expect(supabaseGoneMine(sb({ data: null, error: { code: '500', message: 'hỏng' } }))).rejects.toThrow('hỏng');
  });
});
