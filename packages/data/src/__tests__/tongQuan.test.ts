import { describe, expect, it } from 'vitest';
import type { Assignment, LearningEvent } from '@openedu/contracts';
import { classActivity } from '../classActivity';
import { toLessonInfo } from '../lessonInfo';
import { fromLessonInfo } from '../supabase/mapping';
import type { V2Client } from '../supabase/client';
import { readRows } from '../supabase/pages';
import { SupabaseDataSource } from '../supabase/SupabaseDataSource';

const NOW = new Date('2027-01-08T10:00:00+07:00');
let n = 0;
const ev = (userId: string, at: string, x: Partial<LearningEvent> = {}): LearningEvent => ({ id: `e${n++}`, userId, verb: 'answered', objectType: 'item', objectId: 'q', at, result: { correct: true }, ...x });
const asg = (id: string, openAt: string) => ({ id, targetType: 'lesson', targetId: `bai-${id}`, title: id, classId: 'c', openAt }) as unknown as Assignment;

describe('hoạt động của lớp', () => {
  it('đếm theo ngày giờ Việt Nam, bỏ em lớp khác, nhận ra em đã xong bài giao', () => {
    const r = classActivity({
      now: NOW, studentIds: ['a', 'b', 'c'], assignments: [asg('g1', '2027-01-05T00:00:00Z')],
      events: [
        ev('a', '2027-01-07T17:30:00Z'), // 00:30 ngày 08/01 ở Việt Nam
        ev('a', '2027-01-07T16:30:00Z', { result: { correct: false } }), // 23:30 ngày 07/01
        ev('b', '2026-12-28T03:00:00Z'), // trong 14 ngày, ngoài 7 ngày
        ev('b', '2026-11-01T03:00:00Z', { verb: 'completed', lessonId: 'bai-g1' }), // ngoài 14 ngày nhưng vẫn tính đã xong
        ev('khac', '2027-01-08T01:00:00Z'),
      ],
    });
    expect(r.days).toHaveLength(14);
    expect(r.days[13]).toEqual({ date: '2027-01-08', correct: 1, wrong: 0, other: 0, users: 1 });
    expect(r.days[12]).toEqual({ date: '2027-01-07', correct: 0, wrong: 1, other: 0, users: 1 });
    expect(r.week).toEqual({ userIds: ['a'], correct: 1, wrong: 1, offline: 0 });
    expect(r.lastSeen).toEqual({ a: '2027-01-07T17:30:00Z', b: '2026-12-28T03:00:00Z' });
    expect(r.doneBy).toEqual({ g1: ['b'] });
  });
});

describe('đọc quá 1.000 dòng', () => {
  it('đọc nối trang tới hết, dừng ở mức tối đa', async () => {
    const all = Array.from({ length: 2300 }, (_, i) => ({ i }));
    const asked: string[] = [];
    const page = (a: number, b: number) => { asked.push(`${a}-${b}`); return Promise.resolve({ data: all.slice(a, b + 1), error: null }); };
    expect((await readRows(5000, page)).data).toHaveLength(2300);
    expect(asked).toEqual(['0-999', '1000-1999', '2000-2999']);
    expect((await readRows(1200, page)).data).toHaveLength(1200);
    expect(await readRows(100, () => Promise.resolve({ data: null, error: { message: 'x' } }))).toEqual({ data: [], error: { message: 'x' } });
  });
});

describe('danh sách bài không kèm nội dung slide', () => {
  it('bản demo và bản Supabase cho cùng kết quả', () => {
    const row = { id: 'l1', title: 'Bài', subject: 'toan', grade: 5, owner_id: 'u', status: 'published', updated_at: '2027-01-01T00:00:00Z' };
    const viaDb = fromLessonInfo({ ...row, lesson_slides: [
      { id: 's2', position: 1, layout: 'fullscreen', itemId: null, questions: [{ at: 3, itemId: 'q2' }] },
      { id: 's1', position: 0, layout: 'activity', itemId: 'q1', questions: null },
    ] });
    const viaDemo = toLessonInfo({ id: 'l1', title: 'Bài', subject: 'toan', grade: 5, ownerId: 'u', status: 'published', updatedAt: '2027-01-01T00:00:00Z', slides: [
      { id: 's1', layout: 'activity', title: 'Câu 1', itemId: 'q1' },
      { id: 's2', layout: 'fullscreen', text: 'dài', video: { url: 'https://x', questions: [{ atSec: 3, itemId: 'q2' }] } },
    ] });
    expect(viaDb).toEqual(viaDemo);
    expect(JSON.stringify(viaDemo)).not.toContain('Câu 1');
  });
});

describe('CSDL chưa chạy SQL 41', () => {
  it('"Việc hôm nay" trả null (app tự đếm) và không hỏi lại; lỗi khác thì báo lỗi', async () => {
    let calls = 0;
    const fake = (error: object) => new SupabaseDataSource({ rpc: () => { calls++; return Promise.resolve({ data: null, error }); } } as unknown as V2Client);
    const old = fake({ code: 'PGRST202', message: 'Could not find the function' });
    expect(await old.getTodayCounts(['c'], '2027-01-08')).toBeNull();
    expect(await old.getTodayCounts(['c'], '2027-01-08')).toBeNull();
    expect(calls).toBe(1);
    await expect(fake({ code: '57014', message: 'timeout' }).getTodayCounts(['c'], '2027-01-08')).rejects.toThrow('việc hôm nay');
  });
});
