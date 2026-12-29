import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/** Chấm chính tả, kết quả ghi đúng lần giao, mọi loại bài trong một báo cáo (docs/CHINH_TA.md, docs/BAO_CAO_BAI_GIAO.md). */
const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }); };
const doc = <T,>(page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(`openedu:v1:${k}`) ?? 'null'), key) as Promise<T>;
const ghi = (page: Page, key: string, v: unknown) => page.evaluate(([k, x]) => localStorage.setItem(`openedu:v1:${k}`, JSON.stringify(x)), [key, v] as const);
type Ev = { userId: string; verb: string; objectType: string; objectId: string; assignmentId?: string; result?: { graded?: boolean; score?: number } };
const BAI = 'l-tnxh1-con-vat';
/** Máy chủ nội dung của gói HTML5: trả thẳng tệp trong content-host/, không cần mở thêm máy chủ. */
const moKhoGoi = (page: Page) => page.route('http://localhost:5180/**', (route) => {
  const p = new URL(route.request().url()).pathname;
  return route.fulfill({ path: fileURLToPath(new URL(`../content-host${p}`, import.meta.url)), contentType: p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
});

test('Học sinh mở bài giảng không kèm lần giao: vẫn ghi vào lần giao đang mở, câu bình chọn không tính điểm', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Minh An');
  await spaGo(page, `/bai/${BAI}`);
  await expect.poll(async () => (await doc<Ev[]>(page, 'events')).find((e) => e.verb === 'started' && e.objectId === BAI)?.assignmentId).toBe('as-2a-tnxh');
  w.expectClean();
});

test('Gói HTML5 giao riêng: em bấm làm xong, chơi tiếp được điểm thì ghi đúng lần giao, phụ huynh thấy đã xong', async ({ page }) => {
  const w = watchErrors(page);
  await moKhoGoi(page);
  await learnerLogin(page, 'Minh An');
  const list = await doc<Record<string, unknown>[]>(page, 'assignments');
  await ghi(page, 'assignments', [...list, { id: 'as-goi-html5', targetType: 'package', targetId: 'pkg-dem-tao', title: 'Đếm táo ở nhà', classId: 'c-2a', studentIds: [], openAt: new Date(Date.now() - 3_600_000).toISOString(), dueAt: new Date(Date.now() + 86_400_000).toISOString(), createdBy: 'u-colan' }]);
  await page.reload();
  await page.getByText('Đếm táo ở nhà').first().click();
  await expect(page).toHaveURL(/\/goi\/pkg-dem-tao\?giao=as-goi-html5/);
  await page.getByTestId('pkg-finish').click();
  await expect(page.getByTestId('pkg-done')).toBeVisible();
  const xong = async () => (await doc<Ev[]>(page, 'events')).filter((e) => e.verb === 'completed' && e.objectType === 'package').map((e) => [e.assignmentId, e.result?.score]);
  expect(await xong()).toEqual([['as-goi-html5', undefined]]);
  // Chơi hết 5 lượt, chọn đúng ngay: gói báo 100% thì ghi thêm điểm.
  const tro = page.frameLocator('iframe.lp-pkg__frame').frameLocator('iframe');
  for (let i = 0; i < 5; i++) {
    await expect(tro.locator('#rounds i.now')).toHaveCount(1);
    await expect(tro.locator('#rounds i.done')).toHaveCount(i);
    await tro.locator(`.basket[data-n="${await tro.locator('#num').innerText()}"]`).click();
  }
  await expect(page.getByTestId('pkg-done')).toContainText('100%');
  expect(await xong()).toEqual([['as-goi-html5', undefined], ['as-goi-html5', 1]]);
  await shot(page, 'hs-goi-html5');
  await ghi(page, 'session', { userId: 'u-phuhuynh' });
  await page.goto(`${LEARNER}/phu-huynh`);
  await expect(page.getByRole('listitem').filter({ hasText: 'Đếm táo ở nhà' })).toContainText('Đã xong · 100%');
  await expect(page.getByRole('listitem').filter({ hasText: 'Ôn tập: Vần ang, anh' })).toContainText('Chưa bắt đầu');
  w.expectClean();
});

test('Ôn thi: chọn “Sai thì nửa điểm”, em viết sai chính tả được nửa số điểm và thấy chữ viết sai', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Minh Khang');
  await page.getByTestId('home-onthi').click();
  await page.getByTestId('onthi-hub-tn').click();
  await expect(page.getByTestId('onthi-set').first()).toBeVisible();
  const sets = await doc<{ id: string; itemIds: string[]; spelling?: string }[]>(page, 'onthi.sets');
  const items = await doc<Record<string, { type: string; key?: { blanks?: Record<string, string[]> } }>>(page, 'items');
  const set = sets.find((s) => s.itemIds.some((i) => items[i]?.key?.blanks?.b1?.includes('nguồn')))!;
  await ghi(page, 'onthi.sets', sets.map((s) => (s.id === set.id ? { ...s, spelling: 'half', requires: undefined } : s)));
  await page.reload();
  const card = page.getByTestId('onthi-set').first();
  await card.getByRole('button', { name: /Bắt đầu|Làm lại/ }).click();
  await page.getByTestId('onthi-start').click();
  await page.getByLabel(`Câu ${set.itemIds.findIndex((i) => items[i]?.key?.blanks?.b1?.includes('nguồn')) + 1}, chưa làm`).click();
  await page.getByRole('textbox').first().fill('nguồng');
  await page.getByTestId('onthi-submit-open').click();
  await page.getByTestId('onthi-submit').click();
  await expect(page.getByTestId('onthi-score')).toContainText('5');
  await page.getByRole('button', { name: /Sai chính tả · 5\/10/ }).click();
  await expect(page.getByText('nguồng').first()).toBeVisible();
  await shot(page, 'hs-sai-chinh-ta');
  w.expectClean();
});

test('Thầy/cô: câu vẽ không kéo điểm xuống, xem được bài vẽ; báo cáo gộp mọi loại bài, lọc theo loại', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  const an = (await doc<{ id: string; name: string }[]>(page, 'users')).find((u) => u.name === 'Minh An')!.id;
  const at = (phut: number) => new Date(Date.now() - 3_600_000 + phut * 60_000).toISOString();
  const cau = (n: number, objectId: string, result: unknown) => ({ id: `thu-${n}`, userId: an, verb: 'answered', objectType: 'item', objectId, lessonId: BAI, assignmentId: 'as-2a-tnxh', at: at(n), result });
  const anh = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="%23cdeffd"/><circle cx="90" cy="60" r="30" fill="%23ff8a3d"/></svg>';
  await ghi(page, 'events', [...(await doc<Ev[]>(page, 'events')),
    cau(1, 'it-tnxh1-keo-noi-song', { correct: true, score: 1 }), cau(2, 'it-tnxh1-ao-va-dong', { correct: true, score: 1 }),
    cau(3, 'it-tnxh1-thich-con-gi', { graded: false, response: { choice: 'a' } }), cau(4, 'it-tnxh1-ve-con-vat', { graded: false, response: { dataUrl: anh } })]);
  await page.reload();
  await expect(page.getByTestId('side')).toBeAttached();
  await spaGo(page, '/bao-cao-bai-giao?dot=hoc-ki');
  const bang = page.getByTestId('score-table');
  const cot = bang.getByRole('columnheader').filter({ hasText: 'Con vật sống ở đâu?' });
  await expect(bang.getByRole('row').filter({ hasText: 'Minh An' })).toContainText('100');
  await cot.getByRole('link').click();
  await expect(page.getByTestId('detail-students').getByRole('row').filter({ hasText: 'Minh An' })).toContainText('100%');
  await expect(page.getByTestId('detail-questions')).toContainText('1 em đã nộp, không tính điểm');
  const lam = page.getByTestId('lesson-works');
  await lam.getByText('Em hãy vẽ một con vật').click();
  await expect(lam.getByRole('img', { name: 'Bài vẽ của em' })).toBeVisible();
  await shot(page, 'gv-bai-ve');
  // Từng câu của một em: câu có điểm ghi Đúng / Sai, bài vẽ ghi đã nộp.
  await page.getByRole('button', { name: 'Xem bài của Minh An' }).click();
  const cua = page.getByTestId('kid-work');
  await expect(cua).toContainText('Đã nộp, không tính điểm');
  await expect(cua.locator('li.is-ok').first()).toContainText('Đúng');
  await page.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  await page.getByTestId('page-back').click();

  const loai = page.getByTestId('report-kind');
  await expect(loai).toContainText('Hộp nộp bài');
  await loai.selectOption('drop');
  await expect(bang.getByRole('columnheader').getByRole('link', { name: /Con vật/ })).toHaveCount(0);
  await expect(bang.getByRole('columnheader').nth(3)).toBeVisible();
  await expect(bang).not.toContainText('Con vật sống ở đâu?');
  await loai.selectOption('');
  await shot(page, 'gv-bao-cao-gop');
  w.expectClean();
});

test('Thầy/cô: xem lại buổi trực tiếp đã dạy', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  const users = await doc<{ id: string; name: string; role: string }[]>(page, 'users');
  const an = users.find((u) => u.name === 'Minh An')!;
  const luc = new Date(Date.now() - 7_200_000).toISOString();
  await ghi(page, 'live', { 'live-thu': { sessionId: 'live-thu', pin: '123456', lessonId: BAI, slideIndex: 2, phase: 'reveal', locked: false, teams: [], participants: [{ userId: an.id, name: an.name, online: false }, { userId: 'khach', name: 'Bạn vắng' }], studentStars: { [an.id]: 2 }, updatedAt: luc } });
  await ghi(page, 'events', [...(await doc<Ev[]>(page, 'events')), { id: 'tt-1', userId: an.id, verb: 'answered', objectType: 'item', objectId: 'it-tnxh1-keo-noi-song', liveSessionId: 'live-thu', at: luc, result: { correct: true, score: 1, response: {} } }]);
  await page.reload();
  await expect(page.getByTestId('side')).toBeAttached();
  await spaGo(page, '/truc-tiep');
  await page.getByTestId('live-past').click();
  await expect(page.getByTestId('past-list')).toContainText('Con vật sống ở đâu?');
  await page.getByTestId('past-list').getByRole('button', { name: 'Xem' }).click();
  const bang = page.getByTestId('past-board');
  await expect(bang.getByRole('row').filter({ hasText: 'Minh An' })).toContainText('Đúng');
  await expect(bang.getByRole('row').filter({ hasText: 'Bạn vắng' })).toContainText('—');
  await shot(page, 'gv-buoi-da-day');
  w.expectClean();
});

test('Thầy/cô: chọn cách chấm chính tả cho bài luyện Ôn thi; gắn kĩ năng cho câu chưa có ngay lúc giao gói', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/on-thi');
  await page.getByRole('button', { name: 'Kết quả', exact: true }).first().click();
  await page.getByTestId('ot-edit').click();
  await page.getByTestId('spelling-pick').selectOption('half');
  await shot(page, 'gv-on-thi-chinh-ta');
  await page.getByTestId('ot-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByTestId('ot-edit').click();
  await expect(page.getByTestId('spelling-pick')).toHaveValue('half');
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();

  const items = await doc<Record<string, { skills?: string[] }>>(page, 'items');
  const packs = await doc<{ id: string; itemIds: string[] }[]>(page, 'qpack.packs');
  const p = packs.find((x) => x.id === 'qp-toan5-stp')!;
  for (const i of p.itemIds.slice(0, 2)) items[i] = { ...items[i], skills: [] };
  await ghi(page, 'items', items);
  await page.reload();
  await expect(page.getByTestId('side')).toBeAttached();
  await spaGo(page, '/giao-bai/moi');
  await page.getByTestId('assign-kind-qpack').click();
  await page.getByTestId('assign-target').filter({ hasText: 'Số thập phân' }).first().click();
  await expect(page.getByTestId('no-skill')).toContainText('2/10 câu chưa gắn kĩ năng');
  await page.getByTestId('skill-tag').click();
  await page.getByTestId('skill-tag-all').selectOption({ index: 1 });
  await shot(page, 'gv-gan-ki-nang');
  await page.getByTestId('skill-tag-go').click();
  await expect(page.getByTestId('no-skill')).toHaveCount(0);
  w.expectClean();
});
