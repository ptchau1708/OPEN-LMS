import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readXlsx } from '../packages/data/src/export/xlsx';
import { navGo, spaGo, teacherLogin, watchErrors } from './helpers';

const shot = async (page: Page, name: string) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` }); };
const cells = (page: Page, part: 'tbody' | 'tfoot') => page.getByTestId('hoa-table').locator(`${part} tr`).evaluateAll((l) => l.map((tr) => [...tr.children].map((c) => (c.textContent ?? '').trim())));
const num = (s: string | undefined) => Number(s || 0);

test('thống kê bông hoa: cả lớp, từng em, nguồn hoa khớp nhau; tệp Excel khớp bảng', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await navGo(page, 'vui', 'Thống kê bông hoa');
  await expect(page.getByRole('heading', { name: 'Thống kê bông hoa', level: 1 })).toBeVisible();
  await expect(page.getByTestId('hoa-range')).toHaveText('Từ trước tới nay');
  const table = page.getByTestId('hoa-table');
  await expect(table.locator('tbody tr')).toHaveCount(8);
  await shot(page, 'hoa-1-lop');
  // Mỗi em: các nguồn cộng lại bằng số nhận; cả lớp bằng tổng các em.
  const rows = await cells(page, 'tbody'), foot = (await cells(page, 'tfoot'))[0]!;
  for (const r of rows) expect(r.slice(2, -2).reduce((a, x) => a + num(x), 0)).toBe(num(r[1]));
  for (let c = 1; c < foot.length; c++) expect(rows.reduce((a, r) => a + num(r[c]), 0)).toBe(num(foot[c]));
  await expect(page.getByTestId('hoa-sum').locator('dd').first()).toHaveText(foot[1]!);
  const src = await page.getByTestId('hoa-sources').locator('.hoa-src__num b').allInnerTexts();
  expect(src.reduce((a, x) => a + num(x), 0)).toBe(num(foot[1]));
  expect(src.map(Number)).toEqual([...src.map(Number)].sort((a, b) => b - a));
  // Xếp nhận nhiều trước
  await page.getByTestId('hoa-sort').selectOption('nhan');
  const got = (await cells(page, 'tbody')).map((r) => num(r[1]));
  expect(got).toEqual([...got].sort((a, b) => b - a));
  // Excel
  const dl = page.waitForEvent('download');
  await page.getByTestId('hoa-export').click();
  const f = await dl;
  expect(f.suggestedFilename()).toBe('bong-hoa-4a-tat-ca.xlsx');
  const x = readXlsx(new Uint8Array(readFileSync(await f.path()))).sheets;
  expect(x.map((s) => s.name)).toEqual(['Từng em', 'Nguồn hoa', 'Từng việc']);
  expect(x[0]!.rows.at(-1)!.slice(2).map(Number)).toEqual(foot.slice(1).map(Number));
  expect(x[2]!.rows.slice(2).reduce((a, r) => a + Number(r[6]), 0)).toBe(num(foot[1]) - num(foot.at(-2)));
  // Từng em
  const top = (await cells(page, 'tbody'))[0]!;
  await table.locator('tbody tr').first().getByRole('button').click();
  const box = page.getByRole('dialog', { name: `Bông hoa của ${top[0]}` });
  await expect(box.locator('.gb-sum dd')).toHaveText([top[1]!, top.at(-2) || '0', top.at(-1)!]);
  await expect(box.getByTestId('hoa-log')).toBeVisible();
  await page.waitForTimeout(150);
  await shot(page, 'hoa-2-em');
  const sum = async () => { while (await box.getByRole('button', { name: /^Xem thêm/ }).count()) await box.getByRole('button', { name: /^Xem thêm/ }).click(); return (await box.locator('.hoa-log__n b').allInnerTexts()).reduce((a, t) => a + Number(t.replace('−', '-')), 0); };
  expect(await sum()).toBe(num(top.at(-1)));
  // Bấm một nguồn: nhật ký chỉ còn việc đó, cộng đúng bằng thanh
  const bar = box.getByTestId('hoa-sources').getByRole('button').first();
  const coins = num(await bar.locator('.hoa-src__num b').innerText());
  await bar.click();
  await expect(bar).toHaveAttribute('aria-pressed', 'true');
  expect(await sum()).toBe(coins);
  await box.getByRole('button', { name: 'Đóng' }).last().click();
  await expect(box).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('em')).toBeNull();
  w.expectClean();
});

test('chọn tuần, tháng, học kì; đợt trống thì nói rõ; mở từ hồ sơ em', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/bong-hoa');
  const total = num(await page.getByTestId('hoa-table').locator('tfoot td').first().innerText());
  const kind = page.getByRole('group', { name: 'Đợt' });
  await kind.getByRole('button', { name: 'Tuần' }).click();
  await expect(page.getByTestId('hoa-range')).toHaveText(/^Tuần \d\d\/\d\d\/\d{4} – /);
  await expect(page.getByTestId('hoa-next')).toBeDisabled();
  // Cộng các tuần lùi dần tới khi trống phải ra đúng tổng từ trước tới nay
  let sum = 0;
  for (let i = 0; i < 6; i++) {
    await expect(page.getByTestId('hoa-table')).toBeVisible();
    sum += num(await page.getByTestId('hoa-table').locator('tfoot td').first().innerText());
    const label = await page.getByTestId('hoa-range').innerText();
    await page.getByTestId('hoa-prev').click();
    await expect(page.getByTestId('hoa-range')).not.toHaveText(label);
  }
  await expect(page.getByTestId('hoa-table')).toBeVisible();
  expect(sum).toBe(total);
  await expect(page.getByText(/^Chưa em nào nhận bông hoa trong tuần /)).toBeVisible();
  await shot(page, 'hoa-3-trong');
  await kind.getByRole('button', { name: 'Học kì' }).click();
  await expect(page.getByTestId('hoa-range')).toHaveText(/^Học kì I+ năm học/);
  await kind.getByRole('button', { name: 'Tháng' }).click();
  await expect(page.getByTestId('hoa-range')).toHaveText(/^Tháng \d+\/\d{4}$/);
  // Từ hồ sơ em bấm số hoa thì mở đúng em
  await spaGo(page, '/hoc-sinh/u-hai4a1');
  await page.getByTestId('profile-flowers').click();
  await expect(page.getByRole('dialog', { name: 'Bông hoa của Minh Hải' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await shot(page, 'hoa-4-dien-thoai');
  w.expectClean();
});
