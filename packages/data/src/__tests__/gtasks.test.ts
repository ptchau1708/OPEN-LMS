import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkIdToken, decodeIdToken, dueGroup, dueText, exchangeCode, expectedGoogleEmail, fetchOpenTasks, GoogleError, groupTasks,
  isSyntheticEmail, mapTask, openToken, refreshAccessToken, sameGoogleEmail, sealToken, taskCounts, TASKS_SCOPE,
  type FetchLike, type GTask,
} from '../gtasks';
import { DemoDataSource } from '../demo/DemoDataSource';
import { MemoryStorage } from '../storage';
import { getGTasks, GTasksError } from '../googletasks';
import { getSupabaseClient } from '../supabase/client';
import type { DataSource } from '@openedu/contracts';

vi.mock('../supabase/client', () => ({ getSupabaseClient: vi.fn() }));
vi.mock('../export/gis', async (orig) => ({ ...(await orig<typeof import('../export/gis')>()), googleClientId: () => 'cid.apps.googleusercontent.com' }));

const CLIENT = { clientId: 'cid.apps.googleusercontent.com', clientSecret: 'bi-mat' };

function idToken(claims: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256' })}.${b64(claims)}.chu-ki`;
}

/** fetch giả: nhận danh sách [điều kiện url, phản hồi]; ghi lại các lần gọi. */
function fakeFetch(routes: [RegExp, (url: string, body?: string) => { status: number; json: unknown } | 'throw'][]) {
  const calls: { url: string; body?: string; headers?: Record<string, string> }[] = [];
  const f: FetchLike = async (url, init) => {
    calls.push({ url, body: init?.body, headers: init?.headers });
    const r = routes.find(([re]) => re.test(url));
    if (!r) throw new Error(`không có tuyến cho ${url}`);
    const out = r[1](url, init?.body);
    if (out === 'throw') throw new TypeError('Failed to fetch');
    return { ok: out.status < 300, status: out.status, json: async () => out.json, text: async () => JSON.stringify(out.json) };
  };
  return { f, calls };
}

describe('email Google bắt buộc', () => {
  it('quản trị đăng kí trước; không có thì dùng email đăng nhập nếu là hộp thư thật', () => {
    expect(expectedGoogleEmail({ registered: ' Co.Thu@Gmail.com ', login: 'cothu@openlms.edu', domain: 'openlms.edu' })).toEqual({ email: 'co.thu@gmail.com', from: 'registered' });
    expect(expectedGoogleEmail({ registered: null, login: 'Lan@Truong.edu.vn', domain: 'openlms.edu' })).toEqual({ email: 'lan@truong.edu.vn', from: 'login' });
    expect(expectedGoogleEmail({ registered: null, login: 'cothu@openlms.edu', domain: 'openlms.edu' })).toBeNull();
    expect(expectedGoogleEmail({ registered: 'khong-phai-email', login: null, domain: 'openlms.edu' })).toBeNull();
  });
  it('email tự đặt của trường (kể cả phụ huynh) không phải hộp thư Google', () => {
    expect(isSyntheticEmail('an2a1@openlms.edu', 'openlms.edu')).toBe(true);
    expect(isSyntheticEmail('0912345678@parent.openlms.edu', 'openlms.edu')).toBe(true);
    expect(isSyntheticEmail('thu@gmail.com', 'openlms.edu')).toBe(false);
  });
  it('Gmail không phân biệt dấu chấm, chữ hoa, googlemail.com', () => {
    expect(sameGoogleEmail('Co.Thu@gmail.com', 'cothu@googlemail.com')).toBe(true);
    expect(sameGoogleEmail('co.thu@truong.edu.vn', 'cothu@truong.edu.vn')).toBe(false);
    expect(sameGoogleEmail('', '')).toBe(false);
  });
});

describe('id_token', () => {
  const now = 1_800_000_000;
  const good = { iss: 'https://accounts.google.com', aud: CLIENT.clientId, exp: now + 3000, email: 'Co.Thu@gmail.com', email_verified: true, sub: '123' };
  const check = (c: Record<string, unknown>, expected = 'cothu@gmail.com') => checkIdToken(decodeIdToken(idToken(c)), { clientId: CLIENT.clientId, expected, nowSec: now });
  it('đúng tài khoản → nhận', () => {
    expect(check(good)).toEqual({ ok: true, email: 'co.thu@gmail.com' });
  });
  it('chọn nhầm tài khoản → báo rõ cả hai email', () => {
    const r = check({ ...good, email: 'thu.canhan@gmail.com' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe('wrong_email');
      expect(r.message).toContain('thu.canhan@gmail.com');
      expect(r.message).toContain('cothu@gmail.com');
    }
  });
  it('sai ứng dụng, hết hạn, email chưa xác minh, token hỏng → từ chối', () => {
    expect(check({ ...good, aud: 'khac' }).ok).toBe(false);
    expect(check({ ...good, iss: 'https://evil.example' }).ok).toBe(false);
    expect(check({ ...good, exp: now - 1000 }).ok).toBe(false);
    expect(check({ ...good, email_verified: false })).toMatchObject({ ok: false, code: 'unverified' });
    expect(checkIdToken(decodeIdToken('a.b'), { clientId: CLIENT.clientId, expected: 'x@gmail.com', nowSec: now }).ok).toBe(false);
  });
});

describe('OAuth với Google', () => {
  it('đổi mã: thử origin trước, gặp redirect_uri_mismatch thì thử postmessage', async () => {
    const { f, calls } = fakeFetch([[/oauth2\.googleapis\.com\/token/, (_u, body) => (body?.includes('redirect_uri=postmessage')
      ? { status: 200, json: { access_token: 'at', expires_in: 3600, refresh_token: 'rt', id_token: 'id', scope: `openid ${TASKS_SCOPE}` } }
      : { status: 400, json: { error: 'redirect_uri_mismatch' } })]]);
    const t = await exchangeCode(f, CLIENT, 'ma', ['https://gv.truong.edu.vn', 'postmessage']);
    expect(t).toMatchObject({ accessToken: 'at', refreshToken: 'rt', idToken: 'id', scopes: ['openid', TASKS_SCOPE] });
    expect(calls).toHaveLength(2);
    expect(calls[0].body).toContain('redirect_uri=https%3A%2F%2Fgv.truong.edu.vn');
    expect(calls[0].body).toContain('client_secret=bi-mat');
  });
  it('mã hết hạn, quyền bị gỡ, sai cấu hình, mất mạng → câu tiếng Việt + mã lỗi', async () => {
    const r = (json: unknown, status = 400) => fakeFetch([[/token/, () => ({ status, json })]]).f;
    await expect(exchangeCode(r({ error: 'invalid_grant' }), CLIENT, 'ma', ['postmessage'])).rejects.toMatchObject({ code: 'expired_code' });
    await expect(refreshAccessToken(r({ error: 'invalid_grant' }), CLIENT, 'rt')).rejects.toMatchObject({ code: 'revoked' });
    await expect(refreshAccessToken(r({ error: 'invalid_client' }, 401), CLIENT, 'rt')).rejects.toMatchObject({ code: 'config' });
    await expect(refreshAccessToken(fakeFetch([[/token/, () => 'throw']]).f, CLIENT, 'rt')).rejects.toBeInstanceOf(GoogleError);
  });
});

describe('đọc việc Google Tasks', () => {
  const list = { id: 'L1', title: 'Việc trường' };
  it('chỉ lấy việc chưa xong; hạn chỉ còn ngày; nguồn Gmail; chỉ nhận đường dẫn https', () => {
    expect(mapTask({ id: 'a', title: 'Xong rồi', status: 'completed' }, list)).toBeNull();
    expect(mapTask({ id: 'b', title: 'Ẩn', hidden: true }, list)).toBeNull();
    expect(mapTask({ id: 'c', title: 'Xoá', deleted: true }, list)).toBeNull();
    const t = mapTask({
      id: 'd', title: '  Họp tổ  ', status: 'needsAction', due: '2026-12-22T00:00:00.000Z', notes: 'Phòng 3', updated: '2026-12-20T01:00:00Z',
      webViewLink: 'javascript:alert(1)', assignmentInfo: { surfaceType: 'GMAIL' },
      links: [{ type: 'email', link: 'http://khong-an-toan' }, { type: 'email', description: 'Thư hiệu trưởng', link: 'https://mail.google.com/mail/#all/1' }],
    }, list);
    expect(t).toEqual({
      id: 'd', listId: 'L1', listTitle: 'Việc trường', title: 'Họp tổ', notes: 'Phòng 3', due: '2026-12-22', updated: '2026-12-20T01:00:00Z',
      source: 'gmail', link: { url: 'https://mail.google.com/mail/#all/1', label: 'Thư hiệu trưởng' },
    });
  });
  it('mọi danh sách, nhiều trang, chỉ việc chưa xong (kể cả việc được giao)', async () => {
    const { f, calls } = fakeFetch([
      [/users\/@me\/lists/, () => ({ status: 200, json: { items: [{ id: 'L1', title: 'Việc trường' }, { id: 'L2', title: '' }] } })],
      [/lists\/L1\/tasks.*pageToken=p2/, () => ({ status: 200, json: { items: [{ id: 't3', title: 'Ba' }] } })],
      [/lists\/L1\/tasks/, () => ({ status: 200, json: { items: [{ id: 't1', title: 'Một' }, { id: 't2', title: 'Hai', status: 'completed' }], nextPageToken: 'p2' } })],
      [/lists\/L2\/tasks/, () => ({ status: 200, json: {} })],
    ]);
    const r = await fetchOpenTasks(f, 'at');
    expect(r.lists).toEqual([{ id: 'L1', title: 'Việc trường' }, { id: 'L2', title: 'Việc của tôi' }]);
    expect(r.tasks.map((t) => t.id)).toEqual(['t1', 't3']);
    expect(r.truncated).toBe(false);
    expect(calls[0].headers?.Authorization).toBe('Bearer at');
    expect(calls.find((c) => c.url.includes('/lists/L1/tasks'))?.url).toContain('showCompleted=false');
    expect(calls.find((c) => c.url.includes('/lists/L1/tasks'))?.url).toContain('showAssigned=true');
  });
  it('API chưa bật / hết quyền → câu tiếng Việt rõ việc cần làm', async () => {
    const off = fakeFetch([[/lists/, () => ({ status: 403, json: { error: { code: 403, status: 'PERMISSION_DENIED', message: 'Google Tasks API has not been used in project 1 before or it is disabled.', details: [{ reason: 'SERVICE_DISABLED' }] } } })]]).f;
    await expect(fetchOpenTasks(off, 'at')).rejects.toMatchObject({ code: 'api_disabled' });
    const gone = fakeFetch([[/lists/, () => ({ status: 401, json: {} })]]).f;
    await expect(fetchOpenTasks(gone, 'at')).rejects.toMatchObject({ code: 'revoked' });
  });
});

describe('khoá refresh token', () => {
  it('mở lại được bằng đúng khoá; sai khoá / hỏng → null; mỗi lần khoá ra bản khác', async () => {
    const a = await sealToken('1//refresh-token', 'bi-mat');
    const b = await sealToken('1//refresh-token', 'bi-mat');
    expect(a).toMatch(/^v1\./);
    expect(a).not.toBe(b);
    expect(a).not.toContain('refresh-token');
    expect(await openToken(a, 'bi-mat')).toBe('1//refresh-token');
    expect(await openToken(a, 'khoa-khac')).toBeNull();
    expect(await openToken('v1.xx.yy', 'bi-mat')).toBeNull();
  });
});

describe('xếp việc theo hạn', () => {
  const today = '2026-12-20';
  const t = (id: string, due?: string): GTask => ({ id, listId: 'L', listTitle: 'L', title: id, updated: '', ...(due ? { due } : {}) });
  it('nhóm Quá hạn / Hôm nay / 7 ngày tới / Sau đó / Chưa đặt hạn', () => {
    const g = groupTasks([t('e'), t('d', '2027-01-15'), t('c', '2026-12-23'), t('b', '2026-12-20'), t('a', '2026-12-18')], today);
    expect(g.map((x) => [x.label, x.tasks.map((y) => y.id)])).toEqual([
      ['Quá hạn', ['a']], ['Hôm nay', ['b']], ['7 ngày tới', ['c']], ['Sau đó', ['d']], ['Chưa đặt hạn', ['e']],
    ]);
    expect(taskCounts([t('a', '2026-12-18'), t('b', '2026-12-20'), t('e')], today)).toEqual({ overdue: 1, today: 1, total: 3 });
  });
  it('chữ hạn dễ đọc', () => {
    expect(dueText('2026-12-20', today)).toBe('Hôm nay');
    expect(dueText('2026-12-21', today)).toBe('Ngày mai');
    expect(dueText('2026-12-17', today)).toBe('Quá hạn 3 ngày');
    expect(dueText('2026-12-26', today)).toBe('Thứ Bảy 26/12');
    expect(dueText('2027-01-15', today)).toBe('15/1/2027');
    expect(dueGroup(undefined, today)).toBe('none');
  });
});

describe('máy chủ báo lỗi khi hỏi trạng thái', () => {
  const invoke = vi.fn();
  const fail = (status: number, body: unknown) => invoke.mockResolvedValueOnce({ data: null, error: { name: 'FunctionsHttpError', message: 'non-2xx', context: { status, json: async () => body } } });
  const source = () => getGTasks({ mode: 'supabase' } as unknown as DataSource);
  beforeEach(() => {
    vi.mocked(getSupabaseClient).mockResolvedValue({ functions: { invoke } } as never);
  });
  afterEach(() => { invoke.mockReset(); });

  it('CSDL chưa cấp quyền cho hàm → nói rõ cần chạy SQL 61', async () => {
    fail(403, { error: 'permission denied for table google_emails', code: 'forbidden' });
    await expect(source().status()).rejects.toMatchObject({ code: 'need_sql', message: expect.stringContaining('SQL 61') });
    expect(invoke).toHaveBeenCalledWith('google-tasks', { body: { action: 'status' } });
  });
  it('hàm chưa triển khai → coi như chưa bật; câu tiếng Việt của máy chủ giữ nguyên; câu tiếng Anh thì thay', async () => {
    fail(404, {});
    expect(await source().status()).toMatchObject({ configured: false });
    fail(403, { error: 'Tài khoản này đang bị khoá. Hãy liên hệ quản trị trường.', code: 'locked' });
    await expect(source().status()).rejects.toMatchObject({ code: 'locked', message: expect.stringContaining('bị khoá') });
    fail(500, { error: 'boom' });
    await expect(source().status()).rejects.toMatchObject({ message: expect.stringContaining('Chưa lấy được việc') });
  });
});

describe('Google Tasks bản demo', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('chọn nhầm tài khoản bị từ chối; đúng tài khoản → có việc; quản trị đổi email → phải kết nối lại', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    await ds.signIn('cothu', '123456');
    const g = getGTasks(ds);
    const st = await g.status();
    expect(st).toMatchObject({ configured: true, connected: false, expectedEmail: 'cothu@truong-demo.edu.vn', emailFrom: 'login' });
    const accounts = await g.demoAccounts!();
    expect(accounts).toHaveLength(2);
    await expect(g.connect({ demoEmail: accounts[1] })).rejects.toMatchObject({ code: 'wrong_email' });
    await expect(g.list()).rejects.toBeInstanceOf(GTasksError);
    expect((await g.connect({ demoEmail: accounts[0] })).connected).toBe(true);
    const snap = await g.list();
    expect(snap.tasks.length).toBeGreaterThan(3);
    expect(snap.email).toBe('cothu@truong-demo.edu.vn');

    await ds.signOut();
    await ds.signIn('admin', '123456');
    await expect(getGTasks(ds).setEmail('u-cothu', 'sai dạng')).rejects.toThrow(/chưa đúng dạng/);
    await getGTasks(ds).setEmail('u-cothu', 'Co.Thu@Gmail.com');
    const row = (await getGTasks(ds).staffEmails())?.find((r) => r.userId === 'u-cothu');
    expect(row).toMatchObject({ registeredEmail: 'co.thu@gmail.com', googleEmail: null });

    await ds.signOut();
    await ds.signIn('cothu', '123456');
    expect(await getGTasks(ds).status()).toMatchObject({ connected: false, expectedEmail: 'co.thu@gmail.com', emailFrom: 'registered' });
  });

  it('GV không tự đăng kí email Google', async () => {
    const ds = new DemoDataSource({ storage: new MemoryStorage(), relayUrl: 'ws://127.0.0.1:1' });
    await ds.signIn('cothu', '123456');
    await expect(getGTasks(ds).setEmail('u-cothu', 'cothu@gmail.com')).rejects.toThrow(/quản trị/);
  });
});
