import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Hỗ trợ đọc (docs/DOC_HIEU.md › Hỗ trợ đọc):
 *   HS — khởi động từ ngữ, "Em cần biết", chạm từ khó xem nghĩa, nghe và dò theo từng câu (tạm dừng, tốc độ), dễ đọc, thước đọc,
 *        "Câu trả lời ở đoạn N" khi bài cho xem gợi ý, xem lại có đoạn văn + câu trích, "Sửa các câu chưa đúng".
 *   GV — soạn bài đọc: Em cần biết, khởi động, bằng chứng, kĩ năng đọc từng câu; theo dõi bài giao theo kĩ năng đọc;
 *        hồ sơ học sinh: kĩ năng đọc + bật hỗ trợ nghe / dễ đọc.
 */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

/** Giọng đọc giả (trình duyệt chạy thử không có giọng tiếng Việt): mỗi câu "đọc" 400 ms rồi báo xong. */
async function fakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { __spoken: string[] }).__spoken = spoken;
    let timer: number | undefined;
    const voice = { lang: 'vi-VN', name: 'Thử', default: true, localService: true, voiceURI: 'thu-vi' };
    const synth = {
      getVoices: () => [voice],
      speak(u: { text: string; onend?: (() => void) | null }) {
        spoken.push(u.text);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => u.onend?.(), 400);
      },
      cancel() { window.clearTimeout(timer); },
      pause() {}, resume() {},
      addEventListener() {}, removeEventListener() {},
      speaking: false, pending: false, paused: false,
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance = class {
      text: string; lang = ''; voice: unknown = null; rate = 1; onend: (() => void) | null = null;
      constructor(t: string) { this.text = t; }
    };
  });
}

const reading = (page: Page) => page.getByTestId('passage-view').locator('.ae-rd-s.is-reading');

test.describe('Hỗ trợ đọc — học sinh', () => {
  test('khởi động từ ngữ → Em cần biết, từ khó, nghe và dò theo, dễ đọc, thước đọc → chỉ đoạn → xem lại có câu trích → sửa câu chưa đúng', async ({ page }) => {
    const w = watchErrors(page);
    await fakeVoice(page);
    await learnerLogin(page, 'Minh Khang');
    await page.getByText('Đọc hiểu: Mùa gặt ở quê em').first().click();
    await page.getByTestId('qp-start').click();

    // 1. Khởi động: nối từ khó với nghĩa (sai thì báo, đúng thì khoá cặp).
    const warm = page.getByTestId('warmup');
    await expect(warm).toBeVisible();
    await expect(warm.getByTestId('warmup-word')).toHaveCount(4);
    await shot(page, 'hs-ho-tro-khoi-dong');
    const pair = async (word: string, meaning: string) => {
      await warm.getByTestId('warmup-word').filter({ hasText: word }).click();
      await warm.getByTestId('warmup-meaning').filter({ hasText: meaning }).click();
    };
    await pair('liềm', 'khoảng thời gian từ 1 đến 3 giờ sáng');
    await expect(warm).toContainText('Chưa đúng');
    await pair('liềm', 'dụng cụ có lưỡi cong');
    await expect(warm).toContainText('Đúng rồi');
    await expect(warm.getByTestId('warmup-word').filter({ hasText: 'liềm' })).toBeDisabled();
    await pair('canh tư', 'khoảng thời gian từ 1 đến 3 giờ sáng');
    await pair('trĩu hạt', 'nhiều hạt, nặng làm bông lúa');
    await pair('xoèn xoẹt', 'tiếng liềm cắt lúa');
    await expect(warm).toContainText('Giỏi lắm');
    await shot(page, 'hs-ho-tro-khoi-dong-xong');
    await page.getByTestId('warmup-done').click();

    // 2. Bài đọc: Em cần biết + chạm từ khó.
    const psg = page.getByTestId('reading-gate').getByTestId('passage-view');
    await expect(psg.getByTestId('passage-background')).toContainText('Gặt lúa là cắt những bông lúa đã chín vàng');
    await psg.getByTestId('gloss-term').filter({ hasText: 'canh tư' }).click();
    await expect(psg.getByTestId('gloss-card')).toContainText('khoảng thời gian từ 1 đến 3 giờ sáng');
    await shot(page, 'hs-ho-tro-tu-kho');
    await psg.getByRole('button', { name: 'Đóng giải nghĩa' }).click();
    await expect(psg.getByTestId('gloss-card')).toHaveCount(0);

    // 3. Nghe và dò theo: câu đang đọc sáng màu, tự sang câu sau; tạm dừng / đọc tiếp; đổi tốc độ.
    await psg.getByTestId('rd-listen').click();
    await expect(reading(page)).toHaveAttribute('data-s', '0');
    await expect(reading(page)).toContainText('Tháng mười, lúa chín rộ.');
    // tự sang câu sau khi đọc xong câu trước
    await expect.poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.slice(0, 2)), { timeout: 4000 })
      .toEqual(['Tháng mười, lúa chín rộ.', 'Cánh đồng trải rộng như một tấm thảm vàng khổng lồ, những bông lúa óng ả trĩu hạt, ngả đầu vào nhau mỗi khi gió thổi.']);
    await expect(reading(page)).not.toHaveAttribute('data-s', '0');
    await shot(page, 'hs-ho-tro-nghe-do-theo');
    await psg.getByTestId('rd-pause').click();
    await expect(psg.getByTestId('rd-resume')).toBeVisible();
    await psg.getByTestId('rd-rate').selectOption('cham');
    await psg.getByTestId('rd-resume').click();
    await expect(psg.getByTestId('rd-pause')).toBeVisible();
    await psg.getByTestId('rd-stop').click();
    await expect(reading(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.length)).toBeGreaterThanOrEqual(2);

    // 4. Dễ đọc + thước đọc.
    await psg.getByTestId('rd-easy').click();
    await expect(psg).toHaveAttribute('data-easy', 'true');
    await psg.getByTestId('rd-ruler').click();
    await expect(psg.getByTestId('rd-ruler-band')).toBeAttached();
    await shot(page, 'hs-ho-tro-de-doc');
    await psg.getByTestId('rd-ruler').click();

    // 5. Đọc xong → câu 1: "Câu trả lời ở đoạn 1" → bài đọc bên trái làm nổi đoạn 1.
    for (let i = 0; i < 14 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
    await page.getByTestId('reading-done').click();
    const aside = page.getByRole('complementary', { name: 'Bài đọc' });
    await expect(aside.getByTestId('passage-view')).toHaveAttribute('data-easy', 'true'); // lựa chọn "Dễ đọc" được nhớ
    await expect(page.getByTestId('qp-evidence')).toHaveCount(0); // chỉ hiện khi em bấm Gợi ý
    await page.getByTestId('qp-hint').click();
    await expect(page.getByTestId('qp-evidence')).toContainText('Câu trả lời ở đoạn 1');
    await page.getByTestId('qp-evidence').click();
    await expect(aside.locator('[data-block="1"][data-evidence]')).toBeVisible();
    await shot(page, 'hs-ho-tro-chi-doan');
    await page.getByRole('radio', { name: 'Một tấm thảm vàng khổng lồ' }).click();
    await page.getByTestId('qp-next').click();
    await expect(aside.locator('[data-evidence]')).toHaveCount(0); // sang câu khác thì bỏ làm nổi
    await page.getByRole('radio', { name: 'Bố', exact: true }).click(); // sai (đúng là Bà)
    await page.getByTestId('qp-submit-open').click();
    await page.getByTestId('qp-submit').click();

    // 6. Kết quả: xem lại câu 2 — đoạn 2 + câu trích; nút "Sửa các câu chưa đúng".
    await expect(page.getByTestId('qp-score')).toContainText('/10 điểm');
    await page.getByTestId('qp-review').getByRole('button', { name: /^Câu 2/ }).click();
    const ev = page.getByTestId('evidence-view');
    await expect(ev).toContainText('Câu trả lời ở đoạn 2');
    await expect(ev).toContainText('“Bà em dậy từ lúc gà gáy canh tư”');
    await ev.getByTestId('evidence-toggle').click();
    await expect(ev.getByTestId('evidence-quote')).toHaveText('Bà em dậy từ lúc gà gáy canh tư');
    await shot(page, 'hs-ho-tro-xem-lai-bang-chung');
    await expect(page.getByTestId('qp-fix')).toContainText('Sửa 7 câu chưa đúng');
    await page.getByTestId('qp-fix').click();

    // 7. Lượt mới: câu đã đúng điền sẵn, mở ngay câu chưa đúng đầu tiên, không bắt đọc lại.
    await expect(page.getByText('Em sửa 7 câu chưa đúng nhé — 1 câu đã đúng được giữ nguyên.')).toBeVisible();
    await expect(page.getByTestId('reading-gate')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Câu 2' })).toBeVisible();
    await expect(page.getByLabel('Câu 1, đã làm')).toBeVisible();
    await page.getByLabel('Câu 1, đã làm').click();
    await expect(page.getByTestId('qp-kept')).toBeVisible();
    await page.getByLabel('Câu 2, chưa làm').click();
    await page.getByRole('radio', { name: 'Bà', exact: true }).click();
    await shot(page, 'hs-ho-tro-sua-cau');
    await page.getByTestId('qp-submit-open').click();
    await page.getByTestId('qp-submit').click();
    await expect(page.locator('.ln-ot-score__counts')).toContainText('Đúng 2');
    w.expectClean();
  });

  test('điện thoại: em bật "Hỗ trợ nghe" + "Dễ đọc" ở trang Tôi → bài đọc mở sẵn gợi ý nghe, dễ đọc; "xem trong bài" mở bài đọc ở đúng đoạn', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const w = watchErrors(page);
    await fakeVoice(page);
    await learnerLogin(page, 'Minh Khang');
    await spaGo(page, '/toi');
    await page.getByTestId('me-more-settings').click();
    await page.getByRole('switch', { name: /Hỗ trợ nghe bài đọc/ }).click();
    await expect(page.getByRole('switch', { name: /Hỗ trợ nghe bài đọc/ })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('switch', { name: /Bài đọc dễ đọc/ }).click();
    await expect(page.getByRole('switch', { name: /Bài đọc dễ đọc/ })).toHaveAttribute('aria-checked', 'true');
    await spaGo(page, '/');
    await page.getByText('Đọc hiểu: Mùa gặt ở quê em').first().click();
    await page.getByTestId('qp-start').click();
    await page.getByTestId('warmup-skip').click();
    const psg = page.getByTestId('reading-gate').getByTestId('passage-view');
    await expect(psg).toHaveAttribute('data-easy', 'true');
    await expect(psg.getByTestId('rd-assist-tip')).toBeVisible();
    await expect(psg.getByTestId('rd-rate')).toHaveValue('vua'); // hỗ trợ nghe: đọc chậm hơn
    await shot(page, 'hs-ho-tro-dt-ho-tro-nghe');
    for (let i = 0; i < 16 && !(await page.getByTestId('reading-done').isVisible()); i++) await page.mouse.wheel(0, 700);
    await page.getByTestId('reading-done').scrollIntoViewIfNeeded();
    await page.getByTestId('reading-done').click();
    await page.getByTestId('qp-hint').click();
    await page.getByTestId('qp-evidence').click();
    const sheet = page.getByTestId('passage-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-block="1"][data-evidence]')).toBeInViewport();
    await shot(page, 'hs-ho-tro-dt-xem-doan');
    await page.getByTestId('passage-sheet-close').click();
    await expect(sheet).toHaveCount(0);
    w.expectClean();
    await ctx.close();
  });
});

test.describe('Hỗ trợ đọc — thầy/cô', () => {
  test('soạn bài đọc: Em cần biết, khởi động, kĩ năng đọc (đếm + nhắc lệch), bằng chứng từng câu', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/doc-hieu');
    const card = page.getByTestId('dh-card').filter({ hasText: 'Mùa gặt ở quê em' });
    await expect(card.getByTestId('dh-card-skills')).toContainText('Tìm 2');
    await card.getByTestId('dh-edit').click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByTestId('dh-background')).toHaveValue(/Gặt lúa là cắt/);
    await expect(dlg.getByTestId('dh-warmup')).toBeChecked();
    await expect(dlg.getByTestId('dh-skills')).toContainText('Suy luận 1');
    await expect(dlg.getByTestId('dh-skill-warn')).toHaveCount(0);
    // Gắn kĩ năng: đổi cả 6 câu thành "Tìm thông tin" → nhắc lệch.
    const sel = dlg.getByTestId('dh-skill');
    await expect(sel).toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      await sel.nth(i).selectOption('tim');
      await expect(sel.nth(i)).toBeEnabled();
    }
    await expect(dlg.getByTestId('dh-skills')).toContainText('Tìm 6');
    await expect(dlg.getByTestId('dh-skill-warn')).toContainText('Hơn 60% là câu tìm thông tin');
    await shot(page, 'gv-ho-tro-ki-nang-lech');
    await sel.nth(3).selectOption('suy');
    await sel.nth(4).selectOption('tong');
    await sel.nth(5).selectOption('danh');
    await expect(dlg.getByTestId('dh-skill-warn')).toHaveCount(0);
    // Bằng chứng câu 6: chọn đoạn 4, chép câu trích sai chữ → nhắc.
    await dlg.getByTestId('dh-ev-toggle').nth(5).click();
    await dlg.getByTestId('dh-ev-quote').fill('Mỗi hạt gạo là bao giọt nước');
    await expect(dlg.getByText('Không thấy câu này trong bài')).toBeVisible();
    await dlg.getByTestId('dh-ev-quote').fill('Mỗi hạt gạo là bao giọt mồ hôi');
    await expect(dlg.getByText('Không thấy câu này trong bài')).toHaveCount(0);
    await expect(dlg.getByTestId('dh-ev-block').nth(3)).toHaveAttribute('aria-pressed', 'true'); // tự chọn đoạn có câu trích
    await expect(dlg.getByTestId('dh-ev-toggle').nth(5)).toContainText('Bằng chứng: đoạn 4 + câu trích');
    await shot(page, 'gv-ho-tro-bang-chung');
    await dlg.getByTestId('dh-background').fill('Gặt lúa là cắt lúa chín. Mùa gặt ở làng quê rất vui.');
    await dlg.getByTestId('dh-save').click();
    await expect(page.getByText('Đã lưu bài đọc “Mùa gặt ở quê em”')).toBeVisible();
    // Xem như HS: câu có kĩ năng + đoạn bằng chứng.
    await card.getByTestId('dh-view').click();
    const pv = page.getByRole('dialog');
    await expect(pv.getByTestId('passage-background')).toContainText('Mùa gặt ở làng quê rất vui');
    await expect(pv.getByRole('heading', { name: /^Câu 6/ })).toContainText('Đánh giá, liên hệ');
    await expect(pv.getByRole('heading', { name: /^Câu 6/ })).toContainText('📍 đoạn 4');
    w.expectClean();
  });

  test('theo dõi bài giao theo kĩ năng đọc; hồ sơ học sinh: kĩ năng đọc + bật hỗ trợ nghe / dễ đọc', async ({ page }) => {
    const w = watchErrors(page);
    await teacherLogin(page, 'thayquang');
    await spaGo(page, '/giao-bai/goi/as-5a-dochieu');
    const sk = page.getByTestId('qp-skills');
    await expect(sk).toContainText('Kĩ năng đọc');
    await expect(sk).toContainText('Tìm thông tin');
    const row = page.getByTestId('qp-skill-table').getByRole('row').filter({ hasText: 'Phúc' });
    await expect(row).toContainText('50%'); // Phúc bỏ trống 1 câu tìm thông tin
    await expect(sk).toContainText('Không có em nào dưới 50%');
    await shot(page, 'gv-ho-tro-theo-doi-ki-nang');
    // Hồ sơ của Phúc.
    await spaGo(page, '/hoc-sinh/u-phuc5a3');
    const rs = page.getByTestId('profile-reading-skills');
    await expect(rs).toContainText('Tìm thông tin');
    await expect(rs).toContainText('50%');
    const sup = page.getByTestId('profile-reading-support');
    await sup.getByTestId('support-listenAlong').check();
    await expect(sup).toContainText('Đã lưu: Hỗ trợ nghe — bật');
    await sup.getByTestId('support-easyRead').check();
    await expect(sup).toContainText('Đã lưu: Dễ đọc — bật');
    await page.reload();
    await expect(page.getByTestId('profile-reading-support').getByTestId('support-listenAlong')).toBeChecked();
    await expect(page.getByTestId('profile-reading-support').getByTestId('support-easyRead')).toBeChecked();
    await page.getByTestId('profile-reading-skills').scrollIntoViewIfNeeded();
    await shot(page, 'gv-ho-tro-ho-so');
    w.expectClean();
  });
});
