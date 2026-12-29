import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, navGo, navLabels, spaGo, teacherLogin, TEACHER, watchErrors } from './helpers';

// docs/PHAN_QUYEN.md.

const row = (page: Page, key: string) => page.getByTestId(`pq-${key}`);

test('chủ nhiệm: tắt cả lớp, chỉ mở cho một em, rồi mở lại', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await navGo(page, 'lop', 'Phân quyền');
  const r = row(page, 'dau-truong');
  await expect(r).toContainText('Cả lớp vào được.');
  await r.getByRole('button', { name: 'Tắt' }).click();
  await expect(r).toContainText('Cả lớp không vào được.');
  await r.getByRole('button', { name: 'Một số em…' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('Em mới vào lớp 2A sẽ chưa vào được.');
  const first = dlg.getByRole('listitem').first();
  const name = (await first.innerText()).trim();
  await first.getByRole('checkbox').check();
  await dlg.getByTestId('pq-save').click();
  await expect(dlg).toHaveCount(0);
  await expect(r).toContainText(`Chỉ ${name}.`);
  await r.getByRole('button', { name: 'Cả lớp' }).click();
  await expect(r).toContainText('Cả lớp vào được.');
  // Quản trị trường không hiện phần chọn cho giáo viên ở tài khoản này.
  await expect(page.getByRole('button', { name: 'Học sinh cả trường' })).toHaveCount(0);
  w.expectClean();
});

test('quản trị tắt cho cả trường thì lớp không tự mở lại được; tắt mục của giáo viên thì mục đó biến mất', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/phan-quyen?the=truong');
  await row(page, 'cua-hang').getByRole('button', { name: 'Tắt' }).click();
  await expect(row(page, 'cua-hang')).toContainText('Không học sinh nào vào được.');
  await page.getByRole('button', { name: 'Giáo viên', exact: true }).click();
  await row(page, 'truc-tiep').getByRole('button', { name: 'Tắt' }).click();
  await expect(row(page, 'truc-tiep')).toContainText('Không giáo viên nào dùng được.');
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await teacherLogin(page, 'colan');
  // Mục đã tắt biến khỏi cả bảng của nhóm lẫn phần Hay dùng (mục này ghim sẵn)
  const labels = await navLabels(page);
  expect(labels).toContain('Bài giảng');
  expect(labels).not.toContain('Trực tiếp');
  await expect(page.getByTestId('nav-pins').getByRole('link', { name: 'Trực tiếp' })).toHaveCount(0);
  await expect(page.getByTestId('nav-pins').getByRole('link', { name: 'Giao bài & kết quả' })).toBeVisible();
  await spaGo(page, '/truc-tiep');
  await expect(page.getByTestId('feature-off')).toContainText('Quản trị chưa mở mục Trực tiếp');
  await spaGo(page, '/phan-quyen');
  await expect(row(page, 'cua-hang')).toContainText('Quản trị đang tắt với học sinh cả trường.');
  await expect(row(page, 'cua-hang').getByRole('button', { name: 'Cả lớp' })).toBeDisabled();
  w.expectClean();
});

test('từ Ứng dụng kết nối, Trang học mở thẳng phần Ai được vào', async ({ page }) => {
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/ung-dung');
  await page.getByTestId('app-who-luyen-chu').click();
  await expect(row(page, 'app:luyen-chu')).toHaveClass(/is-focus/);
  await expect(page).toHaveURL(`${TEACHER}/phan-quyen?muc=app%3Aluyen-chu`);
});

test('học sinh: phần đã tắt biến mất, mở bằng đường dẫn thì báo rõ, bài được giao vẫn mở', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page);
  const tabs = page.getByRole('navigation').last();
  await expect(page.getByTestId('home-onthi')).toBeVisible();
  await expect(tabs.getByText('Chơi', { exact: true })).toBeVisible();
  // Hai app dùng thử ở hai địa chỉ nên không chung dữ liệu: ghi thẳng quyền của lớp vào bộ nhớ app học sinh.
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('users'))!;
    const classId = (JSON.parse(localStorage.getItem(k)!) as { name: string; classId?: string }[]).find((u) => u.name === 'Minh An')!.classId;
    const off = (key: string) => ({ who: 'lop', id: classId, key, allow: false, by: 'u-colan' });
    localStorage.setItem(k.replace(/users$/, 'quyen'), JSON.stringify([off('dau-truong'), off('on-thi'), off('thao-luan')]));
  });
  await page.goto(`${LEARNER}/`);
  await expect(page.getByText('Chào Minh An!')).toBeVisible();
  await expect(tabs.getByText('Chơi', { exact: true })).toHaveCount(0);
  await expect(tabs.getByText('Học', { exact: true })).toBeVisible();
  await expect(page.getByTestId('home-onthi')).toHaveCount(0);
  await expect(page.getByTestId('home-discuss')).toHaveCount(0);
  await spaGo(page, '/choi/thap');
  await expect(page.getByTestId('not-open')).toContainText('Phần này thầy/cô chưa mở cho em');
  await spaGo(page, '/on-thi');
  await expect(page.getByTestId('not-open')).toBeVisible();
  await spaGo(page, '/on-thi/giao/khong-co');
  await expect(page.getByTestId('not-open')).toHaveCount(0);
  w.expectClean();
});
