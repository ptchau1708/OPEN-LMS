import { afterEach, describe, expect, it, vi } from 'vitest';
import type { V2Client } from '../supabase/client';
import { _resetWorkFiles, fileUrls } from '../workFiles';
import { SupabaseDropSource } from '../nopbai/supabase';
import { carryBatch, workMime, type CarryDeps, type CarryJob, type CarryPatch } from '../gdrive/carry';
import { DriveError } from '../gdrive/drive';
import { workFileName, workPath } from '../gdrive/folders';
import { readLink, signLinks } from '../gdrive/links';

const env = vi.hoisted(() => ({ VITE_SUPABASE_URL: 'https://truong.supabase.co/' } as Record<string, string | undefined>));
vi.mock('../env', () => ({ readEnv: (k: string) => env[k] }));

const NOW = new Date('2026-12-30T03:00:00Z');
const job = (o: Partial<CarryJob> = {}): CarryJob => ({
  bucket: 'doc-to', path: 'hs/em/a.jpg', state: 'cho', tries: 1, driveId: null, size: null,
  student: 'Nguyễn Ánh Đào', classId: '5a', className: '5A', folder: 'goi:g1', title: 'Câu tự luận - Tuần 18', part: 'câu 2', pos: 1, at: '2026-12-30T02:00:00Z', ...o,
});

/** Kho và Drive giả: mọi thứ nằm trong bộ nhớ. */
function world(files: Record<string, string>) {
  const store = new Map(Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)]));
  const drive = new Map<string, { size: number; trashed: boolean; name: string }>();
  const rows = new Map<string, CarryPatch>();
  const names = new Map<string, string>();
  const bad = new Map<string, unknown>(); // tên tệp → lỗi khi gửi
  const log: string[] = [];
  let n = 0;
  const deps: CarryDeps = {
    drive: {
      ids: async () => [`d${++n}`],
      startUpload: async (f) => { names.set(f.id, f.name); const e = [...bad].find(([k]) => f.name.includes(k)); if (e) throw e[1]; return `u:${f.id}`; },
      putBytes: async (url, _m, bytes) => { const id = url.slice(2); drive.set(id, { size: bytes.length, trashed: false, name: names.get(id)! }); },
      stat: async (id) => { const f = drive.get(id); return f ? { id, size: f.size, mime: '', trashed: f.trashed } : null; },
    },
    inFolder: async (steps, run) => { log.push(steps.map((s) => s.name).join('/')); return run('p'); },
    forgetFolders: async () => { log.push('quên thư mục'); },
    read: async (j) => { const b = store.get(j.path); return b ? { bytes: b, mime: '' } : null; },
    remove: async (j) => { store.delete(j.path); },
    save: async (j, p) => { rows.set(j.path, { ...rows.get(j.path), ...p }); },
    drop: async (j) => { log.push(`bỏ ${j.path}`); },
    now: () => NOW,
  };
  return { deps, store, drive, rows, bad, log };
}

describe('tên tệp, thư mục bài làm trên Drive', () => {
  it('đọc là biết của ai, câu nào, ngày nào (giờ Việt Nam)', () => {
    expect(workFileName({ student: 'Trần/Ngọc', part: 'câu 2', pos: 1, at: new Date('2026-12-30T18:00:00Z'), mime: 'image/jpeg' })).toBe('Trần Ngọc - câu 2 - ngày 31-12 - 1.jpg');
    expect(workFileName({ student: 'An', part: '', pos: 3, at: NOW, mime: 'application/pdf' })).toBe('An - ngày 30-12 - 3.pdf');
    expect(workPath(job(), NOW).map((s) => s.name)).toEqual(['OPEN-EDU - Bài nộp', 'Năm học 2026-2027', '5A', 'Câu tự luận - Tuần 18']);
  });
  it('mỗi lớp một thư mục, dù cùng một bài giảng; khoá không quá dài', () => {
    const key = (o: Partial<CarryJob>) => workPath(job(o), NOW).at(-1)!.key;
    expect(key({ classId: '5a' })).not.toBe(key({ classId: '5b' }));
    expect(key({ folder: 'x'.repeat(180), classId: 'y'.repeat(100) })).toHaveLength(200);
  });
  it('kiểu tệp theo kho, thiếu thì theo đuôi; tệp lạ không mở thẳng', () => {
    expect(workMime('a.webm', 'audio/webm;codecs=opus')).toBe('audio/webm');
    expect(workMime('a.PDF', '')).toBe('application/pdf');
    expect(workMime('a.html', 'text/html')).toBe('application/octet-stream');
  });
});

describe('chép ảnh bài làm sang Drive', () => {
  it('chép, một ngày sau kiểm lại trên Drive rồi mới xoá bản trong kho', async () => {
    const w = world({ 'hs/em/a.jpg': 'ảnh một' });
    expect(await carryBatch(w.deps, [job()])).toEqual({ copied: 1, cleared: 0, failed: 0 });
    const row = w.rows.get('hs/em/a.jpg')!;
    expect(row).toMatchObject({ state: 'da-chep', mime: 'image/jpeg', error: null, busy_until: null });
    expect(w.store.size).toBe(1);
    expect(w.drive.get(row.drive_id!)!.name).toBe('Nguyễn Ánh Đào - câu 2 - ngày 30-12 - 1.jpg');
    expect(await carryBatch(w.deps, [job({ state: 'da-chep', driveId: row.drive_id!, size: row.size! })])).toMatchObject({ cleared: 1 });
    expect(w.store.size).toBe(0);
    expect(w.rows.get('hs/em/a.jpg')!.state).toBe('xong');
  });
  it('tệp trên Drive bị xoá, bỏ thùng rác hoặc sai cỡ: KHÔNG xoá bản trong kho, chép lại', async () => {
    for (const f of [undefined, { size: 9, trashed: true, name: '' }, { size: 1, trashed: false, name: '' }]) {
      const w = world({ 'hs/em/a.jpg': 'x'.repeat(9) });
      if (f) w.drive.set('d9', f);
      expect(await carryBatch(w.deps, [job({ state: 'da-chep', driveId: 'd9', size: 9 })])).toEqual({ copied: 0, cleared: 0, failed: 0 });
      expect(w.store.size).toBe(1);
      expect(w.rows.get('hs/em/a.jpg')).toMatchObject({ state: 'cho', drive_id: null, tries: 0 });
      expect(w.log.includes('quên thư mục')).toBe(f?.trashed === true);
    }
  });
  it('lượt trước đứt sau khi gửi: hỏi Drive theo mã đã giữ, không gửi thêm bản trùng', async () => {
    const w = world({ 'hs/em/a.jpg': 'ảnh' });
    w.drive.set('giu', { size: w.store.get('hs/em/a.jpg')!.length, trashed: false, name: 'cũ' });
    await carryBatch(w.deps, [job({ driveId: 'giu', tries: 2 })]);
    expect(w.drive.size).toBe(1);
    expect(w.rows.get('hs/em/a.jpg')).toMatchObject({ state: 'da-chep', drive_id: 'giu' });
  });
  it('trong kho không có tệp thì bỏ dòng đó khỏi sổ', async () => {
    const w = world({});
    expect(await carryBatch(w.deps, [job()])).toEqual({ copied: 0, cleared: 0, failed: 0 });
    expect(w.log).toEqual(['bỏ hs/em/a.jpg']);
  });
  it('Drive từ chối một tệp: ghi lí do, hẹn lại, tệp khác vẫn đi', async () => {
    const w = world({ a: '1', b: '2' });
    w.bad.set('câu 7', new DriveError('bad_request', 400));
    expect(await carryBatch(w.deps, [job({ path: 'a', part: 'câu 7', tries: 2 }), job({ path: 'b' })], 1)).toEqual({ copied: 1, cleared: 0, failed: 1 });
    expect(w.rows.get('a')).toMatchObject({ error: 'Google Drive báo lỗi 400.', busy_until: '2026-12-30T03:30:00.000Z' });
    expect(w.rows.get('a')!.tries).toBeUndefined(); // lần hỏng này được tính
  });
  it('Drive đầy hoặc mất kết nối: dừng lượt, không tính vào số lần hỏng, trả các tệp còn lại', async () => {
    for (const e of [new DriveError('full', 403), new DriveError('network', 0), new Error('lỗi lạ')]) {
      const w = world({ a: '1', b: '2', c: '3' });
      w.bad.set('câu 7', e);
      const r = await carryBatch(w.deps, [job({ path: 'a', part: 'câu 7', tries: 3 }), job({ path: 'b', tries: 1 }), job({ path: 'c', state: 'da-chep', tries: 1 })], 1);
      expect(r).toEqual({ copied: 0, cleared: 0, failed: 1, stopped: e.message });
      expect(w.rows.get('a')).toMatchObject({ tries: 2, busy_until: '2026-12-30T03:20:00.000Z', error: e.message });
      expect(w.rows.get('b')).toEqual({ tries: 0, busy_until: null });
      expect(w.rows.get('c')).toEqual({ tries: 1, busy_until: null });
      expect(w.store.size).toBe(3);
    }
  });
});

describe('địa chỉ xem tệp có hạn', () => {
  const f = { driveId: 'abc', mime: 'image/jpeg' };
  it('đọc lại được khi còn hạn, dùng được từ 2 đến 4 giờ', async () => {
    const [t] = await signLinks([f], 'khoá', NOW);
    const r = await readLink(t, 'khoá', NOW);
    expect(r).toMatchObject(f);
    expect(r!.leftSec).toBeGreaterThanOrEqual(2 * 3600);
    expect(r!.leftSec).toBeLessThanOrEqual(4 * 3600);
    expect(await readLink(t, 'khoá', new Date(NOW.getTime() + 4 * 3600_000))).toBeNull();
  });
  it('mở lại trong cùng hai giờ thì vẫn địa chỉ đó để máy nhớ được ảnh', async () => {
    const [a] = await signLinks([f], 'khoá', new Date('2026-12-30T02:01:00Z'));
    const [b] = await signLinks([f], 'khoá', new Date('2026-12-30T03:59:00Z'));
    expect(a).toBe(b);
  });
  it('sửa nội dung, sai khoá, mã rác đều bị từ chối', async () => {
    const [t] = await signLinks([f], 'khoá', NOW);
    const other = btoa(JSON.stringify(['tep-khac', 'image/jpeg', 9999999999])).replace(/=+$/, '');
    for (const x of [`${other}.${t.split('.')[1]}`, `${t}.x`, t.split('.')[0], '', '.', 'a.b', '%%%.%%%']) expect(await readLink(x, 'khoá', NOW)).toBeNull();
    expect(await readLink(t, 'khoá khác', NOW)).toBeNull();
  });
});

describe('app lấy địa chỉ xem', () => {
  afterEach(() => { _resetWorkFiles(); vi.useRealTimers(); });
  /** Kho còn những tệp trong `kept`; tệp khác hỏi kho-anh. */
  const fake = (kept: string[], reply: (files: { bucket: string; path: string }[]) => unknown) => {
    const signed: string[][] = [];
    const invoke = vi.fn(async (_n: string, o: { body: { files: { bucket: string; path: string }[] } }) => reply(o.body.files));
    const sb = {
      storage: { from: () => ({ createSignedUrls: async (p: string[]) => { signed.push(p); return { data: p.map((path) => (kept.includes(path) ? { path, signedUrl: `https://kho/${path}`, error: null } : { path, signedUrl: null, error: 'không có' })), error: null }; } }) },
      functions: { invoke },
    } as unknown as V2Client;
    return { sb, invoke, signed };
  };
  const links = (files: { bucket: string; path: string }[]) => ({ data: { links: files.filter((f) => !f.path.includes('la')).map((f) => ({ ...f, t: `ma-${f.path}` })) }, error: null });

  it('tệp còn trong kho thì kí ở kho, chỉ hỏi Drive những tệp thiếu; tệp không được xem thì vắng', async () => {
    const w = fake(['a'], links);
    const url = await fileUrls(w.sb, 'doc-to', ['a', 'b', 'b', '', null, undefined, 'la']);
    expect([...url]).toEqual([['a', 'https://kho/a'], ['b', 'https://truong.supabase.co/functions/v1/kho-anh?t=ma-b&forceFunctionRegion=ap-south-1']]);
    expect(w.invoke).toHaveBeenCalledExactlyOnceWith('kho-anh', { body: { action: 'links', files: [{ bucket: 'doc-to', path: 'b' }, { bucket: 'doc-to', path: 'la' }] } });
    expect(await fileUrls(fake(['a'], links).sb, 'doc-to', ['a'])).toEqual(new Map([['a', 'https://kho/a']]));
  });
  it('nhiều tệp thì hỏi từng 200', async () => {
    const w = fake([], links);
    expect((await fileUrls(w.sb, 'submissions', Array.from({ length: 450 }, (_, i) => `x${i}`))).size).toBe(450);
    expect(w.signed.map((x) => x.length)).toEqual([200, 200, 50]);
  });
  it('hàm kho-anh chưa triển khai: ảnh còn trong kho vẫn xem được, 5 phút sau mới hỏi lại', async () => {
    vi.useFakeTimers();
    const w = fake(['a'], () => ({ data: null, error: { name: 'FunctionsHttpError' } }));
    for (let i = 0; i < 3; i++) expect((await fileUrls(w.sb, 'doc-to', ['a', 'b'])).size).toBe(1);
    expect(w.invoke).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    await fileUrls(w.sb, 'doc-to', ['b']);
    expect(w.invoke).toHaveBeenCalledTimes(2);
  });
  it('quản trị bấm Chuyển ngay: gọi đúng hàm, chưa triển khai thì nói rõ hàm nào', async () => {
    const calls: unknown[] = [];
    const src = (r: unknown) => new SupabaseDropSource({ functions: { invoke: async (n: string, o: unknown) => { calls.push([n, o]); return r; } } } as unknown as V2Client);
    expect(await src({ data: { copied: 2, failed: 0 }, error: null }).carryDrive()).toEqual({ copied: 2, failed: 0 });
    expect(calls[0]).toEqual(['kho-anh', { body: { action: 'run', retry: true } }]);
    await expect(src({ error: { name: 'FunctionsHttpError', context: new Response('x', { status: 404 }) } }).carryDrive()).rejects.toThrow('kho-anh');
  });
});
