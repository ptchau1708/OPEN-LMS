import { describe, expect, it } from 'vitest';
import { assignBatchPages, fileStem, matchStudentByFileName } from '../assess/batchAssign';

const st = [{ id: 'a', name: 'Nguyễn Văn An' }, { id: 'b', name: 'Trần Thị Bình' }, { id: 'c', name: 'Lê Chi' }, { id: 'd', name: 'Lê Minh Chi' }];

describe('Chụp bài giấy: gán trang cho học sinh', () => {
  it('khớp tên tệp (không dấu, số thứ tự, "trang 2")', () => {
    expect(fileStem('03_Nguyễn Văn An - trang 2.jpg')).toBe('nguyen van an');
    expect(matchStudentByFileName('Nguyen Van An.pdf', st)).toBe('a');
    expect(matchStudentByFileName('02_Tran Thi Binh.pdf', st)).toBe('b');
    expect(matchStudentByFileName('4A le minh chi bai lam.pdf', st)).toBe('d');
    expect(matchStudentByFileName('Le Chi.pdf', st)).toBe('c');
    expect(matchStudentByFileName('ca-lop-4A.pdf', st)).toBe('');
    expect(matchStudentByFileName('IMG_2041.jpg', st)).toBe('');
  });

  it('một tệp cho nhiều em: chia lần lượt theo số trang mỗi em; trang khớp tên giữ nguyên', () => {
    const q = ['a', 'b', 'c', 'd'];
    const pages = [1, 2, 3, 4, 5].map((n) => ({ data: n }));
    expect(assignBatchPages([], pages, q, 2).map((x) => x.studentId)).toEqual(['a', 'a', 'b', 'b', 'c']);
    // Tiếp lượt sau: em C đang dở (1/2 trang) → trang tiếp là của C, rồi D.
    expect(assignBatchPages([{ studentId: 'a' }, { studentId: 'a' }, { studentId: 'b' }, { studentId: 'b' }, { studentId: 'c' }], [{ data: 6 }, { data: 7 }], q, 2).map((x) => x.studentId)).toEqual(['c', 'd']);
    // Tệp của Bình (khớp tên) + tệp chung: tệp chung bỏ qua Bình.
    const mixed = [{ data: 'b1', studentId: 'b' }, { data: 'b2', studentId: 'b' }, { data: 'x1' }, { data: 'x2' }];
    expect(assignBatchPages([], mixed, q, 1).map((x) => x.studentId)).toEqual(['b', 'b', 'a', 'c']);
    // Hết danh sách → để trống cho GV chọn.
    expect(assignBatchPages([], [1, 2, 3].map((n) => ({ data: n })), ['a'], 1).map((x) => x.studentId)).toEqual(['a', '', '']);
  });
});
