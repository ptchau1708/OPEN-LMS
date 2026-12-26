import { expect, test, type Page } from '@playwright/test';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/** Ngân hàng câu hỏi: chuyển nhiều câu sang học kì, kĩ năng khác một lần; hoàn tác; sửa riêng từng câu. Đáp án không đổi. */

const drawer = (page: Page) => page.getByRole('complementary', { name: 'Chi tiết hoạt động' });
const correctOf = (page: Page) => page.locator('.tc-studio__edit .ae-ed-correct input').evaluateAll((els) => els.flatMap((e, i) => ((e as HTMLInputElement).checked ? [i] : [])));

async function openBank(page: Page) {
  await teacherLogin(page, 'cothu');
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
  await spaGo(page, '/ngan-hang');
  await page.getByLabel('Môn', { exact: true }).selectOption('toan');
  await page.getByLabel('Dạng', { exact: true }).selectOption('MCQ');
  await expect(page.locator('.tc-qbrow').nth(2)).toBeVisible();
}

test('Chuyển nhiều câu sang học kì 2 và kĩ năng khác, lọc lại thấy đúng, hoàn tác được', async ({ page }) => {
  const w = watchErrors(page);
  await openBank(page);
  const rows = page.locator('.tc-qbrow');
  const texts = [await rows.nth(0).locator('.tc-listrow__main').innerText(), await rows.nth(1).locator('.tc-listrow__main').innerText()];
  await rows.nth(0).getByTestId('qb-row-edit').click();
  await expect(drawer(page).getByLabel('Nội dung lựa chọn A')).toBeVisible();
  const answer = await correctOf(page);
  await drawer(page).getByRole('button', { name: 'Đóng' }).click();

  await rows.nth(0).locator('.tc-qbrow__pick').check();
  await rows.nth(1).locator('.tc-qbrow__pick').check();
  await page.getByTestId('qb-move').click();
  const dlg = page.getByTestId('mv-dialog');
  await expect(page.getByTestId('mv-go')).toBeDisabled();
  await dlg.getByRole('button', { name: 'Học kì 2' }).click();
  await page.getByTestId('mv-grade').selectOption('5');
  await page.getByTestId('mv-skill').selectOption('T5.DL.VAN-TOC');
  await expect(page.getByTestId('mv-sum')).toContainText('Sẽ đổi 2 câu');
  await page.getByTestId('mv-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã chuyển 2 câu (học kì 2, kĩ năng mới)');

  // Hai câu sang lớp 5 nên rời danh sách lớp 4 và không còn được chọn
  await expect(page.getByTestId('qb-move')).toHaveCount(0);
  await page.getByLabel('Lớp', { exact: true }).selectOption('5');
  await page.getByTestId('qb-filter-term').selectOption('2');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('HK2');
  await page.getByTestId('qb-filter-skill').selectOption('T5.DL.VAN-TOC');
  await expect(rows).toHaveCount(2);
  for (const t of texts) await expect(rows.filter({ hasText: t }).first()).toBeVisible();
  await rows.filter({ hasText: texts[0] }).first().getByTestId('qb-row-edit').click();
  await expect(drawer(page).getByLabel('Nội dung lựa chọn A')).toBeVisible();
  expect(await correctOf(page)).toEqual(answer);
  await drawer(page).getByRole('button', { name: 'Đóng' }).click();

  await page.getByTestId('qb-undo').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã trả 2 câu về chỗ cũ');
  await expect(page.getByText('Không có câu phù hợp')).toBeVisible();
  w.expectClean();
});

test('Sửa một câu: đổi học kì, thêm kĩ năng ngay trong khung sửa', async ({ page }) => {
  const w = watchErrors(page);
  await openBank(page);
  await page.locator('.tc-qbrow').first().getByTestId('qb-row-edit').click();
  await page.getByTestId('qb-edit-term').selectOption('1');
  await drawer(page).getByLabel('Thêm kĩ năng').selectOption({ index: 1 });
  const chips = await drawer(page).locator('.tc-qbplace .tc-chip').count();
  await drawer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(drawer(page)).toContainText('Xem trước');
  await expect(drawer(page).locator('.tc-dl').last()).toContainText('Học kì 1');
  await drawer(page).getByRole('button', { name: 'Sửa', exact: true }).click();
  await expect(page.getByTestId('qb-edit-term')).toHaveValue('1');
  await expect(drawer(page).locator('.tc-qbplace .tc-chip')).toHaveCount(chips);
  w.expectClean();
});

test('Nhập câu kèm gói: gói lưu hỏng thì chưa báo Xong mà cho lưu lại gói, không tạo câu trùng', async ({ page }) => {
  await openBank(page);
  await page.getByTestId('qb-open').click();
  await page.getByTestId('qb-paste').fill([
    'Tên gói: Gói thử lưu lại', 'Mạch kiến thức: Số tự nhiên', 'Môn: Toán', 'Lớp: 4',
    'Câu 1: Số liền sau của 4 999 là:', '*A. 5 000', 'B. 4 998', 'C. 5 001', 'D. 4 990',
    'Câu 2: Số liền trước của 7 000 là:', '*A. 6 999', 'B. 7 001', 'C. 6 990', 'D. 6 000',
  ].join('\n'));
  await page.getByTestId('qb-parse').click();
  await expect(page.getByTestId('qb-group')).toHaveCount(1);
  // Giả lập mất mạng đúng lúc ghi gói (câu vẫn lưu được).
  await page.evaluate(() => {
    const goc = JSON.stringify;
    JSON.stringify = ((v: unknown, ...r: []) => {
      if (Array.isArray(v) && v.some((x: { title?: string } | null) => x?.title === 'Gói thử lưu lại')) throw new Error('Mất mạng');
      return goc(v, ...r);
    }) as typeof JSON.stringify;
    (window as unknown as { __tra: () => void }).__tra = () => { JSON.stringify = goc; };
  });
  await page.getByTestId('qb-save').click();
  await expect(page.getByTestId('qb-pack-retry')).toHaveText(/Lưu lại 1 gói chưa lưu được/);
  await page.evaluate(() => (window as unknown as { __tra: () => void }).__tra());
  await page.getByTestId('qb-pack-retry').click();
  await expect(page.getByTestId('qb-pack-retry')).toHaveCount(0);
  await page.getByTestId('qb-done').click();
  await page.getByRole('button', { name: /^Gói câu hỏi/ }).click();
  await expect(page.getByText('Gói thử lưu lại', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Câu hỏi', exact: true }).click();
  await expect(page.locator('.tc-qbrow', { hasText: 'Số liền sau của 4 999 là' })).toHaveCount(1);
});

test('Đang sửa dở một câu thì chuyển câu đó: bấm Lưu sau đó không kéo câu về chỗ cũ', async ({ page }) => {
  await page.setViewportSize({ width: 2300, height: 1000 }); // màn hình rộng: khung sửa không che danh sách
  await openBank(page);
  const row = page.locator('.tc-qbrow').first();
  await row.locator('.tc-qbrow__pick').check();
  await row.getByTestId('qb-row-edit').click();
  await expect(drawer(page).getByLabel('Nội dung lựa chọn A')).toBeVisible();
  await page.getByTestId('qb-move').click();
  await page.getByRole('group', { name: 'Học kì', exact: true }).getByRole('button', { name: 'Học kì 2' }).click();
  await page.getByTestId('mv-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã chuyển 1 câu');
  await expect(page.getByTestId('qb-edit-term')).toHaveValue('2');
  await drawer(page).getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(drawer(page).locator('.tc-dl').last()).toContainText('Học kì 2');
});

test('Câu đang chọn bị bộ lọc ẩn đi thì báo rõ, nhất là trước khi xoá', async ({ page }) => {
  await openBank(page);
  const rows = page.locator('.tc-qbrow');
  await rows.nth(0).locator('.tc-qbrow__pick').check();
  await rows.nth(1).locator('.tc-qbrow__pick').check();
  await page.getByTestId('qb-move').click();
  await page.getByRole('group', { name: 'Học kì', exact: true }).getByRole('button', { name: 'Học kì 1' }).click();
  await page.getByTestId('mv-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã chuyển 2 câu');
  await expect(page.getByTestId('qb-hidden-picked')).toHaveCount(0);
  await page.getByTestId('qb-filter-term').selectOption('none');
  await expect(page.getByTestId('qb-hidden-picked')).toHaveText('2 câu không hiện vì bộ lọc');
  await page.getByTestId('qb-del-picked').click();
  await expect(page.getByText('Trong đó 2 câu đang bị bộ lọc ẩn đi.')).toBeVisible();
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByTestId('qb-filter-term').selectOption('');
  await expect(page.getByTestId('qb-hidden-picked')).toHaveCount(0);
});

test('Chọn câu nhiều lớp rồi đổi sang môn có lớp không học: chặn và nói rõ lớp nào', async ({ page }) => {
  await openBank(page);
  await page.getByLabel('Lớp', { exact: true }).selectOption('0');
  await page.getByLabel('Dạng', { exact: true }).selectOption('');
  await expect(page.locator('.tc-qbrow').nth(3)).toBeVisible();
  const grades = async (g: number) => page.locator('.tc-qbrow', { hasText: `Lớp ${g}` }).first().locator('.tc-qbrow__pick');
  await page.getByLabel('Lớp', { exact: true }).selectOption('2');
  await (await grades(2)).check();
  await page.getByLabel('Lớp', { exact: true }).selectOption('5');
  await (await grades(5)).check();
  await expect(page.getByTestId('qb-hidden-picked')).toHaveText('1 câu không hiện vì bộ lọc');
  await page.getByTestId('qb-move').click();
  await expect(page.getByRole('dialog')).toContainText('Chuyển 2 câu');
  await page.getByTestId('mv-subject').selectOption('khoa-hoc');
  await expect(page.getByTestId('mv-dialog')).toContainText('Khoa học không dạy ở lớp 2');
  await expect(page.getByTestId('mv-go')).toBeDisabled();
  await page.getByTestId('mv-grade').selectOption('5');
  await expect(page.getByTestId('mv-sum')).toContainText('Sẽ đổi 2 câu');
  await page.getByTestId('mv-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã chuyển 2 câu');
  await page.getByTestId('qb-undo').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã trả 2 câu về chỗ cũ.');
});

test('Nhân bản câu đang xếp học kì theo tên gói: bản sao vẫn mang học kì đó', async ({ page }) => {
  await openBank(page);
  await page.locator('.tc-qbrow').first().locator('.tc-qbrow__pick').check();
  await page.getByTestId('qb-assign').click();
  await page.getByRole('dialog').locator('input[data-testid$="-title"]').fill('Toán 4 HK2 – Gói thử nhân bản');
  if (await page.getByRole('dialog').locator('.qp-topic[aria-pressed="true"]').count() === 0) await page.getByRole('dialog').locator('.qp-topic').first().click();
  await page.getByTestId('qp-save').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã lưu gói');
  await page.getByRole('button', { name: 'Câu hỏi', exact: true }).click();
  await page.getByTestId('qb-filter-term').selectOption('2');
  await expect(page.locator('.tc-qbrow')).toHaveCount(1);
  await page.locator('.tc-qbrow').first().locator('.tc-qbrow__main, .tc-listrow__main').first().click();
  await expect(drawer(page).locator('.tc-dl').last()).toContainText('Học kì 2 (theo tên gói)');
  await drawer(page).getByRole('button', { name: 'Nhân bản câu này' }).click();
  await expect(page.getByTestId('qb-edit-term')).toHaveValue('2');
});

test('Điện thoại: khung chuyển câu vừa màn hình, bấm được hết', async ({ page }) => {
  await openBank(page);
  await page.setViewportSize({ width: 375, height: 740 });
  await page.locator('.tc-qbrow__pick').first().check();
  await page.getByTestId('qb-move').click();
  await page.getByRole('group', { name: 'Học kì', exact: true }).getByRole('button', { name: 'Không xếp' }).click();
  await page.getByTestId('mv-level').selectOption('van-dung');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('mv-go').click();
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã chuyển 1 câu (bỏ học kì, mức độ mới)');
});
