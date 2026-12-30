import { expect, test, type Page } from '@playwright/test';
import { LEARNER, TEACHER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

const rosterNames = (page: Page) => page.locator('.tc-roster li strong').allInnerTexts();
/** Cho em thêm sao ngay trong kho bản thử rồi mở lại app. */
async function addStars(page: Page, stars: number, rank: string) {
  await page.evaluate(([n, r]) => {
    const k = 'openedu:v1:rewards', list = JSON.parse(localStorage.getItem(k)!);
    list.push({ id: 'thu', userId: 'u-an2a1', stars: n, coins: 0, xp: 0, reason: 'Thử', sourceType: 'bonus', at: new Date().toISOString() });
    localStorage.setItem(k, JSON.stringify(list)); localStorage.setItem('oe.hang.u-an2a1', r as string);
  }, [stars, rank] as const);
}

test('Lớp học: xếp theo tên hoặc họ, tìm không cần dấu, chọn các em đang hiện', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/lop');
  await expect(page.locator('.tc-roster li')).toHaveCount(8);
  expect(await rosterNames(page)).toEqual(['Minh Hải', 'Đăng Khoa', 'Ngọc Lan', 'Thanh Mai', 'Hoài Nam', 'Phương Thảo', 'Anh Tuấn', 'Tường Vy']);
  await page.getByRole('group', { name: 'Xếp danh sách theo' }).getByRole('button', { name: 'Họ' }).click();
  expect(await rosterNames(page)).toEqual(['Anh Tuấn', 'Đăng Khoa', 'Hoài Nam', 'Minh Hải', 'Ngọc Lan', 'Phương Thảo', 'Thanh Mai', 'Tường Vy']);
  await page.reload();
  await expect(page.locator('.tc-roster li strong').first()).toHaveText('Anh Tuấn'); // máy nhớ cách xếp
  await page.getByTestId('roster-find').fill('th');
  await expect(page.getByText('Thấy 2/8 em')).toBeVisible();
  await page.getByTestId('roster-pick-all').check();
  await expect(page.locator('.tc-roster li input:checked')).toHaveCount(2);
  await page.getByTestId('roster-find').fill('dang khoa');
  await expect(page.locator('.tc-roster li strong')).toHaveText(['Đăng Khoa']);
  await page.getByTestId('roster-find').fill('zzz');
  await expect(page.getByText('Không có em nào khớp')).toBeVisible();
  await page.getByTestId('roster-find').fill('');
  await expect(page.locator('.tc-roster li input:checked')).toHaveCount(2); // lọc không làm mất các em đã chọn
  w.expectClean?.();
});

for (const vp of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
  test(`giáo viên đổi tên, màu, đồ và tặng đồ cho linh vật của em (${vp.width}px)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await teacherLoginAny(page);
    await page.goto(`${TEACHER}/lop`);
    const card = page.locator('.tc-roster li').filter({ hasText: 'Minh Hải' });
    await card.getByTestId('roster-mascot').click();
    const dlg = page.getByRole('dialog', { name: 'Linh vật của Minh Hải' });
    await expect(dlg.getByTestId('lv-save')).toBeDisabled();
    await dlg.getByTestId('lv-name').fill('0912345');
    await expect(dlg.getByText('Tên chỉ gồm chữ, số và dấu cách.')).toBeVisible();
    await expect(dlg.getByTestId('lv-save')).toBeDisabled();
    await dlg.getByTestId('lv-name').fill('Bão Táp');
    await dlg.getByRole('button', { name: 'Màu lông' }).click();
    await expect(dlg.getByTestId('lv-mau-vang')).toBeDisabled(); // em chưa tới hạng Vàng
    await dlg.getByTestId('lv-mau-troi').click();
    await dlg.getByRole('button', { name: 'Đồ cao cấp' }).click();
    await dlg.getByTestId('lv-mon-aura-fire').click();
    await expect(dlg.getByTestId('lv-need')).toBeInViewport();
    await expect(dlg.getByTestId('lv-need')).toContainText('còn thiếu 1158 sao');
    await dlg.getByTestId('lv-gift').click();
    await expect(dlg.getByText('Đã tặng em Vầng lửa rồng')).toBeVisible();
    await expect(dlg.getByTestId('lv-mon-aura-fire')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await dlg.getByTestId('lv-save').click();
    await expect(dlg).toBeHidden();
    await expect(card).toContainText('bạn Bão Táp');

    await card.getByTestId('roster-mascot').click();
    await dlg.getByRole('button', { name: 'Đồ cao cấp' }).click();
    await dlg.getByRole('button', { name: 'Lấy lại Vầng lửa rồng' }).click();
    await expect(dlg.getByTestId('lv-mon-aura-fire')).toContainText('Hạng Huyền thoại');
  });
}

test('học sinh lên hạng → mặc đồ cao cấp, đổi màu, đặt tên → trang nhà, hộ chiếu đổi theo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await learnerLogin(page);
  await addStars(page, 380, '0');
  await page.goto(LEARNER);
  const up = page.getByTestId('rank-up');
  // Có thể còn màn chúc mừng khác xếp trước; đóng lần lượt.
  await expect(async () => {
    if (!(await up.isVisible())) await page.locator('[role=dialog]:not([data-testid=rank-up])').getByRole('button').last().click({ timeout: 500 }).catch(() => undefined);
    await expect(up).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 15000 });
  await expect(up).toContainText('Lên hạng Vàng');
  await up.getByRole('button', { name: 'Mặc thử ngay' }).click();
  await page.getByTestId('shop-mon-back-angel').click();
  await expect(page.getByRole('button', { name: 'Mặc vào' })).toBeInViewport();
  await page.getByRole('button', { name: 'Mặc vào' }).click();
  await expect(page.getByTestId('shop-mon-back-angel')).toContainText('Đang mặc');
  await page.getByTestId('shop-done').click(); // điện thoại: đóng được ô hành động
  await expect(page.locator('.ln-shop__action')).toHaveCount(0);
  await page.getByTestId('shop-mon-aura-fire').click();
  await expect(page.getByTestId('shop-need')).toContainText('hạng Huyền thoại');
  await page.getByRole('button', { name: 'Thôi thử' }).click();
  await page.getByTestId('shop-tab-mau').click();
  await page.getByTestId('shop-mau-vang').click();
  await page.getByTestId('shop-coat').click();
  await expect(page.getByTestId('shop-mau-vang')).toContainText('Đang dùng');
  await page.getByTestId('shop-rename').click();
  await page.getByTestId('shop-name').fill('Bò@Vàng');
  await expect(page.getByTestId('shop-name-go')).toBeDisabled();
  await page.getByTestId('shop-name').fill('Bò Vàng');
  await page.getByTestId('shop-name-go').click();
  await expect(page.locator('.ln-shop__who')).toContainText('Bò Vàng');
  await page.goto(LEARNER);
  await expect(page.getByTestId('home-pet')).toHaveText('Bò Vàng');
  await expect(page.getByTestId('rank-up')).toHaveCount(0); // đã báo thì thôi
  await page.goto(`${LEARNER}/qua`);
  await expect(page.locator('.ln-stamp__name').filter({ hasText: 'Bò Vàng' })).toBeVisible();
});

test('quản trị đổi mốc hạng, tên món cao cấp; phần Tủ đồ vẫn giữ', async ({ page }) => {
  await teacherLogin(page, 'admin');
  await page.goto(`${TEACHER}/quan-tri/danh-muc?the=cao-cap`);
  const dong = page.getByTestId('hg-dong');
  await dong.getByTestId('hg-stars').fill('200');
  await expect(page.getByText('Hạng sau phải cần nhiều sao hơn hạng trước.')).toBeVisible();
  await expect(page.getByTestId('qt-save')).toBeDisabled();
  await dong.getByTestId('hg-stars').fill('40');
  await page.getByTestId('cc-back-cape').getByTestId('cc-name').fill('Áo choàng siêu nhân');
  await page.getByTestId('qt-save').click();
  await expect(page.getByText('Đã lưu.')).toBeVisible();
  await page.getByRole('button', { name: 'Tủ đồ', exact: true }).click();
  await page.locator('.qt-goods li input[type=number]').first().fill('17');
  await page.getByTestId('qt-save').click();
  await expect(page.getByText('Đã lưu.')).toBeVisible();
  await page.reload();
  await expect(page.locator('.qt-goods li input[type=number]').first()).toHaveValue('17');
  await page.goto(`${TEACHER}/quan-tri/danh-muc?the=cao-cap`);
  await expect(page.getByTestId('hg-dong').getByTestId('hg-stars')).toHaveValue('40');
  await expect(page.getByTestId('cc-back-cape').getByTestId('cc-name')).toHaveValue('Áo choàng siêu nhân');
});

/** Trên điện thoại thanh bên ẩn nên không chờ nó. */
async function teacherLoginAny(page: Page) {
  await page.goto(`${TEACHER}/`);
  await page.locator('input.tc-input').first().fill('cothu');
  await page.locator('input[type=password]').fill('123456');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('main h1').first()).toBeVisible();
}

for (const vp of [{ width: 1366, height: 900 }, { width: 360, height: 740 }]) {
  test(`học sinh đổi linh vật ngay trong Tủ đồ, bạn chưa mở thì báo còn mấy sao (${vp.width}px)`, async ({ page }) => {
    const w = watchErrors(page);
    await page.setViewportSize(vp);
    await learnerLogin(page);
    await spaGo(page, '/toi');
    await page.getByTestId('me-mascot').click(); // lối vào ngay cạnh tên em
    await expect(page.getByText('Linh vật và tủ đồ')).toBeVisible();
    await expect(page.locator('[data-testid^="shop-ban-"]')).toHaveCount(14);
    await expect(page.getByTestId('shop-ban-nghe')).toContainText('Đang đi cùng');
    // Bạn chưa mở: giấu tên, nói rõ còn mấy sao, không có nút đổi.
    await page.getByTestId('shop-ban-lacda').click();
    await expect(page.getByTestId('shop-need')).toBeInViewport();
    await expect(page.getByTestId('shop-need')).toContainText('Còn 744 sao nữa');
    await expect(page.getByTestId('shop-companion')).toHaveCount(0);
    // Bạn đã mở: đổi được, đổi lại được.
    await page.getByTestId('shop-ban-panda').click();
    await expect(page.getByTestId('shop-companion')).toBeInViewport();
    await page.getByTestId('shop-companion').click();
    await expect(page.getByTestId('shop-ban-panda')).toContainText('Đang đi cùng');
    await expect(page.locator('.ln-shop__who')).toContainText('Gấu trúc Mập');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    // Đổi đồ bằng hoa, không còn chữ "xu".
    await page.getByTestId('shop-tab-glasses').click();
    await page.getByTestId('shop-mon-glasses-round').click();
    await page.getByRole('button', { name: 'Đổi 15 bông hoa' }).click();
    await expect(page.getByTestId('shop-mon-glasses-round')).toContainText('Đang mặc');
    expect(await page.locator('body').innerText()).not.toMatch(/(^|[\s(])xu([\s.,!)]|$)/im);
    await spaGo(page, '/qua');
    await expect(page.locator('.ln-stamp').filter({ hasText: 'Bạn đồng hành' })).toContainText('Gấu trúc Mập');
    await expect(page.getByText('Đổi hoa lấy: Kính tròn')).toBeVisible();
    expect(await page.locator('body').innerText()).not.toMatch(/(^|[\s(])xu([\s.,!)]|$)/im);
    w.expectClean();
  });
}

test('giáo viên chọn linh vật em chưa đủ sao: báo rõ, lưu là mở tặng em', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/lop');
  const card = page.locator('.tc-roster li').filter({ hasText: 'Minh Hải' });
  await card.getByTestId('roster-mascot').click();
  const dlg = page.getByRole('dialog', { name: 'Linh vật của Minh Hải' });
  await dlg.getByTestId('lv-ban-shiba').click();
  await expect(dlg.getByTestId('lv-tang-ban')).toHaveCount(0); // bạn mở sẵn
  await dlg.getByTestId('lv-ban-lacda').click();
  await expect(dlg.getByTestId('lv-tang-ban')).toContainText('cần 780 sao');
  await dlg.getByTestId('lv-save').click();
  await expect(dlg).toBeHidden();
  await card.getByTestId('roster-mascot').click();
  await expect(dlg.getByTestId('lv-ban-lacda')).toContainText('Đang chọn');
  await expect(dlg.getByTestId('lv-tang-ban')).toHaveCount(0);
  w.expectClean();
});
