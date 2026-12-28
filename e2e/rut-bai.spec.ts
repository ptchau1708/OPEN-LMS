import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/** Rút lại bài đã giao (SQL 51, docs/BAO_CAO_BAI_GIAO.md). */
const cards = (page: Page) => page.locator('.tc-assigncard');

test('thầy/cô rút bài, xem lại kết quả, sửa hạn rồi hiện lại cho học sinh', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/giao-bai');
  const title = 'Phép cộng có nhớ trong phạm vi 100';
  const card = cards(page).filter({ hasText: title });
  await expect(card).toHaveCount(1);
  const before = await cards(page).count();
  await card.getByTestId('assign-withdraw').click();
  const bar = page.getByTestId('assign-pulled');
  await expect(bar).toContainText(`Đã rút “${title}”`);
  await expect(cards(page)).toHaveCount(before - 1);
  // hoàn tác ngay
  await page.getByTestId('assign-pull-undo').click();
  await expect(bar).toContainText('Học sinh thấy lại');
  await expect(cards(page)).toHaveCount(before);
  // rút lần nữa, mở mục Đã rút lại
  await card.getByTestId('assign-withdraw').click();
  const gone = page.getByTestId('assign-gone');
  await expect(gone).toContainText('Đã rút lại (1)');
  await gone.locator('summary').click();
  const out = gone.locator('.tc-assigncard');
  await expect(out).toContainText('Đã rút');
  await expect(out.getByTestId('assign-retry')).toHaveCount(0);
  await out.getByTestId('assign-report').click();
  await expect(page.getByTestId('assign-detail').getByTestId('detail-students')).toBeVisible();
  await page.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  // sửa hạn về quá khứ khi đang rút: vẫn ẩn; hiện lại thì nhắc dời hạn
  await out.getByTestId('assign-edit').click();
  const dlg = page.getByRole('dialog', { name: 'Sửa bài đã giao' });
  await dlg.getByLabel('Mở lúc').fill('2026-01-01T07:00');
  await dlg.getByLabel('Hạn nộp', { exact: true }).fill('2026-01-02T20:00');
  await dlg.getByTestId('assign-edit-save').click();
  await expect(dlg).toHaveCount(0);
  await expect(gone).toContainText('Đã rút lại (1)');
  await out.getByTestId('assign-show').click();
  await expect(bar).toContainText('Hạn nộp đã qua, bấm Sửa để dời hạn');
  await expect(gone).toHaveCount(0);
  await expect(cards(page)).toHaveCount(before);
  w.expectClean();
});

test('gói câu hỏi đã rút: Theo dõi vẫn đủ điểm, không chia sẻ link', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai');
  const card = cards(page).filter({ hasText: 'Ôn tập số thập phân' });
  await expect(card.getByTestId('qp-chips')).toContainText('Ngân');
  await card.getByTestId('assign-delete').click();
  await expect(card).toContainText('bài làm và điểm của các em trong gói này cũng mất theo');
  await expect(card).toContainText('bấm Rút lại');
  await card.getByRole('button', { name: 'Hủy' }).click();
  await card.getByTestId('assign-withdraw').click();
  await page.getByTestId('assign-gone').locator('summary').click();
  await page.getByTestId('assign-gone').getByTestId('qp-track').click();
  await expect(page.getByTestId('qp-withdrawn')).toBeVisible();
  await expect(page.getByTestId('qp-progress').locator('tr').filter({ hasText: 'Ngân' })).toContainText('2/3');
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
