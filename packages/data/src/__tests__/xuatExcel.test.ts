/** Xuất ngân hàng ra Excel: đủ mọi dạng, có tên gói; tải lên lại là cập nhật đúng câu, không mất ảnh. */
import { describe, expect, it } from 'vitest';
import type { Item } from '@openedu/contracts';
import { bodyLines, buildTemplateXlsx, exportItemsXlsx, importXlsx, parseQuestionText, readXlsx, rowsToDrafts, WORD_TEMPLATE_EXAMPLES } from '../import';
import { SEED_ITEMS } from '../seed';

const flat = (s?: string) => (s ?? '').normalize('NFC').replace(/[\u00a0\s]+/g, ' ').trim();
const key = (i: Item) => ({
  type: i.type, grade: i.grade, subject: i.subject, prompt: flat(i.prompt.text), body: bodyLines(i).map(flat), hint: flat(i.hint), expl: flat(i.explanation),
  diff: i.difficulty ?? '', skills: [...(i.skills ?? [])].sort(), term: (i.tags ?? []).filter((t) => /^hk:[12]$/.test(t)),
});
const DEF = { grade: 1, subject: 'khac' } as const;

describe('xuất ngân hàng ra Excel', () => {
  it('đủ các dạng: tải lên như câu mới ra đúng câu cũ', () => {
    const items = [...SEED_ITEMS.filter((i) => i.type !== 'HOTSPOT'), ...WORD_TEMPLATE_EXAMPLES.flatMap((e) => parseQuestionText(e.lines.join('\n')).drafts.map((d) => d.item)).filter((i) => i.type !== 'HOTSPOT')];
    const r = exportItemsXlsx(items);
    expect(r.exported).toBe(items.length);
    const back = importXlsx(r.bytes, DEF).drafts;
    const plain = (i: Item) => { const k = key(i); return k.body.some((l) => l.includes('(hình)')) ? { ...k, body: [] } : k; };
    expect(back.map((d) => plain(d.item))).toEqual(items.map(plain));
  });
  it('tải lên lại với Mã câu: không đổi gì thì câu giữ nguyên (cả ảnh, vùng chạm, mã thẻ)', () => {
    const r = exportItemsXlsx(SEED_ITEMS);
    const back = importXlsx(r.bytes, DEF, SEED_ITEMS).drafts;
    expect(back).toHaveLength(SEED_ITEMS.length);
    expect(back.every((d) => d.updatesExisting && !d.review)).toBe(true);
    back.forEach((d, i) => { expect({ p: d.item.payload, k: d.item.key }).toEqual({ p: SEED_ITEMS[i]!.payload, k: SEED_ITEMS[i]!.key }); });
  });
  it('sửa chữ một thẻ: thẻ có hình vẫn giữ hình', () => {
    const it0 = {
      id: 'q1', type: 'MATCHING', grade: 2, subject: 'toan', prompt: { text: 'Nối.', image: 'https://a/de.png' },
      payload: { left: [{ id: 'x', image: 'https://a/1.png' }, { id: 'y', text: 'hai' }], right: [{ id: 'm', text: 'một' }, { id: 'n', text: '2' }] }, key: { pairs: { x: 'm', y: 'n' } },
    } as unknown as Item;
    const row = readXlsx(exportItemsXlsx([it0]).bytes).rows.slice(0, 2).map((r) => r.map((c) => c.replace('→ 2', '→ số 2')));
    const d = rowsToDrafts(row, DEF, [it0]).drafts[0]!;
    expect(d.item.prompt.image).toBe('https://a/de.png');
    expect(d.item.payload).toMatchObject({ left: [{ image: 'https://a/1.png' }, { text: 'hai' }], right: [{ text: 'một' }, { text: 'số 2' }] });
    expect((d.item.payload as { left: { text?: string }[] }).left[0]!.text).toBeUndefined();
  });
  it('ghi tên gói, mạch: câu ngoài gói đứng trước, câu trong gói theo đúng thứ tự', () => {
    const [a, b, c] = SEED_ITEMS.filter((i) => i.type === 'MCQ') as [Item, Item, Item];
    const back = importXlsx(exportItemsXlsx([a, b, c], [{ title: 'Gói X', topics: ['Phân số', 'Hình học'], itemIds: [c.id, a.id] }]).bytes, DEF, [a, b, c]).drafts;
    expect(back.map((d) => [d.item.id, d.pack?.title ?? ''])).toEqual([[b.id, ''], [c.id, 'Gói X'], [a.id, 'Gói X']]);
    expect(back[1]!.pack!.topics).toEqual(['Phân số', 'Hình học']);
  });
  it('mẫu có cột "Nội dung theo dạng"; đoạn văn ghi thẳng ở cột Câu hỏi cũng nhận', () => {
    expect(readXlsx(buildTemplateXlsx()).rows[0]).toContain('Nội dung theo dạng');
    const d = rowsToDrafts([['Loại', 'Câu hỏi', 'Nội dung theo dạng'], ['Điền vào đoạn văn', 'Cây cối [đâm|nảy] chồi.', ''], ['Phân loại từ', 'Xếp từ.', 'Nhóm Danh từ: sông; núi\nNhóm Động từ: chạy']], DEF).drafts;
    expect(d.map((x) => [x.item.type, x.review, bodyLines(x.item)])).toEqual([
      ['FILL_IN_PASSAGE', undefined, ['Đoạn văn: Cây cối [đâm|nảy] chồi.']], ['WORD_CLASSIFY', undefined, ['Nhóm Danh từ: sông; núi', 'Nhóm Động từ: chạy']],
    ]);
  });
});
