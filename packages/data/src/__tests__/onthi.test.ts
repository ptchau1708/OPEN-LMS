import { describe, expect, it } from 'vitest';
import { defaultMinutes, defaultPassScore, type Item, type ScoreResult } from '@openedu/contracts';
import { isComplete, scoreItem } from '@openedu/activity-engine';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { assignProgress, buildCards, compareOnThi, getOnThiService, isTargeted, onThiPoints, rankRows, summarize, validateAssignment, validateSet } from '../onthi';
import type { OnThiSet } from '@openedu/contracts';
import { rightAnswer } from '../onthi/seed';
import { ONTHI_TOAN5_ITEMS, ONTHI_TV5_ITEMS, TOAN45_ITEMS } from '../seed';

const R = (graded: boolean, correct: boolean, score: number): ScoreResult => ({ graded, correct, score });

describe('Ôn thi — chấm điểm', () => {
  it('cả-hoặc-không; Đúng – Sai nhiều ý ở kiểu VioEdu tính lũy tiến', () => {
    expect(onThiPoints('tn', 'MATCHING', R(true, false, 0.75), 10)).toBe(0);
    expect(onThiPoints('tn', 'MATCHING', R(true, true, 1), 10)).toBe(10);
    expect(onThiPoints('vio', 'MCQ_MULTIPLE', R(true, false, 0.66), 1)).toBe(0);
    expect(onThiPoints('vio', 'TRUE_FALSE_MULTI', R(true, false, 0.65), 1)).toBe(0.65);
    expect(onThiPoints('tn', 'TRUE_FALSE_MULTI', R(true, false, 0.65), 10)).toBe(0);
    expect(onThiPoints('vio', 'MCQ', R(false, false, 0), 1)).toBe(0);
  });

  it('mức đạt và thời gian mặc định', () => {
    expect(defaultPassScore('tn', 30)).toBe(240);
    expect(defaultPassScore('vio', 30)).toBe(24);
    expect(defaultMinutes('tn', 30)).toBe(30);
    expect(defaultMinutes('vio', 30)).toBe(20);
    expect(defaultMinutes('vio', 3)).toBe(5);
  });

  it('summarize: câu đúng / sai / bỏ qua; câu làm dở tính là bỏ qua', () => {
    const items: Item[] = ONTHI_TOAN5_ITEMS.slice(0, 4);
    const [a, b, c, d] = items;
    const answers = {
      [a.id]: { response: rightAnswer(a), ms: 1000 },
      [b.id]: { response: { choice: 'a' }, ms: 2000 }, // sai (đúng là b)
      [d.id]: { response: { choices: [] }, ms: 500 }, // chọn nhiều nhưng chưa chọn gì → bỏ qua
    };
    void c;
    const s = summarize({ style: 'vio', points: 1, items, answers, score: scoreItem, isComplete });
    expect([s.score, s.maxScore, s.correct, s.wrong, s.skipped]).toEqual([1, 4, 1, 1, 2]);
    expect(s.items.map((x) => x.answered)).toEqual([true, true, false, false]);
  });

  it('mọi câu mẫu: câu trả lời đúng được trọn điểm', () => {
    for (const style of ['tn', 'vio'] as const) {
      const items = style === 'tn' ? ONTHI_TV5_ITEMS : ONTHI_TOAN5_ITEMS;
      const answers = Object.fromEntries(items.map((i) => [i.id, { response: rightAnswer(i), ms: 1 }]));
      const s = summarize({ style, points: style === 'tn' ? 10 : 1, items, answers, score: scoreItem, isComplete });
      expect(s.score, style).toBe(s.maxScore);
      expect(s.skipped, style).toBe(0);
    }
  });

  it('xếp hạng: điểm → thời gian → số câu sai; hạng bằng nhau khi trùng cả ba', () => {
    const base = { name: 'x', at: '2026-11-28T00:00:00Z' };
    const rows = rankRows([
      { ...base, studentId: 'a', score: 20, durationMs: 9000, wrong: 1 },
      { ...base, studentId: 'b', score: 20, durationMs: 8000, wrong: 3 },
      { ...base, studentId: 'c', score: 25, durationMs: 20000, wrong: 0 },
      { ...base, studentId: 'd', score: 20, durationMs: 8000, wrong: 3 },
      { ...base, studentId: 'e', score: 20, durationMs: 8000, wrong: 2 },
    ]);
    expect(rows.map((r) => `${r.studentId}${r.rank}`)).toEqual(['c1', 'e2', 'b3', 'd3', 'a5']);
    expect(compareOnThi({ score: 5, durationMs: 1, wrong: 0, at: 'a' }, { score: 5, durationMs: 1, wrong: 0, at: 'b' })).toBeLessThan(0);
  });

  it('khóa theo thứ tự: chỉ mở khi đạt bài liền trước cùng môn', () => {
    const mk = (id: string, position: number, lockOrder: boolean, subject: 'toan' | 'tieng-viet' = 'tieng-viet') => ({
      id, style: 'tn' as const, title: id, grade: 5 as const, subject, itemIds: ['x'], minutes: 5, points: 10, passScore: 8,
      lockOrder, position, showBoard: true, revealAnswers: true, status: 'published' as const,
    });
    const sets = [mk('b2', 2, true), mk('b1', 1, false), mk('t1', 1, true, 'toan')];
    const none = buildCards(sets, () => undefined, () => 0, () => undefined);
    expect(none.map((c) => `${c.setId}:${c.locked}`)).toEqual(['b1:false', 'b2:true', 't1:false']);
    expect(none.find((c) => c.setId === 'b2')?.lockedBy).toBe('b1');
    const passed = buildCards(sets, (id) => (id === 'b1' ? { attemptId: 'a', score: 10, durationMs: 1, wrong: 0, passed: true, at: '' } : undefined), () => 1, () => undefined);
    expect(passed.find((c) => c.setId === 'b2')?.locked).toBe(false);
  });

  it('validateSet', () => {
    const ok = { title: 'Bài 1', itemIds: ['a', 'b'], minutes: 5, points: 10, passScore: 16 };
    expect(validateSet(ok)).toBeNull();
    expect(validateSet({ ...ok, title: ' ' })).toMatch(/tên/);
    expect(validateSet({ ...ok, itemIds: ['a', 'a'] })).toMatch(/lặp/);
    expect(validateSet({ ...ok, passScore: 21 })).toMatch(/Mức đạt/);
    expect(validateSet({ ...ok, minutes: 0 })).toMatch(/phút/);
  });
});

describe('Ôn thi — chế độ demo', () => {
  const make = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });

  it('HS lớp 5A: thấy bài mẫu, bài 2 Tiếng Việt khóa; làm bài 1, nộp, đạt → mở bài 2; bảng xếp hạng', async () => {
    const ds = make();
    await ds.signIn('khang5a1', '123456');
    const svc = getOnThiService(ds);
    const cards = await svc.myCards('tn');
    expect(cards.map((c) => [c.title, c.locked])).toEqual([['Tiếng Việt 5 – Bài luyện 1', false], ['Tiếng Việt 5 – Bài luyện 2', true]]);
    expect(cards[0].maxScore).toBe(80);
    expect(cards[0].passScore).toBe(64);
    await expect(svc.start(cards[1].setId)).rejects.toThrow(/cần đạt bài/);

    const sess = await svc.start(cards[0].setId);
    expect(sess.items.length).toBe(8);
    expect(sess.items.every((i) => !('key' in i))).toBe(true);
    const full = await ds.getItems(sess.items.map((i) => i.id));
    for (const it of full) await svc.saveAnswer(sess.attemptId, it.id, { response: rightAnswer(it), ms: 3000 });
    const again = await svc.start(cards[0].setId);
    expect(again.attemptId).toBe(sess.attemptId);
    expect(Object.keys(again.answers).length).toBe(8);

    const res = await svc.submit(sess.attemptId);
    expect([res.score, res.maxScore, res.passed, res.correct, res.wrong, res.skipped, res.newBest]).toEqual([80, 80, true, 8, 0, 0, false]);
    expect(Object.keys(res.keys ?? {}).length).toBe(8);
    await expect(svc.saveAnswer(sess.attemptId, full[0].id, { response: null, ms: 0 })).rejects.toThrow(/đã nộp/);

    const after = await svc.myCards('tn');
    expect(after[1].locked).toBe(false);
    expect(after[0].best?.score).toBe(80);

    const board = await svc.board(cards[0].setId);
    expect(board.me?.rank).toBe(1);
    expect(board.rows.length).toBe(4);
    expect(board.rows[0].name).toBe('Minh Khang');
  });

  it('kiểu VioEdu: bỏ qua câu không tính sai; Đúng – Sai nhiều ý được điểm lũy tiến', async () => {
    const ds = make();
    await ds.signIn('khang5a1', '123456');
    const svc = getOnThiService(ds);
    const [card] = await svc.myCards('vio');
    const sess = await svc.start(card.setId);
    const tf = (await ds.getItems(sess.items.map((i) => i.id))).find((i) => i.type === 'TRUE_FALSE_MULTI')!;
    const truth = (tf.key as { truth: Record<string, boolean> }).truth;
    const ids = Object.keys(truth);
    await svc.saveAnswer(sess.attemptId, tf.id, { response: { picks: { ...truth, [ids[3]]: !truth[ids[3]] } }, ms: 9000 }); // đúng 3/4 ý
    const res = await svc.submit(sess.attemptId);
    expect(res.score).toBe(0.65);
    expect([res.correct, res.wrong, res.skipped]).toEqual([0, 1, sess.items.length - 1]);
  });

  it('thầy/cô: tạo bài luyện cho khối, kiểm tra hợp lệ, xem kết quả cả khối', async () => {
    const ds = make();
    await ds.signIn('thayquang', '123456');
    const svc = getOnThiService(ds);
    expect((await svc.listSets({ grade: 5 })).length).toBe(4);
    const items = ONTHI_TV5_ITEMS.slice(0, 3).map((i) => i.id);
    await expect(svc.saveSet({ style: 'tn', title: 'Lạ', grade: 5, subject: 'tieng-viet', itemIds: ['it-toan2-que-26-7'], minutes: 5, points: 10, passScore: 0, lockOrder: false, position: 3, showBoard: true, revealAnswers: true, status: 'published' }))
      .rejects.toThrow(/lớp 5/);
    const saved = await svc.saveSet({ style: 'tn', title: 'Bài luyện mới', grade: 5, subject: 'tieng-viet', itemIds: items, minutes: 5, points: 10, passScore: 24, lockOrder: false, position: 3, showBoard: false, revealAnswers: true, status: 'published' });
    expect(saved.createdByName).toBe('Thầy Quang');
    const rep = await svc.report('ot-set-tn-1');
    expect(rep.students.length).toBe(4);
    expect(rep.students.filter((s) => s.best).length).toBe(3);
    expect(rep.items.length).toBe(8);
    expect(rep.items.every((i) => i.tried <= 3)).toBe(true);

    await ds.signOut();
    await ds.signIn('ngan5a2', '123456');
    const hidden = await svc.board(saved.id);
    expect(hidden.hidden).toBe(true);
    const types = await svc.practiceTypes('vio');
    expect(types.find((t) => t.type === 'TRUE_FALSE_MULTI')?.count).toBe(2);
    const pr = await svc.practiceItems('tn', 'MATCHING');
    expect(pr.length).toBeGreaterThan(0);
    expect(pr.every((i) => i.type === 'MATCHING')).toBe(true);
  });

  it('chỉ học sinh mở được bài; HS khối khác không thấy bài khối 5', async () => {
    const ds = make();
    await ds.signIn('lan4a2', '123456');
    const svc = getOnThiService(ds);
    expect(await svc.myCards('tn')).toEqual([]);
    await expect(svc.start('ot-set-tn-1')).rejects.toThrow(/Không tìm thấy/);
    await ds.signOut();
    await ds.signIn('thayquang', '123456');
    await expect(svc.myCards('tn')).rejects.toThrow(/học sinh/);
  });
});

describe('Ôn thi — giao bài, vòng ôn liên tục', () => {
  const set = (id: string, pass: number): OnThiSet => ({
    id, style: 'tn', title: id, grade: 5, subject: 'tieng-viet', itemIds: ['a', 'b'], minutes: 5, points: 10, passScore: pass,
    lockOrder: false, position: 1, showBoard: true, revealAnswers: true, status: 'draft',
  });
  const best = (score: number) => ({ attemptId: 'x', score, durationMs: 1000, wrong: 0, passed: score >= 20, at: '2026-11-30T00:00:00Z' });
  const NOW = Date.parse('2026-11-30T12:00:00Z');
  const asg = { openAt: '2026-11-29T00:00:00Z', dueAt: '2026-12-02T00:00:00Z', maxAttempts: 2, unlock: 'pass' as const, latePolicy: 'allow' as const };

  it('vòng sau mở khi vòng trước đạt (pass) hoặc đã nộp (submit)', () => {
    const sets = [set('v1', 20), set('v2', 10)];
    const notPassed = (id: string) => (id === 'v1' ? { submitted: 1, best: { ...best(10), passed: false } } : { submitted: 0 });
    const p1 = assignProgress({ asg, sets, history: notPassed, now: NOW });
    expect(p1.rounds.map((r) => [r.done, r.open, r.attemptsLeft])).toEqual([[false, true, 1], [false, false, 2]]);
    expect([p1.done, p1.total, p1.state]).toEqual([0, 2, 'open']);
    const p2 = assignProgress({ asg: { ...asg, unlock: 'submit' }, sets, history: notPassed, now: NOW });
    expect(p2.rounds.map((r) => r.open)).toEqual([true, true]);
    const done = assignProgress({ asg, sets, history: () => ({ submitted: 1, best: best(20) }), now: NOW });
    expect([done.done, done.state]).toEqual([2, 'done']);
  });

  it('giới hạn lượt, lượt làm thêm, lần đang làm dở, chưa mở / quá hạn', () => {
    const sets = [set('v1', 20)];
    const used = () => ({ submitted: 2, best: { ...best(10), passed: false } });
    expect(assignProgress({ asg, sets, history: used, now: NOW }).rounds[0].open).toBe(false);
    expect(assignProgress({ asg, sets, history: used, extra: 1, now: NOW }).rounds[0].attemptsLeft).toBe(1);
    expect(assignProgress({ asg: { ...asg, maxAttempts: 0 }, sets, history: used, now: NOW }).rounds[0].attemptsLeft).toBeNull();
    const ip = () => ({ submitted: 2, inProgress: { attemptId: 'z', deadlineAt: '2026-11-30T12:05:00Z' } });
    expect(assignProgress({ asg, sets, history: ip, now: NOW }).rounds[0].open).toBe(true);
    const none = () => ({ submitted: 0 });
    expect(assignProgress({ asg: { ...asg, openAt: '2026-12-01T00:00:00Z' }, sets, history: none, now: NOW }).state).toBe('upcoming');
    const late = { ...asg, dueAt: '2026-11-30T00:00:00Z' };
    expect(assignProgress({ asg: late, sets, history: none, now: NOW }).state).toBe('late');
    const closed = assignProgress({ asg: { ...late, latePolicy: 'lock' }, sets, history: none, now: NOW });
    expect([closed.state, closed.rounds[0].open]).toEqual(['closed', false]);
    // Hạn riêng (gia hạn cho em vắng): mở lại bài đã khóa; bài không hạn thì bỏ qua hạn riêng.
    const ext = assignProgress({ asg: { ...late, latePolicy: 'lock' }, sets, history: none, dueExt: '2026-12-01T00:00:00Z', now: NOW });
    expect([ext.state, ext.rounds[0].open, ext.dueExt]).toEqual(['open', true, '2026-12-01T00:00:00Z']);
    expect(assignProgress({ asg, sets, history: none, now: NOW }).dueExt).toBeUndefined();
    expect(assignProgress({ asg: { ...asg, dueAt: null }, sets, history: none, dueExt: '2026-11-01T00:00:00Z', now: NOW }).state).toBe('open');
  });

  it('đối tượng giao và kiểm tra hợp lệ', () => {
    const t = { targets: [{ classId: 'c-5a', studentIds: [] }, { classId: 'c-5b', studentIds: ['s9'] }] };
    expect(isTargeted(t, 's1', 'c-5a')).toBe(true);
    expect(isTargeted(t, 's1', 'c-5b')).toBe(false);
    expect(isTargeted(t, 's9', 'c-5b')).toBe(true);
    const ok = { title: 'Ôn', setIds: ['a'], targets: [{ classId: 'c', studentIds: [] }], openAt: '2026-11-30T00:00:00Z', dueAt: null, maxAttempts: 0 };
    expect(validateAssignment(ok)).toBeNull();
    expect(validateAssignment({ ...ok, setIds: [] })).toMatch(/vòng 1/);
    expect(validateAssignment({ ...ok, setIds: ['a', 'a'] })).toMatch(/một vòng/);
    expect(validateAssignment({ ...ok, targets: [] })).toMatch(/lớp/);
    expect(validateAssignment({ ...ok, dueAt: '2026-11-29T00:00:00Z' })).toMatch(/Hạn nộp/);
    expect(validateAssignment({ ...ok, maxAttempts: 21 })).toMatch(/Số lần/);
  });

  const make = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });

  it('demo: bài giao mẫu, vòng 2 khóa tới khi đạt vòng 1, giao riêng từng em', async () => {
    const ds = make();
    await ds.signIn('khang5a1', '123456');
    const svc = getOnThiService(ds);
    const mine = await svc.myAssignments();
    expect(mine.map((m) => m.assignment.id).sort()).toEqual(['ot-asg-1', 'ot-asg-2']);
    const tn = mine.find((m) => m.assignment.id === 'ot-asg-1')!;
    expect(tn.rounds.map((r) => [r.open, r.attemptsLeft])).toEqual([[true, 3], [false, 3]]);
    await expect(svc.start('ot-set-tn-2', 'ot-asg-1')).rejects.toThrow(/vòng 1/);
    const sess = await svc.start('ot-set-tn-1', 'ot-asg-1');
    expect(sess.assignmentId).toBe('ot-asg-1');
    const full = await ds.getItems(sess.items.map((i) => i.id));
    for (const it of full) await svc.saveAnswer(sess.attemptId, it.id, { response: rightAnswer(it), ms: 2000 });
    const res = await svc.submit(sess.attemptId);
    expect([res.passed, res.assignmentId]).toEqual([true, 'ot-asg-1']);
    const after = (await svc.myAssignments()).find((m) => m.assignment.id === 'ot-asg-1')!;
    expect(after.rounds.map((r) => [r.done, r.open, r.attemptsLeft])).toEqual([[true, true, 2], [false, true, 3]]);
    expect(await svc.studentAttempts('ot-asg-1', 'u-khang5a1')).toHaveLength(1);
    await expect(svc.studentAttempts('ot-asg-1', 'u-ngan5a2')).rejects.toThrow(/bạn khác/);

    await ds.signOut();
    await ds.signIn('phuc5a3', '123456');
    expect((await svc.myAssignments()).map((m) => m.assignment.id)).toEqual(['ot-asg-1']); // không được giao bài VioEdu riêng
    await expect(svc.start('ot-set-vio-1', 'ot-asg-2')).rejects.toThrow(/Không tìm thấy bài được giao/);
    await ds.signOut();
    await ds.signIn('ngan5a2', '123456');
    const vio = (await svc.myAssignments()).find((m) => m.assignment.id === 'ot-asg-2')!;
    expect(vio.rounds.map((r) => [r.done, r.open, r.attemptsLeft])).toEqual([[true, true, null], [false, true, null]]); // chỉ cần nộp
  });

  it('demo: thầy/cô xem tiến độ, cho làm thêm, không xoá bài luyện đang dùng, chỉ giao lớp mình dạy', async () => {
    const ds = make();
    await ds.signIn('thayquang', '123456');
    const svc = getOnThiService(ds);
    const list = await svc.listAssignments({ grade: 5 });
    expect(list.map((a) => [a.id, a.students])).toEqual(expect.arrayContaining([['ot-asg-1', 4], ['ot-asg-2', 2]]));
    const rep = await svc.assignmentReport('ot-asg-1');
    expect(rep.students).toHaveLength(4);
    const ngan = rep.students.find((r) => r.studentId === 'u-ngan5a2')!;
    expect([ngan.rounds[0].done, ngan.rounds[1].open]).toEqual([true, true]);
    const phuc = rep.students.find((r) => r.studentId === 'u-phuc5a3')!;
    expect([phuc.rounds[0].done, phuc.rounds[0].attemptsLeft]).toEqual([false, 2]);
    await svc.grantAttempts('ot-asg-1', 'u-phuc5a3', 1);
    expect((await svc.assignmentReport('ot-asg-1')).students.find((r) => r.studentId === 'u-phuc5a3')!.rounds[0].attemptsLeft).toBe(3);
    expect(await svc.studentAttempts('ot-asg-1', 'u-phuc5a3')).toHaveLength(1);
    await expect(svc.deleteSet('ot-set-tn-1')).rejects.toThrow(/vòng của bài giao/);
    await expect(svc.saveAssignment({ title: 'Lớp 4', style: 'tn', grade: 4, setIds: ['ot-set-tn-1'], targets: [{ classId: 'c-4a', studentIds: [] }], openAt: new Date().toISOString(), dueAt: null, maxAttempts: 0, unlock: 'pass', latePolicy: 'allow', notifyParents: false }))
      .rejects.toThrow(/không cùng kiểu, cùng khối/);
    const mine = await svc.saveAssignment({ title: 'Ôn riêng', style: 'vio', grade: 5, setIds: ['ot-set-vio-2', 'ot-set-vio-1'], targets: [{ classId: 'c-5a', studentIds: ['u-phuc5a3'] }], openAt: new Date().toISOString(), dueAt: null, maxAttempts: 2, unlock: 'pass', latePolicy: 'allow', notifyParents: false });
    expect([mine.students, mine.completed]).toEqual([1, 0]);
    await svc.deleteAssignment(mine.id);
    expect((await svc.listAssignments()).some((a) => a.id === mine.id)).toBe(false);
  });

  it('demo: báo học sinh khi giao, báo phụ huynh khi giao và khi con nộp mỗi vòng', async () => {
    const box = new Map<string, string>();
    const g = globalThis as { localStorage?: unknown };
    const old = g.localStorage;
    g.localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    try {
      const ds = make();
      await ds.signIn('cothu', '123456');
      const svc = getOnThiService(ds);
      const items = TOAN45_ITEMS.filter((i) => i.grade === 4 && i.type === 'MCQ').slice(0, 2).map((i) => i.id);
      const st = await svc.saveSet({ style: 'vio', title: 'Toán 4 – Vòng 1', grade: 4, subject: 'toan', itemIds: items, minutes: 5, points: 1, passScore: 1, lockOrder: false, position: 1, showBoard: true, revealAnswers: true, status: 'draft' });
      const a = await svc.saveAssignment({ title: 'Ôn Toán 4', style: 'vio', grade: 4, setIds: [st.id], targets: [{ classId: 'c-4a', studentIds: ['u-lan4a2'] }], openAt: new Date().toISOString(), dueAt: null, maxAttempts: 0, unlock: 'submit', latePolicy: 'allow', notifyParents: true });
      const store = () => JSON.parse(box.get('oe.notify.demo.v1') ?? '{"items":{}}') as { items: Record<string, { kind: string; title: string }[]> };
      expect(store().items['u-lan4a2']?.map((n) => n.kind)).toEqual(['hs-bai-moi']);
      expect(store().items['u-phuhuynh4a']?.map((n) => n.title)).toEqual(['Con có bài ôn thi mới: Ôn Toán 4']);
      await ds.signOut();
      await ds.signIn('lan4a2', '123456');
      const sess = await svc.start(st.id, a.id);
      await svc.submit(sess.attemptId);
      expect(store().items['u-phuhuynh4a']?.at(-1)?.title).toMatch(/đã làm vòng 1: Ôn Toán 4/);
    } finally {
      g.localStorage = old;
    }
  });

  it('demo: gia hạn riêng mở lại bài đã khóa; nhắc em chưa xong (HS + phụ huynh), không nhắc lại trong 30 phút', async () => {
    const box = new Map<string, string>();
    const g = globalThis as { localStorage?: unknown };
    const old = g.localStorage;
    g.localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    try {
      const ds = make();
      await ds.signIn('cothu', '123456');
      const svc = getOnThiService(ds);
      const items = TOAN45_ITEMS.filter((i) => i.grade === 4 && i.type === 'MCQ').slice(0, 2).map((i) => i.id);
      const st = await svc.saveSet({ style: 'vio', title: 'Toán 4 – Vòng 1', grade: 4, subject: 'toan', itemIds: items, minutes: 5, points: 1, passScore: 1, lockOrder: false, position: 1, showBoard: true, revealAnswers: true, status: 'draft' });
      const now = Date.now();
      const a = await svc.saveAssignment({ title: 'Quá hạn', style: 'vio', grade: 4, setIds: [st.id], targets: [{ classId: 'c-4a', studentIds: ['u-lan4a2', 'u-vy4a6'] }], openAt: new Date(now - 3 * 86_400_000).toISOString(), dueAt: new Date(now - 86_400_000).toISOString(), maxAttempts: 1, unlock: 'submit', latePolicy: 'lock', notifyParents: true });
      const row = async (id: string) => (await svc.assignmentReport(a.id)).students.find((r) => r.studentId === id)!;
      expect((await row('u-lan4a2')).state).toBe('closed');
      await expect(svc.extendDue(a.id, ['u-lan4a2'], new Date(now - 5 * 86_400_000).toISOString())).rejects.toThrow(/sau thời điểm mở/);
      await expect(svc.extendDue(a.id, ['u-khong-co'], new Date(now + 86_400_000).toISOString())).rejects.toThrow(/không thuộc bài giao/);
      expect(await svc.extendDue(a.id, ['u-lan4a2'], new Date(now + 2 * 86_400_000).toISOString())).toBe(1);
      const lan = await row('u-lan4a2');
      expect([lan.state, !!lan.dueExt]).toEqual(['open', true]);
      expect((await row('u-vy4a6')).state).toBe('closed');

      expect(await svc.remind(a.id)).toEqual({ sent: 1, skipped: 1 }); // Vy bị khóa → không nhắc
      expect(await svc.remind(a.id)).toEqual({ sent: 0, skipped: 2 });
      expect((await row('u-lan4a2')).remindedAt).toBeTruthy();
      const store = () => JSON.parse(box.get('oe.notify.demo.v1') ?? '{"items":{}}') as { items: Record<string, { kind: string; title: string }[]> };
      expect(store().items['u-lan4a2']?.filter((n) => n.kind === 'hs-han-bai').map((n) => n.title)).toEqual(['Thầy/cô nhắc: Quá hạn']);
      expect(store().items['u-phuhuynh4a']?.some((n) => n.kind === 'ph-han-bai' && /Ngọc Lan chưa xong bài ôn thi/.test(n.title))).toBe(true);

      await ds.signOut();
      await ds.signIn('lan4a2', '123456');
      const mine = (await svc.myAssignments()).find((m) => m.assignment.id === a.id)!;
      expect([mine.state, Date.parse(mine.assignment.dueAt!) > now]).toEqual(['open', true]);
      await expect(svc.start(st.id, a.id)).resolves.toBeTruthy();
      await expect(svc.remind(a.id)).rejects.toThrow();

      await ds.signOut();
      await ds.signIn('cothu', '123456');
      await svc.extendDue(a.id, ['u-lan4a2'], null);
      expect((await row('u-lan4a2')).dueExt).toBeUndefined();
    } finally {
      g.localStorage = old;
    }
  });
});
