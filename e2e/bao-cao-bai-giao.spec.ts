import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { readXlsx } from '../packages/data/src/export/xlsx';
import { spaGo, teacherLogin, watchErrors } from './helpers';

test('Giao bài: xem báo cáo một bài → giao lại lượt 2 cho cả lớp', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/giao-bai');
  await page.getByTestId('assign-report').first().click();
  const d = page.getByTestId('assign-detail');
  await expect(d.getByTestId('detail-students')).toBeVisible();
  await expect(d.getByTestId('detail-questions')).toBeVisible();
  await page.getByTestId('detail-retry').click();
  await page.getByRole('button', { name: 'Cả lớp', exact: true }).last().click();
  await page.getByTestId('retry-go').click();
  await expect(d.getByRole('button', { name: 'Lượt 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await expect(page.locator('.tc-assigncard').getByText('Lượt 2').first()).toBeVisible();
  w.expectClean();
});

test('Báo cáo bài giao theo đợt: đổi ngày / tuần / tháng / học kì, xuất Excel', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/bao-cao-bai-giao');
  await page.getByRole('button', { name: 'Học kì', exact: true }).click();
  await expect(page.getByTestId('report-range')).toContainText('Học kì');
  await expect(page.getByTestId('report-table')).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByTestId('report-export').click();
  expect((await dl).suggestedFilename()).toMatch(/^bao-cao-bai-giao-.*\.xlsx$/);
  await page.getByRole('button', { name: 'Tháng', exact: true }).click();
  await expect(page.getByTestId('report-range')).toContainText('Tháng');
  await page.getByRole('button', { name: 'Ngày', exact: true }).click();
  await expect(page.getByTestId('report-range')).toContainText('Ngày');
  w.expectClean();
});

test('Bài đọc, gói câu hỏi: báo cáo đếm đúng em đã làm và điểm, Xem mở trang theo dõi rồi quay lại đúng đợt', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/bao-cao-bai-giao?dot=hoc-ki');
  const row = page.getByTestId('report-table').getByRole('row').filter({ hasText: 'Đọc hiểu: Mùa gặt ở quê em' });
  await expect(row).toContainText('Gói câu hỏi');
  // Bản demo: Bảo Ngân và Hồng Phúc đã nộp bài đọc này.
  const done = row.getByRole('cell').nth(3);
  await expect(done).toHaveText(/^2\/\d+$/);
  await expect(row.getByRole('cell').nth(6)).toHaveText(/^\d+%$/);
  const [, total] = (await done.innerText()).split('/');

  const dl = page.waitForEvent('download');
  await page.getByTestId('report-export').click();
  const wb = readXlsx(new Uint8Array(await readFile(await (await dl).path())));
  const sum = wb.sheets[0]!.rows.find((r) => r[0] === 'Đọc hiểu: Mùa gặt ở quê em')!;
  expect([sum[4], sum[6]]).toEqual([Number(total), 2]);
  const cau = wb.sheets[3]!.rows.filter((r) => r[0] === 'Đọc hiểu: Mùa gặt ở quê em');
  expect(cau.length).toBeGreaterThan(5);
  expect(cau.every((r) => String(r[2]).includes(' ')), 'cột Nội dung là đề câu hỏi, không phải mã câu').toBe(true);

  await row.getByRole('button', { name: /Xem/ }).click();
  await expect(page.getByTestId('qp-progress')).toContainText('Bảo Ngân');
  await expect(page.getByText('Đã làm 2')).toBeVisible();
  await page.getByTestId('qp-back-report').click();
  await expect(page.getByTestId('report-range')).toContainText('Học kì');
  await expect(row).toBeVisible();
  w.expectClean();
});

test('Gói câu hỏi: nộp muộn tính theo lần nộp đầu, em nộp đúng hạn rồi làm lại sau hạn không bị ghi muộn', async ({ page }) => {
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai');
  // Bản demo: Bảo Ngân nộp cách đây 48 giờ và 10 giờ, Hồng Phúc nộp cách đây 20 giờ. Dời hạn về 25 giờ trước.
  const card = page.locator('.tc-assigncard').filter({ hasText: 'Ôn tập số thập phân' });
  await card.getByTestId('assign-edit').click();
  const d = page.getByRole('dialog');
  const local = await page.evaluate(() => { const t = new Date(Date.now() - 25 * 3_600_000); return new Date(t.getTime() - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); });
  await d.locator('input[type="datetime-local"]').last().fill(local);
  await d.getByRole('button', { name: /^Lưu/ }).click();
  await expect(d).toBeHidden();
  await spaGo(page, '/bao-cao-bai-giao?dot=hoc-ki');
  const cell = page.getByTestId('report-table').getByRole('row').filter({ hasText: 'Ôn tập số thập phân' }).getByRole('cell');
  await expect(cell.nth(3)).toHaveText('2/4');
  await expect(cell.nth(4)).toHaveText('1');
  await expect(cell.nth(5)).toHaveText('2');
});
