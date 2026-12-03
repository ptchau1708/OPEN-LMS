import { describe, expect, it } from 'vitest';
import { SKILL_BY_CODE } from '@openedu/contracts';
import { buildRubricTemplateDocx, buildRubricTemplateXlsx, docxToText, importRubricFile, isNoScoreText, parseRubricText, readXlsx, parseRubricRows } from '../import';

const D = { subject: 'toan' as const, grade: 4 as const, ownerId: 'u-gv' };

describe('Tiêu chí chấm từ tệp', () => {
  it('mẫu Word: 2 bộ (thang 10 + không tính điểm), đủ mô tả 3 mức, bài mẫu, dặn AI', () => {
    const r = parseRubricText(docxToText(buildRubricTemplateDocx()).text, D);
    expect(r.errors).toEqual([]);
    expect(r.drafts).toHaveLength(2);
    const [a, b] = r.drafts.map((d) => d.rubric);
    expect([a.title, a.subject, a.grade, a.maxScore, a.scoring]).toEqual(['Giải bài toán có lời văn (ví dụ)', 'toan', 5, 10, undefined]);
    expect(a.criteria.map((c) => [c.name, c.points])).toEqual([['Câu lời giải', 3], ['Phép tính', 5], ['Đáp số và trình bày', 2]]);
    expect(a.criteria[0].levels?.map((l) => [l.label, l.points])).toEqual([['Hoàn thành tốt', 3], ['Hoàn thành', 2], ['Chưa hoàn thành', 1]]);
    expect(a.modelAnswer?.split('\n')).toHaveLength(4);
    expect(a.aiNotes).toContain('sơ đồ đoạn thẳng');
    expect(r.drafts[0].warnings).toEqual([]);
    expect([b.subject, b.grade, b.scoring, b.maxScore]).toEqual(['tieng-viet', 3, 'muc', 10]);
    expect(b.criteria).toHaveLength(3);
    expect(b.criteria[0].skills).toEqual(['TV3.VIET.VIET-DOAN-TA']);
    expect(SKILL_BY_CODE['TV3.VIET.VIET-DOAN-TA']).toBeTruthy();
    expect(r.drafts[1].warnings).toEqual([]); // không tính điểm: không đòi điểm tiêu chí
  });

  it('mẫu Excel: cùng 2 bộ; cột trống ở dòng dưới là cùng bộ', () => {
    const res = importRubricFile('mau.xlsx', buildRubricTemplateXlsx(), D);
    expect(res.errors).toEqual([]);
    expect(res.drafts.map((d) => [d.rubric.title, d.rubric.criteria.length, d.rubric.scoring ?? 'diem'])).toEqual([
      ['Giải bài toán có lời văn (ví dụ)', 3, 'diem'],
      ['Viết đoạn văn tả đồ vật (ví dụ — không tính điểm)', 3, 'muc'],
    ]);
    expect(res.drafts[0].rubric.modelAnswer).toContain('Đáp số: 57 cây.');
    expect(readXlsx(buildRubricTemplateXlsx()).sheetNames).toEqual(['Tiêu chí chấm', 'Hướng dẫn']);
  });

  it('văn bản dán tự do: không có dòng tên bộ, điểm viết "– 2đ", thiếu thang → lấy tổng; cảnh báo', () => {
    const r = parseRubricText(['Chấm bài tập làm văn', 'Môn: Tiếng Việt', 'Lớp: 5', 'Tiêu chí 1: Mở bài – 2đ', 'Giới thiệu được người định tả.', 'Tiêu chí 2: Thân bài (6 điểm)', 'Tốt: tả ngoại hình và tính tình', 'Tiêu chí 3: Kết bài 2 điểm'].join('\n'), D);
    expect(r.drafts).toHaveLength(1);
    const x = r.drafts[0].rubric;
    expect(x.title).toBe('Chấm bài tập làm văn');
    expect(x.criteria.map((c) => [c.name, c.points])).toEqual([['Mở bài', 2], ['Thân bài', 6], ['Kết bài', 2]]);
    expect(x.criteria[0].description).toBe('Giới thiệu được người định tả.');
    expect(x.criteria[1].levels?.[0]).toMatchObject({ label: 'Hoàn thành tốt', points: 6 });
    expect(x.maxScore).toBe(10);
    expect(r.drafts[0].warnings.join(' ')).toContain('Không ghi thang điểm');
  });

  it('nhận biết "không tính điểm"; tệp lạ báo lỗi dễ hiểu', () => {
    expect(['Không tính điểm', 'chỉ đánh giá mức', 'T/H/C', 'Mức'].every(isNoScoreText)).toBe(true);
    expect(isNoScoreText('10')).toBe(false);
    expect(importRubricFile('a.pdf', new Uint8Array([1, 2]), D).errors[0]).toContain('Word');
    expect(parseRubricText('Chỉ có một dòng', D).errors[0]).toContain('Tiêu chí 1');
    expect(parseRubricRows([['A', 'B'], ['1', '2']], D).errors[0]).toContain('dòng tiêu đề');
  });
});
