import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Đọc hiểu — Đợt 3 (docs/DOC_HIEU.md › Đợt 3). Dữ liệu mẫu "Vòng đời của ếch" (as-5a-ech) có hai cặp đọc:
 * Bảo Ngân – Hồng Phúc, Minh Khang – Thu Trang; Ngân và Phúc đã chấm cho nhau một lần.
 *   HS — đọc to xong, bạn cùng cặp chấm (3 điều + lời nhắn) → lưu → nhắc đổi vai; lịch sử có lời bạn chấm.
 *   GV — theo dõi: thẻ cách đọc có các cặp, bảng đọc to có cột "Bạn chấm"; ghép lại theo tốc độ đọc; bỏ đọc theo cặp.
 *        Mẫu Excel đọc hiểu: tải về → tải lên → 1 bài đọc (bản dễ, bản vừa, sơ đồ ý, luyện đọc to) + 4 câu → lưu.
 *        Soạn bài: bản vừa, tải ảnh minh hoạ → in bản vừa kèm ảnh.
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

const ECH = 'Đọc hiểu: Vòng đời của ếch';
// Ảnh PNG 2×2 (đỏ) — đủ để trình duyệt vẽ lên canvas, thu nhỏ, đổi sang JPEG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');

test.describe('Đọc hiểu Đợt 3 — học sinh', () => {
  test('đọc theo cặp: đọc to xong, bạn chấm 3 điều + lời nhắn → lưu → nhắc đổi vai; lịch sử có lời bạn chấm', async ({ page }) => {
    const w = watchErrors(page);
    await page.clock.install();
    await learnerLogin(page, 'Minh Khang');
    await page.getByText(ECH).first().click();
    await page.getByTestId('qp-start').click();
    await page.getByTestId('warmup-skip').click();
    await page.getByTestId('predict-skip').click();

    const psg = page.getByTestId('reading-gate').getByTestId('passage-view');
    await psg.getByTestId('rd-fluency').click();
    const panel = psg.getByTestId('fluency-panel');
    await expect(panel.getByTestId('flu-partners')).toContainText('Thu Trang');
    await panel.getByTestId('flu-timer').click();
    await page.clock.fastForward(90_000);
    await panel.getByTestId('flu-stop').click();
    await expect(panel.getByTestId('flu-result')).toContainText('tiếng/phút');

    // chỉ một bạn cùng cặp → chọn sẵn bạn đó
    const peer = panel.getByTestId('flu-peer');
    await expect(peer.getByTestId('flu-peer-who')).toHaveText('Thu Trang');
    await expect(peer.getByTestId('flu-peer-who')).toHaveAttribute('aria-pressed', 'true');
    await peer.getByTestId('flu-peer-to').filter({ hasText: 'Tốt' }).click();
    await peer.getByTestId('flu-peer-dung').filter({ hasText: 'Khá' }).click();
    await peer.getByTestId('flu-peer-ngat').filter({ hasText: 'Cần cố gắng' }).click();
    await expect(peer.getByTestId('flu-peer-ngat').filter({ hasText: 'Cần cố gắng' })).toHaveAttribute('aria-pressed', 'true');
    await peer.getByTestId('flu-peer-note').fill('Bạn đọc to, rõ. Chỗ dấu phẩy bạn nghỉ hơi nhé.');
    await shot(page, 'hs-dot3-ban-cham');
    await panel.getByTestId('flu-send').click();
    await expect(panel.getByTestId('flu-saved')).toBeVisible();
    await expect(panel.getByTestId('flu-swap')).toContainText('cảm ơn bạn Thu Trang');
    await expect(panel.getByTestId('flu-swap')).toContainText('Đổi vai');
    await expect(panel.getByTestId('flu-history').getByTestId('flu-peer-got')).toContainText('bạn Thu Trang chấm');
    await expect(panel.getByTestId('flu-history').getByTestId('flu-peer-got')).toContainText('Chỗ dấu phẩy bạn nghỉ hơi nhé.');
    w.expectClean();
  });
});

test.describe('Đọc hiểu Đợt 3 — thầy/cô', () => {
  test('theo dõi: các cặp đọc, cột "Bạn chấm"; ghép lại theo tốc độ đọc; bỏ đọc theo cặp', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/giao-bai/goi/as-5a-ech');
    const card = page.getByTestId('rm-card');
    await expect(card.getByTestId('rm-card-partners')).toContainText('Bảo Ngân – Hồng Phúc');
    await expect(card.getByTestId('rm-card-partners')).toContainText('Minh Khang – Thu Trang');

    const ngan = page.getByTestId('qp-fluency-table').locator('tr').filter({ has: page.locator('td:first-child > b').getByText('Bảo Ngân', { exact: true }) });
    await expect(ngan.getByTestId('qp-flu-peer')).toContainText('Hồng Phúc');
    await ngan.getByTestId('qp-flu-open').click();
    await expect(page.getByTestId('qp-flu-read-peer').first()).toContainText('Hồng Phúc');

    await card.getByTestId('rm-open').click();
    const dlg = page.getByRole('dialog');
    const pr = dlg.getByTestId('rm-partners');
    await expect(pr.getByTestId('rm-partners-on')).toBeChecked();
    await expect(pr.getByTestId('rm-pair')).toHaveCount(2);
    await expect(pr.getByTestId('rm-pair-rate')).toBeEnabled(); // đã có em luyện đọc to trong bài
    await pr.getByTestId('rm-pair-order').click();
    await expect(pr.getByTestId('rm-pair')).toHaveCount(2);
    // bỏ một em khỏi cặp 2 → cặp chưa đủ, em đó "chưa ghép"
    await pr.getByTestId('rm-pair').nth(1).getByTestId('rm-pair-drop').first().click();
    await expect(pr.getByTestId('rm-pair-free')).toContainText('tự đọc một mình');
    await pr.getByTestId('rm-pair-rate').click();
    await expect(pr.getByTestId('rm-pair')).toHaveCount(2);
    await expect(pr.getByTestId('rm-pair-free')).toHaveCount(0);
    await shot(page, 'gv-dot3-doc-theo-cap');
    await dlg.getByTestId('rm-save').click();
    await expect(dlg).toHaveCount(0);
    await expect(card.getByTestId('rm-card-partners')).toContainText('Đọc theo cặp');

    await card.getByTestId('rm-open').click();
    await page.getByRole('dialog').getByTestId('rm-partners-on').uncheck();
    await page.getByRole('dialog').getByTestId('rm-save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(card.getByTestId('rm-card-partners')).toHaveCount(0);
    w.expectClean();
  });

  test('mẫu Excel đọc hiểu: tải về → tải lên → bài đọc ba mức + sơ đồ ý + 4 câu → lưu', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/doc-hieu');
    await page.getByTestId('dh-upload').click();
    const dl = page.waitForEvent('download');
    await page.getByTestId('qb-template-dochieu-xlsx').click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe('mau-doc-hieu-excel.xlsx');
    await page.getByTestId('qb-file').setInputFiles({ name: 'doc-hieu.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: readFileSync(await file.path()) });
    await expect(page.getByTestId('qb-passage')).toHaveCount(1);
    await expect(page.getByTestId('qb-passage')).toContainText('Buổi sáng ở chợ quê');
    await expect(page.getByTestId('qb-passage-extras')).toContainText('bản dễ · bản vừa · sơ đồ ý (trình tự) · luyện đọc to');
    await expect(page.getByTestId('qb-row')).toHaveCount(4);
    await shot(page, 'gv-dot3-nhap-excel');
    await page.getByTestId('qb-save').click();
    await expect(page.getByText('Đã lưu bài đọc')).toHaveCount(1);
    await page.getByTestId('qb-done').click();

    // Bài đọc lớp 4 → xem "Mọi lớp"; mở soạn: bản dễ, bản vừa đều 4 đoạn như bản đầy đủ
    await page.getByLabel('Lớp', { exact: true }).selectOption('');
    const card = page.getByTestId('dh-card').filter({ hasText: 'Buổi sáng ở chợ quê' });
    await expect(card).toContainText('4 câu hỏi');
    await card.getByTestId('dh-edit').click();
    await expect(page.getByTestId('dh-simple-check')).toContainText('Bản dễ: 4 đoạn');
    await expect(page.getByTestId('dh-mid-check')).toContainText('Bản vừa: 4 đoạn');
    await expect(page.getByTestId('dh-org-kind')).toHaveValue('trinh-tu');
    await expect(page.getByTestId('dh-fluency')).toBeChecked();
    w.expectClean();
  });

  test('soạn bài: bản vừa, tải ảnh minh hoạ → in bản vừa kèm ảnh', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/doc-hieu');
    const card = page.getByTestId('dh-card').filter({ hasText: 'Vòng đời của ếch' });
    await card.getByTestId('dh-edit').click();

    // bản vừa: viết lệch số đoạn → nhắc; viết đủ 5 đoạn → hết nhắc
    const full = (await page.getByTestId('dh-body').inputValue()).split('\n').filter((l) => l.trim());
    expect(full).toHaveLength(5);
    await page.getByTestId('dh-mid').fill(full.slice(0, 3).join('\n'));
    await expect(page.getByTestId('dh-mid-check')).toContainText('Nên giữ đúng 5 đoạn');
    const mid = full.map((l) => l.split(/[.!?]/)[0]!.trim() + '.');
    await page.getByTestId('dh-mid').fill(mid.join('\n'));
    await expect(page.getByTestId('dh-mid-check')).toContainText('Bản vừa: 5 đoạn');

    // ảnh minh hoạ (mục đóng sẵn khi bài chưa có ảnh): link http bị nhắc; tải ảnh trong máy lên
    await page.getByTestId('dh-d2-image').locator('summary').click();
    await page.getByTestId('dh-image-url').fill('http://example.com/a.png');
    await expect(page.getByTestId('dh-d2-image')).toContainText('https://');
    await page.getByTestId('dh-image-url').fill('');
    await page.getByTestId('dh-image-file').setInputFiles({ name: 'ech.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByTestId('dh-image-preview')).toBeVisible();
    await shot(page, 'gv-dot3-soan-anh');
    await page.getByTestId('dh-save').click();
    await expect(card).toBeVisible();

    await card.getByTestId('dh-print').click();
    const sheet = page.getByTestId('print-sheet');
    await expect(sheet.getByTestId('print-image')).toBeVisible();
    await page.getByTestId('print-mid').click();
    await expect(page.getByTestId('print-mid')).toBeChecked();
    await expect(sheet).toContainText('bản vừa');
    await expect(sheet).toContainText(mid[0]!);
    await page.getByTestId('print-img').click();
    await expect(page.getByTestId('print-img')).not.toBeChecked();
    await expect(sheet.getByTestId('print-image')).toHaveCount(0);
    w.expectClean();
  });
});
