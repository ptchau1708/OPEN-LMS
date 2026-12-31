/** Chế độ phòng thi: đếm lần rời bài, sổ ghi trong máy em, câu chữ, bản demo. docs/PHONG_THI.md */
import { describe, expect, it } from 'vitest';
import { GUARD_BREAK_MS, GUARD_OFF, GUARD_ON, QPACK_DEFAULT_SETTINGS, countGuard, readGuard, type Exam, type GuardEvent } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { DEMO_EXAM_ID, getExamService } from '../exam';
import { BOOK_PREFIX, GuardBook, LeaveWatch, MAX_GUARD_EVENTS, REOPEN_MS, awayText, getGuardService, guardLines, guardMissed, guardSettingsText, reopen, type GuardSignal, type LeaveChange } from '../guard';
import { getQPackService } from '../qpack';
import { MemoryStorage } from '../storage';

const HERE: GuardSignal = { visible: true, focused: true };
const HIDDEN: GuardSignal = { visible: false, focused: false };
const BLUR: GuardSignal = { visible: true, focused: false };
const T0 = Date.parse('2026-12-31T01:00:00Z');

/** Chạy một chuỗi [giây, trạng thái]; giữa hai mốc báo mỗi nửa giây như trang thật. `asleep`: hẹn giờ của trang bị ngủ. */
function play(steps: [number, GuardSignal][], opts: { blurMs?: number; asleep?: boolean; until?: number } = {}) {
  let n = 0;
  const w = new LeaveWatch({ newId: () => `cid-${++n}`, blurMs: opts.blurMs });
  const seen: LeaveChange[] = [];
  steps.forEach(([at, sig], i) => {
    seen.push(...w.update(T0 + at * 1000, sig));
    const next = steps[i + 1]?.[0] ?? opts.until ?? at + 5;
    if (!opts.asleep) for (let t = at + 0.5; t < next; t += 0.5) seen.push(...w.update(T0 + t * 1000, sig));
  });
  const done = seen.filter((c) => c.type === 'end').map((c) => c.event);
  return { w, seen, done };
}

describe('Đếm lần rời bài', () => {
  it('mở tab khác 12 giây: một lần, đúng 12 giây', () => {
    const { seen, done } = play([[0, HERE], [10, HIDDEN], [22, HERE]]);
    expect(seen.map((c) => c.type)).toEqual(['start', 'back', 'end']);
    expect(done).toEqual([{ cid: 'cid-1', kind: 'hidden', at: new Date(T0 + 10_000).toISOString(), awayMs: 12_000 }]);
    expect(new Set(seen.map((c) => c.event.cid)).size).toBe(1);
  });
  it('bấm nhầm rồi quay lại ngay: không tính', () => {
    expect(play([[0, HERE], [10, HIDDEN], [11, HERE]]).seen).toEqual([]);
    expect(play([[0, HERE], [10, BLUR], [12, HERE]]).seen).toEqual([]);
  });
  it('màn hình chớp ẩn hiện vài lượt (khoá máy, xoay máy, đổi ứng dụng): vẫn là một lần', () => {
    const { done } = play([[0, HERE], [10, HIDDEN], [15, HERE], [16, HIDDEN], [20, HERE], [21, BLUR], [30, HERE]]);
    expect(done).toHaveLength(1);
    expect(done[0]!.awayMs).toBe(20_000);
  });
  it('quay lại làm bài rồi rời tiếp: hai lần', () => {
    expect(play([[0, HERE], [10, HIDDEN], [15, HERE], [40, HIDDEN], [50, HERE]]).done.map((e) => e.awayMs)).toEqual([5_000, 10_000]);
  });
  it('hẹn giờ của trang bị ngủ lúc rời: vẫn đủ hai lần, đúng thời gian', () => {
    const { w, done } = play([[0, HERE], [10, HIDDEN], [70, HERE], [100, HIDDEN], [160, HERE], [170, HERE]], { asleep: true });
    expect(done.map((e) => e.awayMs)).toEqual([60_000, 60_000]);
    expect(w.open).toBeNull();
  });
  it('bấm sang cửa sổ khác mà bài vẫn hiện: ghi là `blur`; máy cảm ứng kéo thanh thông báo 6 giây thì không tính', () => {
    expect(play([[0, HERE], [10, BLUR], [18, HERE]]).done.map((e) => e.kind)).toEqual(['blur']);
    expect(play([[0, HERE], [10, BLUR], [16, HERE]], { blurMs: 10_000 }).seen).toEqual([]);
  });
  it('mất tiêu điểm trước rồi mới ẩn: ghi là mở tab, ứng dụng khác', () => {
    expect(play([[0, HERE], [10, BLUR], [10.5, HIDDEN], [30, HERE]]).done.map((e) => e.kind)).toEqual(['hidden']);
  });
  it('mở máy ảnh, chọn tệp, hộp xin micro: không phải rời bài, dù lâu', () => {
    const { done } = play([[0, HERE], [10, { ...HIDDEN, held: true }], [100, HERE]]);
    expect(done.map((e) => e.kind)).toEqual(['picker']);
    expect(countGuard(done)).toMatchObject({ leaves: 0, pickerMs: 90_000 });
  });
  it('tải lại trang: vào lại ngay không tính; đã rời đủ lâu thì chốt đúng một lần', () => {
    const base = { cid: 'c', since: T0, sure: false, kind: 'hidden' as const, hiddenSince: T0 };
    expect(reopen(null, T0)).toBeNull();
    expect(reopen(base, T0 + REOPEN_MS - 1)).toBeNull();
    expect(reopen(base, T0 + REOPEN_MS)).toMatchObject({ kind: 'left', awayMs: REOPEN_MS });
    // Mạng chậm: trang bắt đầu tải lại sau 1 giây, 40 giây sau bài mới hiện.
    expect(reopen(base, T0 + 40_000, T0 + 1_000)).toBeNull();
    expect(reopen({ ...base, sure: true }, T0 + 30_000)).toMatchObject({ kind: 'hidden', awayMs: 30_000 });
    expect(reopen({ ...base, sure: true, backAt: T0 + 5_000 }, T0 + 30_000)).toMatchObject({ awayMs: 5_000 });
    expect(reopen({ ...base, kind: 'picker' }, T0 + 60_000)).toMatchObject({ kind: 'picker' });
    // Đồng hồ máy bị chỉnh lùi.
    expect(reopen(base, T0 - 1)).toBeNull();
  });
  it('đóng bài giữa chừng: mở lần `left`; đang rời sẵn thì giữ lần đang mở', () => {
    const a = new LeaveWatch({ newId: () => 'x' });
    expect(a.close(T0, 'it-1')).toMatchObject({ kind: 'left', since: T0, itemId: 'it-1' });
    const b = new LeaveWatch({ newId: () => 'y' });
    b.update(T0, HIDDEN);
    expect(b.close(T0 + 5_000)).toMatchObject({ cid: 'y', kind: 'hidden', since: T0 });
  });
});

const ev = (cid: string, kind: GuardEvent['kind'], awayMs?: number): GuardEvent => ({ cid, kind, at: new Date(T0).toISOString(), ...(awayMs !== undefined ? { awayMs } : {}) });

describe('Sổ ghi trong máy em', () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  };
  it('tải lại trang không mất, mất mạng thì gửi lại sau, gửi rồi không gửi nữa', async () => {
    const s = store();
    const a = new GuardBook('u.exam.x', s);
    a.put(ev('c1', 'hidden'));
    expect(await a.flush(async () => { throw new Error('mất mạng'); })).toBe(false);
    const b = new GuardBook('u.exam.x', s);
    expect(b.events).toHaveLength(1);
    expect(b.waiting).toBe(1);
    const sent: GuardEvent[][] = [];
    expect(await b.flush(async (l) => { sent.push(l); })).toBe(true);
    expect(await b.flush(async (l) => { sent.push(l); })).toBe(true);
    expect(sent).toEqual([[ev('c1', 'hidden')]]);
  });
  it('cùng một mã chỉ là một lần; thời gian chỉ dài thêm, không rút ngắn', () => {
    const a = new GuardBook('k', store());
    a.put(ev('c1', 'hidden'));
    a.put(ev('c1', 'hidden', 9_000));
    a.put(ev('c1', 'hidden', 2_000));
    expect(a.events).toEqual([ev('c1', 'hidden', 9_000)]);
  });
  it('sự kiện đổi trong lúc đang gửi thì lần sau gửi tiếp', async () => {
    const a = new GuardBook('k', store());
    a.put(ev('c1', 'hidden'));
    await a.flush(async () => { a.put(ev('c1', 'hidden', 7_000)); });
    expect(a.waiting).toBe(1);
  });
  it('lấy lại từ máy chủ (đổi máy) mà không gửi ngược lên', () => {
    const a = new GuardBook('k', store());
    a.known([ev('s1', 'hidden', 5_000), ev('s2', 'blur', 4_000)]);
    expect(countGuard(a.events).leaves).toBe(2);
    expect(a.waiting).toBe(0);
  });
  it('có trần số sự kiện, bỏ sổ cũ quá 30 ngày, máy chặn lưu trữ vẫn chạy', () => {
    const s = store();
    s.setItem(`${BOOK_PREFIX}cu`, JSON.stringify({ at: Date.now() - 31 * 86_400_000 }));
    s.setItem('khac', 'x');
    const a = new GuardBook('k', s);
    expect(s.getItem(`${BOOK_PREFIX}cu`)).toBeNull();
    expect(s.getItem('khac')).toBe('x');
    for (let i = 0; i < MAX_GUARD_EVENTS + 5; i++) a.put(ev(`c${i}`, 'copy'));
    expect(a.events).toHaveLength(MAX_GUARD_EVENTS);
    const b = new GuardBook('k', null);
    b.put(ev('c1', 'hidden', 3_000));
    expect(b.events).toHaveLength(1);
  });
});

describe('Câu chữ cho thầy/cô', () => {
  it('thời gian, tóm tắt', () => {
    expect([0, 12_000, 65_000, 120_000, 7_800_000].map(awayText)).toEqual(['0 giây', '12 giây', '1 phút 5 giây', '2 phút', '2 giờ 10 phút']);
    expect(guardLines([ev('a', 'hidden', 12_000), ev('b', 'left'), ev('c', 'picker', 30_000), ev('d', 'fullscreen-exit'), ev('e', 'copy')])).toEqual([
      'Rời bài 2 lần, tổng 12 giây (có lần chưa quay lại)', 'Thoát toàn màn hình 1 lần', 'Thử chép, dán 1 lần (máy đã chặn)',
    ]);
    expect(guardLines([ev('c', 'picker', 30_000)])).toEqual([]);
  });
  it('bài không tính giờ: nghỉ trên 30 phút không phải rời bài', () => {
    const l = [ev('a', 'left', GUARD_BREAK_MS + 1), ev('b', 'hidden', 10_000)];
    expect(countGuard(l, GUARD_BREAK_MS)).toMatchObject({ leaves: 1, breaks: 1, awayMs: 10_000 });
    expect(countGuard(l).leaves).toBe(2);
    expect(guardLines(l, GUARD_BREAK_MS)).toContain('Nghỉ rồi làm tiếp 1 lần');
  });
  it('đọc cấu hình lưu', () => {
    expect(readGuard(null)).toBeNull();
    expect(readGuard('x')).toBeNull();
    expect(readGuard({ on: true, maxLeaves: 'a' })).toEqual({ on: true, maxLeaves: 0, listen: true });
    expect(readGuard({ on: 1, maxLeaves: 999, listen: false })).toEqual({ on: false, maxLeaves: 50, listen: false });
    expect(guardSettingsText(GUARD_OFF)).toBe('');
    expect(guardSettingsText({ on: true, maxLeaves: 3, listen: false })).toBe('Phòng thi: rời bài quá 3 lần thì thu bài, không nghe đọc đề');
    expect([guardMissed(GUARD_ON, undefined), guardMissed(GUARD_ON, GUARD_ON), guardMissed(GUARD_OFF, undefined)]).toEqual([true, false, false]);
  });
});

describe('Bản demo', { timeout: 30_000 }, () => {
  const make = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
  const guardExam = async (ds: DemoDataSource) => {
    await ds.signIn('cothu', '123456');
    const e = (await getExamService(ds).getExam(DEMO_EXAM_ID)) as Exam;
    return getExamService(ds).saveExam({ ...e, guard: { on: true, maxLeaves: 3, listen: true } });
  };
  it('đề cũ không tự bật; bật rồi thì em rời bài được ghi, thầy/cô xem được, em không xoá hay rút ngắn được', async () => {
    const ds = make();
    const g = getGuardService(ds);
    const ref = { work: 'exam' as const, id: DEMO_EXAM_ID };
    await ds.signIn('lan4a2', '123456');
    expect((await g.state(ref)).settings).toBeNull();
    expect((await guardExam(ds)).guard).toEqual({ on: true, maxLeaves: 3, listen: true });

    const lan = await ds.signIn('lan4a2', '123456');
    const run = await getExamService(ds).startExam(DEMO_EXAM_ID, 'tab-aaaaaaaa');
    const opts = { attemptId: run.attemptId };
    expect((await g.state(ref, opts)).settings).toMatchObject({ on: true, maxLeaves: 3 });
    await g.log(ref, [ev('cid-aaaaaaaa', 'hidden')], opts);
    await g.log(ref, [ev('cid-aaaaaaaa', 'hidden', 8_000)], opts);
    await g.log(ref, [ev('cid-aaaaaaaa', 'picker', 1_000)], opts);
    await g.log(ref, [], opts);
    // Tải lại trang: vẫn còn một lần 8 giây.
    expect((await g.state(ref, opts)).events).toEqual([ev('cid-aaaaaaaa', 'hidden', 8_000)]);
    await expect(g.report(ref)).rejects.toThrow('Chỉ thầy/cô xem được');
    await expect(g.log(ref, [ev('cid-bbbbbbbb', 'hidden')], { attemptId: 'bai-cua-ban' })).rejects.toThrow('Không tìm thấy');

    await ds.signIn('cothu', '123456');
    const rep = await g.report(ref);
    expect(rep[lan.id]).toEqual([{ ...ev('cid-aaaaaaaa', 'hidden', 8_000), attemptId: run.attemptId, part: 1 }]);
  });
  it('đang làm bài bật chế độ này: gợi ý AI tắt ở mọi nơi; làm xong thì mở lại', async () => {
    const ds = make();
    const g = getGuardService(ds);
    await ds.signIn('cothu', '123456');
    const lesson = (await ds.listLessons({})).find((l) => l.status === 'published')!;
    const cls = (await ds.listClasses())[0]!;
    const kid = (await ds.listStudents(cls.id)).find((s) => s.username)!;
    const base = { classId: cls.id, studentIds: [] as string[], assignedBy: 'x', openAt: new Date(Date.now() - 60_000).toISOString(), targetId: lesson.id, targetType: 'lesson' as const, status: 'open' as const };
    const a = await ds.createAssignment({ ...base, title: 'Bài phòng thi', guard: GUARD_ON } as never);
    expect(a.guard).toEqual(GUARD_ON);
    const item = (await ds.listItems({})).find((i) => i.type === 'MCQ')!;
    const ask = () => ds.getHint({ userId: kid.id, item, response: { choice: 'x' } as never, attempt: 1 });
    await ds.signIn(kid.username!, '123456');
    const ref = { work: 'asg' as const, id: a.id };
    await expect(ask()).resolves.toBeTruthy();
    await g.state(ref, { enter: true });
    await expect(ask()).rejects.toThrow();
    await g.log(ref, [], { done: true });
    await expect(ask()).resolves.toBeTruthy();
    expect((await g.state(ref)).done).toBe(true);
  });
  it('gói câu hỏi bật chế độ này thì không có gợi ý, kể cả khi cài đặt cho gợi ý', async () => {
    const ds = make();
    await ds.signIn('thayquang', '123456');
    const cls = (await ds.listClasses('u-thayquang'))[0] ?? (await ds.listClasses())[0]!;
    const pack = (await getQPackService(ds).list())[0]!;
    const a = await ds.createAssignment({ classId: cls.id, studentIds: [], assignedBy: 'x', title: 'Gói', targetType: 'qpack', targetId: pack.id, openAt: new Date(Date.now() - 60_000).toISOString(), qpack: { ...QPACK_DEFAULT_SETTINGS, showHints: true }, guard: GUARD_ON } as never);
    const kid = (await ds.listStudents(cls.id)).find((s) => s.username)!;
    await ds.signIn(kid.username!, '123456');
    const s = await getQPackService(ds).start(a.id);
    expect(s.items.length).toBeGreaterThan(0);
    expect(s.items.every((i) => !i.hint)).toBe(true);
  });
});
