import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { activeBanners, arrangeMenu, badgeRows, CONTENT_KINDS, shopRows, SITE_KID_COLORS, SITE_PRO_COLORS, siteUrlOk, type SiteBanner } from '@openedu/contracts';
import { DemoDataSource } from '../demo/DemoDataSource';
import { DemoSiteSource } from '../site/demo';
import { SupabaseSiteSource } from '../site/supabase';
import { MemoryStorage } from '../storage';
import type { V2Client } from '../supabase/client';

const sql = readFileSync(resolve(__dirname, '../../../../supabase/migrations/20261227000001_v2_trang_quan_tri.sql'), 'utf8');

describe('cài đặt giao diện: phần tính toán', () => {
  it('chỉ nhận địa chỉ web hoặc trang trong app', () => {
    for (const u of ['https://a.vn', 'http://a.vn/x?y=1', '/on-thi']) expect(siteUrlOk(u), u).toBe(true);
    for (const u of ['javascript:alert(1)', 'data:text/html,x', '//la.vn', 'a.vn', '', 'https://a b', ' https://a.vn']) expect(siteUrlOk(u), u).toBe(false);
  });
  it('bảng tin: đúng nhóm người, đúng giờ, không hiện khi tắt', () => {
    const b = (p: Partial<SiteBanner>): SiteBanner => ({ id: 'x', text: 'Tin', tone: 'tin', to: ['hs'], ...p });
    const now = Date.parse('2027-01-05T00:00:00Z');
    const on = (p: Partial<SiteBanner>, who: 'hs' | 'gv' = 'hs') => activeBanners([b(p)], who, now).length;
    expect([on({}), on({}, 'gv'), on({ off: true }), on({ text: ' ' })]).toEqual([1, 0, 0, 0]);
    expect([on({ from: '2027-01-06T00:00:00Z' }), on({ until: '2027-01-04T00:00:00Z' }), on({ from: '2027-01-04T00:00:00Z', until: '2027-01-06T00:00:00Z' })]).toEqual([0, 0, 1]);
  });
  it('thực đơn: xếp lại, đổi tên, ẩn; mục mới của bản sau đứng cạnh mục cũ của nó', () => {
    const base = ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id.toUpperCase() }));
    const r = arrangeMenu(base, [{ id: 'c' }, { id: 'a', label: 'Một' }, { id: 'd', hidden: true }], (id) => id === 'd');
    expect(r.map((x) => x.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(r.find((x) => x.id === 'a')!.label).toBe('Một');
    expect(r.find((x) => x.id === 'd')!.hidden).toBe(false); // mục luôn hiện
    expect(arrangeMenu(base, undefined).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('cửa hàng, huy hiệu: chưa đặt gì thì như bản gốc', () => {
    expect(shopRows(undefined).every((i) => i.active && i.price > 0)).toBe(true);
    const id = shopRows(undefined)[0]!.id;
    expect(shopRows([{ id, name: 'Mũ mới', price: 7, active: false }])[0]).toMatchObject({ id, name: 'Mũ mới', price: 7, active: false });
    const b = badgeRows(undefined)[0]!;
    expect(badgeRows([{ id: b.id, title: 'T', hint: 'H', min: 9, active: true }])[0]).toMatchObject({ title: 'T', rule: { kind: b.rule.kind, min: 9 } });
  });
  it('chữ trắng đọc rõ trên mọi màu chọn được (từ 4,5:1)', () => {
    const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
    const white = (hex: string) => 1.05 / (lum(hex) + 0.05);
    for (const [k, c] of Object.entries(SITE_KID_COLORS)) expect(white(c[1]), k).toBeGreaterThanOrEqual(4.5);
    for (const [k, c] of Object.entries(SITE_PRO_COLORS)) expect(white(c[0]), k).toBeGreaterThanOrEqual(4.5);
  });
});

describe('app và SQL 47 khớp nhau', () => {
  it('mỗi loại nội dung: sửa nhanh được đúng những cột SQL cho phép', () => {
    const body = sql.slice(sql.indexOf('function v2_private.content_kinds()'));
    const rows = new Map([...body.slice(0, body.indexOf('$$;')).matchAll(/\('([a-z-]+)', '[a-z_]+', .*'\{([a-z_,]+)\}'/g)].map((m) => [m[1]!, m[2]!.split(',')]));
    expect([...rows.keys()].sort()).toEqual(CONTENT_KINDS.map((k) => k.id).sort());
    for (const k of CONTENT_KINDS) for (const f of k.fields) expect(rows.get(k.id), `${k.id}.${f.id}`).toContain(f.id);
  });
});

describe('trang quản trị, bản dùng thử', () => {
  const open = async (user = 'admin') => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    await ds.signIn(user, '123456');
    return { ds, s: new DemoSiteSource(ds) };
  };
  it('chỉ quản trị sửa được; ai cũng đọc được phần giao diện', async () => {
    const { ds, s } = await open();
    await s.save('brand', { name: 'Trường Hoa Mai' });
    await ds.signIn('cothu', '123456');
    expect((await s.get()).brand?.name).toBe('Trường Hoa Mai');
    await expect(s.save('brand', { name: 'Khác' })).rejects.toThrow('Chỉ quản trị');
    for (const go of [() => s.overview(), () => s.content({ kind: 'cau-hoi' }), () => s.log({}), () => s.removeContent('cau-hoi', ['x']), () => s.setRole('u', 'admin'), () => s.errors()]) await expect(go()).rejects.toThrow('Chỉ quản trị');
  });
  it('lưu cài đặt có nhật ký, hoàn tác trả về đúng như trước', async () => {
    const { s } = await open();
    await s.save('brand', { name: 'Một' });
    await s.save('brand', { name: 'Hai', colorGv: 'la' });
    const [last] = await s.log({});
    expect(last).toMatchObject({ action: 'cai-dat', kind: 'brand', canUndo: true });
    expect(last!.changes).toEqual([{ field: 'name', from: 'Một', to: 'Hai' }, { field: 'colorGv', from: null, to: 'la' }]);
    await s.undo(last!.id);
    expect((await s.get()).brand).toEqual({ name: 'Một' });
    await expect(s.undo(last!.id)).rejects.toThrow('không hoàn tác được nữa');
    await s.save('brand', null);
    expect((await s.get()).brand).toBeUndefined();
  });
  it('không nhận địa chỉ lạ trong mục tự thêm', async () => {
    const { s } = await open();
    await expect(s.save('menuHs', { links: [{ id: 'l', label: 'x', url: 'javascript:alert(1)' }] })).rejects.toThrow('https://');
    expect(await s.get()).toEqual({});
  });
  it('mỗi loại nội dung: mở danh sách được, sửa tên rồi hoàn tác, xoá rồi khôi phục', async () => {
    const { s } = await open();
    const seen: string[] = [];
    for (const k of CONTENT_KINDS) {
      const page = await s.content({ kind: k.id, limit: 100 });
      expect(page.rows.length, k.id).toBe(Math.min(100, page.total));
      const free = [] as typeof page.rows;
      for (const r of page.rows) if (!(await s.impact(k.id, [r.id])).blocked) { free.push(r); break; }
      const r = free[0];
      if (!r) continue;
      seen.push(k.id);
      const f = k.fields.find((x) => x.id === 'title' || x.id === 'hint')!;
      await s.saveContent(k.id, [r.id], { [f.id]: 'Tên thử của quản trị' });
      const now = (await s.content({ kind: k.id, limit: 100 })).rows.find((x) => x.id === r.id)!;
      expect(now.fields[f.id], k.id).toBe('Tên thử của quản trị');
      await s.undo((await s.log({}))[0]!.id);
      expect((await s.content({ kind: k.id, limit: 100 })).rows.find((x) => x.id === r.id)!.fields[f.id], k.id).toEqual(r.fields[f.id]);
      await s.removeContent(k.id, [r.id]);
      expect((await s.content({ kind: k.id, limit: 100 })).total, k.id).toBe(page.total - 1);
      const [bin] = await s.log({ trash: true });
      expect(bin).toMatchObject({ kind: k.id, canUndo: true });
      await s.undo(bin!.id);
      expect((await s.content({ kind: k.id, limit: 100 })).rows.find((x) => x.id === r.id), k.id).toEqual(r);
      expect(await s.log({ trash: true })).toEqual([]);
    }
    expect(seen).toEqual(expect.arrayContaining(['bai-giang', 'cau-hoi', 'goi', 'bai-doc', 'on-thi', 'de', 'bai-giao', 'thao-luan']));
  });
  it('đổi người phụ trách nhiều mục, tìm theo người, tìm không dấu', async () => {
    const { s } = await open();
    const lan = (await s.content({ kind: 'bai-giang' })).rows.filter((r) => r.ownerName === 'Cô Lan');
    const thu = (await s.content({ kind: 'bai-giang' })).rows.find((r) => r.ownerName === 'Cô Thu')!;
    await s.saveContent('bai-giang', lan.map((r) => r.id), { owner: thu.owner! });
    expect((await s.content({ kind: 'bai-giang', owner: lan[0]!.owner! })).total).toBe(0);
    expect((await s.content({ kind: 'bai-giang', q: 'phan so' })).rows.map((r) => r.title)).toContain('Phân số');
    expect((await s.log({}))[0]!.title).toContain(`và ${lan.length - 1} mục khác`);
  });
  it('mục đã được sửa tiếp thì không hoàn tác đè lên', async () => {
    const { ds, s } = await open();
    const r = (await s.content({ kind: 'bai-giang' })).rows[0]!;
    await s.saveContent('bai-giang', [r.id], { title: 'Lần một' });
    const id = (await s.log({}))[0]!.id;
    await s.saveContent('bai-giang', [r.id], { title: 'Lần hai' });
    await expect(s.undo(id)).rejects.toThrow('đã được sửa tiếp');
    expect((await ds.getLesson(r.id))!.title).toBe('Lần hai');
  });
  it('vai trò: không tự đổi mình, chỉ đổi giáo viên, hoàn tác được', async () => {
    const { ds, s } = await open();
    const me = (await ds.getCurrentUser())!;
    await expect(s.setRole(me.id, 'teacher')).rejects.toThrow('không tự đổi');
    await expect(s.setRole('u-hs-minhan', 'admin')).rejects.toThrow('giáo viên');
    const gv = (await s.content({ kind: 'bai-giang' })).rows.find((r) => r.ownerName === 'Cô Thu')!.owner!;
    await s.setRole(gv, 'admin');
    await ds.signIn('cothu', '123456');
    expect((await s.overview()).counts['giao-vien']).toBeGreaterThan(1);
    await ds.signIn('admin', '123456');
    expect(await s.undo((await s.log({}))[0]!.id)).toBe('Đã trả lại vai trò cũ.');
    await ds.signIn('cothu', '123456');
    await expect(s.overview()).rejects.toThrow('Chỉ quản trị');
  });
});

describe('trang quản trị qua Supabase', () => {
  const fake = (f: (name: string, a: Record<string, unknown>) => { data?: unknown; error?: unknown }) => new SupabaseSiteSource({ rpc: async (n: string, a: Record<string, unknown>) => ({ data: null, error: null, ...f(n, a) }) } as unknown as V2Client);
  it('chưa chạy SQL 47: app như bản gốc, trang quản trị nói rõ cần chạy gì', async () => {
    const s = fake(() => ({ error: { code: 'PGRST202', message: 'Could not find the function' } }));
    expect(await s.get()).toEqual({});
    await expect(s.overview()).rejects.toThrow('SQL 47');
    await expect(s.save('brand', null)).rejects.toThrow('SQL 47');
  });
  it('mất mạng khi đọc giao diện thì báo lỗi, không coi như bản gốc', async () => {
    await expect(fake(() => ({ error: { code: '', message: 'Failed to fetch' } })).get()).rejects.toThrow('Chưa đọc được');
  });
  it('giữ câu báo tiếng Việt, thay câu tiếng Anh', async () => {
    await expect(fake(() => ({ error: { code: 'P0001', message: 'Chỉ quản trị trường mới làm được việc này.' } })).undo(1)).rejects.toThrow('Chỉ quản trị');
    await expect(fake(() => ({ error: { code: '57014', message: 'canceling statement due to statement timeout' } })).undo(1)).rejects.toThrow('Chưa làm được. Thầy/cô thử lại nhé.');
  });
  it('gửi đúng tham số, ô lọc trống thành null', async () => {
    const rpc = vi.fn((_n: string, _a: Record<string, unknown>) => ({ data: { total: 0, rows: [] } }));
    await fake(rpc).content({ kind: 'goi', q: 'a', owner: '', classId: '' });
    expect(rpc).toHaveBeenCalledWith('admin_content', { p_kind: 'goi', p_q: 'a', p_owner: null, p_class: null, p_grade: null, p_offset: 0, p_limit: 30 });
  });
});
