import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/** Câu trả lời viết: gửi ảnh bài viết tay, nói thay gõ (docs/GOI_CAU_HOI.md). Máy nghe giả: đọc câu đã hẹn trước. */
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); } };
const mic = (page: Page, says: string[], error = '') => page.addInitScript(([list, err]) => {
  const q = [...list];
  class Rec {
    lang = ''; continuous = false; interimResults = false; maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null;
    start() {
      setTimeout(() => {
        if (err) { this.onerror?.({ error: err }); this.onend?.(); return; }
        const t = q.shift();
        if (!t) return; // hết câu: còn nghe tới khi em bấm dừng
        this.onresult?.({ results: [[{ transcript: t }]] });
        setTimeout(() => this.onend?.(), 60);
      }, 60);
    }
    stop() { setTimeout(() => this.onend?.(), 20); }
    abort() { /* im */ }
  }
  Object.assign(window, { SpeechRecognition: Rec, webkitSpeechRecognition: Rec });
}, [says, error] as const);
const photo = async (page: Page, name: string) => {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 2400; c.height = 3200;
    const x = c.getContext('2d')!; x.fillStyle = '#fffdf5'; x.fillRect(0, 0, 2400, 3200); x.fillStyle = '#1d4ed8'; x.font = '120px serif';
    for (let i = 0; i < 12; i++) x.fillText('Em viết bài ở vở của em.', 200, 400 + i * 220);
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  });
  return { name, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
};
/** Mở gói đọc hiểu mẫu, tới câu 6 (trả lời viết). */
const toQ6 = async (page: Page) => {
  await learnerLogin(page, 'Minh Khang');
  await page.getByText('Đọc hiểu: Mùa gặt ở quê em').first().click();
  await page.getByTestId('qp-start').click();
  await page.getByTestId('warmup-skip').click();
  for (let i = 0; i < 12 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
  await page.getByTestId('reading-done').click();
  await page.getByLabel('Câu 6, chưa làm').click();
  await expect(page.getByTestId('or-input')).toBeVisible();
};

test('học sinh: nói thay gõ, gửi ảnh, bỏ ảnh, nộp bài chỉ có ảnh, xem lại', async ({ page }) => {
  const w = watchErrors(page);
  await mic(page, ['bà dạy em quý hạt gạo dấu chấm', 'em sẽ ăn hết cơm']);
  await toQ6(page);
  await shot(page, 'tl-1-cau-viet');
  await page.getByTestId('dictate').click();
  await expect(page.getByTestId('or-input')).toHaveValue(/^Bà dạy em quý hạt gạo\. Em sẽ ăn hết cơm/);
  await page.getByTestId('dictate').click(); // dừng
  await expect(page.getByTestId('dictate')).toHaveAttribute('aria-pressed', 'false');
  // Xoá chữ, gửi ảnh: chỉ có ảnh vẫn tính là đã làm.
  await page.getByTestId('or-input').fill('');
  await expect(page.getByLabel('Câu 6, chưa làm')).toBeVisible();
  await page.getByTestId('or-photo-file').setInputFiles([await photo(page, 'trang1.jpg'), await photo(page, 'trang2.jpg')]);
  const pics = page.getByTestId('answer-photos').locator('img');
  await expect(pics).toHaveCount(2);
  await expect(page.getByLabel('Câu 6, đã làm')).toBeVisible();
  await page.getByTestId('or-photo-file').setInputFiles([await photo(page, 'trang3.jpg'), await photo(page, 'trang4.jpg')]);
  await expect(pics).toHaveCount(3);
  await expect(page.getByText('tối đa 3 ảnh')).toBeVisible();
  await expect(page.getByTestId('or-photo-pick')).toBeDisabled();
  await page.getByTestId('answer-photos').getByRole('button', { name: /Bỏ ảnh/ }).first().click();
  await expect(pics).toHaveCount(2);
  await shot(page, 'tl-2-co-anh');
  await page.reload();
  await page.getByLabel('Câu 6, đã làm').click();
  await expect(pics).toHaveCount(2); // tải lại trang không mất ảnh
  await page.getByTestId('qp-submit-open').click();
  await page.getByTestId('qp-submit').click();
  await expect(page.getByTestId('qp-pending')).toContainText('Chờ thầy/cô chấm 1');
  await page.getByTestId('qp-review').getByRole('button', { name: /^Câu 6/ }).click();
  await expect(page.getByTestId('answer-photos').locator('img')).toHaveCount(2);
  await shot(page, 'tl-3-xem-lai');
  w.expectClean();
});

test('học sinh: máy chưa cho dùng micrô thì báo cách làm, vẫn gõ được', async ({ page }) => {
  await mic(page, [], 'not-allowed');
  await toQ6(page);
  await page.getByTestId('dictate').click();
  await expect(page.getByTestId('dictate-note')).toContainText('cho phép micrô');
  await page.setViewportSize({ width: 390, height: 844 }); // điện thoại: hàng nút không làm trang tràn ngang
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('or-input').fill('Em gõ được.');
  await expect(page.getByLabel('Câu 6, đã làm')).toBeVisible();
});

test('thầy/cô: chấm câu em gửi bằng ảnh, thấy ghi chú có đoạn nói thay gõ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai/goi/as-5a-dochieu');
  await expect(page.getByTestId('qp-waiting')).toContainText('Chờ chấm 2 em');
  const px = await photo(page, 'x.jpg');
  await page.evaluate((b64) => {
    const k = Object.keys(localStorage).find((x) => localStorage.getItem(x)!.includes('"as-5a-dochieu"') && localStorage.getItem(x)!.includes('dh-tv5-lua-6') && localStorage.getItem(x)!.includes('u-phuc5a3'))!;
    const list = JSON.parse(localStorage.getItem(k)!) as { studentId?: string; userId?: string; assignmentId: string; answers: Record<string, { response?: unknown }> }[];
    const a = list.find((x) => x.assignmentId === 'as-5a-dochieu' && (x.studentId ?? x.userId) === 'u-phuc5a3')!;
    a.answers['dh-tv5-lua-6'] = { ...a.answers['dh-tv5-lua-6'], response: { text: '', photos: [`data:image/jpeg;base64,${b64}`], voice: true } };
    localStorage.setItem(k, JSON.stringify(list));
  }, px.buffer.toString('base64'));
  await page.reload();
  const row = page.getByTestId('qp-progress').locator('tr').filter({ hasText: 'Hồng Phúc' });
  await row.getByTestId('qp-view').click();
  const dlg = page.getByRole('dialog', { name: /Bài làm của Hồng Phúc/ });
  await expect(dlg.getByTestId('answer-photos').locator('img')).toHaveCount(1);
  await expect(dlg).toContainText('Có đoạn nói thay gõ');
  await dlg.getByTestId('qp-grade').scrollIntoViewIfNeeded();
  await shot(page, 'tl-4-gv-cham');
  await dlg.getByTestId('qp-step').filter({ hasText: '½' }).click();
  await dlg.getByTestId('qp-grade-save').click();
  await expect(dlg.getByTestId('qp-review-sum')).not.toContainText('chờ chấm');
  w.expectClean();
});
