import { expect, test, type Page } from '@playwright/test';
import { spaGo, TEACHER, teacherLogin, watchErrors } from './helpers';

/** Sơ đồ chỗ ngồi (docs/SO_DO_LOP.md, SQL 50). */
const seat = (page: Page, key: string) => page.locator(`[data-testid="sd-cho"][data-key="${key}"]`);
const nameAt = async (page: Page, key: string) => (await seat(page, key).locator('.sd-name').innerText()).trim();
const open = async (page: Page) => { await page.goto(`${TEACHER}/lop`); await page.getByTestId('open-so-do').click(); await expect(page.getByTestId('sd-phong')).toBeVisible(); };

test('chủ nhiệm: đổi chỗ, ghim, đổi dãy, bớt bàn, lưu rồi mở lại vẫn đúng', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await open(page);
  await expect(page.getByTestId('sd-goi-y')).toBeVisible();
  const a = await nameAt(page, '0.0.0'), b = await nameAt(page, '0.0.1');
  // chạm em rồi chạm chỗ của bạn khác: hai em đổi chỗ
  await seat(page, '0.0.0').click();
  await expect(page.getByTestId('sd-held')).toContainText('chạm chỗ mới để đổi');
  await seat(page, '0.0.1').click();
  await expect(page.getByTestId('sd-held')).toBeHidden();
  expect([await nameAt(page, '0.0.0'), await nameAt(page, '0.0.1')]).toEqual([b, a]);
  // Esc thôi cầm; Hoàn tác về như trước
  await seat(page, '0.0.0').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sd-held')).toBeHidden();
  await page.getByTestId('sd-undo').click();
  expect(await nameAt(page, '0.0.0')).toBe(a);
  // ghim em đầu, đổi dãy: em đó ở yên, em bên cạnh sang dãy khác
  await seat(page, '0.0.0').click();
  await page.getByTestId('sd-ghim').click();
  await page.getByTestId('sd-doi-day').click();
  expect(await nameAt(page, '0.0.0')).toBe(a);
  expect(await nameAt(page, '0.0.1')).not.toBe(b);
  // ra khỏi chỗ → chờ xếp → xếp lại
  await seat(page, '0.0.0').click();
  await page.getByTestId('sd-ra').click();
  const wait = page.getByTestId('sd-cho-xep');
  await expect(wait).toContainText('Chưa có chỗ: 1 em');
  await wait.getByRole('button').first().click();
  await seat(page, '0.0.0').click();
  await expect(wait).toBeHidden();
  expect(await nameAt(page, '0.0.0')).toBe(a);
  // bớt bàn cuối
  await page.getByTestId('sd-bot-ban').click();
  await page.getByTestId('sd-ban').last().click();
  await page.getByTestId('sd-bot-ban').click();
  const seats = await page.getByTestId('sd-cho').count();
  await page.getByTestId('sd-save').click();
  await expect(page.getByText('Đã lưu sơ đồ.')).toBeVisible();
  await expect(page.getByTestId('sd-save')).toHaveText('Đã lưu');
  await page.reload();
  await expect(page.getByTestId('sd-phong')).toBeVisible();
  await expect(page.getByTestId('sd-goi-y')).toHaveCount(0);
  expect(await nameAt(page, '0.0.0')).toBe(a);
  await expect(page.getByTestId('sd-cho')).toHaveCount(seats);
  // kéo thả bằng chuột
  const empty = page.locator('.sd-seat.is-empty').first();
  const to = (await empty.getAttribute('data-key'))!;
  await seat(page, '0.0.0').dragTo(empty);
  expect(await nameAt(page, to)).toBe(a);
  await expect(page.getByTestId('sd-held')).toBeHidden();
  w.expectClean();
});

test('nhiều sơ đồ, sửa dở chưa lưu vẫn còn, nhìn từ bục giảng', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await open(page);
  await page.getByTestId('sd-save').click();
  await expect(page.getByTestId('sd-save')).toHaveText('Đã lưu');
  await page.getByTestId('sd-them').click();
  await page.getByTestId('sd-ten-moi').fill('Học nhóm');
  await page.getByTestId('sd-ten-ok').click();
  await page.getByTestId('sd-per').selectOption('4');
  await page.getByTestId('sd-to').click();
  await expect(page.getByRole('heading', { name: /Học nhóm/ })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('draft-note')).toBeVisible();
  await expect(page.getByTestId('sd-chon').locator('option')).toHaveText(['Ngày thường', 'Học nhóm']);
  await expect(page.getByRole('heading', { name: /Học nhóm/ })).toBeVisible();
  // từ bục giảng: bảng nằm dưới, dãy 1 ở bên phải
  const board = page.locator('.sd-board');
  const y = (await board.boundingBox())!.y;
  await page.getByRole('button', { name: 'Nhìn từ bục giảng' }).click();
  await expect.poll(async () => (await board.boundingBox())!.y).toBeGreaterThan(y);
  await expect(page.locator('.sd-heads span').last()).toHaveText('Dãy 1');
  // bỏ phần dở: về đúng bản đã lưu
  await page.getByTestId('draft-drop').click();
  await expect(page.getByTestId('sd-chon').locator('option')).toHaveText(['Ngày thường']);
  await expect(page.getByTestId('sd-save')).toHaveText('Đã lưu');
  w.expectClean();
});

const logout = async (page: Page) => { await page.locator('.tc-user__btn').click(); await page.getByRole('menuitem', { name: /Đăng xuất/ }).click(); };

test('quản trị sửa được; giáo viên lớp khác không mở được; giáo viên cùng dạy chỉ xem', async ({ page }) => {
  await teacherLogin(page, 'colan');
  await spaGo(page, '/lop/c-4a/so-do');
  await expect(page.getByText('Không tìm thấy lớp này')).toBeVisible();
  await logout(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/lop');
  await page.locator('tr', { hasText: '4A' }).first().getByRole('button', { name: /Sửa/ }).click();
  await page.getByTestId('class-co-add').selectOption({ label: 'Cô Lan (colan)' });
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await logout(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/lop/c-4a/so-do');
  await expect(page.getByText('Lớp chưa có sơ đồ')).toBeVisible();
  await logout(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/lop/c-4a/so-do');
  await page.getByTestId('sd-save').click();
  await expect(page.getByText('Đã lưu sơ đồ.')).toBeVisible();
  const a = await nameAt(page, '0.0.0');
  await logout(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/lop/c-4a/so-do');
  await expect(page.getByTestId('sd-phong')).toBeVisible();
  expect(await nameAt(page, '0.0.0')).toBe(a);
  await expect(seat(page, '0.0.0')).toBeDisabled();
  for (const id of ['sd-save', 'sd-ten', 'sd-bot-ban']) await expect(page.getByTestId(id)).toHaveCount(0);
});

test('điện thoại: chạm để xếp chỗ, trang không tràn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await teacherLogin(page, 'cothu');
  await open(page);
  const a = await nameAt(page, '0.0.0'), b = await nameAt(page, '0.0.1');
  await seat(page, '0.0.0').click();
  await expect(page.getByTestId('sd-held')).toBeInViewport();
  await seat(page, '0.0.1').click();
  expect([await nameAt(page, '0.0.0'), await nameAt(page, '0.0.1')]).toEqual([b, a]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
