import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { readXlsx } from '../packages/data/src/export/xlsx';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/** Giao bài & kết quả: mọi bài đã giao ở một nơi (docs/BAO_CAO_BAI_GIAO.md). */
const rows = (page: Page) => page.getByTestId('given-row');

test('Danh sách: đủ loại bài, tìm không dấu, lọc loại, tình trạng; mở kết quả rồi quay lại đúng chỗ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/giao-bai');
  await expect(rows(page).first()).toBeVisible();
  const all = await rows(page).count();
  for (const k of ['Đề kiểm tra', 'Hộp nộp bài', 'Bài viết', 'Bài giảng']) await expect(rows(page).filter({ hasText: k }).first()).toBeVisible();
  // tìm không dấu
  await page.getByTestId('given-find').fill('phan so');
  await expect(rows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/q=phan/);
  await rows(page).getByTestId('given-open').click();
  await expect(page.getByTestId('detail-students')).toBeVisible();
  await page.getByTestId('page-back').click();
  await expect(page.getByTestId('given-find')).toHaveValue('phan so');
  await expect(rows(page)).toHaveCount(1);
  // gõ tên học sinh: lối tắt sang hồ sơ
  await page.getByTestId('given-find').fill('minh hai');
  await expect(page.getByTestId('given-find-kids')).toContainText('Minh Hải');
  await page.getByTestId('given-clear').click();
  await expect(rows(page)).toHaveCount(all);
  // chờ chấm
  await page.getByTestId('given-tab-cham').click();
  await expect(rows(page).first()).toContainText('Chờ chấm');
  const wait = await rows(page).count();
  await expect(rows(page).getByTestId('given-pending')).toHaveCount(wait);
  await rows(page).first().getByRole('link', { name: 'Chấm bài' }).click();
  await page.waitForURL(/\/cham-bai\?/);
  await page.getByTestId('page-back').click();
  await expect(page.getByTestId('given-tab-cham')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('given-tab-tat-ca').click();
  await page.getByTestId('given-kind').selectOption('exam');
  await expect(rows(page)).toHaveCount(1);
  await rows(page).getByTestId('given-open').click();
  await page.waitForURL(/\/de-kiem-tra\/.*ket-qua/);
  await expect(page.getByTestId('page-back')).toHaveText('Bài đã giao');
  w.expectClean();
});

test('Chấm một bài viết từ danh sách: quay lại thấy số chờ chấm giảm ngay', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/giao-bai?tt=cham');
  const row = rows(page).filter({ hasText: 'Giải bài toán: Hai lớp trồng cây' });
  await expect(row.getByTestId('given-pending')).toHaveText('Chờ chấm 3 em');
  await row.getByRole('link', { name: 'Chấm bài', exact: true }).click();
  await page.locator('.tc-queue__row').first().click();
  await page.getByRole('button', { name: /^Duyệt/ }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã duyệt bài' })).toBeVisible();
  await page.locator('.tc-review__bar').getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'Chấm bài' })).toBeVisible();
  await page.getByTestId('page-back').click();
  await expect(page.getByTestId('given-tab-cham')).toHaveAttribute('aria-pressed', 'true');
  await expect(row.getByTestId('given-pending')).toHaveText('Chờ chấm 2 em');
  // Còn bài chưa chấm mà mục Cần xem lại đã hết: trang Chấm bài tự mở mục còn việc.
  await row.getByRole('link', { name: 'Chấm bài', exact: true }).click();
  await expect(page.getByRole('tab', { selected: true })).toContainText('Chờ chấm');
  await expect(page.locator('.tc-queue__row').first()).toBeVisible();
  w.expectClean();
});

test('Giao bài mới: giao bài giảng cho từng em, thấy ngay trong danh sách; loại khác mở đúng trang tạo', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/giao-bai');
  await page.getByTestId('given-new').click();
  await expect(page.getByTestId('assign-go')).toBeDisabled();
  await page.getByTestId('assign-target').filter({ hasText: 'Phân số' }).click();
  await page.getByLabel('Tên hiển thị cho HS').fill('Phân số, nhóm ôn thêm');
  await page.getByRole('button', { name: /^Chọn từng em/ }).click();
  await expect(page.getByTestId('assign-go')).toBeDisabled();
  await page.locator('.tc-pickstudents button').first().click();
  await page.getByRole('button', { name: '1 tuần', exact: true }).click();
  await page.getByTestId('assign-go').click();
  await expect(page.getByTestId('assign-ok')).toContainText('Đã giao “Phân số, nhóm ôn thêm” cho 1 em.');
  await page.getByTestId('assign-see').click();
  const row = rows(page).filter({ hasText: 'nhóm ôn thêm' });
  await expect(row).toContainText('1 em');
  await expect(row.getByTestId('given-prog')).toContainText('0/1 em xong');
  await expect(rows(page).first()).toContainText('nhóm ôn thêm');
  // Bài viết, hộp nộp bài: mở thẳng hộp tạo của trang đó
  await page.getByTestId('given-new').click();
  await page.getByTestId('assign-kind-work').click();
  await page.waitForURL(/\/bai-viet/);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Địa chỉ cũ ?bai= vẫn dùng được
  await spaGo(page, '/giao-bai?bai=l-toan4-phan-so');
  await page.waitForURL(/\/giao-bai\/moi\?bai=/);
  w.expectClean();
});

test('Kết quả một bài: giao lại lượt 2 cho cả lớp, so sánh hai lượt', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/giao-bai');
  await rows(page).filter({ hasText: 'Bài giảng' }).first().getByTestId('given-open').click();
  const d = page.getByTestId('assign-detail');
  await expect(d.getByTestId('detail-students')).toBeVisible();
  await expect(d.getByTestId('detail-questions')).toBeVisible();
  await page.getByTestId('assign-retry').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cả lớp', exact: true }).click();
  await page.getByTestId('retry-go').click();
  await expect(d.getByRole('button', { name: 'Lượt 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(d.getByTestId('detail-rounds').getByRole('row')).toHaveCount(3);
  await page.getByTestId('page-back').click();
  await expect(rows(page).getByText('Lượt 2').first()).toBeVisible();
  w.expectClean();
});

test('Bảng điểm: đổi ngày / tuần / tháng / học kì, lùi đợt, xuất Excel; địa chỉ cũ vẫn tới đúng chỗ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/bao-cao-bai-giao?dot=hoc-ki');
  await page.waitForURL(/\/giao-bai\?.*xem=bang/);
  await expect(page.getByTestId('report-range')).toContainText('Học kì');
  await expect(page.getByTestId('score-table')).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByTestId('report-export').click();
  expect((await dl).suggestedFilename()).toMatch(/^bao-cao-bai-giao-.*\.xlsx$/);
  await page.getByRole('button', { name: 'Tháng', exact: true }).click();
  await expect(page.getByTestId('report-range')).toContainText('Tháng');
  const nay = await page.getByTestId('report-range').innerText();
  await expect(page.getByTestId('score-next')).toBeDisabled();
  await page.getByTestId('score-prev').click();
  await expect(page.getByTestId('report-range')).not.toHaveText(nay);
  await page.getByTestId('score-next').click();
  await expect(page.getByTestId('report-range')).toHaveText(nay);
  await page.getByRole('button', { name: 'Ngày', exact: true }).click();
  await expect(page.getByTestId('report-range')).toContainText('Ngày');
  w.expectClean();
});

test('Bảng điểm của bài đọc, gói câu hỏi: đếm đúng, bấm ô mở bài làm của em, quay lại đúng đợt', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai?xem=bang&dot=hoc-ki');
  const table = page.getByTestId('score-table');
  const ten = 'Đọc hiểu: Mùa gặt ở quê em';
  const col = table.getByRole('columnheader').filter({ hasText: ten });
  await expect(col).toHaveCount(1);
  // Bản demo: Bảo Ngân và Hồng Phúc đã nộp bài đọc này.
  const at = await col.evaluate((x) => (x as HTMLTableCellElement).cellIndex);
  const foot = table.locator('tfoot tr').locator('th, td').nth(at);
  await expect(foot).toContainText(/^2\/\d+/);
  const total = (await foot.innerText()).split(/[/\n]/)[1];

  const dl = page.waitForEvent('download');
  await page.getByTestId('report-export').click();
  const wb = readXlsx(new Uint8Array(await readFile(await (await dl).path())));
  const sum = wb.sheets[0]!.rows.find((r) => r[0] === ten)!;
  expect([sum[5], sum[7]]).toEqual([Number(total), 2]);
  const cau = wb.sheets[3]!.rows.filter((r) => r[0] === ten);
  expect(cau.length).toBeGreaterThan(5);
  expect(cau.every((r) => String(r[2]).includes(' ')), 'cột Nội dung là đề câu hỏi, không phải mã câu').toBe(true);

  await table.getByRole('row').filter({ hasText: 'Bảo Ngân' }).locator('th, td').nth(at).getByRole('link').click();
  await expect(page.getByRole('dialog')).toContainText('Bảo Ngân');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('qp-progress')).toContainText('Bảo Ngân');
  await expect(page.getByText('Đã làm 2')).toBeVisible();
  await expect(page.getByTestId('page-back')).toHaveText('Bảng điểm');
  await page.getByTestId('page-back').click();
  await expect(page.getByTestId('report-range')).toContainText('Học kì');
  await expect(col).toBeVisible();
  // Xếp em thiếu bài nhiều lên trước
  await page.getByTestId('score-sort').selectOption('thieu');
  await expect(page).toHaveURL(/xhs=thieu/);
  w.expectClean();
});

test('Gói câu hỏi: nộp muộn tính theo lần nộp đầu; giao lại gói lấy sẵn cách làm cũ', async ({ page }) => {
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai');
  // Bản demo: Bảo Ngân nộp cách đây 48 giờ và 10 giờ, Hồng Phúc nộp cách đây 20 giờ. Dời hạn về 25 giờ trước.
  const row = rows(page).filter({ hasText: 'Ôn tập số thập phân' });
  await row.getByTestId('given-more').click();
  await row.getByTestId('assign-edit').click();
  const d = page.getByRole('dialog');
  const local = await page.evaluate(() => { const t = new Date(Date.now() - 25 * 3_600_000); return new Date(t.getTime() - t.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); });
  await d.locator('input[type="datetime-local"]').last().fill(local);
  await d.getByRole('button', { name: /^Lưu/ }).click();
  await expect(d).toBeHidden();
  await expect(row.getByTestId('given-prog')).toHaveText('2/4 em xong · 1 muộn · 2 quá hạn');
  if (await row.getByTestId('assign-retry').count() === 0) await row.getByTestId('given-more').click();
  await row.getByTestId('assign-retry').click();
  await page.waitForURL(/\/giao-bai\/moi\?.*goi=/);
  await expect(page.getByTestId('assign-target').filter({ has: page.locator('input:checked') })).toContainText('Số thập phân');
  await expect(page.getByLabel('Tên hiển thị cho HS')).toHaveValue('Ôn tập số thập phân');
  await expect(page.getByTestId('assign-go')).toBeEnabled();
});
