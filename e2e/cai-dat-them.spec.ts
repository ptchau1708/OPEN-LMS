import { expect, test, type Page } from '@playwright/test';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/** Quản trị: ngày học kì, hạn mức AI, thêm môn, mẫu dùng chung (SQL 52). docs/QUAN_TRI.md */
const save = async (page: Page) => { await page.getByTestId('qt-save').click(); await expect(page.getByTestId('qt-done')).toContainText('Đã lưu'); };
const mau = async (page: Page, the: string) => { await spaGo(page, `/quan-tri/mau?the=${the}`); await expect(page.locator('main h1')).toHaveText('Mẫu dùng chung'); };

test('Cài đặt trường: ngày học kì, hạn mức AI, thêm rồi bỏ một môn của trường', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/cai-dat');
  const nam = page.getByTestId('cd-nam-hoc');
  await nam.getByRole('radio', { name: '2026-2027' }).or(nam.getByRole('button', { name: '2026-2027' })).first().click();
  await page.getByTestId('cd-hk1').fill('2026-09-07');
  await expect(nam.getByRole('alert')).toContainText('cả hai học kì');
  await expect(page.getByTestId('cd-nam-hoc-luu')).toBeDisabled();
  await page.getByTestId('cd-hk2').fill('2026-09-20');
  await expect(nam.getByRole('alert')).toContainText('học kì II từ tháng 12');
  await page.getByTestId('cd-hk2').fill('2027-01-18');
  await expect(page.getByTestId('cd-hk-doc')).toContainText('07/09/2026 đến 17/01/2027');
  await page.getByTestId('cd-nam-hoc-luu').click();
  await expect(nam.getByText('Đã lưu')).toBeVisible();

  await page.getByTestId('ai-grade').fill('5000');
  await expect(page.getByTestId('ai-save')).toBeDisabled();
  await page.getByTestId('ai-grade').fill('0');
  await expect(page.getByTestId('cd-ai')).toContainText('đang tắt');
  await page.getByTestId('ai-save').click();
  await expect(page.getByTestId('cd-ai').getByText('Đã lưu')).toBeVisible();

  const mon = page.getByTestId('subject-settings');
  await page.getByTestId('mon-them').click();
  await page.getByTestId('mon-ten').fill('Toán');
  await expect(page.getByTestId('mon-them-ok')).toBeDisabled();
  await page.getByTestId('mon-ten').fill('Giáo dục địa phương');
  await page.getByTestId('mon-them-ok').click();
  await page.getByTestId('subject-save').click();
  await expect(mon.getByText('Đã lưu')).toBeVisible();
  await expect(page.getByTestId('mon-mon-giao-duc-dia-phuong')).toBeVisible();
  // Lưu thẻ này không mất phần của thẻ kia.
  await page.reload();
  await expect(page.getByTestId('cd-hk2')).toHaveValue('2027-01-18');
  await expect(page.getByTestId('ai-grade')).toHaveValue('0');

  await spaGo(page, '/ngan-hang');
  await expect(page.getByLabel('Môn', { exact: true }).first().locator('option', { hasText: 'Giáo dục địa phương' })).toHaveCount(1);
  await spaGo(page, '/quan-tri/cai-dat');
  await page.getByRole('button', { name: 'Xoá môn Giáo dục địa phương' }).click();
  await page.getByTestId('subject-save').click();
  await expect(mon.getByText('Đã lưu')).toBeVisible();
  await spaGo(page, '/ngan-hang');
  await expect(page.getByLabel('Môn', { exact: true }).first().locator('option', { hasText: 'Giáo dục địa phương' })).toHaveCount(0);
  w.expectClean();
});

test('Mẫu dùng chung: hành vi thi đua dùng cho mọi lớp; lớp tự sửa thì giữ riêng, bấm một nút là về danh sách của trường', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await mau(page, 'thi-dua');
  await page.getByTestId('mau-them-khen').click();
  await expect(page.getByRole('alert')).toContainText('chưa ghi tên');
  await expect(page.getByTestId('qt-save')).toBeDisabled();
  await page.getByTestId('mau-khen').getByLabel('Tên hành vi').last().fill('Đọc sách mỗi ngày');
  await save(page);

  await spaGo(page, '/thi-dua');
  await page.getByRole('button', { name: 'Sửa danh sách hành vi' }).click();
  const hop = page.getByRole('dialog');
  const ten = hop.locator('.tc-bheditor input');
  const co = () => expect.poll(() => ten.evaluateAll((l) => l.map((i) => (i as HTMLInputElement).value)));
  await co().toContain('Đọc sách mỗi ngày');
  await expect(page.getByTestId('bh-reset')).toHaveCount(0);
  // Lớp sửa riêng.
  await ten.first().fill('Phát biểu to, rõ');
  await hop.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(hop).toHaveCount(0);
  await page.getByRole('button', { name: 'Sửa danh sách hành vi' }).click();
  await co().toContain('Phát biểu to, rõ');
  await page.getByTestId('bh-reset').click();
  await page.getByTestId('bh-reset-yes').click();
  await expect(hop).toHaveCount(0);
  await page.getByRole('button', { name: 'Sửa danh sách hành vi' }).click();
  await expect(page.getByTestId('bh-reset')).toHaveCount(0);
  await co().toContain('Hăng hái phát biểu');
  await co().not.toContain('Phát biểu to, rõ');
  await page.keyboard.press('Escape');

  // Về bản gốc.
  await mau(page, 'thi-dua');
  await page.getByTestId('qt-reset').click();
  await expect(page.getByTestId('qt-done')).toBeVisible();
  await expect(page.getByTestId('mau-khen').getByLabel('Tên hành vi').last()).not.toHaveValue('Đọc sách mỗi ngày');
  w.expectClean();
});

test('Mẫu dùng chung: mẫu tin phụ huynh, câu nhận xét tới đúng chỗ giáo viên dùng; hoàn tác được', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await mau(page, 'phu-huynh');
  await page.getByTestId('mau-tin-them').click();
  await page.getByTestId('mau-tin-ten').fill('Tiêm chủng');
  await expect(page.getByTestId('qt-save')).toBeDisabled();
  await page.getByTestId('mau-tin-tieu-de').fill('Lịch tiêm chủng tại trường');
  await save(page);
  await spaGo(page, '/phu-huynh');
  await page.getByTestId('ph-compose').getByRole('button', { name: 'Tiêm chủng' }).click();
  await expect(page.getByTestId('ph-title')).toHaveValue('Lịch tiêm chủng tại trường');

  await mau(page, 'nhan-xet');
  await page.getByTestId('nx-student').locator('textarea').first().fill('Bài làm sáng tạo, thầy/cô rất thích.');
  await save(page);
  await page.getByTestId('qt-undo').click();
  await expect(page.getByTestId('qt-done')).toContainText('Đã trả');
  await expect(page.getByTestId('nx-student').locator('textarea').first()).not.toHaveValue('Bài làm sáng tạo, thầy/cô rất thích.');
  await spaGo(page, '/quan-tri/nhat-ky');
  await expect(page.getByTestId('qt-log')).toContainText('mẫu tin phụ huynh');
  w.expectClean();
});

test('Mẫu dùng chung, Cài đặt trường trên điện thoại: không tràn ngang', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await teacherLogin(page, 'admin');
  for (const u of ['/quan-tri/cai-dat', '/quan-tri/mau?the=thi-dua', '/quan-tri/mau?the=phu-huynh', '/quan-tri/mau?the=nhan-xet']) {
    await spaGo(page, u);
    await expect(page.locator('main h1')).toBeVisible();
    if (u.endsWith('phu-huynh')) await page.getByTestId('mau-tin').first().locator('.qt-tpl__open').click();
    if (u.endsWith('cai-dat')) await page.getByTestId('mon-them').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), u).toBeLessThanOrEqual(0);
    // Không ô, nút nào thò ra ngoài màn hình (trang giấu phần tràn nên đo từng phần).
    expect(await page.locator('main input, main button, main select, main textarea').evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth || r.left < 0); }).map((e) => e.outerHTML.slice(0, 90))), u).toEqual([]);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/m-${u.replace(/\W+/g, '-')}.png`, fullPage: true });
  }
});

test('giáo viên không vào được Mẫu dùng chung', async ({ page }) => {
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/quan-tri/mau');
  await expect(page.getByTestId('qt-save')).toHaveCount(0);
  await expect(page.locator('main')).toContainText(/quản trị/i);
});
