/** Xem bài làm từng em ở đề kiểm tra; em làm nhiều lần thì chấm một lần là xong (SQL 65); câu hay dưới lời chào; thẻ giấy cắt ra đều nhau. */
import { expect, test, type Page } from '@playwright/test';
import { spaGo, teacherLogin, TEACHER, learnerLogin, watchErrors } from './helpers';
import { pickQuote, QUOTES } from '../apps/teacher/src/lib/quotes';

const EXAM = 'ex-toan4-ck1-4a';
const shot = async (page: Page, name: string, fullPage = false) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage }); };
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Đề mẫu có thêm câu tự luận; Minh Hải làm 2 lần, chưa lần nào được chấm. */
async function twoTries(page: Page) {
  await page.evaluate((id) => {
    const K = 'openedu:v1:', get = (k: string) => JSON.parse(localStorage.getItem(K + k) ?? '[]');
    const exams = get('exam.exams'), list = get('exam.attempts');
    const e = exams.find((x: { id: string }) => x.id === id);
    Object.assign(e, { maxAttempts: 2, essays: [{ id: 'tl1', prompt: 'Viết lời giải bài toán hạt gạo.', points: 2, guide: 'Lời giải 1 đ; đáp số 1 đ', allowText: true, allowFiles: true, lines: 6 }] });
    const hai = get('users').find((u: { name: string }) => u.name.endsWith('Minh Hải'));
    for (const a of list) if (a.examId === id && a.status === 'submitted') { a.essayPending = true; delete a.score10; }
    const a1 = list.find((a: { examId: string; studentId: string }) => a.examId === id && a.studentId === hai.id);
    a1.essayAnswers = { tl1: { text: 'Bài viết lần một của em.', files: [] } };
    const later = (iso: string) => new Date(Date.parse(iso) + 600_000).toISOString();
    list.push({ ...a1, id: `${a1.id}-2`, attemptNo: 2, startedAt: later(a1.startedAt), submittedAt: later(a1.submittedAt), essayAnswers: { tl1: { text: 'Bài viết lần hai của em.', files: [] } } });
    localStorage.setItem(`${K}exam.exams`, JSON.stringify(exams));
    localStorage.setItem(`${K}exam.attempts`, JSON.stringify(list));
  }, EXAM);
}

test('xem bài làm từng em: từng câu, đáp án, lọc câu cần xem, sang em khác; mở từ hồ sơ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, `/de-kiem-tra/${EXAM}/ket-qua`);
  const row = page.locator('tr').filter({ hasText: 'Minh Hải' });
  await expect(row.getByTestId('view-work')).toBeVisible();
  await shot(page, 'bl-1-ket-qua');
  await row.getByTestId('view-work').click();
  const d = page.getByRole('dialog', { name: /Bài làm của .*Minh Hải/ });
  await expect(d.getByTestId('work-sum')).toBeVisible();
  await expect(page).toHaveURL(/hs=u-hai4a1/);
  const rows = d.getByTestId('work-row');
  const total = await rows.count();
  expect(total).toBeGreaterThan(10);
  await expect(rows.first()).toContainText('Em trả lời');
  await shot(page, 'bl-2-bai-lam');
  // Chỉ còn câu cần xem lại
  await d.getByRole('button', { name: /Cần xem lại/ }).click();
  const less = await rows.count();
  expect(less).toBeGreaterThan(0);
  expect(less).toBeLessThan(total);
  await expect(rows.first()).toContainText('Đáp án');
  await d.getByRole('button', { name: /Mở hết/ }).click();
  await shot(page, 'bl-3-mo-cau');
  await d.getByRole('button', { name: /Tất cả/ }).click();
  // Sang em khác rồi đóng
  await d.getByRole('button', { name: 'Em sau' }).click();
  await expect(page.getByRole('dialog', { name: /Bài làm của/ })).not.toHaveAccessibleName(/Minh Hải/);
  await page.getByRole('dialog', { name: /Bài làm của/ }).getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await expect(page).not.toHaveURL(/hs=/);
  // Từ hồ sơ học sinh vào thẳng bài của em
  await spaGo(page, '/hoc-sinh/u-hai4a1');
  const link = page.getByTestId('px-work').first();
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page.getByRole('dialog', { name: /Bài làm của .*Minh Hải/ })).toBeVisible();
  w.expectClean();
});

test('điện thoại: xem bài làm không tràn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await teacherLogin(page, 'cothu');
  await spaGo(page, `/de-kiem-tra/${EXAM}/ket-qua?hs=u-hai4a1`);
  const d = page.getByRole('dialog', { name: /Bài làm của/ });
  await expect(d.getByTestId('work-row').first()).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(1);
  const box = d.getByTestId('pupil-work');
  expect(await box.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
  await shot(page, 'bl-4-dien-thoai');
});

test('đề kiểm tra làm 2 lần: chấm tự luận một lần thì bài của em là đã chấm, điểm lấy theo lần đó', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, `/de-kiem-tra/${EXAM}/ket-qua`);
  await expect(page.getByTestId('view-work').first()).toBeVisible();
  await twoTries(page);
  await page.goto(`${TEACHER}/de-kiem-tra/${EXAM}/ket-qua?hs=u-hai4a1`);
  const d = page.getByRole('dialog', { name: /Bài làm của/ });
  await expect(d.getByRole('button', { name: /Lần 2: chưa chấm tự luận, đang tính/ })).toBeVisible();
  await expect(d.getByTestId('work-essay')).toContainText('Bài viết lần hai của em.');
  await d.getByRole('button', { name: /^Lần 1/ }).click();
  await expect(d.getByTestId('work-essay')).toContainText('Bài viết lần một của em.');
  await shot(page, 'bl-5-hai-lan');
  await d.getByRole('button', { name: 'Chấm tự luận', exact: true }).click();
  const g = page.getByRole('dialog', { name: /Chấm tự luận/ });
  await expect(g.getByTestId('essay-tries')).toContainText('chỉ cần chấm một lần');
  await expect(g).toContainText('Bài viết lần một của em.');
  await g.getByTestId('essay-points').fill('2');
  await shot(page, 'bl-6-cham-mot-lan');
  await g.getByTestId('essay-save-next').click();
  await expect(page.getByRole('status').filter({ hasText: /Đã chấm xong .*Minh Hải/ })).toBeVisible();
  await page.goto(`${TEACHER}/de-kiem-tra/${EXAM}/ket-qua`);
  const row = page.locator('tr').filter({ hasText: 'Minh Hải' });
  await expect(row).toContainText('lần 1 trên 2 lần');
  await expect(row).not.toContainText('Chấm TL');
  await shot(page, 'bl-7-da-cham');
  w.expectClean();
});

test('gói câu hỏi làm 2 lần: chấm một lần là hết chờ chấm', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai/goi/as-5a-dochieu');
  await expect(page.getByTestId('qp-progress')).toBeVisible();
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('qpack.attempts'))!;
    const list = JSON.parse(localStorage.getItem(k)!);
    const a = list.find((x: { assignmentId: string; studentId: string }) => x.assignmentId === 'as-5a-dochieu' && x.studentId === 'u-phuc5a3');
    list.push({ ...a, id: `${a.id}-2`, attemptNo: 2, submittedAt: new Date(Date.parse(a.submittedAt) + 60_000).toISOString() });
    localStorage.setItem(k, JSON.stringify(list));
  });
  await page.goto(`${TEACHER}/giao-bai/goi/as-5a-dochieu`);
  const row = page.getByTestId('qp-progress').locator('tr').filter({ hasText: 'Phúc' });
  await expect(row.getByTestId('qp-pending')).toContainText('Chờ chấm 1 câu');
  await row.getByTestId('qp-view').click();
  await expect(page.getByTestId('qp-onetry')).toContainText('chỉ cần chọn một lần để chấm');
  const d = page.getByRole('dialog');
  await d.getByRole('button', { name: /Lần 1/ }).click();
  const grade = d.getByTestId('qp-grade').first();
  await grade.scrollIntoViewIfNeeded();
  await grade.locator('.qp-step').last().click();
  const save = grade.getByTestId('qp-grade-save');
  if (await save.isVisible()) await save.click();
  await expect(page.getByTestId('qp-onetry')).toContainText('đã chấm lần 1');
  await expect(d.getByRole('button', { name: /Lần 2/ })).toContainText('Không cần chấm lần này');
  await page.getByTestId('qp-onetry').scrollIntoViewIfNeeded();
  await shot(page, 'bl-8-goi-hai-lan');
  await page.keyboard.press('Escape');
  await expect(row.getByTestId('qp-graded')).toContainText('Đã chấm lần 1');
  await expect(row.getByTestId('qp-pending')).toHaveCount(0);
  await shot(page, 'bl-9-goi-da-cham');
  // Em mở lại lần 2: biết phần viết đã chấm ở lần 1
  w.expectClean();
});

test('câu truyền động lực: có tác giả, mỗi lần mở một câu khác, hết vòng mới lặp lại', async ({ page }) => {
  expect(QUOTES.length).toBeGreaterThan(50);
  expect(new Set(QUOTES.map((q) => q.text)).size).toBe(QUOTES.length);
  for (const q of QUOTES) { expect(q.by.length).toBeGreaterThan(3); expect(q.src.length).toBeGreaterThan(3); expect(q.text.length).toBeLessThan(150); }
  // Hết một vòng thấy đủ mọi câu, qua vòng mới không lặp ngay câu vừa xem.
  let seen: number[] = [];
  const order: number[] = [];
  for (let i = 0; i < QUOTES.length * 2; i++) { const r = pickQuote(seen); seen = r.seen; order.push(r.index); }
  expect(new Set(order.slice(0, QUOTES.length)).size).toBe(QUOTES.length);
  expect(order.every((x, i) => i === 0 || x !== order[i - 1])).toBe(true);
  expect(pickQuote([99, -1, 1.5, Number.NaN], 1)).toEqual({ index: 0, seen: [0] });

  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  const q = page.getByTestId('day-quote');
  await expect(q).toBeVisible();
  const got = [await q.innerText()];
  await shot(page, 'ch-1-loi-chao');
  for (let i = 0; i < 4; i++) { await page.goto(`${TEACHER}/`); await expect(q).toBeVisible(); got.push(await q.innerText()); }
  await spaGo(page, '/lop'); await spaGo(page, '/');
  await expect(q).toBeVisible(); got.push(await q.innerText());
  expect(new Set(got).size).toBe(got.length);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noOverflow(page)).toBeLessThanOrEqual(1);
  await shot(page, 'ch-2-dien-thoai');
  w.expectClean();
});

test('thẻ giấy: hai hình vuông bằng nhau trên tờ A4, mã nằm chính giữa, không bị trang khác xoay ngang', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  // Mở Đấu trường trước: trang giấy khen in khổ ngang, không được ảnh hưởng thẻ giấy.
  await spaGo(page, '/dau-truong');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await spaGo(page, '/truc-tiep/the-giay');
  await expect(page.getByTestId('paper-sheet').first()).toBeVisible();
  const cards = await page.locator('.tc-pcard').count();
  const sheets = await page.getByTestId('paper-sheet').count();
  expect(sheets).toBe(Math.ceil(cards / 2));
  await shot(page, 'th-1-xem-truoc', true);
  // Đúng khổ A4 (96 px = 25,4 mm)
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.emulateMedia({ media: 'print' });
  const m = await page.evaluate(() => {
    const mm = (px: number) => Math.round((px * 25.4) / 96 * 10) / 10;
    const s = document.querySelector('.tc-psheet')!.getBoundingClientRect();
    const box = (e: Element) => { const b = e.getBoundingClientRect(); return { x: mm(b.left - s.left), y: mm(b.top - s.top), w: mm(b.width), h: mm(b.height) }; };
    const all = [...document.querySelectorAll('.tc-psheet')].map((x) => x.getBoundingClientRect());
    return {
      page: { x: mm(s.left), y: mm(s.top + window.scrollY), w: mm(s.width), h: mm(s.height) }, same: all.every((b) => b.width === all[0]!.width && b.height === all[0]!.height),
      cards: [...document.querySelectorAll('.tc-psheet')][0]!.querySelectorAll('.tc-pcard').length,
      card: [...document.querySelector('.tc-psheet')!.querySelectorAll('.tc-pcard')].map(box), qr: [...document.querySelector('.tc-psheet')!.querySelectorAll('.tc-pcard__qr')].map(box),
      letters: [...document.querySelector('.tc-pcard')!.querySelectorAll('.tc-pcard__l')].map(box),
      cut: [...document.querySelector('.tc-psheet')!.querySelectorAll('.tc-psheet__cut')].map(box), who: [...document.querySelectorAll('.tc-pcard__who')].map((e) => { const c = e.closest('.tc-pcard')!.getBoundingClientRect(), b = e.getBoundingClientRect(); return [mm(b.right - c.left), mm(b.bottom - c.top)]; }),
    };
  });
  const near = (a: number, b: number) => expect(Math.abs(a - b), `${a} ~ ${b}`).toBeLessThanOrEqual(0.3);
  expect(m.same).toBe(true);
  near(m.page.x, 0); near(m.page.y, 0); near(m.page.w, 210);
  for (const [i, c] of m.card.entries()) { near(c.w, 148.5); near(c.h, 148.5); near(c.x, 30.75); near(210 - c.x - c.w, 30.75); near(c.y, i * 148.5); }
  for (const [i, q] of m.qr.entries()) { const c = m.card[i]!; near(q.x - c.x, c.x + c.w - q.x - q.w); near(q.y - c.y, c.y + c.h - q.y - q.h); }
  // Bốn chữ cách mép cắt bằng nhau
  const [A, B, C, D] = m.letters, c0 = m.card[0]!;
  const edge = [A!.y, c0.x + c0.w - B!.x - B!.w, c0.h - C!.y - C!.h, D!.x - c0.x];
  for (const e of edge) near(e, 8);
  near(m.cut[0]!.y, 148.5); near(m.cut[1]!.x, 30.75); near(m.cut[2]!.x, 179.25);
  // Tên không đè lên chữ A (bắt đầu ở 67 mm) và phần có mã (bắt đầu ở khoảng 37 mm)
  for (const [x, y] of m.who) { expect(x!).toBeLessThan(66); expect(y!).toBeLessThan(33); }
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'th-2-ban-in');
  // Bản in thật: A4 dọc, không có tờ trắng
  await page.emulateMedia({ media: null });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);
  const { getDocument } = await import('../apps/teacher/node_modules/pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(await page.pdf({ preferCSSPageSize: true })), verbosity: 0 }).promise;
  expect(doc.numPages).toBe(sheets);
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i), [, , W, H] = p.view as [number, number, number, number], mm = (pt: number) => (pt * 25.4) / 72;
    near(mm(W), 210); near(mm(H), 297);
    // Chữ A ở chính giữa chiều ngang tờ giấy, hai thẻ cách nhau đúng nửa tờ
    const as = (await p.getTextContent()).items.flatMap((t) => ('str' in t && t.str === 'A' ? [{ x: mm(t.transform[4] + t.width / 2), y: mm(t.transform[5]) }] : []));
    for (const a of as) expect(Math.abs(a.x - 105), `tờ ${i}: chữ A ở ${a.x} mm`).toBeLessThan(0.6);
    if (as.length === 2) near(as[0]!.y - as[1]!.y, 148.5);
    expect(as.length).toBe(i < sheets || cards % 2 === 0 ? 2 : 1);
  }
  w.expectClean();
});

test('học sinh: đề làm nhiều lần, biết kết quả là của lần nào', async ({ page }) => {
  await learnerLogin(page, 'Minh Hải');
  await spaGo(page, `/kiem-tra/${EXAM}`);
  await page.waitForTimeout(500);
  await twoTries(page);
  await page.evaluate((id) => {
    const k = 'openedu:v1:exam.attempts', list = JSON.parse(localStorage.getItem(k)!);
    const a = list.find((x: { examId: string; studentId: string; attemptNo: number }) => x.examId === id && x.studentId === 'u-hai4a1' && x.attemptNo === 1);
    Object.assign(a, { essayPending: false, score10: 9, essayGrades: { tl1: { points: 2, comment: 'Lời giải rõ ràng.', gradedAt: new Date().toISOString() } } });
    const ex = JSON.parse(localStorage.getItem('openedu:v1:exam.exams')!);
    ex.find((e: { id: string }) => e.id === id).releasedAt = new Date().toISOString();
    localStorage.setItem('openedu:v1:exam.exams', JSON.stringify(ex));
    localStorage.setItem(k, JSON.stringify(list));
  }, EXAM);
  await page.reload();
  await expect(page.getByText('Đây là kết quả lần 1 của em.')).toBeVisible();
  await expect(page.getByText('Lời giải rõ ràng.')).toBeVisible();
  await shot(page, 'bl-10-hoc-sinh');
});
