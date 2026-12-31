import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import type { Exam, Item } from '@openedu/contracts';
import { SEED_ITEMS } from '../seed';
import {
  EXAM_EXTRA_ITEMS,
  MATRIX_TOAN4_CK1,
  applyOptionOrder,
  baseNumbers,
  buildCodes,
  buildKeyDoc,
  buildPaperDoc,
  cleanCodesConfig,
  cleanPrintSetup,
  codeItems,
  codesAnswerTable,
  copyExamFor,
  examFacets,
  filterExams,
  defaultPrintSetup,
  generatePaper,
  itemKeyShort,
  itemKeyText,
  orderPaper,
} from '../exam';
import { buildExamDocx } from '../exam/word';

const BANK: Item[] = [...SEED_ITEMS, ...EXAM_EXTRA_ITEMS];
const items = Object.fromEntries(BANK.map((i) => [i.id, i]));
const { paper } = generatePaper(MATRIX_TOAN4_CK1, BANK, { seed: 5 });
const exam: Exam = {
  id: 'ex-1', title: 'Kiểm tra cuối kì I', subject: MATRIX_TOAN4_CK1.subject, grade: MATRIX_TOAN4_CK1.grade, termId: 'CK1', classId: 'c', durationMin: 40,
  openAt: '2026-12-20T01:00:00Z', closeAt: '2026-12-21T01:00:00Z', resultsPolicy: 'immediate', maxAttempts: 1, onlineVariants: 'AB', fullscreenPrompt: false,
  status: 'draft', rows: MATRIX_TOAN4_CK1.rows, paper,
  essays: [{ id: 'tl1', prompt: 'Giải bài toán có lời văn.', points: 2, guide: 'Lời giải 0,5 đ; phép tính 1 đ; đáp số 0,5 đ', allowText: true, allowFiles: true, lines: 6 }],
};

const setup0 = defaultPrintSetup(exam, { schoolName: 'Trường Tiểu học Hoà Bình' });

describe('trộn mã đề', () => {
  const cfg = cleanCodesConfig({ count: 6, first: 101, shuffle: 'part', shuffleOptions: true, seed: 42 }, exam);
  const codes = buildCodes(exam, cfg, items);
  it('6 mã khác nhau, cùng bộ câu; TN trước TL; xác định theo seed', () => {
    expect(codes.map((c) => c.code)).toEqual(['101', '102', '103', '104', '105', '106']);
    const sig = codes.map((c) => c.slots.map((s) => s.id).join());
    expect(new Set(sig).size).toBe(6);
    const base = paper.A.filter((s) => s.itemId).map((s) => s.id).sort();
    for (const c of codes) {
      expect(c.slots.map((s) => s.id).sort()).toEqual(base);
      expect(c.slots.map((s) => s.no)).toEqual(c.slots.map((_, i) => i + 1));
      const firstTl = c.slots.findIndex((s) => s.qtype === 'tl');
      if (firstTl >= 0) expect(c.slots.slice(firstTl).every((s) => s.qtype === 'tl')).toBe(true);
    }
    expect(buildCodes(exam, cfg, items)).toEqual(codes);
    expect(buildCodes(exam, { ...cfg, seed: 43 }, items).map((c) => c.slots.map((s) => s.id).join())).not.toEqual(sig);
  });
  it('đảo đáp án: chữ cái đáp án đi theo, nội dung giữ nguyên', () => {
    const c = codes[0]!;
    const ids = Object.keys(c.options);
    expect(ids.length).toBeGreaterThan(0);
    const it = items[ids[0]!]!;
    const moved = applyOptionOrder(it, c.options[it.id]);
    const text = (x: Item) => (x.payload as { options: { id: string; text?: string }[] }).options.find((o) => o.id === (x.key as { correct: string }).correct)?.text;
    expect(text(moved)).toBe(text(it));
    const map = codeItems(c, items);
    expect(itemKeyShort(map[it.id]!)).toMatch(/^[A-H]$/);
  });
  it('không xáo + không đảo → giống đề gốc', () => {
    const [c] = buildCodes(exam, { ...cfg, count: 1, shuffle: 'none', shuffleOptions: false }, items);
    expect(c!.slots.map((s) => s.id)).toEqual(paper.A.filter((s) => s.itemId).map((s) => s.id));
    expect(c!.options).toEqual({});
  });
  it('xáo trong nhóm (theo mức): mức không đổi ở từng vị trí', () => {
    const ex2 = { ...exam, setup: { sort: 'level' as const } };
    const lv = (list: { level: number }[]) => list.map((s) => s.level).join();
    const sorted = { ...ex2, paper: orderPaper(paper, exam.rows, 'level') };
    for (const c of buildCodes(sorted, { ...cfg, shuffle: 'group' }, items)) expect(lv(c.slots)).toBe(lv(sorted.paper.A.filter((s) => s.itemId)));
  });
  it('giới hạn cấu hình', () => {
    expect(cleanCodesConfig({ count: 50, first: -3 }, exam)).toMatchObject({ count: 10, first: 1 });
  });
});

describe('trang in + Word', () => {
  const setup = defaultPrintSetup(exam, { schoolName: 'Trường Tiểu học Hoà Bình' });
  it('mặc định từ trường + kì + năm học', () => {
    expect(setup.school).toBe('TRƯỜNG TIỂU HỌC HOÀ BÌNH');
    expect(setup.examName).toBe('BÀI KIỂM TRA CUỐI HỌC KÌ I');
    expect(setup.schoolYear).toBe('Năm học 2026 – 2027');
    expect(cleanPrintSetup({ fontSize: 99 as 12, margins: 'x' as 'vua' }, exam).fontSize).toBe(13);
  });
  it('đề in: phần I trắc nghiệm, phần II tự luận (có câu GV chấm cuối); đáp án cùng số câu', () => {
    const doc = buildPaperDoc(exam, paper.A, items, setup, 'A', 'Đề A');
    expect(doc.parts[0]!.title).toBe('PHẦN I. TRẮC NGHIỆM');
    const all = doc.parts.flatMap((p) => p.questions);
    expect(all.map((q) => q.no)).toEqual(all.map((_, i) => i + 1));
    expect(all.at(-1)).toMatchObject({ kind: 'essay', points: 2, lines: 6 });
    expect(doc.total).toBe(12);
    const key = buildKeyDoc(doc, items, exam.essays, true);
    expect(key.rows.length).toBe(all.length);
    expect(key.rows.at(-1)!.guide).toContain('Lời giải');
  });
  it('xuất .docx: mỗi mã một phần, có đáp án và bảng tổng hợp', async () => {
    const cfg = cleanCodesConfig({ count: 2, first: 101, seed: 1 }, exam);
    const codes = buildCodes(exam, cfg, items);
    const bn = baseNumbers(exam, 'A');
    const papers = codes.map((c) => ({ c, map: codeItems(c, items) })).map(({ c, map }) => ({ doc: buildPaperDoc(exam, c.slots, map, setup, c.code, `Mã đề ${c.code}`, bn), map }));
    const keys = papers.map((p) => buildKeyDoc(p.doc, p.map, exam.essays, true));
    const summary = codesAnswerTable(codes.map((c, i) => ({ code: c.code, slots: c.slots, items: papers[i]!.map })));
    expect(summary.rows.length).toBe(paper.A.filter((s) => s.itemId).length);
    const bytes = await buildExamDocx({ setup, papers: papers.map((p) => p.doc), keys, summary, title: exam.title });
    const z = unzipSync(bytes);
    const xml = strFromU8(z['word/document.xml']!);
    expect(xml).toContain('Mã đề 101');
    expect(xml).toContain('Mã đề 102');
    expect(xml).toContain('HẾT');
    expect(xml).toContain('BẢNG ĐÁP ÁN CÁC MÃ ĐỀ');
    expect(xml).toContain('ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM');
    expect(strFromU8(z['word/styles.xml']!)).toContain('Times New Roman');
    expect(Object.keys(z).some((k) => k.startsWith('word/footer'))).toBe(true);
  });
  it('đáp án câu điền chỗ trống: không in mã chỗ trống của máy, đúng thứ tự trong câu', () => {
    const fill = (passage: string, blanks: Record<string, string[]>) => ({ ...BANK[0]!, type: 'FILL_IN_PASSAGE', payload: { passage }, key: { blanks } }) as unknown as Item;
    expect(itemKeyText(fill('1/2 + 1/4 = {{b1}}', { b1: ['3/4', '0,75'] }))).toBe('3/4 hoặc 0,75');
    expect(itemKeyText(fill('{{b2}} m = {{b1}} cm', { b1: ['250'], b2: ['2,5'] }))).toBe('chỗ 1: 2,5; chỗ 2: 250');
  });
  it('câu tự luận có ý a, b, c: mỗi ý một đoạn trong Word, không dồn vào một dòng', async () => {
    const many: Exam = { ...exam, essays: [{ ...exam.essays![0]!, prompt: 'Đặt tính rồi tính:\na) 24,5 + 3,75\nb) 12,5 × 4' }] };
    const doc = buildPaperDoc(many, paper.A, items, setup, '', '');
    const xml = strFromU8(unzipSync(await buildExamDocx({ setup, papers: [doc], keys: [], title: many.title }))['word/document.xml']!);
    const lines = [...xml.matchAll(/<w:p[ >].*?<\/w:p>/gs)].map((m) => [...m[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((t) => t[1]).join(''));
    expect(lines.some((l) => l.endsWith('Đặt tính rồi tính:'))).toBe(true);
    expect(lines).toContain('a) 24,5 + 3,75');
    expect(lines).toContain('b) 12,5 × 4');
  });
});

describe('ngân hàng đề: lọc + nhân bản', () => {
  const now = Date.parse('2026-12-20T05:00:00Z');
  const list: Exam[] = [
    exam,
    { ...exam, id: 'ex-2', title: 'Giữa kì II Tiếng Việt', subject: 'tieng-viet' as Exam['subject'], termId: 'GK2', openAt: '2026-03-10T01:00:00Z', closeAt: '2026-03-11T01:00:00Z', status: 'published' },
    { ...exam, id: 'ex-3', title: 'Ôn tập', termId: undefined, classId: 'c2', status: 'published', openAt: '2026-12-19T01:00:00Z', closeAt: '2026-12-25T01:00:00Z' },
  ];
  it('lọc theo từ khoá (không dấu), môn, kì, năm học, trạng thái', () => {
    expect(filterExams(list, { q: 'on tap' }).map((e) => e.id)).toEqual(['ex-3']);
    expect(filterExams(list, { subject: 'toan' as Exam['subject'] }).map((e) => e.id)).toEqual(['ex-1', 'ex-3']);
    expect(filterExams(list, { termId: 'CK1' }).map((e) => e.id)).toEqual(['ex-1']);
    expect(filterExams(list, { year: '2025-2026' }).map((e) => e.id)).toEqual(['ex-2']);
    expect(filterExams(list, { state: 'open' }, now).map((e) => e.id)).toEqual(['ex-3']);
    expect(filterExams(list, { state: 'draft' }, now).map((e) => e.id)).toEqual(['ex-1']);
    expect(examFacets(list)).toMatchObject({ terms: ['CK1', 'GK2'], years: ['2026-2027', '2025-2026'], classIds: ['c', 'c2'] });
  });
  it('bản sao cho lớp khác: id mới, bỏ HS riêng, chưa công bố, nhớ đề gốc', () => {
    const c = copyExamFor({ ...exam, studentIds: ['u1'], releasedAt: '2026-01-01T00:00:00Z', createdBy: 'gv' }, 'c9', { status: 'published' });
    expect(c).toMatchObject({ id: '', classId: 'c9', status: 'published', releasedAt: null, setup: { copyOf: 'ex-1' }, title: exam.title });
    expect(c.studentIds).toBeUndefined();
    expect(c.createdBy).toBeUndefined();
    expect(c.paper).toEqual(exam.paper);
    expect(c.essays).toEqual(exam.essays);
    expect(copyExamFor({ ...c, id: 'ex-9' }, 'c8', { status: 'draft', openAt: 'x', closeAt: 'y' }).setup?.copyOf).toBe('ex-1');
  });
});

describe('đề có bài đọc (đọc hiểu)', () => {
  // Bài đọc gồm 2 câu trắc nghiệm của đề (lấy 2 câu TN đầu tiên đề A, đặt cách xa nhau trong đề).
  const tn = paper.A.filter((s) => s.itemId && s.qtype === 'tn');
  const tl = paper.A.filter((s) => s.itemId && s.qtype === 'tl');
  const [a, b] = [tn[0]!, tn[tn.length - 1]!];
  const psg = { id: 'ps1', title: 'Mùa gặt', genre: 'van-xuoi' as const, body: 'Đoạn một.\nĐoạn hai.', subject: 'tieng-viet' as const, grade: 4 as const, topics: [], itemIds: [b.itemId!, a.itemId!], glossary: [{ term: 'gặt', meaning: 'cắt lúa' }] };
  const scattered = { ...paper, A: [a, ...tn.slice(1, -1), b, ...tl] };
  it('câu cùng bài đọc đứng liền nhau ở chỗ câu đầu tiên, theo thứ tự trong bài đọc; phần nào giữ phần đó', async () => {
    const { groupSlotsByPassage } = await import('../exam');
    const out = groupSlotsByPassage(scattered.A, [psg]);
    expect(out.slice(0, 2).map((s) => s.itemId)).toEqual([b.itemId, a.itemId]);
    expect(out.map((s) => s.id).sort()).toEqual(scattered.A.map((s) => s.id).sort());
    expect(out.slice(-tl.length).every((s) => s.qtype === 'tl')).toBe(true);
    expect(groupSlotsByPassage(scattered.A, [])).toBe(scattered.A);
  });
  it('đề in: bài đọc in trước câu đầu tiên của bài, có dòng dẫn "từ câu … đến câu …"; Word có bài đọc', async () => {
    const { passageLead } = await import('../exam');
    const doc = buildPaperDoc(exam, scattered.A, items, setup0, 'A', 'Đề A', undefined, [psg]);
    const qs = doc.parts[0]!.questions;
    const first = qs[0]!;
    expect(first.kind === 'item' && first.passage).toMatchObject({ title: 'Mùa gặt', from: 1, to: 2, blocks: [['Đoạn một.'], ['Đoạn hai.']] });
    expect(qs.slice(1).some((q) => q.kind === 'item' && q.passage)).toBe(false);
    expect(passageLead((first as { passage: Parameters<typeof passageLead>[0] }).passage)).toBe('Đọc bài sau và trả lời các câu từ 1 đến 2:');
    const bytes = await buildExamDocx({ setup: setup0, papers: [doc], keys: [buildKeyDoc(doc, items, exam.essays, true)], title: exam.title });
    const xml = strFromU8(unzipSync(bytes)['word/document.xml']!);
    expect(xml).toContain('Mùa gặt');
    expect(xml).toContain('Đọc bài sau và trả lời các câu từ 1 đến 2:');
    expect(xml).toContain('cắt lúa');
  });
  it('mã đề: trộn xong câu cùng bài đọc vẫn liền nhau; số câu gốc theo đề gốc đã nhóm', () => {
    const ex = { ...exam, paper: scattered };
    const cfg = cleanCodesConfig({ count: 4, first: 101, shuffle: 'part', seed: 9 }, ex);
    for (const c of buildCodes(ex, cfg, items, [psg])) {
      const i = c.slots.findIndex((s) => s.itemId === b.itemId);
      expect(c.slots[i + 1]?.itemId).toBe(a.itemId);
    }
    const bn = baseNumbers(ex, 'A', [psg]);
    expect([bn[b.id], bn[a.id]]).toEqual([1, 2]);
  });
  it('câu "Trả lời viết" → câu tự luận của đề (hướng dẫn chấm = đáp án mẫu + ý cần có)', async () => {
    const { essayFromItem } = await import('../exam');
    const it = { id: 'or1', type: 'OPEN_RESPONSE', grade: 4, subject: 'tieng-viet', prompt: { text: 'Em thích hình ảnh nào? Vì sao?' }, payload: { lines: 3 }, key: { sample: 'Em thích cánh đồng.', criteria: 'Nêu hình ảnh ½ đ; lí do ½ đ.' } } as unknown as Item;
    const e = essayFromItem(it, 1, 'Mùa gặt');
    expect(e.prompt).toBe('(Dựa vào bài đọc “Mùa gặt”) Em thích hình ảnh nào? Vì sao?');
    expect(e.guide).toBe('Đáp án mẫu: Em thích cánh đồng.\nÝ cần có / cách cho điểm: Nêu hình ảnh ½ đ; lí do ½ đ.');
    expect([e.points, e.lines, e.allowText, e.allowFiles]).toEqual([1, 6, true, true]);
  });
});
