/** Lưu tiến độ bài học lên Supabase: nối đuôi nhau, và nộp câu trả lời không đụng tới trang đang học. */
import { describe, expect, it } from 'vitest';
import type { AnyResponse, Item, LessonProgress } from '@openedu/contracts';
import { SupabaseDataSource } from '../supabase/SupabaseDataSource';
import type { V2Client } from '../supabase/client';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Máy chủ giả: bảng lesson_progress một dòng, lần ghi thứ n chậm delays[n] ms. */
function fake(delays: number[]) {
  const state = { row: null as Record<string, unknown> | null, reads: 0, writes: 0 };
  const table = () => {
    let up: Record<string, unknown> | null = null;
    const q = {
      select: () => q, eq: () => q,
      maybeSingle: async () => { state.reads++; const d = state.row && { ...state.row }; await wait(2); return { data: d, error: null }; },
      upsert: (r: Record<string, unknown>) => { up = r; return q; },
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => (async () => { const ms = delays[state.writes++] ?? 0; await wait(ms); state.row = { ...up }; return { data: null, error: null }; })().then(ok, no),
    };
    return q;
  };
  const sb = { from: table, functions: { invoke: async () => ({ data: { correct: true, score: 1, graded: true, starsAwarded: 1, wallet: { user_id: 'u1', stars: 1 } }, error: null }) } };
  return { ds: new SupabaseDataSource(sb as unknown as V2Client), state };
}
const prog = (slideIndex: number, completedSlides: string[]): LessonProgress => ({ userId: 'u1', lessonId: 'L1', slideIndex, completedSlides, answers: {}, starsEarned: 0, updatedAt: '' });

describe('lưu tiến độ lên Supabase', () => {
  it('lần lưu trước chậm hơn không ghi đè lần lưu sau', async () => {
    const { ds, state } = fake([40, 0]);
    await Promise.all([ds.saveProgress(prog(1, ['s1'])), ds.saveProgress(prog(2, ['s1', 's2']))]);
    expect(state.row).toMatchObject({ slide_index: 2, completed_slides: ['s1', 's2'] });
  });

  it('nộp câu trả lời không đọc, không ghi lesson_progress (máy chủ đã ghi trong record_grade)', async () => {
    const { ds, state } = fake([]);
    await ds.saveProgress(prog(3, ['s1', 's2', 's3']));
    const before = { reads: state.reads, writes: state.writes };
    const r = await ds.submitAnswer({ userId: 'u1', item: { id: 'i1', type: 'MCQ' } as unknown as Item, response: { choice: 'a' } as AnyResponse, context: { lessonId: 'L1', slideId: 's3' }, attempt: 1 });
    expect(r.starsAwarded).toBe(1);
    expect({ reads: state.reads, writes: state.writes }).toEqual(before);
    expect(state.row).toMatchObject({ slide_index: 3 });
  });
});
