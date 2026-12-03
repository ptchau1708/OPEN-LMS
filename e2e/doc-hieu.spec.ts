import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Đọc hiểu Tiếng Việt (docs/DOC_HIEU.md): mục riêng ở app GV (bài đọc + câu hỏi), tải lên từ mẫu Word đọc hiểu;
 * HS bắt buộc đọc hết bài rồi mới làm câu hỏi; điện thoại: bài đọc xếp chồng + nút "Xem lại bài đọc";
 * màn hình ngang rộng: bài đọc bên trái, câu hỏi bên phải.
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

test.describe('Đọc hiểu — thầy/cô', () => {
  test('mục Đọc hiểu riêng: tải mẫu Word đọc hiểu → 2 bài đọc; câu đọc hiểu không lẫn vào ngân hàng; xem như HS; tạo gói & giao', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Đọc hiểu' }).click();
    await expect(page.getByRole('heading', { name: 'Đọc hiểu', level: 1 })).toBeVisible();
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Mùa gặt ở quê em' })).toBeVisible();
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Mùa gặt ở quê em' })).toContainText('5 câu hỏi');

    // Tải lên từ mẫu Word đọc hiểu.
    await page.getByTestId('dh-upload').click();
    const dl = page.waitForEvent('download');
    await page.getByTestId('qb-template-dochieu').click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe('mau-doc-hieu-word.docx');
    await page.getByTestId('qb-file').setInputFiles({ name: 'doc-hieu.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(await file.path()) });
    await expect(page.getByTestId('qb-passage')).toHaveCount(2);
    await expect(page.getByTestId('qb-passage').nth(0)).toContainText('Buổi sáng ở chợ quê');
    await expect(page.getByTestId('qb-passage').nth(1)).toContainText('Cánh diều');
    await expect(page.getByTestId('qb-row')).toHaveCount(6);
    await shot(page, 'gv-doc-hieu-tai-len');
    await page.getByTestId('qb-save').click();
    await expect(page.getByText('Đã lưu bài đọc')).toHaveCount(2);
    await page.getByTestId('qb-done').click();

    // Mẫu là lớp 4 → xem "Mọi lớp".
    await page.getByLabel('Lớp', { exact: true }).selectOption('');
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Buổi sáng ở chợ quê' })).toContainText('4 câu hỏi');
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Cánh diều' })).toContainText('Thơ');
    await page.getByTestId('dh-genre').selectOption('tho');
    await expect(page.getByTestId('dh-card')).toHaveCount(2); // Cánh diều + Hạt mưa (lớp 3)
    await page.getByTestId('dh-genre').selectOption('');
    await shot(page, 'gv-doc-hieu-danh-sach');

    // Xem như học sinh.
    await page.getByTestId('dh-card').filter({ hasText: 'Buổi sáng ở chợ quê' }).getByTestId('dh-view').click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByTestId('passage-view')).toContainText('Buổi sáng ở chợ quê');
    await expect(dlg.getByText('Câu 4', { exact: true })).toBeVisible();
    await shot(page, 'gv-doc-hieu-xem-nhu-hs');
    await dlg.getByRole('button', { name: 'Đóng' }).first().click();

    // Câu đọc hiểu không hiện lẫn trong ngân hàng câu hỏi.
    await spaGo(page, '/ngan-hang');
    await page.getByLabel('Lớp', { exact: true }).selectOption('0');
    await expect(page.getByTestId('qb-dochieu-link')).toContainText('câu đọc hiểu ở mục Đọc hiểu');
    await page.getByPlaceholder('Tìm theo đề bài, kĩ năng, thẻ…').fill('cánh diều');
    await expect(page.getByTestId('qb-count')).toHaveText('0 câu');

    // Tạo gói từ bài đọc rồi giao.
    await spaGo(page, '/doc-hieu');
    await page.getByLabel('Lớp', { exact: true }).selectOption('');
    await page.getByTestId('dh-card').filter({ hasText: 'Cánh diều' }).getByTestId('dh-assign').click();
    await expect(page.getByTestId('qp-items').locator('li')).toHaveCount(2);
    await page.getByTestId('qp-save-assign').click();
    await page.waitForURL(/\/giao-bai\?goi=/);
    await expect(page.getByLabel('Chọn nội dung').locator('option:checked')).toContainText('Cánh diều');
    w.expectClean();
  });

  test('soạn bài đọc mới: nội dung, chú giải, câu hỏi theo thứ tự', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/doc-hieu');
    await page.getByTestId('dh-new').click();
    await page.getByTestId('dh-title').fill('Con đường đến trường');
    await page.getByTestId('dh-body').fill('Con đường từ nhà em đến trường chạy qua cánh đồng lúa.\nBuổi sáng, sương còn đọng trên lá cỏ ven đường.');
    await expect(page.getByTestId('dh-save')).toBeDisabled(); // chưa có câu hỏi
    await page.getByTestId('dh-add-new').click();
    await page.getByRole('dialog', { name: 'Chọn dạng hoạt động' }).getByRole('button', { name: /Chọn 1 đáp án/ }).first().click();
    await expect(page.getByRole('dialog', { name: 'Câu hỏi mới của bài đọc' }).getByTestId('passage-view')).toContainText('Con đường đến trường');
    await page.getByRole('dialog', { name: 'Câu hỏi mới của bài đọc' }).getByRole('textbox', { name: 'Đề bài', exact: true }).fill('Con đường đến trường chạy qua đâu?');
    await shot(page, 'gv-doc-hieu-soan-cau');
    await page.getByTestId('dh-item-save').click();
    await expect(page.getByTestId('dh-items').locator('li')).toHaveCount(1);
    await page.getByTestId('dh-save').click();
    await expect(page.getByText('Đã lưu bài đọc “Con đường đến trường” (1 câu hỏi).')).toBeVisible();
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Con đường đến trường' })).toBeVisible();
    w.expectClean();
  });
});

test.describe('Đọc hiểu — học sinh', () => {
  test('điện thoại: bắt buộc đọc hết bài; sau đó câu hỏi + "Xem lại bài đọc"; câu không có bài đọc làm bình thường', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const w = watchErrors(page);
    await learnerLogin(page, 'Minh Khang');
    await page.getByText('Đọc hiểu: Mùa gặt ở quê em').first().click();
    await page.getByTestId('qp-start').click();
    const gate = page.getByTestId('reading-gate');
    await expect(gate).toBeVisible();
    await expect(gate.getByTestId('passage-view')).toContainText('Mùa gặt ở quê em');
    await expect(page.getByTestId('reading-done')).toBeHidden();
    await expect(page.getByText('Kéo xuống đọc hết bài nhé')).toBeVisible();
    await shot(page, 'hs-doc-hieu-dt-doc-bai');
    // Kéo xuống hết bài → hiện nút làm câu hỏi.
    for (let i = 0; i < 12 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
    await page.getByTestId('reading-done').scrollIntoViewIfNeeded();
    await shot(page, 'hs-doc-hieu-dt-doc-xong');
    await page.getByTestId('reading-done').click();
    await expect(page.getByTestId('reading-gate')).toHaveCount(0);
    await expect(page.getByTestId('passage-bar')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Một tấm thảm vàng khổng lồ' })).toBeVisible();
    await shot(page, 'hs-doc-hieu-dt-cau-hoi');
    await page.getByTestId('passage-bar').click();
    await expect(page.getByTestId('passage-sheet')).toBeVisible();
    await shot(page, 'hs-doc-hieu-dt-xem-lai');
    await page.getByTestId('passage-sheet-close').click();
    await expect(page.getByTestId('passage-sheet')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Một tấm thảm vàng khổng lồ' }).click();
    await expect(page.getByLabel('Câu 1, đã làm')).toBeVisible();
    // Bảng câu: nhóm theo bài đọc; câu 6, 7 không có bài đọc → không có thanh bài đọc.
    await expect(page.locator('.ln-qp-navlabel')).toHaveText(['📖 Mùa gặt ở quê em', 'Câu khác']);
    await page.getByLabel('Câu 6, chưa làm').click();
    await expect(page.getByTestId('passage-bar')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'chăm chỉ' })).toBeVisible();
    // Nộp → xem lại bài có bài đọc ở đầu nhóm câu.
    await page.getByTestId('qp-submit-open').click();
    await page.getByTestId('qp-submit').click();
    await expect(page.getByTestId('qp-score')).toContainText('/10 điểm');
    await expect(page.getByTestId('qp-review-passage')).toHaveCount(1);
    await shot(page, 'hs-doc-hieu-dt-ket-qua');
    w.expectClean();
    await ctx.close();
  });

  test('máy tính / màn hình ngang: đọc xong thì bài đọc bên trái, câu hỏi bên phải', async ({ page }) => {
    const w = watchErrors(page);
    await learnerLogin(page, 'Minh Khang');
    await page.getByText('Đọc hiểu: Mùa gặt ở quê em').first().click();
    await page.getByTestId('qp-start').click();
    await expect(page.getByTestId('reading-gate')).toBeVisible();
    await shot(page, 'hs-doc-hieu-mt-doc-bai');
    for (let i = 0; i < 12 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
    await page.getByTestId('reading-done').click();
    const aside = page.getByRole('complementary', { name: 'Bài đọc' });
    await expect(aside.getByTestId('passage-view')).toBeVisible();
    await expect(page.getByTestId('passage-bar')).toHaveCount(0);
    const a = await aside.boundingBox();
    const q = await page.getByRole('region', { name: 'Câu 1' }).boundingBox();
    expect(a && q && a.x + a.width <= q.x + 1).toBe(true); // bài đọc bên trái câu hỏi
    await shot(page, 'hs-doc-hieu-mt-cau-hoi');
    // Tải lại trang: đã đọc rồi thì không bắt đọc lại.
    await page.reload();
    await expect(page.getByRole('complementary', { name: 'Bài đọc' })).toBeVisible();
    await expect(page.getByTestId('reading-gate')).toHaveCount(0);
    w.expectClean();
  });
});
