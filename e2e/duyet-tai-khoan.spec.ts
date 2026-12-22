import { expect, test, type Page } from '@playwright/test';
import { LEARNER, TEACHER, spaGo, teacherLogin, watchErrors } from './helpers';

const shot = async (page: Page, name: string) => { if (process.env.SHOT_DIR) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }); } };

test('người lạ đăng kí → chỉ thấy màn chờ ở mọi địa chỉ; đăng nhập lại vẫn chờ', async ({ page }) => {
  const w = watchErrors(page);
  await page.goto(`${LEARNER}/dang-nhap`);
  await page.getByTestId('login-signup').getByRole('link').click();
  await page.waitForURL('**/dang-ky');
  await page.getByTestId('su-role-teacher').click();
  await page.getByTestId('su-name').fill('Lê Thị Mới');
  await page.getByTestId('su-login').fill('moi.le@gmail.com');
  await page.getByTestId('su-pw').fill('Bong-hoa-28');
  await page.getByTestId('su-note').fill('Dạy Mĩ thuật khối 3');
  await shot(page, 'dang-ky');
  await page.getByTestId('su-go').click();
  await expect(page.getByTestId('approval-pending')).toContainText('Đang chờ quản trị duyệt');
  await shot(page, 'cho-duyet');
  // Không lách được bằng cách mở địa chỉ khác, không bị chuyển sang app giáo viên
  for (const p of ['/', '/hoc', '/phu-huynh', '/doi-mat-khau']) { await spaGo(page, p); await expect(page.getByTestId('approval-pending')).toBeVisible(); }
  await page.getByTestId('approval-check').click();
  await expect(page.getByText('Chưa được duyệt. Lát nữa quay lại nhé.')).toBeVisible();
  await page.getByTestId('approval-signout').click();
  await page.waitForURL('**/dang-nhap');
  await page.getByRole('button', { name: 'Đăng nhập bằng tên' }).click();
  await page.locator('input.ln-input').first().fill('moi.le@gmail.com');
  await page.locator('input[type=password]').fill('Bong-hoa-28');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByTestId('approval-pending')).toBeVisible();
  w.expectClean();
});

test('phụ huynh được nhắc dùng mã của con để khỏi chờ', async ({ page }) => {
  await page.goto(`${LEARNER}/dang-ky`);
  await page.getByTestId('su-role-parent').click();
  await page.getByTestId('su-code-tip').getByRole('link').click();
  await page.waitForURL('**/phu-huynh/lien-ket');
});

test('quản trị duyệt và từ chối; giáo viên thường không vào được trang này', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await page.getByTestId('nav-g-quan-tri').click();
  const link = page.getByRole('navigation', { name: 'Điều hướng chính' }).getByRole('link', { name: 'Duyệt tài khoản', exact: true });
  await expect(link).toContainText('2');
  await link.click();
  await shot(page, 'duyet-tai-khoan');
  // Phụ huynh: gắn luôn với con
  await page.getByTestId('signup-row').filter({ hasText: 'Mẹ bé Vy' }).getByTestId('signup-approve').click();
  await page.getByTestId('signup-class').selectOption({ label: 'Lớp 4A' });
  await page.getByTestId('signup-child').selectOption({ index: 1 });
  await shot(page, 'duyet-hop-thoai');
  await page.getByTestId('signup-approve-go').click();
  await expect(page.getByText('Đã duyệt Mẹ bé Vy (phụ huynh)')).toBeVisible();
  // Từ chối kèm lí do
  await page.getByTestId('signup-reject').click();
  await page.getByRole('dialog').locator('input').fill('Trường chưa có thông tin của cô');
  await page.getByTestId('signup-reject-go').click();
  await expect(page.getByText('Không có ai chờ duyệt')).toBeVisible();
  await page.getByRole('button', { name: 'Đã từ chối' }).click();
  await expect(page.getByTestId('signup-row')).toContainText('Trường chưa có thông tin của cô');
  await page.getByRole('button', { name: 'Đã duyệt' }).click();
  await expect(page.getByTestId('signup-row')).toContainText('Mẹ bé Vy');
  // Giáo viên thường: nói rõ trang của quản trị
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await teacherLogin(page, 'colan');
  await page.goto(`${TEACHER}/quan-tri/duyet-tai-khoan`);
  await expect(page.getByTestId('admin-only')).toBeVisible();
  w.expectClean();
});

test('app giáo viên: tài khoản chưa duyệt cũng chỉ thấy màn chờ, duyệt xong thì vào', async ({ page }) => {
  await page.goto(`${TEACHER}/`);
  await expect(page.getByTestId('login-signup').getByRole('link')).toHaveAttribute('href', `${LEARNER}/dang-ky`);
  // Dữ liệu mẫu có người chờ duyệt sau khi quản trị mở app lần đầu
  await teacherLogin(page, 'admin');
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await page.locator('input.tc-input').first().fill('hanh.pham@gmail.com');
  await page.locator('input[type=password]').fill('123456');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByTestId('approval-pending')).toContainText('Phạm Thị Hạnh');
  await expect(page.getByRole('navigation', { name: 'Điều hướng chính' })).toHaveCount(0);
  await page.getByTestId('approval-signout').click();
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/duyet-tai-khoan');
  await page.getByTestId('signup-row').filter({ hasText: 'Phạm Thị Hạnh' }).getByTestId('signup-approve').click();
  await page.getByTestId('signup-approve-go').click();
  await expect(page.getByText('Đã duyệt Phạm Thị Hạnh')).toBeVisible();
  await page.locator('.tc-user__btn').click();
  await page.getByRole('menuitem', { name: /Đăng xuất/ }).click();
  await teacherLogin(page, 'hanh.pham@gmail.com');
});
