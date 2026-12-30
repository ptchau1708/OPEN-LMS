import { describe, expect, it } from 'vitest';
import { joinSpoken } from '@openedu/contracts';

describe('nói thay gõ', () => {
  it('viết hoa đầu câu, cách chữ, nối vào sau chữ đã có', () => {
    expect(joinSpoken('', 'nhà em có một con mèo')).toBe('Nhà em có một con mèo');
    expect(joinSpoken('Nhà em có một con mèo', 'lông nó màu vàng')).toBe('Nhà em có một con mèo lông nó màu vàng');
    expect(joinSpoken('Nhà em có mèo. ', 'nó rất ngoan')).toBe('Nhà em có mèo. Nó rất ngoan');
    expect(joinSpoken('dòng một\n', 'dòng hai')).toBe('dòng một\nDòng hai');
  });
  it('đọc dấu câu thì thành dấu', () => {
    expect(joinSpoken('', 'em dậy sớm dấu phẩy đánh răng dấu chấm em đi học dấu chấm')).toBe('Em dậy sớm, đánh răng. Em đi học.');
    expect(joinSpoken('Mẹ hỏi', 'dấu hai chấm mở ngoặc kép con ăn chưa dấu chấm hỏi đóng ngoặc kép')).toBe('Mẹ hỏi: “Con ăn chưa?”');
    expect(joinSpoken('Xong việc', 'chấm xuống dòng hôm sau')).toBe('Xong việc.\nHôm sau');
    expect(joinSpoken('Cần có', 'dấu hai chấm gạch đầu dòng bút gạch đầu dòng vở')).toBe('Cần có:\n- Bút\n- Vở');
    expect(joinSpoken('Vui quá', 'dấu chấm than')).toBe('Vui quá!');
    expect(joinSpoken('Vui quá', 'Dấu Chấm')).toBe('Vui quá.');
  });
  it('viết về dấu câu thì giữ nguyên chữ', () => {
    expect(joinSpoken('', 'tác dụng của dấu phẩy là ngăn cách các vế câu dấu chấm')).toBe('Tác dụng của dấu phẩy là ngăn cách các vế câu.');
    expect(joinSpoken('', 'cuối câu em đặt dấu chấm')).toBe('Cuối câu em đặt dấu chấm');
  });
  it('không sửa chữ em đã viết, không thêm gì khi máy không nghe được', () => {
    expect(joinSpoken('em viết. rồi thôi', 'và nghỉ')).toBe('em viết. rồi thôi và nghỉ');
    expect(joinSpoken('đã có', '   ')).toBe('đã có');
    expect(joinSpoken('3,5 kg', 'và 2 kg')).toBe('3,5 kg và 2 kg');
  });
  it('tiếng Anh', () => {
    expect(joinSpoken('', 'my name is Lan full stop how are you question mark', 'en-US')).toBe('My name is Lan. How are you?');
  });
});
