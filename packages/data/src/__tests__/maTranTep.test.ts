import { describe, expect, it } from 'vitest';
import { cellKey, type ExamMatrix } from '@openedu/contracts';
import { matrixTotals, validateMatrix } from '../exam/matrix';
import { MatrixFileError, detectExamMeta, matchRowSkills, parseMatrixDoc } from '../exam/matrixFile';
import { cleanGrid, docFromText, type DocBlock, type FileDoc } from '../import/docBlocks';
import { readDocBytes } from '../import/docFile';
import { buildMatrixTemplateDocx, buildMatrixTemplateXlsx, buildMatrixXlsx, sampleMatrix } from '../exam/matrixSheet';
import { SEED_MATRICES } from '../exam/seed';

/** Bảng thử: ô "<" gộp với ô bên trái, ô "^" gộp với ô phía trên. */
function grid(rows: string[][]): DocBlock {
  let id = 0;
  const cells: { text: string; id: number }[][] = [];
  rows.forEach((r, ri) => { cells.push([]); r.forEach((t, c) => cells[ri]!.push(t === '<' ? cells[ri]![c - 1]! : t === '^' ? cells[ri - 1]![c]! : { text: t, id: ++id })); });
  return { kind: 'table', grid: cleanGrid({ cells }) };
}
const doc = (lines: string[], ...t: DocBlock[]): FileDoc => ({ blocks: [...lines.map((text) => ({ kind: 'line' as const, text })), ...t], notes: [], source: 'docx' });
const T5 = { subject: 'toan', grade: 5 } as const;
const cell = (m: ExamMatrix, row: number, level: 1 | 2 | 3) => m.cells[cellKey(m.rows[row]!.id, level)];
const show = (m: ExamMatrix) => m.rows.map((r) => `${r.label}: ${([1, 2, 3] as const).map((l) => { const c = m.cells[cellKey(r.id, l)]; return c ? `${c.tn}/${c.tl}×${c.points}${c.pointsTl ? `|${c.pointsTl}` : ''}` : '-'; }).join(' ')}`);

describe('đọc ma trận từ tệp', () => {
  it('mẫu ba hàng Số câu / Câu số / Số điểm, mức có TN – TL', () => {
    const r = parseMatrixDoc(doc(['MA TRẬN ĐỀ KIỂM TRA CUỐI HỌC KÌ I', 'MÔN TOÁN – LỚP 5', 'Thời gian: 40 phút'], grid([
      ['TT', 'Mạch kiến thức', 'Số câu và số điểm', 'Mức 1', '<', 'Mức 2', '<', 'Mức 3', '<', 'Tổng', '<'],
      ['^', '^', '^', 'TN', 'TL', 'TN', 'TL', 'TN', 'TL', 'TN', 'TL'],
      ['1', 'Số thập phân và các phép tính với số thập phân', 'Số câu', '2', '', '1', '2', '', '1', '3', '3'],
      ['^', '^', 'Câu số', '1, 2', '', '3', '7; 8', '', '10', '', ''],
      ['^', '^', 'Số điểm', '1', '', '0,5', '3', '', '1', '1,5', '4'],
      ['2', 'Hình học và đo lường', 'Số câu', '2', '', '1', '1', '', '', '3', '1'],
      ['^', '^', 'Câu số', '4, 5', '', '6', '9', '', '', '', ''],
      ['^', '^', 'Số điểm', '1', '', '1', '2,5', '', '', '2', '2,5'],
      ['', 'Tổng', 'Số câu', '4', '', '2', '3', '', '1', '6', '4'],
      ['', '^', 'Số điểm', '2', '', '1,5', '5,5', '', '1', '3,5', '6,5'],
    ])), { subject: 'tieng-viet', grade: 3 });
    expect(r.kind).toBe('ma-tran');
    expect(r.matrix).toMatchObject({ subject: 'toan', grade: 5, termId: 'CK1', durationMin: 40, title: 'Toán 5 – Cuối học kì I' });
    expect(show(r.matrix)).toEqual(['Số thập phân và các phép tính với số thập phân: 2/0×0.5 1/2×0.5|1.5 0/1×1', 'Hình học và đo lường: 2/0×0.5 1/1×1|2.5 -']);
    expect(matrixTotals(r.matrix)).toMatchObject({ points: 10, tn: 6, tl: 4 });
    expect(validateMatrix(r.matrix)).toEqual([]);
    expect(r.matrix.rows[0]!.skills.every((s) => s.startsWith('T5.STP'))).toBe(true);
    expect(r.matrix.rows[1]!.skills.some((s) => s.startsWith('T5.HH.')) && r.matrix.rows[1]!.skills.some((s) => s.startsWith('T5.DL.'))).toBe(true);
    expect(r.notes).toEqual([]);
  });

  it('TN / TL ở trên, mức ở dưới; ô ghi "2 (1đ)"; mức 4 gộp vào mức 3', () => {
    const r = parseMatrixDoc(doc(['Ma trận đề kiểm tra giữa kì 1 môn Toán lớp 5'], grid([
      ['Chủ đề', 'Trắc nghiệm', '<', '<', '<', 'Tự luận', '<', '<', '<'],
      ['^', 'Nhận biết', 'Thông hiểu', 'Vận dụng', 'Vận dụng cao', 'Nhận biết', 'Thông hiểu', 'Vận dụng', 'Vận dụng cao'],
      ['Phân số', '2 (1đ)', '1 (0,5đ)', '', '', '', '1 (2đ)', '1 (1,5đ)', '1 (1đ)'],
      ['Số thập phân', '2 (1đ)', '2 (1đ)', '', '', '', '1 (2đ)', '', ''],
    ])), T5);
    expect(show(r.matrix)).toEqual(['Phân số: 2/0×0.5 1/1×0.5|2 0/2×1.25', 'Số thập phân: 2/0×0.5 2/1×0.5|2 -']);
    expect(matrixTotals(r.matrix).points).toBe(10);
    expect(r.matrix.termId).toBe('GK1');
    expect(r.notes.join()).toMatch(/Mức 4/);
  });

  it('ô "2 (0,5đ)" là điểm MỖI câu khi như vậy mới đủ 10 điểm', () => {
    const r = parseMatrixDoc(doc([], grid([
      ['Mạch kiến thức', 'Mức 1', '<', 'Mức 2', '<', 'Mức 3', '<'],
      ['^', 'TN', 'TL', 'TN', 'TL', 'TN', 'TL'],
      ['Phân số', '4 (0,5đ)', '', '2 (0,5đ)', '2 (1đ)', '', '1 (1đ)'],
      ['Số thập phân', '4 (0,5đ)', '', '', '2 (1đ)', '', ''],
    ])), T5);
    expect(matrixTotals(r.matrix).points).toBe(10);
    expect(cell(r.matrix, 0, 1)).toMatchObject({ tn: 4, points: 0.5 });
  });

  it('ô chỉ ghi câu số "C1, C2", "Câu 5-7"; điểm ở hàng Tổng số điểm', () => {
    const r = parseMatrixDoc(doc([], grid([
      ['Nội dung', 'Mức 1', '<', 'Mức 2', '<', 'Mức 3', '<', 'Tổng số câu'],
      ['^', 'TN', 'TL', 'TN', 'TL', 'TN', 'TL', '^'],
      ['Số thập phân', 'C1, C2', '', 'Câu 5-7', 'C9', '', 'C11', '7'],
      ['Hình học', 'C3; C4', '', 'C8', 'C10', '', '', '4'],
      ['Tổng số câu', '4', '', '4', '2', '', '1', '11'],
      ['Tổng số điểm', '2', '', '2', '4', '', '2', '10'],
      ['Tỉ lệ', '20%', '<', '60%', '<', '20%', '<', '100%'],
    ])), T5);
    expect(show(r.matrix)).toEqual(['Số thập phân: 2/0×0.5 3/1×0.5|2 0/1×2', 'Hình học: 2/0×0.5 1/1×0.5|2 -']);
    expect(matrixTotals(r.matrix).points).toBe(10);
    expect(r.notes.join()).toMatch(/điểm của từng mức/);
  });

  it('bản đặc tả: mạch gộp ô, yêu cầu cần đạt → kĩ năng; tự sinh ma trận', () => {
    const r = parseMatrixDoc(doc(['BẢN ĐẶC TẢ ĐỀ KIỂM TRA CUỐI HỌC KÌ I', 'Môn: Toán – Lớp 5'], grid([
      ['TT', 'Chủ đề', 'Nội dung / Đơn vị kiến thức', 'Yêu cầu cần đạt', 'Số câu hỏi theo mức độ nhận thức', '<', '<'],
      ['^', '^', '^', '^', 'Nhận biết', 'Thông hiểu', 'Vận dụng'],
      ['1', 'Số và phép tính', 'Số thập phân', '– Đọc, viết được số thập phân.\n– Nhận biết được phần nguyên, phần thập phân và hàng của số thập phân.', '2TN (C1, C2)', '1TN (C3)\n1TL (C9)', ''],
      ['^', '^', 'Các phép tính với số thập phân', '– Thực hiện được phép cộng, phép trừ hai số thập phân.\n– Thực hiện được phép nhân một số với số thập phân.', '', '2TL (C10, C11)', '1TL (C12)'],
      ['2', 'Hình học và đo lường', 'Diện tích hình thang', '– Tính được diện tích hình tam giác, hình thang.', '2TN (C4, C5)', '1TN (C6)', ''],
      ['', 'Tổng', '', '', '4TN', '2TN 3TL', '1TL'],
    ])), { subject: 'toan', grade: 4 });
    expect(r.kind).toBe('dac-ta');
    expect(r.canGroup).toBe(true);
    expect(r.matrix.grade).toBe(5);
    expect(r.matrix.rows.map((x) => x.label)).toEqual(['Số thập phân', 'Các phép tính với số thập phân', 'Diện tích hình thang']);
    expect(cell(r.matrix, 0, 1)).toMatchObject({ tn: 2, tl: 0 });
    expect(cell(r.matrix, 0, 2)).toMatchObject({ tn: 1, tl: 1 });
    expect(cell(r.matrix, 1, 2)).toMatchObject({ tn: 0, tl: 2 });
    expect(cell(r.matrix, 1, 3)).toMatchObject({ tn: 0, tl: 1 });
    expect(r.rows.map((x) => x.by)).toEqual(['yccd', 'yccd', 'yccd']);
    expect(r.matrix.rows[0]!.skills).toEqual(expect.arrayContaining(['T5.STP.DOC-VIET', 'T5.STP.CAU-TAO']));
    expect(r.matrix.rows[2]!.skills.length).toBeLessThanOrEqual(3);
    // gộp theo mạch
    const g = parseMatrixDoc(doc(['Môn: Toán – Lớp 5'], grid([
      ['Mạch', 'Nội dung', 'Yêu cầu cần đạt', 'Mức 1', 'Mức 2', 'Mức 3'],
      ['Số và phép tính', 'Số thập phân', 'Đọc, viết được số thập phân.', '2TN', '1TL', ''],
      ['^', 'Phép tính', 'Thực hiện được phép cộng, phép trừ hai số thập phân.', '1TN', '1TL', '1TL'],
      ['Hình học', 'Diện tích', 'Tính được diện tích hình tam giác, hình thang.', '1TN', '1TL', ''],
    ])), { ...T5, groupBy: 'topic' });
    expect(g.matrix.rows.map((x) => x.label)).toEqual(['Số và phép tính', 'Hình học']);
    expect(cell(g.matrix, 0, 1)).toMatchObject({ tn: 3 });
    expect(cell(g.matrix, 0, 2)).toMatchObject({ tl: 2 });
  });

  it('bản đặc tả ghi mức theo hàng: cột Mức độ, Hình thức, Số câu, Số điểm', () => {
    const r = parseMatrixDoc(doc([], grid([
      ['Mạch kiến thức', 'Mức độ', 'Yêu cầu cần đạt', 'Hình thức', 'Số câu', 'Số điểm'],
      ['Phân số', 'Nhận biết', 'Nhận biết được phân số thập phân.', 'TN', '2', '1'],
      ['^', 'Thông hiểu', 'Thực hiện được phép cộng hai phân số khác mẫu số.', 'TL', '1', '2'],
      ['Số thập phân', 'Mức 1', 'Đọc, viết được số thập phân.', 'TN', '4', '2'],
      ['^', 'Mức 2', 'So sánh được hai số thập phân.', 'TL', '2', '3'],
      ['^', 'Mức 3', 'Giải quyết được vấn đề gắn với số thập phân.', 'TL', '1', '2'],
      ['Tổng', '', '', '', '10', '10'],
    ])), T5);
    expect(r.kind).toBe('dac-ta');
    expect(show(r.matrix)).toEqual(['Phân số: 2/0×0.5 0/1×2 -', 'Số thập phân: 4/0×0.5 0/2×1.5 0/1×2']);
    expect(r.notes).toEqual([]);
  });

  it('có cả ma trận lẫn bản đặc tả: số câu, điểm từ ma trận, kĩ năng từ bản đặc tả', () => {
    const mt = grid([
      ['Mạch kiến thức', 'Mức 1', '<', 'Mức 2', '<', 'Mức 3', '<'],
      ['^', 'TN', 'TL', 'TN', 'TL', 'TN', 'TL'],
      ['Số thập phân', '2 (2đ)', '', '', '1 (3đ)', '', ''],
      ['Hình học', '2 (2đ)', '', '', '', '', '1 (3đ)'],
    ]);
    const dt = grid([
      ['Mạch kiến thức', 'Yêu cầu cần đạt', 'Mức 1', 'Mức 2', 'Mức 3'],
      ['Số thập phân', 'Đọc, viết được số thập phân; so sánh được hai số thập phân.', '2 TN', '1 TL', ''],
      ['Hình học', 'Tính được diện tích hình tam giác, hình thang.', '2 TN', '', '1 TL'],
    ]);
    const r = parseMatrixDoc(doc([], mt, dt), T5);
    expect(r.kind).toBe('dac-ta');
    expect(show(r.matrix)).toEqual(['Số thập phân: 2/0×1 0/1×3 -', 'Hình học: 2/0×1 - 0/1×3']);
  });

  it('không ghi điểm: chia cho đủ 10; không ghi TN/TL: coi là trắc nghiệm; đều có lời nhắc', () => {
    const r = parseMatrixDoc(doc([], grid([['Mạch', 'Mức 1', 'Mức 2', 'Mức 3'], ['Phân số', '4', '4', '2'], ['Số thập phân', '4', '4', '2']])), T5);
    expect(matrixTotals(r.matrix)).toMatchObject({ tn: 20, tl: 0, points: 10 });
    expect(r.notes.join()).toMatch(/không ghi điểm/);
    expect(r.notes.join()).toMatch(/không ghi TN hay TL/);
  });

  it('ma trận Tiếng Việt: hàng không có kĩ năng trùng thì nhắc thầy/cô chọn', () => {
    const r = parseMatrixDoc(doc(['MA TRẬN TIẾNG VIỆT LỚP 5'], grid([['Mạch kiến thức', 'Số câu, số điểm', 'Mức 1', '<', 'Mức 2', '<', 'Mức 3', '<'], ['^', '^', 'TN', 'TL', 'TN', 'TL', 'TN', 'TL'], ['Đọc hiểu văn bản', 'Số câu', '2', '', '1', '1', '', '1'], ['^', 'Số điểm', '1', '', '0,5', '1', '', '1'], ['Kiến thức zzz qqq', 'Số câu', '1', '', '1', '', '', '1'], ['^', 'Số điểm', '0,5', '', '0,5', '', '', '1']])), T5);
    expect(r.matrix.subject).toBe('tieng-viet');
    expect(cell(r.matrix, 0, 2)).toMatchObject({ tn: 1, tl: 1, points: 0.5, pointsTl: 1 });
    expect(r.notes.join()).toMatch(/Kiến thức zzz qqq/);
  });

  it('chữ dán / AI chép bằng dấu | : ô trống bên dưới thuộc mạch ở trên', () => {
    const r = parseMatrixDoc(docFromText(['Ma trận đề kiểm tra Toán 5 cuối kì 2', '', '| Mạch kiến thức | | Mức 1 | Mức 1 | Mức 2 | Mức 2 | Mức 3 | Mức 3 |', '|---|---|---|---|---|---|---|---|', '| | | TN | TL | TN | TL | TN | TL |', '| Tỉ số phần trăm | Số câu | 2 | | 2 | 1 | | 1 |', '| | Số điểm | 1 | | 1 | 1 | | 1 |', '| Hình học | Số câu | 2 | | | 1 | | 1 |', '| | Số điểm | 2 | | | 2 | | 2 |'].join('\n')), T5);
    expect(r.matrix.termId).toBe('CN');
    expect(show(r.matrix)).toEqual(['Tỉ số phần trăm: 2/0×0.5 2/1×0.5|1 0/1×1', 'Hình học: 2/0×1 0/1×2 0/1×2']);
    expect(matrixTotals(r.matrix).points).toBe(10);
  });

  it('không có bảng, hoặc bảng khác → báo rõ, không đoán bừa', () => {
    expect(() => parseMatrixDoc(doc(['Đề kiểm tra']), T5)).toThrow(MatrixFileError);
    expect(() => parseMatrixDoc(doc([], grid([['Câu', '1', '2', '3'], ['Đáp án', 'A', 'B', 'C']])), T5)).toThrow(/cột mức độ/);
    expect(() => parseMatrixDoc(doc([], grid([['Họ và tên', 'Điểm Toán', 'Điểm TV'], ['An', '9', '8']])), T5)).toThrow(MatrixFileError);
  });

  it('tổng trong tệp khác tổng máy cộng → nhắc đối chiếu', () => {
    const r = parseMatrixDoc(doc([], grid([['Mạch', '', 'Mức 1', 'Mức 2', 'Mức 3', 'Tổng'], ['Phân số', 'Số câu', '2TN', '1TL', '1TL', '4'], ['^', 'Số điểm', '1', '2', '2', '5'], ['Tổng', 'Số điểm', '1', '2', '2', '10']])), T5);
    expect(r.notes.join()).toMatch(/tổng 10 điểm, máy cộng được 5 điểm/);
  });
});

describe('phần đầu đề', () => {
  it('nhận kì, thời gian', () => {
    expect(detectExamMeta(['ĐỀ KIỂM TRA ĐỊNH KÌ CUỐI HỌC KÌ II – NĂM HỌC 2026 – 2027', 'MÔN: TOÁN – LỚP 4 | Thời gian làm bài: 40 phút'])).toEqual({ subject: 'toan', grade: 4, termId: 'CN', durationMin: 40 });
    expect(detectExamMeta(['Kiểm tra GKII Toán 3 (35 phút)'])).toMatchObject({ termId: 'GK2', durationMin: 35, grade: 3 });
    expect(detectExamMeta(['Phiếu bài tập', 'Cuối năm học 2026'])).not.toHaveProperty('durationMin');
  });
  it('kĩ năng theo mã ghi trong tệp được ưu tiên', () => {
    expect(matchRowSkills({ topic: 'Bất kì', desc: ['T5.STP.DOC-VIET; T5.STP.SO-SANH'] }, 'toan', 5)).toEqual({ skills: ['T5.STP.DOC-VIET', 'T5.STP.SO-SANH'], by: 'ma' });
  });
});

describe('tệp mẫu và tải ma trận về: đọc lại phải ra đúng như cũ', () => {
  const same = (a: ExamMatrix, b: ExamMatrix) => {
    expect(a.rows.map((r) => r.label)).toEqual(b.rows.map((r) => r.label));
    expect(show(a)).toEqual(show(b));
    expect(a).toMatchObject({ subject: b.subject, grade: b.grade, termId: b.termId, durationMin: b.durationMin });
  };
  for (const kind of ['ma-tran', 'dac-ta'] as const) for (const [subject, grade] of [['toan', 5], ['toan', 2], ['tieng-viet', 5]] as const) {
    it(`mẫu ${kind} ${subject} ${grade}: Excel và Word`, () => {
      const want = sampleMatrix(subject, grade);
      expect(matrixTotals(want).points).toBe(10);
      for (const [name, bytes] of [['a.xlsx', buildMatrixTemplateXlsx(kind, subject, grade)], ['a.docx', buildMatrixTemplateDocx(kind, subject, grade)]] as const) {
        const r = parseMatrixDoc(readDocBytes(bytes, name), { subject: 'khoa-hoc', grade: 4 });
        expect(r.kind).toBe(kind);
        same(r.matrix, want);
        expect(r.notes).toEqual([]);
        if (kind === 'dac-ta') expect(r.matrix.rows.map((x) => x.skills)).toEqual(want.rows.map((x) => x.skills));
      }
    });
  }
  it('ma trận đang có → Excel (hai trang tính) → đọc lại', () => {
    for (const m of SEED_MATRICES) {
      const r = parseMatrixDoc(readDocBytes(buildMatrixXlsx(m), 'x.xlsx'), { subject: 'toan', grade: 1 });
      same(r.matrix, m);
      expect(r.matrix.rows.map((x) => x.skills)).toEqual(m.rows.map((x) => x.skills));
    }
  });
});
