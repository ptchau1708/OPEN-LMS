import { expect, test, type Page } from '@playwright/test';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/** Câu, gói mặc định để riêng; người soạn chia sẻ thì thầy cô khác thấy và chỉ dùng, không sửa, không xoá (docs/CHIA_SE_CAU_HOI.md). */

const drawer = (page: Page) => page.getByRole('complementary', { name: 'Chi tiết hoạt động' });
const dlg = (page: Page) => page.getByTestId('share-dialog');
const row = (page: Page, text: string) => page.locator('.tc-qbrow').filter({ hasText: text });

async function switchTo(page: Page, user: string) {
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await expect(page.locator('input[type=password]')).toBeVisible();
  await teacherLogin(page, user);
}
async function bank(page: Page, packs = false) {
  await spaGo(page, packs ? '/ngan-hang?xem=goi' : '/ngan-hang');
  await page.getByLabel('Môn', { exact: true }).selectOption('toan');
  await page.getByLabel('Lớp', { exact: true }).selectOption('5');
}
/** Nhập hai câu bằng dán văn bản, lưu thành một gói. */
async function addPack(page: Page, name: string) {
  await page.getByTestId('qb-open').click();
  await page.getByTestId('qb-paste').fill(`Câu 1: ${name}, câu một: 12 + 5 bằng bao nhiêu?\nA. 16\nB. 17\nĐáp án: B\n\nCâu 2: ${name}, câu hai: 20 - 4 bằng bao nhiêu?\nA. 16\nB. 14\nĐáp án: A\n`);
  await page.getByTestId('qb-parse').click();
  await expect(page.getByTestId('qb-row')).toHaveCount(2);
  await page.getByTestId('qb-pack-title').fill(name);
  const topics = page.getByTestId('qb-pack-topics');
  if (await topics.locator('button[aria-pressed="true"]').count() === 0) await topics.getByRole('button').first().click();
  await page.getByTestId('qb-save').click();
  await page.getByTestId('qb-done').click();
}

test('Gói và câu để riêng; chia sẻ thì thầy cô khác giao, xem được mà không sửa, xoá; thôi chia sẻ thì ẩn lại', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await bank(page, true);
  // Gói mẫu của Thầy Quang: chỉ gói đã chia sẻ mới hiện, và chỉ có Giao, Xem.
  const packs = page.getByTestId('qp-row');
  const shared = packs.filter({ hasText: 'Số thập phân — ôn tập' });
  await expect(shared).toContainText('Thầy Quang chia sẻ');
  await expect(packs.filter({ hasText: 'Tỉ số phần trăm, hình học và đo lường' })).toHaveCount(0);
  await expect(shared.getByTestId('qp-assign')).toBeVisible();
  await expect(shared.getByTestId('qp-edit')).toHaveCount(0);
  await expect(shared.getByRole('button', { name: /Xoá gói/ })).toHaveCount(0);
  await shared.getByTestId('qp-view').click();
  const view = page.getByRole('dialog', { name: 'Số thập phân — ôn tập' });
  await expect(view.getByTestId('qp-view-items').locator('li')).toHaveCount(10);
  await view.getByTestId('qp-view-items').locator('.qp-items__text').first().click();
  await expect(view.getByText('Hướng dẫn / gợi ý cách làm')).toBeVisible();
  await view.getByRole('button', { name: 'Đóng', exact: true }).last().click();

  // Thầy Quang chia sẻ một lần các gói đang hiện.
  await switchTo(page, 'thayquang');
  await bank(page, true);
  await expect(packs.filter({ hasText: 'Tỉ số phần trăm, hình học và đo lường' })).toBeVisible();
  await page.getByTestId('qp-share-shown').click();
  await expect(page.getByTestId('share-sum')).toContainText('1 đã chia sẻ');
  await page.getByTestId('share-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã chia sẻ 1 gói cho thầy cô trong trường.');
  await page.getByTestId('qp-filter-owner').selectOption('me-shared');
  await expect(packs).toHaveCount(2);

  // Cô Thu giao được gói vừa nhận.
  await switchTo(page, 'cothu');
  await bank(page, true);
  await packs.filter({ hasText: 'Tỉ số phần trăm, hình học và đo lường' }).getByTestId('qp-assign').click();
  await expect(page.getByTestId('qp-picked')).toContainText('6 câu');

  // Thôi chia sẻ một gói: thầy cô khác không thấy nữa.
  await switchTo(page, 'thayquang');
  await bank(page, true);
  await packs.filter({ hasText: 'Số thập phân — ôn tập' }).getByTestId('qp-share').click();
  await expect(dlg(page).getByRole('button', { name: 'Chỉ mình tôi' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('share-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã thôi chia sẻ 1 gói.');
  await switchTo(page, 'cothu');
  await bank(page, true);
  await expect(packs.filter({ hasText: 'Số thập phân — ôn tập' })).toHaveCount(0);
  w.expectClean();
});

test('Câu mới chỉ mình tôi thấy; chia sẻ câu, gói; người nhận chọn để dùng nhưng không sửa, xoá, chuyển', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await bank(page);
  await addPack(page, 'Gói cô Thu');
  const one = row(page, 'Gói cô Thu, câu một');
  const two = row(page, 'Gói cô Thu, câu hai');
  await expect(one).toBeVisible();
  await expect(one.getByTestId('share-badge')).toHaveCount(0);

  await switchTo(page, 'thayquang');
  await bank(page);
  await expect(page.locator('.tc-qbrow').first()).toBeVisible();
  await expect(one).toHaveCount(0);

  // Chia sẻ một câu từ khung xem.
  await switchTo(page, 'cothu');
  await bank(page);
  await one.locator('.tc-listrow').click();
  await expect(drawer(page).getByTestId('qb-author')).toHaveText('Tôi');
  await drawer(page).getByTestId('qb-share-one').click();
  await expect(dlg(page)).toContainText('không sửa, không xoá được');
  await page.getByTestId('share-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã chia sẻ 1 câu');
  await expect(one.getByTestId('share-badge')).toHaveText('Đã chia sẻ');
  await expect(two.getByTestId('share-badge')).toHaveCount(0);

  // Thầy Quang: thấy câu một, có tên người soạn, chỉ dùng.
  await switchTo(page, 'thayquang');
  await bank(page);
  await page.getByTestId('qb-filter-owner').selectOption('others');
  await expect(page.locator('.tc-qbrow')).toHaveCount(1);
  await expect(one.getByTestId('share-badge')).toHaveText('Cô Thu chia sẻ');
  await expect(one.getByTestId('qb-row-edit')).toHaveCount(0);
  await expect(one.getByTestId('qb-row-del')).toHaveCount(0);
  await one.locator('.tc-listrow').click();
  await expect(drawer(page).getByTestId('qb-author')).toHaveText('Cô Thu');
  await expect(drawer(page)).toContainText('chỉ dùng, không sửa, không xoá được');
  await expect(drawer(page).getByRole('button', { name: 'Sửa', exact: true })).toHaveCount(0);
  await expect(drawer(page).getByRole('button', { name: 'Nhân bản câu này' })).toHaveCount(0);
  await drawer(page).getByTestId('qb-use').click();
  await expect(page.getByTestId('qb-locked-picked')).toContainText('1 câu của thầy/cô khác');
  await expect(page.getByTestId('qb-del-picked')).toHaveCount(0);
  await expect(page.getByTestId('qb-move')).toHaveCount(0);
  await expect(page.getByTestId('qb-share')).toHaveCount(0);
  await page.getByTestId('qb-assign').click();
  await page.getByTestId('qp-title').fill('Gói thầy Quang dùng câu cô Thu');
  await page.getByTestId('qp-topics').getByRole('button').first().click();
  await page.getByTestId('qp-save').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã lưu gói');

  // Cô Thu thôi chia sẻ: được báo ai đang dùng; gói của Thầy Quang vẫn đủ câu.
  await switchTo(page, 'cothu');
  await bank(page);
  await page.getByTestId('qb-filter-owner').selectOption('me-shared');
  await expect(page.locator('.tc-qbrow')).toHaveCount(1);
  await one.locator('.tc-qbrow__pick').check();
  await page.getByTestId('qb-share').click();
  await expect(page.getByTestId('share-used')).toContainText('Thầy Quang đang dùng ở 1 chỗ');
  await page.getByTestId('share-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã thôi chia sẻ 1 câu.');
  await switchTo(page, 'thayquang');
  await bank(page);
  await expect(page.locator('.tc-qbrow').first()).toBeVisible();
  await expect(one).toHaveCount(0);
  await bank(page, true);
  await page.getByTestId('qp-row').filter({ hasText: 'Gói thầy Quang dùng câu cô Thu' }).getByTestId('qp-edit').click();
  await expect(page.getByTestId('qp-items')).toContainText('Gói cô Thu, câu một');
  w.expectClean();
});
