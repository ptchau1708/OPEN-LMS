import { describe, expect, it } from 'vitest';
import { groupByPassage, orderByPassage, passageBlocks, passageError, passageLength, passageSpeech, passageWords, TEACHER_GRADED_TYPES, type Item, type Passage } from '@openedu/contracts';
import { isComplete, scoreItem } from '@openedu/activity-engine';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { getDocHieuService } from '../dochieu';
import { PASSAGE_SEED } from '../seed/items-dochieu';
import { rightAnswer } from '../onthi/seed';

const P = (o: Partial<Passage>): Passage => ({ id: 'p', title: 'T', genre: 'van-xuoi', body: '', subject: 'tieng-viet', grade: 5, topics: [], itemIds: [], ...o });

describe('Bài đọc — chia đoạn, nhóm câu', () => {
  it('văn xuôi: mỗi dòng một đoạn; thơ: khổ cách nhau bằng dòng trống', () => {
    expect(passageBlocks(P({ body: 'Đoạn một.\n\nĐoạn hai.\nĐoạn ba.' })).map((b) => [b.no, b.lines.length])).toEqual([[1, 1], [2, 1], [3, 1]]);
    const poem = passageBlocks(P({ genre: 'tho', body: 'a\nb\n\nc\nd\ne' }));
    expect(poem.map((b) => b.lines)).toEqual([['a', 'b'], ['c', 'd', 'e']]);
    expect(passageWords(P({ body: 'Tháng mười, lúa chín rộ.' }))).toBe(5);
    expect(passageLength(P({ body: 'ngắn' }))).toBe('ngan');
    expect(passageSpeech(P({ title: 'Hạt mưa', genre: 'tho', body: 'a\nb', author: 'Theo X' }))).toBe('Hạt mưa. a, b. Theo X');
  });

  it('nhóm câu theo bài đọc, giữ thứ tự; sắp câu cùng bài đọc liền nhau', () => {
    const ps = [P({ id: 'p1', itemIds: ['a', 'b', 'c'] }), P({ id: 'p2', itemIds: ['x'] })];
    const g = groupByPassage(['a', 'b', 'q', 'x', 'c'].map((id) => ({ id })), ps);
    expect(g.map((x) => [x.passage?.id ?? '-', x.items.map((i) => i.id).join(''), x.start])).toEqual([['p1', 'ab', 0], ['-', 'q', 2], ['p2', 'x', 3], ['p1', 'c', 4]]);
    expect(orderByPassage(['q', 'c', 'x', 'a'], ps)).toEqual(['q', 'a', 'c', 'x']);
  });

  it('kiểm tra bài đọc', () => {
    expect(passageError(P({ title: 'A', body: 'x' }))).toBeNull();
    expect(passageError(P({ title: ' ', body: 'x' }))).toMatch(/tên/);
    expect(passageError(P({ title: 'A', body: '' }))).toMatch(/nội dung/);
    expect(passageError(P({ title: 'A', body: 'x', itemIds: ['a', 'a'] }))).toMatch(/lặp/);
  });
});

describe('Đọc hiểu — chế độ demo', () => {
  const make = () => new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });

  it('bài đọc mẫu: câu có thật, có gợi ý + lời giải, làm đúng hết được', async () => {
    const ds = make();
    for (const p of PASSAGE_SEED) {
      const items = await ds.getItems(p.itemIds);
      expect(items.map((i) => i.id).sort(), p.id).toEqual([...p.itemIds].sort());
      for (const it of items) {
        expect(!!it.hint && !!it.explanation, it.id).toBe(true);
        const r = rightAnswer(it);
        expect(r, it.id).toBeTruthy();
        // Câu "Trả lời viết" do thầy/cô chấm: chỉ cần viết xong là đủ.
        expect(isComplete(it, r!) && (TEACHER_GRADED_TYPES.includes(it.type) || scoreItem(it, r!).correct), it.id).toBe(true);
      }
    }
  });

  it('thầy/cô: danh sách, soạn, mỗi câu một bài đọc, xoá; HS lấy bài đọc của câu', async () => {
    const ds = make();
    await ds.signIn('thayquang', '123456');
    const svc = getDocHieuService(ds);
    expect((await svc.list({ grade: 5 })).map((p) => p.id)).toEqual(['ps-tv5-mua-gat']);
    const p = await svc.save({ title: 'Bài mới', genre: 'thong-tin', body: 'Một.\nHai.', subject: 'tieng-viet', grade: 5, topics: ['Đọc'], itemIds: ['ot-tv5-l-n'] });
    expect(p.createdByName).toBe('Thầy Quang');
    await expect(svc.save({ title: 'Lấn', genre: 'van-xuoi', body: 'x', subject: 'tieng-viet', grade: 5, topics: [], itemIds: ['dh-tv5-lua-1'] })).rejects.toThrow(/Mùa gặt ở quê em/);
    await svc.remove(p.id);
    expect((await svc.list()).some((x) => x.id === p.id)).toBe(false);

    await ds.signOut();
    await ds.signIn('khang5a1', '123456');
    const got = await svc.forItems(['dh-tv5-lua-3', 'it-toan5-doc-stp']);
    expect(got.map((x) => x.title)).toEqual(['Mùa gặt ở quê em']);
    expect(got[0].createdBy).toBeUndefined();
    await expect(svc.list()).rejects.toThrow(/thầy\/cô/);
  });
});

describe('Đọc hiểu — đọc tệp', () => {
  it('mẫu Word đọc hiểu: 2 bài đọc (văn xuôi + thơ), 7 câu đều sẵn sàng (có câu viết thầy/cô chấm), có gói, câu thuộc đúng bài đọc', async () => {
    const { buildDocHieuTemplateDocx, docxToText, parseQuestionText, draftStatus } = await import('../import');
    const res = parseQuestionText(docxToText(buildDocHieuTemplateDocx()).text, { grade: 5, subject: 'toan' }, 'docx');
    expect(res.drafts).toHaveLength(7);
    expect(res.drafts.map(draftStatus)).toEqual(Array(7).fill('ready'));
    expect(res.drafts.every((d) => d.item.subject === 'tieng-viet' && d.item.grade === 4)).toBe(true);
    expect(res.drafts.map((d) => d.passage?.title)).toEqual([...Array(5).fill('Buổi sáng ở chợ quê'), 'Cánh diều', 'Cánh diều']);
    const or = res.drafts[4].item as Extract<Item, { type: 'OPEN_RESPONSE' }>;
    expect([or.type, or.difficulty, !!or.key?.sample, !!or.key?.criteria]).toEqual(['OPEN_RESPONSE', 'van-dung', true, true]);
    expect(res.drafts.every((d) => d.pack?.title === 'Đọc hiểu tuần 12 (ví dụ)' && d.pack.topics?.join() === 'Đọc')).toBe(true);
    const p1 = res.drafts[0].passage!;
    expect([p1.genre, p1.author, p1.glossary?.length, p1.body.split('\n').length]).toEqual(['van-xuoi', 'Theo OPEN-EDU', 2, 4]);
    const p2 = res.drafts[6].passage!;
    expect([p2.genre, p2.body.split('\n\n').length]).toEqual(['tho', 2]);
    expect(res.drafts[2].item.type === 'SHORT_ANSWER' && res.drafts[2].item.key?.accepted).toEqual(['thưa dần', 'ít người dần', 'vắng dần']);
    expect(res.drafts.every((d) => !!d.item.hint && !!d.item.explanation)).toBe(true);
  });

  it('dán đề: câu sau "Hết bài đọc" không thuộc bài đọc; không ghi thể loại thì tự đoán thơ', async () => {
    const { parseQuestionText } = await import('../import');
    const r = parseQuestionText('Bài đọc: Mưa\nMưa rơi tí tách\nMưa rơi lộp độp\nCây xanh mát rượi\nĐất vui reo hò\nCâu 1: Mưa rơi thế nào?\nĐáp án: tí tách\nHết bài đọc\nCâu 2: 2 + 2 = ?\nĐáp án: 4', { grade: 3, subject: 'tieng-viet' });
    expect(r.drafts.map((d) => d.passage?.genre ?? '-')).toEqual(['tho', '-']);
  });
});
