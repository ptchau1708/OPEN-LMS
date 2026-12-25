import { expect, test } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, TEACHER, watchErrors } from './helpers';

// docs/QUAN_LI_TAI_KHOAN.md, docs/KHO_ANH_AM_THANH.md.

test('quản trị: sửa tên, chuyển lớp, khoá rồi mở khoá', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/tai-khoan');
  await page.getByTestId('users-search').fill('Ngọc Lan');
  const row = page.locator('tr[data-testid^="user-"]').filter({ hasText: 'Ngọc Lan' });
  await expect(row).toHaveCount(1);
  await row.getByTestId('user-edit').click();
  await page.getByTestId('user-name').fill('Nguyễn Ngọc Lan');
  await page.getByTestId('user-class').selectOption({ label: 'Lớp 2A' });
  await page.getByTestId('user-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row).toContainText('Nguyễn Ngọc Lan');
  await expect(row).toContainText('2A');
  // Khoá giáo viên: người đó đăng nhập chỉ thấy lí do.
  await page.getByRole('radio', { name: 'Giáo viên' }).or(page.getByRole('button', { name: 'Giáo viên', exact: true })).first().click();
  await page.getByTestId('user-colan').getByTestId('user-edit').click();
  await page.getByTestId('user-lock-open').click();
  await page.getByTestId('user-lock-reason').fill('Nghỉ dạy từ học kì II');
  await page.getByTestId('user-lock-go').click();
  await expect(page.getByTestId('user-colan')).toContainText('Đang khoá');
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await page.goto(`${TEACHER}/`);
  await page.locator('input.tc-input').first().fill('colan');
  await page.locator('input[type=password]').fill('123456');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByTestId('account-locked')).toContainText('Nghỉ dạy từ học kì II');
  w.expectClean();
});

test('quản trị thêm giáo viên cùng dạy → cô ấy thấy lớp nhưng không cấp tài khoản', async ({ page }) => {
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/lop');
  await page.locator('tr', { hasText: '4A' }).first().getByRole('button', { name: /Sửa/ }).click();
  await page.getByTestId('class-co-add').selectOption({ label: 'Cô Lan (colan)' });
  await expect(page.getByTestId('class-co-list')).toContainText('Cô Lan');
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await teacherLogin(page, 'colan');
  await spaGo(page, '/lop?c=c-4a');
  await expect(page.getByRole('heading', { name: /Lớp 4A/ })).toBeVisible();
  await expect(page.getByTestId('roster-reset-pw')).toHaveCount(0);
  await expect(page.getByTestId('roster-cards')).toHaveCount(0);
  await expect(page.getByTestId('roster-rename')).toHaveCount(0);
  await spaGo(page, '/lop?c=c-2a');
  await expect(page.getByTestId('roster-cards')).toBeVisible();
});

test('chủ nhiệm sửa tên học sinh ngay ở trang Lớp học', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/lop?c=c-2a');
  const btn = page.getByTestId('roster-rename').first();
  const old = ((await btn.getAttribute('aria-label')) ?? '').replace('Sửa tên ', '');
  expect(old).not.toBe('');
  await btn.click();
  const dialog = page.getByRole('dialog', { name: `Sửa tên ${old}` });
  await expect(dialog.getByTestId('rename-name')).toHaveValue(old);
  await expect(dialog.getByTestId('rename-name')).toBeFocused();
  await expect(dialog.getByTestId('rename-go')).toBeDisabled();
  await dialog.getByTestId('rename-name').fill('   ');
  await expect(dialog.getByTestId('rename-go')).toBeDisabled();
  await dialog.getByTestId('rename-name').fill('Lê  Minh Châu ');
  await dialog.getByTestId('rename-name').press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sửa tên Lê Minh Châu', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `Sửa tên ${old}`, exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sửa tên Lê Minh Châu', exact: true })).toBeVisible();
  w.expectClean();
});

test('thẻ QR: giáo viên làm thẻ để in; học sinh mở địa chỉ trên thẻ là vào học', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/lop?c=c-2a');
  await page.getByTestId('roster-cards').click();
  await page.getByTestId('cards-issue').click();
  await expect(page.getByTestId('login-card').filter({ hasText: 'Minh An' })).toHaveCount(1);
  const cards = await page.evaluate(() => localStorage.getItem('openedu:v1:loginCards'));
  const token = Object.values(JSON.parse(cards!) as Record<string, { userId: string; token: string }>)[0].token;
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.getByTestId('roster-cards').click();
  await expect(page.getByRole('dialog')).toContainText('chưa dùng');
  // Bản chạy thử: hai app có kho riêng nên chép thẻ sang app học sinh.
  await page.goto(`${LEARNER}/vao-the#${'0'.repeat(64)}`);
  await expect(page.getByRole('alert')).toContainText('không còn dùng được');
  expect(page.url()).not.toContain('#');
  await page.evaluate((v) => localStorage.setItem('openedu:v1:loginCards', v), cards!);
  await page.goto(`${LEARNER}/`);
  await page.goto(`${LEARNER}/vao-the#${token}`);
  await expect(page.getByText(/^Chào .+!$/).first()).toBeVisible();
  expect(page.url()).not.toContain(token);
  // Máy đang có bạn khác: hỏi trước khi đổi.
  await page.goto(`${LEARNER}/vao-the?x=1#${token}`);
  await expect(page.getByTestId('card-switch')).toBeVisible();
  w.expectClean();
});

test('tải ảnh từ máy vào câu hỏi; bấm Esc giữa chừng không mất chữ đang gõ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/ngan-hang');
  const open = async () => { await page.getByTestId('qb-open').click(); await page.getByRole('dialog').getByRole('button', { name: /Dán văn bản/ }).or(page.getByRole('tab', { name: /Dán văn bản/ })).first().click(); };
  await open();
  const box = page.getByTestId('qb-paste');
  await box.fill('Câu 1. 2 + 3 = ?\nA. 4\nB. 5\nC. 6\nĐáp án: B');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await open();
  await expect(page.getByTestId('qb-paste')).toHaveValue(/2 \+ 3/);
  await page.keyboard.press('Escape');
  // Ảnh từ máy trong trình soạn hoạt động.
  await page.getByRole('button', { name: /Tạo hoạt động/ }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Chọn 1 đáp án/ }).click();
  await page.getByTestId('media-image-file').first().setInputFiles({ name: 'anh.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await expect(page.locator('img[src^="data:image"]').first()).toBeAttached();
  w.expectClean();
});

test('học sinh tải lại trang khi đang thi: không báo nhầm máy khác', async ({ page }) => {
  await learnerLogin(page, 'Ngọc Lan');
  await page.getByText('Kiểm tra cuối học kì I – Toán 4').first().click();
  await page.getByRole('button', { name: /^Bắt đầu( làm bài)?$/ }).click();
  await page.locator('button,[role=radio]').filter({ hasText: '500 dm²' }).first().click();
  await expect(page.getByText(/Đã làm 1\//).first()).toBeVisible();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByText(/Đã làm 1\//).first()).toBeVisible();
  await page.waitForTimeout(4000);
  await expect(page.getByText(/đang mở ở máy/)).toHaveCount(0);
});

test('điểm danh trên điện thoại: mỗi em một dòng, vẫn đổi được trạng thái', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await teacherLogin(page, 'cothu').catch(() => undefined); // điện thoại: thanh bên nằm sau nút Menu
  await expect(page.locator('main')).toBeVisible();
  await spaGo(page, '/diem-danh');
  const rows = page.locator('.tc-att');
  await expect(rows.first()).toBeVisible();
  expect((await rows.first().boundingBox())!.height).toBeLessThan(56);
  await rows.first().getByRole('radio', { name: 'Muộn' }).click();
  await expect(rows.first().getByRole('radio', { name: 'Muộn' })).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
