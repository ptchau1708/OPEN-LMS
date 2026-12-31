import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readXlsx, writeXlsx, type XCell } from '../packages/data/src/export/xlsx';
import { spaGo, teacherLogin, watchErrors } from './helpers';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Thứ Tư 16/12/2026, 10 giờ: lớp mẫu 4A đã điểm danh các ngày học từ 02/12 tới 16/12, còn 01/12 thì chưa. */
const open = async (page: Page, user = 'cothu') => {
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00+07:00'));
  await teacherLogin(page, user);
  await spaGo(page, '/diem-danh');
};
const shot = async (page: Page, name: string) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` }); };
const save = async (page: Page, id: string) => {
  const dl = page.waitForEvent('download');
  await page.getByTestId(id).click();
  const f = await dl;
  return { name: f.suggestedFilename(), rows: readXlsx(new Uint8Array(readFileSync(await f.path()))).sheets[0]!.rows };
};
const pick = (page: Page, rows: XCell[][]) => page.getByTestId('att-file').setInputFiles({ name: 'diem-danh.xlsx', mimeType: XLSX, buffer: Buffer.from(writeXlsx([{ name: 'Điểm danh', header: 3, rows }])) });

test('thống kê tháng, tuần: đếm đúng từng em, chuyển đợt, mở lại một buổi; tệp Excel khớp bảng', async ({ page }) => {
  const w = watchErrors(page);
  await open(page);
  const kids = page.locator('.tc-att');
  await expect(kids).toHaveCount(8);
  // Hôm nay: một em muộn, hai em vắng không phép, một em vắng có phép; hôm qua thêm một em vắng không phép.
  const set = (i: number, s: string) => kids.nth(i).getByRole('radio', { name: s, exact: true }).click();
  await set(0, 'Muộn'); await set(1, 'Vắng KP'); await set(2, 'Vắng KP'); await set(3, 'Vắng P');
  await page.getByRole('button', { name: 'Lưu điểm danh' }).first().click();
  await expect(page.getByText('Đã lưu', { exact: true }).or(page.getByText('Đã điểm danh ngày này'))).toBeVisible();
  await shot(page, 'dd-0-ngay');
  await page.locator('input[type=date]').fill('2026-12-15');
  await expect(page.getByText('Đã điểm danh ngày này')).toBeVisible();
  await set(1, 'Vắng KP');
  await page.getByRole('button', { name: 'Lưu điểm danh' }).first().click();
  await expect(page.getByText('Đã lưu', { exact: true }).or(page.getByText('Đã điểm danh ngày này'))).toBeVisible();
  await expect(page.getByText('Tháng 12/2026: 11 buổi đã điểm danh, chuyên cần 95,5%.')).toBeVisible();
  await page.getByTestId('att-tab-stats').click();
  await expect(page.getByTestId('att-range')).toHaveText('Tháng 12/2026');
  const table = page.getByTestId('att-table');
  await expect(table.locator('tbody tr')).toHaveCount(8);
  await expect(table.locator('thead th')).toHaveCount(6 + 11);
  await expect(page.getByTestId('att-sum')).toContainText('11buổi');
  await shot(page, 'dd-1-thang');
  await expect(page.getByTestId('att-sum').locator('dd')).toHaveText(['11buổi', '95,5%', '83lượt', '1lượt', '1lượt', '3lượt']);
  // Mỗi em: có mặt + muộn + vắng = số buổi, và khớp với các ô từng ngày.
  const rows = await table.locator('tbody tr').evaluateAll((l) => l.map((tr) => [...tr.children].map((c) => (c.textContent ?? '').trim())));
  for (const r of rows) {
    const n = (c: string) => r.slice(6).filter((x) => x === c).length;
    expect(r.slice(1, 5).map(Number)).toEqual([n('·'), n('M'), n('P'), n('K')]);
    expect(r.slice(1, 5).reduce((a, x) => a + Number(x), 0)).toBe(11);
  }
  expect(rows[1]!.slice(0, 6)).toEqual(['Ngọc Lan', '9', '', '', '2', '81,8%']);
  await expect(table.locator('tfoot td').last()).toHaveText('3');
  // Tệp Excel cùng số liệu
  const x = await save(page, 'att-export');
  expect(x.name).toBe('diem-danh-4a-thang-12-2026.xlsx');
  expect(x.rows[0]![0]).toBe('ĐIỂM DANH LỚP 4A — THÁNG 12/2026');
  expect(x.rows.slice(4, 12).map((r) => [r[2], ...r.slice(14, 18).map(String)])).toEqual(rows.map((r) => [r[0], ...r.slice(1, 5).map((v) => v || '0')]));
  // Màn máy tính bảng, máy tính: bảng tháng không phải kéo ngang
  expect(await page.locator('.gb-tablewrap').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  // Xếp em vắng nhiều lên trước
  await page.getByTestId('att-sort').selectOption('vang');
  const absent = await table.locator('tbody tr').evaluateAll((l) => l.map((tr) => Number(tr.children[3]!.textContent) + Number(tr.children[4]!.textContent)));
  expect(absent).toEqual([2, 1, 1, 0, 0, 0, 0, 0]);
  await expect(table.locator('tbody tr').first()).toContainText('Ngọc Lan');
  // Tuần, lùi, tiến
  await page.getByRole('button', { name: 'Tuần', exact: true }).click();
  await expect(page.getByTestId('att-range')).toHaveText('Tuần 14/12/2026 – 20/12/2026');
  await expect(table.locator('thead th')).toHaveCount(6 + 3);
  const wk = await save(page, 'att-export');
  expect([wk.name, wk.rows[0]![0], wk.rows[3]!.length]).toEqual(['diem-danh-4a-tuan-14-12-2026.xlsx', 'ĐIỂM DANH LỚP 4A — TUẦN 14/12/2026 – 20/12/2026', 3 + 3 + 5]);
  await expect(page.getByTestId('att-next')).toBeDisabled();
  await page.getByTestId('att-prev').click();
  await expect(page.getByTestId('att-range')).toHaveText('Tuần 07/12/2026 – 13/12/2026');
  await expect(table.locator('thead th')).toHaveCount(6 + 5);
  // Bấm vào ngày thì mở buổi đó
  await table.getByRole('button', { name: /08\/12/ }).click();
  await expect(page.locator('input[type=date]')).toHaveValue('2026-12-08');
  await expect(page.getByText('Đã điểm danh ngày này')).toBeVisible();
  // Đợt không có buổi nào
  await page.getByTestId('att-tab-stats').click();
  await page.getByRole('button', { name: 'Tháng', exact: true }).click();
  await page.getByTestId('att-prev').click();
  await expect(page.getByText('Chưa điểm danh buổi nào trong tháng 11/2026')).toBeVisible();
  await expect(page.getByTestId('att-export')).toBeDisabled();
  w.expectClean();
});

test('nhập Excel: xem trước dòng đúng, dòng lỗi; lưu buổi mới; buổi đã có chỉ đổi khi chọn', async ({ page }) => {
  const w = watchErrors(page);
  await open(page);
  await page.getByTestId('att-import').click();
  const box = page.getByRole('dialog');
  await expect(box.getByTestId('att-imp-save')).toBeDisabled();
  await shot(page, 'dd-2-nhap');
  const { name, rows } = await save(page, 'att-template');
  expect(name).toBe('mau-diem-danh-4a-thang-12-2026.xlsx');
  expect(String(rows[3]![3])).toBe('T3\n01/12\n2026');
  expect(rows.slice(4, 12).map((r) => r[3])).toEqual(Array(8).fill(null)); // chưa điểm danh thì để trống
  const kid = (i: number) => String(rows[4 + i]![2]);

  // Chính tệp mẫu chưa ghi gì: không có gì để lưu.
  await pick(page, rows);
  await expect(box.getByTestId('att-imp-foot')).toHaveText('Không có gì mới để lưu');
  await expect(box.getByTestId('att-imp-same')).toContainText('11 buổi giống hệt');

  // Ghi 01/12, sửa 02/12, một ô sai, một tên lạ
  const edit = rows.map((r) => [...r]);
  edit[4]![3] = 'K';
  const was = edit[5]![4];
  edit[5]![4] = was === 'M' ? 'x' : 'M';
  edit[6]![3] = 'Z';
  edit[7]![1] = ''; edit[7]![2] = 'Lê Văn Lạ';
  await pick(page, edit);
  const bad = box.getByTestId('att-imp-problems');
  await expect(bad).toContainText('Cần xem lại (2)');
  await expect(bad).toContainText(`Ô D7 ${kid(2)}, 01/12/2026: “Z” không hiểu được`);
  await expect(bad).toContainText('Dòng 8 Lê Văn Lạ: Không có em này trong lớp 4A');
  await expect(box.getByTestId('att-imp-new')).toContainText('Thứ Ba 01/12/2026');
  await expect(box.getByTestId('att-imp-new')).toContainText('5 có mặt, 1 vắng không phép');
  await expect(box.getByTestId('att-imp-diff')).toContainText('Giữ nguyên. Tệp ghi khác 1 em');
  await expect(box.getByTestId('att-imp-save')).toHaveText('Lưu 1 buổi');
  await shot(page, 'dd-3-xem-truoc');
  await box.getByTestId('att-over-2026-12-02').check();
  await expect(box.getByTestId('att-imp-save')).toHaveText('Lưu 2 buổi');
  await box.getByTestId('att-imp-save').click();
  await expect(page.getByTestId('att-notice')).toHaveText(/Đã lưu 2 buổi điểm danh từ tệp diem-danh\.xlsx/);
  // Bảng tháng có buổi mới; hai em lỗi thì buổi đó chưa ghi
  const table = page.getByTestId('att-table');
  await expect(table.locator('thead th')).toHaveCount(6 + 12);
  const cell = (i: number, day: number) => table.locator('tbody tr').nth(i).locator('td').nth(5 + day);
  await expect(cell(0, 0)).toHaveText('K');
  await expect(cell(1, 1)).toHaveText(was === 'M' ? '·' : 'M');
  await expect(cell(2, 0)).toHaveText('–');
  await expect(cell(3, 0)).toHaveText('–');

  // Sửa tệp rồi nhập lại: chỉ ghi thêm hai em còn thiếu, không đòi ghi đè.
  edit[6]![3] = 'P'; edit[7]![1] = rows[7]![1]!; edit[7]![2] = rows[7]![2]!;
  await page.getByTestId('att-import').click();
  await pick(page, edit);
  await expect(box.getByTestId('att-imp-new')).toContainText('ghi thêm 2 em còn thiếu');
  await expect(box.getByTestId('att-imp-diff')).toHaveCount(0);
  await box.getByTestId('att-imp-save').click();
  await expect(cell(2, 0)).toHaveText('P');
  await expect(cell(3, 0)).toHaveText('·');
  w.expectClean();
});

test('nhập nhầm lớp, nhầm tệp: báo rõ, không lưu được', async ({ page }) => {
  await open(page, 'admin');
  await page.getByRole('button', { name: 'Lớp 4A', exact: true }).click();
  const { rows } = await save(page, 'att-export');
  await page.getByRole('button', { name: 'Lớp 2A', exact: true }).click();
  await page.getByTestId('att-import').click();
  await pick(page, rows);
  await expect(page.getByTestId('att-imp-error')).toContainText('Tệp này ghi lớp 4A, còn thầy/cô đang mở lớp 2A');
  await expect(page.getByTestId('att-imp-save')).toBeDisabled();
  await page.getByTestId('att-file').setInputFiles({ name: 'anh.xlsx', mimeType: XLSX, buffer: Buffer.from('không phải excel') });
  await expect(page.getByTestId('att-imp-error')).toContainText('không phải tệp Excel');
});

test('điện thoại: bảng thống kê và hộp nhập tệp không tràn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await page.getByTestId('att-tab-stats').click();
  await expect(page.getByTestId('att-table')).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(0);
  await shot(page, 'dd-4-dien-thoai');
  await page.getByTestId('att-import').click();
  await expect(page.getByTestId('att-template')).toBeVisible();
  const { rows } = await save(page, 'att-template');
  rows[4]![3] = 'P'; rows[5]![4] = rows[5]![4] === 'M' ? 'x' : 'M'; rows[6]![3] = 'Z';
  await pick(page, rows);
  await expect(page.getByTestId('att-imp-diff')).toBeVisible();
  const body = page.locator('.tc-dialog__body');
  expect(await body.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('att-imp-problems').scrollIntoViewIfNeeded();
  await shot(page, 'dd-5-dien-thoai-nhap');
  await page.getByTestId('att-imp-save').click();
  await expect(page.getByTestId('att-notice')).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(0);
  // Em có ô ghi nhầm thì buổi đó còn thiếu: mở buổi, trang báo tên em, bấm Lưu là ghi bổ sung.
  const name = String(rows[6]![2]);
  const third = page.getByTestId('att-table').locator('tbody tr').nth(2).locator('td').nth(5);
  await expect(third).toHaveText('–');
  await page.getByRole('button', { name: 'T3 01/12, mở buổi này' }).click();
  await expect(page.getByTestId('att-gap')).toContainText(`Còn 1 em chưa ghi (${name})`);
  expect(await wide()).toBeLessThanOrEqual(0);
  await shot(page, 'dd-6-con-thieu');
  await page.getByRole('button', { name: 'Lưu điểm danh' }).first().click();
  await expect(page.getByTestId('att-gap')).toHaveCount(0);
  await expect(page.getByText('Đã điểm danh ngày này')).toBeVisible();
  await page.getByTestId('att-tab-stats').click();
  await expect(third).toHaveText('·');
});
