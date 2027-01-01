import { expect, test, type Page } from '@playwright/test';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/** Báo bài mới cho thầy/cô, mục nào báo mục đó (SQL 54); hộp nộp bài hiện tên em đã nộp, chưa nộp ngay ở danh sách. docs/NOP_BAI.md */
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); } };
const nav = (page: Page, name: string) => page.getByTestId('nav-pins').getByRole('link', { name, exact: true });

test('số báo ở thanh bên, Việc hôm nay; mở hộp thì hết báo, vẫn đánh dấu em mới nộp', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await expect(page.getByTestId('todo-drop')).toContainText('1');
  await expect(page.getByTestId('todo-done')).toContainText('1');
  await expect(nav(page, 'Hộp nộp bài').locator('.tc-nav__badge')).toHaveText('1');
  await expect(nav(page, 'Giao bài & kết quả').locator('.tc-nav__badge')).toHaveText('1');
  await shot(page, 'bao-1-tong-quan');
  await page.getByTestId('todo-drop').click(); // chỉ một hộp có bài mới: vào thẳng hộp
  await expect(page).toHaveURL(/\/nop-bai\/hop-tranh-c-4a$/);
  await expect(nav(page, 'Hộp nộp bài').locator('.tc-nav__badge')).toHaveCount(0);
  await expect(page.getByTestId('nb-item').filter({ hasText: 'Ngọc Lan' })).toContainText('mới');
  await expect(page.getByTestId('nb-item').filter({ hasText: 'Đăng Khoa' })).not.toContainText('mới');
  await expect(nav(page, 'Giao bài & kết quả').locator('.tc-nav__badge')).toHaveText('1'); // mục khác giữ nguyên
  // Bài kiểm tra vừa nộp
  await spaGo(page, '/');
  await expect(page.getByTestId('todo-drop')).toHaveCount(0);
  await page.getByTestId('todo-done').click();
  await expect(page).toHaveURL(/\/de-kiem-tra\/.+\/ket-qua$/);
  await expect(page.getByRole('row').filter({ hasText: 'Phương Thảo' }).locator('.tc-fresh')).toHaveText('mới');
  await expect(page.getByRole('row').filter({ hasText: 'Hoài Nam' }).locator('.tc-fresh')).toHaveCount(0);
  await expect(nav(page, 'Giao bài & kết quả').locator('.tc-nav__badge')).toHaveCount(0);
  w.expectClean();
});

test('Bài đã giao: mục Mới làm xong gom mọi loại; đánh dấu đã xem hết', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/giao-bai');
  await page.getByTestId('given-tab-moi').click();
  const rows = page.getByTestId('given-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Vẽ tranh' }).getByTestId('given-new-n')).toHaveText('1 bài mới');
  await expect(rows.filter({ hasText: 'Kiểm tra cuối học kì' }).getByTestId('given-new-n')).toHaveText('1 em mới xong');
  await shot(page, 'bao-2-moi-lam-xong');
  await page.getByTestId('news-seen').click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId('news-bar')).toHaveCount(0);
  // Chỉ xem hai mục của bài giao: trước 8 giờ sáng, Điểm danh có số báo riêng vì lớp chưa điểm danh.
  for (const name of ['Giao bài & kết quả', 'Hộp nộp bài']) await expect(nav(page, name).locator('.tc-nav__badge')).toHaveCount(0);
  w.expectClean();
});

test('hộp nộp bài: thấy ngay tên em đã nộp, chưa nộp; bấm tên mở bài của em; hộp đã đóng bấm mới hiện', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/nop-bai?lop=c-4a');
  const box = page.getByTestId('nb-box').filter({ hasText: 'Vẽ tranh' });
  await expect(box.getByTestId('nb-who')).toContainText('2/8 em đã nộp');
  await expect(box.getByTestId('nb-new-n')).toHaveText('1 mới');
  await expect(box.getByTestId('nb-who-sent').getByRole('link')).toHaveText(['Ngọc Lanmới', 'Đăng Khoa']); // em mới nộp đứng trước
  await expect(box.getByTestId('nb-who-missing')).toContainText('Minh Hải');
  await expect(box.getByTestId('nb-who-missing').locator('.nb-kid')).toHaveCount(6);
  await shot(page, 'bao-3-hop');
  const old = page.getByTestId('nb-box').filter({ hasText: 'Đọc to' });
  await expect(old.getByTestId('nb-who')).toContainText('1/8 em đã nộp');
  await expect(old.getByTestId('nb-who-missing')).toHaveCount(0);
  await old.getByTestId('nb-who').click();
  await expect(old.getByTestId('nb-who-missing').locator('.nb-kid')).toHaveCount(7);
  await box.getByRole('link', { name: /Đăng Khoa/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Đăng Khoa');
  await expect(page).toHaveURL(/\/nop-bai\/hop-tranh-c-4a$/); // tải lại trang không mở bài lần nữa
  w.expectClean();
});

test('điện thoại: tên em xếp gọn, không tràn ngang', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await teacherLogin(page, 'cothu');
  await page.goto(`${new URL(page.url()).origin}/nop-bai?lop=c-4a`);
  await expect(page.getByTestId('nb-who-missing').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await shot(page, 'bao-4-dien-thoai');
  await ctx.close();
});
