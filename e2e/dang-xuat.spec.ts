import { expect, test } from '@playwright/test';
import { teacherLogin } from './helpers';

// Bấm "Đăng xuất" phải về ngay màn hình đăng nhập, KHÔNG cần tải lại trang. Lỗi cũ: bộ nhớ đệm bị xoá nhưng
// App vẫn giữ hồ sơ cũ → giao diện quản trị còn nguyên, mọi trang mở sau đó bị máy chủ từ chối (401).
for (const who of ['admin', 'cothu']) {
  test(`${who}: đăng xuất về ngay màn hình đăng nhập`, async ({ page }) => {
    await teacherLogin(page, who);
    await page.locator('.tc-user__btn').click();
    await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
    await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toHaveCount(0);
    // Tải lại trang vẫn ở màn hình đăng nhập (phiên đã bỏ thật).
    await page.reload();
    await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible();
  });
}
