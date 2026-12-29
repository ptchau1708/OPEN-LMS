/** Xuất Word rồi đọc lại phải ra đúng câu cũ (đủ các dạng), đúng gói, đúng bài đọc. */
import { describe, expect, it } from 'vitest';
import type { Item, Passage } from '@openedu/contracts';
import { bodyLines, buildItemsDocx, docxToText, DOCHIEU_TEMPLATE_LINES, itemToLines, parseQuestionText, WORD_TEMPLATE_EXAMPLES, type DraftItem, type WordSection } from '../import';
import { SEED_ITEMS } from '../seed';

const read = (sections: WordSection[]): DraftItem[] => parseQuestionText(docxToText(buildItemsDocx(sections).bytes).text, { grade: 1, subject: 'khac' }, 'docx').drafts;
const flat = (s?: string) => (s ?? '').normalize('NFC').split('\n').map((x) => x.replace(/[\u00a0\s]+/g, ' ').trim()).filter(Boolean).join(' ');
/** Phần so được: mọi thứ trừ id, ảnh, âm thanh, số sao. */
const key = (i: Item) => ({
  type: i.type, grade: i.grade, subject: i.subject, prompt: flat(i.prompt.text), lang: i.prompt.lang ?? 'vi-VN',
  body: bodyLines(i).map(flat), hint: flat(i.hint), expl: flat(i.explanation), diff: i.difficulty ?? '', skills: [...(i.skills ?? [])].sort(),
  tags: (i.tags ?? []).filter((t) => /^(hk:[12]|kn:)/.test(t)).sort(),
});
const base = { grade: 5, subject: 'toan', stars: 1 } as const;
let seq = 0;
const item = (x: object): Item => ({ ...base, id: `x${++seq}`, ...x }) as unknown as Item;

describe('xuất câu hỏi ra Word', () => {
  it('đủ các dạng trong tệp mẫu: ghi ra, đọc lại giống hệt', () => {
    const items = WORD_TEMPLATE_EXAMPLES.flatMap((e) => parseQuestionText(e.lines.join('\n')).drafts.map((d) => d.item));
    expect(new Set(items.map((i) => i.type)).size).toBe(18);
    const back = read([{ items }]);
    expect(back.map((d) => key(d.item))).toEqual(items.map(key));
  });
  it('ngân hàng mẫu: đọc lại đúng từng câu', () => {
    const items = SEED_ITEMS.filter((i) => i.type !== 'HOTSPOT');
    const back = read([{ items }]);
    expect(back.map((d) => key(d.item))).toEqual(items.map(key));
  });
  it('chữ khó: số thập phân trong thẻ, đáp số và a) b) trong lời giải, dấu = trong cặp nối, đề nhiều dòng', () => {
    const items: Item[] = [
      item({ type: 'WORD_CLASSIFY', prompt: { text: 'Xếp số vào nhóm.' }, payload: { words: [{ id: 'w1', text: '3,5' }, { id: 'w2', text: '4,25' }, { id: 'w3', text: '7' }, { id: 'w4', text: '1,2' }], groups: [{ id: 'g1', label: 'Lớn hơn 3' }, { id: 'g2', label: 'Bé hơn 2' }], distractors: true }, key: { placement: { w1: 'g1', w2: 'g1', w4: 'g2' } } }),
      item({ type: 'MATCHING', prompt: { text: 'Nối.' }, payload: { left: [{ id: 'l1', text: '2 + 3 =' }, { id: 'l2', text: '4 × 2 =' }], right: [{ id: 'r1', text: '8' }, { id: 'r2', text: '5' }] }, key: { pairs: { l1: 'r2', l2: 'r1' } } }),
      item({ type: 'SHORT_ANSWER', prompt: { text: 'Phép tính: 3 + 4 = ?\nBài 2 của Lan làm thế nào?\nNghe: em tự kiểm tra.' }, payload: { unit: 'cm' }, key: { accepted: ['7', '7,0'] }, explanation: 'Bước 1: cộng.\na) 3 + 4 = 7\nĐáp số: 7 cm.', hint: '- Đếm tiếp.\n- Thử lại.' }),
      item({ type: 'MCQ', prompt: { text: 'Chọn.' }, payload: { options: ['1', '2', '3'].map((text, i) => ({ id: 'abc'[i], text })) }, key: { correct: 'c' }, explanation: 'Câu 1 dễ.\nCâu 2: khó.\nĐáp số: 3' }),
      item({ type: 'ORDERING', prompt: { text: 'Xếp.' }, payload: { items: Array.from({ length: 10 }, (_, i) => ({ id: `i${i}`, text: `thẻ ${i}` })) }, key: { order: Array.from({ length: 10 }, (_, i) => `i${9 - i}`) } }),
      item({ type: 'FILL_IN_PASSAGE', prompt: { text: 'Kéo số.' }, payload: { passage: 'A [ghi chú] {{b1}} và {{b2}}.\nĐoạn hai {{b3}}', bank: [{ id: 'w1', text: '3,5' }, { id: 'w2', text: '2' }, { id: 'w3', text: '9,9' }, { id: 'w4', text: '7' }] }, key: { blanks: { b1: ['3,5'], b2: ['2', 'hai'], b3: ['7'] } } }),
    ];
    const back = read([{ items }]).map((d) => d.item);
    expect(back.map(key)).toEqual(items.map(key));
    expect(back[0]).toMatchObject({ payload: { distractors: true, groups: [{ label: 'Lớn hơn 3' }, { label: 'Bé hơn 2' }] } });
    expect(back[2]!.explanation).toContain('Đáp số: 7 cm.');
    expect((back[2]!.key as { accepted: string[] }).accepted).toEqual(['7', '7,0']);
  });
  it('gói: tên, mạch, môn, lớp; câu không thuộc gói đứng trước; mỗi gói đánh số lại', () => {
    const a = item({ id: 'a', type: 'SHORT_ANSWER', prompt: { text: 'Một?' }, payload: {}, key: { accepted: ['1'] }, tags: ['hk:2'] });
    const b = item({ id: 'b', type: 'SHORT_ANSWER', grade: 4, prompt: { text: 'Hai?' }, payload: {}, key: { accepted: ['2'] } });
    const sections: WordSection[] = [{ items: [a] }, { pack: 'Bài 1. Số', topics: ['Số thập phân'], subject: 'toan', grade: 5, items: [a, b] }, { pack: 'Bài 2', subject: 'tieng-viet', grade: 3, items: [{ ...b, subject: 'tieng-viet', grade: 3 } as Item] }];
    const back = read(sections);
    expect(back.map((d) => [d.pack?.title ?? '', d.pack?.topics.join() ?? '', d.item.prompt.text, d.item.subject, d.item.grade, d.item.tags?.join() ?? ''])).toEqual([
      ['', '', 'Một?', 'toan', 5, 'hk:2'], ['Bài 1. Số', 'Số thập phân', 'Một?', 'toan', 5, 'hk:2'], ['Bài 1. Số', 'Số thập phân', 'Hai?', 'toan', 4, ''], ['Bài 2', '', 'Hai?', 'tieng-viet', 3, ''],
    ]);
    expect(buildItemsDocx([{ subject: 'toan', grade: 5, items: [a] }]).lines.slice(0, 3)).toEqual(['Môn: Toán', 'Lớp: 5', 'Học kì: 2']);
  });
  it('bài đọc (ba mức, chú giải, sơ đồ ý, bằng chứng): đọc lại giống hệt', () => {
    const src = parseQuestionText(DOCHIEU_TEMPLATE_LINES.join('\n')).drafts;
    const keys = [...new Set(src.map((d) => d.passage!.key))];
    expect(keys.length).toBeGreaterThan(1);
    const items = src.map((d, i) => ({ ...d.item, id: `q${i}` }) as Item);
    const passages = keys.map((k, n): Passage => ({
      ...src.find((d) => d.passage!.key === k)!.passage!, id: `p${n}`, subject: 'tieng-viet', grade: 4, topics: ['Đọc'],
      itemIds: items.filter((_, i) => src[i]!.passage!.key === k).map((i) => i.id),
      evidence: Object.fromEntries(src.flatMap((d, i) => (d.passage!.key === k && d.evidence ? [[`q${i}`, d.evidence]] : []))),
    }));
    const back = read([{ pack: 'Đọc hiểu', subject: 'tieng-viet', grade: 4, items, passages }]);
    expect(back.map((d) => key(d.item))).toEqual(items.map(key));
    expect(back.map((d) => d.evidence)).toEqual(src.map((d) => d.evidence));
    const strip = (d: DraftItem) => ({ ...d.passage!, key: '' });
    expect(back.map(strip)).toEqual(src.map(strip));
  });
  it('câu có ảnh: vẫn ghi chữ, đếm để báo', () => {
    const x = item({ type: 'MCQ', prompt: { text: 'Hình nào?', image: 'https://a/b.png' }, payload: { options: [{ id: 'a', image: 'https://a/1.png' }, { id: 'b', text: 'Hai' }] }, key: { correct: 'b' } });
    const r = buildItemsDocx([{ items: [x] }]);
    expect([r.count, r.media]).toEqual([1, 1]);
    expect(itemToLines(x, 1)).toContain('A. (hình)');
  });
});
