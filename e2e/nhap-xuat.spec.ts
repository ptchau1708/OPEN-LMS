import { readFileSync } from 'node:fs';
import { expect, test, type Download, type Page } from '@playwright/test';
import { openZip, readXlsx, writeXlsx } from '../packages/data/src/export/xlsx';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/** Nhập, xuất tệp: danh sách học sinh, giáo viên; câu hỏi, gói, bài đọc, đề ôn thi ra Word, Excel; cả hộp nộp bài.
 *  docs/QUAN_LI_TAI_KHOAN.md, docs/PHASE7_QUESTION_BANK.md, docs/NOP_BAI.md */
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const tep = (name: string, rows: (string | number)[][]) => ({ name, mimeType: XLSX, buffer: Buffer.from(writeXlsx([{ name: 'Danh sách', rows }])) });
const tai = async (page: Page, testid: string): Promise<Download> => (await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).first().click()]))[0];
const bytes = async (d: Download) => new Uint8Array(readFileSync((await d.path())!));
const chuWord = async (d: Download) => new TextDecoder().decode(openZip(await bytes(d))['word/document.xml']!).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');

test('dán danh sách học sinh: đủ họ tên khi có cột họ đệm riêng, dòng không đọc được thì báo', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/tai-khoan');
  await page.getByRole('button', { name: 'Thêm học sinh' }).click();
  const o = page.getByTestId('add-students-paste');
  await o.fill('001\t12/3/2016\n002\t4/5/2016');
  await expect(page.getByTestId('add-students-none')).toBeVisible();
  await expect(page.getByTestId('add-students-go')).toBeDisabled();
  await o.fill('An\nBình\nChi\nDũng');
  await expect(page.getByTestId('add-students-short')).toBeVisible();
  await o.fill('STT\tHọ đệm\tTên\tNgày sinh\n1\tNguyễn Thị\tHoa Mai\t12/3/2016\n2\tTrần Văn\tTí\t4/5/2016');
  await expect(page.getByTestId('add-students-none')).toHaveCount(0);
  await page.getByTestId('add-students-go').click();
  await expect(page.getByText('Nguyễn Thị Hoa Mai').first()).toBeVisible();
  await expect(page.getByText('Trần Văn Tí').first()).toBeVisible();
  w.expectClean();
});

test('nhập học sinh nhiều lớp từ một tệp Excel; tải danh sách rồi nhập lại thì không ai bị thêm trùng', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/tai-khoan');
  const ds = await tai(page, 'users-download');
  const cu = readXlsx(await bytes(ds)).sheets[0]!.rows;
  expect(cu.length).toBeGreaterThan(5);

  await page.getByRole('button', { name: 'Thêm học sinh' }).click();
  await page.getByRole('button', { name: 'Nhập từ một tệp Excel' }).click();
  const mau = await tai(page, 'nh-template');
  expect(mau.suggestedFilename()).toMatch(/\.xlsx$/);
  expect(JSON.stringify(readXlsx(await bytes(mau)).sheets[0]!.rows)).toMatch(/Họ và tên.*Lớp|Lớp.*Họ và tên/);

  await page.getByTestId('nh-file').setInputFiles({ name: 'cu.xlsx', mimeType: XLSX, buffer: Buffer.from(await bytes(ds)) });
  await expect(page.getByTestId('nh-sum')).toBeVisible();
  await expect(page.getByTestId('nh-go')).toBeDisabled();

  await page.getByRole('button', { name: 'Chọn tệp khác' }).click();
  await page.getByTestId('nh-file').setInputFiles(tep('nhieu-lop.xlsx', [
    ['STT', 'Họ và tên', 'Lớp'], [1, 'Lê Thị Thử Một', '4A'], [2, 'Phạm Văn Thử Hai', '4A'], [3, 'Đỗ Thử Ba', '3D'],
  ]));
  await expect(page.getByTestId('nh-sum')).toContainText('3');
  await page.getByTestId('nh-go').click();
  await expect(page.getByTestId('slips-note')).toContainText('3');
  await expect(page.getByText('Đỗ Thử Ba').first()).toBeVisible();
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page.getByTestId('users-class')).toContainText('3D');
  w.expectClean();
});

test('nhập giáo viên từ tệp Excel: tạo tài khoản, giao lớp chủ nhiệm', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/tai-khoan');
  await page.getByRole('radio', { name: 'Giáo viên' }).or(page.getByRole('button', { name: 'Giáo viên', exact: true })).first().click();
  await page.getByTestId('users-import').click();
  const mau = await tai(page, 'nh-template');
  expect(JSON.stringify(readXlsx(await bytes(mau)).sheets[0]!.rows)).toContain('Họ và tên');
  await page.getByTestId('nh-file').setInputFiles(tep('gv.xlsx', [['STT', 'Họ và tên', 'Tên đăng nhập', 'Chủ nhiệm lớp'], [1, 'Võ Thị Thử Dạy', 'cothuday', ''], [2, 'Cô Thu', 'cothu', '4A']]));
  await expect(page.getByTestId('nh-sum')).toContainText('1');
  await page.getByTestId('nh-go').click();
  await expect(page.getByTestId('slips-note')).toBeVisible();
  await expect(page.getByText('Võ Thị Thử Dạy').first()).toBeVisible();
  w.expectClean();
});

test('Nhập, xuất → danh sách lớp: tệp có nhiều lớp thì chỉ lấy học sinh đúng lớp đang chọn', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/xuat-nhap?tab=roster');
  const mau = await tai(page, 'br-roster-template');
  expect(mau.suggestedFilename()).toMatch(/\.xlsx$/);
  await page.getByTestId('br-roster-file').setInputFiles(tep('khoi.xlsx', [['STT', 'Họ và tên', 'Lớp'], [1, 'Lê Đúng Lớp', '4A'], [2, 'Phan Lớp Khác', '5B'], [3, 'Vũ Lớp Khác', '5B']]));
  await expect(page.getByTestId('br-roster-other')).toContainText('2');
  await expect(page.getByText('Lê Đúng Lớp').first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Phan Lớp Khác');
  w.expectClean();
});

test('ngân hàng câu hỏi: xuất Excel đủ dạng, xuất Word; gói câu hỏi, bài đọc, đề ôn thi tải về Word', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/ngan-hang');
  await page.getByTestId('qb-export').click();
  const x = readXlsx(await bytes(await tai(page, 'qb-export-xlsx'))).sheets[0]!.rows;
  expect(JSON.stringify(x[0])).toContain('Nội dung theo dạng');
  expect(x.length).toBeGreaterThan(20);
  await page.getByTestId('qb-export').click();
  expect(await chuWord(await tai(page, 'qb-export-docx'))).toMatch(/Câu 1:[\s\S]*Dạng:[\s\S]*Đáp án:/);
  // Gói: tạo từ hai câu rồi tải về.
  const o = page.locator('main li input[type=checkbox]');
  await o.nth(0).check();
  await o.nth(1).check();
  await page.getByTestId('qb-assign').click();
  await page.getByRole('dialog').locator('input.tc-input').first().fill('Gói thử tải về');
  await page.getByTestId('qp-save').click();
  await expect(page.getByTestId('qp-save')).toHaveCount(0);
  await spaGo(page, '/ngan-hang?xem=goi');
  await page.getByTestId('qp-filter-q').fill('Gói thử tải về');
  await expect(page.getByTestId('qp-row')).toHaveCount(1);
  const goi = await chuWord(await tai(page, 'qp-download'));
  expect(goi).toContain('Tên gói: Gói thử tải về');
  expect(goi.match(/^Câu \d+:/gm)).toHaveLength(2);
  // Bài đọc: một bài, rồi mọi bài đang hiện.
  await spaGo(page, '/doc-hieu');
  await page.getByLabel('Lớp', { exact: true }).selectOption('');
  await expect(page.getByTestId('dh-card').first()).toBeVisible();
  const ten = (await page.getByTestId('dh-card').first().locator('h3').innerText()).trim();
  expect(await chuWord(await tai(page, 'dh-download'))).toContain(`Bài đọc: ${ten}`);
  await expect(page.locator('.tc-bank__toast')).toContainText('Đã tải');
  expect((await chuWord(await tai(page, 'dh-download-all'))).match(/^Bài đọc: /gm)!.length).toBeGreaterThan(1);
  // Đề ôn thi.
  await spaGo(page, '/on-thi');
  await page.getByTestId('ot-sets').getByRole('button', { name: 'Kết quả' }).first().click();
  expect(await chuWord(await tai(page, 'ot-download'))).toMatch(/Câu 1:[\s\S]*Đáp án:/);
  w.expectClean();
});

test('bài đọc, gói người khác chia sẻ thì không có nút tải về', async ({ page }) => {
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/doc-hieu');
  await page.getByLabel('Lớp', { exact: true }).selectOption('');
  for (const the of await page.getByTestId('dh-card').all()) if (/Của /.test(await the.innerText())) await expect(the.getByTestId('dh-download')).toHaveCount(0);
  await expect(page.getByTestId('dh-download-all')).toHaveCount(0);
});

test('hộp nộp bài: tải cả hộp về một tệp nén, danh sách nộp ra Excel', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/nop-bai?lop=c-4a');
  await page.getByTestId('nb-box-link').first().click();
  const zip = openZip(await bytes(await tai(page, 'nb-zip')));
  expect(Object.keys(zip).length).toBeGreaterThan(0);
  await expect(page.getByTestId('nb-dl-msg')).toContainText('Đã tải');
  const ds = readXlsx(await bytes(await tai(page, 'nb-list-xlsx'))).sheets[0]!.rows;
  expect(JSON.stringify(ds)).toMatch(/Họ và tên|Học sinh/);
  w.expectClean();
});
