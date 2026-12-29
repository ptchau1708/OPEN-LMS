import { describe, expect, it } from 'vitest';
import type { Item, ItemOf, SpellingMode } from '@openedu/contracts';
import { scoreItem } from '../scoring';
import { canSpell, judgeText, spellIssues, withSpelling } from './spelling';

const short = (accepted: string[], spelling?: SpellingMode): ItemOf<'SHORT_ANSWER'> => ({
  id: 'x', type: 'SHORT_ANSWER', grade: 5, subject: 'tieng-viet', prompt: { text: 'Điền từ' }, payload: { inputMode: 'text' },
  key: { accepted, ...(spelling ? { spelling } : {}) },
});
const run = (accepted: string[], mode: SpellingMode | undefined, text: string) => {
  const r = scoreItem(short(accepted, mode) as Item, { text });
  return [r.score, r.correct, r.spelling?.words ?? []] as const;
};

describe('chấm chính tả câu gõ chữ', () => {
  it('không chọn: chấm như trước (sai chữ, sai dấu là sai; không xét viết hoa)', () => {
    expect(run(['xum xuê'], undefined, 'Xum xuê.')).toEqual([1, true, []]);
    expect(run(['xum xuê'], undefined, 'sum suê')).toEqual([0, false, []]);
    expect(run(['Hà Nội'], undefined, 'hà nội')).toEqual([1, true, []]);
  });
  it('ba cách chấm cùng một lỗi', () => {
    expect(run(['xum xuê'], 'strict', 'sum suê')).toEqual([0, false, ['sum', 'suê']]);
    expect(run(['xum xuê'], 'half', 'sum suê')).toEqual([0.5, false, ['sum', 'suê']]);
    expect(run(['xum xuê'], 'ignore', 'sum suê')).toEqual([1, true, ['sum', 'suê']]);
    for (const m of ['strict', 'half', 'ignore'] as const) {
      expect(run(['xum xuê'], m, ' Xum  xuê. ')).toEqual([1, true, []]);
      expect(run(['xum xuê'], m, 'um tùm')).toEqual([0, false, []]);
      expect(run(['xum xuê'], m, '')).toEqual([0, false, []]);
    }
  });
  it('viết hoa tên riêng', () => {
    expect(run(['Hà Nội'], 'strict', 'hà nội')).toEqual([0, false, ['hà', 'nội']]);
    expect(run(['Hà Nội'], 'half', 'Hà nội')).toEqual([0.5, false, ['nội']]);
    expect(run(['Con mèo'], 'strict', 'con mèo')).toEqual([1, true, []]);
    expect(run(['con mèo'], 'strict', 'Con mèo')).toEqual([1, true, []]);
    expect(run(['con mèo'], 'strict', 'con Mèo')).toEqual([0, false, ['Mèo']]);
  });
  it('các lỗi hay gặp đều nhận ra là đúng ý', () => {
    for (const [given, right] of [
      ['chăm chỉ', 'chăm chỉ'], ['chung thành', 'trung thành'], ['dản dị', 'giản dị'], ['nung linh', 'lung linh'], ['kủ khoai', 'củ khoai'],
      ['nge ngóng', 'nghe ngóng'], ['nghĩ ngơi', 'nghỉ ngơi'], ['lí lẻ', 'lý lẽ'], ['mênh mong', 'mênh mông'], ['con duong', 'con đường'], ['xanhbiếc', 'xanh biếc'],
    ] as const) expect(judgeText(given, [right]).kind, `${given} / ${right}`).toBe(given === right ? 'right' : 'misspelt');
  });
  it('câu hỏi về chính chữ cái thì không coi là viết nhầm', () => {
    for (const [given, right] of [['s', 'x'], ['ch', 'tr'], ['l', 'n'], ['d', 'gi'], ['gà', 'cá'], ['mẹ', 'bố'], ['12', '21'], ['mèo', 'kèo'], ['chó', 'cho cá']] as const)
      expect(judgeText(given, [right]).kind, `${given} / ${right}`).toBe('wrong');
  });
  it('nhiều đáp án: lấy đáp án hợp nhất; kiểu bỏ dấu hoà/hòa đều đúng', () => {
    expect(judgeText('hòa bình', ['hoà bình']).kind).toBe('right');
    expect(judgeText('siêng năng', ['chăm chỉ', 'siêng năng'])).toEqual({ kind: 'right', words: [] });
    expect(judgeText('xiêng năng', ['chăm chỉ', 'siêng năng'])).toEqual({ kind: 'misspelt', words: ['xiêng'] });
  });
  it('điền đoạn văn: tính từng chỗ trống', () => {
    const it2 = { id: 'f', type: 'FILL_IN_PASSAGE', grade: 5, subject: 'tieng-viet', prompt: { text: '' }, payload: { passage: '{{a}} và {{b}}' }, key: { blanks: { a: ['trung thực'], b: ['dũng cảm'] }, spelling: 'half' } } as unknown as Item;
    expect(scoreItem(it2, { blanks: { a: 'chung thực', b: 'dũng cảm' } })).toEqual({ graded: true, correct: false, score: 0.75, parts: { a: false, b: true }, spelling: { mode: 'half', words: ['chung'], only: true } });
    expect(scoreItem(it2, { blanks: { a: 'chung thực', b: 'hèn nhát' } }).spelling?.only).toBe(false);
    const bank = { ...it2, payload: { passage: '{{a}} và {{b}}', bank: [{ id: 'w1', text: 'trung thực' }] } } as unknown as Item;
    expect(canSpell(bank)).toBe(false);
    expect(scoreItem(bank, { blanks: { a: 'chung thực', b: 'dũng cảm' } }).score).toBe(0.5);
  });
  it('cách chấm của cả bài thay cách chấm từng câu; câu số không đổi', () => {
    const num = { ...short(['52']), payload: { inputMode: 'numeric' } } as Item;
    expect(withSpelling(num, 'half')).toBe(num);
    expect(withSpelling(short(['a']) as Item, undefined)).toEqual(short(['a']));
    expect(scoreItem(withSpelling(short(['xum xuê'], 'strict') as Item, 'ignore'), { text: 'sum suê' }).score).toBe(1);
  });
});

describe('soát chính tả câu viết', () => {
  const words = (t: string, sample?: string) => spellIssues(t, sample).map((i) => i.word);
  it('câu đúng thì không báo', () => {
    for (const t of [
      'Em học được tính trung thực, dũng cảm của bạn nhỏ.', 'Quốc kì Việt Nam bay phấp phới. Quyển sách nằm trên ghế.', 'Giếng nước trong veo, gì cũng soi thấy!',
      'Bạn Nguyễn Khuyến ở Huế rất ngoan.', 'Lúa chín vàng rực, gió thổi rì rào khắp xóm.', 'Nghệ sĩ kể chuyện, nghe rất hay.', 'Hươu cao cổ chạy khoẻ, khuya vẫn thức.',
      'Hôm nay là ngày 20 tháng 11 năm 2026.', 'Bố đi Pa-ri và Đắk Lắk.', 'Con cá dài 30 cm, nặng 2 kg.',
    ]) expect(words(t), t).toEqual([]);
  });
  it('báo tiếng viết sai quy tắc, kèm chữ gợi ý', () => {
    expect(spellIssues('Em ngĩ con kủa dì rất đươc yêu.').map((i) => [i.word, i.fix])).toEqual([['ngĩ', 'nghĩ'], ['kủa', 'của'], ['đươc', undefined]]);
    expect(words('Bác cể chuyện, em gé tai nge.')).toEqual(['cể', 'gé', 'nge']);
  });
  it('so với đáp án mẫu, viết hoa đầu câu, dấu kết thúc', () => {
    expect(spellIssues('em thích tính chung thực của bạn', 'Em thích tính trung thực của bạn.').map((i) => i.word)).toEqual(['em', 'chung', 'bạn']);
  });
});
