import { expect, test, type Page } from '@playwright/test';
import { LEARNER, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Chia sẻ link bài đã giao (docs/CHIA_SE_LINK.md): thầy/cô lấy link + tin nhắn mẫu dán nhóm Zalo, gửi riêng từng em / phụ huynh,
 * mã QR; em bấm link → đăng nhập → vào thẳng bài.
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

test('thầy/cô: lấy link bài đã giao, tin nhắn mẫu cho nhóm Zalo, tin nhắn riêng từng em, mã QR', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai');
  const card = page.getByTestId('given-row').filter({ hasText: 'Đọc hiểu: Mùa gặt ở quê em' });
  await card.getByTestId('given-more').click();
  await card.getByTestId('share-link').click();
  const dlg = page.getByTestId('share-dialog');
  await expect(dlg.getByTestId('share-url')).toHaveValue(`${LEARNER}/goi-cau-hoi/as-5a-dochieu`);
  await expect(dlg.getByTestId('share-msg')).toHaveValue(/Đọc hiểu: Mùa gặt ở quê em[\s\S]*Hạn nộp[\s\S]*goi-cau-hoi\/as-5a-dochieu/);
  await expect(dlg.getByRole('img', { name: /Mã QR mở bài/ })).toBeVisible();
  await dlg.getByTestId('share-copy-msg').click();
  await expect(dlg.getByTestId('share-copy-msg')).toHaveText(/Đã chép/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/goi-cau-hoi/as-5a-dochieu');
  // Gửi riêng: 4 em lớp 5A; tin nhắn cho phụ huynh có tên em + tên đăng nhập.
  await expect(dlg.getByTestId('share-people').locator('li')).toHaveCount(4);
  await dlg.getByRole('button', { name: 'Phụ huynh' }).click();
  await dlg.getByRole('button', { name: 'Sao chép tin nhắn gửi phụ huynh em Hồng Phúc' }).click();
  const txt = await page.evaluate(() => navigator.clipboard.readText());
  expect(txt).toContain('Kính gửi phụ huynh em Hồng Phúc');
  expect(txt).toContain('Tên đăng nhập của em: phuc5a3');
  expect(txt).not.toMatch(/mật khẩu:/i);
  await shot(page, 'gv-chia-se-link');
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).last().click();

  // Giao bài mới → nút "Chia sẻ link cho HS" ngay trong thông báo.
  await page.getByTestId('given-new').click();
  await page.getByTestId('assign-kind-qpack').click();
  await page.getByTestId('assign-target').first().click();
  await page.getByTestId('assign-go').click();
  await page.getByTestId('assign-share-new').click();
  await expect(page.getByTestId('share-url')).toHaveValue(new RegExp(`^${LEARNER}/goi-cau-hoi/`));
  w.expectClean();
});

test('học sinh: bấm link khi chưa đăng nhập → đăng nhập → vào thẳng bài', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto(`${LEARNER}/goi-cau-hoi/as-5a-dochieu`);
  await page.waitForURL(/\/dang-nhap/);
  await shot(page, 'hs-link-dang-nhap');
  await page.getByText('Minh Khang', { exact: true }).first().click();
  await page.waitForURL(/\/goi-cau-hoi\/as-5a-dochieu$/);
  await expect(page.getByTestId('qp-start')).toBeVisible();
  w.expectClean();
});
