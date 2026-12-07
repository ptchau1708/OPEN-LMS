import { describe, expect, it } from 'vitest';
import {
  hintLeak,
  qpackAllowed,
  qpackCanReveal,
  qpackError,
  qpackSettingsError,
  QPACK_DEFAULT_SETTINGS,
  type Item,
  type QPackSettings,
  type ScoreResult,
  TEACHER_GRADED_TYPES,
} from '@openedu/contracts';
import { isComplete, scoreItem } from '@openedu/activity-engine';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { applyItemGrades, getQPackService, qpackGrade, qpackSuggestTopics, qpackTopicsFor, fmtScore10 } from '../qpack';
import { QPACK_SEED } from '../qpack/seed';
import { rightAnswer } from '../onthi/seed';

const S = (o: Partial<QPackSettings>): QPackSettings => ({ ...QPACK_DEFAULT_SETTINGS, ...o });

describe('Gói câu hỏi — chấm điểm thang 10', () => {
  const mk = (id: string, type: Item['type'] = 'MCQ'): Item => ({ id, type, grade: 5, subject: 'toan', prompt: { text: id }, payload: {} } as unknown as Item);
  const items = new Map(['a', 'b', 'c', 'd'].map((id) => [id, mk(id)] as const));
  items.set('v', mk('v', 'DRAW'));
  const fake = (frac: Record<string, number>) => ({
    score: (i: Item): ScoreResult => ({ graded: i.type !== 'DRAW', correct: frac[i.id] === 1, score: frac[i.id] ?? 0 }),
    isComplete: (_i: Item, r: unknown) => r !== null && r !== undefined,
  });

  it('mỗi câu 10/(số câu chấm được); điểm từng phần; câu vẽ không tính; bỏ trống là bỏ qua', () => {
    const g = qpackGrade({
      itemIds: ['a', 'b', 'c', 'd', 'v'], items,
      answers: { a: { response: { choice: 'x' } }, b: { response: { choice: 'x' } }, c: { response: { choice: 'x' } }, v: { response: { strokes: [] } } } as never,
      ...fake({ a: 1, b: 0.5, c: 0 }),
      ungraded: (i) => i.type === 'DRAW',
    });
    expect(g.score).toBe(3.8); // 2,5 + 1,25 + 0
    expect([g.correct, g.wrong, g.skipped]).toEqual([2, 2, 1]); // a + câu vẽ đã làm / b, c / d
    expect(g.items.map((x) => x.points)).toEqual([2.5, 2.5, 2.5, 2.5, 0]);
    expect(g.items[1].earned).toBe(1.25);
  });

  it('làm đúng hết các câu mẫu trong gói → 10 điểm', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    for (const p of QPACK_SEED) {
      const list = await ds.getItems(p.itemIds);
      expect(list.length, p.id).toBe(p.itemIds.length);
      const g = qpackGrade({
        itemIds: p.itemIds, items: new Map(list.map((i) => [i.id, i] as const)),
        answers: Object.fromEntries(list.map((i) => [i.id, { response: rightAnswer(i) }])), score: scoreItem, isComplete,
        manual: (i) => TEACHER_GRADED_TYPES.includes(i.type),
      });
      const manual = list.filter((i) => TEACHER_GRADED_TYPES.includes(i.type));
      expect(g.pending, p.id).toBe(manual.length);
      // Câu viết chờ thầy/cô chấm; chấm trọn điểm → đủ 10.
      const full = applyItemGrades(g.items, Object.fromEntries(manual.map((i) => [i.id, { fraction: 1 }])), (t) => TEACHER_GRADED_TYPES.includes(t as Item['type']));
      expect(full.score, p.id).toBe(10);
      expect(full.pending, p.id).toBe(0);
      expect(list.every((i) => !!i.hint && !!i.explanation), `${p.id}: câu mẫu có gợi ý + lời giải`).toBe(true);
    }
    expect(fmtScore10(8.5)).toBe('8,5');
    expect(fmtScore10(10)).toBe('10');
  });
});

describe('Gói câu hỏi — cài đặt giao bài', () => {
  it('số lượt (kể cả lượt làm thêm); 0 = không giới hạn', () => {
    expect(qpackAllowed(S({ maxAttempts: 5 }), 2)).toBe(7);
    expect(qpackAllowed(S({ maxAttempts: 0 }), 2)).toBeNull();
  });

  it('khi nào được xem đáp án + lời giải', () => {
    // [cài đặt, đã nộp, làm thêm, quá hạn] → được xem?
    const t = (s: Partial<QPackSettings>, used: number, extra = 0, closed = false) => qpackCanReveal(S(s), used, extra, closed);
    expect(t({ reveal: 'each' }, 0)).toBe(false); // chưa nộp lần nào thì chưa xem
    expect(t({ reveal: 'each' }, 1)).toBe(true);
    expect(t({ reveal: 'never' }, 5, 0, true)).toBe(false);
    // Trước lần làm cuối: 5 lượt → xem từ khi còn 1 lượt (đã nộp 4)
    expect(t({ reveal: 'before-last', maxAttempts: 5 }, 3)).toBe(false);
    expect(t({ reveal: 'before-last', maxAttempts: 5 }, 4)).toBe(true);
    expect(t({ reveal: 'before-last', maxAttempts: 5 }, 4, 1)).toBe(false); // được làm thêm → lùi lại
    expect(t({ reveal: 'before-last', maxAttempts: 5 }, 1, 0, true)).toBe(true); // hết hạn
    expect(t({ reveal: 'before-last', maxAttempts: 1 }, 1)).toBe(true); // 1 lượt: xem sau khi làm xong
    expect(t({ reveal: 'before-last', maxAttempts: 0 }, 1)).toBe(true); // không giới hạn: sau mỗi lần nộp
    expect(t({ reveal: 'after-all', maxAttempts: 3 }, 2)).toBe(false);
    expect(t({ reveal: 'after-all', maxAttempts: 3 }, 3)).toBe(true);
    expect(t({ reveal: 'after-all', maxAttempts: 0 }, 9)).toBe(false);
    expect(t({ reveal: 'after-all', maxAttempts: 0 }, 9, 0, true)).toBe(true);
  });

  it('kiểm tra cài đặt và gói', () => {
    expect(qpackSettingsError(S({}))).toBeNull();
    expect(qpackSettingsError(S({ timeLimitMin: 500 }))).toMatch(/phút/);
    expect(qpackSettingsError(S({ maxAttempts: 99 }))).toMatch(/lần/);
    const ok = { title: 'Ôn', subject: 'toan', grade: 5 as const, topics: ['Số thập phân'], itemIds: ['a'] };
    expect(qpackError(ok)).toBeNull();
    expect(qpackError({ ...ok, topics: [] })).toMatch(/mạch/);
    expect(qpackError({ ...ok, topics: ['a', 'b', 'c', 'd'] })).toMatch(/3 mạch/);
    expect(qpackError({ ...ok, itemIds: [] })).toMatch(/câu/);
    expect(qpackError({ ...ok, itemIds: ['a', 'a'] })).toMatch(/lặp/);
    expect(qpackError({ ...ok, title: ' ' })).toMatch(/[Tt]ên/);
  });

  it('gợi ý không được lộ đáp án', () => {
    const mcq = { id: 'x', type: 'MCQ', grade: 5, subject: 'toan', prompt: { text: '25% của 80?' }, payload: { options: [{ id: 'a', text: '20' }, { id: 'b', text: '25' }] }, key: { correct: 'a' } } as unknown as Item;
    expect(hintLeak({ ...mcq, hint: 'Lấy 80 chia cho 4.' } as Item)).toBeNull();
    expect(hintLeak({ ...mcq, hint: 'Kết quả là 20 nhé.' } as Item)).toBe('20');
    expect(hintLeak({ ...mcq, hint: 'Đáp án là A.' } as Item)).toBe('đáp án');
    const sa = { ...mcq, type: 'SHORT_ANSWER', payload: {}, key: { accepted: ['26 cm', '26'] } } as unknown as Item;
    expect(hintLeak({ ...sa, hint: 'Chu vi = (dài + rộng) × 2' } as Item)).toBeNull();
    expect(hintLeak({ ...sa, hint: 'Chu vi bằng 26 cm.' } as Item)).toBe('26 cm');
    expect(hintLeak({ ...sa, hint: 'Lấy 126 trừ 100' } as Item)).toBeNull(); // không bắt nhầm số dài hơn
  });

  it('mạch kiến thức lấy từ dữ liệu mạch kiến thức; gợi ý mạch theo câu đã chọn', async () => {
    for (const p of QPACK_SEED) for (const t of p.topics) expect(qpackTopicsFor(p.subject, p.grade), t).toContain(t);
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    const list = await ds.getItems(QPACK_SEED[0].itemIds);
    expect(qpackSuggestTopics(list)).toEqual(expect.arrayContaining(['Số thập phân']));
    expect(qpackSuggestTopics(list).length).toBeLessThanOrEqual(3);
  });
});

describe('Gói câu hỏi — chế độ demo', () => {
  const make = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });

  it('thầy/cô: danh sách gói mẫu, tạo gói từ câu ngân hàng, không xoá gói đang giao', async () => {
    const ds = make();
    await ds.signIn('thayquang', '123456');
    const svc = getQPackService(ds);
    const list = await svc.list({ subject: 'toan', grade: 5 });
    expect(list.map((p) => [p.id, p.assigned])).toEqual(expect.arrayContaining([['qp-toan5-stp', 1], ['qp-toan5-pt-hinh', 0]]));
    const p = await svc.save({ title: 'Ôn nhanh', subject: 'toan', grade: 5, topics: ['Số thập phân'], itemIds: ['it-toan5-doc-stp', 'it-toan5-cong-stp'] });
    expect(p.createdByName).toBe('Thầy Quang');
    await expect(svc.save({ title: 'Câu lạ', subject: 'toan', grade: 5, topics: ['Số thập phân'], itemIds: ['khong-co'] })).rejects.toThrow(/ngân hàng/);
    await expect(svc.remove('qp-toan5-stp')).rejects.toThrow(/đang được giao/);
    await svc.remove(p.id);
    expect((await svc.list()).some((x) => x.id === p.id)).toBe(false);
  });

  it('HS: làm hết rồi nộp; câu không kèm đáp án/lời giải; xem đáp án trước lần làm cuối; hết lượt', async () => {
    const ds = make();
    await ds.signIn('khang5a1', '123456');
    const svc = getQPackService(ds);
    const st = await svc.state('as-5a-qpack');
    expect([st.questions, st.attemptsLeft, st.canStart, st.canReveal, st.settings.timeLimitMin]).toEqual([10, 3, true, false, 15]);
    expect(st.topics).toEqual(['Số thập phân', 'Các phép tính với số thập phân']);

    const run = async (rightCount: number) => {
      const sess = await svc.start('as-5a-qpack');
      expect(sess.items.length).toBe(10);
      expect(sess.items.every((i) => !('key' in i) && !('explanation' in i))).toBe(true);
      expect(sess.items.some((i) => !!i.hint)).toBe(true); // bài mẫu cho xem gợi ý
      expect(sess.deadlineAt).not.toBeNull();
      const full = await ds.getItems(sess.items.map((i) => i.id));
      for (const it of full.slice(0, rightCount)) await svc.saveAnswer(sess.attemptId, it.id, { response: rightAnswer(it)!, ms: 2000 });
      const again = await svc.start('as-5a-qpack');
      expect(again.attemptId).toBe(sess.attemptId);
      return svc.submit(sess.attemptId);
    };
    const r1 = await run(5);
    expect([r1.score, r1.correct, r1.skipped, r1.attemptNo]).toEqual([5, 5, 5, 1]);
    expect(r1.canReveal).toBe(false);
    expect(r1.keys).toBeUndefined();
    const r2 = await run(8);
    expect(r2.canReveal).toBe(true); // còn 1 lượt
    expect(Object.keys(r2.keys ?? {}).length).toBe(10);
    expect(r2.explanations?.['it-toan5-doc-stp']).toMatch(/23,07/);
    expect((await svc.result(r1.attemptId)).canReveal).toBe(true); // xem lại lần 1 cũng thấy
    await run(10);
    const end = await svc.state('as-5a-qpack');
    expect([end.attemptsLeft, end.canStart, end.best?.score]).toEqual([0, false, 10]);
    await expect(svc.start('as-5a-qpack')).rejects.toThrow(/hết số lượt/);
    const info = await svc.taskInfo(['as-5a-qpack']);
    expect(info['as-5a-qpack']).toMatchObject({ questions: 10, attempts: 3, attemptsLeft: 0, best: 10 });
  });

  it('thầy/cô: báo cáo từng em, cho làm thêm; HS không xem bài bạn', async () => {
    const ds = make();
    await ds.signIn('thayquang', '123456');
    const svc = getQPackService(ds);
    const rep = await svc.report('as-5a-qpack');
    const ngan = rep.students.find((x) => x.studentId === 'u-ngan5a2')!;
    expect([ngan.attempts, ngan.attemptsLeft]).toEqual([2, 1]);
    expect(ngan.best).toBeGreaterThan(0);
    expect(rep.itemStats.length).toBe(10);
    expect(rep.itemStats.reduce((n, x) => n + x.done, 0)).toBeGreaterThan(0);
    await svc.grant('as-5a-qpack', 'u-ngan5a2', 2);
    expect((await svc.report('as-5a-qpack')).students.find((x) => x.studentId === 'u-ngan5a2')!.attemptsLeft).toBe(3);
    const rows = await svc.studentAttempts('as-5a-qpack', 'u-ngan5a2');
    expect((await svc.result(rows[0].attemptId)).keys).toBeDefined(); // thầy/cô luôn xem được đáp án

    await ds.signOut();
    await ds.signIn('khang5a1', '123456');
    await expect(svc.studentAttempts('as-5a-qpack', 'u-ngan5a2')).rejects.toThrow(/bạn khác/);
    await expect(svc.list()).rejects.toThrow(/thầy\/cô/);
  });

  it('trang Hôm nay: bài gói câu hỏi hiện như một nhiệm vụ', async () => {
    const ds = make();
    await ds.signIn('khang5a1', '123456');
    const me = (await ds.getCurrentUser())!;
    const tasks = await ds.getTodayTasks(me.id);
    const t = tasks.find((x) => x.kind === 'qpack');
    expect([t?.assignmentId, t?.targetId]).toEqual(['as-5a-qpack', 'qp-toan5-stp']);
    expect(t?.subtitle).toMatch(/10 câu · 15 phút/);
  });
});

describe('Gói câu hỏi — thầy/cô chấm tay (câu viết, sửa kết quả máy chấm)', () => {
  const mk = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
  const MANUAL = (t: string) => TEACHER_GRADED_TYPES.includes(t as Item['type']);
  const base = [
    { itemId: 'a', type: 'MCQ', answered: true, correct: false, fraction: 0, earned: 0, points: 5 },
    { itemId: 'w', type: 'OPEN_RESPONSE', answered: true, correct: false, fraction: 0, earned: 0, points: 5, pending: true },
  ] as const;

  it('applyItemGrades: làm tròn bội ¼, nhận xét, về máy chấm', () => {
    const g = applyItemGrades([...base], { w: { fraction: 0.7, comment: ' Ý đúng ' }, a: { fraction: 1 } }, MANUAL);
    expect([g.score, g.correct, g.wrong, g.pending]).toEqual([8.8, 1, 1, 0]);
    expect(g.items[1]).toMatchObject({ fraction: 0.75, earned: 3.75, manual: true, comment: 'Ý đúng' });
    const back = applyItemGrades(g.items, { w: { fraction: null }, a: { fraction: null } }, MANUAL);
    expect([back.score, back.pending, back.wrong]).toEqual([0, 1, 1]);
    expect(back.items.some((x) => x.manual || x.comment)).toBe(false);
  });

  it('demo: chấm câu viết → điểm mới, HS thấy nhận xét; hồ sơ học sinh có bài làm', async () => {
    const ds = mk();
    await ds.signIn('thayquang', '123456');
    const svc = getQPackService(ds);
    const rep = await svc.report('as-5a-dochieu');
    const phuc = rep.students.find((x) => x.studentId === 'u-phuc5a3')!;
    expect(phuc.pending).toBe(1);
    const [row] = await svc.studentAttempts('as-5a-dochieu', 'u-phuc5a3');
    expect(row.pending).toBe(1);
    const before = await svc.result(row.attemptId);
    expect(before.pending).toBe(1);
    await expect(svc.gradeItems(row.attemptId, { 'khong-co': { fraction: 1 } })).rejects.toThrow(/không thuộc bài làm/);
    const after = await svc.gradeItems(row.attemptId, { 'dh-tv5-lua-6': { fraction: 1, comment: 'Em viết rất ý nghĩa!' } });
    expect(after.pending ?? 0).toBe(0);
    expect(after.score).toBeGreaterThan(before.score);
    expect((await svc.report('as-5a-dochieu')).students.find((x) => x.studentId === 'u-phuc5a3')!.pending ?? 0).toBe(0);
    // Câu em bỏ trống, thầy/cô tính đúng: tỉ lệ đúng từng câu không vượt 100%.
    const skipped = after.items.find((x) => !x.answered && x.points > 0)!;
    await svc.gradeItems(row.attemptId, { [skipped.itemId]: { fraction: 1 } });
    expect((await svc.report('as-5a-dochieu')).itemStats.every((x) => x.correct <= x.done)).toBe(true);
    // Hồ sơ: gói đọc hiểu có trong "Bài làm & kết quả", có cờ bài đọc.
    const { getStudentResults } = await import('../results');
    const res = await getStudentResults(ds, 'u-phuc5a3');
    const dh = res.packs.find((x) => x.assignmentId === 'as-5a-dochieu')!;
    expect([dh.reading, dh.attempts, dh.best, dh.pending ?? 0]).toEqual([true, 1, 10, 0]); // câu viết + câu bỏ trống đã chấm trọn
    expect(Array.isArray(res.exams) && Array.isArray(res.onthi)).toBe(true);
    // HS xem lại: thấy nhận xét của thầy/cô.
    await ds.signOut();
    await ds.signIn('phuc5a3', '123456');
    const mine = await svc.result(row.attemptId);
    expect(mine.items.find((x) => x.itemId === 'dh-tv5-lua-6')?.comment).toBe('Em viết rất ý nghĩa!');
    await expect(svc.gradeItems(row.attemptId, { 'dh-tv5-lua-6': { fraction: 0 } })).rejects.toThrow(/thầy\/cô/);
    await expect(getStudentResults(ds, 'u-phuc5a3')).rejects.toThrow(/thầy\/cô/);
  });
});
