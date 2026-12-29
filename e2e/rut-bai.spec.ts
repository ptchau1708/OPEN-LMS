import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/** Rút lại bài đã giao (SQL 51, docs/BAO_CAO_BAI_GIAO.md). */
const rows = (page: Page) => page.getByTestId('given-row');

test('thầy/cô rút bài, xem lại kết quả, sửa hạn rồi hiện lại cho học sinh', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/giao-bai');
  const title = 'Phép cộng có nhớ trong phạm vi 100';
  const row = rows(page).filter({ hasText: title });
  await expect(row).toHaveCount(1);
  const before = await rows(page).count();
  await row.getByTestId('given-more').click();
  await row.getByTestId('assign-withdraw').click();
  const bar = page.getByTestId('assign-pulled');
  await expect(bar).toContainText(`Đã rút “${title}”`);
  await expect(rows(page)).toHaveCount(before - 1);
  // hoàn tác ngay
  await page.getByTestId('assign-pull-undo').click();
  await expect(bar).toContainText('Học sinh thấy lại');
  await expect(rows(page)).toHaveCount(before);
  // rút lần nữa, xem ở mục Đã rút
  await row.getByTestId('given-more').click();
  await row.getByTestId('assign-withdraw').click();
  const gone = page.getByTestId('given-tab-rut');
  await expect(gone).toHaveText('Đã rút1');
  await gone.click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row).toContainText('Đã rút');
  await row.getByTestId('given-more').click();
  await expect(row.getByTestId('assign-retry')).toHaveCount(0);
  await expect(row.getByTestId('share-link')).toHaveCount(0);
  await row.getByTestId('given-open').click();
  await expect(page.getByTestId('assign-detail').getByTestId('detail-students')).toBeVisible();
  // quay lại vẫn ở mục Đã rút
  await page.getByTestId('page-back').click();
  await expect(gone).toHaveAttribute('aria-pressed', 'true');
  // sửa hạn về quá khứ khi đang rút: vẫn ẩn; hiện lại thì nhắc dời hạn
  await row.getByTestId('given-more').click();
  await row.getByTestId('assign-edit').click();
  const dlg = page.getByRole('dialog', { name: 'Sửa bài đã giao' });
  await dlg.getByLabel('Mở lúc').fill('2026-01-01T07:00');
  await dlg.getByLabel('Hạn nộp', { exact: true }).fill('2026-01-02T20:00');
  await dlg.getByTestId('assign-edit-save').click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByTestId('assign-ok')).toContainText('Đã sửa');
  await expect(gone).toHaveText('Đã rút1');
  if (await row.getByTestId('assign-show').count() === 0) await row.getByTestId('given-more').click();
  await row.getByTestId('assign-show').click();
  await expect(bar).toContainText('Hạn nộp đã qua, bấm Sửa để dời hạn');
  await page.getByTestId('given-tab-tat-ca').click();
  await expect(gone).toHaveCount(0);
  await expect(rows(page)).toHaveCount(before);
  w.expectClean();
});

test('gói câu hỏi đã rút: trang kết quả vẫn đủ điểm, không chia sẻ link, hiện lại được ngay ở đó', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai');
  const row = rows(page).filter({ hasText: 'Ôn tập số thập phân' });
  await row.getByTestId('given-more').click();
  await expect(row.getByTestId('given-kids')).toContainText('Ngân');
  await row.getByTestId('assign-delete').click();
  await expect(row).toContainText('bài làm và điểm của các em trong gói này cũng mất theo');
  await expect(row).toContainText('bấm Rút lại');
  await row.getByRole('button', { name: 'Hủy' }).click();
  await row.getByTestId('given-open').click();
  await page.getByTestId('assign-withdraw').click();
  await expect(page.getByTestId('assign-pulled')).toContainText('Đã rút');
  await expect(page.getByTestId('qp-withdrawn')).toBeVisible();
  await expect(page.getByTestId('share-link')).toHaveCount(0);
  await expect(page.getByTestId('qp-progress').locator('tr').filter({ hasText: 'Ngân' })).toContainText('2/3');
  await page.getByTestId('assign-show').click();
  await expect(page.getByTestId('qp-withdrawn')).toHaveCount(0);
  w.expectClean();
});

test('học sinh: bài đã rút không còn ở trang chủ, mở bằng link cũ thì báo rõ', async ({ page }) => {
  const w = watchErrors(page);
  const pull = (id: string) => page.evaluate((x) => {
    const k = Object.keys(localStorage).find((y) => y.endsWith(':assignments'))!;
    localStorage.setItem(k, JSON.stringify((JSON.parse(localStorage.getItem(k)!) as { id: string }[]).map((a) => (a.id === x ? { ...a, withdrawnAt: new Date().toISOString() } : a))));
  }, id);
  await learnerLogin(page);
  const title = page.getByText('Phép cộng có nhớ trong phạm vi 100');
  await expect(title.first()).toBeVisible();
  await pull('as-2a-toan');
  await page.goto(`${LEARNER}/`);
  await expect(page.getByText('Ôn tập: Vần ang, anh').first()).toBeVisible();
  await expect(title).toHaveCount(0);
  await page.goto(`${LEARNER}/bai/l-toan2-cong-co-nho?giao=as-2a-toan`);
  await expect(page.getByText('Thầy/cô đã rút bài này lại.')).toBeVisible();
  w.expectClean();
});
