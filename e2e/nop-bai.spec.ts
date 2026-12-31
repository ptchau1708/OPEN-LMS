import { expect, test, type Page } from '@playwright/test';
import { LEARNER, TEACHER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/** Hộp nộp bài: học sinh gửi ảnh, PDF, ghi âm; thầy/cô tạo, mở, xem, tìm, xoá; quản trị nối Google Drive. docs/NOP_BAI.md */
test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true });
};
/** PDF một trang, đủ để vẽ ra được. */
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 44>>stream
BT /F1 24 Tf 60 300 Td (Bai lam cua em) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>`;
/** Ảnh to như điện thoại chụp. */
const photo = async (page: Page, name = 'IMG_2026.jpg') => {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2200;
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 3000, 2200);
    for (let i = 0; i < 300; i++) { x.fillStyle = `hsl(${i * 7} 70% 55%)`; x.fillRect((i * 173) % 2900, (i * 311) % 2100, 160, 90); }
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  });
  return { name, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
};

test('học sinh: thấy hộp đang mở ở Hôm nay, gửi ảnh, nộp lại, xem lại, gỡ bài', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page);
  await expect(page.getByTestId('home-nop-bai')).toContainText('1');
  await page.getByTestId('home-nop-bai').click();
  await expect(page.getByTestId('nb-box')).toHaveCount(2);
  await shot(page, 'hs-1-danh-sach');
  await page.getByTestId('nb-box').filter({ hasText: 'Vẽ tranh' }).click();
  await expect(page.getByTestId('nb-state')).toContainText('Đóng lúc');
  await expect(page.getByTestId('nb-rec')).toHaveCount(0); // hộp này chỉ nhận ảnh, PDF
  await page.getByTestId('nb-file').setInputFiles([await photo(page), { name: 'bai.pdf', mimeType: 'application/pdf', buffer: Buffer.from(PDF) }]);
  await expect(page.getByTestId('nb-chosen').getByRole('listitem')).toHaveCount(2);
  // Tệp không nhận: báo rõ, các tệp đã chọn vẫn còn.
  await page.getByTestId('nb-file').setInputFiles({ name: 'phim.mp4', mimeType: 'video/mp4', buffer: Buffer.from('x') });
  await expect(page.getByTestId('nb-err')).toContainText('Chưa nhận được tệp “phim.mp4”');
  await page.getByTestId('nb-file').setInputFiles({ name: 'doc.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('x') });
  await expect(page.getByTestId('nb-err')).toContainText('Hộp này không nhận âm thanh');
  // Lỡ quay lại: tệp đã chọn chưa mất.
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.getByTestId('nb-box').filter({ hasText: 'Vẽ tranh' }).click();
  await expect(page.getByTestId('nb-chosen').getByRole('listitem')).toHaveCount(2);
  await page.getByLabel('Lời nhắn cho thầy/cô').fill('Em vẽ nhà em ạ');
  await shot(page, 'hs-2-chon-tep');
  await page.getByTestId('nb-send').click();
  await expect(page.getByTestId('nb-done')).toBeVisible();
  await expect(page.getByTestId('nb-turn')).toHaveCount(1);
  await expect(page.getByTestId('nb-turn')).toContainText('Em vẽ nhà em ạ');
  // Nộp thêm lần 2
  await page.getByTestId('nb-file').setInputFiles(await photo(page, 'lan 2.jpg'));
  await page.getByTestId('nb-send').click();
  await expect(page.getByTestId('nb-turn')).toHaveCount(2);
  await shot(page, 'hs-3-da-nop');
  await page.getByTestId('nb-turn').first().getByRole('button', { name: 'Xem tệp 1' }).click();
  await expect(page.getByRole('dialog').getByRole('img', { name: 'Bài em đã nộp' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('nb-remove').first().click();
  await page.getByTestId('nb-remove-yes').click();
  await expect(page.getByTestId('nb-turn')).toHaveCount(1);
  // Đã nộp: ô ở Hôm nay hết số nhắc.
  await page.goto(`${LEARNER}/`);
  await expect(page.getByTestId('home-nop-bai')).toBeVisible();
  await expect(page.getByTestId('home-nop-bai')).not.toContainText('1');
  w.expectClean();
});

test('học sinh: hộp âm thanh đã đóng thì không gửi được; mở lại thì ghi âm ngay trên trang', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page);
  await spaGo(page, '/nop-bai/hop-doc-c-2a');
  await expect(page.getByTestId('nb-state')).toContainText('Đã đóng');
  await expect(page.getByTestId('nb-pick')).toHaveCount(0);
  await expect(page.getByText('em nhờ thầy/cô mở lại')).toBeVisible();
  // Hai app dùng thử không chung dữ liệu: mở hộp ngay trong bộ nhớ app học sinh.
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('nopbai'))!;
    const s = JSON.parse(localStorage.getItem(k)!) as { rounds: { boxId: string; closesAt: string | null }[] };
    s.rounds.find((r) => r.boxId === 'hop-doc-c-2a')!.closesAt = null;
    localStorage.setItem(k, JSON.stringify(s));
  });
  await page.goto(`${LEARNER}/nop-bai/hop-doc-c-2a`);
  await expect(page.getByTestId('nb-state')).toContainText('Đang mở');
  await page.getByTestId('nb-rec').click();
  await expect(page.getByTestId('nb-rec')).toContainText('2 giây');
  await shot(page, 'hs-4-ghi-am');
  await page.getByTestId('nb-rec').click();
  await expect(page.getByTestId('nb-chosen')).toContainText('Ghi âm 1.webm');
  await page.getByTestId('nb-file').setInputFiles({ name: 'doc bai.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(3000, 1) });
  await page.getByTestId('nb-send').click();
  await expect(page.getByTestId('nb-done')).toBeVisible();
  await expect(page.getByTestId('nb-turn').getByRole('button', { name: /Xem tệp/ })).toHaveCount(2);
  await spaGo(page, '/nop-bai/khong-co');
  await expect(page.getByText('Không thấy hộp nộp bài này')).toBeVisible();
  w.expectClean();
});

test('thầy/cô: tạo hộp, mở 15 phút, đổi giờ, đóng, mở lại cho vài em, rút lại, hiện lại, xoá', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/nop-bai?lop=c-4a');
  await expect(page.getByTestId('nb-box')).toHaveCount(2);
  await shot(page, 'gv-1-danh-sach');
  await page.getByTestId('nb-new').click();
  await expect(page.getByTestId('nb-save-open')).toBeDisabled();
  await page.getByTestId('nb-title').fill('Vở bài tập Toán trang 45');
  await page.getByTestId('nb-tag').fill('Tuần 16');
  await page.getByTestId('nb-tag').press('Enter');
  await page.getByRole('button', { name: '+ Vở bài tập' }).click();
  await page.getByRole('button', { name: /✓ Âm thanh/ }).click();
  await shot(page, 'gv-2-tao-hop');
  await page.getByTestId('nb-save-open').click();
  await page.getByRole('button', { name: '15 phút' }).click();
  await shot(page, 'gv-3-mo-hop');
  await page.getByTestId('nb-open-go').click();
  await expect(page).toHaveURL(/\/nop-bai\/hop-/);
  await expect(page.getByTestId('nb-state')).toHaveCount(1); // đợi trang danh sách nhường chỗ cho trang hộp
  await expect(page.getByTestId('nb-state')).toHaveText('Đang mở');
  await expect(page.getByTestId('nb-state-text')).toContainText('còn 15 phút');
  await expect(page.getByText('Tuần 16 · Vở bài tập')).toBeVisible();
  await page.getByTestId('nb-until').click();
  await page.getByRole('button', { name: 'Khi tôi đóng' }).click();
  await page.getByTestId('nb-until-go').click();
  await expect(page.getByTestId('nb-state-text')).toHaveText('tới khi thầy/cô đóng');
  await page.getByTestId('nb-close').click();
  await expect(page.getByTestId('nb-state')).toHaveText('Đã đóng');
  await page.getByTestId('nb-open').click();
  await page.getByRole('button', { name: 'Vài em' }).click();
  await expect(page.getByTestId('nb-open-go')).toBeDisabled();
  await page.getByRole('dialog').getByRole('button', { name: 'Ngọc Lan' }).click();
  await page.getByTestId('nb-round-name').fill('Nộp bù');
  await page.getByTestId('nb-open-go').click();
  await expect(page.getByText('Chỉ 1 em')).toBeVisible();
  await page.getByRole('button', { name: /Đợt 2: Nộp bù/ }).click();
  await expect(page.getByTestId('nb-missing')).toHaveText('Ngọc Lan');
  await page.getByTestId('assign-withdraw').click();
  await expect(page.getByTestId('assign-pulled')).toContainText('Đã rút hộp');
  await spaGo(page, '/nop-bai?lop=c-4a');
  await expect(page.getByTestId('nb-box')).toHaveCount(2);
  await page.getByTestId('nb-old').click();
  await expect(page.getByTestId('nb-box')).toHaveCount(1);
  await expect(page.getByTestId('nb-state')).toHaveText('Đã rút');
  await page.getByTestId('nb-box-link').click();
  await page.getByTestId('assign-show').click();
  await expect(page.getByTestId('assign-pulled')).toContainText('Học sinh thấy lại hộp');
  await page.getByTestId('assign-delete').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Xóa' }).click();
  await expect(page.getByTestId('nb-box')).toHaveCount(2);
  w.expectClean();
});

test('thầy/cô: xem ảnh, PDF, nghe âm thanh, tải về; tìm không dấu, lọc, xoá bài', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/nop-bai?lop=c-4a');
  await expect(page.getByTestId('nb-box')).toHaveCount(2);
  // Thêm một bài PDF vào bộ nhớ dùng thử.
  await page.evaluate((pdf) => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('nopbai'))!;
    const s = JSON.parse(localStorage.getItem(k)!) as { items: { id: string; files: object[]; turn: number; sentAt: string }[] };
    const one = s.items.find((i) => i.id.startsWith('bai-tranh-') && i.id.includes('4a'))!;
    s.items.push({ ...one, id: 'bai-pdf', turn: 2, sentAt: new Date().toISOString(), files: [{ id: 'tep-pdf', pos: 1, kind: 'pdf', name: 'bai lam.pdf', mime: 'application/pdf', size: pdf.length }] });
    localStorage.setItem(k, JSON.stringify(s));
    localStorage.setItem(`${k}-tep:tep-pdf`, `data:application/pdf;base64,${btoa(pdf)}`);
  }, PDF);
  await page.getByTestId('nb-box-link').filter({ hasText: 'Vẽ tranh' }).click();
  await expect(page.getByTestId('nb-sent-n')).toHaveText('Đã nộp: 2 em');
  await shot(page, 'gv-4-hop');
  await page.getByTestId('nb-item').first().click();
  await expect(page.getByTestId('nb-pdf').getByRole('img', { name: 'Trang 1' })).toBeVisible({ timeout: 20_000 });
  await shot(page, 'gv-5-xem-pdf');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('nb-photo')).toBeVisible();
  await shot(page, 'gv-6-xem-anh');
  const dl = page.waitForEvent('download');
  await page.getByTestId('nb-download').click();
  expect((await dl).suggestedFilename()).toMatch(/^4A - .* - Vẽ tranh ngôi nhà của em - lần 1\./);
  await page.keyboard.press('Escape');
  await spaGo(page, '/nop-bai?tab=tim');
  await expect(page.getByTestId('nb-item')).toHaveCount(4);
  await page.getByTestId('nb-q').fill('ngoc lan ve tranh');
  await page.getByTestId('nb-find').click();
  await expect(page.getByTestId('nb-total')).toHaveText('2 bài');
  await shot(page, 'gv-7-tim');
  await page.getByRole('button', { name: 'Bỏ lọc' }).click();
  await page.getByTestId('nb-kind').selectOption('am-thanh');
  await expect(page.getByTestId('nb-total')).toHaveText('1 bài');
  await page.getByTestId('nb-item').click();
  await expect(page.getByTestId('nb-audio')).toBeVisible();
  await page.getByTestId('nb-del-item').click();
  await page.getByRole('button', { name: 'Xoá bài', exact: true }).click();
  await expect(page.getByText('Không tìm thấy bài nào')).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ lọc' }).click();
  await expect(page.getByTestId('nb-item')).toHaveCount(3);
  w.expectClean();
});

test('quản trị: ngắt rồi nối lại Google Drive; lúc ngắt, thầy/cô thấy lời nhắc', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/luu-tru');
  await expect(page.getByTestId('drive-email')).toHaveText('kho.bainop@truong-demo.edu.vn');
  await page.getByTestId('drive-test').click();
  await expect(page.getByTestId('drive-tested')).toContainText('Gửi được');
  await shot(page, 'qt-1-drive');
  // Ảnh bài làm tự sang Drive (SQL 55, 57): trang chỉ báo số, không có việc nào cho quản trị.
  await expect(page.getByTestId('drive-work')).toContainText('129 tệp');
  await expect(page.getByTestId('drive-card')).toContainText('không ai phải bấm gì');
  await expect(page.getByTestId('drive-card').getByRole('button')).toHaveText(['Gửi thử một tệp', 'Ngắt kết nối']);
  // Bản ở Supabase giữ tới cuối tháng (SQL 58).
  await expect(page.getByTestId('drive-kept')).toContainText(/34 tệp, .+, xoá ngày (28|29|30|31)\/\d+/);
  await expect(page.getByTestId('drive-store')).toHaveText('212 MB / 1 GB');
  await expect(page.getByTestId('drive-store-full')).toHaveCount(0);
  await page.getByTestId('drive-disconnect').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ngắt' }).click();
  await expect(page.getByTestId('drive-off')).toBeVisible();
  await spaGo(page, '/nop-bai');
  await expect(page.getByTestId('nb-not-ready')).toContainText('Quản trị → Lưu trữ');
  await page.goto(`${TEACHER}/quan-tri/luu-tru`);
  await expect(page.getByText('Nối lại đúng tài khoản này')).toBeVisible();
  await page.getByTestId('drive-connect').click();
  await expect(page.getByTestId('drive-on')).toBeVisible();
  w.expectClean();
});

test('học sinh: hộp hết giờ đúng lúc đang gửi thì vẫn gửi nốt, gửi lỗi thì gửi lại được', async ({ page }) => {
  const w = watchErrors(page);
  await page.clock.install();
  await learnerLogin(page);
  await page.getByTestId('home-nop-bai').click();
  await page.getByTestId('nb-box').filter({ hasText: 'Vẽ tranh' }).click();
  await page.getByTestId('nb-file').setInputFiles(await photo(page));
  await expect(page.getByTestId('nb-chosen').getByRole('listitem')).toHaveCount(1);
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('nopbai'))!;
    const s = JSON.parse(localStorage.getItem(k)!) as { rounds: { boxId: string; closesAt: string | null }[] };
    s.rounds.find((r) => r.boxId === 'hop-tranh-c-2a')!.closesAt = new Date(Date.now() + 25_000).toISOString();
    localStorage.setItem(k, JSON.stringify(s));
    // Mạng đứng: tệp chưa đi, chờ lệnh rồi mới hỏng hoặc đi tiếp.
    const g = window as unknown as { mang: 'cho' | 'hong' | 'tot' };
    g.mang = 'cho';
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (b: Blob) {
      const go = () => { if (g.mang === 'cho') setTimeout(go, 50); else if (g.mang === 'hong') this.dispatchEvent(new ProgressEvent('error')); else read.call(this, b); };
      go();
    };
  });
  const bar = page.getByRole('progressbar', { name: 'Đang gửi bài' });
  await page.getByTestId('nb-send').click();
  await expect(bar).toBeVisible();
  // Em bấm Quay lại rồi vào lại: vẫn thấy đang gửi, không có nút Gửi thứ hai.
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await page.getByTestId('nb-box').filter({ hasText: 'Vẽ tranh' }).click();
  await expect(bar).toBeVisible();
  await expect(page.getByTestId('nb-send')).toHaveCount(0);
  await page.clock.fastForward(31_000);
  await expect(page.getByTestId('nb-state')).toContainText('Đã đóng');
  await expect(bar).toBeVisible();
  await page.evaluate(() => { (window as unknown as { mang: string }).mang = 'hong'; });
  await expect(page.getByTestId('nb-err')).toBeVisible();
  await expect(page.getByText('em vẫn gửi nốt bài này được')).toBeVisible();
  await expect(page.getByTestId('nb-pick')).toHaveCount(0);
  await page.evaluate(() => { (window as unknown as { mang: string }).mang = 'tot'; });
  await page.getByTestId('nb-send').click();
  await expect(page.getByTestId('nb-done')).toBeVisible();
  await expect(page.getByTestId('nb-turn')).toHaveCount(1);
  await expect(page.getByTestId('nb-send')).toHaveCount(0);
  w.expectClean();
});
