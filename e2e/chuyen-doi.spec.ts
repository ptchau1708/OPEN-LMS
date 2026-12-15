import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Chuyển đổi từ app cũ (docs/CUTOVER.md mục 8): nút "Mở app cũ" theo VITE_LEGACY_URL (tools/e2e.mjs đặt sẵn),
 * cổng phụ huynh trước liên kết ra ngoài trong app Android/iOS, bài kiểm tra chuyển sang hiện nhãn "Từ app cũ"
 * và không có nộp lại / chấm lại AI / trả lại cho HS.
 */
const OLD = 'https://app-cu.example/';
const TASK = 'v1ex_42';
const TITLE = '[App cũ] Kiểm tra giữa kì I';

/** Tên miền .example không có thật: trả trang giả để tab mới / chuyển trang không phải chờ mạng. */
async function fakeOldApp(page: Page) {
  await page.context().route(`${OLD}**`, (r) => r.fulfill({ contentType: 'text/html', body: '<title>App cũ</title><h1>App cũ</h1>' }));
}

/** Biến một bài nộp mẫu thành bài chuyển từ app cũ, giống tools/migrate-v1/06_history.sql (bài giao v1ex_…, model v1:…). */
async function makeLegacy(page: Page, subId: string) {
  await page.evaluate(({ subId, task, title }) => {
    const key = (n: string) => `openedu:v1:${n}`;
    const read = (n: string): unknown => JSON.parse(localStorage.getItem(key(n)) ?? 'null');
    const write = (n: string, v: unknown) => localStorage.setItem(key(n), JSON.stringify(v));
    const subs = read('submissions') as { id: string; taskId: string }[];
    const sub = subs.find((s) => s.id === subId)!;
    const tasks = read('workTasks') as { id: string; dueAt?: string }[];
    const { dueAt: _due, ...base } = tasks.find((t) => t.id === sub.taskId)!;
    write('workTasks', [...tasks, { ...base, id: task, title, allowPhoto: false, prompt: { text: 'Bài kiểm tra đã làm trên app cũ (OpenLMS). Chỉ xem lại điểm.' } }]);
    sub.taskId = task;
    write('submissions', subs);
    const grades = read('aiGrades') as Record<string, { model: string }>;
    if (grades[subId]) { grades[subId].model = 'v1:diem-cu'; write('aiGrades', grades); }
  }, { subId, task: TASK, title: TITLE });
  await page.reload();
}

/** Hộp chúc mừng huy hiệu (app HS) có thể hiện lại sau khi tải trang — đóng nếu có (như learnerLogin). */
async function closeBadgePop(page: Page) {
  const pop = page.getByRole('dialog').filter({ hasText: /huy hiệu/i });
  if (await pop.waitFor({ state: 'visible', timeout: 2500 }).then(() => true, () => false)) {
    await pop.getByRole('button').last().click();
    await expect(pop).toBeHidden();
  }
}

test('GV: menu tài khoản có "Mở app cũ"; bài từ app cũ có nhãn, không chấm lại AI / trả lại / sửa đề', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await page.locator('.tc-user__btn').click();
  const link = page.getByTestId('menu-legacy');
  await expect(link).toHaveText(/Mở app cũ/);
  await expect(link).toHaveAttribute('href', OLD);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);

  // Bài AI đã chấm, chờ duyệt (Đăng Khoa) → bài từ app cũ
  await makeLegacy(page, 'sub-toan4-khoa');
  await spaGo(page, '/cham-bai/sub-toan4-khoa');
  const panel = page.locator('.tc-gradepanel');
  await expect(panel.getByTestId('legacy-badge')).toHaveText('Từ app cũ');
  await expect(panel.getByText('v1:diem-cu')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Chấm lại bằng AI' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Trả lại cho HS' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Tự chấm' })).toBeVisible();
  // Tự chấm cũng không có "Trả lại cho HS"
  await panel.getByRole('button', { name: 'Tự chấm' }).click();
  const manual = page.getByRole('region', { name: 'Tự chấm' });
  await expect(manual.getByRole('button', { name: 'Lưu & duyệt' })).toBeVisible();
  await expect(manual.getByRole('button', { name: 'Trả lại cho HS' })).toHaveCount(0);
  await manual.getByRole('button', { name: 'Quay lại bản AI' }).click();
  // Duyệt điểm cũ vẫn được
  await page.locator('.tc-gradepanel').getByRole('button', { name: 'Duyệt', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Đã duyệt');

  // Danh sách bài viết: thẻ bài cũ có nhãn, không có Sửa / chia sẻ; bài thường vẫn có
  await spaGo(page, '/bai-viet?lop=c-4a');
  const card = page.locator('.tc-taskcard').filter({ hasText: TITLE });
  await expect(card.getByTestId('legacy-badge')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Sửa' })).toHaveCount(0);
  await expect(card.getByRole('link', { name: 'Xem bài nộp' })).toBeVisible();
  await expect(page.locator('.tc-taskcard').filter({ hasNotText: TITLE }).first().getByRole('button', { name: 'Sửa' })).toBeVisible();
  w.expectClean();
});

test('HS (web): "Mở app cũ" mở thẻ mới; bài từ app cũ không ở Hôm nay, chỉ xem lại điểm', async ({ page }) => {
  const w = watchErrors(page);
  await fakeOldApp(page);
  await learnerLogin(page, 'Minh Hải');
  await makeLegacy(page, 'sub-toan4-hai');
  await closeBadgePop(page);

  // Hôm nay: không có bài cũ trong mục Bài viết
  await expect(page.getByText(`Chào Minh Hải!`)).toBeVisible();
  await expect(page.getByText(TITLE)).toHaveCount(0);

  await spaGo(page, '/toi');
  const popup = page.waitForEvent('popup');
  await page.getByTestId('legacy-app').click();
  const tab = await popup;
  await tab.waitForLoadState();
  expect(tab.url()).toBe(OLD);
  await tab.close();
  await expect(page).toHaveURL(`${LEARNER}/toi`);

  // Trang Tôi › Bài viết của em → bài cũ: nhãn, mức + điểm, không có ô nộp
  await page.locator('.ln-wgal__item').filter({ hasText: TITLE }).click();
  const box = page.getByTestId('legacy-work');
  await expect(box).toContainText('Từ app cũ');
  await expect(box).toContainText('chỉ xem lại điểm');
  await expect(page.locator('.ln-wlegacy__score')).toContainText('/');
  await expect(page.getByRole('button', { name: /Nộp/ })).toHaveCount(0);
  await expect(page.locator('.ln-fb-stars')).toHaveCount(0);
  w.expectClean();
});

test('HS (app Android/iOS): "Mở app cũ" phải qua cổng phụ huynh', async ({ page }) => {
  const w = watchErrors(page);
  await fakeOldApp(page);
  // Capacitor gắn window.Capacitor trong app cài từ cửa hàng
  await page.addInitScript(() => { (window as unknown as { Capacitor: unknown }).Capacitor = { isNativePlatform: () => true }; });
  await learnerLogin(page, 'Minh Hải');
  await spaGo(page, '/toi');
  await page.getByTestId('legacy-app').click();
  const gate = page.getByRole('dialog', { name: 'Dành cho bố mẹ' });
  await expect(gate).toContainText('Để mở app cũ');
  // Quay lại: đóng cổng, vẫn ở trang Tôi
  await gate.getByRole('button', { name: 'Quay lại' }).click();
  await expect(gate).toHaveCount(0);
  await expect(page).toHaveURL(`${LEARNER}/toi`);

  await page.getByTestId('legacy-app').click();
  // Trả lời sai → phép tính mới, chưa rời app
  await page.keyboard.type('1');
  await gate.getByRole('button', { name: 'Mở' }).click();
  await expect(gate).toContainText('Chưa đúng');
  await expect(page).toHaveURL(`${LEARNER}/toi`);
  // Trả lời đúng → rời app sang app cũ (Capacitor mở bằng trình duyệt của máy)
  const q = (await gate.locator('.ln-gate__q').textContent()) ?? '';
  const [a, b] = (q.match(/(\d+)\s*\+\s*(\d+)/) ?? []).slice(1).map(Number);
  await page.keyboard.type(String(a + b));
  await gate.getByRole('button', { name: 'Mở' }).click();
  await expect(page).toHaveURL(OLD);
  w.expectClean();
});
