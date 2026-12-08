import { describe, expect, it } from 'vitest';
import { shuffleFixed } from './guided';
import { fmtDuration, micError, recordProblem } from './recorder';

describe('Đọc hiểu Đợt 2 — hàm phụ', () => {
  it('trộn cố định: cùng hạt giống ra cùng thứ tự, không giữ nguyên thứ tự gốc, đủ phần tử', () => {
    const list = ['Đẻ trứng', 'Nòng nọc', 'Mọc chân', 'Lên bờ'];
    const a = shuffleFixed(list, 'ps-ech');
    expect(shuffleFixed(list, 'ps-ech')).toEqual(a);
    expect(a).not.toEqual(list);
    expect([...a].sort()).toEqual([...list].sort());
    expect(shuffleFixed(['x'], 's')).toEqual(['x']);
    expect(shuffleFixed(['a', 'b'], 'bất kì')).toEqual(['b', 'a']);
  });

  it('thời lượng đọc dễ hiểu với em', () => {
    expect(fmtDuration(45)).toBe('45 giây');
    expect(fmtDuration(125)).toBe('2 phút 05 giây');
    expect(fmtDuration(-3)).toBe('0 giây');
  });

  it('lỗi micro nói rõ cách sửa; không có MediaRecorder thì báo chưa ghi âm được', () => {
    expect(micError({ name: 'NotAllowedError' })).toMatch(/Cho phép/);
    expect(micError({ name: 'NotFoundError' })).toMatch(/Không tìm thấy micro/);
    expect(micError({ name: 'NotReadableError' })).toMatch(/đang bận/);
    expect(micError(new Error('x'))).toMatch(/Thử lại/);
    expect(recordProblem()).toMatch(/chưa ghi âm/); // môi trường kiểm thử: không có window
  });
});
