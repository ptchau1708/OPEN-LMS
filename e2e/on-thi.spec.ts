import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors, openAllNav } from './helpers';

/** Ôn thi (docs/ON_THI.md): HS lớp 5A làm bài kiểu Trạng Nguyên, kiểu VioEdu, luyện theo dạng; GV tạo bài, xem kết quả. */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

test.describe('Ôn thi — học sinh', () => {
  test('kiểu Trạng Nguyên: quy định, gõ thử, làm bài bằng bảng câu, nộp, xem lại', async ({ page }) => {
    const w = watchErrors(page);
    await learnerLogin(page, 'Minh Khang');
    await page.getByTestId('home-onthi').click();
    await expect(page.getByRole('heading', { name: 'Ôn thi', exact: true })).toBeVisible();
    await expect(page.getByTestId('onthi-hub-tn')).toContainText('2 bài luyện');
    await shot(page, 'hs-on-thi-cong');
    await page.getByTestId('onthi-hub-tn').click();
    const sets = page.getByTestId('onthi-set');
    await expect(sets).toHaveCount(2);
    await expect(sets.nth(1)).toContainText('Đạt bài “Tiếng Việt 5 – Bài luyện 1” để mở');
    await expect(sets.nth(1).getByRole('button', { name: 'Bắt đầu' })).toBeDisabled();
    await expect(page.getByTestId('onthi-type-MATCHING')).toBeVisible();
    await shot(page, 'hs-on-thi-tn-danh-sach');

    await sets.first().getByRole('button', { name: 'Bắt đầu' }).click();
    await expect(page.getByText('Gõ thử chữ có dấu')).toBeVisible();
    await page.locator('#ot-typing').fill('Trạng nguyên');
    await expect(page.getByText('Bộ gõ tiếng Việt của em đã đúng.')).toBeVisible();
    await shot(page, 'hs-on-thi-tn-quy-dinh');
    await page.getByTestId('onthi-start').click();
    await expect(page.getByRole('timer')).toBeVisible();
    await expect(page.getByLabel('Bảng câu hỏi')).toBeVisible();

    // Câu 1 (chọn 1 đáp án): chọn "chăm chỉ".
    await page.getByRole('radio', { name: 'chăm chỉ' }).click();
    await expect(page.getByLabel('Câu 1, đã làm')).toBeVisible();
    await shot(page, 'hs-on-thi-tn-phong-thi');
    // Nhảy sang câu 4 bằng bảng câu (điền l hoặc n).
    await page.getByLabel('Câu 4, chưa làm').click();
    await page.getByRole('textbox').first().fill('l');
    await expect(page.getByLabel('Câu 4, đã làm')).toBeVisible();
    await page.getByTestId('onthi-submit-open').click();
    await expect(page.getByRole('dialog', { name: 'Nộp bài' })).toContainText('Còn 6 câu chưa làm');
    await page.getByTestId('onthi-submit').click();

    await expect(page.getByTestId('onthi-score')).toContainText('20');
    await expect(page.getByText('Chưa đạt', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Xem lại bài' })).toBeVisible();
    await shot(page, 'hs-on-thi-tn-ket-qua');
    // Xem lại một câu bỏ qua: có đáp án đúng và giải thích.
    await page.locator('.ln-ot-review__head').first().click();
    await expect(page.locator('.ln-ot-review__expl').first()).toBeVisible();
    w.expectClean();
  });

  test('kiểu VioEdu: từng câu, Bỏ qua quay lại cuối bài, thanh nhịp, Đúng – Sai nhiều ý', async ({ page }) => {
    const w = watchErrors(page);
    await learnerLogin(page, 'Minh Khang');
    await spaGo(page, '/on-thi/vioedu');
    const first = page.getByTestId('onthi-set').first();
    await expect(first).toContainText('Toán 5 – Đấu trường 1');
    await first.getByRole('button', { name: 'Bắt đầu' }).click();
    await expect(page.getByText('Mỗi lần một câu')).toBeVisible();
    await page.getByTestId('onthi-start').click();
    await expect(page.getByRole('img', { name: /nhịp/ })).toBeVisible();
    await expect(page.getByTestId('onthi-next')).toBeDisabled();
    // Câu 1: 3,75 + 2,5 → 6,25
    await page.getByRole('radio', { name: '6,25' }).click();
    await page.getByTestId('onthi-next').click();
    await expect(page.locator('.ln-ex-q__no')).toContainText('Câu 2');
    await shot(page, 'hs-on-thi-vio-phong-thi');
    // Bỏ qua các câu còn lại tới câu Đúng – Sai nhiều ý (câu 14).
    for (let i = 2; i < 14; i++) await page.getByTestId('onthi-skip').click();
    await expect(page.locator('.ln-ot-qtype')).toHaveText('Đúng – Sai nhiều ý');
    const rows = page.locator('.ae-tfm__row');
    await expect(rows).toHaveCount(4);
    for (const [i, v] of [[0, 'Đúng'], [1, 'Sai'], [2, 'Đúng'], [3, 'Sai']] as const) await rows.nth(i).getByRole('button', { name: v }).click();
    await shot(page, 'hs-on-thi-vio-dung-sai');
    await page.getByTestId('onthi-next').click();
    await page.getByTestId('onthi-skip').click(); // câu 15
    // Hết lượt đầu → quay lại câu 2 đã bỏ qua.
    await expect(page.getByText('Em quay lại các câu đã bỏ qua nhé.')).toBeVisible();
    await expect(page.locator('.ln-ex-q__no')).toContainText('Câu 2');
    await page.getByTestId('onthi-submit-open').click();
    await page.getByTestId('onthi-submit').click();
    await expect(page.getByTestId('onthi-score')).toContainText('2');
    await expect(page.getByText('Bỏ qua 13')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bảng xếp hạng' })).toBeVisible();
    await shot(page, 'hs-on-thi-vio-ket-qua');
    w.expectClean();
  });

  test('luyện theo dạng: kiểm tra từng câu, biết đúng sai ngay', async ({ page }) => {
    const w = watchErrors(page);
    await learnerLogin(page, 'Minh Khang');
    await spaGo(page, '/on-thi/vioedu');
    await page.getByTestId('onthi-type-TRUE_FALSE_MULTI').click();
    await expect(page.getByRole('heading', { name: 'Luyện: Đúng – Sai nhiều ý' })).toBeVisible();
    const rows = page.locator('.ae-tfm__row');
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId('onthi-practice-check')).toBeDisabled();
    for (let i = 0; i < 4; i++) await rows.nth(i).getByRole('button', { name: 'Đúng' }).click();
    await page.getByTestId('onthi-practice-check').click();
    await expect(page.locator('.ln-ot-feedback')).toBeVisible();
    await shot(page, 'hs-on-thi-luyen-dang');
    await page.getByTestId('onthi-practice-next').click();
    await page.locator('.ae-tfm__row').nth(0).getByRole('button', { name: 'Sai' }).waitFor();
    w.expectClean();
  });

  test('điện thoại: cổng và danh sách vừa màn hình 390 px', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await learnerLogin(page, 'Minh Khang');
    await spaGo(page, '/on-thi/trang-nguyen');
    await expect(page.getByTestId('onthi-set').first()).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over).toBeLessThanOrEqual(1);
    await shot(page, 'hs-on-thi-dien-thoai');
    await ctx.close();
  });
});

test.describe('Ôn thi — bài được giao (vòng ôn liên tục)', () => {
  test('HS: thẻ ở trang Hôm nay, vòng 2 khóa tới khi đạt vòng 1, làm vòng 1 rồi mở vòng 2', async ({ page }) => {
    const w = watchErrors(page);
    await learnerLogin(page, 'Minh Khang');
    const card = page.getByTestId('onthi-asg-card').filter({ hasText: 'Ôn thi Trạng Nguyên – Tuần 1' });
    await expect(card).toContainText('Vòng 1/2');
    await card.click();
    await expect(page.getByTestId('onthi-giao-title')).toHaveText('Ôn thi Trạng Nguyên – Tuần 1');
    const rounds = page.getByTestId('onthi-round');
    await expect(rounds).toHaveCount(2);
    await expect(rounds.nth(1)).toContainText('Đạt vòng 1 để mở');
    await expect(rounds.nth(1).getByRole('button', { name: 'Bắt đầu vòng 2' })).toBeDisabled();
    await expect(rounds.nth(0)).toContainText('còn 3 lượt');
    await shot(page, 'hs-on-thi-giao-vong');

    await rounds.nth(0).getByRole('button', { name: 'Bắt đầu vòng 1' }).click();
    await expect(page.getByRole('heading', { name: /Vòng 1 · Tiếng Việt 5 – Bài luyện 1/ })).toBeVisible();
    await page.locator('#ot-typing').fill('Trạng nguyên');
    await page.getByTestId('onthi-start').click();
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('radio', { name: 'chăm chỉ' }).click();
    await page.getByTestId('onthi-submit-open').click();
    await page.getByTestId('onthi-submit').click();
    await expect(page.getByTestId('onthi-score')).toBeVisible();
    await page.getByTestId('onthi-back-giao').click();
    await expect(rounds.nth(0)).toContainText('còn 2 lượt');
    await expect(rounds.nth(0)).toContainText('Chưa đạt');
    await expect(rounds.nth(0).getByRole('button', { name: 'Làm lại vòng 1' })).toBeEnabled();
    await expect(rounds.nth(1).getByRole('button', { name: 'Bắt đầu vòng 2' })).toBeDisabled();
    w.expectClean();
  });

  test('HS: đạt vòng 1 thì vòng 2 mở', async ({ page }) => {
    await learnerLogin(page, 'Bảo Ngân');
    await spaGo(page, '/on-thi');
    await page.getByTestId('onthi-asg-card').filter({ hasText: 'Ôn thi Trạng Nguyên – Tuần 1' }).click();
    const rounds = page.getByTestId('onthi-round');
    await expect(rounds.nth(0)).toContainText('Vòng 1 · Xong');
    await expect(rounds.nth(1).getByRole('button', { name: 'Bắt đầu vòng 2' })).toBeEnabled();
    await shot(page, 'hs-on-thi-giao-vong-2-mo');
  });

  test('HS: bài giao riêng chỉ em được giao mới thấy', async ({ page }) => {
    await learnerLogin(page, 'Hồng Phúc');
    await spaGo(page, '/on-thi');
    await expect(page.getByTestId('onthi-asg-card')).toHaveCount(1);
    await expect(page.getByTestId('onthi-asg-card')).toContainText('Ôn thi Trạng Nguyên – Tuần 1');
  });
});

test.describe('Ôn thi — trang Chơi', () => {
  test('lối vào từ trang Chơi', async ({ page }) => {
    await learnerLogin(page, 'Minh Khang');
    await spaGo(page, '/choi');
    await page.getByTestId('play-onthi').click();
    await expect(page).toHaveURL(`${LEARNER}/on-thi`);
  });
});

test.describe('Ôn thi — giáo viên', () => {
  test('tải tệp Word mẫu, tạo bài luyện từ tệp, bài mới vào danh sách khối', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await openAllNav(page);
  await page.getByRole('link', { name: 'Ôn thi', exact: true }).click();
    await expect(page.getByTestId('ot-sets')).toContainText('Tiếng Việt 5 – Bài luyện 1');
    await shot(page, 'gv-on-thi-danh-sach');
    const dl = page.waitForEvent('download');
    await page.getByTestId('ot-template').click();
    const download = await dl;
    expect(download.suggestedFilename()).toBe('mau-on-thi-trang-nguyen.docx');
    const bytes = readFileSync((await download.path())!);
    await page.getByTestId('ot-import-open').click();
    await page.getByTestId('ot-file').setInputFiles({ name: 'Bai luyen tu Word.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: bytes });
    await expect(page.getByTestId('ot-qlist').locator('li')).toHaveCount(9);
    await expect(page.getByTestId('ot-create')).toContainText('9 câu');
    await expect(page.getByTestId('ot-pass')).toHaveValue('72');
    await page.getByTestId('ot-title').fill('Bài luyện từ Word');
    await shot(page, 'gv-on-thi-tao-tu-word');
    await page.getByTestId('ot-create').click();
    await expect(page.getByRole('heading', { name: 'Bài luyện từ Word' })).toBeVisible();
    await expect(page.getByTestId('ot-results')).toContainText('Minh Khang');
    w.expectClean();

    // Bài mới đứng cuối danh sách khối 5 (học sinh thấy ở mục Ôn thi — app HS dùng dữ liệu demo riêng nên không kiểm ở đây).
    await page.getByRole('button', { name: 'Danh sách' }).click();
    await expect(page.getByTestId('ot-sets').locator('tbody tr')).toHaveCount(3);
    await expect(page.getByTestId('ot-sets').locator('tbody tr').nth(2)).toContainText('Bài luyện từ Word');
  });

  test('chọn nhiều tệp Word một lần: tệp hỏng để lại, tệp tốt vẫn tạo; nhớ kiểu VIOEDU', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await openAllNav(page);
    await page.getByRole('link', { name: 'Ôn thi', exact: true }).click();
    await page.getByRole('button', { name: 'Ôn thi Đấu trường VIOEDU' }).click();
    const rows = page.getByTestId('ot-sets').locator('tbody tr');
    await expect(rows).toHaveCount(2);
    const dl = page.waitForEvent('download');
    await page.getByTestId('ot-template').click();
    const buffer = readFileSync((await (await dl).path())!);
    const mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    await page.getByTestId('ot-import-open').click();
    await expect(page.getByTestId('ot-style')).toHaveValue('vio');
    await page.getByTestId('ot-file').setInputFiles([
      { name: 'Vòng 10.docx', mimeType, buffer }, { name: 'Vòng 2.docx', mimeType, buffer }, { name: 'Hỏng.docx', mimeType, buffer: Buffer.from('không phải tệp Word') },
    ]);
    const files = page.getByTestId('ot-files').locator(':scope > li');
    await expect(files).toHaveCount(3);
    await expect(files.nth(0)).toContainText('Cần sửa');
    await expect(files.nth(1).getByRole('textbox')).toHaveValue('Vòng 2'); // xếp theo tên, 2 trước 10
    await files.nth(2).getByRole('textbox').fill('Vòng 10 – Toán');
    await files.nth(1).getByRole('button', { name: 'Xem câu' }).click();
    await expect(files.nth(1).getByTestId('ot-qlist')).toBeVisible();
    await files.nth(1).getByRole('button', { name: 'Ẩn câu' }).click();
    await shot(page, 'gv-on-thi-nhieu-tep');
    await expect(page.getByTestId('ot-create')).toContainText('Tạo 2 bài luyện');
    await page.getByTestId('ot-create').click();
    await expect(files.filter({ hasText: 'Đã tạo' })).toHaveCount(2);
    await expect(page.getByTestId('ot-create')).toBeDisabled();
    await page.getByRole('button', { name: 'Xong' }).click();
    await expect(page.getByText('Đã tạo 2 bài luyện Đấu trường VIOEDU.')).toBeVisible();
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(2)).toContainText('Vòng 2');
    await expect(rows.nth(3)).toContainText('Vòng 10 – Toán');

    // Mở một bài rồi quay lại, hoặc tải lại trang: vẫn ở kiểu VIOEDU.
    await rows.nth(3).getByRole('button', { name: 'Kết quả' }).click();
    await page.getByRole('button', { name: 'Danh sách' }).click();
    await expect(rows).toHaveCount(4);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Ôn thi Đấu trường VIOEDU' })).toHaveAttribute('aria-pressed', 'true');
    w.expectClean();
  });

  test('kết quả cả khối, tỉ lệ đúng theo câu, sửa mức đạt', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await openAllNav(page);
  await page.getByRole('link', { name: 'Ôn thi', exact: true }).click();
    await page.getByTestId('ot-sets').getByRole('row', { name: /Tiếng Việt 5 – Bài luyện 1/ }).getByRole('button', { name: 'Kết quả' }).click();
    await expect(page.getByTestId('ot-results').locator('tbody tr')).toHaveCount(4);
    await expect(page.getByTestId('ot-results').locator('tbody tr').first()).toContainText('Bảo Ngân');
    await expect(page.getByTestId('ot-items').locator('tbody tr')).toHaveCount(8);
    await shot(page, 'gv-on-thi-ket-qua');
    await page.getByTestId('ot-edit').click();
    await page.getByTestId('ot-edit-pass').fill('50');
    await page.getByTestId('ot-save').click();
    await expect(page.getByText(/mức đạt 50\/80/)).toBeVisible();
    w.expectClean();
  });

  test('giao bài ôn cho từng em, xem tiến độ từng vòng, cho làm thêm, xem bài, xuất Excel', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await openAllNav(page);
  await page.getByRole('link', { name: 'Ôn thi', exact: true }).click();
    await page.getByRole('button', { name: 'Bài đã giao' }).click();
    await expect(page.getByTestId('ot-asgs').locator('tbody tr')).toHaveCount(1);
    await expect(page.getByTestId('ot-asgs')).toContainText('Ôn thi Trạng Nguyên – Tuần 1');
    await shot(page, 'gv-on-thi-bai-da-giao');
    await page.getByTestId('ot-asgs').getByRole('button', { name: 'Tiến độ' }).click();
    const prog = page.getByTestId('ot-asg-progress');
    await expect(prog.locator('tbody tr')).toHaveCount(4);
    const phuc = prog.getByRole('row', { name: /Hồng Phúc/ });
    await expect(phuc).toContainText('chưa đạt');
    await phuc.getByTestId('ot-asg-grant').click();
    await expect(phuc.getByTestId('ot-asg-grant')).toContainText('(+1)');
    await shot(page, 'gv-on-thi-tien-do');
    await prog.getByRole('row', { name: /Bảo Ngân/ }).getByTestId('ot-asg-view').click();
    const review = page.getByTestId('ot-asg-review');
    await expect(review.locator(':scope > li')).toHaveCount(8);
    await expect(review.locator(':scope > li.is-ok')).toHaveCount(7);
    await review.locator(':scope > li.is-ok').first().getByRole('button').click();
    await expect(review.locator(':scope > li.is-ok').first()).toContainText('Đúng');
    await shot(page, 'gv-on-thi-xem-bai');
    await page.keyboard.press('Escape');
    const dl = page.waitForEvent('download');
    await page.getByTestId('ot-asg-xlsx').click();
    expect((await dl).suggestedFilename()).toMatch(/\.xlsx$/);

    // Giao mới: 2 vòng, riêng 2 em, chỉ cần nộp vòng trước.
    await page.getByRole('button', { name: 'Danh sách' }).click();
    await page.getByTestId('ot-assign-open').click();
    await page.getByTestId('ot-asg-title').fill('Ôn riêng nhóm bồi dưỡng');
    await page.getByTestId('ot-asg-addround').selectOption({ label: 'Tiếng Việt 5 – Bài luyện 1 (8 câu)' });
    await page.getByTestId('ot-asg-addround').selectOption({ label: 'Tiếng Việt 5 – Bài luyện 2 (8 câu)' });
    await expect(page.getByTestId('ot-asg-rounds').locator('li')).toHaveCount(2);
    await page.getByRole('button', { name: 'Chọn từng em' }).click();
    await page.getByTestId('ot-asg-students').getByRole('button', { name: 'Minh Khang' }).click();
    await page.getByTestId('ot-asg-students').getByRole('button', { name: 'Thu Trang' }).click();
    await page.getByRole('button', { name: 'Nộp vòng trước' }).click();
    await shot(page, 'gv-on-thi-giao-bai');
    await page.getByTestId('ot-asg-save').click();
    await expect(page.getByRole('heading', { name: 'Ôn riêng nhóm bồi dưỡng' })).toBeVisible();
    await expect(page.getByTestId('ot-asg-progress').locator('tbody tr')).toHaveCount(2);
    w.expectClean();
  });

  test('tiến độ: lọc, nhắc em chưa xong, cho nhiều em làm thêm, gia hạn riêng, tổng hợp từng vòng; nhân bản bài giao', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await openAllNav(page);
  await page.getByRole('link', { name: 'Ôn thi', exact: true }).click();
    await page.getByRole('button', { name: 'Bài đã giao' }).click();
    const row = page.getByTestId('ot-asgs').getByRole('row', { name: /Ôn thi Trạng Nguyên – Tuần 1/ });
    await expect(row).toContainText('Đang mở');
    await row.getByRole('button', { name: 'Tiến độ' }).click();
    const prog = page.getByTestId('ot-asg-progress');
    await expect(prog.locator('tbody tr')).toHaveCount(4);
    await expect(page.getByTestId('ot-asg-summary')).toContainText('Đã làm 3/4 · đạt 1');

    await page.getByRole('button', { name: 'Chưa làm', exact: true }).click();
    await expect(prog.locator('tbody tr')).toHaveCount(1);
    await expect(prog.locator('tbody tr')).toContainText('Minh Khang');
    await page.getByRole('button', { name: 'Tất cả', exact: true }).click();

    // Nhắc mọi em chưa xong; bấm lại ngay → không gửi trùng.
    await page.getByTestId('ot-asg-remind-all').click();
    await expect(page.getByTestId('ot-asg-msg')).toHaveText('Đã nhắc 4 em (và phụ huynh).');
    await expect(prog.getByRole('row', { name: /Minh Khang/ })).toContainText('Đã nhắc');
    await page.getByTestId('ot-asg-remind-all').click();
    await expect(page.getByTestId('ot-asg-msg')).toContainText('Không có em nào cần nhắc');

    // Chọn 2 em: cho làm thêm 1 lượt, gia hạn riêng.
    await prog.getByLabel('Chọn Hồng Phúc').check();
    await prog.getByLabel('Chọn Thu Trang').check();
    await expect(page.getByTestId('ot-asg-bulk')).toContainText('Đã chọn 2 em');
    await page.getByTestId('ot-asg-grant-many').click();
    await expect(page.getByTestId('ot-asg-msg')).toHaveText('Đã cho 2 em làm thêm 1 lượt mỗi vòng.');
    await expect(prog.getByRole('row', { name: /Hồng Phúc/ }).getByTestId('ot-asg-grant')).toContainText('(+1)');
    await prog.getByLabel('Chọn Hồng Phúc').check();
    await page.getByTestId('ot-asg-extend').click();
    await expect(page.getByRole('dialog', { name: 'Gia hạn riêng cho 1 em' })).toBeVisible();
    await shot(page, 'gv-on-thi-gia-han');
    await page.getByTestId('ot-ext-save').click();
    await expect(page.getByTestId('ot-asg-msg')).toContainText('Đã gia hạn riêng cho 1 em tới');
    await expect(prog.getByRole('row', { name: /Hồng Phúc/ }).getByTestId('ot-asg-dueext')).toBeVisible();
    await page.getByTestId('ot-asg-selwaiting').click();
    await expect(page.getByTestId('ot-asg-bulk')).toContainText('Đã chọn 4 em');
    await shot(page, 'gv-on-thi-tien-do-chon');

    // Nhân bản: giữ các vòng + cài đặt, chọn hết lớp, hạn nhanh +3 ngày.
    await page.getByRole('button', { name: 'Danh sách' }).click();
    await page.getByRole('button', { name: 'Bài đã giao' }).click();
    await page.getByTestId('ot-asgs').getByRole('row', { name: /Ôn thi Trạng Nguyên – Tuần 1/ }).getByTestId('ot-asg-copy').click();
    const dlg = page.getByRole('dialog', { name: 'Nhân bản bài giao · khối 5' });
    await expect(dlg.getByTestId('ot-asg-title')).toHaveValue('Ôn thi Trạng Nguyên – Tuần 1 (bản sao)');
    await expect(dlg.getByTestId('ot-asg-rounds').locator('li')).toHaveCount(2);
    await dlg.getByRole('button', { name: 'Chọn từng em' }).click();
    await dlg.getByTestId('ot-asg-pickall').click();
    await expect(dlg).toContainText('Đã chọn 4/4 em');
    await dlg.getByRole('button', { name: '+3 ngày' }).click();
    await expect(dlg.getByTestId('ot-asg-due')).not.toHaveValue('');
    await shot(page, 'gv-on-thi-nhan-ban');
    await dlg.getByTestId('ot-asg-save').click();
    await expect(page.getByRole('heading', { name: 'Ôn thi Trạng Nguyên – Tuần 1 (bản sao)' })).toBeVisible();
    await expect(page.getByTestId('ot-asg-progress').locator('tbody tr')).toHaveCount(4);
    w.expectClean();
  });
});
