import { describe, expect, it } from 'vitest';
import type { Item } from '@openedu/contracts';
import { isComplete, photosOf, score, wordCount } from './score';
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
  it('gửi ảnh bài viết tay cũng là đã làm; bỏ địa chỉ lạ, tối đa 3 ảnh', () => {
    const p = (n: string) => `hs/0000f402-0000-0000-0000-00000000000${n}/a.jpg`;
    expect(isComplete(item, { text: '', photos: [p('1')] })).toBe(true);
    expect(isComplete(item, { text: '', photos: [] })).toBe(false);
    expect(isComplete(item, { text: ' ', photos: ['https://la.example/x.jpg', 'javascript:alert(1)', 'mau/1/x.mp3', `${p('1')}/../../x`] })).toBe(false);
    expect(photosOf({ photos: [p('1'), 5, p('2'), p('3'), p('4')] })).toEqual([p('1'), p('2'), p('3')]);
    expect(photosOf({ photos: 'hs' })).toEqual([]);
    expect(photosOf({ photos: ['data:image/jpeg;base64,AA', 'data:image/svg+xml;base64,AA', 'data:text/html,x'] })).toEqual(['data:image/jpeg;base64,AA']);
  });
  it('đếm số chữ (tiếng) có dấu', () => {
    expect(wordCount('Hạt gạo  làng ta\ncó vị phù sa.')).toBe(8);
    expect(wordCount('')).toBe(0);
  });
});
