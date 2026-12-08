import { describe, expect, it } from 'vitest';
import { passageSentences, type Passage } from '@openedu/contracts';
import { buildPassageModel } from './model';

const P = (o: Partial<Passage>): Passage => ({ id: 'p', title: 'T', genre: 'van-xuoi', body: '', subject: 'tieng-viet', grade: 5, topics: [], itemIds: [], ...o });
const text = (segs: { text: string }[]) => segs.map((s) => s.text).join('');

describe('Bài đọc — mô hình hiển thị (câu, từ khó, câu trích)', () => {
  it('câu đánh số liền nhau, trùng thứ tự đọc to; ghép lại ra đúng chữ', () => {
    const p = P({ body: 'Tháng mười, lúa chín. Bà dậy sớm!\nTrưa đến, cả nhà ăn cơm.' });
    const m = buildPassageModel(p);
    expect(m.sentences.map((s) => s.text)).toEqual(passageSentences(p).map((s) => s.text));
    expect(m.blocks[0]!.lines[0]!.map((s) => s.idx)).toEqual([0, 1]);
    expect(m.blocks[1]!.lines[0]!.map((s) => s.idx)).toEqual([2]);
    expect(m.blocks[0]!.lines[0]!.map((s) => text(s.segs)).join('')).toBe('Tháng mười, lúa chín. Bà dậy sớm!');
  });

  it('thơ: mỗi dòng một câu', () => {
    const m = buildPassageModel(P({ genre: 'tho', body: 'Lộp độp trên mái ngói\nTí tách xuống sân gạch\n\nHạt mưa như hạt ngọc' }));
    expect(m.blocks.map((b) => b.lines.map((l) => l.map((s) => s.idx)))).toEqual([[[0], [1]], [[2]]]);
  });

  it('từ khó: chỉ lần đầu, đúng ranh giới từ, không phân biệt hoa thường', () => {
    const p = P({ body: 'Cái liềmsắt. Liềm cong cong. Bố mang liềm.', glossary: [{ term: 'liềm', meaning: 'dụng cụ cắt lúa' }] });
    const segs = buildPassageModel(p).blocks[0]!.lines[0]!.flatMap((s) => s.segs);
    expect(segs.filter((s) => s.gloss === 0).map((s) => s.text)).toEqual(['Liềm']);
  });

  it('câu trích: bỏ qua khác biệt dấu câu, khoảng trắng; chỉ trong đoạn bằng chứng', () => {
    const p = P({ body: 'Lúa chín vàng.\nBà xoa đầu em: "Mỗi hạt gạo là bao giọt mồ hôi."' });
    const m = buildPassageModel(p, { quote: '“mỗi hạt gạo là bao   giọt mồ hôi”', quoteBlocks: [2] });
    const q = m.blocks[1]!.lines[0]!.flatMap((s) => s.segs).filter((s) => s.quote).map((s) => s.text).join('');
    expect(q).toBe('Mỗi hạt gạo là bao giọt mồ hôi');
    expect(buildPassageModel(p, { quote: 'Lúa chín vàng', quoteBlocks: [2] }).blocks[0]!.lines[0]!.some((s) => s.segs.some((g) => g.quote))).toBe(false);
  });
});
