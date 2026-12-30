import { beforeEach, describe, expect, it } from 'vitest';
import { dropRollCall, type DropRound, type DropWho } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { demoNotify } from '../notify/demo';
import { getNotify } from '../notify/source';
import { staffToTell } from '../notify/tell';
import { DemoDropSource } from '../nopbai/demo';
import { MemoryStorage } from '../storage';

const now = Date.parse('2026-12-30T03:00:00Z');
const iso = (h: number) => new Date(now + h * 3_600_000).toISOString();
const kids = ['An', 'Bình', 'Chi', 'Dũng'].map((name, i) => ({ id: `k${i + 1}`, name }));
const round = (no: number, open: number, close: number | null, studentIds: string[] = []): DropRound => ({ id: `r${no}`, no, name: '', studentIds, opensAt: iso(open), closesAt: close === null ? null : iso(close), sent: 0 });
const w = (id: string, roundId: string | null, h: number): DropWho => ({ id, name: kids.find((k) => k.id === id)?.name ?? 'Em cũ', roundId, at: iso(h) });

describe('điểm danh nộp bài của một hộp', () => {
  it('chưa mở đợt nào, hoặc mới hẹn giờ: chưa có gì để xem', () => {
    expect(dropRollCall({ rounds: [] }, [], kids, now)).toBeNull();
    expect(dropRollCall({ rounds: [round(1, 2, 5)] }, [], kids, now)).toBeNull();
  });
  it('một đợt: ai đã nộp, ai chưa; em đã rời lớp vẫn nằm ở phần đã nộp', () => {
    const c = dropRollCall({ rounds: [round(1, -5, 5)] }, [w('k3', 'r1', -1), w('k9', 'r1', -2)], kids, now)!;
    expect(c.sent.map((x) => x.id)).toEqual(['k3', 'k9']);
    expect(c.missing.map((x) => x.name)).toEqual(['An', 'Bình', 'Dũng']);
    expect(c.earlier).toEqual([]);
    expect(c.total).toBe(4);
  });
  it('mở lại cho cả lớp: em nộp đợt trước tách riêng, không bị coi là chưa nộp', () => {
    const c = dropRollCall({ rounds: [round(2, -1, null), round(1, -50, -20)] }, [w('k1', 'r2', -0.5), w('k2', 'r1', -30)], kids, now)!;
    expect(c.round.no).toBe(2);
    expect(c.sent.map((x) => x.id)).toEqual(['k1']);
    expect(c.earlier.map((x) => x.id)).toEqual(['k2']);
    expect(c.missing.map((x) => x.id)).toEqual(['k3', 'k4']);
  });
  it('đợt chỉ mở cho vài em thì chỉ tính các em đó', () => {
    const c = dropRollCall({ rounds: [round(2, -1, null, ['k3', 'k4']), round(1, -50, -20)] }, [w('k4', 'r2', -0.5), w('k1', 'r1', -30)], kids, now)!;
    expect([c.total, c.sent.length, c.earlier.length, c.missing.map((x) => x.id)]).toEqual([2, 1, 0, ['k3']]);
  });
  it('đợt sau mới hẹn giờ: vẫn xem đợt đã mở gần nhất', () => {
    expect(dropRollCall({ rounds: [round(2, 3, 9), round(1, -50, -20)] }, [w('k1', 'r1', -30)], kids, now)!.sent).toHaveLength(1);
  });
});

describe('báo cho ai', () => {
  const c = { teacherId: 'chu-nhiem', coTeacherIds: ['tieng-anh'] };
  it('người giao dạy lớp thì chỉ báo người giao', () => { expect(staffToTell(c, 'tieng-anh')).toEqual(['tieng-anh']); });
  it('quản trị giao hộ: báo thầy cô của lớp và quản trị', () => { expect(staffToTell(c, 'quan-tri')).toEqual(['chu-nhiem', 'tieng-anh', 'quan-tri']); });
  it('không rõ người giao: báo thầy cô của lớp', () => { expect(staffToTell(c, null)).toEqual(['chu-nhiem', 'tieng-anh']); });
});

describe('bài mới trong chuông (bản dùng thử)', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
  });
  const boot = async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage() });
    const login = async (id: string) => { await ds.signIn(id, '123456'); return (await ds.getCurrentUser())!; };
    return { ds, login, news: async () => (await getNotify(ds).list()).news! };
  };

  it('em nộp vào hộp: thầy cô thấy đúng hộp, đúng số; xem rồi thì hết', async () => {
    const { ds, login, news } = await boot();
    const gv = await login('cothu');
    const cls = (await ds.listClasses()).find((c) => c.teacherId === gv.id)!;
    for (const x of await news()) demoNotify.read(gv.id, x.ids);
    const src = new DemoDropSource(ds);
    const box = (await src.list(cls.id, false)).boxes.find((b) => b.id.startsWith('hop-tranh'))!;
    expect(box.who!.map((x) => x.id)).toHaveLength(box.sent);
    const free = cls.studentIds.find((id) => !box.who!.some((x) => x.id === id))!;
    const hs = (await ds.listStudents(cls.id)).find((p) => p.id === free)!;
    await login(hs.username!);
    const send = () => src.send({ boxId: box.id, files: [{ kind: 'anh', name: 'a.jpg', mime: 'image/jpeg', blob: new Blob(['x']) }], note: '' });
    await send(); await send();
    expect((await getNotify(ds).list()).news).toEqual([]);
    await login('cothu');
    const n = await news();
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ kind: 'gv-hop-nop', ref: box.id, classId: cls.id, n: 2, link: `/nop-bai/${box.id}` });
    expect((await getNotify(ds).list()).items[0]).toMatchObject({ title: `2 bài mới trong hộp: ${box.title}`, body: `${hs.name} vừa nộp bài.` });
    const after = (await src.get(box.id)).who!;
    expect(after[0]).toMatchObject({ id: hs.id });
    expect(after[0]!.at >= n[0]!.since || Math.abs(Date.parse(after[0]!.at) - Date.parse(n[0]!.since)) < 1000).toBe(true);
    await getNotify(ds).read(n[0]!.ids);
    expect(await news()).toEqual([]);
  });

  it('bài giảng: trả lời đủ câu mới báo, mỗi em một lần; rút bài thì thôi', async () => {
    const { ds, login, news } = await boot();
    const gv = await login('cothu');
    const cls = (await ds.listClasses()).find((c) => c.teacherId === gv.id)!;
    const lesson = (await ds.listLessons({})).map((l) => ({ l, ids: [...new Set(l.slides.map((s) => s.itemId).filter((x): x is string => !!x))] })).find((x) => x.ids.length >= 2 && !x.l.slides.some((s) => s.video?.questions?.length))!;
    const a = await ds.createAssignment({ targetType: 'lesson', targetId: lesson.l.id, title: 'Bài thử báo', classId: cls.id, studentIds: [], openAt: '', createdBy: gv.id } as never);
    const hs = (await ds.listStudents(cls.id))[0]!;
    await login(hs.username!);
    const mine = async () => { await login('cothu'); const r = (await news()).find((x) => x.ref === a.id)?.n ?? 0; await login(hs.username!); return r; };
    const say = (id: string) => ds.recordEvent({ userId: hs.id, verb: 'answered', objectType: 'item', objectId: id, lessonId: lesson.l.id, assignmentId: a.id, result: { correct: true, score: 1 } });
    for (const id of lesson.ids.slice(1)) await say(id);
    expect(await mine()).toBe(0);
    await say(lesson.ids[0]!);
    await say(lesson.ids[0]!);
    expect(await mine()).toBe(1);
    await ds.withdrawAssignment(a.id, true);
    expect(await mine()).toBe(0);
  });
});
