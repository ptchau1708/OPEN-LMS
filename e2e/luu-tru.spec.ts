import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readXlsx, writeXlsx } from '../packages/data/src/import/xlsx';
import { openZip } from '../packages/data/src/export/xlsx';
import { spaGo, teacherLogin, watchErrors, openAllNav } from './helpers';

/**
 * Tiêu chí chấm từ tệp + "không tính điểm"; Bài nộp & lưu trữ (tải bài làm cả lớp, bảng chấm, xoá ảnh / xoá hẳn);
 * Quản trị → Lưu trữ theo tài khoản GV. docs/LUU_TRU.md, docs/CHAM_BAI.md
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

test.describe('Tiêu chí chấm', () => {
  test('tải lên từ mẫu Word: 2 bộ (một bộ không tính điểm); điền từ mẫu Excel trong cửa sổ soạn', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'cothu');
    await spaGo(page, '/rubric');
    await page.getByTestId('rub-upload').click();
    const dl = page.waitForEvent('download');
    await page.getByTestId('rub-template-word').click();
    const word = await dl;
    expect(word.suggestedFilename()).toBe('mau-tieu-chi-cham-word.docx');
    await page.getByTestId('rub-upload-file').setInputFiles({ name: 'tieu-chi.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: readFileSync(await word.path()) });
    await expect(page.getByTestId('rub-draft')).toHaveCount(2);
    await expect(page.getByTestId('rub-draft').nth(1)).toContainText('Không tính điểm');
    await shot(page, 'gv-tieu-chi-tai-len');
    await page.getByTestId('rub-upload-save').click();
    await expect(page.getByTestId('rub-upload-done')).toHaveText('Đã lưu 2 bộ tiêu chí.');
    await page.getByRole('button', { name: 'Xong' }).click();
    const card = page.locator('.tc-rubcard').filter({ hasText: 'Viết đoạn văn tả đồ vật (ví dụ — không tính điểm)' });
    await expect(card).toContainText('không tính điểm');
    await expect(card).toContainText('Chỉ đánh giá mức T / H / C');

    // Cửa sổ soạn: chọn "Không tính điểm" → ẩn ô điểm; "Điền từ tệp" bằng mẫu Excel.
    await page.getByRole('button', { name: 'Tạo tiêu chí' }).click();
    const dlg = page.getByRole('dialog', { name: 'Tạo tiêu chí chấm' });
    await expect(dlg.getByText('Điểm tối đa').first()).toBeVisible();
    await dlg.getByTestId('rub-scoring').selectOption('muc');
    await expect(dlg.getByText('Điểm tối đa')).toHaveCount(0);
    await expect(dlg.getByText('Không tính điểm — chấm theo mức')).toBeVisible();
    const dx = page.waitForEvent('download');
    await dlg.getByTestId('rub-template-excel').click();
    const xl = await dx;
    await dlg.getByTestId('rub-file').setInputFiles({ name: 'tieu-chi.xlsx', mimeType: XLSX_MIME, buffer: readFileSync(await xl.path()) });
    await expect(dlg.getByTestId('rub-file-msg')).toContainText('Tệp có 2 bộ');
    await expect(dlg.getByTestId('rub-title')).toHaveValue('Giải bài toán có lời văn (ví dụ)');
    await shot(page, 'gv-tieu-chi-dien-tu-tep');
    w.expectClean();
  });

  test('bộ tiêu chí không tính điểm: màn chấm chỉ có mức, không có ô điểm', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'cothu');
    await spaGo(page, '/rubric');
    await page.locator('.tc-rubcard').filter({ hasText: 'Viết đoạn văn tả con vật em yêu thích' }).getByRole('button', { name: 'Sửa' }).click();
    await page.getByTestId('rub-scoring').selectOption('muc');
    await page.getByTestId('rub-save').click();
    await expect(page.locator('.tc-rubcard').filter({ hasText: 'Viết đoạn văn tả con vật em yêu thích' })).toContainText('không tính điểm');
    await spaGo(page, '/cham-bai?tab=da-cham');
    const row = page.locator('.tc-queue__row').filter({ hasText: 'tả con vật' }).first();
    await expect(row.locator('.tc-queue__score')).not.toContainText('/10');
    await expect(row.locator('.tc-queue__score')).toContainText(/Hoàn thành|Chưa hoàn thành/);
    await row.click();
    const panel = page.locator('.tc-gradepanel');
    await expect(panel).toContainText('Không tính điểm');
    await expect(panel.getByRole('radiogroup', { name: 'Mức đạt được' })).toBeVisible();
    await expect(panel.locator('.tc-stepper')).toHaveCount(0);
    await shot(page, 'gv-cham-khong-tinh-diem');
    await panel.getByRole('button', { name: 'Tự chấm' }).click();
    const manual = page.getByRole('region', { name: 'Tự chấm' });
    await expect(manual.getByTestId('manual-noscore')).toBeVisible();
    await expect(manual.getByRole('textbox', { name: 'Điểm', exact: true })).toHaveCount(0);
    await manual.getByRole('radio', { name: /^T/ }).click();
    await manual.getByRole('button', { name: 'Lưu & duyệt' }).click();
    await expect(page.getByRole('status')).toContainText('Đã duyệt');
    w.expectClean();
  });
});

test.describe('Bài nộp & lưu trữ', () => {
  test('tải bài làm cả lớp (.zip + bảng chấm), tải lên bảng chấm cho nhiều em, xoá ảnh giữ kết quả, xoá hẳn', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'cothu');
    await spaGo(page, '/cham-bai');
    await page.getByTestId('go-bai-nop').click();
    await expect(page.getByRole('heading', { name: 'Bài nộp & lưu trữ', level: 1 })).toBeVisible();
    await page.getByTestId('subs-task').selectOption({ label: 'Giải bài toán: Hai lớp trồng cây' });
    const rows = page.getByTestId('subs-row');
    const n = await rows.count();
    expect(n).toBeGreaterThan(2);
    await expect(page.getByTestId('subs-summary')).toContainText(/\d+ bài nộp · \d+ ảnh · [\d,]+ (KB|MB)/);
    await shot(page, 'gv-bai-nop');

    // Tải cả lớp: tệp nén có đề bài, bảng chấm, thư mục từng em.
    const dz = page.waitForEvent('download');
    await page.getByTestId('subs-zip-all').click();
    const zip = await dz;
    expect(zip.suggestedFilename()).toMatch(/^bai-lam_Giai bai toan Hai lop trong cay_lop-4A_\d{4}-\d{2}-\d{2}\.zip$/);
    const files = Object.keys(openZip(new Uint8Array(readFileSync(await zip.path()))));
    expect(files).toContain('00_de-bai.txt');
    expect(files.some((f) => /^00_bang-cham_.*\.xlsx$/.test(f))).toBe(true);
    expect(files.filter((f) => /\/trang-1\.(png|jpg)$/.test(f)).length).toBeGreaterThan(1);
    await expect(page.getByTestId('subs-toast')).toContainText('kèm bảng chấm Excel');

    // Bảng chấm: ghi mức + nhận xét cho 2 em đã nộp và 1 em chưa nộp (bài trên giấy) → tải lên.
    const ds = page.waitForEvent('download');
    await page.getByTestId('subs-sheet').click();
    const sheetFile = await ds;
    const sheet = readXlsx(new Uint8Array(readFileSync(await sheetFile.path())), { sheet: 'Bảng chấm' }).rows;
    const head = sheet[0];
    const col = (h: RegExp) => head.findIndex((x) => h.test(x));
    const [cLevel, cStu, cSub] = [col(/^Mức/), col(/^Nhận xét cho học sinh/), col(/^Mã bài nộp/)];
    const withSub = sheet.slice(1).filter((r) => r[cSub]);
    const noSub = sheet.slice(1).filter((r) => !r[cSub]);
    expect(withSub.length).toBeGreaterThan(1);
    expect(noSub.length).toBeGreaterThan(0);
    withSub[0][cLevel] = 'T'; withSub[0][cStu] = 'Em giải đúng, trình bày sạch.';
    withSub[1][cLevel] = 'H'; withSub[1][cStu] = 'Em nhớ ghi đơn vị nhé.';
    noSub[0][cLevel] = 'C';
    await page.getByTestId('subs-upload').click();
    await page.getByTestId('gs-file').setInputFiles({ name: 'bang-cham.xlsx', mimeType: XLSX_MIME, buffer: Buffer.from(writeXlsx([{ name: 'Bảng chấm', rows: sheet }])) });
    await expect(page.getByTestId('gs-summary')).toContainText('1 em chưa nộp trên máy');
    await expect(page.getByTestId('gs-row').filter({ hasText: 'Tạo bài trên giấy & chấm' })).toHaveCount(1);
    await shot(page, 'gv-bang-cham-tai-len');
    await page.getByTestId('gs-save').click();
    await expect(page.getByRole('dialog').getByText(/^Xong \d+\/\d+/)).toBeVisible();
    await page.getByRole('button', { name: 'Xong', exact: true }).click();
    await expect(page.getByTestId('subs-toast')).toContainText(/Đã lưu & duyệt [3-9] bài từ bảng chấm/);
    await expect(rows).toHaveCount(n + 1);

    // Chọn 2 bài có ảnh → xoá ảnh, giữ kết quả.
    const photo = rows.filter({ hasNot: page.getByText('Đã xoá ảnh') }).filter({ has: page.locator('td.ad-num', { hasText: /^[1-9]$/ }) });
    await photo.nth(0).getByRole('checkbox').check();
    await photo.nth(1).getByRole('checkbox').check();
    await expect(page.getByTestId('subs-bar')).toContainText('Đã chọn 2 bài');
    await page.getByTestId('subs-clear').click();
    await page.getByRole('button', { name: 'Xoá ảnh', exact: true }).click();
    await expect(page.getByTestId('subs-toast')).toContainText('Mức, điểm, nhận xét vẫn giữ');
    await expect(rows.filter({ hasText: 'Đã xoá ảnh' })).toHaveCount(2);
    await shot(page, 'gv-bai-nop-da-xoa-anh');

    // Xoá hẳn một bài.
    await rows.last().getByRole('checkbox').check();
    await page.getByTestId('subs-remove').click();
    await page.getByRole('button', { name: 'Xoá hẳn', exact: true }).last().click();
    await expect(page.getByTestId('subs-toast')).toContainText('Đã xoá hẳn 1 bài nộp');
    await expect(rows).toHaveCount(n);

    // Theo học sinh: một em, nhiều bài.
    await page.getByRole('group', { name: 'Xem theo' }).getByRole('button', { name: 'Theo học sinh' }).click();
    await expect(page.getByTestId('subs-student')).toBeVisible();
    w.expectClean();
  });
});

test.describe('Quản trị → Lưu trữ', () => {
  test('dung lượng theo tài khoản GV (gồm HS các lớp), xuất Excel', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'admin');
    await openAllNav(page);
    await page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Lưu trữ', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Lưu trữ', level: 1 })).toBeVisible();
    // Tải bản sao lưu dữ liệu: một tệp .zip, ghi lại ngày tải trên máy
    const zip = page.waitForEvent('download');
    await page.getByTestId('backup-go').click();
    expect((await zip).suggestedFilename()).toMatch(/^sao-luu-openedu_\d{4}-\d{2}-\d{2}\.zip$/);
    await expect(page.getByTestId('backup-last')).toContainText('Lần tải gần nhất');
    await expect(page.getByTestId('st-total')).toContainText(/[\d,]+ (KB|MB)/);
    const thu = page.getByTestId('st-row').filter({ hasText: 'Thu' }).first();
    await expect(thu).toContainText(/[\d,]+ (KB|MB) · \d+ ảnh/);
    await shot(page, 'admin-luu-tru');
    const dl = page.waitForEvent('download');
    await page.getByTestId('st-export').click();
    const f = await dl;
    expect(f.suggestedFilename()).toMatch(/^luu-tru-theo-giao-vien_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const x = readXlsx(new Uint8Array(readFileSync(await f.path())));
    expect(x.rows[0][0]).toBe('Giáo viên');
    expect(x.rows.at(-1)?.[0]).toBe('TỔNG CẢ TRƯỜNG');
    w.expectClean();
  });
});
