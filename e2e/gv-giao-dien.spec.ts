import { expect, test, type Page } from '@playwright/test';
import { openAllNav, spaGo, teacherLogin, watchErrors } from './helpers';

test('GV: Việc hôm nay, thanh bên màu ẩn/hiện (Ctrl+\\), số việc, tìm nhanh Ctrl+K', async ({ page }) => {
  const w = watchErrors(page);
  await page.setViewportSize({ width: 1366, height: 900 });
  await teacherLogin(page, 'cothu');

  // Việc hôm nay: có bài viết cần chấm (dữ liệu mẫu), bấm tới hàng chấm bài
  const today = page.getByTestId('today-work');
  await expect(today).toContainText('Việc hôm nay');
  await expect(today.getByTestId('todo-review')).toContainText('bài viết chờ chấm');
  const side = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await expect(side.getByRole('link', { name: 'Chấm bài', exact: true })).toContainText(/\d/);

  // Thanh bên: mục hay dùng ghim sẵn, phần còn lại trong nhóm mở / đóng; mở hết thì mục nào cũng thấy
  await expect(side.getByRole('link', { name: 'Bài giảng', exact: true })).toHaveCount(0);
  await page.getByTestId('nav-g-day').click();
  await expect(side.getByRole('link', { name: 'Bài giảng', exact: true })).toBeVisible();
  await openAllNav(page);
  await expect(side.getByRole('link', { name: 'Nhận xét TT27', exact: true })).toBeVisible();
  // Ghim một mục: lên đầu, nhớ sau khi tải lại
  await page.getByTestId('nav-edit').click();
  await side.getByRole('button', { name: 'Ghim Bài giảng' }).click();
  await side.getByRole('button', { name: 'Bỏ ghim Trực tiếp' }).click();
  await page.getByTestId('nav-edit').click();
  await expect(side.getByRole('link').nth(5)).toHaveAccessibleName('Bài giảng');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

  // Ẩn thanh bên → còn dải biểu tượng; nhớ sau khi tải lại; rê chuột vào thì hiện đầy đủ; bấm để hiện lại
  const app = page.locator('.tc-app');
  await page.getByTestId('side-toggle').click();
  await expect(app).toHaveClass(/tc-app--rail/);
  await page.mouse.move(900, 400);
  await expect(side.getByRole('link', { name: 'Bài giảng', exact: true }).locator('span').last()).toBeHidden();
  await page.reload();
  await expect(page.locator('.tc-app')).toHaveClass(/tc-app--rail/);
  await page.getByTestId('side').hover();
  await expect(side.getByRole('link', { name: 'Bài giảng', exact: true }).locator('span').last()).toBeVisible();
  await page.getByTestId('side-toggle').click();
  await expect(page.locator('.tc-app')).not.toHaveClass(/tc-app--rail/);
  // Ctrl+\ cũng ẩn / hiện
  await page.mouse.move(900, 400);
  await page.keyboard.press('Control+Backslash');
  await expect(page.locator('.tc-app')).toHaveClass(/tc-app--rail/);
  await page.keyboard.press('Control+Backslash');
  await expect(page.locator('.tc-app')).not.toHaveClass(/tc-app--rail/);

  // Ctrl+K: tìm học sinh không dấu
  await page.keyboard.press('Control+k');
  const box = page.getByTestId('cmdk');
  await expect(box).toBeVisible();
  await page.getByTestId('cmdk-input').fill('ngoc lan');
  await expect(box.getByRole('option').first()).toContainText('Ngọc Lan');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/hoc-sinh\//);
  await expect(box).toHaveCount(0);

  // Mở bằng nút, gõ trang
  await page.getByTestId('cmdk-open').click();
  await page.getByTestId('cmdk-input').fill('diem danh');
  await expect(page.getByRole('option', { name: /Điểm danh/ }).first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/diem-danh/);

  // Esc đóng
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('cmdk')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('cmdk')).toHaveCount(0);
  w.expectClean();
});

test('GV điện thoại: ngăn kéo và ô tìm nhanh', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await teacherLogin(page, 'cothu');
  await page.getByRole('button', { name: 'Tìm nhanh', exact: true }).click();
  await page.getByTestId('cmdk-input').fill('phu huynh');
  await page.getByRole('option', { name: /^Phụ huynh/ }).first().click();
  await expect(page).toHaveURL(/\/phu-huynh/);
  // Thanh dưới: việc hằng ngày trong một chạm
  const bar = page.getByRole('navigation', { name: 'Thanh dưới' });
  await bar.getByRole('link', { name: /Điểm danh/ }).click();
  await expect(page).toHaveURL(/\/diem-danh/);
  await page.getByRole('button', { name: 'Mở menu' }).click();
  await openAllNav(page);
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Thảo luận', exact: true })).toBeVisible();
  await ctx.close();
});

/** Ô có thật sự nhìn thấy trọn vẹn không (không bị phần tử khác cắt hoặc che): dò lưới điểm bên trong ô. */
const fullySeen = (page: Page, selector: string) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  if (r.left < 0 || r.right > innerWidth) return false;
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) {
    if (!el.contains(document.elementFromPoint(r.left + (r.width * i) / 10, r.top + (r.height * j) / 10))) return false;
  }
  return true;
}, selector);

test('quản trị: bảng thông báo không bị thanh bên cắt; ẩn thanh bên là ẩn ngay; nhóm đang xem thu lại được', async ({ page }) => {
  const w = watchErrors(page);
  await page.setViewportSize({ width: 1110, height: 830 });
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/tai-khoan');

  // Bảng thông báo hiện trọn vẹn, đè lên trang
  await page.getByTestId('notify-bell').click();
  await expect(page.getByTestId('notify-panel')).toBeVisible();
  await expect.poll(() => fullySeen(page, '.tc-bell__panel')).toBe(true);
  await page.keyboard.press('Escape');

  // Nhóm Quản trị (đang chứa trang này) thu lại được; sang trang khác trong nhóm thì tự mở
  const group = page.getByTestId('nav-g-quan-tri');
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('side').getByRole('link', { name: 'Tài khoản', exact: true })).toHaveCount(0);
  await spaGo(page, '/quan-tri/lop');
  await expect(group).toHaveAttribute('aria-expanded', 'true');

  // Bấm "Ẩn thanh bên": thu ngay dù chuột còn trên thanh; rê ra rồi vào lại thì tạm hiện, thông báo vẫn đủ
  const side = page.getByTestId('side');
  const width = () => side.evaluate((e) => Math.round(e.getBoundingClientRect().width));
  await page.getByTestId('side-toggle').click();
  await expect.poll(width).toBe(64);
  await page.mouse.move(700, 400);
  await page.mouse.move(30, 300);
  await expect.poll(width).toBe(248);
  await page.getByTestId('notify-bell').click();
  await expect.poll(() => fullySeen(page, '.tc-bell__panel')).toBe(true);
  // Rời chuột: thanh bên và bảng thông báo cùng đóng
  await page.mouse.move(900, 700);
  await expect.poll(width).toBe(64);
  await expect(page.getByTestId('notify-panel')).toHaveCount(0);
  expect(w.errors).toEqual([]);
});
