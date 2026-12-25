/** Quản lí tài khoản (SQL 42), nguồn dữ liệu demo: sửa tên, chuyển lớp, khoá, giáo viên cùng dạy, thẻ QR. */
import { describe, expect, it } from 'vitest';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { DemoSchoolSource, SupabaseSchoolSource } from '../school';
import { storageKey as keyInApp, batches, checkPackageFiles, packageFolder } from '../media/goi';
import { speechPath } from '../media/speech';
// @ts-expect-error tệp .mjs của máy chủ nội dung, không có kiểu
import { keyOf, keysOf, storageKey as keyInHost, typeOf } from '../../../../content-host/api/goi.mjs';

const NOW = new Date('2026-12-24T09:00:00+07:00');
async function setup(who = 'admin') {
  const storage = new MemoryStorage();
  const ds = new DemoDataSource({ storage, now: () => NOW, relayUrl: 'ws://127.0.0.1:1', score: () => ({ graded: true, correct: true, score: 1 }) });
  let seed = 11;
  const school = new DemoSchoolSource(ds, { rand: () => ((seed = (seed * 16807) % 2147483647) / 2147483647) });
  if (who) await ds.signIn(who, '123456');
  const cls = async (name: string) => (await ds.listClasses()).find((c) => c.name === name)!;
  return { ds, school, cls };
}

describe('sửa tài khoản, chuyển lớp', () => {
  it('sửa tên thì danh sách lớp hiện tên mới; tên trống bị từ chối', async () => {
    const { ds, school, cls } = await setup();
    const a = await cls('4A');
    const id = a.studentIds[0];
    expect((await school.saveUser({ id, name: '  Nguyễn   Ngọc Lan ' })).name).toBe('Nguyễn Ngọc Lan');
    expect((await ds.listStudents(a.id)).find((s) => s.id === id)?.name).toBe('Nguyễn Ngọc Lan');
    await expect(school.saveUser({ id, name: '   ' })).rejects.toThrow('Nhập họ và tên');
  });
  it('chủ nhiệm sửa được tên học sinh lớp mình; cùng dạy, lớp khác và học sinh thì không (SQL 43)', async () => {
    const { ds, school, cls } = await setup();
    const b = await cls('2A'), a = await cls('4A');
    await school.saveClass({ id: a.id, name: '4A', grade: 4, teacherId: a.teacherId, coTeacherIds: ['colan'] });
    const mine = b.studentIds[0], other = a.studentIds[0];
    const before = (await ds.listStudents(b.id)).find((s) => s.id === mine)!;
    await ds.signIn('colan', '123456');
    expect((await school.renameStudent(mine, '  Lê   Minh  Châu ')).name).toBe('Lê Minh Châu');
    expect((await ds.listStudents(b.id)).find((s) => s.id === mine)).toMatchObject({ name: 'Lê Minh Châu', username: before.username, classId: b.id });
    await expect(school.renameStudent(mine, '  ')).rejects.toThrow('Nhập họ và tên');
    await expect(school.renameStudent(mine, 'a'.repeat(81))).rejects.toThrow('80 kí tự');
    await expect(school.renameStudent(other, 'X')).rejects.toThrow('Chỉ giáo viên chủ nhiệm');
    await expect(school.renameStudent('colan', 'X')).rejects.toThrow('Chỉ giáo viên chủ nhiệm');
    await ds.signIn(before.username!, '123456');
    await expect(school.renameStudent(mine, 'X')).rejects.toThrow('Chỉ giáo viên chủ nhiệm');
  });
  it('chưa chạy SQL 43 thì báo rõ; chạy rồi thì gọi đúng hàm', async () => {
    const calls: unknown[] = [];
    let missing = true;
    const client = { rpc: async (fn: string, args: unknown) => { calls.push([fn, args]); return missing ? { data: null, error: { code: 'PGRST202', message: 'x' } } : { data: { id: 'h1', name: 'Lê An', role: 'student' }, error: null }; } };
    const src = new SupabaseSchoolSource({} as never, client as never);
    await expect(src.renameStudent('h1', 'Lê An')).rejects.toThrow('SQL 43');
    missing = false;
    expect((await src.renameStudent('h1', 'Lê An')).name).toBe('Lê An');
    expect(calls[1]).toEqual(['rename_student', { p_student: 'h1', p_name: 'Lê An' }]);
  });
  it('chuyển lớp: rời lớp cũ và tổ cũ, đổi khối; đưa ra khỏi lớp cũng được', async () => {
    const { ds, school, cls } = await setup();
    const a = await cls('4A'), b = await cls('2A');
    const ids = a.studentIds.slice(0, 2);
    expect(await school.moveStudents(ids, b.id)).toBe(2);
    const a2 = await cls('4A'), b2 = await cls('2A');
    expect(a2.studentIds.some((x) => ids.includes(x))).toBe(false);
    expect(a2.teams.flatMap((t) => t.studentIds).some((x) => ids.includes(x))).toBe(false);
    expect(b2.studentIds).toEqual(expect.arrayContaining(ids));
    expect((await ds.listStudents(b.id)).find((s) => s.id === ids[0])?.grade).toBe(2);
    await school.moveStudents([ids[0]], null);
    expect((await cls('2A')).studentIds).not.toContain(ids[0]);
  });
  it('giáo viên không sửa, không chuyển, không khoá được', async () => {
    const { school, cls } = await setup('cothu');
    const id = (await cls('4A')).studentIds[0];
    await expect(school.saveUser({ id, name: 'X' })).rejects.toThrow();
    await expect(school.moveStudents([id], null)).rejects.toThrow();
    await expect(school.setLock({ userId: id, locked: true })).rejects.toThrow();
  });
});

describe('khoá tài khoản', () => {
  it('bị khoá thì chỉ thấy lí do, mở khoá là dùng lại; không tự khoá mình', async () => {
    const { ds, school, cls } = await setup();
    const id = (await cls('2A')).studentIds[0];
    const u = (await school.listSchoolUsers()).find((x) => x.id === id)!;
    const me = (await ds.getCurrentUser())!;
    await expect(school.setLock({ userId: me.id, locked: true })).rejects.toThrow('chính mình');
    expect((await school.setLock({ userId: id, locked: true, reason: 'Chuyển trường', leave: true })).locked).toBe(true);
    expect((await cls('2A')).studentIds).not.toContain(id);
    await ds.signIn(u.username!, '123456');
    expect((await ds.getCurrentUser())?.approval).toMatchObject({ status: 'locked', reason: 'Chuyển trường' });
    await ds.signIn('admin', '123456');
    await school.setLock({ userId: id, locked: false });
    await ds.signIn(u.username!, '123456');
    expect((await ds.getCurrentUser())?.approval).toBeUndefined();
  });
});

describe('giáo viên cùng dạy', () => {
  it('thấy lớp mình cùng dạy; đổi chủ nhiệm xong thì người cũ hết thấy', async () => {
    const { ds, school, cls } = await setup();
    const a = await cls('4A');
    const lan = (await school.listSchoolUsers()).find((x) => x.username === 'colan')!;
    expect((await ds.listClasses(lan.id)).map((c) => c.name)).not.toContain('4A');
    await school.saveClass({ id: a.id, name: a.name, grade: a.grade, teacherId: a.teacherId, coTeacherIds: [lan.id] });
    expect((await ds.listClasses(lan.id)).map((c) => c.name)).toContain('4A');
    await school.saveClass({ id: a.id, name: a.name, grade: a.grade, teacherId: lan.id, coTeacherIds: [] });
    expect((await ds.listClasses(a.teacherId)).map((c) => c.id)).not.toContain(a.id);
    expect((await cls('4A')).coTeacherIds).toBeUndefined();
  });
});

describe('thẻ QR đăng nhập', () => {
  it('chủ nhiệm làm thẻ, em vào bằng thẻ; làm lại hoặc thu hồi thì thẻ cũ hết dùng', async () => {
    const { ds, school, cls } = await setup('colan');
    const c = await cls('2A');
    const [first] = await school.issueLoginCards([c.studentIds[0]]);
    expect(first.token).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(await school.listLoginCards(c.id))).not.toContain(first.token);
    expect((await school.signInWithCard(first.token)).id).toBe(c.studentIds[0]);
    await ds.signIn('colan', '123456');
    expect((await school.listLoginCards(c.id))[0].lastUsedAt).toBeTruthy();
    const [second] = await school.issueLoginCards([c.studentIds[0]]);
    await expect(school.signInWithCard(first.token)).rejects.toThrow('không còn dùng được');
    await school.revokeLoginCards([c.studentIds[0]]);
    await expect(school.signInWithCard(second.token)).rejects.toThrow('không còn dùng được');
  });
  it('giáo viên lớp khác không làm được thẻ; khoá tài khoản thì thẻ mất', async () => {
    const { ds, school, cls } = await setup('cothu');
    const id = (await cls('2A')).studentIds[0];
    await expect(school.issueLoginCards([id])).rejects.toThrow();
    await ds.signIn('admin', '123456');
    const [card] = await school.issueLoginCards([id]);
    await school.setLock({ userId: id, locked: true });
    await expect(school.signInWithCard(card.token)).rejects.toThrow();
  });
});

describe('gói HTML5 tải lên', () => {
  const U = '11111111-2222-4333-8444-555555555555';
  it('tên tệp trong kho giống nhau ở app và ở máy chủ nội dung', () => {
    for (const p of ['index.html', 'content/images/Ảnh bìa (1).png', 'a+b/c%d.js', 'thư mục/bài 1.mp3', 'x=1&y.json']) expect(keyInHost(p)).toBe(keyInApp(p));
    expect(keyInApp('Ảnh.png')).toMatch(/^[A-Za-z0-9._/=-]+$/);
  });
  it('đọc đúng địa chỉ, kể cả tên có dấu và dấu cộng; chặn đường dẫn lạ', () => {
    const want = `${U}/pkg-1/${keyInApp('ảnh/a+b 1.png')}`;
    const enc = 'ảnh/a+b 1.png'.split('/').map((x) => encodeURIComponent(x).replace('%2B', '+')).join('/');
    expect(keysOf(`https://x.vn/goi/${U}/pkg-1/${enc}`)[0]).toBe(want);
    expect(keysOf(`https://x.vn/api/goi?p=${U}/pkg-1/${enc}&ver=2`)[0]).toBe(want);
    expect(keysOf(`https://x.vn/api/goi?p=${encodeURIComponent(`${U}/pkg-1/${enc}`)}`)).toContain(want);
    expect(keyOf(`/goi/${U}/pkg-1/../../noi-dung/x`)).toBeNull();
    expect(keyOf(`/goi/${U}/pkg-1/%2e%2e/x`)).toBeNull();
    expect(keyOf('/goi/abc/pkg-1/index.html')).toBeNull();
    expect(keysOf('https://x.vn/api/goi')).toEqual([]);
    expect(typeOf('a/index.html')).toContain('text/html');
    expect(typeOf('a/khong-duoi')).toBe('application/octet-stream');
  });
  it('chia nhóm theo dung lượng, giữ đủ tệp; báo rõ khi gói quá cỡ', () => {
    const files = Array.from({ length: 130 }, (_, i) => ({ path: `f${i}`, size: i === 5 ? 20e6 : 1000 }));
    const g = batches(files);
    expect(g.flat()).toEqual(files);
    expect(Math.max(...g.map((x) => x.length))).toBeLessThanOrEqual(60);
    expect(() => checkPackageFiles([])).toThrow('không có tệp');
    expect(() => checkPackageFiles([{ path: 'a.mp4', size: 60 * 1048576 }])).toThrow('50 MB');
    expect(() => checkPackageFiles([{ path: '../a', size: 1 }])).toThrow('không hợp lệ');
  });
  it('chỉ nhận thư mục của đúng gói đó', () => {
    expect(packageFolder({ id: 'pkg-1', baseUrl: `https://x.vn/goi/${U}/pkg-1/` })).toBe(`${U}/pkg-1`);
    expect(packageFolder({ id: 'pkg-2', baseUrl: `https://x.vn/goi/${U}/pkg-1/` })).toBeNull();
    expect(packageFolder({ id: 'h5p', baseUrl: 'https://khac.vn/h5p/' })).toBeNull();
  });
});

describe('tên tệp giọng đọc', () => {
  it('cùng câu, khác khoảng trắng hoặc cách gõ dấu thì cùng một tệp', async () => {
    const a = await speechPath('Con  mèo\nngủ. ', 'vi-VN');
    expect(a).toMatch(/^giong-doc\/[0-9a-f]{64}\.wav$/);
    expect(await speechPath('Con mèo ngủ.'.normalize('NFD'), 'vi-VN')).toBe(a);
    expect(await speechPath('Con mèo ngủ.', 'en-US')).not.toBe(a);
  });
});
