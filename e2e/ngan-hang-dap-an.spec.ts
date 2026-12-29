import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readXlsx } from '../packages/data/src/import/xlsx';
import { spaGo, TEACHER, teacherLogin, watchErrors } from './helpers';

/** Danh sách ngân hàng không kèm đáp án (như máy chủ thật): sửa, nhân bản, lấy câu, xuất Excel vẫn phải giữ đủ đáp án. */

const drawer = (page: Page) => page.getByRole('complementary', { name: 'Chi tiết hoạt động' });
/** Ô "Đúng" đang được đánh dấu trong khung soạn → vị trí các đáp án đúng. */
const correctOf = (page: Page) => page.locator('.tc-studio__edit .ae-ed-correct input').evaluateAll((els) => els.flatMap((e, i) => ((e as HTMLInputElement).checked ? [i] : [])));

async function openBank(page: Page, type: string, loggedIn = false) {
  if (loggedIn) await page.goto(`${TEACHER}/`);
  else await teacherLogin(page, 'cothu');
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
  await spaGo(page, '/ngan-hang');
  await page.getByLabel('Dạng', { exact: true }).selectOption(type);
  await expect(page.locator('.tc-qbrow').first()).toBeVisible();
}

test('Sửa câu trong ngân hàng: đáp án cũ hiện sẵn, đổi chữ rồi lưu vẫn còn đáp án', async ({ page }) => {
  const w = watchErrors(page);
  await openBank(page, 'MCQ');
  await page.locator('.tc-qbrow').first().getByTestId('qb-row-edit').click();
  const optB = drawer(page).getByLabel('Nội dung lựa chọn B');
  await expect(optB).toBeVisible();
  const before = await correctOf(page);
  expect(before).toHaveLength(1);
  await expect(drawer(page).getByText('Chưa đánh dấu đáp án đúng.')).toHaveCount(0);

  await optB.fill('lựa chọn đã đổi chữ');
  await drawer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(drawer(page)).toContainText('Xem trước');
  await drawer(page).getByRole('button', { name: 'Đóng' }).click();

  // Mở lại từ danh sách: chữ mới, đáp án cũ. Lưu xong câu vừa sửa lên đầu danh sách.
  await page.locator('.tc-qbrow').first().locator('.tc-listrow').click();
  await expect(drawer(page).getByText('lựa chọn đã đổi chữ')).toBeVisible();
  await drawer(page).getByRole('button', { name: 'Sửa', exact: true }).click();
  await expect(optB).toHaveValue('lựa chọn đã đổi chữ');
  expect(await correctOf(page)).toEqual(before);

  // Bỏ dở thì về bản đang lưu, không giữ chữ gõ dở
  await optB.fill('gõ dở');
  await drawer(page).getByRole('button', { name: 'Hủy' }).click();
  await expect(drawer(page).getByText('lựa chọn đã đổi chữ')).toBeVisible();
  w.expectClean();
});

test('Nhân bản câu: bản sao có sẵn đáp án của câu gốc', async ({ page }) => {
  const w = watchErrors(page);
  await openBank(page, 'MCQ_MULTIPLE');
  await page.locator('.tc-qbrow').first().getByTestId('qb-row-edit').click();
  await expect(drawer(page).getByLabel('Nội dung lựa chọn A')).toBeVisible();
  const origin = await correctOf(page);
  expect(origin.length).toBeGreaterThan(0);
  await drawer(page).getByRole('button', { name: 'Hủy' }).click();

  await drawer(page).getByRole('button', { name: 'Nhân bản câu này' }).click();
  await expect(drawer(page)).toContainText('Hoạt động mới');
  expect(await correctOf(page)).toEqual(origin);
  await drawer(page).getByLabel('Nội dung lựa chọn A').fill('chữ của bản sao');
  await drawer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(drawer(page)).toContainText('Xem trước');
  await drawer(page).getByRole('button', { name: 'Đóng' }).click();
  await page.locator('.tc-qbrow').filter({ hasText: '(bản sao)' }).first().getByTestId('qb-row-edit').click();
  await expect(drawer(page).getByLabel('Nội dung lựa chọn A')).toHaveValue('chữ của bản sao');
  expect(await correctOf(page)).toEqual(origin);
  w.expectClean();
});

test('Câu vừa bị xoá ở máy khác: báo rõ, không mở khung sửa trống đáp án', async ({ page, context }) => {
  const w = watchErrors(page);
  await openBank(page, 'MCQ');
  const text = await page.locator('.tc-qbrow').first().locator('.tc-listrow__main').innerText();
  const other = await context.newPage();
  await openBank(other, 'MCQ', true);
  const row = other.locator('.tc-qbrow').filter({ hasText: text }).first();
  await row.getByTestId('qb-row-del').click();
  await row.locator('.tc-qbrow__confirm').getByRole('button', { name: 'Xoá', exact: true }).click();
  await expect(other.getByText('Đã xoá câu hỏi.')).toBeVisible();

  await page.locator('.tc-qbrow').first().getByTestId('qb-row-edit').click();
  await expect(drawer(page).getByRole('alert')).toContainText('không còn trong ngân hàng');
  await expect(page.locator('.tc-studio__edit')).toHaveCount(0);
  await expect(drawer(page).getByRole('button', { name: 'Lưu', exact: true })).toBeDisabled();
  w.expectClean();
});

test('Xuất ngân hàng ra Excel: cột "Đáp án đúng" có đủ đáp án', async ({ page }) => {
  const w = watchErrors(page);
  await openBank(page, 'MCQ');
  await page.getByRole('button', { name: 'Tải câu hỏi về' }).click();
  const dl = page.waitForEvent('download');
  await page.getByTestId('qb-export-xlsx').click();
  const rows = readXlsx(new Uint8Array(readFileSync(await (await dl).path())), { sheet: 'Câu hỏi' }).rows;
  const col = rows[0]!.findIndex((c) => String(c).startsWith('Đáp án đúng'));
  expect(col).toBeGreaterThan(0);
  const body = rows.slice(1).filter((r) => r[1]);
  expect(body.length).toBeGreaterThan(5);
  expect(body.filter((r) => !String(r[col] ?? '').trim())).toEqual([]);
  w.expectClean();
});

test('Lấy câu từ ngân hàng vào bài giảng rồi sửa ngay: vẫn thấy đáp án cũ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/bai-giang');
  await page.getByRole('button', { name: 'Tạo bài giảng' }).first().click();
  await page.getByRole('button', { name: 'Tạo và mở trình soạn' }).click();
  await page.getByRole('button', { name: 'Thêm slide' }).click();
  await page.getByRole('menuitem', { name: /^Hoạt động/ }).click();
  await page.getByRole('button', { name: 'Chọn từ ngân hàng' }).click();
  const picker = page.getByRole('dialog');
  await picker.locator('select').nth(1).selectOption('0');
  await picker.locator('select').nth(2).selectOption('MCQ');
  await picker.locator('.tc-listrow').first().click();
  // Xem trước có đáp án
  await picker.getByLabel('Xem đáp án').check();
  await expect(picker.locator('.ae-opt.is-missed, .ae-opt.is-correct')).toHaveCount(1);
  await picker.getByRole('button', { name: 'Dùng hoạt động này' }).click();
  await page.getByRole('button', { name: 'Sửa hoạt động' }).click();
  await expect(page.locator('.tc-studio__edit').getByLabel('Nội dung lựa chọn A')).toBeVisible();
  expect(await correctOf(page)).toHaveLength(1);
  w.expectClean();
});
