import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { openZip } from '../packages/data/src/export/xlsx';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Đề kiểm tra: tự luận GV chấm, thứ tự câu, đổi câu từ ngân hàng, mã đề + Word, nhân bản / lọc đề;
 * chụp bài giấy nhận PDF. docs/PHASE6_EXAM.md §7–10, docs/CHAM_BAI.md
 */
const EXAM = 'ex-toan4-ck1-4a';
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOT_DIR) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: process.env.SHOT_FULL === '1' });
};

/** PDF tối giản nhiều trang (mỗi trang một khối màu). */
function makePdf(pages: number): Buffer {
  const objs: string[] = [];
  const kids = Array.from({ length: pages }, (_, i) => `${3 + i * 2} 0 R`).join(' ');
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  for (let i = 0; i < pages; i++) {
    const body = `${(i * 0.3) % 1} 0.4 0.8 rg 40 60 220 280 re f`;
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Contents ${4 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const off: number[] = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

/** Ảnh PNG đơn sắc w×h. */
function makePng(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0);
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const p = y * (w * 3 + 1) + 1 + i * 3; raw[p] = 230; raw[p + 1] = 240; raw[p + 2] = 255 - (y % 50); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const docText = (bytes: Uint8Array) => new TextDecoder().decode(openZip(bytes)['word/document.xml'] ?? new Uint8Array());

test('chụp bài giấy: tải PDF — tệp trùng tên HS gán cả tệp, tệp chung chia theo số trang', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/bai-viet');
  await page.getByRole('link', { name: 'Chụp bài giấy' }).first().click();
  await expect(page.getByRole('heading', { name: 'Chụp bài làm trên giấy' })).toBeVisible();
  await page.getByTestId('batch-files').setInputFiles([{ name: 'ca-lop.pdf', mimeType: 'application/pdf', buffer: makePdf(3) }]);
  await expect(page.locator('.tc-bthumb')).toHaveCount(3, { timeout: 20_000 });
  await expect(page.locator('.tc-bthumb__from').first()).toContainText('ca-lop.pdf');
  for (const sel of await page.locator('.tc-bthumb select').all()) await expect(sel).not.toHaveValue('');
  const name = (await page.getByLabel('Học sinh của ảnh 1').locator('option').nth(4).innerText()).replace(/ \(.*$/, '');
  await page.getByTestId('batch-files').setInputFiles([{ name: `${name}.pdf`, mimeType: 'application/pdf', buffer: makePdf(2) }]);
  await expect(page.locator('.tc-bthumb')).toHaveCount(5, { timeout: 20_000 });
  const own = page.locator('.tc-bthumb').filter({ hasText: `${name}.pdf` });
  await expect(own).toHaveCount(2);
  for (const sel of await own.locator('select').all()) await expect(sel.locator('option:checked')).toHaveText(new RegExp(`^${name}`));
  await shot(page, 'gv-chup-bai-pdf');
  w.expectClean();
});

test('soạn đề: xếp theo mức, đổi câu từ ngân hàng (lọc mức / mạch / kĩ năng), thêm tự luận; kết quả: GV chấm tự luận', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, `/de-kiem-tra/${EXAM}/sua`);
  await expect(page.getByTestId('exam-sort')).toBeVisible();
  await page.getByTestId('exam-sort').selectOption('level');
  const levels = await page.locator('.ex-slots li .ex-lv').allInnerTexts();
  const tnLv = levels.slice(0, 8);
  expect(tnLv).toEqual([...tnLv].sort());
  await page.getByTestId('exam-swap').first().click();
  const dlg = page.getByRole('dialog', { name: /chọn câu khác trong ngân hàng/ });
  await expect(dlg.getByText(/câu phù hợp/)).toBeVisible();
  const strict = await dlg.getByTestId('swap-cands').locator('li').count().catch(() => 0);
  await dlg.getByLabel(/Cùng mức/).uncheck();
  await dlg.getByLabel(/Cùng mạch nội dung/).uncheck();
  await expect(dlg.getByTestId('swap-cands').locator('li').first()).toBeVisible();
  expect(await dlg.getByTestId('swap-cands').locator('li').count()).toBeGreaterThanOrEqual(strict);
  await shot(page, 'gv-doi-cau-ngan-hang');
  const pickText = await dlg.getByTestId('swap-cands').locator('li p').first().innerText();
  await dlg.getByTestId('swap-cands').getByRole('button', { name: 'Chọn' }).first().click();
  await expect(page.locator('.ex-slots li').first()).toContainText(pickText.slice(0, 30));

  await page.getByTestId('essay-add').click();
  const ed = page.getByTestId('essay-edit');
  await ed.getByLabel('Đề bài').fill('Một cửa hàng có 1 250 kg gạo, đã bán 3/5 số gạo. Hỏi cửa hàng còn lại bao nhiêu ki-lô-gam gạo?');
  await ed.getByLabel(/Hướng dẫn chấm/).fill('Lời giải 0,5 đ; phép tính 1 đ; đáp số 0,5 đ');
  await expect(page.getByText(/tổng 12 điểm/)).toBeVisible();
  await shot(page, 'gv-soan-de-tu-luan');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã giao đề.', { exact: false })).toBeVisible();

  await page.getByRole('link', { name: 'Kết quả', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Kết quả/ })).toBeVisible();
  const row = page.locator('tr').filter({ hasText: 'Minh Hải' });
  await row.getByRole('button', { name: /điểm TL|Chấm TL/ }).click();
  const g = page.getByRole('dialog', { name: /Chấm tự luận — Minh Hải/ });
  await expect(g.getByText('Hướng dẫn chấm (chỉ thầy/cô thấy)')).toBeVisible();
  await g.getByTestId('essay-points').fill('1,5');
  await g.getByLabel(/Nhận xét cho em/).fill('Em trình bày rõ ràng.');
  await shot(page, 'gv-cham-tu-luan');
  await g.getByTestId('essay-save-next').click();
  await expect(page.getByRole('status').filter({ hasText: /Đã chấm xong Minh Hải: \d+ điểm/ })).toBeVisible();
  await expect(row).toContainText('/12)');
  w.expectClean();
});

test('học sinh: câu tự luận — gõ bài + tải ảnh, nộp xong thấy "đang chấm phần tự luận"', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Ngọc Lan');
  await expect(page.getByText('Kiểm tra cuối học kì I – Toán 4').first()).toBeVisible();
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('exam.exams'))!;
    const list = JSON.parse(localStorage.getItem(key)!) as { id: string; essays?: unknown[] }[];
    const e = list.find((x) => x.id === id)!;
    e.essays = [{ id: 'tl1', prompt: 'Viết 3–5 câu kể về buổi học em thích nhất.', points: 2, guide: 'BÍ MẬT', allowText: true, allowFiles: true, lines: 6 }];
    localStorage.setItem(key, JSON.stringify(list));
  }, EXAM);
  await spaGo(page, `/kiem-tra/${EXAM}`);
  await page.getByRole('button', { name: /^Bắt đầu( làm bài)?$/ }).click();
  await page.getByRole('button', { name: /tự luận, chưa làm/ }).click();
  const box = page.getByTestId('exam-essay');
  await expect(box).toContainText('Viết 3–5 câu kể về buổi học em thích nhất.');
  await expect(page.getByText('BÍ MẬT')).toHaveCount(0);
  await box.getByTestId('exam-essay-text').fill('Em thích nhất buổi học Toán hôm thứ Hai vì cô cho chơi trò chơi đổi đơn vị.');
  await box.getByTestId('exam-essay-file').setInputFiles({ name: 'bai-lam.png', mimeType: 'image/png', buffer: makePng(320, 420) });
  await expect(box.locator('img')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: /tự luận, đã làm/ })).toBeVisible();
  await shot(page, 'hs-tu-luan');
  await page.getByRole('button', { name: 'Nộp bài' }).first().click();
  await page.getByRole('dialog', { name: 'Nộp bài' }).getByRole('button', { name: 'Nộp bài' }).click();
  await expect(page.getByTestId('exam-essay-pending')).toBeVisible();
  await shot(page, 'hs-tu-luan-cho-cham');
  expect(page.url()).toContain(LEARNER);
  w.expectClean();
});

test('bản in: cài đặt trang, 4 mã đề xáo câu + đáp án, tải Word (.docx) và gói .zip', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, `/de-kiem-tra/${EXAM}/in`);
  await expect(page.getByRole('heading', { name: 'Bản in & xuất Word' })).toBeVisible();
  await page.getByTestId('print-examname').fill('BÀI KIỂM TRA CUỐI HỌC KÌ I (THỬ)');
  await expect(page.getByTestId('print-paper').first()).toContainText('BÀI KIỂM TRA CUỐI HỌC KÌ I (THỬ)');
  await expect(page.getByTestId('print-paper')).toHaveCount(1);
  await expect(page.getByTestId('print-key')).toHaveCount(1);
  await page.getByTestId('codes-count').selectOption('4');
  await page.getByTestId('print-view').selectOption('mall');
  await expect(page.getByTestId('print-paper')).toHaveCount(4);
  await expect(page.getByTestId('print-key')).toHaveCount(4);
  await expect(page.getByTestId('print-summary')).toContainText('Mã 104');
  const orders = await page.getByTestId('print-paper').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.ex-q__stem')].map((p) => p.textContent?.replace(/^Câu \d+\.\s*(\([^)]*\))?/, '').trim()).join('|')));
  expect(new Set(orders).size).toBe(4);
  await shot(page, 'gv-ban-in-ma-de');
  const d1 = page.waitForEvent('download');
  await page.getByTestId('word-one').click();
  const one = await d1;
  expect(one.suggestedFilename()).toMatch(/^Kiem tra cuoi hoc ki I - Toan 4 - 4 ma de kem dap an\.docx$/);
  const xml = docText(new Uint8Array(readFileSync(await one.path())));
  for (const c of ['101', '102', '103', '104']) expect(xml).toContain(`Mã đề ${c}`);
  expect(xml).toContain('BẢNG ĐÁP ÁN CÁC MÃ ĐỀ');
  expect(xml).toContain('BÀI KIỂM TRA CUỐI HỌC KÌ I (THỬ)');
  const d2 = page.waitForEvent('download');
  await page.getByTestId('word-zip').click();
  const z = await d2;
  const files = Object.keys(openZip(new Uint8Array(readFileSync(await z.path()))));
  expect(files.filter((f) => f.endsWith('.docx'))).toHaveLength(5);
  expect(files.some((f) => f.endsWith('Dap an cac ma de.docx'))).toBe(true);
  expect(z.suggestedFilename()).toMatch(/4 ma de\.zip$/);
  await page.getByTestId('print-save').click();
  await expect(page.getByText('Đã lưu cài đặt trang và mã đề cho đề này.')).toBeVisible();
  w.expectClean();
});

test('ngân hàng đề: lọc theo kì / năm học / tên; nhân bản giao cho lớp khác', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/de-kiem-tra');
  const rows = page.locator('.tc-card--flush tbody tr');
  await expect(rows).toHaveCount(1);
  await page.getByTestId('exam-dup').first().click();
  const dlg = page.getByRole('dialog', { name: /Nhân bản \/ giao cho lớp khác/ });
  await dlg.getByTestId('dup-class').first().check();
  await shot(page, 'gv-nhan-ban-de');
  await dlg.getByTestId('dup-run').click();
  await expect(page.getByText(/Đã tạo 1 bản sao cho lớp/)).toBeVisible();
  await expect(rows).toHaveCount(2);
  await page.getByTestId('exam-f-term').selectOption('CK1');
  await expect(rows).toHaveCount(2);
  await page.getByTestId('exam-q').fill('khong co de nay');
  await expect(page.getByText('Không có đề khớp bộ lọc')).toBeVisible();
  await page.getByTestId('exam-q').fill('cuoi hoc ki');
  await expect(rows).toHaveCount(2);
  const year = await page.getByTestId('exam-f-year').locator('option').nth(1).getAttribute('value');
  await page.getByTestId('exam-f-year').selectOption(year!);
  await expect(rows).toHaveCount(2);
  await shot(page, 'gv-loc-de');
  w.expectClean();
});
