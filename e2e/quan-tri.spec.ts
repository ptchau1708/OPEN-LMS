import { expect, test, type Page } from '@playwright/test';
import { LEARNER, TEACHER, learnerLogin, navLabels, openNav, spaGo, teacherLogin, watchErrors } from './helpers';

/** Trang quản trị: giao diện, nội dung toàn trường, nhật ký, thùng rác; app học sinh nhận cài đặt. docs/QUAN_TRI.md */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64');
const side = (page: Page) => page.getByRole('navigation', { name: 'Điều hướng chính' });
const go = async (page: Page, path: string) => { await spaGo(page, `/quan-tri${path}`); await expect(page.locator('main h1')).toBeVisible(); };
const save = async (page: Page) => { await page.getByTestId('qt-save').click(); await expect(page.getByTestId('qt-done')).toContainText('Đã lưu'); };

test('bảng quản trị: mọi đường dẫn mở đúng trang; giáo viên không vào được', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await go(page, '');
  await expect(page.locator('main h1')).toHaveText('Bảng quản trị');
  await expect(page.getByTestId('qt-home')).toContainText('người mới chờ duyệt tài khoản');
  const links = await page.locator('.qt-places a, .qt-counts a').evaluateAll((l) => [...new Set(l.map((a) => a.getAttribute('href')!))]);
  expect(links.length).toBeGreaterThan(20);
  for (const l of links) {
    await spaGo(page, l);
    await expect(page.locator('main h1').first(), l).toBeVisible();
    await expect(page.locator('main'), l).not.toContainText(/Không tìm thấy trang|Trang này gặp lỗi/);
  }
  w.expectClean();
  await page.goto(`${TEACHER}/`);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/session/i.test(k)) localStorage.removeItem(k); });
  await teacherLogin(page, 'cothu').catch(async () => { await page.reload(); });
  await page.goto(`${TEACHER}/quan-tri/noi-dung`);
  await expect(page.getByTestId('nd-table')).toHaveCount(0);
});

test('tên, logo, màu: xem trước, lưu, hoàn tác; trang đăng nhập có lời nhắn', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await go(page, '/giao-dien');
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--p-accent').trim());
  const old = await accent();
  await page.getByTestId('br-name').fill('Tiểu học Hoa Mai');
  await page.getByTestId('br-logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByAltText('Logo đang chọn')).toBeVisible();
  await page.getByRole('group', { name: 'Màu app giáo viên' }).getByRole('button', { name: 'Xanh lá' }).click();
  await page.getByTestId('br-note').fill('Quên mật khẩu thì hỏi thầy cô chủ nhiệm.');
  await save(page);
  await expect(side(page).locator('xpath=ancestor::aside[1]')).toContainText('Tiểu học Hoa Mai');
  await expect(page).toHaveTitle(/Tiểu học Hoa Mai/);
  expect(await accent()).not.toBe(old);
  await page.getByTestId('qt-undo').click();
  await expect(page.getByTestId('qt-done')).toContainText('Đã trả');
  await expect(page.getByTestId('br-name')).toHaveValue('');
  expect(await accent()).toBe(old);
  await expect(page).not.toHaveTitle(/Hoa Mai/);
  // Tệp không phải ảnh thì báo, không đổi gì.
  await page.getByTestId('br-logo').setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await expect(page.getByText('Chọn ảnh PNG, JPG hoặc WebP.')).toBeVisible();
  w.expectClean();
});

test('đang sửa dở mà rời trang thì quay lại vẫn còn', async ({ page }) => {
  await teacherLogin(page, 'admin');
  await go(page, '/giao-dien');
  await page.getByTestId('br-name').fill('Đang gõ dở');
  await go(page, '/nhat-ky');
  await go(page, '/giao-dien');
  await expect(page.getByTestId('br-name')).toHaveValue('Đang gõ dở');
  await expect(page.getByText('Có phần đang sửa dở từ lần trước.')).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ thay đổi' }).click();
  await expect(page.getByTestId('br-name')).toHaveValue('');
});

test('bảng tin: thiếu thông tin thì chưa lưu được; hiện cho giáo viên, tắt được', async ({ page }) => {
  await teacherLogin(page, 'admin');
  await go(page, '/giao-dien?the=bang-tin');
  await page.getByTestId('bn-add').click();
  await expect(page.getByTestId('qt-save')).toBeDisabled();
  await page.getByTestId('bn-text').fill('Họp hội đồng 14 giờ thứ Sáu.');
  await page.getByTestId('bn-card').getByPlaceholder('https://…').fill('javascript:alert(1)');
  await expect(page.getByText('Địa chỉ phải bắt đầu bằng https://')).toBeVisible();
  await expect(page.getByTestId('qt-save')).toBeDisabled();
  await page.getByTestId('bn-card').getByPlaceholder('https://…').fill('');
  await save(page);
  const news = page.getByTestId('site-banner');
  await expect(news).toContainText('Họp hội đồng 14 giờ thứ Sáu.');
  await page.getByRole('checkbox', { name: 'Bật' }).uncheck();
  await save(page);
  await expect(news).toHaveCount(0);
});

test('thực đơn giáo viên: đổi tên, ẩn, xếp lại, thêm mục, về bản gốc', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await go(page, '/giao-dien?the=thuc-don');
  await page.getByTestId('mn-open-day').click();
  await page.getByTestId('mn-/ngan-hang').getByTestId('mn-label').fill('Kho câu hỏi');
  await page.getByTestId('mn-/on-thi').getByTestId('mn-hide').click();
  await page.getByTestId('mn-/ngan-hang').getByRole('button', { name: 'Đưa Kho câu hỏi lên' }).click();
  await page.getByTestId('mn-add-day').click();
  await expect(page.getByText('Có mục tự thêm chưa đặt tên.')).toBeVisible();
  const own = page.locator('[data-testid^="mn-lk"]');
  await own.getByTestId('mn-label').fill('Trang trường');
  await own.getByTestId('mn-url').fill('https://truong.example/');
  await save(page);
  const labels = await navLabels(page);
  const at = (t: string) => labels.indexOf(t);
  expect(at('Kho câu hỏi')).toBeGreaterThan(-1);
  expect(at('Kho câu hỏi')).toBeLessThan(at('Bài giảng'));
  expect(at('Ôn thi')).toBe(-1);
  await openNav(page, 'day');
  await expect(side(page).getByRole('link', { name: /Trang trường/ })).toHaveAttribute('href', 'https://truong.example/');
  await expect(side(page).getByRole('link', { name: /Trang trường/ })).toHaveAttribute('rel', /noopener/);
  // Mục ẩn vẫn mở được bằng địa chỉ.
  await spaGo(page, '/on-thi');
  await expect(page.locator('main h1')).toContainText('Ôn thi');
  await go(page, '/giao-dien?the=thuc-don');
  await page.getByTestId('qt-reset').click();
  await expect(page.getByTestId('qt-done')).toContainText('bản gốc');
  await openNav(page, 'day');
  await expect(side(page).getByRole('link', { name: 'Ôn thi' })).toBeVisible();
  await expect(side(page).getByRole('link', { name: /Trang trường/ })).toHaveCount(0);
  w.expectClean();
});

test('sửa chữ: tìm, thay cả cụm; trang Sửa chữ vẫn thấy chữ gốc; bỏ thì về như cũ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await go(page, '/giao-dien?the=sua-chu');
  await page.getByRole('button', { name: 'App giáo viên' }).click();
  await page.getByTestId('wd-search').fill('hom nay can lam gi khong co cau nay');
  await expect(page.getByText('Không thấy câu này trong danh sách')).toBeVisible();
  await page.getByTestId('wd-search').fill('tim nhanh');
  const row = page.getByTestId('wd-hits').getByTestId('wd-row').filter({ hasText: /^Tìm nhanh…$/ });
  await row.getByRole('textbox').fill('Tra cứu <b>ở đây</b>');
  await save(page);
  await expect(page.getByRole('button', { name: /Tra cứu <b>ở đây<\/b>/ })).toBeVisible();
  await expect(page.getByTestId('wd-list')).toContainText('Tìm nhanh…');
  await go(page, '/nhat-ky');
  await expect(page.getByRole('button', { name: /Tra cứu/ })).toBeVisible();
  await page.getByTestId('qt-log-undo').first().click();
  await expect(page.getByTestId('qt-done')).toContainText('Đã trả');
  await expect(page.getByRole('button', { name: /Tìm nhanh…/ })).toBeVisible();
  w.expectClean();
});

test('nội dung toàn trường: tìm, sửa, giao cho người khác, xoá rồi khôi phục, xoá hẳn', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await go(page, '/noi-dung');
  const rows = page.getByTestId('nd-row');
  const row = rows.filter({ hasText: /^Phân số/ });
  await expect(rows.first()).toBeVisible();
  const n = await rows.count();
  await page.getByTestId('nd-search').fill('phan so');
  await expect(rows).toHaveCount(2); // Phân số, Số thập phân
  await row.getByTestId('nd-edit').click();
  await expect(page.getByTestId('nd-save')).toBeDisabled();
  await page.getByTestId('nd-f-title').fill('');
  await expect(page.getByText('Tên không để trống được.')).toBeVisible();
  await page.getByTestId('nd-f-title').fill('Phân số (quản trị sửa)');
  await page.getByTestId('nd-f-owner').selectOption({ label: 'Cô Lan' });
  await page.getByTestId('nd-save').click();
  await expect(row).toContainText('Phân số (quản trị sửa)');
  await expect(row).toContainText('Cô Lan');
  await page.getByTestId('qt-undo').click();
  await expect(row).toContainText('Cô Thu');
  await expect(row).not.toContainText('quản trị sửa');
  // Xoá: nói rõ mất theo những gì, rồi khôi phục từ thùng rác.
  await page.getByTestId('nd-search').fill('');
  await expect(rows).toHaveCount(n);
  await row.getByTestId('nd-del').click();
  await page.getByTestId('nd-del-go').click();
  await expect(rows).toHaveCount(n - 1);
  await go(page, '/nhat-ky?the=thung-rac');
  await page.getByTestId('qt-log-undo').click();
  await expect(page.getByText('Thùng rác trống')).toBeVisible();
  await go(page, '/noi-dung');
  await expect(rows).toHaveCount(n);
  // Chia sẻ hai lần: lần sau không đổi gì nên không mời hoàn tác.
  await go(page, '/noi-dung?loai=goi');
  await page.getByRole('checkbox', { name: 'Chọn hết các mục đang hiện' }).check();
  await page.getByTestId('nd-bulk').getByRole('button', { name: 'Chia sẻ' }).click();
  await expect(page.getByTestId('qt-undo')).toBeVisible();
  await page.getByTestId('nd-bulk').getByRole('button', { name: 'Chia sẻ' }).click();
  await expect(page.getByTestId('qt-undo')).toHaveCount(0);
  await expect(page.getByTestId('qt-done')).toContainText('Đã chia sẻ');
  // Chọn nhiều: xoá, rồi xoá hẳn khỏi thùng rác.
  await go(page, '/noi-dung?loai=on-thi');
  await page.getByRole('checkbox', { name: 'Chọn hết các mục đang hiện' }).check();
  await page.getByTestId('nd-bulk-del').click();
  await page.getByTestId('nd-del-go').click();
  await expect(page.getByText('Chưa có đề ôn thi nào')).toBeVisible();
  await go(page, '/nhat-ky?the=thung-rac');
  await page.getByTestId('qt-purge').click();
  await page.getByRole('button', { name: 'Xoá hẳn', exact: true }).first().click();
  await expect(page.getByText('Thùng rác trống')).toBeVisible();
  w.expectClean();
});

test('từ nội dung toàn trường mở đúng câu, gói, bài đọc để sửa đầy đủ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  for (const [loai, see] of [['cau-hoi', /ngan-hang/], ['goi', /ngan-hang/], ['bai-doc', /doc-hieu/], ['bai-giang', /bai-giang\//], ['on-thi', /on-thi\//], ['de', /de-kiem-tra\//], ['thao-luan', /thao-luan\//], ['hop-nop', /nop-bai\//]] as const) {
    await go(page, `/noi-dung?loai=${loai}`);
    await page.getByTestId('nd-edit').first().click();
    await page.getByTestId('nd-open').click();
    await expect(page, loai).toHaveURL(see);
    await expect(page.getByTestId('nd-open'), loai).toHaveCount(0);
    await expect(page.locator('main'), loai).not.toContainText(/Không tìm thấy|Trang này gặp lỗi/);
    if (['cau-hoi', 'goi'].includes(loai)) await expect(page.getByRole('dialog').or(page.locator('.tc-drawer')).first(), loai).toBeVisible();
    await page.keyboard.press('Escape');
  }
  w.expectClean();
});

test('tủ đồ, huy hiệu: đổi tên, số hoa, mốc; số sai thì chưa lưu được', async ({ page }) => {
  await teacherLogin(page, 'admin');
  await go(page, '/danh-muc');
  const first = page.locator('[data-testid^="sp-"]').filter({ has: page.getByTestId('sp-price') }).first();
  await first.getByTestId('sp-price').fill('0');
  await expect(page.getByText('Mỗi món cần từ 1 đến 9999 bông hoa.')).toBeVisible();
  await expect(page.getByTestId('qt-save')).toBeDisabled();
  await first.getByTestId('sp-price').fill('12');
  await first.getByRole('checkbox').uncheck();
  await save(page);
  await expect(first.getByTestId('sp-price')).toHaveValue('12');
  await go(page, '/danh-muc?the=huy-hieu');
  await page.getByTestId('bd-min').first().fill('5');
  await save(page);
  await go(page, '/nhat-ky');
  await expect(page.getByTestId('qt-log')).toContainText('Đổi huy hiệu');
  await expect(page.getByTestId('qt-log')).toContainText('Đổi tủ đồ');
});

test('đổi vai trò: cho giáo viên làm quản trị rồi thôi', async ({ page }) => {
  await teacherLogin(page, 'admin');
  await go(page, '/tai-khoan');
  await page.getByRole('button', { name: 'Giáo viên', exact: true }).click();
  await page.getByTestId('user-cothu').getByTestId('user-edit').click();
  await expect(page.getByTestId('user-role')).toHaveText('Giáo viên');
  await page.getByTestId('user-role-open').click();
  await page.getByRole('button', { name: 'Đổi', exact: true }).click();
  await expect(page.getByTestId('user-role')).toHaveText('Quản trị trường');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('user-cothu')).toContainText('Quản trị');
  // Tài khoản của mình thì không tự đổi được.
  await page.getByTestId('user-admin').getByTestId('user-edit').click();
  await expect(page.getByText('nhờ một quản trị khác đổi giúp')).toBeVisible();
});

test('app học sinh nhận tên, màu, bảng tin, nút, ô, chữ, giá quản trị đặt', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto(`${LEARNER}/`);
  await page.evaluate(() => {
    const site = {
      brand: { name: 'Tiểu học Hoa Mai', tagHs: 'Học vui mỗi ngày', colorHs: 'la', loginNote: 'Quên mật khẩu thì hỏi cô.' },
      banners: [{ id: 'a', text: 'Thứ Sáu nghỉ học.', tone: 'nhac', to: ['hs', 'dang-nhap'] }, { id: 'b', text: 'Chỉ thầy cô thấy.', tone: 'tin', to: ['gv'] }],
      menuHs: { tabs: [{ id: 'home' }, { id: 'play', label: 'Trò chơi' }, { id: 'learn' }, { id: 'gift', hidden: true }, { id: 'me' }], tiles: [{ id: 'on-thi', hidden: true }], links: [{ id: 'l1', label: 'Thư viện số', url: 'https://thu-vien.example/', icon: 'book' }] },
      words: { hs: [{ from: 'Vườn lớp em', to: 'Khu vườn 5A' }] },
    };
    localStorage.setItem('openedu:v1:site', JSON.stringify({ site, log: [], next: 1 }));
  });
  await page.reload();
  await expect(page.getByText('Tiểu học Hoa Mai').first()).toBeVisible();
  await expect(page.getByText('Quên mật khẩu thì hỏi cô.')).toBeVisible();
  await expect(page.getByTestId('site-banner')).toHaveText(/Thứ Sáu nghỉ học\./);
  await learnerLogin(page);
  await expect(page.getByTestId('site-banner')).toHaveCount(1);
  const tabs = page.getByRole('navigation').last();
  await expect(tabs).toContainText('Trò chơi');
  await expect(tabs).not.toContainText('Quà');
  await expect(page.getByTestId('home-link')).toContainText('Thư viện số');
  await expect(page.getByText('Khu vườn 5A')).toBeVisible();
  await expect(page.getByText('Vườn lớp em', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--k-sky-deep').trim())).toBe('#157a4b');
  await spaGo(page, '/on-thi');
  await expect(page.locator('h1, h2').first()).toBeVisible();
  w.expectClean();
});
