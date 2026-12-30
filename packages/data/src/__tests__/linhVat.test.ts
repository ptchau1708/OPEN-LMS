/** Xếp tên học sinh, linh vật của em: tên, màu lông, hạng, đồ cao cấp, tặng đồ (docs/LINH_VAT.md, SQL 48). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BASE_COAT, GEAR_ITEMS, GEAR_SLOTS, gearRows, hasItem, MASCOT_COATS, MASCOT_RANKS, mascotName, mascotNameProblem, OUTFIT_SLOTS, rankGifts, rankMap, rankReached, rankRows, rankState, SHOP_ITEMS, shopRows, sortByVnName, splitVnName, tidyMascotName,
} from '@openedu/contracts';
import { DemoRewardsSource } from '../badges/demo';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';

const sql = readFileSync(resolve(__dirname, '../../../../supabase/migrations/20261228000001_v2_linh_vat_cua_em.sql'), 'utf8');
const names = (list: string[], order: 'ten' | 'ho') => sortByVnName(list.map((name) => ({ name })), order).map((x) => x.name);

describe('xếp tên học sinh', () => {
  it('tách họ, đệm, tên', () => {
    expect(splitVnName('Nguyễn Gia Bảo')).toEqual({ ho: 'Nguyễn', dem: 'Gia', ten: 'Bảo', phu: '' });
    expect(splitVnName('  Lê   Thị Ngọc  Ánh ')).toMatchObject({ ho: 'Lê', dem: 'Thị Ngọc', ten: 'Ánh' });
    expect(splitVnName('Nguyễn Minh Anh B')).toMatchObject({ ten: 'Anh', phu: 'B' });
    expect(splitVnName('Trần Bảo An (5A2)')).toMatchObject({ ho: 'Trần', ten: 'An' });
    expect(splitVnName('Bảo')).toMatchObject({ ho: '', ten: 'Bảo' });
    expect(splitVnName('')).toMatchObject({ ho: '', ten: '' });
  });
  it('theo tên: a → ă → â, d → đ, trùng tên thì xét họ rồi đệm', () => {
    expect(names(['Trần Văn Đạt', 'Lê Ân', 'Phạm Thu An', 'Ngô Dũng', 'Bùi Minh An', 'Bùi Gia An', 'Võ Ăn'], 'ten')).toEqual(['Bùi Gia An', 'Bùi Minh An', 'Phạm Thu An', 'Võ Ăn', 'Lê Ân', 'Ngô Dũng', 'Trần Văn Đạt']);
    expect(names(['Lê Minh Anh B', 'Lê Minh Anh A', 'Lê Minh Anh'], 'ten')).toEqual(['Lê Minh Anh', 'Lê Minh Anh A', 'Lê Minh Anh B']);
  });
  it('theo họ: Đ sau D, cùng họ thì xét đệm rồi tên; không đổi danh sách gốc', () => {
    const src = [{ name: 'Nguyễn Văn Bình' }, { name: 'Đỗ An' }, { name: 'Dương Tú' }, { name: 'Nguyễn An Khang' }, { name: 'nguyễn văn an' }];
    expect(sortByVnName(src, 'ho').map((x) => x.name)).toEqual(['Dương Tú', 'Đỗ An', 'Nguyễn An Khang', 'nguyễn văn an', 'Nguyễn Văn Bình']);
    expect(src[0].name).toBe('Nguyễn Văn Bình');
  });
});

describe('tên, hạng, màu lông', () => {
  it('kiểm tra tên như máy chủ', () => {
    for (const ok of ['', 'Bò Vàng', 'Tí 2', "Bé Na-Na", 'Miu.', 'Khủng Long Tí Hon Nhỏ']) expect(mascotNameProblem(ok) === null, ok).toBe([...ok].length <= 20);
    for (const bad of ['123', 'a@b.vn', '<b>', 'Tí 0912', 'a'.repeat(21), '!!!', 'Tí_1']) expect(mascotNameProblem(bad), bad).toBeTruthy();
    expect(tidyMascotName('  Bò \n  Vàng ')).toBe('Bò Vàng');
    expect(mascotName('nghe', { nghe: 'Bò Vàng' })).toBe('Bò Vàng');
    expect(mascotName('nghe', {})).toBe('Nghé Tí');
  });
  it('hạng theo tổng sao', () => {
    expect(rankState(0)).toMatchObject({ now: undefined, need: 50, ratio: 0 });
    expect(rankState(100)).toMatchObject({ now: { id: 'dong' }, next: { id: 'bac' }, need: 50, ratio: 0.5 });
    expect(rankState(1200)).toMatchObject({ now: { id: 'huyen-thoai' }, next: undefined, need: 0, ratio: 1 });
    const easy = rankMap([{ id: 'dong', stars: 10 }]);
    expect(rankState(10, easy).now?.id).toBe('dong');
    expect(rankReached({ stars: 10, ranks: easy }, 'dong')).toBe(true);
    expect(rankReached({ stars: 9, ranks: easy }, 'dong')).toBe(false);
    expect(rankReached({ stars: 0, ranks: easy })).toBe(true);
  });
  it('mỗi hạng mở đủ một món ở mỗi chỗ mặc và một màu lông', () => {
    for (const r of MASCOT_RANKS) {
      const g = rankGifts(r.id);
      expect(g.items.map((i) => i.slot).sort(), r.id).toEqual(GEAR_SLOTS.map((s) => s.id).sort());
      expect(g.coat, r.id).toBeTruthy();
    }
    expect(OUTFIT_SLOTS.some((s) => GEAR_SLOTS.some((g) => g.id === s.id))).toBe(false);
    expect(shopRows(undefined).length).toBe(SHOP_ITEMS.length);
    expect(gearRows([{ id: 'back-cape', name: 'Áo mới', price: 9, active: false }])[0]).toMatchObject({ id: 'back-cape', name: 'Áo mới', price: 0, active: false });
    expect(rankRows(undefined).every((r, i, a) => i === 0 || r.stars > a[i - 1].stars)).toBe(true);
  });
  it('khớp SQL 48', () => {
    for (const r of MASCOT_RANKS) expect(sql.includes(`('${r.id}', '${r.name}', ${r.stars}, `), r.id).toBe(true);
    for (const i of GEAR_ITEMS) expect(new RegExp(`\\('${i.id}', '${i.slot}', '${i.name}', 0, \\d+, '${i.rank}'\\)`).test(sql), i.id).toBe(true);
    for (const c of MASCOT_COATS) if (c.id !== BASE_COAT) expect(sql.includes(`('${c.id}', ${c.rank ? `'${c.rank}'` : 'null'})`), c.id).toBe(true);
  });
});

describe('DemoRewardsSource: linh vật', () => {
  const EM = 'u-an2a1';
  const setup = async (stars = 0) => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), now: () => new Date('2026-11-12T10:00:00+07:00'), relayUrl: 'ws://127.0.0.1:1' });
    await ds.signIn('an2a1', '123456');
    const had = (await ds.getWallet(EM)).stars;
    if (stars > had) await ds.award({ userId: EM, stars: stars - had, coins: 0, xp: 0, reason: 't', sourceType: 'bonus' });
    return { ds, rs: new DemoRewardsSource(ds) };
  };

  it('em đặt tên, đổi màu; tên xấu, màu chưa mở thì không', async () => {
    const { rs, ds } = await setup(60);
    let s = await rs.saveMascot(EM, { name: ' Bò  Vàng ', skin: 'dong' });
    expect(s.pro).toMatchObject({ names: { nghe: 'Bò Vàng' }, skins: { nghe: 'dong' }, nameLocked: false });
    expect(await ds.getPassport(EM)).toMatchObject({ names: { nghe: 'Bò Vàng' }, skins: { nghe: 'dong' } });
    await expect(rs.saveMascot(EM, { name: 'ngu ngốc' })).rejects.toThrow('chưa phù hợp');
    await expect(rs.saveMascot(EM, { skin: 'vang' })).rejects.toThrow('hạng Vàng');
    await expect(rs.saveMascot(EM, { nameLocked: true })).rejects.toThrow('thầy/cô');
    s = await rs.saveMascot(EM, { mascot: 'shiba', name: 'Cún' });
    expect(s.companion).toBe('nghe');
    expect(s.pro!.names).toEqual({ nghe: 'Bò Vàng', shiba: 'Cún' });
    s = await rs.saveMascot(EM, { name: '', skin: BASE_COAT });
    expect(s.pro).toMatchObject({ names: { shiba: 'Cún' }, skins: {} });
  });

  it('đủ hạng thì mặc được, không tốn hoa; chưa đủ thì không; không đổi đồ cao cấp bằng hoa', async () => {
    const { rs } = await setup(160);
    const before = (await rs.getShop(EM)).coins;
    const s = await rs.equipItem(EM, 'back', 'back-butterfly');
    expect(s.outfit.back).toBe('back-butterfly');
    expect(s.coins).toBe(before);
    expect(hasItem(s, { id: 'aura-star', rank: 'dong' })).toBe(true);
    await expect(rs.equipItem(EM, 'back', 'back-angel')).rejects.toThrow('hạng Vàng');
    await expect(rs.equipItem(EM, 'hat', 'back-cape')).rejects.toThrow();
    await expect(rs.buyItem(EM, 'back-angel')).rejects.toThrow();
  });

  it('thầy/cô: xem, đổi, khoá tên, tặng rồi lấy lại; lớp khác không được', async () => {
    const { rs, ds } = await setup(30);
    await ds.signIn('colan', '123456');
    const cls = (await ds.listClasses((await ds.getCurrentUser())!.id)).find((c) => c.studentIds.includes(EM))!;
    let s = await rs.saveMascot(EM, { name: 'Tí Nâu', nameLocked: true });
    expect(s.pro).toMatchObject({ nameLocked: true, names: { nghe: 'Tí Nâu' } });
    s = await rs.giftItem(EM, 'aura-fire');
    expect(s.pro!.gifts).toEqual(['aura-fire']);
    await expect(rs.giftItem(EM, 'aura-fire')).rejects.toThrow('đã có');
    s = await rs.saveMascot(EM, { outfit: { aura: 'aura-fire' } });
    expect((await rs.classMascots(cls.id)).find((m) => m.userId === EM)).toMatchObject({ name: 'Tí Nâu', outfit: { aura: 'aura-fire' }, nameLocked: true });

    await ds.signIn('an2a1', '123456');
    await expect(rs.saveMascot(EM, { name: 'Khác' })).rejects.toThrow('giữ tên');
    await expect(rs.giftItem(EM, 'aura-ice')).rejects.toThrow('thầy/cô');
    await expect(rs.mascotOf('u-hai4a1')).rejects.toThrow();

    await ds.signIn('colan', '123456');
    s = await rs.giftItem(EM, 'aura-fire', true);
    expect(s.pro!.gifts).toEqual([]);
    expect(s.outfit.aura).toBeUndefined();
    await expect(rs.giftItem(EM, 'aura-fire', true)).rejects.toThrow('không phải');
  });
});
