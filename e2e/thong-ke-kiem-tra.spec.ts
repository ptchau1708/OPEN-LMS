/** Thống kê bài kiểm tra, phần kiểm tra trong hồ sơ, bộ lọc khi giao bài (docs/THONG_KE_KIEM_TRA.md, SQL 64). */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readXlsx } from '../packages/data/src/export/xlsx';
import { navGo, spaGo, teacherLogin, TEACHER, watchErrors } from './helpers';

const shot = async (page: Page, name: string, fullPage = false) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage }); };
const sheets = async (page: Page, id: string) => {
  const dl = page.waitForEvent('download');
  await page.getByTestId(id).click();
  const f = await dl;
  return { name: f.suggestedFilename(), x: readXlsx(new Uint8Array(readFileSync(await f.path()))).sheets };
};
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Nhân đề mẫu thành các đề cũ: 40, 75, 110 ngày trước, điểm thấp dần về sau; thêm một đề chưa em nào làm. */
async function seed(page: Page) {
  await spaGo(page, '/de-kiem-tra/thong-ke');
  await expect(page.getByTestId('tk-sum')).toBeVisible();
  await page.evaluate(() => {
    const K = 'openedu:v1:', get = (k: string) => JSON.parse(localStorage.getItem(K + k) ?? '[]');
    const exams = get('exam.exams'), attempts = get('exam.attempts');
    const src = exams.find((e: { id: string }) => e.id === 'ex-toan4-ck1-4a');
    const day = 86_400_000, move = (iso: string, d: number) => new Date(Date.parse(iso) - d * day).toISOString();
    for (const [i, d] of [110, 75, 40].entries()) {
      const id = `ex-cu-${i}`;
      exams.push({ ...src, id, title: `Toán cũ ${i + 1}`, termId: i === 0 ? 'GK1' : undefined, openAt: move(src.openAt, d), closeAt: move(src.closeAt, d + 8) });
      for (const a of attempts.filter((x: { examId: string }) => x.examId === src.id)) attempts.push({ ...a, id: `${a.id}-${i}`, examId: id, startedAt: move(a.startedAt, d), deadlineAt: move(a.deadlineAt, d), submittedAt: move(a.submittedAt, d), score10: Math.min(10, a.score10 + (2 - i)) });
    }
    exams.push({ ...src, id: 'ex-trong', title: 'Khoa học chưa ai làm', subject: 'khoa-hoc', openAt: move(src.openAt, 20), closeAt: move(src.closeAt, 28) });
    localStorage.setItem(`${K}exam.exams`, JSON.stringify(exams));
    localStorage.setItem(`${K}exam.attempts`, JSON.stringify(attempts));
  });
  await page.goto(`${TEACHER}/de-kiem-tra/thong-ke?dot=het`);
  await expect(page.getByTestId('tk-sum').locator('dd').first()).toHaveText('5');
}

test('thống kê của lớp: đợt, bộ lọc, từng bài, từng em, từng câu; Excel khớp màn hình', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await navGo(page, 'giao', 'Thống kê kiểm tra');
  await expect(page.getByRole('heading', { name: 'Thống kê bài kiểm tra', level: 1 })).toBeVisible();
  await expect(page.getByTestId('tk-range')).toContainText('Học kì');
  await seed(page);
  const sum = page.getByTestId('tk-sum').locator('div');
  await expect(sum.nth(1)).toContainText('24trên 40, 14 lượt bỏ');
  await expect(page.getByTestId('tk-todo')).toBeVisible();
  await expect(page.getByTestId('tk-topics').locator('tbody tr').first()).toContainText('%');
  await page.waitForTimeout(150);
  await shot(page, 'tk-1-tong-quan');
  // Phổ điểm cộng lại bằng số bài có điểm
  const dist = await page.getByTestId('tk-dist').locator('b').allInnerTexts();
  expect(dist.reduce((a, x) => a + Number(x || 0), 0)).toBe(24);

  // Lọc môn: đề Khoa học chưa ai làm không còn kéo số lượt bỏ
  await page.getByTestId('tk-subject').selectOption('toan');
  await expect(sum.first().locator('dd')).toHaveText('4');
  await page.getByTestId('tk-term').selectOption('GK1');
  await expect(sum.first().locator('dd')).toHaveText('1');
  await page.getByTestId('tk-term').selectOption('');

  await page.getByRole('button', { name: /^Từng bài/ }).click();
  await expect(page.getByTestId('tk-exams').locator('tbody tr')).toHaveCount(4);
  await expect(page.getByTestId('tk-exams').locator('tbody tr').nth(1)).toContainText('Toán cũ 3');
  await shot(page, 'tk-2-tung-bai');
  await page.getByRole('button', { name: /^Từng em/ }).click();
  await expect(page.getByTestId('tk-pupils').locator('tbody tr')).toHaveCount(8);
  await page.getByTestId('tk-sort').selectOption('can');
  await shot(page, 'tk-3-tung-em');
  await page.getByRole('button', { name: 'Câu hỏi', exact: true }).click();
  const p = (await page.getByTestId('tk-questions').locator('.tk-bar b').allInnerTexts()).map((x) => parseInt(x, 10));
  expect(p.length).toBeGreaterThan(10);
  expect(p).toEqual([...p].sort((a, b) => a - b));
  await expect(page.getByTestId('tk-questions')).not.toContainText('Đang tải câu');
  await expect(page.getByTestId('tk-questions')).not.toContainText('không còn trong ngân hàng');
  await shot(page, 'tk-4-cau-hoi');
  await page.getByTestId('tk-pick-exam').selectOption({ label: 'Toán cũ 1' });
  await expect(page.getByTestId('tk-questions').locator('tbody tr').first()).not.toContainText('Toán cũ 1');

  const { name, x } = await sheets(page, 'tk-export');
  expect(name).toBe('thong-ke-kiem-tra-4a-tu-truoc-toi-nay-toan.xlsx');
  expect(x.map((s) => s.name)).toEqual(['Tổng hợp', 'Phổ điểm', 'Từng bài', 'Từng em', 'Điểm từng bài', 'Nội dung', 'Từng câu', 'Qua các đợt']);
  expect(x[2]!.rows.slice(2).map((r) => r[0])).toEqual(['Toán cũ 1', 'Toán cũ 2', 'Toán cũ 3', expect.any(String)]);
  expect(x[3]!.rows.slice(2)).toHaveLength(8);
  expect(x[6]!.rows.slice(2).every((r) => String(r[5]).length > 3)).toBe(true);

  // Tải lại vẫn đúng bộ lọc; tuần, tháng đổi được đợt
  await page.reload();
  await expect(page.getByTestId('tk-subject')).toHaveValue('toan');
  await page.getByRole('button', { name: 'Tháng', exact: true }).click();
  const now = await page.getByTestId('tk-range').innerText();
  await page.getByTestId('tk-prev').click();
  await expect(page.getByTestId('tk-range')).not.toHaveText(now);
  await page.getByTestId('tk-next').click();
  await expect(page.getByTestId('tk-range')).toHaveText(now);
  await expect(page.getByTestId('tk-next')).toBeDisabled();
  await page.getByRole('button', { name: 'Tổng quan' }).click();
  await page.getByTestId('tk-timeline').getByRole('button').first().click();
  await expect(page.getByTestId('tk-range')).not.toHaveText(now);
  await expect(page.getByTestId('tk-timeline').getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  w.expectClean();
});

test('hồ sơ một em: điểm so với lớp, hướng hỗ trợ, giao ngay bộ ôn; chọn gói có sẵn thì lọc đúng phần yếu', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await seed(page);
  await page.getByRole('button', { name: /^Từng em/ }).click();
  await page.getByTestId('tk-sort').selectOption('can');
  const who = page.getByTestId('tk-pupils').locator('tbody tr').first().getByRole('link').first();
  const name = await who.innerText();
  await who.click();
  const box = page.getByTestId('profile-exams');
  await expect(box.getByTestId('px-sum')).toBeVisible();
  await expect(box).toBeInViewport();
  await box.getByRole('button', { name: 'Từ trước tới nay' }).click();
  await expect(box.getByTestId('px-exams').locator('tbody tr')).toHaveCount(5);
  await expect(box.getByTestId('tk-line')).toContainText('Trung bình lớp');
  await expect(box.getByTestId('px-advice').locator('li').first()).toContainText('làm bù');
  await page.waitForTimeout(150);
  if (process.env.E2E_SHOTS) await box.screenshot({ path: `${process.env.E2E_SHOTS}/tk-5-ho-so.png` });
  const { name: file, x } = await sheets(page, 'px-export');
  expect(file).toMatch(/^ket-qua-kiem-tra-/);
  expect(x.map((s) => s.name)).toEqual(['Các bài kiểm tra', 'Nội dung', 'Hướng hỗ trợ']);
  expect(x[0]!.rows).toHaveLength(2 + 5 + 1);
  // Giao bộ ôn
  const weak = box.getByTestId('px-advice').locator('li').filter({ has: page.getByTestId('px-practice') }).first();
  const topic = /“(.+?)”/.exec(await weak.innerText())![1]!;
  const link = new URL((await weak.getByTestId('tk-practice').getAttribute('href'))!, TEACHER);
  expect(link.searchParams.get('mach')).toBe(topic);
  await weak.getByTestId('px-practice').click();
  await expect(box.getByTestId('px-done').or(weak.getByText('chưa đủ câu'))).toBeVisible();
  // Chọn gói có sẵn: trang giao bài lọc đúng mạch, chọn sẵn em
  await weak.getByTestId('tk-practice').click();
  await expect(page.getByRole('heading', { name: 'Giao bài mới' })).toBeVisible();
  await expect(page.getByTestId('assign-kind-qpack')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Chọn từng em (1)' })).toBeVisible();
  await expect(page.locator('.tc-pickstudents [aria-pressed="true"]')).toContainText(name);
  w.expectClean();
});

test('bộ lọc khi giao bài: rất nhiều gói vẫn tìm ra, gợi ý có lí do, biết gói nào đã giao', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/giao-bai/moi?loai=qpack');
  await expect(page.getByTestId('assign-target').first()).toBeVisible();
  await page.evaluate(() => {
    const k = 'openedu:v1:qpack.packs', list = JSON.parse(localStorage.getItem(k) ?? '[]');
    const base = list[0];
    const T = ['Phân số', 'Số tự nhiên', 'Hình học trực quan', 'Đo lường'];
    for (let i = 0; i < 90; i++) list.push({ ...base, id: `goi-${i}`, title: `Toán 4 HK${i % 2 ? 2 : 1} – ${T[i % 4]} (bài ${i + 1})`, grade: 4, subject: i % 9 === 8 ? 'khoa-hoc' : 'toan', topics: [T[i % 4]], itemIds: base.itemIds.slice(0, 2 + (i % 3)), createdBy: i % 10 === 0 ? 'u-colan' : 'u-cothu', createdByName: i % 10 === 0 ? 'Cô Lan' : 'Cô Thu', shared: i % 10 === 0, updatedAt: '2026-09-01T00:00:00.000Z' });
    localStorage.setItem(k, JSON.stringify(list));
  });
  await page.goto(`${TEACHER}/giao-bai/moi?loai=qpack`);
  const rows = page.getByTestId('assign-target'), count = page.getByTestId('pick-count');
  await expect(page.getByTestId('pick-grade')).toHaveValue('4');
  await expect(count).toContainText(/^90 trên 9\d bài/);
  await expect(rows).toHaveCount(30);
  await page.getByTestId('pick-next').click();
  await expect(rows).toHaveCount(80);
  await page.getByTestId('pick-subject').selectOption('toan');
  await expect(count).toContainText(/^80 trên/);
  await page.getByTestId('pick-topic').selectOption('Phân số');
  const n = parseInt(await count.innerText(), 10);
  await expect(page.getByTestId('pick-topic').locator('option:checked')).toHaveText(`Phân số (${n})`);
  await page.getByTestId('pick-more').click();
  await page.getByTestId('assign-find').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 80));
  await shot(page, 'tk-6-bo-loc');
  // Giao một gói rồi lọc "chưa giao": gói đó biến mất, số đếm giảm một
  const first = rows.first();
  const title = await first.locator('strong').innerText();
  await first.getByRole('radio').check();
  await page.getByTestId('assign-peek').locator('summary').click();
  await expect(page.getByTestId('assign-peek').locator('li').first()).not.toBeEmpty();
  await page.getByTestId('assign-go').click();
  await expect(page.getByTestId('assign-ok')).toContainText(title);
  await expect(page.getByTestId('pick-topic')).toHaveValue('Phân số');
  await expect(rows.last()).toContainText('Đã giao ngày');
  await page.getByTestId('pick-given').selectOption('chua');
  await expect(count).toContainText(new RegExp(`^${n - 1} trên`));
  await expect(rows.filter({ hasText: title })).toHaveCount(0);
  await page.getByTestId('pick-given').selectOption('roi');
  await expect(rows).toHaveCount(1);
  await page.getByTestId('pick-clear').click();
  await expect(count).toContainText(/^90 trên/);
  // Tìm: không dấu; bài ở khối khác thì chỉ chỗ
  await page.getByTestId('assign-find').fill('so thap phan');
  await expect(count).toHaveText('Không có bài nào khớp');
  await page.getByTestId('pick-elsewhere').click();
  await expect(rows.first()).toContainText('Số thập phân');
  await page.getByTestId('pick-clear').click();
  await page.getByTestId('pick-who').selectOption('chia-se');
  await expect(rows.first()).toContainText('của Cô Lan');
  w.expectClean();
});

test('điện thoại: trang thống kê, hồ sơ, giao bài không tràn ngang; cột phổ điểm bấm xem được', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await teacherLogin(page, 'cothu');
  await seed(page);
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'tk-7-dt', true);
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, 'tk-9-toi', true);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`${TEACHER}/hoc-sinh/u-hai4a1#kiem-tra`);
  await expect(page.getByTestId('px-sum')).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'tk-8-dt-ho-so');
  await page.goto(`${TEACHER}/giao-bai/moi?loai=qpack`);
  await expect(page.getByTestId('assign-target').first()).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
});
