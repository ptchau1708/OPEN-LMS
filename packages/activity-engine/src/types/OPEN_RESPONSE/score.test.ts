import { describe, expect, it } from 'vitest';
import type { Item } from '@openedu/contracts';
import { isComplete, score, wordCount } from './score';
import { sample } from './sample';

const item = sample() as Extract<Item, { type: 'OPEN_RESPONSE' }>;

describe('OPEN_RESPONSE — trả lời viết (thầy/cô chấm)', () => {
  it('máy không chấm: luôn "chưa chấm", không tính đúng/sai', () => {
    expect(score(item, { text: 'Bất kì câu nào' })).toEqual({ graded: false, correct: false, score: 0 });
  });
  it('xong khi có ít nhất một chữ', () => {
    expect(isComplete(item, { text: '   ' })).toBe(false);
    expect(isComplete(item, { text: 'Em thích.' })).toBe(true);
  });
  it('đếm số chữ (tiếng) có dấu', () => {
    expect(wordCount('Hạt gạo  làng ta\ncó vị phù sa.')).toBe(8);
    expect(wordCount('')).toBe(0);
  });
});
