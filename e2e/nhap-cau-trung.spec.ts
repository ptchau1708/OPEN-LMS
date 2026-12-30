import { expect, test, type Page } from '@playwright/test';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Nhập câu hỏi: nhiều câu chung một lời dẫn vẫn lưu đủ; câu có rồi (cùng lời dẫn, cùng nội dung) thì được nhận ra và bỏ qua.
 * docs/PHASE7_QUESTION_BANK.md
 */
const DE = [
  'Câu 1: Mỗi nhận định sau đúng hay sai?',
  'Dạng: Đúng – Sai nhiều ý',
  'a) 0,45 bằng 45%',
  'b) 7,5% bằng 0,75',
  'Đáp án: Đ, S',
  '',
  'Câu 2: Mỗi nhận định sau đúng hay sai?',
  'Dạng: Đúng – Sai nhiều ý',
  'a) Hình thang có bốn cạnh',
  'b) Hình tròn có ba góc',
  'Đáp án: Đ, S',
  '',
  'Câu 3: Từ nào không đồng nghĩa với các từ còn lại?',
  'A. chăm chỉ',
  'B. siêng năng',
  'C. lười biếng',
  'Đáp án: C',
  '',
  'Câu 4: Từ nào không đồng nghĩa với các từ còn lại?',
  'A. to lớn',
  'B. khổng lồ',
  'C. bé xíu',
  'Đáp án: C',
].join('\n');

const dan = async (page: Page, text: string) => {
  await spaGo(page, '/ngan-hang');
  await page.getByTestId('qb-open').click();
  await page.getByTestId('qb-paste').fill(text);
  await page.getByTestId('qb-parse').click();
};

test('Nhập câu hỏi: câu chung lời dẫn lưu đủ, nhập lại mới báo trùng', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await dan(page, DE);
  const rows = page.getByTestId('qb-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.getByTestId('qb-status')).toHaveText(['Sẵn sàng', 'Sẵn sàng', 'Sẵn sàng', 'Sẵn sàng']);
  await expect(rows.filter({ hasText: /Trùng/ })).toHaveCount(0);
  await page.getByTestId('qb-pack-title').fill('Bộ câu chung lời dẫn');
  const topics = page.getByTestId('qb-pack-topics');
  if (await topics.locator('button[aria-pressed="true"]').count() === 0) await topics.getByRole('button').first().click();
  await page.getByTestId('qb-save').click();
  await expect(rows.getByTestId('qb-status')).toHaveText(['Đã lưu', 'Đã lưu', 'Đã lưu', 'Đã lưu']);
  await expect(page.getByTestId('qb-pack-assign')).toBeVisible();
  await page.goto(page.url().replace(/\/[^/]*$/, '/'));

  // Dán lại đề cũ (đổi thứ tự lựa chọn câu 3) + một câu mới cùng lời dẫn: 4 câu trùng, chỉ câu mới được lưu.
  const lan2 = DE.replace('A. chăm chỉ\nB. siêng năng\nC. lười biếng\nĐáp án: C', 'A. lười biếng\nB. chăm chỉ\nC. siêng năng\nĐáp án: A')
    + '\n\nCâu 5: Từ nào không đồng nghĩa với các từ còn lại?\nA. im ắng\nB. ồn ào\nC. yên tĩnh\nĐáp án: B';
  await dan(page, lan2);
  await expect(rows).toHaveCount(5);
  await expect(rows.filter({ hasText: 'Trùng ngân hàng' })).toHaveCount(4);
  await expect(rows.nth(4)).not.toContainText('Trùng');
  await expect(page.getByTestId('qb-save')).toContainText('1');
  // Vẫn muốn lưu cả câu trùng thì tắt "Bỏ qua câu trùng".
  await page.getByLabel('Bỏ qua câu trùng').uncheck();
  await expect(page.getByTestId('qb-save')).toContainText('5');
  w.expectClean();
});
