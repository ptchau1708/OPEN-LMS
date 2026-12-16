import { expect, test } from '@playwright/test';
import { learnerLogin, watchErrors } from './helpers';

/**
 * App vừa được cập nhật (Vercel build lại): trang đang mở bản cũ xin tệp mã cũ (assets/…-<mã cũ>.js) không còn nữa.
 * Trước đây HS kẹt ở "Ôi, có trục trặc rồi! Failed to fetch dynamically imported module…" (bấm Thử lại vẫn lỗi).
 * Nay app tự tải lại trang một lần → mở được bài.
 */
test('app vừa cập nhật: tệp mã cũ không còn → tự tải lại trang, HS mở được bài', async ({ page }) => {
  const w = watchErrors(page);
  let armed = false;
  let broken = '';
  const asked: string[] = [];
  // Sau khi đăng nhập: tệp mã đầu tiên app xin thêm → máy chủ trả trang HTML (như Vercel trả cho tệp đã bị xoá).
  await page.route(/\/assets\/[^/]+\.js$/, (route) => {
    const url = route.request().url();
    if (armed) asked.push(url);
    if (armed && !broken) {
      broken = url;
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>OPEN-EDU</title>' });
    }
    return route.continue();
  });
  await learnerLogin(page, 'Minh Khang');
  armed = true;
  await page.getByText('Đọc hiểu: Vòng đời của ếch').first().click();
  await expect(page.getByTestId('qp-start')).toBeVisible();
  expect(broken, 'có một tệp mã bị hỏng').not.toBe('');
  expect(asked.filter((u) => u === broken).length, 'tự tải lại rồi xin lại đúng tệp đó').toBe(2);
  await expect(page.getByTestId('stale-app')).toHaveCount(0);
  // Lỗi tải mảnh mã đã được xử lý (tải lại) — không tính là lỗi trang
  expect(w.errors.filter((m) => !/dynamically imported module|MIME type|Failed to fetch/i.test(m))).toEqual([]);
});
