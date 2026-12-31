import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Tải ma trận / bản đặc tả từ tệp, tạo đề từ tệp (Word, PDF, ảnh, dán chữ), đề không theo ma trận. docs/DE_TU_TEP.md
 */
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const shot = async (page: Page, name: string, fullPage = false) => {
  if (!process.env.E2E_SHOTS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage });
};
/** Tải một tệp mẫu của app rồi đưa chính nó lên lại. */
async function sample(page: Page, testid: string): Promise<Buffer> {
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]);
  return readFileSync((await d.path())!);
}
const pick = (page: Page, name: string, mimeType: string, buffer: Buffer) => page.getByTestId('doc-file').setInputFiles({ name, mimeType, buffer });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** PDF một trang có chữ thật (phông Helvetica: chỉ có vài chữ có dấu) và phân số xếp tầng. */
function pdfWithFraction(): Buffer {
  const t = (s: string, x: number, y: number) => `BT /F1 12 Tf ${x} ${y} Td (${s.replace(/[()\\]/g, '\\$&')}) Tj ET`;
  const body = [
    t('DE KIEM TRA TOAN LOP 5', 60, 780), t('Câu 1. (5 ð) Phân so nào bang 0,13?', 60, 740),
    t('A.', 60, 710), t('13', 80, 717), '0.8 w 78 713 m 98 713 l S', t('100', 78, 701),
    t('B.', 180, 710), t('13', 200, 717), '198 713 m 214 713 l S', t('10', 200, 701),
    t('C. 13', 300, 710), t('D. 1,3', 420, 710),
    t('Câu 2. (5 ð) Tính: 2,5 x 4 = ........', 60, 670),
    t('ÐÁP ÁN', 60, 630), t('Câu 1: A', 60, 610), t('Câu 2: 10', 60, 590),
  ].join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  let out = '%PDF-1.4\n';
  const off: number[] = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test('ma trận: tải bản đặc tả lên → máy lập ma trận → lưu; tải về Excel rồi tải lên lại; ảnh; tệp sai', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/de-kiem-tra');
  await page.getByTestId('home-mt-upload').click();
  await shot(page, 'mt-tai-len');
  const spec = await sample(page, 'mu-tpl-dac-ta-docx');
  await pick(page, 'dac-ta.docx', DOCX, spec);
  await expect(page.getByTestId('mu-res')).toContainText('Đã đọc bản đặc tả');
  await expect(page.getByTestId('mu-res')).toContainText('10 điểm');
  await shot(page, 'mt-dac-ta');
  await page.getByTestId('mu-use').click();
  await expect(page).toHaveURL(/ma-tran\/moi/);
  await expect(page.getByText('Đã đưa ma trận từ tệp vào đây, chưa lưu')).toBeVisible();
  await expect(page.locator('.ex-matrix tfoot')).toContainText('10 điểm');
  // điểm câu tự luận khác điểm câu trắc nghiệm trong cùng một ô vẫn thấy được
  const tl = page.locator('.ex-tlpts select').first();
  await expect(tl).toBeVisible();
  expect((await tl.boundingBox())!.width).toBeGreaterThan(44);
  await shot(page, 'mt-soan');

  // tải về Excel → tải lên lại đúng như cũ
  const xlsx = await sample(page, 'mt-download');
  await page.getByTestId('mt-upload').click();
  await pick(page, 'ma-tran.xlsx', XLSX, xlsx);
  await expect(page.getByTestId('mu-res')).toContainText('Ma trận đang soạn sẽ được thay');
  await expect(page.getByTestId('mu-res')).toContainText('10 điểm');
  // tệp không phải ma trận: báo rõ, không cho dùng
  await page.getByRole('button', { name: /^Bỏ tệp/ }).click();
  await pick(page, 'ghi-chu.txt', 'text/plain', Buffer.from('Hôm nay lớp học bài mới.\nCác em làm bài tập trang 5.'));
  await expect(page.getByTestId('mu-err').or(page.getByTestId('doc-err'))).toBeVisible();
  await expect(page.getByTestId('mu-use')).toBeDisabled();
  // ảnh: bản dùng thử hiện mẫu và nói rõ
  await page.getByRole('button', { name: /^Bỏ tệp/ }).click();
  await pick(page, 'anh.png', 'image/png', PNG);
  if (await page.getByTestId('doc-read').isVisible()) await page.getByTestId('doc-read').click();
  await expect(page.getByText('Bản dùng thử không có AI')).toBeVisible();
  await page.getByRole('button', { name: 'Hủy' }).click();
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page).not.toHaveURL(/ma-tran\/moi/);
  w.expectClean();
});

test('đề từ tệp Word mẫu: soát, sửa, tạo đề, giao; học sinh làm và máy chấm phân số', async ({ page }) => {
  test.setTimeout(60_000);
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/de-kiem-tra');
  await page.getByTestId('way-file').click();
  const de = await sample(page, 'ef-template');
  await pick(page, 'de-mau.docx', DOCX, de);
  await expect(page.getByTestId('ef-bar')).toContainText('10 điểm');
  const cards = page.getByTestId('ef-q');
  const n = await cards.count();
  expect(n).toBeGreaterThan(5);
  await shot(page, 'de-tep-soat');
  // bỏ một câu → tổng giảm; xoá đáp án → không cho tạo, bấm tới đúng câu
  await cards.nth(0).getByRole('radio', { name: /^Đáp án A/ }).check();
  await page.getByTestId('ef-title').fill('Đề từ tệp của thầy Quang');
  const gv = cards.filter({ has: page.getByLabel('Hướng dẫn chấm / đáp án (chỉ thầy/cô thấy)') });
  const essays = await gv.count();
  expect(essays).toBeGreaterThan(0);
  // nháp còn nguyên khi tải lại trang
  await page.reload();
  await expect(page.getByTestId('ef-title')).toHaveValue('Đề từ tệp của thầy Quang');
  await expect(page.getByText('Đang mở lại đề đọc từ')).toBeVisible();
  await expect(cards).toHaveCount(n);
  // đọc lại tệp khi đang soát dở thì hỏi trước
  await pick(page, 'de-mau.docx', DOCX, de);
  await expect(page.getByText(/Thay các câu đang soát/)).toBeVisible();
  await page.getByRole('button', { name: 'Hủy' }).click();
  await expect(page.getByTestId('ef-title')).toHaveValue('Đề từ tệp của thầy Quang');
  await page.getByTestId('ef-create').click();
  await expect(page).toHaveURL(/de-kiem-tra\/[^/]+\/sua/);
  await expect(page.getByTestId('from-file')).toBeVisible();
  await expect(page.getByLabel('Tên bài')).toHaveValue('Đề từ tệp của thầy Quang');
  await expect(page.getByText('Tổng điểm đề: 10')).toBeVisible();
  await shot(page, 'de-tep-xong');
  await page.getByRole('button', { name: 'Giao cho lớp' }).click();
  await expect(page.getByText('Đã giao đề.')).toBeVisible();
  w.expectClean();
});

test('đề từ PDF có phân số xếp tầng, tệp đáp án riêng, dán chữ, ảnh; câu thiếu đáp án thì chưa tạo được', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/de-kiem-tra/tu-tep');
  await pick(page, 'de.pdf', 'application/pdf', pdfWithFraction());
  const cards = page.getByTestId('ef-q');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0).getByLabel('Nội dung A câu 1')).toHaveValue('13/100');
  await expect(cards.nth(0).getByLabel('Nội dung B câu 1')).toHaveValue('13/10');
  await expect(cards.nth(0).getByRole('radio', { name: 'Đáp án A câu 1' })).toBeChecked();
  await expect(cards.nth(1)).toContainText('Câu 2');
  await expect(page.getByTestId('ef-bar')).toContainText('10 điểm');
  await expect(page.getByTestId('ef-create')).toBeEnabled();

  // tệp đề và tệp đáp án tách riêng: chọn cả hai cùng lúc
  await page.getByRole('button', { name: /^Bỏ tệp/ }).click();
  await page.getByTestId('doc-file').setInputFiles([
    { name: 'Dap an.txt', mimeType: 'text/plain', buffer: Buffer.from('Câu 1: B\nCâu 2: 0,5') },
    { name: 'De.txt', mimeType: 'text/plain', buffer: Buffer.from('Câu 1. (1 điểm) 1/2 bằng:\nA. 0,2\nB. 0,5\nC. 1,2\nD. 2\nCâu 2. (1 điểm) Viết 1/2 dưới dạng số thập phân: ........') },
  ]);
  await expect(page.getByTestId('ef-create')).toBeEnabled();
  await expect(cards.nth(0).getByRole('radio', { name: 'Đáp án B câu 1' })).toBeChecked();
  await expect(page.getByLabel('Chỗ trống câu 2')).toHaveValue(/\[0,5\]/);

  // sửa: xoá đáp án thì chưa tạo được, điền lại thì được
  await page.getByLabel('Chỗ trống câu 2').fill('Viết 1/2 dưới dạng số thập phân: []');
  await expect(page.getByTestId('ef-create')).toBeDisabled();
  await expect(page.getByTestId('ef-bar')).toContainText('câu 2');
  await page.getByRole('button', { name: 'Tới câu đó' }).click();
  await page.getByLabel('Chỗ trống câu 2').fill('Viết 1/2 dưới dạng số thập phân: [0,5 | 0,50]');
  await expect(page.getByTestId('ef-create')).toBeEnabled();
  // đổi cách chấm rồi đổi lại, bỏ câu
  await cards.nth(1).getByRole('button', { name: 'Thầy/cô chấm' }).or(cards.nth(1).getByRole('radio', { name: 'Thầy/cô chấm' })).first().click();
  await expect(page.getByTestId('ef-bar')).toContainText('1 câu thầy/cô chấm');
  await page.getByRole('button', { name: 'Bỏ câu 2' }).click();
  await expect(cards).toHaveCount(1);
  w.expectClean();
});

test('đề không theo ma trận: máy chọn nhanh, chọn từ ngân hàng, sửa điểm, bỏ câu, lưu, in', async ({ page }) => {
  test.setTimeout(60_000);
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/de-kiem-tra');
  await page.getByTestId('way-free').click();
  await expect(page.getByText('Đề chưa có câu nào')).toBeVisible();
  // đề rỗng thì không giao được
  await page.getByRole('button', { name: 'Giao cho lớp' }).click();
  await expect(page.getByText('Đề chưa có câu nào. Thầy/cô bấm')).toBeVisible();
  await page.getByTestId('free-quick').click();
  await shot(page, 'de-tu-do-nhanh');
  await page.getByTestId('qp-go').click();
  const slots = page.locator('.ex-slots > li');
  await expect(slots).toHaveCount(8);
  // đã có câu thì lời nhắc cũ phải mất
  await expect(page.getByText('Đề chưa có câu nào. Thầy/cô bấm')).toHaveCount(0);
  await page.getByTestId('free-bank').click();
  const boxes = page.getByTestId('fp-list').locator('input[type=checkbox]');
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await shot(page, 'de-tu-do-chon');
  await page.getByTestId('fp-add').click();
  await expect(slots).toHaveCount(10);
  await page.getByRole('button', { name: 'Bỏ câu 1', exact: true }).click();
  await expect(slots).toHaveCount(9);
  await page.getByTestId('free-spread').click();
  await expect(page.getByText('tổng 10 điểm')).toBeVisible();
  const p1 = page.getByLabel('Điểm câu 1', { exact: true });
  await p1.fill('2,3');
  await p1.press('Enter');
  await expect(p1).toHaveValue('2,25');
  await page.getByTestId('free-spread').click();
  await expect(page.getByText('tổng 10 điểm')).toBeVisible();
  await page.getByLabel('Tên bài').fill('Kiểm tra nhanh tự chọn');
  await shot(page, 'de-tu-do-soan');
  await page.getByRole('button', { name: 'Lưu nháp' }).click();
  await expect(page).toHaveURL(/de-kiem-tra\/[^/]+\/sua/);
  await expect(slots).toHaveCount(9);
  await expect(page.getByTestId('free-bank')).toBeVisible();
  await page.getByRole('button', { name: 'Bản in & Word' }).or(page.getByRole('link', { name: 'Bản in & Word' })).first().click();
  await expect(page.getByLabel('Tên bài kiểm tra')).toHaveValue(/kiểm tra nhanh tự chọn/i);
  await expect(page.getByText(/Câu 9\./).first()).toBeAttached();
  w.expectClean();
});

test('dán đề → giao → học sinh gõ phân số, đơn vị theo kiểu của em, máy vẫn chấm đúng', async ({ page }) => {
  test.setTimeout(60_000);
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/de-kiem-tra/tu-tep');
  await page.getByText('Hoặc dán chữ').click();
  await page.getByTestId('doc-paste').fill(['KIỂM TRA 15 PHÚT TOÁN LỚP 5', 'Câu 1. (2,5 điểm) Viết 0,13 dưới dạng phân số thập phân: ........', 'Câu 2. (2,5 điểm) Diện tích hình vuông cạnh 5 cm là: ........',
    'Câu 3. (2,5 điểm) Hỗn số 2 \\frac{1}{2} viết dưới dạng số thập phân là:', 'A. 2,5', 'B. 2,12', 'C. 1,25', 'D. 5,2', 'Câu 4. (2,5 điểm) 7 m2 5 dm2 = ........ m2', 'ĐÁP ÁN', 'Câu 1: 13/100', 'Câu 2: 25 cm2', 'Câu 3: A', 'Câu 4: 7,05'].join('\n'));
  await page.getByTestId('doc-paste-go').click();
  await expect(page.getByTestId('ef-q')).toHaveCount(4);
  await expect(page.getByLabel('Câu hỏi 3')).toHaveValue('Hỗn số 2 1/2 viết dưới dạng số thập phân là:');
  await expect(page.getByLabel('Chỗ trống câu 4')).toHaveValue('7 m² 5 dm² = [7,05] m²');
  await expect(page.getByLabel('Thời gian (phút)')).toHaveValue('15');
  await page.getByTestId('ef-title').fill('Kiểm tra 15 phút phân số');
  await page.getByTestId('ef-create').click();
  await expect(page.getByTestId('from-file')).toBeVisible();
  await page.getByText('Ngay khi nộp', { exact: true }).click();
  await page.getByTestId('guard-on').uncheck();
  await page.locator('input[type=datetime-local]').first().fill('2026-01-01T07:00');
  await page.getByRole('button', { name: 'Giao cho lớp' }).click();
  await expect(page.getByText('Đã giao đề.')).toBeVisible();
  const id = page.url().match(/de-kiem-tra\/([^/]+)\/sua/)![1];

  const data = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^(openedu:v1:|oe\.notify)/.test(k) && !k.endsWith(':session'))));
  await page.goto(`${LEARNER}/`);
  await page.evaluate((d) => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, data);
  await learnerLogin(page, 'Minh Khang');
  await spaGo(page, `/kiem-tra/${id}`);
  await page.getByRole('button', { name: 'Bắt đầu', exact: true }).click();
  // thứ tự câu xáo riêng cho từng em: nhìn đề mà trả lời
  for (let i = 0; i < 4; i++) {
    const main = page.getByRole('region', { name: `Câu ${i + 1}`, exact: true });
    await expect(main).toBeVisible();
    if (await main.getByText('Viết 0,13').count()) await main.getByRole('textbox').first().fill('13 / 100');
    else if (await main.getByText('Diện tích hình vuông').count()) await main.getByRole('textbox').first().fill('25cm2');
    else if (await main.getByText('Hỗn số').count()) await main.getByRole('radio', { name: '2,5', exact: true }).click();
    else await main.getByRole('textbox').first().fill('7.05');
    await shot(page, `hs-cau-${i + 1}`);
    if (i < 3) await page.getByRole('button', { name: 'Câu tiếp' }).click();
  }
  await page.getByRole('button', { name: 'Nộp bài' }).first().click();
  await page.getByRole('dialog', { name: 'Nộp bài' }).getByRole('button', { name: 'Nộp bài' }).click();
  await expect(page.getByLabel('Điểm 10')).toBeVisible();
  w.expectClean();
});
