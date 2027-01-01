/** Bộ lọc khi chọn nội dung để giao (assignPick.ts). */
import { describe, expect, it } from 'vitest';
import { SKILLS, type SubjectId } from '@openedu/contracts';
import { pickFacets, pickList, pickMatches, semesterOf, sizeOf, weakTopics, type PickContext, type PickTarget } from '../assignPick';

const NOW = Date.parse('2027-01-20T05:00:00Z');
const t = (id: string, title: string, more: Partial<PickTarget> = {}): PickTarget => ({ id, title, subject: 'toan', grade: 5, topics: [], count: 12, mine: true, updatedAt: '2026-10-01T00:00:00Z', ...more });
const list = [
  t('a', 'Toán 5 HK1 – Số thập phân (bài 10) – Cơ bản', { topics: ['Số thập phân'], count: 8 }),
  t('b', 'Toán 5 HK2 – Tỉ số phần trăm (bài 36)', { topics: ['Tỉ số'], count: 24 }),
  t('c', 'Khoa học 5 HK2 – Vi khuẩn', { subject: 'khoa-hoc' as SubjectId, topics: ['Vi khuẩn'], mine: false }),
  t('d', 'Phân số', { grade: 4, topics: ['Phân số'], updatedAt: '2027-01-18T00:00:00Z' }),
  t('e', 'Trò chơi', { subject: undefined, grade: undefined, count: undefined }),
];
const ctx: PickContext = { given: new Map([['b', { at: '2027-01-10T01:00:00Z', times: 2 }]]), weak: new Map([['toan|Số thập phân', 0.41]]), hk: '2', now: NOW };
const ids = (x: { t: PickTarget }[]) => x.map((r) => r.t.id);

describe('lọc nội dung để giao', () => {
  it('đọc học kì trong tên bài', () => {
    expect(['Toán 5 HK2 – a', 'Ôn học kì I', 'Đề học kỳ II lớp 5', 'hk1', 'Ôn tập', 'HK10', 'Học kì Ia'].map(semesterOf)).toEqual(['2', '1', '2', '1', undefined, undefined, undefined]);
    expect([sizeOf(10), sizeOf(11), sizeOf(21), sizeOf()]).toEqual(['ngan', 'vua', 'dai', undefined]);
  });
  it('từng ô lọc và nhiều ô cùng lúc; bài không ghi khối thì hiện ở mọi khối', () => {
    const f = (x: Parameters<typeof pickMatches>[1]) => list.filter((y) => pickMatches(y, x, ctx)).map((y) => y.id);
    expect(f({ grade: 5 })).toEqual(['a', 'b', 'c', 'e']);
    expect(f({ grade: 5, subject: 'toan' })).toEqual(['a', 'b']);
    expect(f({ hk: '2' })).toEqual(['b', 'c']);
    expect(f({ given: 'chua', subject: 'toan' })).toEqual(['a', 'd']);
    expect(f({ given: 'roi' })).toEqual(['b']);
    expect(f({ who: 'chia-se' })).toEqual(['c']);
    expect(f({ size: 'dai' })).toEqual(['b']);
    expect(f({ topic: 'Phân số' })).toEqual(['d']);
    expect(f({ q: 'phan tram bai 36' })).toEqual(['b']);
    expect(f({ q: 'vi khuan', subject: 'toan' })).toEqual([]);
  });
  it('số bài ở mỗi ô tính theo các ô còn lại', () => {
    const x = pickFacets(list, { grade: 5, subject: 'toan' }, ctx);
    expect(x.subjects).toEqual([{ value: 'toan', n: 2 }, { value: 'khoa-hoc', n: 1 }]);
    expect(x.grades).toEqual([{ value: 4, n: 1 }, { value: 5, n: 2 }]);
    expect(x.topics.map((y) => y.value)).toEqual(['Số thập phân', 'Tỉ số']);
    expect(x.given).toEqual({ chua: 1, roi: 1 });
    expect(x.sizes.map((y) => y.value)).toEqual(['ngan', 'dai']);
    expect(pickFacets(list, { topic: 'Mạch lạ' }, ctx).topics.find((y) => y.value === 'Mạch lạ')).toEqual({ value: 'Mạch lạ', n: 0 });
  });
  it('gợi ý: phần lớp yếu đứng đầu, bài đã giao đứng cuối, có lí do', () => {
    const rows = pickList(list, {}, ctx);
    expect(ids(rows)).toEqual(['a', 'c', 'd', 'e', 'b']);
    expect(rows[0]!.reasons).toEqual([{ id: 'yeu', text: 'Lớp còn yếu “Số thập phân” (đạt 41%)' }]);
    expect(rows.at(-1)!.reasons.map((r) => r.text)).toEqual(['Đã giao 2 lần, gần nhất 10/1', 'Đúng học kì này']);
    expect(ids(pickList(list, {}, ctx, 'moi'))[0]).toBe('d');
    expect(ids(pickList(list, { subject: 'toan' }, ctx, 'ten'))).toEqual(['d', 'a', 'b']);
  });
  it('mạch yếu: đủ em mới tính, bài kiểm tra ghi đè bản đồ kiến thức', () => {
    const [x, y] = [SKILLS.find((s) => s.topic === 'Phân số')!, SKILLS.find((s) => s.topic !== 'Phân số' && s.subject === 'toan')!];
    const heat = { subject: 'toan' as const, skillSummary: { [x.code]: { counts: { vung: 0, 'dang-hoc': 2, 'can-on': 3, 'chua-hoc': 1 }, avgP: 0.4 }, [y.code]: { counts: { vung: 0, 'dang-hoc': 0, 'can-on': 1, 'chua-hoc': 9 }, avgP: 0.1 } } };
    expect([...weakTopics(heat)]).toEqual([['toan|Phân số', 0.4]]);
    expect(weakTopics(heat, [{ subject: 'toan', label: 'Phân số', n: 40, p: 0.8 }]).size).toBe(0);
    expect([...weakTopics(undefined, [{ subject: 'toan', label: 'Số đo', n: 30, p: 0.5 }, { subject: 'toan', label: 'Ít câu', n: 4, p: 0.1 }])]).toEqual([['toan|Số đo', 0.5]]);
  });
});
