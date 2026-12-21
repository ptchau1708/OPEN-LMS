import { expect, test, type Page } from '@playwright/test';
import { spaGo, teacherLogin, watchErrors } from './helpers';

/** Google Tasks trên Tổng quan GV — bản demo (hộp chọn tài khoản Google giả, việc mẫu). docs/GOOGLE_TASKS.md */
const KEY = 'oe.gtasks.demo.v1';

async function addTaskFromPhone(page: Page, userId: string, title: string) {
  await page.evaluate(([k, uid, t]) => {
    const s = JSON.parse(localStorage.getItem(k) ?? '{}');
    s.tasks ??= {};
    s.tasks[uid] = [...(s.tasks[uid] ?? []), { id: `phone-${Date.now()}`, listId: 'truong', listTitle: 'Việc trường', title: t, updated: new Date().toISOString() }];
    localStorage.setItem(k, JSON.stringify(s));
  }, [KEY, userId, title] as const);
}

test('GV: chỉ kết nối được bằng đúng email; việc trên điện thoại hiện ở Tổng quan; ngắt kết nối', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  const card = page.getByTestId('gtasks');
  await expect(card).toBeVisible();
  await expect(page.getByTestId('gtasks-expected')).toHaveText('cothu@truong-demo.edu.vn');

  // Chọn nhầm tài khoản cá nhân → bị từ chối, nói rõ email đúng
  await page.getByTestId('gtasks-connect').click();
  await page.getByTestId('gtasks-demo-account').filter({ hasText: 'canhan' }).click();
  await expect(card.getByRole('alert')).toContainText('chỉ nhận cothu@truong-demo.edu.vn');
  await expect(page.getByTestId('gtasks-task')).toHaveCount(0);

  // Đúng tài khoản → việc hiện theo hạn
  await page.getByTestId('gtasks-connect').click();
  await page.getByTestId('gtasks-demo-account').filter({ hasText: 'cothu@truong-demo.edu.vn' }).click();
  await expect(page.getByTestId('gtasks-group-overdue')).toContainText('Nộp kế hoạch dạy học');
  await expect(page.getByTestId('gtasks-group-today')).toContainText('Họp phụ huynh');
  await expect(page.getByTestId('gtasks-overdue')).toHaveText('1 quá hạn');
  await expect(page.getByTestId('gtasks-synced')).toContainText('cothu@truong-demo.edu.vn · cập nhật lúc');

  // Thêm việc trên điện thoại → Làm mới → hiện ở "Chưa đặt hạn"
  await addTaskFromPhone(page, 'u-cothu', 'Mượn máy chiếu phòng Tin học');
  await page.getByTestId('gtasks-refresh').click();
  await expect(page.getByTestId('gtasks-group-none')).toContainText('Mượn máy chiếu phòng Tin học');

  // Ngắt kết nối → quay về nút Kết nối
  await page.getByTestId('gtasks-disconnect').click();
  await page.getByTestId('gtasks-disconnect-ok').click();
  await expect(page.getByTestId('gtasks-connect')).toBeVisible();
  await expect(page.getByTestId('gtasks-task')).toHaveCount(0);
  w.expectClean();
});

test('quản trị: đăng kí email Google cho GV ở Tài khoản → Giáo viên', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'admin');
  await spaGo(page, '/quan-tri/tai-khoan');
  await page.getByRole('group', { name: 'Loại tài khoản' }).getByRole('button', { name: 'Giáo viên', exact: true }).click();
  const cell = page.getByTestId('gmail-u-cothu');
  await expect(cell).toContainText('cothu@truong-demo.edu.vn');
  await expect(cell).toContainText('(email đăng nhập)');

  await page.getByTestId('gmail-edit-u-cothu').click();
  await page.getByTestId('gmail-input').fill('sai dạng');
  await expect(page.getByTestId('gmail-save')).toBeDisabled();
  await page.getByTestId('gmail-input').fill('Co.Thu@Gmail.com');
  await page.getByTestId('gmail-save').click();
  await expect(cell).toContainText('co.thu@gmail.com');
  await expect(cell).not.toContainText('(email đăng nhập)');
  w.expectClean();
});
