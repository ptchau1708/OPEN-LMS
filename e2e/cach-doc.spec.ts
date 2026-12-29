import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Cách cho em đọc (docs/DOC_HIEU.md › Cách đọc) — dữ liệu mẫu:
 *   "Vòng đời của ếch" (as-5a-ech): cả lớp "Đọc có hướng dẫn"; nhóm "Cần hỗ trợ đọc" (Hồng Phúc, Thu Trang) "Đọc có hỗ trợ".
 *   "Mùa gặt ở quê em" (as-5a-dochieu): theo bài đọc; Bảo Ngân ở nhóm "Đọc độc lập".
 *   HS — đọc có hỗ trợ: khởi động, không đoán, bản dễ trước, dễ đọc, nghe và dò theo, đọc từng đoạn, ý chính, sơ đồ, có gợi ý;
 *        đọc độc lập: không khởi động, không nghe, không bản dễ, không đọc to, không gợi ý.
 *   GV — giao bài: cả lớp một cách + nhóm riêng; Theo dõi › Đổi cách đọc (tùy chỉnh); hồ sơ em: cách đọc mặc định;
 *        xem như HS theo từng cách đọc.
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

/** Giọng đọc giả (trình duyệt chạy thử không có giọng tiếng Việt). */
async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const voice = { lang: 'vi-VN', name: 'Thử', default: true, localService: true, voiceURI: 'thu-vi' };
    let timer: number | undefined;
    const synth = {
      getVoices: () => [voice],
      speak(u: { onend?: (() => void) | null }) { window.clearTimeout(timer); timer = window.setTimeout(() => u.onend?.(), 400); },
      cancel() { window.clearTimeout(timer); }, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {},
      speaking: false, pending: false, paused: false,
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
      text: string; lang = ''; voice: unknown = null; rate = 1; onend: (() => void) | null = null;
      constructor(t: string) { this.text = t; }
    };
  });
}

const ECH = 'Đọc hiểu: Vòng đời của ếch';
const STEPS = ['Ếch mẹ đẻ trứng dưới nước', 'Trứng nở thành nòng nọc', 'Nòng nọc mọc chân, đuôi ngắn lại', 'Ếch con nhảy lên bờ'];

test.describe('Cách đọc — học sinh', () => {
  test('đọc có hỗ trợ (nhóm riêng): khởi động, bản dễ trước, dễ đọc, nghe và dò theo, đọc từng đoạn, ý chính, sơ đồ, có gợi ý', async ({ page }) => {
    const w = watchErrors(page);
    await fakeVoice(page);
    await learnerLogin(page, 'Thu Trang');
    await page.getByText(ECH).first().click();
    await page.getByTestId('qp-start').click();

    // khởi động từ ngữ (bài không bật, nhưng cách đọc có hỗ trợ có), không có bước đoán
    await expect(page.getByTestId('warmup')).toBeVisible();
    await page.getByTestId('warmup-skip').click();
    await expect(page.getByTestId('predict-step')).toHaveCount(0);

    const psg = page.getByTestId('reading-gate').getByTestId('passage-view');
    await expect(psg).toHaveAttribute('data-easy', 'true');
    await expect(psg.getByTestId('rd-simple-note')).toBeVisible();
    await expect(psg).toContainText('Ếch sống được dưới nước và trên cạn.');
    await expect(psg.getByTestId('rd-assist-tip')).toBeVisible();
    await expect(psg.getByTestId('rd-rate')).toHaveValue('vua');
    await expect(page.getByTestId('rd-paged')).toHaveAttribute('aria-pressed', 'true');
    // đọc từng đoạn: đoạn 1 → đọc tiếp → đoạn 2 → ý chính
    await expect(psg.locator('[data-block="1"]')).toBeVisible();
    await expect(psg.locator('[data-block="2"]')).toHaveCount(0);
    await shot(page, 'hs-cach-doc-ho-tro');
    await page.getByTestId('read-next-block').click();
    await expect(psg.locator('[data-block="2"]')).toBeVisible();
    await page.getByTestId('mainidea-opt').filter({ hasText: STEPS[0] }).click();
    await page.getByTestId('mainidea-next').click();
    await expect(psg.locator('[data-block="3"]')).toBeVisible();
    await expect(psg.locator('[data-block="4"]')).toHaveCount(0);
    await page.getByTestId('read-next-block').click();
    await page.getByTestId('mainidea-text').fill('Nòng nọc mọc chân, đuôi ngắn dần');
    await page.getByTestId('mainidea-next').click();
    await expect(psg.locator('[data-block="5"]')).toBeVisible();
    for (let i = 0; i < 14 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
    await page.getByTestId('reading-done').click();

    // sơ đồ ý; không có bước "sau khi đọc" (cách đọc có hỗ trợ không bắt tự đặt câu hỏi)
    const org = page.getByTestId('organizer');
    for (const s of STEPS) await org.getByTestId('org-card').filter({ hasText: s }).click();
    await org.getByTestId('org-check').click();
    await org.getByTestId('org-done').click();
    await expect(page.getByTestId('after-step')).toHaveCount(0);

    // câu hỏi: có gợi ý + chỉ đoạn có câu trả lời
    await page.getByTestId('qp-hint').click();
    await expect(page.getByTestId('qp-evidence')).toContainText('Câu trả lời ở đoạn 3');
    w.expectClean();
  });

  test('đọc độc lập (như kiểm tra): không khởi động, không nghe máy đọc, không bản dễ, không đọc to, không gợi ý', async ({ page }) => {
    const w = watchErrors(page);
    await fakeVoice(page);
    await learnerLogin(page, 'Bảo Ngân');
    await page.getByText('Đọc hiểu: Mùa gặt ở quê em').first().click();
    await page.getByTestId('qp-start').click();
    const psg = page.getByTestId('reading-gate').getByTestId('passage-view');
    await expect(psg).toBeVisible();
    await expect(page.getByTestId('warmup')).toHaveCount(0);
    await expect(psg.getByTestId('rd-listen')).toHaveCount(0);
    await expect(psg.getByTestId('rd-ver-simple')).toHaveCount(0);
    await expect(psg.getByTestId('rd-fluency')).toHaveCount(0);
    await expect(psg.getByRole('button', { name: /^Nghe đoạn/ })).toHaveCount(0);
    // vẫn xem được nghĩa từ khó (như chú thích trong đề)
    await psg.getByTestId('gloss-term').filter({ hasText: 'canh tư' }).click();
    await expect(psg.getByTestId('gloss-card')).toContainText('khoảng thời gian từ 1 đến 3 giờ sáng');
    await shot(page, 'hs-cach-doc-doc-lap');
    for (let i = 0; i < 14 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
    await page.getByTestId('reading-done').click();
    await expect(page.getByRole('region', { name: 'Câu 1' })).toBeVisible();
    await expect(page.getByTestId('qp-hint')).toHaveCount(0);
    w.expectClean();
  });
});

test.describe('Cách đọc — thầy/cô', () => {
  test('giao bài: cả lớp đọc độc lập + nhóm riêng đọc có hỗ trợ; Theo dõi › đổi sang tùy chỉnh; hồ sơ em: cách đọc mặc định', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/giao-bai/moi');
    await page.getByTestId('assign-kind-qpack').click();
    await page.getByTestId('assign-target').filter({ hasText: 'Vòng đời của ếch' }).click();
    const ed = page.getByTestId('assign-reading');
    await expect(ed.getByTestId('rm-summary')).toContainText('Theo bài đọc: 4 em');
    await ed.getByTestId('rm-mode-doc-lap').click();
    await expect(ed.getByTestId('rm-mode-doc-lap')).toHaveAttribute('aria-checked', 'true');
    await expect(ed.getByTestId('rm-parts').first()).toContainText('– Gợi ý + chỉ đoạn có câu trả lời');
    await ed.getByTestId('rm-group-add').click();
    const g = ed.getByTestId('rm-group');
    await g.getByTestId('rm-group-name').fill('Nhóm nghe đọc');
    await expect(g.getByTestId('rm-group-mode')).toHaveValue('ho-tro');
    await g.getByTestId('rm-group-student').filter({ hasText: 'Minh Khang' }).click();
    await expect(ed.getByTestId('rm-summary')).toContainText('Đọc độc lập (như kiểm tra): 3 em');
    await expect(ed.getByTestId('rm-summary')).toContainText('Đọc có hỗ trợ: 1 em (Minh Khang)');
    // thêm nhóm thứ hai: em đã ở nhóm trước thì không chọn được
    await ed.getByTestId('rm-group-add').click();
    await expect(ed.getByTestId('rm-group').nth(1).getByTestId('rm-group-student').filter({ hasText: 'Minh Khang' })).toBeDisabled();
    await ed.getByTestId('rm-group').nth(1).getByTestId('rm-group-del').click();
    await shot(page, 'gv-cach-doc-giao-bai');
    await page.getByTestId('assign-go').click();
    await expect(page.getByText(/Đã giao “Đọc hiểu: Vòng đời của ếch”/)).toBeVisible();
    await expect(page.getByTestId('assign-reading-error')).toHaveCount(0);

    // Theo dõi bài vừa giao: thẻ cách đọc → đổi cả lớp sang tùy chỉnh
    await page.getByTestId('assign-see').click();
    await page.getByTestId('given-row').filter({ hasText: 'Đọc hiểu: Vòng đời của ếch' }).first().getByTestId('given-open').click();
    const card = page.getByTestId('rm-card');
    await expect(card).toContainText('Đọc có hỗ trợ: 1 em (Minh Khang)');
    await expect(card).toContainText('Nhóm nghe đọc');
    await card.getByTestId('rm-open').click();
    const dlg = page.getByRole('dialog');
    // tùy chỉnh bắt đầu từ cách đang chọn (đọc độc lập), bật thêm từng phần
    await dlg.getByTestId('rm-mode-tuy-chinh').click();
    await expect(dlg.getByTestId('rm-flag-hints')).not.toBeChecked();
    await dlg.getByTestId('rm-flag-predict').check();
    await dlg.getByTestId('rm-flag-stops').check();
    await dlg.getByTestId('rm-flag-paged').check();
    await dlg.getByTestId('rm-simple').selectOption('first');
    await expect(dlg.getByTestId('rm-summary')).toContainText('Tùy chỉnh:');
    await shot(page, 'gv-cach-doc-tuy-chinh');
    await dlg.getByTestId('rm-save').click();
    await expect(dlg).toHaveCount(0);
    await expect(card).toContainText('Tùy chỉnh: đoán trước khi đọc, dừng nêu ý chính, đọc từng đoạn, bản dễ trước: 3 em');
    await expect(card.getByTestId('rm-summary').locator('li').first()).not.toContainText('nghe');

    // hồ sơ em: cách đọc mặc định → bài "Vòng đời của ếch" (giữ cách đọc riêng) theo hồ sơ em
    await spaGo(page, '/hoc-sinh/u-khang5a1');
    await page.getByTestId('support-readingMode').selectOption('doc-lap');
    await expect(page.getByTestId('profile-reading-support').getByRole('status')).toContainText('cách đọc mặc định — Đọc độc lập (như kiểm tra)');
    await shot(page, 'gv-cach-doc-ho-so');
    await spaGo(page, '/giao-bai/goi/as-5a-ech');
    await expect(page.getByTestId('rm-card')).toContainText('Đọc độc lập (như kiểm tra): 1 em (Minh Khang)');
    w.expectClean();
  });

  test('xem như HS theo từng cách đọc', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/doc-hieu');
    await page.getByTestId('dh-card').filter({ hasText: 'Vòng đời của ếch' }).getByTestId('dh-view').click();
    const psgBox = page.locator('.dh-preview__psg');
    await expect(psgBox.getByTestId('rd-ver-simple')).toBeVisible();
    await page.getByTestId('dh-try-mode').selectOption('doc-lap');
    await expect(psgBox.getByTestId('rd-ver-simple')).toHaveCount(0);
    await expect(psgBox.getByTestId('rd-fluency')).toHaveCount(0);
    await page.getByRole('group', { name: 'Chế độ xem' }).getByRole('button', { name: 'Thử các bước đọc như học sinh' }).click();
    await expect(page.getByTestId('predict-step')).toHaveCount(0);
    await expect(psgBox.getByTestId('reading-gate')).toBeVisible();
    await expect(page.getByTestId('mainidea')).toHaveCount(0);
    await page.getByTestId('dh-try-mode').selectOption('ho-tro');
    await expect(page.getByTestId('warmup')).toBeVisible();
    await page.getByTestId('warmup-skip').click();
    await expect(page.getByTestId('rd-paged')).toHaveAttribute('aria-pressed', 'true');
    await expect(psgBox.getByTestId('rd-simple-note')).toBeVisible();
    await shot(page, 'gv-cach-doc-thu');
    w.expectClean();
  });
});
