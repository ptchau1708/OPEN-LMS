/** Thống kê leo tháp, đấu 1–1, giải đấu: trang của lớp và hồ sơ học sinh (docs/DAU_TRUONG.md mục 6, SQL 66). */
import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, navGo, spaGo, teacherLogin, TEACHER, watchErrors } from './helpers';

const shot = async (page: Page, name: string, fullPage = false) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage }); };
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const stats = (page: Page) => page.getByTestId('arena-stats');
/** Lượt chơi mẫu rải trong 75 ngày gần đây nên xem từ trước tới nay để ngày nào chạy cũng có số liệu. */
const ALL = '/dau-truong?the=thong-ke&dot=het';

test('trang của lớp: tổng, biểu đồ, việc nên làm, từng em; đổi đợt; tải Excel; bấm tên mở hồ sơ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await navGo(page, 'vui', 'Đấu trường');
  await page.getByRole('button', { name: 'Thống kê', exact: true }).click();
  await expect(page).toHaveURL(/the=thong-ke/);
  await expect(stats(page).getByTestId('ar-range')).toContainText('Học kì');
  await stats(page).getByRole('button', { name: 'Tất cả', exact: true }).click();
  await expect(stats(page).getByTestId('ar-range')).toHaveText('Từ trước tới nay');
  const sum = stats(page).getByTestId('ar-sum');
  await expect(sum).toContainText('cao nhất tầng');
  await expect(stats(page).getByTestId('ar-chart').locator('li').first()).toBeVisible();
  await expect(stats(page).getByTestId('ar-todo')).toContainText('chưa chơi lần nào');
  await expect(stats(page).getByTestId('ar-subjects').locator('tbody tr').first()).toContainText('%');
  const rows = stats(page).getByTestId('ar-table').locator('tbody tr');
  expect(await rows.count()).toBeGreaterThan(5);
  await shot(page, 'dt-1-lop', true);

  // Xếp: chơi ít trước → em chưa chơi đứng đầu; leo tháp cao trước → số tầng giảm dần
  await stats(page).getByTestId('ar-sort').selectOption('it');
  await expect(rows.first()).toContainText('chưa chơi');
  await stats(page).getByTestId('ar-sort').selectOption('thap');
  const best = (await rows.evaluateAll((l) => l.map((r) => Number(r.querySelectorAll('td')[0]?.textContent || 0)))) as number[];
  expect(best).toEqual([...best].sort((a, b) => b - a));
  expect(best[0]).toBeGreaterThan(0);

  const [file] = await Promise.all([page.waitForEvent('download'), stats(page).getByTestId('ar-export').click()]);
  expect(file.suggestedFilename()).toMatch(/dau.truong.*\.xlsx$/i);

  // Bấm tên một em: tới đúng khung trong hồ sơ
  const name = (await rows.first().getByRole('link').innerText()).trim();
  await rows.first().getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  const card = page.getByTestId('profile-arena');
  await expect(card.getByTestId('pa-sum')).toBeVisible();
  await expect(card).toBeInViewport();
  w.expectClean();
});

test('đợt chưa có lượt chơi: báo rõ, bấm một cái xem từ trước tới nay; địa chỉ giữ đúng đợt khi tải lại', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/dau-truong?the=thong-ke&dot=tuan&ngay=2025-03-05');
  await expect(stats(page).getByTestId('ar-range')).toHaveText('Tuần 03/03/2025 – 09/03/2025');
  await expect(stats(page)).toContainText('Chưa em nào chơi trong đợt này');
  await expect(stats(page).getByTestId('ar-export')).toBeDisabled();
  await stats(page).getByTestId('ar-next').click();
  await expect(stats(page).getByTestId('ar-range')).toHaveText('Tuần 10/03/2025 – 16/03/2025');
  await page.reload();
  await expect(stats(page).getByTestId('ar-range')).toHaveText('Tuần 10/03/2025 – 16/03/2025');
  await stats(page).getByRole('button', { name: 'Xem từ trước tới nay' }).click();
  await expect(stats(page).getByTestId('ar-sum')).toBeVisible();
  w.expectClean();
});

test('hồ sơ học sinh: leo tháp, từng trận, giải đấu, hướng hỗ trợ; đổi đợt; tải Excel', async ({ page }) => {
  test.slow();
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  // Mở một giải, đóng vòng tới khi có vô địch để hồ sơ có mục giải đấu
  await spaGo(page, '/dau-truong');
  await page.getByTestId('cup-new').click();
  const dlg = page.getByRole('dialog', { name: 'Mở giải đấu loại trực tiếp' });
  await dlg.getByTestId('cup-title').fill('Giải Toán tuần 15');
  await dlg.getByRole('button', { name: '3 câu', exact: true }).click();
  await dlg.getByTestId('cup-create').click();
  await expect(page.getByRole('heading', { name: 'Giải Toán tuần 15' })).toBeVisible();
  for (let i = 0; i < 8 && !(await page.getByTestId('cup-podium').isVisible()); i++) {
    await page.getByTestId('cup-close').click();
    await page.getByRole('button', { name: 'Kết thúc vòng', exact: true }).click();
    await page.waitForTimeout(150);
  }
  await expect(page.getByTestId('cup-podium')).toContainText('Vô địch');

  await spaGo(page, ALL);
  await stats(page).getByTestId('ar-sort').selectOption('thang');
  const champ = stats(page).getByTestId('ar-table').locator('tbody tr').filter({ hasText: '1 vô địch' });
  await expect(champ).toHaveCount(1);
  await shot(page, 'dt-2-lop-co-giai', true);
  await champ.getByRole('link').click();
  const card = page.getByTestId('profile-arena');
  await expect(card.getByTestId('pa-sum')).toContainText('1 vô địch');
  await expect(card.getByTestId('pa-season')).toContainText('hạng');
  const cups = card.getByTestId('pa-cups');
  await expect(cups).toContainText('Giải Toán tuần 15');
  await expect(cups).toContainText('Vô địch');

  // Em leo tháp, đấu nhiều: có cột từng lượt, từng trận
  await spaGo(page, ALL);
  await stats(page).getByTestId('ar-sort').selectOption('nhieu');
  await stats(page).getByTestId('ar-table').locator('tbody tr').first().getByRole('link').click();
  await card.getByRole('button', { name: 'Từ trước tới nay' }).click();
  await expect(card.getByTestId('pa-runs').locator('li').first()).toBeVisible();
  const duels = card.getByTestId('pa-duels').locator('tbody tr');
  await expect(duels.first()).toContainText(/Thắng|Hoà|Thua/);
  const more = card.getByRole('button', { name: /Xem cả \d+ trận/ });
  if (await more.count()) { const n = await duels.count(); await more.click(); expect(await duels.count()).toBeGreaterThan(n); }
  await card.scrollIntoViewIfNeeded();
  await shot(page, 'dt-3-ho-so', true);
  const [file] = await Promise.all([page.waitForEvent('download'), card.getByTestId('pa-export').click()]);
  expect(file.suggestedFilename()).toMatch(/dau.truong.*\.xlsx$/i);
  // Xem như phụ huynh: không hiện hạng của em trong lớp
  await page.getByText('Xem như phụ huynh').click();
  await expect(card.getByTestId('pa-season')).toHaveCount(0);
  w.expectClean();
});

test('em leo tháp: số tầng được lưu, dừng rồi leo lại là lượt mới; thầy/cô thấy trong hồ sơ', async ({ page }) => {
  test.slow();
  const w = watchErrors(page);
  await learnerLogin(page);
  await spaGo(page, '/choi/thap');
  await page.getByRole('button', { name: 'Bắt đầu leo' }).click();
  const runs = () => page.evaluate(() => JSON.parse(localStorage.getItem('openedu:v1:towerRuns') ?? '[]') as { userId: string; ended?: boolean; answers: { correct: boolean }[] }[]);
  const choose = async () => {
    const opt = page.locator('.ln-tower-q').locator('button:enabled, [role=radio], [role=checkbox]');
    const box = page.locator('.ln-tower-q').getByRole('textbox');
    for (let k = 0; k < 4 && !(await page.getByRole('button', { name: 'Kiểm tra', exact: true }).isEnabled()); k++) {
      if (await box.count()) await box.first().fill('1'); else await opt.nth(k).click();
    }
    return page.getByRole('button', { name: 'Kiểm tra', exact: true }).isEnabled();
  };
  expect(await choose()).toBe(true);
  await page.getByRole('button', { name: 'Kiểm tra', exact: true }).click();
  await expect(page.getByRole('button', { name: /^(Tiếp|Xem kết quả)$/ })).toBeVisible();
  await expect.poll(async () => (await runs()).reduce((s, r) => s + r.answers.length, 0)).toBe(1);
  await page.getByRole('button', { name: 'Dừng leo tháp' }).click();
  await expect(page.getByRole('button', { name: 'Leo lại' })).toBeVisible();
  await expect.poll(async () => (await runs()).every((r) => r.ended)).toBe(true);

  // Hai app demo ở hai cổng khác nhau nên chép lượt leo sang app giáo viên
  const userId = 'u-an2a1';
  expect((await runs()).every((r) => r.userId === userId)).toBe(true);
  const at = new Date(Date.now() - 3_600_000).toISOString();
  const mine = JSON.stringify([{ id: 'thap-thu', userId, at, lastAt: at, ended: true, answers: Array.from({ length: 31 }, (_, i) => ({ itemId: 'x', correct: i < 28 })) }]);
  await teacherLogin(page, 'colan');
  await page.evaluate((v) => localStorage.setItem('openedu:v1:towerRuns', v), mine);
  await page.goto(`${TEACHER}/hoc-sinh/${userId}`);
  const card = page.getByTestId('profile-arena');
  await card.getByRole('button', { name: 'Từ trước tới nay' }).click();
  await expect(card.getByTestId('pa-sum')).toContainText('Tầng 10');
  await expect(card.getByTestId('pa-runs').locator('li').last()).toContainText('10');
  w.expectClean();
});

test('điện thoại: trang thống kê và hồ sơ không tràn ngang, bảng kéo ngang được', async ({ page }) => {
  const w = watchErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await teacherLogin(page, 'cothu');
  await spaGo(page, ALL);
  await expect(stats(page).getByTestId('ar-table')).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(1);
  await shot(page, 'dt-4-dien-thoai', true);
  await stats(page).getByTestId('ar-sort').selectOption('nhieu');
  await stats(page).getByTestId('ar-table').locator('tbody tr').first().getByRole('link').click();
  await expect(page.getByTestId('pa-sum')).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(1);
  await page.getByTestId('profile-arena').scrollIntoViewIfNeeded();
  await shot(page, 'dt-5-dien-thoai-ho-so');
  w.expectClean();
});

test('nền tối vẫn đọc rõ', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await teacherLogin(page, 'cothu');
  await spaGo(page, ALL);
  await expect(stats(page).getByTestId('ar-chart')).toBeVisible();
  await shot(page, 'dt-6-nen-toi', true);
});
