import { expect, test } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

test('rời trang rồi quay lại vẫn còn chữ đang gõ: TT27, Điểm danh, Gửi phụ huynh', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  // Gửi phụ huynh
  await spaGo(page, '/phu-huynh?the=gui');
  await page.getByTestId('ph-title').fill('Nhắc mang áo mưa');
  await page.getByTestId('ph-body').fill('Mai trời mưa, các con mang áo mưa nhé.');
  // Điểm danh
  await spaGo(page, '/diem-danh');
  const first = page.locator('.tc-att').first();
  await first.getByRole('radio', { name: 'Muộn' }).click();
  await expect(first).toHaveClass(/tc-att--muon/);
  // TT27
  await spaGo(page, '/tt27');
  const cell = page.locator('.tc-tt27 textarea').first();
  await cell.fill('Em đọc to, rõ ràng, viết chữ đẹp.');
  // Tải lại cả trang rồi kiểm tra từng chỗ
  await page.reload();
  await expect(page.getByTestId('draft-note')).toContainText('1 em');
  await expect(page.locator('.tc-tt27 textarea').first()).toHaveValue('Em đọc to, rõ ràng, viết chữ đẹp.');
  await page.getByRole('button', { name: /^Lưu nháp/ }).click();
  await expect(page.getByText('Đã lưu nháp.')).toBeVisible();
  await expect(page.getByTestId('draft-note')).toHaveCount(0);
  await spaGo(page, '/diem-danh');
  await expect(page.getByTestId('draft-note')).toBeVisible();
  await expect(page.locator('.tc-att').first()).toHaveClass(/tc-att--muon/);
  await page.getByRole('button', { name: 'Lưu điểm danh' }).click();
  await expect(page.getByTestId('draft-note')).toHaveCount(0);
  await spaGo(page, '/phu-huynh?the=gui');
  await expect(page.getByTestId('ph-title')).toHaveValue('Nhắc mang áo mưa');
  await page.getByTestId('draft-drop').click();
  await expect(page.getByTestId('ph-title')).toHaveValue('');
  // Lưu rồi / bỏ rồi thì lần sau không nhắc nữa
  await spaGo(page, '/tt27');
  await expect(page.locator('.tc-tt27 textarea').first()).toHaveValue('Em đọc to, rõ ràng, viết chữ đẹp.');
  await expect(page.getByTestId('draft-note')).toHaveCount(0);
  w.expectClean();
});

test('giao bài: hạn nộp trước giờ mở thì khoá nút và nói rõ; ngày viết đầy đủ', async ({ page }) => {
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/giao-bai/moi');
  await page.getByLabel('Mở lúc').fill('2030-01-15T07:00');
  await page.getByLabel('Hạn nộp', { exact: true }).fill('2030-01-14T20:00');
  await expect(page.getByTestId('due-problem')).toHaveText('Hạn nộp phải sau giờ mở.');
  await expect(page.getByTestId('assign-go')).toBeDisabled();
  await page.getByLabel('Hạn nộp', { exact: true }).fill('2030-01-18T20:00');
  await expect(page.getByTestId('due-problem')).toHaveCount(0);
  await expect(page.getByText('Thứ Sáu, 18/01/2030 · 20:00')).toBeVisible();
});

test('học sinh: bài không còn thì luôn có đường về trang Hôm nay', async ({ page }) => {
  await learnerLogin(page);
  for (const p of ['/bai/khong-co', '/goi/khong-co', '/viet/khong-co', '/thao-luan/khong-co', '/dau-truong/giai/khong-co']) {
    await spaGo(page, p);
    const home = page.getByRole('link', { name: 'Về trang Hôm nay' }).or(page.getByRole('button', { name: /Về trang Hôm nay|Về trang chính/ })).first();
    await expect(home, p).toBeVisible();
    await home.click();
    await expect(page).toHaveURL(`${LEARNER}/`);
  }
});
