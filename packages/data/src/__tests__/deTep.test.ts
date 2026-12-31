import { describe, expect, it } from 'vitest';
import type { Item } from '@openedu/contracts';
import { blankAnswers, examFromFile, hasKey, joinQuestion, parseExamDoc, splitQuestion, ExamFileError, type ExamFileQ } from '../exam/examFile';
import { essayErrors } from '../exam/essay';
import { cleanGrid, docFromText, type DocBlock, type FileDoc } from '../import/docBlocks';
import { docFromDocx, isAnswerFile, mergeDocs } from '../import/docFile';
import { buildExamTemplateDocx } from '../exam/examTemplate';
import { fillToText, questionProblem, textToFill, toAuto } from '../exam/examFile';

const T5 = { subject: 'toan', grade: 5 } as const;
const read = (text: string, o: { subject: 'toan' | 'tieng-viet' | 'khoa-hoc'; grade: 3 | 4 | 5 } = T5) => parseExamDoc(docFromText(text), o);
const by = (r: { questions: ExamFileQ[] }, no: string) => r.questions.find((q) => q.no === no)!;
const opts = (it?: Item) => (it as { payload: { options: { text: string }[] } }).payload.options.map((x) => x.text);
const blanks = (q: ExamFileQ) => (q.item as Extract<Item, { type: 'FILL_IN_PASSAGE' }>).key!.blanks;

const DE = `TRƯỜNG TIỂU HỌC HOA SEN
ĐỀ KIỂM TRA CUỐI HỌC KÌ I – MÔN TOÁN LỚP 5
Thời gian làm bài: 40 phút
I. TRẮC NGHIỆM (3 điểm). Khoanh vào chữ đặt trước câu trả lời đúng:
Câu 1. (0,5 điểm) Số 3,05 đọc là:
A. Ba phẩy năm    B. Ba phẩy không năm    C. Ba trăm linh năm    D. Ba mươi lăm
Câu 2 (M2 - 1đ): 1/2 của 30 cm2 là:
A. 15 cm2
B. 60 cm2
C. 15 cm
D. 30 cm
Câu 3. (1 điểm) Đúng ghi Đ, sai ghi S vào ô trống:
a) 3,5 > 3,45 ☐
b) 7,02 = 7,2 ☐
c) 1 km2 = 100 ha ☐
Câu 4. (0,5 điểm) Số thích hợp điền vào chỗ chấm: 4 tấn 25 kg = ........ tấn
II. TỰ LUẬN (7 điểm)
Câu 5. (2 điểm) Đặt tính rồi tính:
a) 12,5 + 7,86     b) 45,2 - 9,75
.................................................
.................................................
Câu 6. (1 điểm) Tính giá trị biểu thức: (12,5 + 7,5) x 2,4
Câu 7. (3 điểm) Một mảnh vườn hình chữ nhật có chiều dài 24,5 m, chiều rộng kém chiều dài 6 m. Tính diện tích mảnh vườn.
Bài giải
.................................................
Câu 8. (1 điểm) Tìm hai số thập phân có tổng bằng 5,5 và hiệu bằng 1,5.
--- Hết ---
HƯỚNG DẪN CHẤM
I. TRẮC NGHIỆM
Câu 1: B. (0,5 điểm)
Câu 2: A (1 điểm)
Câu 3: a) Đ   b) S   c) Đ
Câu 4: 4,025
II. TỰ LUẬN
Câu 5: (2 điểm) Mỗi phép tính đúng được 1 điểm
a) 12,5 + 7,86 = 20,36
b) 45,2 - 9,75 = 35,45
Câu 6: (12,5 + 7,5) x 2,4 = 20 x 2,4 = 48
Câu 7: Chiều rộng mảnh vườn là: 24,5 - 6 = 18,5 (m) (1 điểm)
Diện tích mảnh vườn là: 24,5 x 18,5 = 453,25 (m2) (1,5 điểm)
Đáp số: 453,25 m2 (0,5 điểm)
Câu 8: Số lớn 3,5; số bé 2
Lưu ý: HS làm cách khác đúng vẫn cho điểm tối đa.`;

describe('đọc đề từ tệp', () => {
  const r = read(DE, { subject: 'khoa-hoc', grade: 3 });
  it('môn, lớp, kì, thời gian, số câu, tổng điểm', () => {
    expect(r.title).toBe('Kiểm tra Toán 5 – Cuối học kì I');
    expect(r.meta).toEqual({ subject: 'toan', grade: 5, termId: 'CK1', durationMin: 40 });
    expect(r.questions.map((q) => q.no)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect(r.questions.reduce((a, q) => a + q.points, 0)).toBe(10);
    expect(r.questions.every((q) => q.pointsGiven)).toBe(true);
    expect(r.hasAnswers).toBe(true);
  });
  it('trắc nghiệm: lựa chọn cùng dòng / mỗi ý một dòng, đáp án, mức, đơn vị viết chuẩn', () => {
    expect(opts(by(r, '1').item)).toEqual(['Ba phẩy năm', 'Ba phẩy không năm', 'Ba trăm linh năm', 'Ba mươi lăm']);
    expect(by(r, '1').item!.key).toEqual({ correct: 'b' });
    expect(by(r, '2')).toMatchObject({ level: 2, levelGiven: true, points: 1, part: 'tn', how: 'may' });
    expect(by(r, '2').item!.prompt.text).toBe('1/2 của 30 cm² là:');
    expect(opts(by(r, '2').item)).toEqual(['15 cm²', '60 cm²', '15 cm', '30 cm']);
  });
  it('đúng – sai và điền chỗ chấm', () => {
    expect(by(r, '3').item).toMatchObject({ type: 'TRUE_FALSE_MULTI', key: { truth: { a: true, b: false, c: true } } });
    expect((by(r, '3').item as { payload: { statements: { text: string }[] } }).payload.statements.map((s) => s.text)).toEqual(['3,5 > 3,45', '7,02 = 7,2', '1 km² = 100 ha']);
    expect(by(r, '4').item).toMatchObject({ type: 'FILL_IN_PASSAGE', prompt: { text: 'Số thích hợp điền vào chỗ chấm:' }, payload: { passage: '4 tấn 25 kg = {{b1}} tấn' }, key: { blanks: { b1: ['4,025'] } } });
  });
  it('tự luận: đặt tính, bài toán để thầy/cô chấm, kèm hướng dẫn chấm; tính giá trị có đáp án thì máy chấm', () => {
    expect(by(r, '5')).toMatchObject({ how: 'gv', points: 2, part: 'tl' });
    expect(blanks(by(r, '5'))).toEqual({ b1: ['20,36'], b2: ['35,45'] });
    expect(by(r, '5').essay.prompt).toBe('Đặt tính rồi tính:\na) 12,5 + 7,86\nb) 45,2 - 9,75');
    expect(by(r, '6')).toMatchObject({ how: 'may', item: { type: 'SHORT_ANSWER', key: { accepted: ['48'] } } });
    expect(by(r, '7')).toMatchObject({ how: 'gv', points: 3 });
    expect(by(r, '7').essay.guide).toMatch(/453,25 \(m²\)/);
    expect(by(r, '7').essay.prompt).not.toMatch(/Bài giải|\.\.\./);
    expect(by(r, '8').essay.guide).toBe('Số lớn 3,5; số bé 2');
  });
  it('thành đề: thứ tự như tệp, đề B = đề A, không ma trận, đủ 10 điểm', () => {
    const e = examFromFile(r, r.questions.map((q, i) => ({ ...q, itemId: q.how === 'may' ? `it${i}` : undefined })), { classId: 'c1', now: new Date('2026-12-30T01:07:00Z') });
    expect(e).toMatchObject({ onlineVariants: 'A', status: 'draft', classId: 'c1', durationMin: 40, setup: { sort: 'manual' }, openAt: '2026-12-30T01:15:00.000Z' });
    expect(e.matrixId).toBeUndefined();
    expect(e.paper.A.map((s) => [s.no, s.qtype, s.points, s.itemId])).toEqual([[1, 'tn', 0.5, 'it0'], [2, 'tn', 1, 'it1'], [3, 'tn', 1, 'it2'], [4, 'tn', 0.5, 'it3'], [5, 'tl', 1, 'it5']]);
    expect(e.paper.B).toEqual(e.paper.A);
    expect(e.essays!.map((x) => x.points)).toEqual([2, 3, 1]);
    expect(essayErrors(e.essays)).toEqual([]);
    expect(e.rows.map((x) => x.id)).toEqual(['tn', 'tl']);
  });
});

describe('các kiểu trình bày khác', () => {
  const de = (key: string) => read(`Kiểm tra Toán 5
Câu 1 (1 điểm). Số lớn nhất là:
A. 1,2
B. 2,1
C. 0,9
D. 1,9
Câu 2 (2 điểm). Tính 1/2 + 1/4 = ......
Câu 3 (1 điểm). 2,5 m = ...... cm
Câu 4 (6 điểm). Viết đoạn văn tả cây bàng.
ĐÁP ÁN
${key}`);
  const keys = (r: ReturnType<typeof de>) => r.questions.slice(0, 3).map((q) => (q.item!.type === 'FILL_IN_PASSAGE' ? fillToText(q.item!) : q.item!.key));
  /** Đáp án câu 1 khi ghi mỗi câu một dòng, cách chắc chắn đọc đúng. */
  const B = de('Câu 1: B\nCâu 2: 3/4\nCâu 3: 250').questions[0]!.item!.key;
  it.each(['1.B 2. 3/4 3. 250', '1. B; 2. 3/4; 3. 250.', 'Câu 1: B  Câu 2: 3/4  Câu 3: 250', 'Câu 1. b, Câu 2. 3 / 4, Câu 3. 250'])('một dòng trộn chữ cái và số: "%s"', (key) => {
    const r = de(key);
    const [a, b, c] = keys(r);
    expect(a).toEqual(B);
    expect(b).toContain('[3/4]');
    expect(c).toContain('[250]');
    expect(r.questions.slice(0, 3).map(questionProblem)).toEqual(['', '', '']);
  });
  it('đáp án nối cột "1: 1-b, 2-a" không bị tách thành câu 1, câu 2', () => {
    const r = de('1: 1-b, 2-a');
    expect(r.questions[1]!.item && hasKey(r.questions[1]!.item)).toBeFalsy();
  });
  it('dàn ý "1. Mở bài 2. Thân bài" không bị coi là đáp án câu 1, câu 2', () => {
    const r = de('Câu 1: B\nCâu 2: 3/4\nCâu 3: 250\nCâu 4: Đủ ba phần\n1. Mở bài 2. Thân bài 3. Kết bài');
    expect(fillToText(r.questions[1]!.item!)).toContain('[3/4]');
    expect(r.questions[3]!.essay.guide).toContain('1. Mở bài 2. Thân bài 3. Kết bài');
  });
  it('đánh số lại từ 1 ở phần tự luận; điểm theo phần; đáp án "1.B 2.C"', () => {
    const r = read(`Kiểm tra giữa kì 2 Toán 4
PHẦN I: TRẮC NGHIỆM (4 điểm)
1. Phân số nào bằng 1/2?
A. 2/4 B. 2/3 C. 1/3 D. 3/4
2. Số nào chia hết cho 5?
A. 12 B. 13 C. 15 D. 17
PHẦN II: TỰ LUẬN (6 điểm)
1. Rút gọn phân số: 12/18
2. Lớp 4A có 32 học sinh, trong đó 3/8 là nữ. Hỏi lớp có bao nhiêu học sinh nam?
3. Tính chu vi hình vuông có cạnh 5 cm.
ĐÁP ÁN
I. Trắc nghiệm
1.A 2.C
II. Tự luận
1. 12/18 = 2/3
2. Số học sinh nữ là: 32 x 3/8 = 12 (học sinh)
Số học sinh nam là: 32 - 12 = 20 (học sinh)
3. 5 x 4 = 20 (cm)`);
    expect(r.meta).toMatchObject({ grade: 4, termId: 'GK2' });
    expect(r.questions.map((q) => [q.no, q.part, q.points])).toEqual([['1', 'tn', 2], ['2', 'tn', 2], ['1', 'tl', 2], ['2', 'tl', 2], ['3', 'tl', 2]]);
    expect(r.questions.slice(0, 2).map((q) => (q.item!.key as { correct: string }).correct)).toEqual(['a', 'c']);
    expect(r.questions[2]!.item).toMatchObject({ key: { accepted: ['2/3'] } });
    expect(r.questions[3]!.essay.guide).toMatch(/32 × 3\/8 = 12.*\n.*20/);
  });

  it('bảng đáp án: hàng ngang (hai tầng), cột dọc Câu | Đáp án | Điểm', () => {
    const de = 'Phần 1. Trắc nghiệm\nCâu 1: 2 + 3 = ?\nA. 4 B. 5\nCâu 2: 4 + 4 = ?\nA. 8 B. 9\nCâu 3: 1 + 1 = ?\nA. 3 B. 2\nPhần 2. Tự luận\nCâu 4: Một cửa hàng có 25 kg gạo, đã bán 8 kg. Hỏi còn lại bao nhiêu ki-lô-gam gạo?\nĐÁP ÁN\n';
    const a = read(`${de}| Câu | 1 | 2 |\n| Đáp án | B | A |\n| Câu | 3 | 4 |\n| Đáp án | B | 17 kg |`);
    expect(a.questions.slice(0, 3).map((q) => (q.item!.key as { correct: string }).correct)).toEqual(['b', 'a', 'b']);
    const b = read(`${de}| Câu | Đáp án | Điểm |\n| 1 | B | 1 |\n| 2 | A | 1 |\n| 3 | B | 1 |\n| 4 | Còn lại số gạo là: 25 - 8 = 17 (kg) | 3,5 |\n| | Đáp số: 17 kg | 0,5 |`);
    expect(b.questions.slice(0, 3).map((q) => (q.item!.key as { correct: string }).correct)).toEqual(['b', 'a', 'b']);
    expect(by(b, '4').essay.guide).toBe('Còn lại số gạo là: 25 - 8 = 17 (kg) (3,5 điểm)\nĐáp số: 17 kg (0,5 điểm)');
  });

  it('đáp án ghi ngay dưới câu; lựa chọn chữ thường; lựa chọn được đánh dấu', () => {
    const r = read('Phần trắc nghiệm\nCâu 1. 5 x 6 = ?\na) 30    b) 35    c) 11\nĐáp án: a\nCâu 2. Số lớn nhất là số nào?\n✓A. 9,8\nB. 9,08\nC. 0,98');
    expect(r.questions.map((q) => (q.item!.key as { correct: string }).correct)).toEqual(['a', 'a']);
    expect(opts(r.questions[0]!.item)).toEqual(['30', '35', '11']);
    expect(r.questions[0]!.item!.prompt.text).toBe('5 × 6 = ?');
  });

  it('nối cột trong bảng', () => {
    const r = read('Câu 1. (1 điểm) Nối phép tính với kết quả đúng:\n| A | B |\n| 1. 2,5 + 2,5 | a. 10 |\n| 2. 2,5 x 4 | b. 5 |\nCâu 2. (1 điểm) 3 + 4 = ........\nĐÁP ÁN\nCâu 1: 1 - b, 2 - a\nCâu 2: 7');
    expect(r.questions[0]!.item).toMatchObject({ type: 'MATCHING', key: { pairs: { t1: 'p2', t2: 'p1' } } });
    expect(hasKey(r.questions[0]!.item!)).toBe(true);
    expect(blanks(r.questions[1]!)).toEqual({ b1: ['7'] });
  });

  it('không có đáp án: câu máy chấm được nhắc thiếu đáp án', () => {
    const r = read('Câu 1. 2 + 2 = ?\nA. 3 B. 4\nCâu 2. Điền số: 3 m = … cm');
    expect(r.hasAnswers).toBe(false);
    expect(r.questions.every((q) => q.notes.includes('Tệp chưa có đáp án câu này.'))).toBe(true);
    expect(r.notes.join()).toMatch(/không có phần đáp án/);
    expect(r.notes.join()).toMatch(/2 câu tệp không ghi điểm/);
  });

  it('nhiều hơn 5 câu tự luận: câu tính đã có đáp án chuyển sang máy chấm', () => {
    const list = Array.from({ length: 6 }, (_x, i) => (i < 2 ? `Câu ${i + 1}. (1 điểm) Đặt tính rồi tính:\na) 12 + ${i + 3}    b) 20 - ${i + 1}` : `Câu ${i + 1}. (1 điểm) Một cửa hàng có ${i} thùng sữa, mỗi thùng 12 hộp. Hỏi có tất cả bao nhiêu hộp sữa?`));
    const r = read(`TỰ LUẬN\n${list.join('\n')}\nHƯỚNG DẪN CHẤM\nCâu 1. a) 15   b) 19\nCâu 2. a) 16   b) 18\nCâu 3. 36 hộp`);
    expect(r.questions.filter((q) => q.how === 'gv')).toHaveLength(5);
    expect(by(r, '2').how).toBe('may');
    expect(blanks(by(r, '2'))).toEqual({ b1: ['16'], b2: ['18'] });
    expect(r.notes.join()).toMatch(/tối đa 5/);
  });

  it('Tiếng Việt: bài đọc gắn với các câu đọc hiểu; câu mở để thầy/cô chấm', () => {
    const doan = 'Buổi sáng, ông mặt trời thức dậy sau dãy núi xa. Những tia nắng đầu tiên chạm nhẹ lên hàng cau trước ngõ. Chim sẻ ríu rít gọi nhau trên mái ngói. Bé Na xách chiếc giỏ nhỏ theo bà ra vườn hái rau. Bà chỉ cho Na cách chọn những lá non xanh mướt.';
    const r = read(`ĐỀ KIỂM TRA TIẾNG VIỆT LỚP 4\nA. KIỂM TRA ĐỌC (10 điểm)\nI. Đọc hiểu (7 điểm)\nĐọc thầm bài văn sau và trả lời câu hỏi:\nBuổi sáng ở quê\n${doan}\nCâu 1. (1 điểm) Bé Na theo ai ra vườn?\nA. Mẹ\nB. Bà\nC. Chị\nCâu 2. (1 điểm) Đặt một câu có từ “ríu rít”.\n…………………………………\nB. KIỂM TRA VIẾT (10 điểm)\n1. Chính tả (2 điểm)\n2. Tập làm văn (8 điểm) Tả một cây mà em yêu thích.\nĐÁP ÁN\nCâu 1: B`, { subject: 'toan', grade: 5 });
    expect(r.meta).toMatchObject({ subject: 'tieng-viet', grade: 4 });
    expect(r.passages).toHaveLength(1);
    expect(r.passages[0]!.passage).toMatchObject({ title: 'Buổi sáng ở quê', body: doan });
    expect(r.passages[0]!.keys).toEqual([r.questions[0]!.key, r.questions[1]!.key]);
    expect(by(r, '1').item).toMatchObject({ key: { correct: 'b' } });
    expect(r.questions[1]).toMatchObject({ how: 'gv', essay: { prompt: 'Đặt một câu có từ “ríu rít”.' } });
    expect(r.questions.at(-1)).toMatchObject({ how: 'gv', points: 8 });
  });

  it('tệp có nhiều đề: lấy đề đầu và nhắc', () => {
    const one = (k: number) => `Đề số ${k}\nCâu 1. ${k} + 1 = ?\nA. ${k + 1} B. ${k + 2}`;
    const r = read(`${one(1)}\n${one(2)}`);
    expect(r.questions).toHaveLength(1);
    expect(r.notes.join()).toMatch(/nhiều đề/);
  });

  it('câu dẫn có "Câu 1 – Câu 7", số liệu có "bài 3 trang 5" không bị coi là câu mới', () => {
    const r = read('I. TRẮC NGHIỆM\nKhoanh vào chữ đặt trước câu trả lời đúng (Câu 1 – Câu 2):\nCâu 1 đến câu 2 mỗi câu đúng được 1 điểm\nCâu 1. 1 + 1 = ?\nA. 2 B. 3\nCâu 2. 2 + 2 = ?\nA. 4 B. 5');
    expect(r.questions.map((q) => [q.no, q.points])).toEqual([['1', 1], ['2', 1]]);
  });

  it('tệp không có câu nào → báo rõ', () => {
    expect(() => read('Thông báo nghỉ lễ\nToàn trường nghỉ ngày 1 tháng 1.')).toThrow(ExamFileError);
    expect(() => parseExamDoc({ blocks: [], notes: [], source: 'pdf' }, T5)).toThrow(/không thấy câu hỏi/);
  });
});

describe('đáp án của chỗ trống', () => {
  it('khớp theo lời ghi ở hướng dẫn chấm', () => {
    expect(blankAnswers('Số thập phân 85,43 có phần nguyên là …… và phần thập phân là ……', 'Phần nguyên là 85; phần thập phân là 43/100 (chấp nhận ghi 43 hoặc 0,43)')).toEqual([['85'], ['43/100', '43', '0,43']]);
    expect(blankAnswers('5 km² 8 ha = …… km².', '5,08 km²')).toEqual([['5,08']]);
    expect(blankAnswers('5 km² 8 ha = …… km².', '5 km² 8 ha = 5,08 km².')).toEqual([['5,08']]);
    expect(blankAnswers('58,46 + 37,8 = ……', '96,26 (0,5 điểm)')).toEqual([['96,26']]);
    expect(blankAnswers('Số 64,205 đọc là: ……', 'Sáu mươi tư phẩy hai trăm linh năm')).toEqual([['Sáu mươi tư phẩy hai trăm linh năm']]);
    expect(blankAnswers('2; 4; ……; 8; ……', '6 và 10')).toEqual([['6'], ['10']]);
    expect(blankAnswers('3 m = …… cm', '')).toEqual([[]]);
    expect(blankAnswers('…… và ……', 'xem hình')).toEqual([[], []]);
  });
});

describe('tách từng ý và gộp lại', () => {
  it('điểm chia đều; gộp trả về đúng chỗ', () => {
    const r = read('II. TỰ LUẬN\nCâu 1. (2 điểm) Viết vào chỗ chấm:\na) 3 m = …… cm    b) 5 kg = …… g\nc) 2 giờ = …… phút    d) 1 ha = …… m2\nCâu 2. (1 điểm) 7 + 8 = ……\nĐÁP ÁN\nCâu 1. a) 300  b) 5000  c) 120  d) 10 000\nCâu 2. 15');
    const q = r.questions[0]!;
    expect(q.item).toMatchObject({ type: 'FILL_IN_PASSAGE', payload: { passage: 'a) 3 m = {{b1}} cm\nb) 5 kg = {{b2}} g\nc) 2 giờ = {{b3}} phút\nd) 1 ha = {{b4}} m²' } });
    expect(blanks(q)).toEqual({ b1: ['300'], b2: ['5000'], b3: ['120'], b4: ['10 000'] });
    const list = [...splitQuestion(q), r.questions[1]!];
    expect(list.map((x) => [x.no, x.points])).toEqual([['1a', 0.5], ['1b', 0.5], ['1c', 0.5], ['1d', 0.5], ['2', 1]]);
    expect(joinQuestion(list, list[2]!).map((x) => x.no)).toEqual(['1', '2']);
    expect(joinQuestion([r.questions[1]!, ...splitQuestion(q)], list[0]!).map((x) => x.no)).toEqual(['2', '1']);
  });
  it('số chỗ trống mỗi ý khác nhau → tự tách để điểm mỗi ý đúng như tệp', () => {
    const grid = (rows: string[][]): DocBlock => ({ kind: 'table', grid: cleanGrid({ cells: rows.map((r, i) => r.map((text, c) => ({ text, id: i * 10 + c }))) }) });
    const d: FileDoc = { notes: [], source: 'docx', blocks: [...['TỰ LUẬN', 'Câu 1. (1 điểm) Điền vào chỗ chấm:', 'a) 3,5 = …… + ……', 'b) 4 dm = …… cm', 'HƯỚNG DẪN CHẤM'].map((text): DocBlock => ({ kind: 'line', text })), grid([['Câu', 'Đáp án', 'Điểm'], ['1', 'a) 3; 0,5', '0,5'], ['', 'b) 40', '0,5']])] };
    const r = parseExamDoc(d, T5);
    expect(r.questions.map((q) => [q.no, q.points, blanks(q)])).toEqual([['1a', 0.5, { b1: ['3'], b2: ['0,5'] }], ['1b', 0.5, { b1: ['40'] }]]);
  });
});

describe('phần viết không đánh số câu', () => {
  it('"II. Tập làm văn (8 điểm)" + đề bài → một câu thầy/cô chấm', () => {
    const r = read('Môn: Tiếng Việt lớp 5\nI. Chính tả (2 điểm)\nNghe – viết: Mùa thảo quả\nII. Tập làm văn (8 điểm)\nĐề bài: Tả một người thân trong gia đình em.');
    expect(r.questions.map((q) => [q.no, q.how, q.points])).toEqual([['1', 'gv', 2], ['2', 'gv', 8]]);
    expect(r.questions[1]!.essay.prompt).toBe('Tập làm văn\nĐề bài: Tả một người thân trong gia đình em.');
  });
});

describe('tệp Word mẫu', () => {
  it('tải về rồi tải lên lại: đủ câu, đủ đáp án, 10 điểm', () => {
    const r = parseExamDoc(docFromDocx(buildExamTemplateDocx()), { subject: 'khoa-hoc', grade: 3 });
    expect(r.title).toBe('Kiểm tra Toán 5 – Cuối học kì I');
    expect(r.questions.reduce((a, q) => a + q.points, 0)).toBe(10);
    expect(r.questions.map((q) => [q.no, q.how, questionProblem(q)])).toEqual([['1', 'may', ''], ['2', 'may', ''], ['3', 'may', ''], ['4', 'may', ''], ['5', 'gv', ''], ['6', 'gv', '']]);
    expect(blanks(by(r, '4'))).toEqual({ b1: ['6,05'], b2: ['3,02'] });
    expect(by(r, '3').item!.key).toEqual({ truth: { a: true, b: false } });
  });
});

describe('nhiều tệp', () => {
  it('nhận ra tệp đáp án theo tên và đặt sau tệp đề', () => {
    expect(['Dap an Toan 5.docx', 'HDC giữa kì.pdf', 'Hướng dẫn chấm.docx'].map(isAnswerFile)).toEqual([true, true, true]);
    expect(['De Toan 5.docx', 'Đề và đáp án Toán 5.docx', 'trang 1.jpg'].map(isAnswerFile)).toEqual([false, false, false]);
    const d = mergeDocs([{ name: 'dap-an.docx', doc: docFromText('Câu 1: B') }, { name: 'de.docx', doc: docFromText('Câu 1. 1 + 1 = ?\nA. 3 B. 2') }]);
    expect(parseExamDoc(d, T5).questions[0]!.item!.key).toEqual({ correct: 'b' });
  });
});

describe('sửa trên màn hình soát', () => {
  it('chỗ trống ↔ chữ có đáp án trong ngoặc vuông', () => {
    const q = by(read(DE), '4');
    expect(fillToText(q.item!)).toBe('4 tấn 25 kg = [4,025] tấn');
    const it2 = textToFill(q.item!, '4 tấn 25 kg = [4,025 | 4 25/1000] tấn, [Hình: cái cân] 1/2 = []');
    expect(it2).toMatchObject({ payload: { passage: '4 tấn 25 kg = {{b1}} tấn, [Hình: cái cân] 1/2 = {{b2}}' }, key: { blanks: { b1: ['4,025', '4 25/1000'], b2: [] } } });
    expect(questionProblem({ ...q, item: it2 })).toBe('Chưa có đáp án.');
    expect(questionProblem({ ...q, item: textToFill(q.item!, 'không có chỗ trống') })).toMatch(/ngoặc vuông/);
  });
  it('câu thầy/cô chấm đổi sang máy chấm: lấy đáp số', () => {
    const q = toAuto(by(read(DE), '7'), T5);
    expect(q).toMatchObject({ how: 'may', item: { type: 'SHORT_ANSWER', payload: { unit: 'm²', inputMode: 'numeric' }, key: { accepted: ['453,25'] } } });
    expect(questionProblem(q)).toBe('');
    expect(questionProblem(toAuto(by(read(DE), '8'), T5))).toBe('Chưa có đáp án.');
  });
});
