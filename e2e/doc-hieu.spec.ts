import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors, openAllNav } from './helpers';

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
    await openAllNav(page);
    await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Đọc hiểu' }).click();
    await expect(page.getByRole('heading', { name: 'Đọc hiểu', level: 1 })).toBeVisible();
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Mùa gặt ở quê em' })).toBeVisible();
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Mùa gặt ở quê em' })).toContainText('6 câu hỏi');
    // Mức độ từng câu trên thẻ bài đọc (M1 / M2 / M3).
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Mùa gặt ở quê em' }).getByTestId('dh-card-levels')).toContainText('M3');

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
    await expect(page.getByTestId('qb-row')).toHaveCount(7); // có 1 câu "Trả lời viết" thầy/cô chấm
    await shot(page, 'gv-doc-hieu-tai-len');
    await page.getByTestId('qb-save').click();
    await expect(page.getByText('Đã lưu bài đọc')).toHaveCount(2);
    await page.getByTestId('qb-done').click();

    // Mẫu là lớp 4 → xem "Mọi lớp".
    await page.getByLabel('Lớp', { exact: true }).selectOption('');
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Buổi sáng ở chợ quê' })).toContainText('5 câu hỏi');
    await expect(page.getByTestId('dh-card').filter({ hasText: 'Cánh diều' })).toContainText('Thơ');
    await page.getByTestId('dh-genre').selectOption('tho');
    await expect(page.getByTestId('dh-card')).toHaveCount(2); // Cánh diều + Hạt mưa (lớp 3)
    await page.getByTestId('dh-genre').selectOption('');
    await shot(page, 'gv-doc-hieu-danh-sach');

    // Xem như học sinh.
    await page.getByTestId('dh-card').filter({ hasText: 'Buổi sáng ở chợ quê' }).getByTestId('dh-view').click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByTestId('passage-view')).toContainText('Buổi sáng ở chợ quê');
    await expect(dlg.getByRole('heading', { name: /^Câu 4/ })).toBeVisible();
    await expect(dlg.getByRole('heading', { name: /^Câu 5/ })).toContainText('M3 · Vận dụng'); // mức độ từng câu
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
    // Bài mẫu có khởi động từ ngữ (nối từ với nghĩa) — bỏ qua ở đây (xem ho-tro-doc.spec.ts).
    await page.getByTestId('warmup-skip').click();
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
    // Câu 6: "Trả lời viết" (thầy/cô chấm) — em gõ câu trả lời.
    await page.getByLabel('Câu 6, chưa làm').click();
    await expect(page.getByTestId('or-input')).toBeVisible();
    await page.getByTestId('or-input').fill('Hạt gạo làm ra rất vất vả nhờ công sức của người nông dân. Em sẽ ăn hết cơm, không bỏ phí.');
    await expect(page.getByTestId('or-count')).toContainText('chữ');
    await shot(page, 'hs-doc-hieu-dt-tra-loi-viet');
    // Bảng câu: nhóm theo bài đọc; câu 7, 8 không có bài đọc → không có thanh bài đọc.
    await expect(page.locator('.ln-qp-navlabel')).toHaveText(['📖 Mùa gặt ở quê em', 'Câu khác']);
    await page.getByLabel('Câu 7, chưa làm').click();
    await expect(page.getByTestId('passage-bar')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'chăm chỉ' })).toBeVisible();
    // Nộp → xem lại bài có bài đọc ở đầu nhóm câu.
    await page.getByTestId('qp-submit-open').click();
    await page.getByTestId('qp-submit').click();
    await expect(page.getByTestId('qp-score')).toContainText('/10 điểm');
    await expect(page.getByTestId('qp-pending')).toContainText('Chờ thầy/cô chấm 1'); // câu viết chờ chấm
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
    await page.getByTestId('warmup-skip').click();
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

test.describe('Đọc hiểu — mức độ, chấm câu viết, hồ sơ học sinh', () => {
  test('soạn bài đọc: đếm câu theo mức, đổi mức ngay trong danh sách câu', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/doc-hieu');
    await page.getByTestId('dh-card').filter({ hasText: 'Mùa gặt ở quê em' }).getByTestId('dh-edit').click();
    const lv = page.getByTestId('dh-levels');
    await expect(lv).toContainText('M1 2');
    await expect(lv).toContainText('M2 2');
    await expect(lv).toContainText('M3 2');
    const sel = page.getByTestId('dh-level').first();
    await expect(sel).toHaveValue('1');
    await sel.selectOption('3');
    await expect(lv).toContainText('M1 1');
    await expect(lv).toContainText('M3 3');
    await shot(page, 'gv-doc-hieu-muc-do');
    w.expectClean();
  });

  test('chấm câu "Trả lời viết" + sửa kết quả máy chấm; hồ sơ học sinh có bài làm & kết quả', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/giao-bai/goi/as-5a-dochieu');
    await expect(page.getByTestId('qp-waiting')).toContainText('Chờ chấm 2 em');
    const row = page.getByTestId('qp-progress').locator('tr').filter({ hasText: 'Hồng Phúc' });
    await expect(row.getByTestId('qp-pending')).toContainText('Chờ chấm 1 câu');
    await row.getByTestId('qp-view').click();
    const dlg = page.getByRole('dialog', { name: /Bài làm của Hồng Phúc/ });
    await expect(dlg.getByTestId('qp-review-sum')).toContainText('Còn 1 câu chờ chấm');
    // Mở sẵn câu chờ chấm: có đáp án mẫu + ý cần có, nút 0 · ¼ · ½ · ¾ · Trọn điểm.
    const panel = dlg.getByTestId('qp-grade');
    await expect(panel).toContainText('Ý cần có');
    await expect(panel.getByTestId('qp-step')).toHaveCount(5);
    await panel.scrollIntoViewIfNeeded();
    await shot(page, 'gv-cham-cau-viet');
    await panel.getByTestId('qp-step').filter({ hasText: '¾' }).click();
    await panel.getByTestId('qp-comment').fill('Ý đúng rồi, em viết thêm việc em sẽ làm nhé.');
    await panel.getByTestId('qp-grade-save').click();
    await expect(dlg.getByTestId('qp-review-sum')).not.toContainText('chờ chấm');
    await expect(dlg.locator('.ot-review > li.is-pend')).toHaveCount(0);
    // Sửa kết quả máy chấm: một câu máy tính sai / bỏ trống → tính đúng.
    // Câu em bỏ trống → thầy/cô vẫn có thể tính đúng (vd. em làm trên giấy).
    const no = (await dlg.locator('.ot-review > li.is-skip').first().locator('.ot-review__head > span').first().textContent()) ?? '';
    const wrong = dlg.locator('.ot-review > li').filter({ has: page.locator('.ot-review__head > span', { hasText: new RegExp(`^${no}$`) }) });
    await wrong.locator('.ot-review__head').click();
    await wrong.getByTestId('qp-mark-right').click();
    await wrong.getByTestId('qp-grade-save').click();
    await expect(wrong).toHaveClass(/is-ok/);
    await expect(wrong.locator('.qp-manual')).toBeVisible(); // "· thầy/cô chấm"
    await wrong.getByTestId('qp-grade').scrollIntoViewIfNeeded();
    await shot(page, 'gv-sua-ket-qua-may-cham');
    await dlg.getByRole('button', { name: 'Đóng' }).first().click();
    await expect(row.getByTestId('qp-pending')).toHaveCount(0);

    // Hồ sơ học sinh › Bài làm & kết quả.
    await spaGo(page, '/hoc-sinh/u-ngan5a2');
    const card = page.getByTestId('profile-results');
    await expect(card).toBeVisible();
    const pk = card.getByTestId('profile-packs');
    await expect(pk).toContainText('Đọc hiểu: Mùa gặt ở quê em');
    await expect(pk.locator('tr').filter({ hasText: 'Đọc hiểu: Mùa gặt ở quê em' })).toContainText('Chờ chấm 1 câu');
    await card.scrollIntoViewIfNeeded();
    await shot(page, 'gv-ho-so-bai-lam');
    await card.getByRole('button', { name: /Ôn thi/ }).click();
    await expect(card.getByTestId('profile-onthi').or(card.getByText('Em chưa làm bài luyện ôn thi nào.'))).toBeVisible();
    await card.getByRole('button', { name: /Đề kiểm tra/ }).click();
    await expect(card.getByTestId('profile-exams').or(card.getByText('Em chưa có đề kiểm tra nào.'))).toBeVisible();
    await card.getByRole('button', { name: /Gói câu hỏi/ }).click();
    await pk.locator('tr').filter({ hasText: 'Đọc hiểu: Mùa gặt ở quê em' }).getByRole('link', { name: 'Chấm bài' }).click();
    await page.waitForURL(/\/giao-bai\/goi\/as-5a-dochieu/);
    w.expectClean();
  });
});
