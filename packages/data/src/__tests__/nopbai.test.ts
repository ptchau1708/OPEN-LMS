import { describe, expect, it, vi } from 'vitest';
import { dropCanSend, dropKindOf, dropState, dropTodo, newDropBox, type DataSource, type DropJob, type DropUpload } from '@openedu/contracts';
import { boxPath, driveFileName, ensureFolders, safeName, schoolYear, type FolderRow } from '../gdrive/folders';
import { DriveApi, DriveError, type DriveFetch } from '../gdrive/drive';
import { DemoDropSource } from '../nopbai/demo';
import { prepareDropFile, recordedDropFile } from '../nopbai/files';
import { sendDrop, type DropWire } from '../nopbai/send';
import { DEMO_CLASSES, DEMO_USERS } from '../seed/users';
import { MemoryStorage } from '../storage';

const file = (size: number, kind: DropUpload['kind'] = 'pdf', name = 'bai.pdf'): DropUpload => ({ kind, name, mime: kind === 'pdf' ? 'application/pdf' : 'audio/mpeg', blob: new Blob([new Uint8Array(size)]) });
const res = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });

describe('loại tệp', () => {
  it('nhận theo kiểu máy báo, thiếu thì theo đuôi tên', () => {
    expect(dropKindOf('a.jpg', 'image/jpeg')).toEqual({ kind: 'anh', mime: 'image/jpeg' });
    expect(dropKindOf('IMG_01.HEIC', '')).toEqual({ kind: 'anh', mime: 'image/heic' });
    expect(dropKindOf('ghi am.m4a', 'audio/x-m4a')).toEqual({ kind: 'am-thanh', mime: 'audio/mp4' });
    expect(dropKindOf('doc.mp3', 'application/octet-stream')).toEqual({ kind: 'am-thanh', mime: 'audio/mpeg' });
    expect(dropKindOf('', 'audio/webm;codecs=opus')).toEqual({ kind: 'am-thanh', mime: 'audio/webm' });
  });
  it('không nhận video, Word, và tệp trang web đổi đuôi', () => {
    expect(dropKindOf('phim.mp4', 'video/mp4')).toBeNull();
    expect(dropKindOf('bai.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBeNull();
    expect(dropKindOf('trang.jpg', 'text/html')).toBeNull();
    expect(dropKindOf('hinh.svg', 'image/svg+xml')).toBeNull();
  });
  it('báo rõ khi hộp không nhận loại đó, tệp quá nặng, PDF giả', async () => {
    await expect(prepareDropFile(new File(['x'], 'a.docx'), ['anh'])).rejects.toThrow(/Chưa nhận được tệp/);
    await expect(prepareDropFile(new File(['x'], 'a.mp3', { type: 'audio/mpeg' }), ['anh', 'pdf'])).rejects.toThrow('Hộp này không nhận âm thanh. Em chọn ảnh hoặc PDF nhé.');
    await expect(prepareDropFile(new File(['không phải'], 'a.pdf', { type: 'application/pdf' }), ['pdf'])).rejects.toThrow(/không phải tệp PDF/);
    await expect(prepareDropFile(new File([], 'a.pdf', { type: 'application/pdf' }), ['pdf'])).rejects.toThrow(/đang trống/);
    await expect(prepareDropFile(new File([new Uint8Array(26 * 1024 * 1024)], 'a.mp3', { type: 'audio/mpeg' }), ['am-thanh'])).rejects.toThrow('nặng 26 MB, quá mức 25 MB');
    expect(await prepareDropFile(new File(['%PDF-1.4 …'], 'a.pdf', { type: 'application/pdf' }), ['pdf'])).toMatchObject({ kind: 'pdf', mime: 'application/pdf' });
    expect(recordedDropFile(new Blob(['x'], { type: 'audio/mp4' }), 2)).toMatchObject({ name: 'Ghi âm 2.m4a', mime: 'audio/mp4' });
    expect(recordedDropFile(new Blob(['x'], { type: 'audio/webm;codecs=opus' }), 1)).toMatchObject({ name: 'Ghi âm 1.webm', mime: 'audio/webm' });
  });
});

describe('thư mục trên Drive', () => {
  it('tên sạch, năm học tính theo giờ Việt Nam', () => {
    expect(safeName(' Bài 1: vẽ/tô? ')).toBe('Bài 1 vẽ tô');
    expect(safeName('...')).toBe('Không tên');
    expect(schoolYear(new Date('2026-07-31T18:00:00Z'))).toBe('2026-2027'); // đã là 1/8 ở Việt Nam
    expect(schoolYear(new Date('2027-05-01T00:00:00Z'))).toBe('2026-2027');
    expect(driveFileName({ student: 'Trần/Ngọc', turn: 2, pos: 1, mime: 'audio/mpeg' })).toBe('Trần Ngọc - lần 2 - 1.mp3');
    expect(boxPath({ classId: 'c', className: '5A', boxId: 'b', boxTitle: 'Tranh' }, new Date('2026-12-26T00:00:00Z')).map((s) => s.name)).toEqual(['OPEN-EDU - Bài nộp', 'Năm học 2026-2027', '5A', 'Tranh']);
  });
  it('hai em nộp cùng lúc dùng chung một thư mục', async () => {
    const rows = new Map<string, FolderRow>();
    const store = {
      read: async (keys: string[]) => keys.flatMap((k) => rows.get(k) ?? []).map((r) => ({ ...r })),
      claim: async (key: string, driveId: string) => { if (!rows.has(key)) rows.set(key, { key, driveId, made: false }); return { ...rows.get(key)! }; },
      made: async (key: string) => { rows.get(key)!.made = true; },
    };
    let n = 0;
    const api = { ids: async () => [`id${++n}`], makeFolder: vi.fn(async () => undefined) };
    const steps = [{ key: 'goc', name: 'A' }, { key: 'lop', name: 'B' }];
    const [a, b] = await Promise.all([ensureFolders(api, store, steps), ensureFolders(api, store, steps)]);
    expect(a).toBe(b);
    api.makeFolder.mockClear();
    expect(await ensureFolders(api, store, steps)).toBe(a);
    expect(api.makeFolder).not.toHaveBeenCalled();
  });
});

describe('gọi Google Drive', () => {
  const api = (...answers: (Response | Error)[]) => {
    const f = vi.fn<DriveFetch>(async () => { const a = answers.shift()!; if (a instanceof Error) throw a; return a; });
    const token = vi.fn(async (fresh?: boolean) => (fresh ? 'moi' : 'cu'));
    return { f, token, d: new DriveApi(f, token, async () => undefined) };
  };
  it('khoá hết hạn thì xin khoá mới một lần, Google bận thì thử lại', async () => {
    const a = api(res({}, 401), res({ ids: ['x'] }));
    expect(await a.d.ids(1)).toEqual(['x']);
    expect(a.token.mock.calls).toEqual([[false], [true]]);
    const b = api(res({}, 503), new Error('mạng'), res({ ids: ['y'] }));
    expect(await b.d.ids(1)).toEqual(['y']);
    await expect(api(res({}, 401), res({}, 401)).d.ids(1)).rejects.toMatchObject({ code: 'revoked' });
    await expect(api(res({}, 500), res({}, 500), res({}, 500)).d.ids(1)).rejects.toMatchObject({ code: 'server' });
  });
  it('đọc đúng lí do Google từ chối', async () => {
    const why = async (status: number, reason: string) => { try { await api(res({ error: { errors: [{ reason }] } }, status), res({}, status), res({}, status)).d.about(); } catch (e) { return (e as DriveError).code; } return 'ok'; };
    expect(await why(403, 'storageQuotaExceeded')).toBe('full');
    expect(await why(403, 'accessNotConfigured')).toBe('api_disabled');
    expect(await why(403, 'insufficientPermissions')).toBe('scope');
    expect(await why(400, 'lạ')).toBe('bad_request');
  });
  it('mở lượt gửi: báo trang của học sinh, chỉ nhận địa chỉ của Google', async () => {
    const a = api(res('', 200, { Location: 'https://www.googleapis.com/upload/drive/v3/files?upload_id=1' }));
    expect(await a.d.startUpload({ id: 'i', name: 'n', mime: 'image/jpeg', size: 9, parent: 'p', origin: 'https://hs.vn' })).toContain('upload_id=1');
    expect(a.f.mock.calls[0][1]?.headers).toMatchObject({ Origin: 'https://hs.vn', 'X-Upload-Content-Length': '9', Authorization: 'Bearer cu' });
    await expect(api(res('', 200, { Location: 'https://ke-xau.vn/x' })).d.startUpload({ id: 'i', name: 'n', mime: 'x', size: 1, parent: 'p' })).rejects.toBeInstanceOf(DriveError);
  });
  it('tệp không còn: xem trả null, bỏ thùng rác coi như xong', async () => {
    expect(await api(res({}, 404)).d.stat('x')).toBeNull();
    await api(res({}, 404)).d.trash('x');
    expect(await api(res({ size: '12', trashed: true })).d.stat('x')).toEqual({ id: 'x', size: 12, mime: '', trashed: true });
  });
});

describe('gửi một lần nộp', () => {
  const wire = (o: { directFails?: number[]; relayFails?: number; directOk?: boolean } = {}) => {
    const onDrive = new Set<string>();
    const log: string[] = [];
    let ok = o.directOk ?? true;
    let relayFails = o.relayFails ?? 0;
    let gone = false;
    const w: DropWire = {
      begin: async (j) => { log.push('begin'); gone = false; onDrive.clear(); return { itemId: `bai${log.filter((x) => x === 'begin').length}`, uploads: j.files.map((_, i) => ({ id: `t${i}`, url: `u${i}` })) }; },
      direct: async (url, f, on) => { log.push('direct'); if (o.directFails?.includes(Number(url.slice(1)))) throw new Error('chặn'); on(f.blob.size); onDrive.add(`t${url.slice(1)}`); },
      relay: async (id) => { log.push('relay'); if (relayFails-- > 0) throw new Error('mất mạng'); onDrive.add(id); },
      finish: async () => { if (gone) throw new Error('Lần gửi này đã quá lâu. Em nộp lại từ đầu nhé.'); return job.files.map((_, i) => `t${i}`).filter((id) => !onDrive.has(id)); },
      directOk: () => ok, setDirectOk: (v) => { ok = v; },
    };
    const job: DropJob = { boxId: 'b', files: [file(100), file(300), file(50)], note: '' };
    return { w, job, log, isDirect: () => ok, expire: () => { gone = true; } };
  };
  it('gửi thẳng hết: tiến độ tăng dần tới xong', async () => {
    const t = wire();
    const parts: number[] = [];
    await sendDrop(t.w, t.job, (p) => parts.push(p));
    expect(t.log.filter((x) => x === 'relay')).toHaveLength(0);
    expect(parts.at(-1)).toBe(1);
    expect([...parts].sort((a, b) => a - b)).toEqual(parts);
  });
  it('một tệp bị chặn: chỉ tệp đó đi đường kia', async () => {
    const t = wire({ directFails: [1] });
    await sendDrop(t.w, t.job);
    expect(t.log.filter((x) => x === 'relay')).toHaveLength(1);
    expect(t.isDirect()).toBe(true);
  });
  it('chặn hết: nhớ lại để lần sau đi thẳng đường kia', async () => {
    const t = wire({ directFails: [0, 1, 2] });
    await sendDrop(t.w, t.job);
    expect(t.isDirect()).toBe(false);
    t.log.length = 0; t.job.itemId = undefined;
    await sendDrop(t.w, t.job);
    expect(t.log).toEqual(['begin', 'relay', 'relay', 'relay']);
  });
  it('mất mạng giữa chừng rồi bấm Gửi lại: gửi tiếp, không nộp thành hai bài', async () => {
    const t = wire({ directFails: [0, 1], relayFails: 1 });
    await expect(sendDrop(t.w, t.job)).rejects.toThrow('mất mạng');
    await sendDrop(t.w, t.job);
    expect(t.log.filter((x) => x === 'begin')).toHaveLength(1);
    expect(t.log.filter((x) => x === 'relay')).toHaveLength(3);
  });
  it('để quá lâu rồi mới gửi lại: tự bắt đầu lần nộp mới', async () => {
    const t = wire({ directFails: [0], relayFails: 1 });
    await expect(sendDrop(t.w, t.job)).rejects.toThrow();
    t.expire();
    await sendDrop(t.w, t.job);
    expect(t.log.filter((x) => x === 'begin')).toHaveLength(2);
    expect(t.job.itemId).toBe('bai2');
  });
});

describe('bản dùng thử giống SQL 46', () => {
  const setup = () => {
    const storage = new MemoryStorage();
    let now = Date.parse('2026-12-26T02:00:00Z');
    const as = (id: string) => new DemoDropSource({ mode: 'demo', getCurrentUser: async () => DEMO_USERS.find((u) => u.id === id) ?? null, listClasses: async () => DEMO_CLASSES } as unknown as DataSource, { storage, now: () => new Date(now) });
    return { gv: as('u-cothu'), gvKhac: as('u-thaynam'), hs: as('u-hai4a1'), hs2: as('u-lan4a2'), hsLopKhac: as('u-an2a1'), qt: as('u-admin'), sau: (min: number) => { now += min * 60_000; }, at: (min: number) => new Date(now + min * 60_000).toISOString() };
  };
  const job = (boxId: string, ...files: DropUpload[]): DropJob => ({ boxId, files: files.length ? files : [file(10)], note: 'Con gửi cô' });

  it('chưa mở thì em không thấy, không nộp được; mở thì nộp, đóng thì thôi', async () => {
    const t = setup();
    const b = await t.gv.save({ ...newDropBox('c-4a'), title: 'Vở Toán', tags: ['Ôn tập', 'on tap', 'HK2'], kinds: ['pdf'] });
    expect(b.tags).toEqual(['Ôn tập', 'HK2']);
    expect(dropState(b, Date.parse(t.at(0)))).toBe('chua-mo');
    expect((await t.hs.mine()).boxes.some((x) => x.id === b.id)).toBe(false);
    await expect(t.hs.send(job(b.id))).rejects.toThrow('Hộp nộp bài đang đóng');
    await t.gv.open(b.id, { closesAt: t.at(15) });
    const mine = (await t.hs.mine()).boxes[0];
    expect(mine).toMatchObject({ id: b.id, state: 'mo' });
    expect(dropTodo(mine)).toBe(true);
    await t.hs.send(job(b.id));
    await t.hs.send(job(b.id));
    const again = (await t.hs.mine()).boxes[0];
    expect(again.items.map((i) => i.turn)).toEqual([2, 1]);
    expect(dropTodo(again)).toBe(false);
    expect(dropCanSend(again)).toBe(true);
    expect(await t.gv.get(b.id)).toMatchObject({ sent: 1, items: 2, students: DEMO_CLASSES.find((c) => c.id === 'c-4a')!.studentIds.length });
    t.sau(16);
    await expect(t.hs.send(job(b.id))).rejects.toThrow('đang đóng');
    await expect(t.hs.removeMine(again.items[0].id)).rejects.toThrow('đã đóng');
    const second = await t.gv.open(b.id, { name: 'Nộp bù', studentIds: ['u-lan4a2'] });
    expect(second.rounds.map((r) => [r.no, r.sent])).toEqual([[2, 0], [1, 1]]);
    expect((await t.hs.mine()).boxes.find((x) => x.id === b.id)?.state).toBe('dong');
    await t.hs2.send(job(b.id));
  });
  it('không nộp lại, sai loại tệp, quá nhiều tệp, lớp khác, kho chưa nối', async () => {
    const t = setup();
    const b = await t.gv.save({ ...newDropBox('c-4a'), title: 'Một lần', kinds: ['pdf'], maxFiles: 1, resend: false });
    await t.gv.open(b.id, {});
    await expect(t.hs.send(job(b.id, file(1, 'am-thanh')))).rejects.toThrow('không nhận loại tệp');
    await expect(t.hs.send(job(b.id, file(1), file(1)))).rejects.toThrow('tối đa 1 tệp');
    await expect(t.hsLopKhac.send(job(b.id))).rejects.toThrow('Không tìm thấy hộp');
    await t.hs.send(job(b.id));
    await expect(t.hs.send(job(b.id))).rejects.toThrow('em nộp rồi');
    await t.qt.disconnectDrive();
    await expect(t.hs2.send(job(b.id))).rejects.toThrow('chưa nối kho');
    expect((await t.gv.list('c-4a', false)).ready).toBe(false);
  });
  it('tìm không dấu, lọc loại tệp; giáo viên lớp khác không thấy, không mở được tệp', async () => {
    const t = setup();
    const all = await t.gv.find({});
    expect(all.total).toBeGreaterThan(0);
    const one = all.rows.find((r) => r.files[0].kind === 'anh')!;
    expect((await t.gv.find({ q: `${one.studentName.normalize('NFD').replace(/[̀-ͯ]/g, '')} ve tranh` })).rows.map((r) => r.id)).toEqual([one.id]);
    expect((await t.gv.find({ kind: 'am-thanh' })).rows.every((r) => r.files[0].kind === 'am-thanh')).toBe(true);
    expect((await t.gvKhac.find({})).total).toBe(0);
    await expect(t.gvKhac.file(one.files[0])).rejects.toThrow('Không tìm thấy tệp');
    await expect(t.gvKhac.remove(one.boxId)).rejects.toThrow('không dạy lớp đó');
    expect((await t.gv.file(all.rows.find((r) => r.files[0].kind === 'am-thanh')!.files[0])).type).toBe('audio/wav');
  });
  it('hẹn giờ, gia hạn, xoá hộp thì bài đi theo', async () => {
    const t = setup();
    const b = await t.gv.save({ ...newDropBox('c-4a'), title: 'Hẹn' });
    await expect(t.gv.open(b.id, { opensAt: t.at(60), closesAt: t.at(30) })).rejects.toThrow('Giờ đóng phải sau giờ mở');
    await t.gv.open(b.id, { opensAt: t.at(60), closesAt: t.at(120) });
    expect((await t.hs.mine()).boxes.find((x) => x.id === b.id)?.state).toBe('sap-mo');
    await expect(t.hs.send(job(b.id))).rejects.toThrow('đang đóng');
    t.sau(61);
    await t.hs.send(job(b.id));
    await t.gv.until(b.id, null);
    t.sau(600);
    await t.hs.send(job(b.id));
    expect(await t.gv.remove(b.id)).toBe(2);
    expect((await t.gv.find({ boxId: b.id })).total).toBe(0);
  });
});
