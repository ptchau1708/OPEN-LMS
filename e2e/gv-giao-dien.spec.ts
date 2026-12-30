import { expect, test, type Page } from '@playwright/test';
import { navGo, navLabels, openNav, spaGo, teacherLogin, watchErrors } from './helpers';

test('GV: Việc hôm nay, thanh bên (nhóm, ghim, thu gọn Ctrl+\\), số việc, tìm nhanh Ctrl+K', async ({ page }) => {
  const w = watchErrors(page);
  await page.setViewportSize({ width: 1366, height: 900 });
  await teacherLogin(page, 'cothu');

  // Việc hôm nay: có bài viết cần chấm (dữ liệu mẫu), bấm tới hàng chấm bài
  const today = page.getByTestId('today-work');
  await expect(today).toContainText('Việc hôm nay');
  await expect(today.getByTestId('todo-review')).toContainText('bài viết chờ chấm');
  const side = page.getByRole('navigation', { name: 'Điều hướng chính' });
  await expect(side.getByRole('link', { name: 'Chấm bài', exact: true })).toContainText(/\d/);

  // Thanh bên vừa một màn hình; bấm một nhóm thì mở bảng bên cạnh, không mục nào trên thanh bên bị xô
  const pins = page.getByTestId('nav-pins');
  const fly = page.getByTestId('nav-fly');
  const giao = page.getByTestId('nav-g-giao');
  expect(await side.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  const y = () => giao.evaluate((e) => Math.round(e.getBoundingClientRect().top));
  const y0 = await y();
  await expect(side.getByRole('link', { name: 'Bài giảng', exact: true })).toHaveCount(0);
  await openNav(page, 'day');
  await expect(fly.getByRole('link', { name: 'Bài giảng', exact: true })).toContainText('Soạn bài');
  expect(await y()).toBe(y0);
  await expect.poll(() => fullySeen(page, '.tc-fly')).toBe(true);
  // Đổi nhóm bằng một lần bấm; bấm ra ngoài, bấm lại nhóm, bấm × đều đóng
  await giao.click();
  await expect(fly.getByRole('heading')).toHaveText('Giao và chấm');
  await giao.click();
  await expect(fly).toHaveCount(0);
  await giao.click();
  await page.mouse.click(1200, 60);
  await expect(fly).toHaveCount(0);
  await giao.click();
  await fly.getByRole('button', { name: 'Đóng bảng' }).click();
  await expect(fly).toHaveCount(0);
  expect(await navLabels(page)).toEqual(expect.arrayContaining(['Bài giảng', 'Nhận xét TT27', 'Báo cáo', 'Vườn lớp & huy hiệu']));

  // Bàn phím: mũi tên sang phải mở bảng, xuống dưới chọn mục, Esc đóng và trả con trỏ về nhóm
  await page.getByTestId('nav-g-day').focus();
  await page.keyboard.press('ArrowRight');
  await expect(fly.getByRole('link', { name: 'Bài giảng', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(fly.getByRole('link', { name: 'Ngân hàng câu hỏi', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(fly).toHaveCount(0);
  await expect(page.getByTestId('nav-g-day')).toBeFocused();

  // Ghim ngay trong bảng: lên Hay dùng, vẫn còn trong nhóm, nhớ sau khi tải lại
  await openNav(page, 'day');
  await expect(fly).toContainText('Bấm ngôi sao');
  await fly.getByRole('button', { name: 'Ghim Bài giảng' }).click();
  await fly.getByRole('button', { name: 'Bỏ ghim Trực tiếp' }).click();
  await expect(fly.getByRole('link', { name: 'Bài giảng', exact: true })).toBeVisible();
  await expect(fly).not.toContainText('Bấm ngôi sao');
  await page.keyboard.press('Escape');
  const names = () => pins.getByRole('link').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label')));
  expect(await names()).toEqual(['Giao bài & kết quả', 'Chấm bài', 'Hộp nộp bài', 'Điểm danh', 'Phụ huynh', 'Bài giảng']);
  // Bỏ ghim ngay trên thanh bên khi rê chuột
  await pins.getByRole('link', { name: 'Điểm danh' }).hover();
  await pins.getByRole('button', { name: 'Bỏ ghim Điểm danh' }).click();
  await page.reload();
  await expect(pins.getByRole('link')).toHaveCount(5);
  expect(await names()).toEqual(['Giao bài & kết quả', 'Chấm bài', 'Hộp nộp bài', 'Phụ huynh', 'Bài giảng']);

  // Thu gọn → còn dải biểu tượng, rê chuột chỉ hiện tên mục (không bung cả thanh); nhớ sau khi tải lại
  const app = page.locator('.tc-app');
  const wide = () => page.getByTestId('side').evaluate((e) => Math.round(e.getBoundingClientRect().width));
  // Nút ☰ ở đầu thanh, thu hay mở đều nằm yên một chỗ
  const nut = () => page.getByTestId('side-toggle').evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
  const cho = await nut();
  expect(cho[1]).toBeLessThan(60);
  await page.getByTestId('side-toggle').click();
  await expect(app).toHaveClass(/tc-app--rail/);
  await expect.poll(nut).toEqual(cho);
  await page.reload();
  await expect(app).toHaveClass(/tc-app--rail/);
  await pins.getByRole('link', { name: 'Bài giảng' }).hover();
  await expect(page.locator('.tc-sidetip')).toHaveText('Bài giảng');
  await expect.poll(wide).toBe(64);
  await navGo(page, 'lop', 'Lớp học');
  await expect(page).toHaveURL(/\/lop$/);
  await page.getByTestId('side-toggle').click();
  await expect(app).not.toHaveClass(/tc-app--rail/);
  // Đang thu gọn: bấm chỗ trống trên dải cũng mở rộng; có bảng đang mở thì lần bấm đó chỉ đóng bảng. Đang mở rộng thì bấm chỗ trống không làm gì
  await page.getByTestId('side-toggle').click();
  await expect.poll(wide).toBe(64);
  const trong = async () => { const r = (await page.getByTestId('side').boundingBox())!; const u = (await page.locator('.tc-user').boundingBox())!; await page.mouse.click(r.x + 32, u.y - 30); };
  await openNav(page, 'day');
  await trong();
  await expect(page.getByTestId('nav-fly')).toHaveCount(0);
  await expect(app).toHaveClass(/tc-app--rail/);
  await trong();
  await expect(app).not.toHaveClass(/tc-app--rail/);
  await expect.poll(wide).toBe(240);
  await trong();
  await expect(app).not.toHaveClass(/tc-app--rail/);
  // Ctrl+\ cũng thu gọn / mở rộng
  await page.keyboard.press('Control+Backslash');
  await expect(app).toHaveClass(/tc-app--rail/);
  await page.keyboard.press('Control+Backslash');
  await expect(app).not.toHaveClass(/tc-app--rail/);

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
  // Ngăn kéo: bấm nhóm thì bảng phủ lên ngăn kéo, có nút quay lại; chọn mục thì ngăn kéo tự đóng
  const side = page.getByTestId('side');
  await expect(side).toBeHidden();
  await page.getByRole('button', { name: 'Mở menu' }).click();
  await openNav(page, 'vui');
  await page.getByRole('button', { name: 'Quay lại thanh bên' }).click();
  await expect(page.getByTestId('nav-fly')).toHaveCount(0);
  await openNav(page, 'day');
  await expect.poll(() => fullySeen(page, '.tc-fly')).toBe(true);
  await page.getByRole('button', { name: 'Ghim Thảo luận' }).click();
  await page.getByTestId('nav-fly').getByRole('link', { name: 'Thảo luận', exact: true }).click();
  await expect(page).toHaveURL(/\/thao-luan/);
  await expect(side).toBeHidden();
  await bar.getByRole('button', { name: 'Tất cả' }).click();
  // Bấm lại đúng mục đang mở thì ngăn kéo cũng đóng
  await page.getByTestId('nav-pins').getByRole('link', { name: 'Thảo luận' }).click();
  await expect(side).toBeHidden();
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

test('quản trị: bảng thông báo và bảng tài khoản không bị thanh bên cắt, cả khi thu gọn; màn hẹp tự thu gọn', async ({ page }) => {
  const w = watchErrors(page);
  await page.setViewportSize({ width: 1110, height: 830 });
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/tai-khoan');

  // Bảng thông báo hiện trọn vẹn, đè lên trang
  await page.getByTestId('notify-bell').click();
  await expect(page.getByTestId('notify-panel')).toBeVisible();
  await expect.poll(() => fullySeen(page, '.tc-bell__panel')).toBe(true);
  await page.keyboard.press('Escape');

  // Nhóm chứa trang đang xem được tô, mục đang xem được tô trong bảng
  await expect(page.getByTestId('nav-g-quan-tri')).toHaveClass(/is-active/);
  await openNav(page, 'quan-tri');
  await expect(page.getByTestId('nav-fly').locator('.is-active')).toHaveAttribute('aria-label', 'Tài khoản');
  await page.keyboard.press('Escape');

  const width = () => page.getByTestId('side').evaluate((e) => Math.round(e.getBoundingClientRect().width));
  await page.getByTestId('side-toggle').click();
  await expect.poll(width).toBe(64);
  await page.getByTestId('notify-bell').click();
  await expect.poll(() => fullySeen(page, '.tc-bell__panel')).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('notify-panel')).toHaveCount(0);
  await page.locator('.tc-user__btn').click();
  await expect.poll(() => fullySeen(page, '.tc-user__menu')).toBe(true);
  await page.mouse.click(900, 40);
  await expect(page.locator('.tc-user__menu')).toHaveCount(0);

  // Chưa chọn gì thì màn hẹp tự thu gọn, màn rộng tự mở; đã chọn thì theo lựa chọn
  await page.evaluate(() => localStorage.removeItem('tc-side'));
  await page.reload();
  await expect.poll(width).toBe(240);
  await page.setViewportSize({ width: 1024, height: 700 });
  await expect.poll(width).toBe(64);
  await page.getByTestId('side-toggle').click();
  await expect.poll(width).toBe(240);
  expect(w.errors).toEqual([]);
});

test('thanh bên gợi ý ghim mục hay mở; mỗi tài khoản nhớ riêng', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  const sug = page.getByTestId('nav-suggest');
  for (let i = 0; i < 5; i++) {
    await expect(sug).toHaveCount(0);
    await navGo(page, 'giao', 'Đề kiểm tra');
    await spaGo(page, '/');
    await expect(page.getByTestId('today-work')).toBeVisible();
  }
  await expect(sug).toContainText('Đề kiểm tra');
  await sug.getByRole('button', { name: 'Đưa lên' }).click();
  await expect(sug).toHaveCount(0);
  await expect(page.getByTestId('nav-pins').getByRole('link', { name: 'Đề kiểm tra' })).toBeVisible();
  // "Không cần" thì thôi hẳn
  for (let i = 0; i < 6; i++) { await navGo(page, 'day', 'Ôn thi'); await spaGo(page, '/'); await expect(page.getByTestId('today-work')).toBeVisible(); }
  await sug.getByRole('button', { name: 'Không cần' }).click();
  await navGo(page, 'day', 'Ôn thi');
  await expect(sug).toHaveCount(0);
  // Người khác dùng chung máy: thanh bên của riêng họ
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await teacherLogin(page, 'colan');
  await expect(page.getByTestId('nav-pins').getByRole('link')).toHaveCount(6);
  await expect(page.getByTestId('nav-pins').getByRole('link', { name: 'Đề kiểm tra' })).toHaveCount(0);
  w.expectClean();
});
