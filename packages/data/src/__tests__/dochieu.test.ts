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
    expect((await svc.list({ grade: 5 })).map((p) => p.id).sort()).toEqual(['ps-tv5-mua-gat', 'ps-tv5-vong-doi-ech']);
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

describe('Đọc hiểu — hỗ trợ đọc (bằng chứng, câu, kĩ năng đọc)', () => {
  it('chia câu giữ nguyên chữ; câu đọc to theo đoạn / dòng thơ', async () => {
    const { splitSentences, passageSentences } = await import('@openedu/contracts');
    const line = 'Tháng mười, lúa chín rộ. Bà nói: "Con ăn đi!" Giá 3.5 nghìn… Hết';
    const parts = splitSentences(line);
    expect(parts.join('')).toBe(line);
    expect(parts.map((x) => x.trim())).toEqual(['Tháng mười, lúa chín rộ.', 'Bà nói: "Con ăn đi!"', 'Giá 3.5 nghìn…', 'Hết']);
    expect(splitSentences('')).toEqual([]);
    const s = passageSentences(P({ body: 'A một. A hai.\nB một.' }));
    expect(s.map((x) => [x.block, x.text])).toEqual([[1, 'A một.'], [1, 'A hai.'], [2, 'B một.']]);
    expect(passageSentences(P({ genre: 'tho', body: 'Dòng một\nDòng hai\n\nDòng ba' })).map((x) => x.block)).toEqual([1, 1, 2]);
  });

  it('bằng chứng: dò câu trích, làm sạch, đọc dòng "Bằng chứng:"', async () => {
    const { quoteBlock, cleanEvidence, parseEvidence } = await import('@openedu/contracts');
    const p = P({ body: 'Một hai ba.\nBà em dậy từ lúc   gà gáy.\nHết.', itemIds: ['a', 'b', 'c'] });
    expect(quoteBlock(p, '“bà em dậy từ lúc gà gáy”')).toBe(2);
    expect(quoteBlock(p, 'không có')).toBe(0);
    expect(cleanEvidence({ ...p, evidence: { a: { blocks: [3, 3, 9, 1], quote: '  x   y ' }, b: { blocks: [] }, z: { blocks: [1] } } })).toEqual({ a: { blocks: [1, 3], quote: 'x y' } });
    expect(parseEvidence('đoạn 2')).toEqual({ blocks: [2] });
    expect(parseEvidence('Đoạn 2, 4')).toEqual({ blocks: [2, 4] });
    expect(parseEvidence('khổ 1–2')).toEqual({ blocks: [1, 2] });
    expect(parseEvidence('đoạn 4 — “Mỗi hạt gạo là bao giọt mồ hôi.”')).toEqual({ blocks: [4], quote: 'Mỗi hạt gạo là bao giọt mồ hôi.' });
    expect(parseEvidence('đoạn 3: Mùi xôi đỗ thơm lừng')).toEqual({ blocks: [3], quote: 'Mùi xôi đỗ thơm lừng' });
    expect(parseEvidence('"Lúa chín vàng"')).toEqual({ blocks: [], quote: 'Lúa chín vàng' });
    expect(parseEvidence('  ')).toBeNull();
  });

  it('kĩ năng đọc: tag kn:…, đọc chữ thầy/cô ghi, đếm, nhắc lệch, gộp kết quả, nhóm cần hỗ trợ', async () => {
    const c = await import('@openedu/contracts');
    expect(c.itemSkill({ tags: ['muc:1', 'kn:suy'] })).toBe('suy');
    expect(c.itemSkill({ tags: ['kn:xyz'] })).toBeUndefined();
    expect(c.withSkillTag(['muc:2', 'kn:tim'], 'danh')).toEqual(['muc:2', 'kn:danh']);
    expect(c.withSkillTag(['kn:tim'], undefined)).toEqual([]);
    expect(['Tìm thông tin', 'suy luận', 'Hiểu ý, tổng hợp', 'Đánh giá, liên hệ', '2', 'kn:tong', 'linh tinh'].map(c.parseReadingSkill))
      .toEqual(['tim', 'suy', 'tong', 'danh', 'suy', 'tong', undefined]);
    const counts = c.skillCounts([{ tags: ['kn:tim'] }, { tags: ['kn:tim'] }, { tags: ['kn:tim'] }, { tags: ['kn:tim'] }, {}]);
    expect(counts).toEqual({ tim: 4, suy: 0, tong: 0, danh: 0, none: 1 });
    const w = c.skillWarnings(counts);
    expect(w.some((x) => /Còn 1 câu/.test(x)) && w.some((x) => /60%/.test(x)) && w.some((x) => /suy luận/.test(x)) && w.some((x) => /đánh giá/.test(x))).toBe(true);
    expect(c.skillWarnings({ tim: 1, suy: 1, tong: 1, danh: 1, none: 0 })).toEqual([]);
    expect(c.skillWarnings({ tim: 0, suy: 0, tong: 0, danh: 0, none: 3 })[0]).toMatch(/Chưa gắn/);
    const skillOf = (id: string) => (({ a: 'tim', b: 'tim', d: 'suy' }) as Record<string, import('@openedu/contracts').ReadingSkill>)[id];
    const st = c.skillStats({ a: 1, b: 0.5, d: 0, x: 1 }, skillOf);
    expect(st).toEqual([{ skill: 'tim', total: 2, score: 1.5 }, { skill: 'suy', total: 1, score: 0 }]);
    expect(c.skillPct(st[0]!)).toBe(75);
    const groups = c.skillSupportGroups([
      { studentId: 's1', name: 'An', stats: st },
      { studentId: 's2', name: 'Bình', stats: [{ skill: 'suy', total: 2, score: 1.5 }, { skill: 'tim', total: 2, score: 0.5 }] },
    ]);
    expect(groups.map((g) => [g.skill, g.students.map((s) => `${s.name} ${s.pct}`)])).toEqual([['tim', ['Bình 25']], ['suy', ['An 0']]]);
  });

  it('mẫu Word: "Em cần biết", "Kĩ năng đọc", "Bằng chứng" đọc được', async () => {
    const { buildDocHieuTemplateDocx, docxToText, parseQuestionText } = await import('../import');
    const { itemSkill } = await import('@openedu/contracts');
    const res = parseQuestionText(docxToText(buildDocHieuTemplateDocx()).text, { grade: 5, subject: 'toan' }, 'docx');
    expect(res.drafts.map((d) => itemSkill(d.item))).toEqual(['tim', 'tim', 'suy', 'tong', 'danh', 'tim', 'suy']);
    expect(res.drafts.map((d) => d.evidence?.blocks.join(',') ?? '-')).toEqual(['1', '3', '4', '4', '-', '1', '2']);
    expect(res.drafts[0].evidence?.quote).toBe('Trời vừa hửng sáng, con đường đất dẫn ra chợ quê đã rộn ràng tiếng nói cười.');
    expect(res.drafts[0].passage?.background).toMatch(/^Chợ quê là nơi/);
    expect(res.drafts[0].passage?.body.split('\n')).toHaveLength(4);
    expect(res.drafts.every((d) => d.notes.length === 0)).toBe(true);
    expect(res.drafts.every((d) => !/Kĩ năng đọc|Bằng chứng/.test(d.item.prompt.text))).toBe(true);
  });

  it('demo: HS chỉ thấy số đoạn; kết quả có câu trích khi được xem đáp án; báo cáo + hồ sơ có kĩ năng đọc', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    await ds.signIn('thayquang', '123456');
    const svc = getDocHieuService(ds);
    const full = (await svc.list({ grade: 5 }))[0]!;
    expect([full.warmup, !!full.background, full.evidence?.['dh-tv5-lua-1']?.quote]).toEqual([true, true, 'Cánh đồng trải rộng như một tấm thảm vàng khổng lồ']);
    const saved = await svc.save({ ...full, evidence: { ...full.evidence, 'dh-tv5-lua-6': { blocks: [9, 4] }, 'khong-co': { blocks: [1] } } });
    expect([saved.evidence?.['dh-tv5-lua-6'], saved.evidence?.['khong-co']]).toEqual([{ blocks: [4] }, undefined]);
    const { getQPackService } = await import('../qpack');
    const q = getQPackService(ds);
    const rep = await q.report('as-5a-dochieu');
    const phuc = rep.students.find((x) => x.studentId === 'u-phuc5a3')!;
    expect(phuc.bestItems?.['dh-tv5-lua-1']).toBe(1);
    expect(phuc.bestItems && 'dh-tv5-lua-6' in phuc.bestItems).toBe(false); // câu viết chờ chấm
    const [row] = await q.studentAttempts('as-5a-dochieu', 'u-phuc5a3');
    expect((await q.result(row!.attemptId)).evidence?.['dh-tv5-lua-4']?.quote).toMatch(/^Mỗi hạt gạo/);
    const skills = await q.readingSkills('u-phuc5a3');
    expect(skills.map((s) => s.skill)).toEqual(['tim', 'suy', 'tong', 'danh']);
    const { getStudentResults } = await import('../results');
    expect((await getStudentResults(ds, 'u-phuc5a3')).skills).toEqual(skills);
    await ds.signOut();
    await ds.signIn('khang5a1', '123456');
    const [kid] = await svc.forItems(['dh-tv5-lua-1']);
    expect(kid!.evidence?.['dh-tv5-lua-1']).toEqual({ blocks: [1] });
    expect([kid!.warmup, kid!.background?.length ? 'có' : 'không']).toEqual([true, 'có']);
  });
});

describe('Đọc hiểu — Đợt 2 (hướng dẫn đọc, sơ đồ ý, bài đọc hai mức, luyện đọc to)', () => {
  it('làm sạch hướng dẫn đọc và sơ đồ ý (giống SQL 35)', async () => {
    const c = await import('@openedu/contracts');
    expect(c.cleanGuide({ predict: true, ownQuestion: false, mainIdeas: { '1': { right: ' Ý  một ', wrong: ['Sai', 'Ý một', '', 'S2', 'S3', 'S4'] }, '2': {}, '9': { right: 'x' } } }, 3))
      .toEqual({ predict: true, mainIdeas: { '1': { right: 'Ý một', wrong: ['Sai', 'S2', 'S3'] }, '2': {} } });
    expect(c.cleanGuide({ predict: false }, 3)).toBeUndefined();
    expect(c.guideStops({ mainIdeas: { '3': {}, '1': {} } })).toEqual([1, 3]);
    expect(c.cleanOrganizer({ kind: 'trinh-tu', steps: ['Gặt', '  '] })).toBeUndefined();
    expect(c.organizerError({ kind: 'trinh-tu', steps: ['Gặt'] })).toMatch(/2–6 bước/);
    expect(c.cleanOrganizer({ kind: 'so-sanh', sides: ['Mèo', ''], traits: [{ text: 'a', side: 'a' }, { text: 'b', side: 'b' }] })).toBeUndefined();
    expect(c.cleanOrganizer({ kind: 'nguyen-nhan', pairs: [{ cause: 'Trời mưa', effect: 'Đất ướt' }, { cause: 'Nắng', effect: 'Lúa chín' }, { cause: 'x', effect: '' }] }))
      .toEqual({ kind: 'nguyen-nhan', pairs: [{ cause: 'Trời mưa', effect: 'Đất ướt' }, { cause: 'Nắng', effect: 'Lúa chín' }] });
    expect(c.cleanOrganizer({ kind: 'so-sanh', sides: [' Mèo ', 'Chó'], traits: [{ text: 'Bốn chân', side: 'ca-hai' }, { text: 'Kêu meo', side: 'x' as 'a' }] }))
      .toEqual({ kind: 'so-sanh', sides: ['Mèo', 'Chó'], traits: [{ text: 'Bốn chân', side: 'ca-hai' }, { text: 'Kêu meo', side: 'a' }] });
  });

  it('bài đọc hai mức + tốc độ đọc theo chuẩn CT 2018', async () => {
    const c = await import('@openedu/contracts');
    const p = { body: 'A b.\nC d.', simpleBody: 'A.\nC.', genre: 'van-xuoi' as const };
    expect(c.passageText(p, 'simple')).toBe('A.\nC.');
    expect(c.passageText({ body: 'X' }, 'simple')).toBe('X');
    expect(c.simpleMatches(p)).toBe(true);
    expect(c.simpleMatches({ ...p, simpleBody: 'Một đoạn.' })).toBe(false);
    expect(c.fluencyRate(24, 15)).toBe(96);
    expect([c.fluencyTooFast(24, 5), c.fluencyTooFast(24, 6), c.fluencyTooFast(139, 30)]).toEqual([true, false, true]); // > 250 tiếng/phút
    expect([c.fluencyLevel(92, 5), c.fluencyLevel(75, 5), c.fluencyLevel(60, 5), c.fluencyLevel(70, 3)]).toEqual(['dat', 'gan', 'luyen', 'dat']);
    expect(c.passageWords({ body: 'Tháng mười, lúa chín rộ. – “Hết” …' })).toBe(6); // khớp v2._syllables
  });

  it('demo: em đọc to (đếm tiếng theo bản em đọc), ghi chép đọc; thầy/cô xem, chấm', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    await ds.signIn('khang5a1', '123456');
    const { getReadingService } = await import('../reading');
    const rs = getReadingService(ds);
    const [mg] = await getDocHieuService(ds).forItems(['dh-tv5-lua-1']);
    expect([mg!.fluency, !!mg!.simpleBody, mg!.guide, mg!.organizer]).toEqual([true, true, undefined, undefined]);
    const [p] = await getDocHieuService(ds).forItems(['dh-tv5-ech-1']);
    expect([p!.fluency, !!p!.simpleBody, p!.organizer?.kind, Object.keys(p!.guide?.mainIdeas ?? {})]).toEqual([true, true, 'trinh-tu', ['2', '4']]);
    expect((await import('@openedu/contracts')).simpleMatches(p!)).toBe(true);
    const r1 = await rs.saveRead({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'full', seconds: 60, self: 2 });
    const { passageWords } = await import('@openedu/contracts');
    expect([r1.syllables, r1.rate]).toEqual([passageWords(p!), passageWords(p!)]);
    const r2 = await rs.saveRead({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'simple', seconds: 30 });
    expect(r2.syllables).toBe(passageWords({ body: p!.simpleBody! }));
    await expect(rs.saveRead({ passageId: p!.id, version: 'full', seconds: 2 })).rejects.toThrow(/3 giây/);
    await expect(rs.saveRead({ passageId: p!.id, version: 'full', seconds: 20 })).rejects.toThrow(/nhanh quá/);
    expect((await rs.myReads(p!.id)).map((x) => x.id)).toEqual([r2.id, r1.id]);
    await rs.saveNote({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'simple', prediction: ' Bài nói về  con ếch ', mainIdeas: { '2': { pick: 'Nòng nọc mọc chân' }, '9': { text: 'x' } } });
    const n = await rs.saveNote({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'simple', mainIdeas: { '4': { text: 'Nòng nọc mọc chân, mất đuôi' } }, ownQuestion: 'Ếch sống được bao lâu?', organizer: { correct: 4, total: 4, tries: 2 } });
    expect(n).toMatchObject({ prediction: 'Bài nói về con ếch', version: 'simple', ownQuestion: 'Ếch sống được bao lâu?', organizer: { correct: 4, total: 4, tries: 2 } });
    expect(n.mainIdeas).toEqual({ '2': { pick: 'Nòng nọc mọc chân', ok: false }, '4': { text: 'Nòng nọc mọc chân, mất đuôi' } });
    expect((await rs.saveNote({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'full', mainIdeas: { '2': { pick: 'Ếch mẹ đẻ trứng dưới nước' } } })).mainIdeas?.['2']).toEqual({ pick: 'Ếch mẹ đẻ trứng dưới nước', ok: true });
    expect((await rs.myNote(p!.id, 'as-5a-ech'))?.ownQuestion).toBe('Ếch sống được bao lâu?');
    await expect(rs.report('as-5a-ech')).rejects.toThrow(/thầy\/cô/);
    await ds.signOut();
    await ds.signIn('thayquang', '123456');
    const rep = await rs.report('as-5a-ech');
    // 3 lần đọc + 2 ghi chép mẫu (Bảo Ngân, Hồng Phúc) + của Minh Khang
    expect([rep.reads.length, rep.notes.length, rep.notes.find((x) => x.studentId === r1.studentId)?.studentName]).toEqual([5, 3, 'Minh Khang']);
    expect(rep.reads.filter((x) => x.studentName === 'Bảo Ngân').map((x) => x.rate)).toEqual([95, 78]);
    const g = await rs.gradeRead(r1.id, { errors: 10, rating: { ngat: 2 }, comment: ' Đọc rõ ' });
    expect([g.correctRate, g.rating, g.comment]).toEqual([g.syllables - 10, { ngat: 2 }, 'Đọc rõ']);
    await expect(rs.gradeRead(r1.id, { errors: 9999 })).rejects.toThrow(/không quá/);
    expect((await rs.studentReads(r1.studentId)).length).toBe(2);
    const { getStudentResults } = await import('../results');
    expect((await getStudentResults(ds, r1.studentId)).fluency?.length).toBe(2);
  });
});

describe('Cách cho em đọc (SQL 36)', () => {
  it('làm sạch, chọn cách đọc cho từng em (nhóm > hồ sơ em > cả lớp), cách đọc em thực nhận', async () => {
    const c = await import('@openedu/contracts');
    const cfg = c.cleanAssignmentReading({
      all: { mode: 'huong-dan' },
      groups: [
        { id: 'g1', name: '  Nhóm   đọc chậm ', studentIds: ['s2', 's2', 'x9'], choice: { mode: 'ho-tro' } },
        { name: '', studentIds: ['s2', 's3'], choice: { mode: 'doc-lap' } },
        { name: 'Trống', studentIds: [], choice: { mode: 'doc-lap' } },
        { name: 'Lạ', studentIds: ['s1'], choice: { mode: 'bay' } },
      ],
    }, new Set(['s1', 's2', 's3']));
    expect(cfg.groups.map((g) => [g.name, g.studentIds])).toEqual([['Nhóm đọc chậm', ['s2']], ['Nhóm 2', ['s3']]]);
    expect(cfg.keepProfile).toBe(true);
    expect(c.resolveReading(cfg, 's2')).toEqual({ choice: { mode: 'ho-tro' }, source: 'nhom', group: 'Nhóm đọc chậm' });
    expect(c.resolveReading(cfg, 's1', { mode: 'tuy-chinh', plan: { listen: 'auto' } as never }).source).toBe('ho-so');
    expect(c.resolveReading({ ...cfg, keepProfile: false }, 's1', { mode: 'doc-lap' })).toEqual({ choice: { mode: 'huong-dan' }, source: 'ca-lop' });
    expect(c.resolveReading(null, 's1')).toEqual({ choice: { mode: 'theo-bai' }, source: 'ca-lop' });
    // cách đọc em thực nhận
    expect(c.readingSetup({ mode: 'theo-bai' }, { simpleText: true, listenAlong: true })).toEqual({ simple: 'first', listen: 'auto', easy: false, hints: true, fluency: true });
    const doc = c.readingSetup({ mode: 'doc-lap' }, { simpleText: true, listenAlong: true, easyRead: true });
    expect([doc.simple, doc.listen, doc.easy, doc.hints, doc.fluency, doc.steps?.predict]).toEqual(['off', 'off', true, false, false, false]);
    const ht = c.readingSetup({ mode: 'ho-tro' });
    expect([ht.simple, ht.listen, ht.easy, ht.steps?.paged, ht.steps?.warmup, ht.steps?.predict]).toEqual(['first', 'auto', true, true, true, false]);
    expect(c.readingSetup({ mode: 'huong-dan' }, { simpleText: true }).simple).toBe('first'); // "em tự chọn" theo hồ sơ em
    expect(c.cleanReadingChoice({ mode: 'tuy-chinh', plan: { paged: true, listen: 'x' } })?.plan).toMatchObject({ paged: true, listen: 'offer', predict: true });
    expect(c.readingChoiceText({ mode: 'tuy-chinh', plan: { ...c.READING_PRESETS['doc-lap'], paged: true } })).toBe('Tùy chỉnh: đọc từng đoạn');
  });

  it('demo: thầy/cô đặt cách đọc cho bài giao; em chỉ nhận cách đọc của mình', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    const { getReadingService } = await import('../reading');
    const rs = getReadingService(ds);
    await ds.signIn('phuc5a3', '123456');
    expect(await rs.planMine('as-5a-ech')).toEqual({ choice: { mode: 'ho-tro' }, source: 'nhom', partners: [{ id: 'u-ngan5a2', name: 'Bảo Ngân' }] }); // mẫu: nhóm "Cần hỗ trợ đọc" + đọc cùng Bảo Ngân
    await expect(rs.planGet('as-5a-ech')).rejects.toThrow(/thầy\/cô/);
    await ds.signOut();
    await ds.signIn('khang5a1', '123456');
    expect(await rs.planMine('as-5a-ech')).toEqual({ choice: { mode: 'huong-dan' }, source: 'ca-lop', partners: [{ id: 'u-trang5a4', name: expect.any(String) }] });
    expect((await rs.planMine('as-5a-dochieu')).choice.mode).toBe('theo-bai');
    await ds.signOut();
    await ds.signIn('thayquang', '123456');
    expect((await rs.planGet('as-5a-ech'))?.groups[0]?.name).toBe('Cần hỗ trợ đọc');
    const v = await rs.planSave('as-5a-dochieu', { all: { mode: 'doc-lap' }, keepProfile: true, groups: [{ id: 'a', name: 'Nghe', studentIds: ['u-khang5a1', 'u-an2a1'], choice: { mode: 'tuy-chinh', plan: { ...(await import('@openedu/contracts')).READING_PRESETS['doc-lap'], listen: 'auto' } } }] });
    expect(v.groups[0]?.studentIds).toEqual(['u-khang5a1']); // bỏ em lớp khác
    await ds.updateSettings('u-ngan5a2', { readingMode: { mode: 'ho-tro' } });
    await ds.signOut();
    await ds.signIn('ngan5a2', '123456');
    expect(await rs.planMine('as-5a-dochieu')).toEqual({ choice: { mode: 'ho-tro' }, source: 'ho-so' });
    await ds.signOut();
    await ds.signIn('khang5a1', '123456');
    expect((await rs.planMine('as-5a-dochieu')).choice.plan?.listen).toBe('auto');
    await ds.signOut();
    await ds.signIn('thayquang', '123456');
    await rs.planSave('as-5a-dochieu', { all: { mode: 'theo-bai' }, keepProfile: true, groups: [] });
    expect(await rs.planGet('as-5a-dochieu')).toBeNull();
  });
});

describe('Đọc hiểu — Đợt 3 (ba mức, đọc cùng bạn, ảnh, nhập Excel)', () => {
  it('bài đọc ba mức: bản có sẵn, chọn bản, bản em đọc khớp số đoạn', async () => {
    const c = await import('@openedu/contracts');
    const { pickVersion, prefVersion } = await import('@openedu/activity-engine/reading');
    const p = { body: 'A b c.\nD e f.', simpleBody: 'A.\nD.', midBody: 'A b.\nD e.', genre: 'van-xuoi' as const };
    expect(c.passageVersions(p)).toEqual(['simple', 'mid', 'full']);
    expect(c.passageVersions({ body: 'X', midBody: 'Y' })).toEqual(['mid', 'full']);
    expect([c.passageText(p, 'mid'), c.passageText({ body: 'X' }, 'mid')]).toEqual(['A b.\nD e.', 'X']);
    expect([c.cleanVersion(p, 'mid'), c.cleanVersion({ body: 'X' }, 'mid'), c.cleanVersion(p, 'bay')]).toEqual(['mid', 'full', 'full']);
    expect([c.versionMatches(p, 'mid'), c.versionMatches({ ...p, midBody: 'Một đoạn.' }, 'mid'), c.simpleMatches(p)]).toEqual([true, false, true]);
    expect([pickVersion(['simple', 'mid', 'full'], 'mid'), pickVersion(['mid', 'full'], 'simple'), pickVersion(['full'], 'mid')]).toEqual(['mid', 'mid', 'full']);
    expect([prefVersion('1'), prefVersion('0'), prefVersion('mid'), prefVersion(null)]).toEqual(['simple', 'full', 'mid', null]);
    expect(c.cleanPlan({ ...c.READING_PRESETS['doc-lap'], simple: 'mid' }).simple).toBe('mid');
    expect([c.isPassageImagePath('anh/u1/x.jpg'), c.passageImageSrc({ image: 'anh/u1/x.jpg' }), c.passageImageSrc({ image: 'anh/u1/x.jpg', imageUrl: 'https://s/x' }), c.passageImageSrc({ image: 'https://a/b.png' })])
      .toEqual([true, undefined, 'https://s/x', 'https://a/b.png']);
  });

  it('đọc cùng bạn: ghép đôi theo tốc độ đọc / thứ tự, làm sạch nhóm, bạn chấm bạn', async () => {
    const c = await import('@openedu/contracts');
    const list = [{ id: 'a', rate: 40 }, { id: 'b', rate: 120 }, { id: 'c', rate: 90 }, { id: 'd', rate: 60 }, { id: 'e' }];
    // xếp theo tốc độ: b 120, c 90 | d 60, a 40, e — ghép em nửa trên với em cùng vị trí nửa dưới; em lẻ vào nhóm cuối
    expect(c.pairStudents(list, 'rate')).toEqual([['b', 'd'], ['c', 'a', 'e']]);
    expect(c.pairStudents(list, 'order')).toEqual([['a', 'b'], ['c', 'd', 'e']]);
    expect(c.pairStudents(list, 'random', () => 0.5).flat().sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(c.pairStudents([{ id: 'x' }], 'order')).toEqual([]);
    expect(c.cleanPartners([['a', 'b', 'a'], ['c'], ['d', 'x', 'e'], 'z', ['b', 'e']], new Set(['a', 'b', 'c', 'd', 'e']))).toEqual([['a', 'b'], ['d', 'e']]);
    expect(c.cleanPartners([['a', 'b', 'c', 'd', 'e']])).toEqual([['a', 'b', 'c', 'd']]);
    const cfg = c.cleanAssignmentReading({ all: { mode: 'theo-bai' }, groups: [], partners: [['s1', 's2']] }, new Set(['s1', 's2']));
    expect([cfg.partners, c.partnersOf(cfg, 's2'), c.partnersOf(cfg, 's9'), c.resolveReading(cfg, 's1').partners]).toEqual([[['s1', 's2']], ['s1'], [], ['s2']]);
    expect('partners' in c.cleanAssignmentReading({ all: { mode: 'theo-bai' }, groups: [], partners: [] })).toBe(false);
    expect(c.cleanPeerRating({ to: 3, dung: 9, ngat: '2', x: 1 })).toEqual({ to: 3, ngat: 2 });
    expect(c.cleanPeerRating({ to: 0 })).toBeNull();
    expect(c.cleanPeerNote('  Bạn   đọc  hay ' + 'x'.repeat(200))?.length).toBe(c.PEER_NOTE_MAX);
  });

  it('demo: em đọc to, bạn cùng nhóm chấm; bạn khác nhóm thì không được', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    const { getReadingService } = await import('../reading');
    const rs = getReadingService(ds);
    await ds.signIn('ngan5a2', '123456');
    expect((await rs.planMine('as-5a-ech')).partners).toEqual([{ id: 'u-phuc5a3', name: 'Hồng Phúc' }]);
    const [p] = await getDocHieuService(ds).forItems(['dh-tv5-ech-1']);
    const r = await rs.saveRead({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'full', seconds: 60, peer: { id: 'u-phuc5a3', rating: { to: 3, dung: 2, ngat: 9 } as never, note: ' Đọc  to rõ ' } });
    expect(r.peer).toEqual({ id: 'u-phuc5a3', name: 'Hồng Phúc', rating: { to: 3, dung: 2 }, note: 'Đọc to rõ' });
    await expect(rs.saveRead({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'full', seconds: 60, peer: { id: 'u-khang5a1', rating: { to: 3 } } })).rejects.toThrow(/không cùng nhóm/);
    await expect(rs.saveRead({ passageId: p!.id, version: 'full', seconds: 60, peer: { id: 'u-phuc5a3', rating: { to: 3 } } })).rejects.toThrow(/không cùng nhóm/);
    const plain = await rs.saveRead({ passageId: p!.id, assignmentId: 'as-5a-ech', version: 'mid', seconds: 60 });
    expect([plain.peer, plain.version]).toEqual([undefined, p!.midBody ? 'mid' : 'full']);
    await ds.signOut();
    await ds.signIn('thayquang', '123456');
    const rep = await rs.report('as-5a-ech');
    expect(rep.reads.filter((x) => x.peer).map((x) => x.peer!.name).sort()).toEqual(['Bảo Ngân', 'Hồng Phúc', 'Hồng Phúc']);
    // ghép đôi được lưu; xoá hết nhóm, còn ghép đôi thì vẫn giữ cách đọc của bài
    await rs.planSave('as-5a-dochieu', { all: { mode: 'theo-bai' }, keepProfile: true, groups: [], partners: [['u-khang5a1', 'u-ngan5a2', 'u-an2a1']] });
    expect((await rs.planGet('as-5a-dochieu'))?.partners).toEqual([['u-khang5a1', 'u-ngan5a2']]);
  });

  it('mẫu Word: bản dễ, bản vừa, sơ đồ ý, luyện đọc to; dán đề có so sánh / nguyên nhân – kết quả, ảnh', async () => {
    const { buildDocHieuTemplateDocx, docxToText, parseQuestionText, passageFromText, organizerFromText } = await import('../import');
    const res = parseQuestionText(docxToText(buildDocHieuTemplateDocx()).text, { grade: 5, subject: 'toan' }, 'docx');
    const p1 = res.drafts[0]!.passage!;
    expect([p1.body.split('\n').length, p1.simpleBody?.split('\n').length, p1.midBody?.split('\n').length, p1.glossary?.length, p1.fluency]).toEqual([4, 4, 4, 2, true]);
    expect(p1.organizer).toEqual({ kind: 'trinh-tu', steps: ['Trời hửng sáng, đường ra chợ rộn ràng', 'Các bà, các mẹ gánh rau, trứng ra chợ', 'Hàng xôi giữa chợ thơm lừng', 'Mặt trời lên cao, chợ vãn dần'] });
    expect([res.drafts[6]!.passage!.simpleBody, res.drafts[6]!.passage!.organizer]).toEqual([undefined, undefined]);
    const t = passageFromText([
      'Thể loại: Văn bản thông tin', 'Mèo kêu meo meo.', 'Chó sủa gâu gâu.', 'Bản dễ (cho em mới đọc): Mèo kêu.', 'Chó sủa.',
      'Sơ đồ ý: So sánh: Mèo | Chó', '- Kêu meo meo → Mèo', '- Sủa gâu gâu -> chó', '- Bốn chân → cả hai', '- Lạ → ???',
      'Ảnh minh hoạ: https://example.com/meo.png', 'Luyện đọc to: không', 'Chú giải:', '- meo meo: tiếng mèo kêu',
    ].join('\n'), 'Mèo và chó', 'k');
    expect([t.genre, t.body, t.simpleBody, t.image, t.fluency, t.glossary?.[0]?.term]).toEqual(['thong-tin', 'Mèo kêu meo meo.\nChó sủa gâu gâu.', 'Mèo kêu.\nChó sủa.', 'https://example.com/meo.png', undefined, 'meo meo']);
    expect(t.organizer).toEqual({ kind: 'so-sanh', sides: ['Mèo', 'Chó'], traits: [{ text: 'Kêu meo meo', side: 'a' }, { text: 'Sủa gâu gâu', side: 'b' }, { text: 'Bốn chân', side: 'ca-hai' }] });
    expect(organizerFromText('Nguyên nhân – kết quả', ['- Trời mưa → Đất ướt', '- Nắng nhiều => Lúa chín'])).toEqual({ kind: 'nguyen-nhan', pairs: [{ cause: 'Trời mưa', effect: 'Đất ướt' }, { cause: 'Nắng nhiều', effect: 'Lúa chín' }] });
    expect(organizerFromText('Trình tự', ['- Chỉ một bước'])).toBeUndefined();
    expect(organizerFromText('Bản đồ', ['- a', '- b'])).toBeUndefined();
  });

  it('mẫu Excel đọc hiểu: trang Bài đọc + Câu hỏi → bài đọc đủ ba mức, câu thuộc bài, kĩ năng đọc, bằng chứng', async () => {
    const lib = await import('../import');
    const { itemSkill } = await import('@openedu/contracts');
    const res = lib.importXlsx(lib.buildDocHieuTemplateXlsx(), { grade: 5, subject: 'toan' });
    expect(res.warnings).toEqual([]);
    expect(res.drafts.map(lib.draftStatus)).toEqual(Array(4).fill('ready'));
    expect(res.drafts.every((d) => d.notes.length === 0 && d.item.subject === 'tieng-viet' && d.item.grade === 4 && d.pack?.title === 'Đọc hiểu tuần 12 (ví dụ)')).toBe(true);
    expect(res.drafts.map((d) => itemSkill(d.item))).toEqual(['tim', 'tim', 'suy', 'tong']);
    expect(res.drafts.map((d) => d.evidence?.blocks.join(','))).toEqual(['1', '3', '4', '4']);
    expect(new Set(res.drafts.map((d) => d.passage))).toHaveProperty('size', 1);
    const p = res.drafts[0]!.passage!;
    expect([p.title, p.genre, p.author, p.body.split('\n').length, p.simpleBody?.split('\n').length, p.midBody?.split('\n').length, p.glossary?.length, p.organizer?.kind, p.fluency, !!p.background])
      .toEqual(['Buổi sáng ở chợ quê', 'van-xuoi', 'Theo OPEN-EDU', 4, 4, 4, 2, 'trinh-tu', true, true]);
    // bằng chứng trích đúng câu trong bài (khớp với bản đầy đủ)
    expect(p.body.includes(res.drafts[0]!.evidence!.quote!)).toBe(true);
  });

  it('Excel: mã bài đọc sai, ảnh không https, sơ đồ thiếu → cảnh báo; tệp ngân hàng cũ vẫn đọc như trước', async () => {
    const lib = await import('../import');
    const r = lib.readPassageRows([
      ['Mã bài đọc', 'Tên bài đọc', 'Nội dung', 'Ảnh minh hoạ', 'Sơ đồ ý', 'Lớp'],
      ['BD 1', 'Hạt thóc', 'Hạt thóc nảy mầm.\nCây lúa lớn lên.', 'http://x/a.png', 'Trình tự\n- một', 3],
      ['bd1', 'Trùng', 'x', '', '', ''],
      ['', 'Thiếu mã', 'y', '', '', ''],
    ]);
    expect([...r.passages.keys()]).toEqual(['bd1']);
    expect([r.passages.get('bd1')!.image, r.passages.get('bd1')!.organizer, r.grades.get('bd1')]).toEqual([undefined, undefined, 3]);
    expect(r.warnings.join('\n')).toMatch(/https:\/\/[\s\S]*sơ đồ ý[\s\S]*trùng[\s\S]*thiếu Mã bài đọc/);
    const q = lib.rowsToDrafts([
      ['Loại câu', 'Câu hỏi', 'A', 'B', 'Đáp án', 'Mã bài đọc', 'Kĩ năng đọc'],
      ['Trắc nghiệm', 'Hạt thóc làm gì?', 'Nảy mầm', 'Bay đi', 'A', 'BD1', 'Tìm thông tin'],
      ['Trắc nghiệm', 'Câu lạc?', 'Có', 'Không', 'A', 'BD9', 'Bay bổng'],
    ], { grade: 5, subject: 'tieng-viet' }, [], r);
    expect([q.drafts[0]!.passage?.title, q.drafts[0]!.item.grade, q.drafts[1]!.passage]).toEqual(['Hạt thóc', 3, undefined]);
    expect(q.drafts[1]!.notes.join(' ')).toMatch(/BD9[\s\S]*Bay bổng/);
    // tệp mẫu ngân hàng (không có trang Bài đọc) — không đổi
    const bank = lib.importXlsx(lib.buildTemplateXlsx(), { grade: 5, subject: 'toan' });
    expect(bank.drafts.length).toBeGreaterThan(0);
    expect(bank.drafts.every((d) => !d.passage)).toBe(true);
  });
});
