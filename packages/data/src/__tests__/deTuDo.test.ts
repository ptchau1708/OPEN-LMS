// Đề không theo ma trận: thêm câu, chia điểm, máy chọn nhanh (docs/DE_TU_TEP.md).
import { describe, expect, it } from 'vitest';
import type { Item } from '@openedu/contracts';
import { addToExam, freeExam, isFreeExam, itemLine, quickAvail, quickPick, spreadPoints, withSlots, type QuickCounts } from '../exam/freeExam';

const MUC = ['', 'nhan-biet', 'ket-noi', 'van-dung'];
const it_ = (id: string, type: string, muc: number, skill = 'T4.1', extra: Partial<Item> = {}) => ({ id, type, subject: 'toan', grade: 4, difficulty: MUC[muc], skills: [skill], tags: [], prompt: { text: `Câu ${id}` }, payload: type === 'MCQ' ? { options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }] } : {}, key: null, ...extra }) as unknown as Item;
const base = () => freeExam({ subject: 'toan', grade: 4, classId: 'c-4a', now: new Date('2026-12-31T08:07:00Z') });
const none = (): QuickCounts => ({ 1: { tn: 0, tl: 0 }, 2: { tn: 0, tl: 0 }, 3: { tn: 0, tl: 0 } });
const sum = (l: { points: number }[]) => l.reduce((a, s) => a + s.points, 0);

describe('đề tự chọn câu', () => {
  it('đề mới: rỗng, không ma trận, mở đề tròn 15 phút', () => {
    const e = base();
    expect(isFreeExam(e)).toBe(true);
    expect(e.matrixId).toBeUndefined();
    expect(e.openAt).toBe('2026-12-31T08:15:00.000Z');
    expect(isFreeExam({ ...e, matrixId: 'm1' })).toBe(false);
    expect(isFreeExam({ rows: [{ id: 'r1', label: 'Số học' }] })).toBe(false);
  });
  it('thêm câu: trắc nghiệm trước, tự luận sau; không thêm trùng; đề B = đề A; mã ô không trùng sau khi xoá rồi thêm', () => {
    let e = addToExam(base(), [it_('s1', 'SHORT_ANSWER', 2), it_('m1', 'MCQ', 1), it_('m1', 'MCQ', 1)]);
    expect(e.paper.A.map((s) => [s.no, s.itemId, s.qtype])).toEqual([[1, 'm1', 'tn'], [2, 's1', 'tl']]);
    e = withSlots(e, e.paper.A.filter((s) => s.itemId !== 's1'));
    e = addToExam(e, [it_('m2', 'MCQ', 1), it_('m1', 'MCQ', 1)]);
    expect(new Set(e.paper.A.map((s) => s.id)).size).toBe(e.paper.A.length);
    expect(e.paper.A.map((s) => s.itemId)).toEqual(['m1', 'm2']);
    expect(e.paper.B).toEqual(e.paper.A);
    expect(e.onlineVariants).toBe('A');
  });
  it.each([[3, 2, 10], [7, 3, 10], [12, 0, 6], [1, 0, 10], [40, 0, 10], [11, 4, 7.25]])('chia điểm %i TN + %i TL đủ %f, bội 0,25', (tn, tl, total) => {
    const e = addToExam(base(), [...Array.from({ length: tn }, (_, i) => it_(`m${i}`, 'MCQ', 1)), ...Array.from({ length: tl }, (_, i) => it_(`s${i}`, 'SHORT_ANSWER', 2))]);
    const s = spreadPoints(e.paper.A, total);
    expect(sum(s)).toBeCloseTo(total, 5);
    for (const x of s) { expect(x.points).toBeGreaterThanOrEqual(0.25); expect((x.points * 4) % 1).toBe(0); }
  });
  it('quá nhiều câu so với số điểm thì giữ nguyên điểm', () => {
    const e = addToExam(base(), Array.from({ length: 50 }, (_, i) => it_(`m${i}`, 'MCQ', 1)));
    expect(spreadPoints(e.paper.A, 10)).toBe(e.paper.A);
  });
});

describe('máy chọn nhanh', () => {
  const bank = [...Array.from({ length: 6 }, (_, i) => it_(`a${i}`, 'MCQ', 1, i < 4 ? 'T4.1' : 'T4.2')), it_('s', 'SHORT_ANSWER', 3, 'T4.2'), it_('lop3', 'MCQ', 1, 'T3', { grade: 3 }), it_('tv', 'MCQ', 1, 'V', { subject: 'tieng-viet' } as Partial<Item>)];
  it('đúng môn, lớp, mức; thiếu thì lấy hết số đang có', () => {
    expect(quickAvail(bank, base())[1].tn).toBe(6);
    const got = quickPick(bank, base(), { ...none(), 1: { tn: 9, tl: 0 }, 3: { tn: 0, tl: 1 } }, { seed: 1 });
    expect(got).toHaveLength(7);
    expect(new Set(got.map((x) => x.id)).size).toBe(7);
  });
  it('trải đều kĩ năng, ưu tiên câu lâu chưa dùng, bỏ câu đã có trong đề', () => {
    const two = quickPick(bank, base(), { ...none(), 1: { tn: 2, tl: 0 } }, { seed: 3 });
    expect(new Set(two.map((x) => x.skills![0])).size).toBe(2);
    const e = addToExam(base(), [bank[0]!]);
    expect(quickPick(bank, e, { ...none(), 1: { tn: 6, tl: 0 } }, { seed: 3 }).some((x) => x.id === 'a0')).toBe(false);
    expect(quickPick(bank, base(), { ...none(), 1: { tn: 1, tl: 0 } }, { seed: 3, recent: { a0: 2, a1: 1, a2: 1, a3: 1, a4: 1 } })[0]!.id).toBe('a5');
  });
  it('chỉ lấy nội dung đã chọn', () => {
    expect(quickPick(bank, base(), { ...none(), 1: { tn: 6, tl: 0 } }, { seed: 3 }, ['T4.2']).map((x) => x.id).sort()).toEqual(['a4', 'a5']);
  });
});

it('câu điền khuyết hiện cả phần có chỗ trống', () => {
  expect(itemLine({ type: 'FILL_IN_PASSAGE', prompt: { text: 'Viết số thích hợp:' }, payload: { passage: '4 tấn 25 kg = {{b1}} tấn' } } as unknown as Item)).toBe('Viết số thích hợp: 4 tấn 25 kg = …… tấn');
  expect(itemLine(it_('x', 'MCQ', 1))).toBe('Câu x');
});
