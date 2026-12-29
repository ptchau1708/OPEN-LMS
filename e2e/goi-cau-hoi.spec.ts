import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Gói câu hỏi (docs/GOI_CAU_HOI.md): GV tải câu lên thành gói (có hướng dẫn + lời giải), giao gói với cài đặt;
 * HS làm hết rồi nộp (đồng hồ, gợi ý), điểm thang 10, đáp án theo cài đặt; GV theo dõi, cho làm thêm, xem bài.
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

const PASTE = [
  'Câu 1: Một hình chữ nhật dài 8 cm, rộng 5 cm. Chu vi là bao nhiêu xăng-ti-mét?',
  'Đáp án: 26',
  'Hướng dẫn:',
  'Chu vi hình chữ nhật = (dài + rộng) × 2.',
  'Lời giải:',
  'Nửa chu vi: 8 + 5 = 13 (cm)',
  'Chu vi: 13 × 2 = 26 (cm)',
  '',
  'Câu 2: 0,5 viết thành phân số tối giản là:',
  'A. 1/2',
  'B. 1/5',
  'C. 5/100',
  'Đáp án: A',
  'Gợi ý: 0,5 = 5/10, rồi rút gọn.',
  'Lời giải: 0,5 = 5/10 = 1/2.',
].join('\n');

test.describe('Gói câu hỏi — thầy/cô', () => {
  test('dán đề có hướng dẫn + lời giải → lưu thành gói → giao với cài đặt', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/ngan-hang');
    await page.getByTestId('qb-open').click();
    await page.getByTestId('qb-paste').fill(PASTE);
    await page.getByTestId('qb-parse').click();
    await expect(page.getByTestId('qb-row')).toHaveCount(2);
    // Hướng dẫn và lời giải nhiều dòng đọc đúng vào từng câu.
    const first = page.getByTestId('qb-row').first();
    await first.locator('summary').filter({ hasText: 'Hướng dẫn & lời giải' }).click();
    await expect(first.getByLabel('Hướng dẫn / gợi ý cách làm (không ghi đáp án)')).toHaveValue('Chu vi hình chữ nhật = (dài + rộng) × 2.');
    await expect(first.getByLabel('Đáp án / lời giải chi tiết')).toHaveValue('Nửa chu vi: 8 + 5 = 13 (cm)\nChu vi: 13 × 2 = 26 (cm)');
    // Lưu thành gói (bật sẵn khi có từ 2 câu).
    await expect(page.getByTestId('qb-pack-on')).toBeChecked();
    await page.getByTestId('qb-pack-title').fill('Bài 12 — Chu vi và số thập phân');
    const topics = page.getByTestId('qb-pack-topics');
    if (await topics.locator('button[aria-pressed="true"]').count() === 0) await topics.getByRole('button', { name: /Số thập phân/ }).first().click();
    await expect(page.getByTestId('qp-help-stats')).toContainText('Có lời giải chi tiết: 2/2');
    await shot(page, 'gv-goi-cau-hoi-tai-len');
    await page.getByTestId('qb-save').click();
    await page.getByTestId('qb-pack-assign').click();
    await page.waitForURL(/\/giao-bai\/moi\?goi=/);
    await expect(page.getByTestId('assign-target').filter({ has: page.locator('input:checked') })).toContainText('Bài 12 — Chu vi và số thập phân');
    // Cài đặt: 1 lần → "trước lần cuối" không chọn được; chọn 5 lần, có gợi ý, xem đáp án trước lần cuối.
    await page.getByRole('group', { name: 'Chọn số lần làm' }).getByRole('button', { name: '1 lần', exact: true }).click();
    await expect(page.getByTestId('qp-reveal').locator('option[value="before-last"]')).toHaveAttribute('disabled', '');
    await page.getByRole('group', { name: 'Chọn số lần làm' }).getByRole('button', { name: '5 lần', exact: true }).click();
    await page.getByTestId('qp-reveal').selectOption('before-last');
    await page.getByTestId('qp-minutes').fill('12');
    await shot(page, 'gv-goi-cau-hoi-giao');
    await page.getByTestId('assign-go').click();
    await expect(page.getByText(/Đã giao “Bài 12 — Chu vi và số thập phân” cho lớp/)).toBeVisible();
    await page.getByTestId('assign-see').click();
    const card = page.getByTestId('given-row').filter({ hasText: 'Bài 12 — Chu vi và số thập phân' });
    await expect(card).toContainText('Gói câu hỏi');
    await card.getByTestId('given-open').click();
    await expect(page.locator('.tc-pagehead')).toContainText('12 phút mỗi lần · 5 lần làm · có gợi ý · đáp án: trước lần làm cuối');
    // Gói nằm ở thẻ Gói câu hỏi, đang được giao → không xoá được.
    await spaGo(page, '/ngan-hang?xem=goi');
    const row = page.getByTestId('qp-row').filter({ hasText: 'Bài 12 — Chu vi và số thập phân' });
    await expect(row).toContainText('2 câu · đã giao 1 lần');
    await expect(row.getByRole('button', { name: /Xoá gói/ })).toBeDisabled();
    w.expectClean();
  });

  test('mẫu Word gói câu hỏi: tải lên → 2 gói ghi trong tệp; lọc gói và lọc câu khi ngân hàng nhiều', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/ngan-hang');
    await page.getByTestId('qb-open').click();
    await page.getByRole('tab', { name: /Từ tệp Excel \/ Word/ }).click();
    const dl = page.waitForEvent('download');
    await page.getByTestId('qb-template-pack').click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe('mau-goi-cau-hoi-word.docx');
    await page.getByTestId('qb-file').setInputFiles({ name: 'goi.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(await file.path()) });
    await expect(page.getByTestId('qb-row')).toHaveCount(6);
    const groups = page.getByTestId('qb-group');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0)).toContainText('Bài 12. Số thập phân — ôn tập');
    await expect(groups.nth(0)).toContainText('4 câu');
    await expect(groups.nth(1)).toContainText('Tỉ số. Tỉ số phần trăm');
    await expect(page.getByTestId('qb-pack-on')).toHaveCount(0); // mọi câu đều có gói
    await shot(page, 'gv-goi-cau-hoi-mau-word');
    await expect(page.getByTestId('qb-save')).toContainText('6 câu + 2 gói câu hỏi');
    await page.getByTestId('qb-save').click();
    await page.getByRole('button', { name: 'Xong — đã lưu 2 gói' }).click();
    await expect(page.getByText(/Đã lưu 6 câu vào ngân hàng và 2 gói/)).toBeVisible();

    // Lọc gói
    await page.getByRole('group', { name: 'Xem' }).getByRole('button', { name: /Gói câu hỏi/ }).click();
    const count = page.getByTestId('qp-filter-count');
    // 4 gói mẫu lớp 5 (2 Toán + 2 đọc hiểu Tiếng Việt) + 2 gói vừa tải.
    await expect(count).toHaveText('6/6 gói');
    await page.getByTestId('qp-filter-q').fill('ti so');
    await expect(count).toHaveText('2/6 gói');
    await page.getByTestId('qp-filter-q').fill('');
    await page.getByTestId('qp-filter-status').selectOption('assigned');
    await expect(count).toHaveText('3/6 gói');
    await expect(page.getByTestId('qp-row').filter({ hasText: 'Đọc hiểu: Vòng đời của ếch' })).toBeVisible();
    await expect(page.getByTestId('qp-row').filter({ hasText: 'Số thập phân — ôn tập' })).toBeVisible();
    await expect(page.getByTestId('qp-row').filter({ hasText: 'Đọc hiểu: Mùa gặt ở quê em' })).toBeVisible();
    await page.getByTestId('qp-filter-status').selectOption('');
    await page.getByTestId('qp-filter-topic').selectOption('Tỉ số. Tỉ số phần trăm');
    await expect(count).toHaveText('2/6 gói');
    await page.getByTestId('qp-filter-sort').selectOption('name');
    await expect(page.getByTestId('qp-row').first()).toContainText('Bài 13. Tỉ số phần trăm');
    await shot(page, 'gv-goi-cau-hoi-loc-goi');

    // Lọc câu: theo gói, theo lời giải
    await page.getByRole('group', { name: 'Xem' }).getByRole('button', { name: 'Câu hỏi', exact: true }).click();
    await page.getByTestId('qb-filter-pack').selectOption({ label: 'Gói: Bài 12. Số thập phân — ôn tập' });
    await expect(page.locator('.tc-qbrow')).toHaveCount(4);
    await page.getByTestId('qb-filter-pack').selectOption('');
    await page.getByTestId('qb-filter-topic').selectOption('Tỉ số. Tỉ số phần trăm');
    await expect(page.getByTestId('qb-count')).toContainText('/');
    await page.getByTestId('qb-filter-help').selectOption('full');
    await expect(page.locator('.tc-qbrow').first()).toBeVisible();
    w.expectClean();
  });

  test('mẫu Excel: có cột hướng dẫn, lời giải chi tiết, tên gói, mạch → tải lên là có gói', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/ngan-hang');
    await page.getByTestId('qb-open').click();
    await page.getByRole('tab', { name: /Từ tệp Excel \/ Word/ }).click();
    const dl = page.waitForEvent('download');
    await page.getByTestId('qb-template').click();
    const file = await dl;
    await page.getByTestId('qb-file').setInputFiles({ name: 'mau.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: readFileSync(await file.path()) });
    await expect(page.getByTestId('qb-row')).toHaveCount(6);
    const g = page.getByTestId('qb-group');
    await expect(g).toHaveCount(1);
    await expect(g).toContainText('6 câu');
    await expect(g).toContainText('Hình học trực quan');
    await expect(page.getByTestId('qb-save')).toContainText('6 câu + gói câu hỏi');
    w.expectClean();
  });

  test('theo dõi bài giao mẫu: từng em, cho làm thêm, xem bài có lời giải, thống kê từng câu', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/giao-bai');
    const card = page.getByTestId('given-row').filter({ hasText: 'Ôn tập số thập phân' });
    await card.getByTestId('given-more').click();
    await expect(card.getByTestId('given-kids')).toContainText('Ngân');
    await card.getByTestId('given-open').click();
    await expect(page.getByRole('heading', { name: 'Ôn tập số thập phân' })).toBeVisible();
    const ngan = page.getByTestId('qp-progress').locator('tr').filter({ hasText: 'Ngân' });
    await expect(ngan).toContainText('2/3');
    await ngan.getByTestId('qp-grant').click();
    await expect(ngan).toContainText('2/4');
    await expect(page.getByTestId('qp-qstats').locator('li')).toHaveCount(10);
    await shot(page, 'gv-goi-cau-hoi-theo-doi');
    await ngan.getByTestId('qp-view').click();
    await page.getByTestId('qp-review').locator('li').first().getByRole('button').click();
    await expect(page.getByTestId('qp-review')).toContainText('lời giải chi tiết');
    await expect(page.getByTestId('qp-review')).toContainText('23,07');
    w.expectClean();
  });
});

test.describe('Gói câu hỏi — học sinh', () => {
  test('làm hết rồi nộp: gợi ý, điểm thang 10; lần 1 chưa xem đáp án, lần 2 (còn 1 lượt) xem được lời giải', async ({ page }) => {
    const w = watchErrors(page);
    await learnerLogin(page, 'Minh Khang');
    await page.getByText('Ôn tập số thập phân').first().click();
    await expect(page.getByTestId('qp-title')).toHaveText('Ôn tập số thập phân');
    await expect(page.getByText('Còn 3 lượt (đã làm 0)')).toBeVisible();
    await expect(page.getByTestId('qp-reveal-line')).toContainText('Khi chỉ còn 1 lượt');
    await shot(page, 'hs-goi-cau-hoi');
    await page.getByTestId('qp-start').click();
    await expect(page.getByRole('timer')).toBeVisible();
    // Gợi ý cách làm (bài cho xem gợi ý).
    await page.getByTestId('qp-hint').click();
    await expect(page.getByTestId('qp-hint-text')).toContainText('hàng phần trăm');
    await page.getByRole('radio', { name: '23,07', exact: true }).click();
    await expect(page.getByLabel('Câu 1, đã làm')).toBeVisible();
    await shot(page, 'hs-goi-cau-hoi-lam-bai');
    await page.getByTestId('qp-submit-open').click();
    await page.getByTestId('qp-submit').click();
    await expect(page.getByTestId('qp-score')).toContainText('1');
    await expect(page.getByTestId('qp-score')).toContainText('/10 điểm');
    await expect(page.getByTestId('qp-result-reveal')).toContainText('Khi chỉ còn 1 lượt');
    await shot(page, 'hs-goi-cau-hoi-ket-qua-1');
    // Lần 2 → còn 1 lượt → xem được đáp án + lời giải.
    await page.getByTestId('qp-again').click();
    await page.getByRole('radio', { name: '23,07', exact: true }).click();
    await page.getByTestId('qp-submit-open').click();
    await page.getByTestId('qp-submit').click();
    await expect(page.getByTestId('qp-result-reveal')).toContainText('Em đã xem được đáp án');
    await page.getByTestId('qp-review').locator('li').first().getByRole('button').click();
    await expect(page.getByTestId('qp-expl')).toBeVisible();
    await shot(page, 'hs-goi-cau-hoi-ket-qua-2');
    await page.getByTestId('qp-back').click();
    await expect(page.getByTestId('qp-history').locator('li')).toHaveCount(2);
    await expect(page.getByTestId('qp-see-keys')).toBeVisible();
    w.expectClean();
  });
});
