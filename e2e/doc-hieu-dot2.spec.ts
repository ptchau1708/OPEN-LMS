import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Đọc hiểu — Đợt 2 (docs/DOC_HIEU.md › Đợt 2), bài mẫu "Vòng đời của ếch" (văn bản thông tin, lớp 5A):
 *   HS — đoán nội dung qua tên bài → đọc đến đoạn 2, chọn ý chính (sai thì đọc lại, chọn lại) → đọc tiếp đến đoạn 4, tự viết ý chính
 *        → sơ đồ trình tự (ô sai đỏ, sửa ô sai) → em đoán có đúng không + tự đặt câu hỏi → làm câu hỏi
 *        → trang kết quả: luyện đọc to (bấm giờ) → tiếng/phút so chuẩn lớp 5, tự đánh giá, lưu, lịch sử.
 *        Bản dễ (bài đọc hai mức) + ghi âm đọc to bằng micro (micro giả của trình duyệt chạy thử).
 *   GV — theo dõi bài giao: bảng đọc to (nghe, đếm tiếng đọc sai → tiếng đúng/phút, nhận xét), ghi chép đọc (dự đoán, ý chính,
 *        sơ đồ, câu hỏi em tự đặt), bật bản dễ + hỗ trợ nghe cho nhóm cần hỗ trợ; hồ sơ học sinh: tốc độ đọc to;
 *        soạn bài: bản dễ, luyện đọc to, hướng dẫn đọc, sơ đồ ý; thử các bước đọc như HS; in bài đọc; nhắc thời gian quá gắt khi giao.
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

// Micro giả của Chromium (tiếng "bíp" đều) cho phần ghi âm đọc to.
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

const TITLE = 'Đọc hiểu: Vòng đời của ếch';
const STEPS = ['Ếch mẹ đẻ trứng dưới nước', 'Trứng nở thành nòng nọc', 'Nòng nọc mọc chân, đuôi ngắn lại', 'Ếch con nhảy lên bờ'];

async function scrollToDone(page: Page) {
  for (let i = 0; i < 14 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
}

test.describe('Đọc hiểu Đợt 2 — học sinh', () => {
  test('đoán → ý chính sau đoạn → sơ đồ trình tự → tự đặt câu hỏi → làm bài → luyện đọc to ở trang kết quả', async ({ page }) => {
    const w = watchErrors(page);
    await page.clock.install(); // đồng hồ chạy bình thường; tua nhanh khi em "đọc to"
    await learnerLogin(page, 'Minh Khang');
    await page.getByText(TITLE).first().click();
    await page.getByTestId('qp-start').click();
    // bài giao chọn "Đọc có hướng dẫn" cho cả lớp → khởi động từ ngữ trước (bỏ qua ở bài này)
    await page.getByTestId('warmup-skip').click();

    // 1. Trước khi đọc: đoán nội dung qua tên bài.
    const pred = page.getByTestId('predict-step');
    await expect(pred).toContainText('Vòng đời của ếch');
    await expect(page.getByTestId('predict-done')).toBeDisabled();
    await page.getByTestId('predict-input').fill('Bài nói về con ếch lớn lên thế nào');
    await shot(page, 'hs-dot2-doan');
    await page.getByTestId('predict-done').click();

    // 2. Đọc đến đoạn 2 thì dừng: chọn ý chính (sai → đọc lại, chọn lại).
    const gate = page.getByTestId('reading-gate');
    const psg = gate.getByTestId('passage-view');
    await expect(psg.locator('[data-block="2"]')).toBeVisible();
    await expect(psg.locator('[data-block="3"]')).toHaveCount(0);
    await expect(page.getByTestId('reading-done')).toHaveCount(0);
    const mi = page.getByTestId('mainidea');
    await expect(mi).toContainText('Đoạn 2 nói về điều gì?');
    await expect(mi.getByTestId('mainidea-opt')).toHaveCount(3);
    await mi.getByTestId('mainidea-opt').filter({ hasText: 'Nòng nọc mọc chân' }).click();
    await expect(mi).toContainText('Chưa đúng — em đọc lại đoạn 2');
    await expect(mi.getByTestId('mainidea-next')).toHaveCount(0);
    await mi.getByTestId('mainidea-opt').filter({ hasText: STEPS[0] }).click();
    await expect(mi).toContainText('Đúng rồi!');
    await shot(page, 'hs-dot2-y-chinh');
    await mi.getByTestId('mainidea-next').click();

    // 3. Đọc tiếp đến đoạn 4: em tự viết ý chính.
    await expect(psg.locator('[data-block="4"]')).toBeVisible();
    await expect(psg.locator('[data-block="5"]')).toHaveCount(0);
    await expect(page.getByTestId('mainidea')).toContainText('Đoạn 4 nói về điều gì? Em viết');
    await expect(page.getByTestId('mainidea-next')).toBeDisabled();
    await page.getByTestId('mainidea-text').fill('Nòng nọc mọc chân, đuôi ngắn lại');
    await page.getByTestId('mainidea-next').click();
    await expect(psg.locator('[data-block="5"]')).toBeVisible();
    await scrollToDone(page);
    await expect(page.getByTestId('reading-done')).toHaveText('Em đọc xong — tiếp tục');
    await page.getByTestId('reading-done').click();

    // 4. Sơ đồ trình tự: xếp sai hai ô đầu → ô sai đỏ → "Sửa ô sai" → xếp lại → đúng hết.
    const org = page.getByTestId('organizer');
    await expect(org).toContainText('Bài này viết theo kiểu Trình tự');
    await expect(org).toContainText('đầu tiên');
    for (const s of [STEPS[1], STEPS[0], STEPS[2], STEPS[3]]) await org.getByTestId('org-card').filter({ hasText: s }).click();
    await org.getByTestId('org-check').click();
    await expect(org).toContainText('Có ô chưa đúng');
    await expect(org.locator('.ae-org__slot.is-bad')).toHaveCount(2);
    await shot(page, 'hs-dot2-so-do-sai');
    await org.getByTestId('org-fix').click();
    await expect(org.getByTestId('org-card')).toHaveCount(2);
    await org.getByTestId('org-card').filter({ hasText: STEPS[0] }).click();
    await org.getByTestId('org-card').filter({ hasText: STEPS[1] }).click();
    await org.getByTestId('org-check').click();
    await expect(org).toContainText('Giỏi lắm! Sơ đồ đúng hết.');
    await shot(page, 'hs-dot2-so-do-dung');
    await org.getByTestId('org-done').click();

    // 5. Sau khi đọc: em đoán có đúng không + tự đặt câu hỏi.
    const after = page.getByTestId('after-step');
    await expect(after).toContainText('Bài nói về con ếch lớn lên thế nào');
    await expect(page.getByTestId('after-done')).toBeDisabled();
    await after.getByTestId('predict-check').filter({ hasText: 'Đúng như em đoán' }).click();
    await page.getByTestId('own-question').fill('Vì sao nòng nọc phải sống dưới nước?');
    await shot(page, 'hs-dot2-sau-khi-doc');
    await page.getByTestId('after-done').click();

    // 6. Làm 4 câu hỏi (bài đọc bên trái).
    await expect(page.getByRole('complementary', { name: 'Bài đọc' }).getByTestId('passage-view')).toBeVisible();
    for (const a of ['Nòng nọc', 'Vì nòng nọc thở bằng mang', 'Theo các giai đoạn lớn lên của ếch, cái trước cái sau']) {
      await page.getByRole('radio', { name: a }).click();
      await page.getByTestId('qp-next').click();
    }
    await page.getByRole('radio', { name: 'Vì ếch trưởng thành lại đẻ trứng, bắt đầu lại từ đầu' }).click();
    await page.getByTestId('qp-submit-open').click();
    await page.getByTestId('qp-submit').click();
    await expect(page.getByTestId('qp-score')).toContainText('10');

    // 7. Trang kết quả: luyện đọc to (không ghi âm, chỉ bấm giờ).
    const flu = page.getByTestId('qp-fluency');
    await expect(flu).toContainText('Luyện đọc to “Vòng đời của ếch”');
    await flu.getByTestId('qp-fluency-open').click();
    const panel = page.getByTestId('fluency-panel');
    await expect(panel).toContainText('tiếng');
    // bấm "Em đọc xong" quá sớm (chưa đọc hết bài) → không cho lưu, đọc lại
    await panel.getByTestId('flu-timer').click();
    await expect(panel.getByTestId('flu-time')).toContainText('Đang bấm giờ');
    await page.clock.fastForward(8_000);
    await panel.getByTestId('flu-stop').click();
    await expect(panel.getByTestId('flu-too-fast')).toContainText('nhanh quá, có thể em chưa đọc hết');
    await expect(panel.getByTestId('flu-send')).toHaveCount(0);
    await panel.getByTestId('flu-too-fast').getByRole('button', { name: 'Đọc lại' }).click();
    // đọc hết bài trong khoảng 1 phút 30 giây
    await panel.getByTestId('flu-timer').click();
    await page.clock.fastForward(90_000);
    await expect(panel.getByTestId('flu-time')).toContainText('1 phút 3');
    await panel.getByTestId('flu-stop').click();
    await expect(panel.getByTestId('flu-result')).toContainText('tiếng/phút');
    const rate = Number((await panel.getByTestId('flu-result').textContent())?.match(/(\d+) tiếng\/phút/)?.[1]);
    expect(rate).toBeGreaterThan(80);
    expect(rate).toBeLessThan(100);
    await expect(panel.getByTestId('rate-gauge')).toContainText('chuẩn lớp 5: 90–100 tiếng/phút');
    await panel.getByTestId('flu-self').first().click();
    await shot(page, 'hs-dot2-doc-to-ket-qua');
    await panel.getByTestId('flu-send').click();
    await expect(panel.getByTestId('flu-saved')).toContainText('Đã lưu lần đọc');
    await expect(panel.getByTestId('flu-history').locator('li')).toHaveCount(1);
    await panel.getByTestId('flu-again').click();
    await expect(panel.getByTestId('flu-timer')).toBeVisible();
    w.expectClean();
  });

  test.describe('ghi âm', () => {
    test.use({ permissions: ['microphone'] });

    test('bản dễ: đếm tiếng theo bản dễ; ghi âm đọc to → nghe lại → gửi thầy/cô; bỏ qua đoán vẫn đọc tiếp được', async ({ page }) => {
      const w = watchErrors(page);
      await page.clock.install();
      await learnerLogin(page, 'Minh Khang');
      await page.getByText(TITLE).first().click();
      await page.getByTestId('qp-start').click();
      await page.getByTestId('warmup-skip').click();
      await page.getByTestId('predict-skip').click();

      const psg = page.getByTestId('reading-gate').getByTestId('passage-view');
      await psg.getByTestId('rd-ver-simple').click();
      await expect(psg.getByTestId('rd-simple-note')).toContainText('bản dễ');
      await expect(psg).toContainText('Ếch sống được dưới nước và trên cạn.');
      // bản dễ giữ đủ 5 đoạn → vẫn dừng ở đoạn 2 nêu ý chính
      await expect(page.getByTestId('mainidea')).toContainText('Đoạn 2');
      await shot(page, 'hs-dot2-ban-de');

      await psg.getByTestId('rd-fluency').click();
      const panel = psg.getByTestId('fluency-panel');
      await expect(panel).toContainText('(bản dễ)');
      const words = Number((await panel.textContent())?.match(/\((\d+) tiếng\)/)?.[1]);
      expect(words).toBeGreaterThan(40);
      expect(words).toBeLessThan(110); // bản đầy đủ dài hơn nhiều
      await panel.getByTestId('flu-start').click();
      await expect(panel.getByTestId('flu-time')).toContainText('Đang ghi âm');
      await page.waitForTimeout(1500); // micro giả ghi thật 1,5 giây
      await page.clock.fastForward(60_000);
      await panel.getByTestId('flu-stop').click();
      await expect(panel.getByTestId('flu-result')).toContainText(`${words} tiếng`);
      await expect(panel.getByTestId('flu-listen')).toBeVisible();
      await expect(panel.getByTestId('flu-send')).toHaveText('Gửi thầy/cô');
      await shot(page, 'hs-dot2-ghi-am');
      await panel.getByTestId('flu-send').click();
      await expect(panel.getByTestId('flu-saved')).toBeVisible();
      await expect(panel.getByTestId('flu-history')).toContainText('Lần 1');

      // đổi về bản đầy đủ
      await psg.getByTestId('rd-ver-full').click();
      await expect(psg.getByTestId('rd-simple-note')).toHaveCount(0);
      await expect(psg).toContainText('Ếch là loài vật sống được cả dưới nước và trên cạn.');
      w.expectClean();
    });
  });
});

test.describe('Đọc hiểu Đợt 2 — thầy/cô', () => {
  test('theo dõi bài giao: đọc to (nghe, chấm tiếng đọc sai), ghi chép đọc, bật bản dễ cho nhóm; hồ sơ: tốc độ đọc to', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/giao-bai/goi/as-5a-ech');

    // Đọc to: Bảo Ngân 2 lần (78 → 95 tiếng/phút), Hồng Phúc 1 lần bản dễ.
    const flu = page.getByTestId('qp-fluency');
    await expect(flu).toContainText('chuẩn lớp 5: 90–100 tiếng/phút');
    const ngan = page.getByTestId('qp-fluency-table').locator('tr').filter({ has: page.locator('td:first-child > b').getByText('Bảo Ngân', { exact: true }) });
    await expect(ngan).toContainText('95');
    await expect(ngan).toContainText('Đạt chuẩn');
    await expect(ngan).toContainText('Chưa chấm');
    await expect(page.getByTestId('qp-fluency-table').locator('tr').filter({ has: page.locator('td:first-child > b').getByText('Thu Trang', { exact: true }) })).toContainText('Chưa đọc');
    // cách đọc của bài giao: cả lớp đọc có hướng dẫn, nhóm "Cần hỗ trợ đọc"
    await expect(page.getByTestId('rm-card')).toContainText('Đọc có hướng dẫn: 2 em');
    await expect(page.getByTestId('rm-card')).toContainText('Đọc có hỗ trợ: 2 em (Hồng Phúc, Thu Trang)');
    await ngan.getByTestId('qp-flu-open').click();
    const reads = flu.getByTestId('qp-flu-read');
    await expect(reads).toHaveCount(2);
    const r = reads.first();
    await expect(r).toContainText('Lần 2');
    await expect(r).toContainText('95 tiếng/phút');
    await expect(r).toContainText('em tự thấy');
    await r.getByTestId('qp-flu-errors').fill('5');
    await expect(r.getByTestId('qp-flu-correct')).toContainText('tiếng đọc đúng / phút');
    const correct = Number((await r.getByTestId('qp-flu-correct').textContent())?.match(/(\d+)/)?.[1]);
    await r.getByTestId('qp-flu-ngat').selectOption('3');
    await r.getByTestId('qp-flu-comment').fill('Em đọc rõ, ngắt nghỉ đúng chỗ.');
    await r.getByTestId('qp-flu-save').click();
    await expect(r.getByRole('status')).toHaveText('Đã lưu.');
    await expect(ngan).toContainText(`${correct} tiếng đúng/phút`);
    await shot(page, 'gv-dot2-doc-to');

    // Ghi chép đọc.
    const notes = page.getByTestId('qp-notes');
    await expect(notes).toContainText('2/4 em');
    await expect(notes.getByTestId('qp-notes-stop').first()).toContainText('1/2 em chọn đúng ngay lần đầu');
    await notes.getByTestId('qp-notes-stop').first().locator('summary').click();
    await expect(notes.getByTestId('qp-notes-stop').first()).toContainText('Hồng Phúc (“Nòng nọc mọc chân”)');
    await expect(notes.getByTestId('qp-notes-org')).toContainText('đúng hết lần đầu: 1 em');
    await expect(notes.getByTestId('qp-notes-questions')).toContainText('Vì sao nòng nọc phải sống dưới nước?');
    await expect(notes.getByTestId('qp-notes-questions')).toContainText('Ếch đẻ trứng ở đâu?');
    await shot(page, 'gv-dot2-ghi-chep');

    // Nhóm cần hỗ trợ: bật bản dễ + hỗ trợ nghe.
    const sup = page.getByTestId('qp-support');
    await expect(sup).toContainText('Hồng Phúc');
    await sup.getByTestId('qp-support-on').first().click();
    await expect(sup.getByTestId('qp-support-on').first()).toHaveText('Đã đặt “Đọc có hỗ trợ” cho 1 em');

    await spaGo(page, '/hoc-sinh/u-phuc5a3');
    await expect(page.getByTestId('support-readingMode')).toHaveValue('ho-tro');
    await spaGo(page, '/hoc-sinh/u-ngan5a2');
    await expect(page.getByTestId('profile-fluency')).toContainText('2 lần gần đây · từ 78 → 95 tiếng/phút');
    await shot(page, 'gv-dot2-ho-so');
    w.expectClean();
  });

  test('soạn bài: bản dễ, luyện đọc to, hướng dẫn đọc, sơ đồ ý; thử như HS; in bài đọc; nhắc thời gian khi giao', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/doc-hieu');
    const card = page.getByTestId('dh-card').filter({ hasText: 'Vòng đời của ếch' });
    await expect(card).toContainText('4 câu hỏi');

    // Soạn: các mục Đợt 2 mở sẵn khi đang dùng.
    await card.getByTestId('dh-edit').click();
    const simple = page.getByTestId('dh-d2-simple');
    await expect(simple).toContainText('đang dùng');
    await expect(page.getByTestId('dh-simple-check')).toContainText('Bản dễ: 5 đoạn');
    await expect(page.getByTestId('dh-simple-check')).not.toHaveClass(/tc-warn/);
    const easy = await page.getByTestId('dh-simple').inputValue();
    await page.getByTestId('dh-simple').fill(easy.split('\n').slice(0, 4).join('\n'));
    await expect(page.getByTestId('dh-simple-check')).toContainText('Nên giữ đúng 5 đoạn');
    await page.getByTestId('dh-simple').fill(easy);
    await expect(page.getByTestId('dh-fluency')).toBeChecked();
    await expect(page.getByTestId('dh-guide-predict')).toBeChecked();
    await expect(page.getByTestId('dh-guide-question')).toBeChecked();
    await expect(page.getByTestId('dh-stop')).toHaveCount(5);
    await expect(page.getByTestId('dh-stop-right')).toHaveCount(2);
    await expect(page.getByTestId('dh-stop-right').first()).toHaveValue(STEPS[0]);
    await expect(page.getByTestId('dh-org-kind')).toHaveValue('trinh-tu');
    await expect(page.getByTestId('dh-org-steps')).toHaveValue(STEPS.join('\n'));
    await page.getByTestId('dh-org-kind').selectOption('nguyen-nhan');
    await expect(page.getByTestId('dh-org-error')).toBeVisible();
    await page.getByTestId('dh-org-kind').selectOption('trinh-tu');
    await page.getByTestId('dh-org-steps').fill(STEPS.join('\n'));
    await expect(page.getByTestId('dh-org-error')).toHaveCount(0);
    await page.getByTestId('dh-d2-guide').scrollIntoViewIfNeeded();
    await shot(page, 'gv-dot2-soan');
    await page.getByTestId('dh-save').click();
    await expect(card).toBeVisible();

    // Xem như HS → thử các bước đọc (không lưu gì).
    await card.getByTestId('dh-view').click();
    await page.getByRole('group', { name: 'Chế độ xem' }).getByRole('button', { name: 'Thử các bước đọc như học sinh' }).click();
    await expect(page.getByTestId('predict-step')).toBeVisible();
    await page.getByTestId('predict-skip').click();
    await expect(page.getByTestId('mainidea')).toContainText('Đoạn 2');
    await shot(page, 'gv-dot2-thu-nhu-hs');
    await page.keyboard.press('Escape');

    // In bài đọc: bản dễ, kèm sơ đồ ý để điền.
    await spaGo(page, '/doc-hieu');
    await card.getByTestId('dh-print').click();
    const sheet = page.getByTestId('print-sheet');
    await expect(sheet).toContainText('Vòng đời của ếch');
    await expect(sheet).toContainText('Đoạn 2 nói về:');
    await expect(sheet).toContainText('Ếch là loài vật sống được cả dưới nước và trên cạn.');
    // (ô đánh dấu đổi theo địa chỉ trang — React Router cập nhật trong transition nên dùng click + chờ)
    await page.getByTestId('print-simple').click();
    await expect(page.getByTestId('print-simple')).toBeChecked();
    await expect(sheet).toContainText('bản dễ');
    await expect(sheet).toContainText('Ếch sống được dưới nước và trên cạn.');
    await page.getByTestId('print-org').click();
    await expect(page.getByTestId('print-org')).toBeChecked();
    await expect(sheet).toContainText('Sơ đồ ý — ');
    for (const s of STEPS) await expect(sheet).toContainText(`☐ ${s}`);
    await page.evaluate(() => { (window as unknown as { __printed: number }).__printed = 0; window.print = () => { (window as unknown as { __printed: number }).__printed++; }; });
    await page.getByTestId('print-go').click();
    expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);
    await shot(page, 'gv-dot2-in');

    // Giao bài: thời gian quá gắt so với độ dài bài đọc → nhắc, bấm để đặt đủ.
    await spaGo(page, '/doc-hieu');
    await page.getByLabel('Lớp', { exact: true }).selectOption('');
    await card.getByTestId('dh-assign').click();
    await page.getByTestId('qp-save-assign').click();
    await page.waitForURL(/\/giao-bai\/moi\?goi=/);
    await page.getByTestId('qp-minutes').fill('3');
    const warn = page.getByTestId('qp-time-warn');
    await expect(warn).toContainText('em đọc chậm cần khoảng');
    await shot(page, 'gv-dot2-nhac-thoi-gian');
    const need = Number((await warn.textContent())?.match(/cần khoảng (\d+) phút/)?.[1]);
    await warn.getByRole('button', { name: `Đặt ${need} phút` }).click();
    await expect(page.getByTestId('qp-minutes')).toHaveValue(String(need));
    await expect(warn).toHaveCount(0);
    w.expectClean();
  });
});
