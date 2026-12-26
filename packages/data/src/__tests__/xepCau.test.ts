import { describe, expect, it } from 'vitest';
import type { Item, ItemPlace } from '@openedu/contracts';
import { itemTerm, movePlace, parseTerm, placeOf, planMove, termInTitle, termsFromPacks, termTagOf, withPlace, withTermTag } from '../items/xep';
import { readXlsx as readBook } from '../export/xlsx';
import { buildDocHieuTemplateXlsx, exportItemsXlsx, parseQuestionText, readXlsx, rowsToDrafts } from '../import';
import { DemoDataSource } from '../demo/DemoDataSource';
import { SupabaseDataSource } from '../supabase/SupabaseDataSource';

const cau = (o: Partial<Item> = {}): Item => ({
  id: 'c1', type: 'SHORT_ANSWER', grade: 5, subject: 'toan', prompt: { text: '2 + 3 = ?' }, payload: {}, key: { accepted: ['5'] },
  skills: ['T5.DL.VAN-TOC'], tags: ['onthi:tn'], difficulty: 'ket-noi', ...o,
} as Item);

describe('học kì của câu', () => {
  it('đọc chữ thầy/cô ghi và tên gói', () => {
    expect(['1', 'HK2', 'học kì II', 'Học kỳ 1', 'kì 2'].map(parseTerm)).toEqual([1, 2, 2, 1, 2]);
    expect(['', '3', 'cả năm', '12'].map(parseTerm)).toEqual([undefined, undefined, undefined, undefined]);
    expect(termInTitle('Toán 5 HK2 – Bài 36. Tỉ số')).toBe(2);
    expect(termInTitle('Ôn tập cuối học kì I')).toBe(1);
    expect(termInTitle('Ôn HK1 và HK2')).toBeUndefined();
    expect(termInTitle('Bài 12. Số thập phân')).toBeUndefined();
  });
  it('thẻ của câu được ưu tiên hơn tên gói; hai gói nói khác nhau thì không đoán', () => {
    const m = termsFromPacks([{ title: 'HK2 – Bài 1', itemIds: ['a', 'b', 'c'] }, { title: 'Ôn học kì 1', itemIds: ['c'] }]);
    expect(itemTerm({ id: 'a' }, m)).toBe(2);
    expect(itemTerm({ id: 'a', tags: ['hk:1'] }, m)).toBe(1);
    expect(itemTerm({ id: 'b', tags: ['hk:0'] }, m)).toBeUndefined();
    expect(itemTerm({ id: 'c' }, m)).toBeUndefined();
    expect(withTermTag(['x', 'hk:1'], 2)).toEqual(['x', 'hk:2']);
    expect(withTermTag(['x', 'hk:1'], undefined)).toEqual(['x']);
  });
});

describe('chuyển câu sang chỗ khác', () => {
  const old = placeOf(cau());
  it('đổi học kì, mức độ: các thẻ khác giữ nguyên, thẻ muc: cũ bỏ đi', () => {
    expect(movePlace({ ...old, tags: ['onthi:tn', 'muc:1', 'hk:1'] }, { term: 2, difficulty: 'van-dung' })).toMatchObject({ tags: ['onthi:tn', 'hk:2'], difficulty: 'van-dung', skills: old.skills });
  });
  it('chuyển hẳn hoặc gắn thêm kĩ năng', () => {
    const moi = movePlace({ ...old, skill: 'chữ cũ' }, { skill: 'T5.DL.CHUYEN-DONG' });
    expect([moi.skills, moi.skill]).toEqual([['T5.DL.CHUYEN-DONG'], undefined]);
    expect(movePlace(old, { skill: 'T5.DL.CHUYEN-DONG', keepSkills: true }).skills).toEqual(['T5.DL.CHUYEN-DONG', 'T5.DL.VAN-TOC']);
  });
  it('sang môn khác: môn, lớp theo kĩ năng mới; không chọn kĩ năng thì bỏ kĩ năng môn cũ', () => {
    expect(movePlace(old, { skill: 'KH5.VK.VI-KHUAN', keepSkills: true })).toMatchObject({ subject: 'khoa-hoc', grade: 5, skills: ['KH5.VK.VI-KHUAN'] });
    expect(movePlace(old, { grade: 4 })).toMatchObject({ subject: 'toan', grade: 4, skills: [] });
  });
  it('ghi chỗ mới vào câu đang sửa dở: đề bài vừa gõ còn nguyên, hoàn tác về đúng chỗ cũ', () => {
    const dang = cau({ prompt: { text: 'Đề vừa sửa' } } as Partial<Item>);
    const p = planMove([cau()], { skill: 'KH5.VK.VI-KHUAN', term: 1 });
    const moi = withPlace(dang, p.next[0]);
    expect([moi.prompt.text, moi.subject, moi.skills, moi.tags]).toEqual(['Đề vừa sửa', 'khoa-hoc', ['KH5.VK.VI-KHUAN'], p.next[0].tags]);
    expect(placeOf(withPlace(moi, p.before[0]))).toEqual(placeOf(cau()));
  });
  it('chỉ ghi câu thật sự đổi, kèm chỗ cũ để hoàn tác', () => {
    const p = planMove([cau(), cau({ id: 'c2', tags: ['hk:2'] })], { term: 2 });
    expect(p.next.map((x) => x.id)).toEqual(['c1']);
    expect(p.before).toEqual([old]);
  });
});

describe('ghi vào kho', () => {
  it('bản trình diễn: đổi rồi hoàn tác, đáp án còn nguyên', async () => {
    const ds = new DemoDataSource();
    const it0 = await ds.saveItem(cau({ id: 'xep-1' }));
    const p = planMove([it0], { term: 1, skill: 'T5.DL.THE-TICH' });
    expect(await ds.setItemPlaces([...p.next, { ...p.next[0], id: 'khong-co' }])).toEqual({ done: ['xep-1'], denied: ['khong-co'] });
    const it1 = (await ds.getItem('xep-1'))!;
    expect([termTagOf(it1), it1.skills, it1.key]).toEqual([1, ['T5.DL.THE-TICH'], { accepted: ['5'] }]);
    await ds.setItemPlaces(p.before);
    expect(placeOf((await ds.getItem('xep-1'))!)).toEqual(p.before[0]);
  });

  /** Máy chủ giả: ghi lại thứ tự lệnh; câu "nguoi-khac…" bị RLS bỏ qua như thật. */
  const fake = () => {
    const log: { t: string; op: string; ids: string[]; v?: unknown; not?: string }[] = [];
    const from = (t: string) => {
      const q: { t: string; op: string; ids: string[]; v?: unknown; not?: string } = { t, op: '', ids: [] };
      const run = () => { log.push(q); return { data: q.ids.filter((id) => !id.startsWith('nguoi-khac')).map((id) => ({ id })), error: null }; };
      const b = {
        update: (v: unknown) => { q.op = 'update'; q.v = v; return b; },
        upsert: (v: { item_id: string }[]) => { q.op = 'upsert'; q.v = v; q.ids = v.map((x) => x.item_id); return Promise.resolve(run()); },
        delete: () => { q.op = 'delete'; return b; },
        in: (_c: string, ids: string[]) => { q.ids = ids; return b; },
        not: (_c: string, _o: string, v: string) => { q.not = v; return b; },
        select: () => Promise.resolve(run()),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return b;
    };
    return { log, ds: new SupabaseDataSource({ from } as never) };
  };
  it('máy chủ thật: chia lô 100 câu, thêm kĩ năng mới trước khi bỏ cũ, câu của người khác báo lại', async () => {
    const { log, ds } = fake();
    const rows: ItemPlace[] = [...Array.from({ length: 230 }, (_, i) => `c${i}`), 'nguoi-khac-1'].map((id) => ({ id, subject: 'toan', grade: 5, tags: ['hk:2'], skills: ['T5.DL.THE-TICH'] }));
    const r = await ds.setItemPlaces(rows);
    expect([r.done.length, r.denied]).toEqual([230, ['nguoi-khac-1']]);
    expect(log.filter((x) => x.op === 'update').map((x) => x.ids.length)).toEqual([100, 100, 31]);
    expect(log.find((x) => x.op === 'update')!.v).toEqual({ subject: 'toan', grade: 5, difficulty: null, skill: null, tags: ['hk:2'] });
    const sk = log.filter((x) => x.t === 'item_skills');
    expect(sk.map((x) => x.op)).toEqual(['upsert', 'delete', 'upsert', 'delete', 'upsert', 'delete']);
    expect(sk[1].not).toBe('("T5.DL.THE-TICH")');
    expect(sk.flatMap((x) => x.ids)).not.toContain('nguoi-khac-1');
  });
  it('mã kĩ năng app chưa biết: không thêm mới, cũng không xoá mất', async () => {
    const { log, ds } = fake();
    await ds.setItemPlaces([{ id: 'a', subject: 'toan', grade: 5, tags: ['hk:2'], skills: ['T5.DL.THE-TICH', 'T5.MA-MOI-TREN-MAY-CHU'] }]);
    const sk = log.filter((x) => x.t === 'item_skills');
    expect(sk.map((x) => x.op)).toEqual(['upsert', 'delete']);
    expect(JSON.stringify(sk[0].v ?? sk[0])).not.toContain('MA-MOI-TREN-MAY-CHU');
    expect(sk[1].not).toBe('("T5.DL.THE-TICH","T5.MA-MOI-TREN-MAY-CHU")');
  });
  it('câu bỏ hết kĩ năng: chỉ xoá, không thêm', async () => {
    const { log, ds } = fake();
    await ds.setItemPlaces([{ id: 'a', subject: 'toan', grade: 5, tags: [], skills: [] }]);
    expect(log.map((x) => [x.t, x.op, x.not])).toEqual([['items', 'update', undefined], ['item_skills', 'delete', undefined]]);
  });
});

describe('nhập, xuất tệp có học kì', () => {
  const tags = (t: string) => parseQuestionText(t).drafts.map((d) => termTagOf(d.item));
  it('Word: ghi ở đầu tệp, đầu gói, hoặc riêng từng câu', () => {
    const cauHoi = (n: number, them = '') => `Câu ${n}: ${n} + 1 = ?\nDạng: Điền ngắn\nĐáp án: ${n + 1}${them}\n`;
    expect(tags(`Môn: Toán\nLớp: 5\nHọc kì: 2\n\n${cauHoi(1)}\n${cauHoi(2, '\nHọc kì: 1')}`)).toEqual([2, 1]);
    expect(tags(`Tên gói: Gói một\nHọc kỳ: 1\n\n${cauHoi(1)}\nTên gói: Gói hai\nHọc kì: II\n\n${cauHoi(1)}`)).toEqual([1, 2]);
    expect(tags(cauHoi(1))).toEqual([undefined]);
    // Câu không có dòng "Dạng:" (đề thường) cũng nhận.
    expect(tags('Câu 1: Số nào lớn nhất?\nA. 1\nB. 2\nĐáp án: B\nHọc kì: 2')).toEqual([2]);
    const la = parseQuestionText(cauHoi(1, '\nHọc kì: ba')).drafts[0];
    expect(la.notes.join()).toContain('Không hiểu học kì');
  });
  it('Excel: xuất rồi nhập lại giữ học kì; sửa cột Học kì là đổi học kì, thẻ khác còn nguyên', () => {
    const bank = [cau({ tags: ['onthi:tn', 'hk:2'] })];
    const rows = readXlsx(exportItemsXlsx(bank).bytes).rows;
    const col = rows[0].indexOf('Học kì');
    expect(rows[1][col]).toBe('2');
    const again = (v: string) => { const r = rows.map((x) => [...x]); r[1][col] = v; return rowsToDrafts(r, { grade: 5, subject: 'toan' }, bank).drafts[0].item.tags; };
    expect(again('2')).toEqual(['onthi:tn', 'hk:2']);
    expect(again('1')).toEqual(['onthi:tn', 'hk:1']);
    expect(again('')).toEqual(['onthi:tn', 'hk:2']);
  });
  it('mẫu Excel đọc hiểu: các ô ví dụ thẳng cột với tiêu đề', () => {
    const sheet = readBook(buildDocHieuTemplateXlsx()).sheets.find((x) => x.name === 'Câu hỏi')!;
    const at = (h: string) => sheet.rows.slice(1).map((r) => r[sheet.rows[0].indexOf(h)] ?? '');
    expect(at('Mã bài đọc')).toEqual(['BD1', 'BD1', 'BD1', 'BD1']);
    expect(at('Học kì')).toEqual(['', '', '', '']);
  });
  it('đề bài mở đầu bằng chữ "Hộp … :" không bị hiểu là nhóm xếp thẻ', () => {
    const one = parseQuestionText('Câu 1: Hộp bánh dài 20 cm, rộng 10 cm, cao 5 cm. Thể tích khoảng:\nDạng: Chọn 1 đáp án\nA. 1 000 cm³\nB. 100 cm³\nĐáp án: A').drafts[0];
    expect(one.item.prompt).toEqual({ text: 'Hộp bánh dài 20 cm, rộng 10 cm, cao 5 cm. Thể tích khoảng:' });
    const nhom = parseQuestionText('Câu 1: Xếp vào nhóm\nDạng: Phân loại\nNhóm Chẵn: 2, 4\nHộp Lẻ: 1, 3').drafts[0];
    expect(nhom.review).toBeUndefined();
  });
});
