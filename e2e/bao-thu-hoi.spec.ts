import { expect, test, type Page } from '@playwright/test';
import { LEARNER, learnerLogin, spaGo, teacherLogin, watchErrors } from './helpers';

/**
 * Học sinh thấy "Giáo viên đã thu hồi đề" / "Giáo viên đã xóa đề", không còn tên bài và không còn báo "trục trặc" (SQL 63, docs/BAO_CAO_BAI_GIAO.md).
 * Hai app ở hai địa chỉ nên bản dùng thử có hai kho riêng: chép kho của app giáo viên sang app học sinh rồi mới mở.
 */
const RUT = 'Giáo viên đã thu hồi đề';
const XOA = 'Giáo viên đã xóa đề';
const shots = process.env.E2E_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

async function act(page: Page, title: string, what: 'rut' | 'xoa') {
  const row = page.getByTestId('given-row').filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await row.getByTestId('given-more').click();
  if (what === 'rut') {
    await row.getByTestId('assign-withdraw').click();
    await expect(page.getByTestId('assign-pulled')).toContainText(`chỉ thấy “${RUT}”`);
  } else {
    await row.getByTestId('assign-delete').click();
    await row.getByRole('button', { name: 'Xóa' }).click();
  }
  await expect(row).toHaveCount(0);
}
async function toLearner(page: Page, name: string) {
  const data = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^(openedu:v1:|oe\.notify)/.test(k) && !k.endsWith(':session'))));
  await page.goto(`${LEARNER}/`);
  await page.evaluate((d) => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, data);
  await learnerLogin(page, name);
}
/** Mở một địa chỉ như em bấm link cũ. */
async function gone(page: Page, path: string, text: string, title: string) {
  await page.goto(`${LEARNER}${path}`);
  await expect(page.getByTestId('gone-state')).toContainText(text);
  await expect(page.getByText(title)).toHaveCount(0);
  await expect(page.getByText('trục trặc')).toHaveCount(0);
}

test('bài giảng: rút, xóa thì em thấy rõ ở Hôm nay và khi mở link cũ', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'colan');
  await spaGo(page, '/giao-bai');
  await act(page, 'Phép cộng có nhớ trong phạm vi 100', 'rut');
  await act(page, 'Ôn tập: Vần ang, anh', 'xoa');
  await toLearner(page, 'Minh An');
  const rows = page.getByTestId('gone-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: RUT })).toContainText('Bài giảng. Em không cần làm nữa.');
  await expect(rows.filter({ hasText: XOA })).toHaveCount(1);
  await expect(page.getByText('Con vật sống ở đâu?').first()).toBeVisible();
  await expect(page.getByText('Phép cộng có nhớ')).toHaveCount(0);
  await rows.first().scrollIntoViewIfNeeded();
  await shot(page, 'th-1-hom-nay');

  await gone(page, '/bai/l-toan2-cong-co-nho?giao=as-2a-toan', RUT, 'Phép cộng có nhớ');
  await shot(page, 'th-2-mo-bai');
  await gone(page, '/bai/l-tv2-van-ang?giao=as-2a-tv', XOA, 'Vần ang, anh');
  await page.getByTestId('error-home').click();

  // Đã hiểu: ẩn dòng, tải lại vẫn ẩn; dòng kia còn nguyên.
  await rows.filter({ hasText: RUT }).getByRole('button', { name: /Đã hiểu/ }).click();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(XOA);
  w.expectClean();
});

test('gói câu hỏi, ôn thi: thẻ đổi thành dòng báo, thông báo cũ không còn tên bài', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'thayquang');
  await spaGo(page, '/giao-bai');
  await act(page, 'Ôn tập số thập phân', 'rut');
  await act(page, 'Đọc hiểu: Mùa gặt ở quê em', 'rut');
  await act(page, 'Ôn thi Trạng Nguyên – Tuần 1', 'xoa');
  const onthi = await page.evaluate(() => (JSON.parse(localStorage.getItem('openedu:v1:gone')!) as { kind: string; id: string }[]).find((x) => x.kind === 'onthi')!.id);
  await toLearner(page, 'Minh Khang');
  const rows = page.getByTestId('gone-row');
  await expect(rows.filter({ hasText: '2 gói câu hỏi' })).toContainText(RUT);
  await expect(rows.filter({ hasText: 'Bài ôn thi' })).toContainText(XOA);
  await gone(page, '/goi-cau-hoi/as-5a-qpack', RUT, 'Ôn tập số thập phân');
  await gone(page, '/goi-cau-hoi/as-5a-qpack/lam', RUT, 'Ôn tập số thập phân');
  await gone(page, `/on-thi/giao/${onthi}`, XOA, 'Tuần 1');
  await page.goto(`${LEARNER}/on-thi`);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(XOA);

  // Thông báo "Bài mới: …" của bài đã rút: mất tên, bấm vào không mở bài.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('oe.notify.demo.v1')!) as { items: Record<string, unknown[]>; next: number };
    s.items['u-khang5a1']!.push({ id: s.next++, kind: 'hs-bai-moi', title: 'Bài mới: Ôn tập số thập phân', body: 'Không có hạn', link: '/goi-cau-hoi/as-5a-qpack', ref: { assignmentId: 'as-5a-qpack' }, count: 1, at: new Date().toISOString(), readAt: null });
    localStorage.setItem('oe.notify.demo.v1', JSON.stringify(s));
  });
  await page.goto(`${LEARNER}/thong-bao`);
  const first = page.getByTestId('ln-ntf-list').locator('li').first();
  await expect(first).toContainText(RUT);
  await expect(page.getByText('Ôn tập số thập phân')).toHaveCount(0);
  await expect(page.getByText('Bài mới: Ôn tập cuối tuần')).toBeVisible();
  await shot(page, 'th-3-thong-bao');
  await first.getByRole('button').click();
  await expect(page).toHaveURL(/thong-bao$/);
  w.expectClean();
});

test('đề kiểm tra, bài viết, hộp nộp bài', async ({ page }) => {
  const w = watchErrors(page);
  await teacherLogin(page, 'cothu');
  await spaGo(page, '/giao-bai');
  await act(page, 'Kiểm tra cuối học kì I – Toán 4', 'rut');
  await act(page, 'Viết đoạn văn tả con vật em yêu thích', 'xoa');
  await act(page, 'Vẽ tranh ngôi nhà của em', 'rut');
  const work = await page.evaluate(() => (JSON.parse(localStorage.getItem('openedu:v1:gone')!) as { kind: string; id: string }[]).find((x) => x.kind === 'work')!.id);
  await page.setViewportSize({ width: 390, height: 844 });
  await toLearner(page, 'Minh Hải');
  const rows = page.getByTestId('gone-row');
  await expect(rows.filter({ hasText: 'Bài kiểm tra' })).toContainText(RUT);
  await expect(rows.filter({ hasText: 'Bài viết' })).toContainText(XOA);
  await rows.first().scrollIntoViewIfNeeded();
  await shot(page, 'th-4-dien-thoai');
  await gone(page, '/kiem-tra/ex-toan4-ck1-4a', RUT, 'Kiểm tra cuối học kì I');
  await gone(page, `/bai-viet/${work}`, XOA, 'Viết đoạn văn');
  await gone(page, '/nop-bai/hop-tranh-c-4a', RUT, 'Vẽ tranh');
  await page.goto(`${LEARNER}/nop-bai`);
  await expect(rows.filter({ hasText: 'Hộp nộp bài' })).toContainText(RUT);
  // Bài không có thật: nói rõ, không báo trục trặc.
  await page.goto(`${LEARNER}/kiem-tra/khong-co`);
  await expect(page.getByText('Không thấy bài này')).toBeVisible();
  await expect(page.getByText('trục trặc')).toHaveCount(0);
  w.expectClean();
});

/** Giáo viên xóa (hoặc rút) đề ở máy khác, trong lúc em đang mở bài: sửa thẳng kho demo của app học sinh. */
async function elsewhere(page: Page, list: string, kind: string, id: string, how: 'rut' | 'xoa', attempts?: string) {
  await page.evaluate(([l, k, i, h, a]) => {
    const get = (key: string) => JSON.parse(localStorage.getItem(`openedu:v1:${key}`) ?? '[]') as Record<string, unknown>[];
    const put = (key: string, v: unknown) => localStorage.setItem(`openedu:v1:${key}`, JSON.stringify(v));
    const at = new Date().toISOString();
    const rows = get(l!);
    if (!rows.some((x) => x.id === i)) throw new Error(`không có ${i} trong ${l}`);
    put(l!, h === 'xoa' ? rows.filter((x) => x.id !== i) : rows.map((x) => (x.id === i ? { ...x, withdrawnAt: at } : x)));
    if (a) put(a, get(a).filter((x) => x.examId !== i && x.assignmentId !== i));
    put('gone', [{ kind: k, id: i, how: h, at, targets: [{ classId: 'c-4a', studentIds: [] }, { classId: 'c-5a', studentIds: [] }] }]);
  }, [list, kind, id, how, attempts ?? '']);
}
const nop = async (page: Page) => {
  await page.getByRole('button', { name: 'Nộp bài' }).first().click();
  await page.getByRole('dialog', { name: 'Nộp bài' }).getByRole('button', { name: 'Nộp bài' }).click();
};

test('đang làm dở: đề bị xóa thì báo ngay, đề chỉ thu hồi thì vẫn nộp được', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Ngọc Lan');
  const start = async () => {
    await spaGo(page, '/kiem-tra/ex-toan4-ck1-4a');
    await page.getByRole('button', { name: /^(Bắt đầu( làm bài)?|Làm tiếp)$/ }).click();
    await expect(page.getByRole('button', { name: 'Nộp bài' }).first()).toBeVisible();
  };
  await start();
  await elsewhere(page, 'exam.exams', 'exam', 'ex-toan4-ck1-4a', 'xoa', 'exam.attempts');
  await nop(page);
  await expect(page.getByTestId('gone-state')).toContainText(XOA);
  await expect(page.getByText('Không tìm thấy')).toHaveCount(0);
  await shot(page, 'th-5-dang-lam-do');

  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/exam\.|:gone$/.test(k)) localStorage.removeItem(k); });
  await page.reload();
  await start();
  await elsewhere(page, 'exam.exams', 'exam', 'ex-toan4-ck1-4a', 'rut');
  await nop(page);
  await expect(page.getByTestId('gone-state')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Nộp bài' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nộp bài' })).toHaveCount(0);
  w.expectClean();
});

test('đang viết bài: bài bị thu hồi thì nộp không được và báo rõ', async ({ page }) => {
  const w = watchErrors(page);
  await learnerLogin(page, 'Minh Hải');
  // Em chưa nộp bài này: bỏ bài làm mẫu.
  const id = await page.evaluate(() => {
    const task = (JSON.parse(localStorage.getItem('openedu:v1:workTasks')!) as { id: string; title: string }[]).find((t) => t.title.startsWith('Viết đoạn văn tả con vật'))!;
    const subs = JSON.parse(localStorage.getItem('openedu:v1:submissions')!) as { taskId: string }[];
    localStorage.setItem('openedu:v1:submissions', JSON.stringify(subs.filter((x) => x.taskId !== task.id)));
    return task.id;
  });
  await spaGo(page, `/bai-viet/${id}`);
  await page.getByRole('button', { name: /Gõ bài làm/ }).click();
  await page.locator('textarea').first().fill('Nhà em có nuôi một chú chó tên là Vàng.');
  await elsewhere(page, 'workTasks', 'work', id, 'rut');
  await page.getByRole('button', { name: /Nộp bài/ }).first().click();
  await expect(page.getByTestId('gone-state')).toContainText(RUT);
  w.expectClean();
});
