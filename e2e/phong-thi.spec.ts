import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Chế độ phòng thi: toàn màn hình, nhắc và đếm khi em rời bài, mở máy ảnh không tính, tải lại trang không mất, không gợi ý, không chép
 * và dán; thầy/cô bật tắt và xem số lần. docs/PHONG_THI.md. Playwright luôn báo trang đang hiện và có tiêu điểm nên rời bài là giả lập.
 */
const EXAM = 'ex-toan4-ck1-4a';
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); } };
const cover = (page: Page) => page.getByTestId('guard-cover');
/** Giả lập tab bị ẩn, mất tiêu điểm. Tải lại trang thì trở về bình thường. */
const look = (page: Page, s: { visible: boolean; focused: boolean }) => page.evaluate(({ visible, focused }) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (visible ? 'visible' : 'hidden') });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !visible });
  document.hasFocus = () => focused;
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event(focused ? 'focus' : 'blur'));
}, s);
const leave = async (page: Page, ms: number) => {
  await look(page, { visible: false, focused: false });
  await page.waitForTimeout(ms);
  await look(page, { visible: true, focused: true });
};
const isFull = (page: Page) => page.evaluate(() => !!document.fullscreenElement);
const kinds = (page: Page) => page.evaluate(() => {
  const log = JSON.parse(localStorage.getItem('openedu:v1:guard.log') ?? '{}') as Record<string, Record<string, { kind: string; awayMs?: number }[]>>;
  return Object.values(log).flatMap((x) => Object.values(x)).flat().map((e) => e.kind);
});
/** Bật chế độ phòng thi cho đề / bài giao trong kho demo của app học sinh (hai app khác kho). */
const turnOn = (page: Page, store: string, id: string, guard: object, more: object = {}) => page.evaluate(([k, i, g, m]) => {
  const key = `openedu:v1:${k}`;
  const list = JSON.parse(localStorage.getItem(key as string)!) as { id: string }[];
  localStorage.setItem(key as string, JSON.stringify(list.map((x) => (x.id === i ? { ...x, ...(m as object), guard: g } : x))));
}, [store, id, guard, more] as const);
const ON = { on: true, maxLeaves: 0, listen: true };

async function openExam(page: Page, guard: object, more: object = {}) {
  await learnerLogin(page, 'Ngọc Lan');
  await expect(page.getByText('Kiểm tra cuối học kì I – Toán 4').first()).toBeVisible();
  await turnOn(page, 'exam.exams', EXAM, guard, more);
  await spaGo(page, `/kiem-tra/${EXAM}`);
}
const ESSAY = { essays: [{ id: 'tl1', prompt: 'Viết 3 câu kể về buổi học em thích.', points: 2, allowText: true, allowFiles: true, lines: 6 }] };

test('đề kiểm tra: bắt đầu là toàn màn hình; thoát ra thì che bài; rời bài thì nhắc và đếm; tải lại trang không mất', async ({ page }) => {
  test.setTimeout(90_000);
  const w = watchErrors(page);
  await openExam(page, ON);
  await expect(page.getByTestId('guard-note')).toBeVisible();
  await shot(page, 'pt-1-noi-quy');
  await page.getByTestId('exam-start').click();
  const bar = page.locator('.ln-ex-bar');
  await expect(bar).toBeVisible();
  await expect.poll(() => isFull(page)).toBe(true);
  await expect(cover(page)).toHaveCount(0);

  // Thoát toàn màn hình: che bài, có nút vào lại. Không tính là rời bài.
  await page.evaluate(() => document.exitFullscreen());
  await expect(cover(page)).toHaveAttribute('data-kind', 'full');
  await expect(bar).toBeHidden();
  await shot(page, 'pt-2-thoat-toan-man-hinh');
  await page.getByTestId('guard-go').click();
  await expect.poll(() => isFull(page)).toBe(true);
  await expect(bar).toBeVisible();
  expect(await kinds(page)).toEqual(['fullscreen-exit']);

  // Lỡ tay rồi quay lại ngay: không nhắc, không tính.
  await leave(page, 700);
  await page.waitForTimeout(500);
  expect(await kinds(page)).toEqual(['fullscreen-exit']);

  // Mở tab khác 3 giây: nhắc em, ghi một lần dù trang chớp ẩn hiện.
  await leave(page, 3_000);
  await expect(cover(page)).toHaveAttribute('data-kind', 'back');
  await expect(cover(page)).toContainText(/Em vừa rời bài [3-5] giây\. Đây là lần thứ 1/);
  await shot(page, 'pt-3-quay-lai');
  await leave(page, 600);
  await page.waitForTimeout(2_500);
  expect((await kinds(page)).filter((k) => k === 'hidden')).toHaveLength(1);
  await page.getByTestId('guard-go').click();
  await expect(bar).toBeVisible();

  // Bấm sang cửa sổ khác mà bài vẫn hiện: che bài, quay lại thì nhắc lần 2.
  await look(page, { visible: true, focused: false });
  await expect(cover(page)).toHaveAttribute('data-kind', 'away');
  await page.waitForTimeout(3_200);
  await look(page, { visible: true, focused: true });
  await expect(cover(page)).toContainText('lần thứ 2');
  await page.getByTestId('guard-go').click();

  // Tải lại trang: bài còn, số lần còn, không cộng thêm.
  await page.reload();
  await expect(cover(page)).toHaveAttribute('data-kind', 'start');
  await expect(cover(page)).toContainText('Mình làm bài tiếp nhé');
  await page.getByTestId('guard-go').click();
  await expect(bar).toBeVisible();
  expect((await kinds(page)).filter((k) => k === 'hidden' || k === 'blur' || k === 'left')).toHaveLength(2);
  await leave(page, 2_600);
  await expect(cover(page)).toContainText('lần thứ 3');
  await page.getByTestId('guard-go').click();

  // Nộp bài: thoát toàn màn hình, thôi theo dõi.
  await page.getByRole('button', { name: 'Nộp bài' }).first().click();
  await page.getByRole('dialog', { name: 'Nộp bài' }).getByRole('button', { name: 'Nộp bài' }).click();
  await expect(bar).toHaveCount(0);
  await expect.poll(() => isFull(page)).toBe(false);
  await leave(page, 2_600);
  await expect(cover(page)).toHaveCount(0);
  w.expectClean();
});

test('câu tự luận: chọn tệp, mở máy ảnh không tính là rời bài; không chép, không dán, không chuột phải; gõ vẫn được', async ({ page }) => {
  test.setTimeout(75_000);
  const w = watchErrors(page);
  await openExam(page, ON, ESSAY);
  await page.getByTestId('exam-start').click();
  await page.getByRole('button', { name: /tự luận, chưa làm/ }).click();
  const box = page.getByTestId('exam-essay');
  const input = box.getByTestId('exam-essay-text');
  await input.pressSequentially('Em thích giờ Toán.');
  await expect(input).toHaveValue('Em thích giờ Toán.');

  // Bấm nút chọn tệp như em bấm: hộp chọn tệp của máy che bài 4 giây, có khi thoát toàn màn hình.
  const pick = page.waitForEvent('filechooser');
  await box.getByTestId('exam-essay-file').evaluate((el: HTMLInputElement) => el.click());
  const chooser = await pick;
  await look(page, { visible: false, focused: false });
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForTimeout(4_000);
  await look(page, { visible: true, focused: true });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await chooser.setFiles({ name: 'bai-lam.png', mimeType: 'image/png', buffer: png });
  await expect(cover(page)).toHaveAttribute('data-kind', 'full');
  await expect(cover(page)).toContainText('Xong rồi!');
  await page.getByTestId('guard-go').click();
  await expect(box.locator('img')).toHaveCount(1, { timeout: 15_000 });
  await expect(input).toHaveValue('Em thích giờ Toán.');
  expect(await kinds(page)).toEqual(['picker']);

  // Chép, dán, chuột phải, kéo chọn đề.
  const blocked = await page.evaluate(() => {
    const t = document.querySelector('[data-testid="exam-essay-text"]')!;
    const p = document.querySelector('[data-testid="exam-essay"] p') ?? document.querySelector('[data-testid="exam-essay"]')!;
    const fire = (el: Element, e: Event) => { el.dispatchEvent(e); return e.defaultPrevented; };
    const o = { bubbles: true, cancelable: true };
    return {
      paste: fire(t, new ClipboardEvent('paste', o)), copy: fire(p, new ClipboardEvent('copy', o)), menu: fire(p, new MouseEvent('contextmenu', o)), select: fire(p, new Event('selectstart', o)),
      drop: fire(t, new DragEvent('drop', o)), selectInBox: fire(t, new Event('selectstart', o)),
    };
  });
  expect(blocked).toEqual({ paste: true, copy: true, menu: true, select: true, drop: true, selectInBox: false });
  await expect(page.getByText('Em tự gõ câu trả lời nhé', { exact: false })).toBeVisible();
  expect((await kinds(page)).filter((k) => k === 'copy')).toHaveLength(1);
  await expect(page.locator('html')).toHaveAttribute('translate', 'no');
  w.expectClean();
});

test('thầy/cô đặt giới hạn: rời quá số lần thì máy thu bài, bài đã làm vẫn được chấm', async ({ page }) => {
  test.setTimeout(75_000);
  const w = watchErrors(page);
  await openExam(page, { ...ON, maxLeaves: 1, listen: false });
  await page.getByTestId('exam-start').click();
  await expect(page.locator('.ln-ex-bar')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/ln-guarded--quiet/);
  await leave(page, 2_600);
  await expect(cover(page)).toContainText('Em rời bài thêm 1 lần nữa thì máy thu bài');
  await page.getByTestId('guard-go').click();
  await page.waitForTimeout(2_300);
  await leave(page, 2_600);
  await expect(page.getByText('Máy thu bài nhé').or(page.locator('.ln-ex-done, [data-testid="exam-done"]')).first()).toBeVisible();
  await expect(page.locator('.ln-ex-bar')).toHaveCount(0, { timeout: 15_000 });
  await expect(cover(page)).toHaveCount(0);
  w.expectClean();
});

test('máy không có toàn màn hình (iPhone): vẫn làm bài, vẫn theo dõi rời trang', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => { Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }); });
  await openExam(page, ON);
  await page.getByTestId('exam-start').click();
  await expect(page.locator('.ln-ex-bar')).toBeVisible();
  await expect(cover(page)).toHaveCount(0);
  expect(await isFull(page)).toBe(false);
  await leave(page, 2_600);
  await expect(cover(page)).toContainText('lần thứ 1');
  await page.getByTestId('guard-go').click();
  await expect(page.locator('.ln-ex-bar')).toBeVisible();
  expect((await kinds(page)).sort()).toEqual(['hidden', 'no-fullscreen']);
});

test('gói câu hỏi: bật thì mất nút gợi ý dù bài cho gợi ý, vẫn đủ nhắc và đếm', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Minh Khang');
  const id = await page.evaluate(() => (JSON.parse(localStorage.getItem('openedu:v1:assignments')!) as { id: string; title: string }[]).find((a) => a.title === 'Ôn tập số thập phân')!.id);
  await turnOn(page, 'assignments', id, ON);
  await page.getByText('Ôn tập số thập phân').first().click();
  await expect(page.getByTestId('guard-note')).toBeVisible();
  await page.getByTestId('qp-start').click();
  await expect(page.getByRole('timer')).toBeVisible();
  await expect.poll(() => isFull(page)).toBe(true);
  await expect(page.getByTestId('qp-hint')).toHaveCount(0);
  await leave(page, 2_600);
  await expect(cover(page)).toContainText('lần thứ 1');
  await page.getByTestId('guard-go').click();
  await page.getByRole('radio', { name: '23,07', exact: true }).click();
  await page.getByTestId('qp-submit-open').click();
  await page.getByTestId('qp-submit').click();
  await expect(page.getByTestId('qp-score')).toContainText('/10 điểm');
  expect(await isFull(page)).toBe(false);
  w.expectClean();
});

test('bài giảng: em đọc cách làm rồi mới bắt đầu; không bật thì vào thẳng như cũ', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Ngọc Lan');
  const a = await page.evaluate(() => {
    const uid = (JSON.parse(localStorage.getItem('openedu:v1:users')!) as { id: string; name: string; classId?: string }[]).find((u) => u.name.endsWith('Ngọc Lan'))!;
    const x = (JSON.parse(localStorage.getItem('openedu:v1:assignments')!) as { id: string; targetType: string; targetId: string; classId: string; studentIds: string[] }[])
      .find((y) => y.targetType === 'lesson' && (y.studentIds.includes(uid.id) || (!y.studentIds.length && y.classId === uid.classId)))!;
    return { id: x.id, lesson: x.targetId };
  });
  await spaGo(page, `/bai/${a.lesson}?giao=${a.id}`);
  await expect(page.locator('.ln-pt')).toBeVisible({ timeout: 15_000 });
  await expect(cover(page)).toHaveCount(0);
  await spaGo(page, '/');
  await turnOn(page, 'assignments', a.id, ON);
  await page.reload();
  await spaGo(page, `/bai/${a.lesson}?giao=${a.id}`);
  await expect(cover(page)).toHaveAttribute('data-kind', 'start');
  await expect(cover(page)).toContainText('Bắt đầu làm bài');
  await shot(page, 'pt-4-bai-giang');
  await page.getByTestId('guard-go').click();
  await expect(cover(page)).toHaveCount(0);
  await expect.poll(() => isFull(page)).toBe(true);
  await leave(page, 2_600);
  await expect(cover(page)).toContainText('lần thứ 1');
  w.expectClean();
});

test('thầy/cô: đề mới bật sẵn, bài giao tắt sẵn; bật khi giao và khi sửa; đề cũ không tự đổi', async ({ page }) => {
  test.setTimeout(75_000);
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/de-kiem-tra');
  await page.getByRole('button', { name: 'Ra đề', exact: true }).first().click();
  await expect(page.getByTestId('guard-on')).toBeChecked();
  await expect(page.getByTestId('guard-limit')).toHaveValue('0');
  await spaGo(page, '/de-kiem-tra');
  await expect(page.getByTestId('exam-dup').first()).toBeVisible();
  await spaGo(page, `/de-kiem-tra/${EXAM}/sua`);
  await expect(page.getByTestId('guard-on')).not.toBeChecked();
  await page.getByTestId('guard-on').check();
  await page.getByTestId('guard-limit').selectOption('3');
  await shot(page, 'pt-gv-1-soan-de');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByText('Đã giao đề.', { exact: false })).toBeVisible();
  const saved = (k: string) => page.evaluate((x) => (JSON.parse(localStorage.getItem(`openedu:v1:${x}`)!) as { id: string; guard?: unknown }[]).map((y) => y.guard ?? null), k);
  expect(await saved('exam.exams')).toContainEqual({ on: true, maxLeaves: 3, listen: true });

  await spaGo(page, '/giao-bai/moi?bai=l-toan4-phan-so');
  await expect(page.getByTestId('guard-on')).not.toBeChecked();
  await page.getByTestId('guard-on').check();
  await expect(page.getByTestId('guard-limit')).toHaveCount(0); // bài giảng không có nộp bài
  await shot(page, 'pt-gv-4-giao-bai');
  await page.getByTestId('assign-go').click();
  await expect(page.getByTestId('assign-ok')).toBeVisible();
  expect(await saved('assignments')).toContainEqual({ on: true, maxLeaves: 0, listen: true });
  w.expectClean();
});

test('thầy/cô xem kết quả: số lần, từng lần lúc nào, bao lâu, tổng thời gian', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/de-kiem-tra');
  await expect(page.locator('.tc-card--flush tbody tr')).toHaveCount(1);
  await page.evaluate((id) => {
    const get = <T,>(k: string) => JSON.parse(localStorage.getItem(`openedu:v1:${k}`)!) as T;
    const exams = get<{ id: string }[]>('exam.exams').map((e) => (e.id === id ? { ...e, guard: { on: true, maxLeaves: 0, listen: true } } : e));
    localStorage.setItem('openedu:v1:exam.exams', JSON.stringify(exams));
    const hai = get<{ id: string; name: string }[]>('users').find((u) => u.name.endsWith('Minh Hải'))!;
    const run = get<{ id: string; examId: string; studentId: string }[]>('exam.attempts').find((a) => a.examId === id && a.studentId === hai.id)!;
    const at = (s: number) => new Date(Date.now() - 3_600_000 + s * 1000).toISOString();
    localStorage.setItem('openedu:v1:guard.log', JSON.stringify({ [`exam:${id}`]: { [hai.id]: [
      { cid: 'a1', kind: 'hidden', at: at(0), awayMs: 65_000, attemptId: run.id, part: 1 }, { cid: 'a2', kind: 'picker', at: at(100), awayMs: 20_000, attemptId: run.id, part: 1 },
      { cid: 'a3', kind: 'blur', at: at(200), awayMs: 15_000, attemptId: run.id, part: 1 }, { cid: 'a4', kind: 'hidden', at: at(300), awayMs: 9_000, attemptId: 'lan-khac', part: 2 },
    ] } }));
  }, EXAM);
  await spaGo(page, `/de-kiem-tra/${EXAM}/ket-qua`);
  const row = page.locator('tr').filter({ hasText: 'Minh Hải' });
  await expect(row).toContainText('Rời bài 2 lần, tổng 1 phút 20 giây');
  await expect(page.locator('tr').filter({ hasText: 'Hoài Nam' })).not.toContainText('Rời bài');
  await shot(page, 'pt-gv-2-ket-qua');
  await row.getByRole('button', { name: /Chi tiết|Xem/ }).first().click();
  const log = page.getByTestId('guard-timeline');
  await expect(log.locator('.tc-guard-list li')).toHaveCount(3);
  await expect(log).toContainText('Mở máy ảnh, chọn tệp hoặc xin micro (không tính)');
  await expect(log).toContainText('1 phút 5 giây');
  await shot(page, 'pt-gv-3-tung-lan');
  w.expectClean();
});

test('ôn thi được giao: bắt đầu vòng là toàn màn hình, rời thì nhắc, nộp xong thôi theo dõi', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Minh Khang');
  const card = page.getByTestId('onthi-asg-card').filter({ hasText: 'Ôn thi Trạng Nguyên – Tuần 1' });
  await expect(card).toBeVisible();
  const id = await page.evaluate(() => (JSON.parse(localStorage.getItem('openedu:v1:onthi.assignments')!) as { id: string; title: string }[]).find((a) => a.title === 'Ôn thi Trạng Nguyên – Tuần 1')!.id);
  await turnOn(page, 'onthi.assignments', id, ON);
  await card.click();
  await page.getByRole('button', { name: 'Bắt đầu vòng 1' }).click();
  await expect(page.getByTestId('guard-note')).toBeVisible();
  await page.locator('#ot-typing').fill('Trạng nguyên');
  await page.getByTestId('onthi-start').click();
  await expect(page.getByRole('timer')).toBeVisible();
  await expect.poll(() => isFull(page)).toBe(true);
  await leave(page, 2_600);
  await expect(cover(page)).toContainText('lần thứ 1');
  await page.getByTestId('guard-go').click();
  await page.getByRole('radio', { name: 'chăm chỉ' }).click();
  await page.getByTestId('onthi-submit-open').click();
  await page.getByTestId('onthi-submit').click();
  await expect(page.getByTestId('onthi-score')).toBeVisible();
  await expect.poll(() => isFull(page)).toBe(false);
  await expect(cover(page)).toHaveCount(0);
  expect(await kinds(page)).toEqual(['hidden']);
  w.expectClean();
});

test('gói HTML5: em đọc cách làm rồi mới bắt đầu; bấm vào trò chơi không phải là rời bài', async ({ page }) => {
  const w = watchErrors(page);
  // Máy chủ nội dung của gói: trả thẳng tệp trong content-host/.
  await page.route('http://localhost:5180/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    return route.fulfill({ path: fileURLToPath(new URL(`../content-host${p}`, import.meta.url)), contentType: p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  });
  await learnerLogin(page, 'Ngọc Lan');
  await page.evaluate((g) => {
    const list = JSON.parse(localStorage.getItem('openedu:v1:assignments')!) as Record<string, unknown>[];
    const base = list.find((x) => x.id === 'as-4a-phan-so')!;
    localStorage.setItem('openedu:v1:assignments', JSON.stringify([...list, { ...base, id: 'as-goi-thu', targetType: 'package', targetId: 'pkg-dem-tao', title: 'Trò chơi thử', guard: g }]));
  }, ON);
  await page.reload();
  await spaGo(page, '/goi/pkg-dem-tao?giao=as-goi-thu');
  await expect(cover(page)).toHaveAttribute('data-kind', 'start');
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.getByTestId('guard-go').click();
  await expect.poll(() => isFull(page)).toBe(true);
  const tro = page.frameLocator('iframe.lp-pkg__frame').frameLocator('iframe');
  await tro.locator(`.basket[data-n="${await tro.locator('#num').innerText()}"]`).click();
  await expect(tro.locator('#rounds i.done')).toHaveCount(1);
  await page.waitForTimeout(4_000);
  await expect(cover(page)).toHaveCount(0);
  expect(await kinds(page)).toEqual([]);
  await leave(page, 2_600);
  await expect(cover(page)).toContainText('lần thứ 1');
  w.expectClean();
});

test('thầy/cô xem lần rời bài ở kết quả bài giảng', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await page.evaluate((g) => {
    const get = <T,>(k: string) => JSON.parse(localStorage.getItem(`openedu:v1:${k}`)!) as T;
    localStorage.setItem('openedu:v1:assignments', JSON.stringify(get<{ id: string }[]>('assignments').map((x) => (x.id === 'as-4a-phan-so' ? { ...x, guard: g } : x))));
    const lan = get<{ id: string; name: string }[]>('users').find((u) => u.name.endsWith('Ngọc Lan'))!;
    const e = (cid: string, kind: string, awayMs: number) => ({ cid, kind, at: new Date(Date.now() - 600_000).toISOString(), awayMs });
    localStorage.setItem('openedu:v1:guard.log', JSON.stringify({ 'asg:as-4a-phan-so': { [lan.id]: [e('l1', 'hidden', 12_000), e('l2', 'picker', 30_000)] } }));
  }, ON);
  await spaGo(page, '/giao-bai/xem/as-4a-phan-so');
  const row = (name: string) => page.getByTestId('detail-students').getByRole('row').filter({ hasText: name });
  await expect(row('Ngọc Lan').getByTestId('guard-cell')).toHaveText('Rời bài 1 lần, tổng 12 giây');
  await expect(row('Minh Hải').getByTestId('guard-cell')).toHaveCount(0);
  await row('Ngọc Lan').getByTestId('guard-cell').click();
  await expect(page.getByTestId('guard-timeline')).toContainText('không tính');
  await shot(page, 'pt-gv-7-bai-giang');
  w.expectClean();
});

test('thầy/cô xem lần rời bài ở gói câu hỏi, ôn thi; sửa bài ôn thi thì tắt được', async ({ page }) => {
  test.setTimeout(75_000);
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/on-thi');
  await expect(page.getByRole('heading', { name: 'Ôn thi', exact: true })).toBeVisible();
  // Dữ liệu mẫu của ôn thi chỉ được ghi khi danh sách bài nạp xong, sau tiêu đề trang một nhịp.
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('openedu:v1:onthi.assignments'))).toBe(true);
  const ot = await page.evaluate((g) => {
    const get = <T,>(k: string) => JSON.parse(localStorage.getItem(`openedu:v1:${k}`)!) as T;
    const put = (k: string, v: unknown) => localStorage.setItem(`openedu:v1:${k}`, JSON.stringify(v));
    const asg = get<{ id: string; classId: string; targetType: string }[]>('assignments');
    put('assignments', asg.map((x) => (x.id === 'as-5a-qpack' ? { ...x, guard: g } : x)));
    const list = get<{ id: string; title: string }[]>('onthi.assignments');
    const on = list.find((x) => x.title === 'Ôn thi Trạng Nguyên – Tuần 1')!;
    put('onthi.assignments', list.map((x) => (x.id === on.id ? { ...x, guard: g } : x)));
    const khang = get<{ id: string; name: string }[]>('users').find((u) => u.name.endsWith('Minh Khang'))!;
    const e = (cid: string, part: number) => ({ cid, kind: 'hidden', at: new Date(Date.now() - 600_000 + part * 1000).toISOString(), awayMs: 12_000, attemptId: `a${part}`, part });
    put('guard.log', { 'asg:as-5a-qpack': { [khang.id]: [e('q1', 1), e('q2', 2)] }, [`onthi:${on.id}`]: { [khang.id]: [e('o1', 1)] } });
    return on.id;
  }, { ...ON, maxLeaves: 5 });
  await spaGo(page, '/giao-bai/goi/as-5a-qpack');
  const row = page.getByTestId('qp-progress').locator('tr').filter({ hasText: 'Minh Khang' });
  await expect(row.getByTestId('guard-cell')).toHaveText('Rời bài 2 lần, tổng 24 giây');
  await row.getByTestId('guard-cell').click();
  await expect(page.getByTestId('guard-timeline')).toContainText('Lần 2');
  await shot(page, 'pt-gv-5-goi');
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).last().click();
  await spaGo(page, `/on-thi/giao/${ot}`);
  const r2 = page.getByRole('row').filter({ hasText: 'Minh Khang' });
  await expect(r2.getByTestId('guard-cell')).toHaveText('Rời bài 1 lần, tổng 12 giây');
  await expect(page.getByText('rời bài quá 5 lần thì thu bài', { exact: false })).toBeVisible();
  await shot(page, 'pt-gv-6-on-thi');
  // Sửa bài ôn thi đã giao: thấy đúng lựa chọn, tắt được.
  await page.getByRole('button', { name: /^Sửa/ }).first().click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByTestId('guard-on')).toBeChecked();
  await expect(dlg.getByTestId('guard-limit')).toHaveValue('5');
  await dlg.getByTestId('guard-on').uncheck();
  await dlg.getByTestId('ot-asg-save').click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText('rời bài quá 5 lần thì thu bài', { exact: false })).toHaveCount(0);
  w.expectClean();
});
