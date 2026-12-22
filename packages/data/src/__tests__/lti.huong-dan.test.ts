/**
 * Giữ docs/LTI13_HUONG_DAN_KET_NOI.md đúng với máy chủ: đọc các khối có dấu `<!-- kiem-thu:… -->` trong tài liệu
 * (ví dụ JSON, đoạn mã mẫu Node), chạy qua đúng mã LTI mà Edge Function `lti` dùng (kho trong bộ nhớ), rồi so kết quả.
 * Sửa máy chủ mà quên sửa tài liệu (hoặc ngược lại) thì kiểm thử này báo lỗi.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MemoryLtiStore, SCOPE, decodeJwt, generateKeyPair, handleLti, toolConfigJson, verifyJwt, type Json, type LtiDeps } from '../lti';

const ROOT = resolve(__dirname, '../../../..');
// Git trên Windows có thể đổi xuống dòng thành \r\n khi lấy tệp về.
const DOC = readFileSync(resolve(ROOT, 'docs/LTI13_HUONG_DAN_KET_NOI.md'), 'utf8').replace(/\r\n/g, '\n');

/** Nội dung khối mã ngay sau dấu `<!-- kiem-thu:<tên> -->`. */
function block(name: string): string {
  const m = new RegExp(`<!-- kiem-thu:${name} -->\\s*\`\`\`\\w*\\n([\\s\\S]*?)\\n\`\`\``).exec(DOC);
  if (!m) throw new Error(`Tài liệu thiếu khối kiem-thu:${name}`);
  return m[1];
}
const example = (name: string) => JSON.parse(block(name)) as Json;

// Các giá trị dùng trong ví dụ của tài liệu.
const ISS = 'https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti';
const CLIENT_ID = 'openedu-3f9a1c7e5b2d4a6c8e0f1a2b';
const TOOL = 'https://doc.truong.edu.vn';
const LEARNER = 'https://hoc.truong.edu.vn';
const TEACHER = 'https://gv.truong.edu.vn';
const HS = '2b5c7d1e-8f3a-4c6b-9d2e-1a7f3c5e9b04';
const GV = '7e3a9b1c-2d4f-4a6b-8c0d-5e1f3a7b9c2d';
const LOP = 'c0a8f1e2-5b3d-4e7a-9c1f-6d2b8e4a7c35';
const COT = '9d4e2f7a-1b3c-4d5e-8f6a-7b8c9d0e1f2a';
/** iat trong ví dụ id_token: 2026-12-21T09:00:00Z. */
const NOW = 1797843600;

async function setup(fixedClock: boolean) {
  const toolKey = await generateKeyPair();
  const store = new MemoryLtiStore({
    tools: [{
      appId: 'luyen-doc', name: 'Luyện đọc hiểu', clientId: CLIENT_ID, deploymentId: '1',
      loginUrl: `${TOOL}/lti/login`, launchUrl: `${TOOL}/lti/launch`, deepLinkUrl: `${TOOL}/lti/chon-bai`,
      redirectUris: [], publicJwk: toolKey.publicJwk, enabled: true,
    }],
    users: [
      { id: HS, name: 'Nguyễn Minh An', role: 'student', username: 'an5a21', email: 'an5a21@openlms.edu', grade: 5 },
      { id: GV, name: 'Trần Thị Thu', role: 'teacher', username: 'cothu', email: 'cothu@truong.edu.vn' },
    ],
    contexts: [{ id: LOP, name: '5A2', grade: 5, learners: [HS], teachers: [GV] }],
  });
  // Cột điểm mặc định của app trong lớp (như lần mở đầu tiên tạo ra), đúng mã trong ví dụ.
  store.items.push({ id: COT, appId: 'luyen-doc', contextId: LOP, label: 'Luyện đọc hiểu', scoreMaximum: 100, resourceLinkId: `luyen-doc:${LOP}` });
  const deps: LtiDeps = {
    store, issuer: ISS,
    authenticate: async (r) => (r.headers.get('Authorization') ?? '').replace('Bearer phien-', '') || null,
    corsOrigin: () => LEARNER,
    ...(fixedClock ? { now: () => NOW * 1000 } : {}),
  };
  const fetchLti = (input: string | URL, init?: RequestInit) => handleLti(new Request(input, init), deps);
  /** Trang /lti/auth gọi /authorize với phiên đăng nhập của người dùng. */
  const authorize = async (uid: string, p: Record<string, string>) => {
    const r = await fetchLti(`${ISS}/authorize`, {
      method: 'POST', headers: { Authorization: `Bearer phien-${uid}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none', client_id: CLIENT_ID, login_hint: uid, state: 'st-1', ...p }),
    });
    expect(r.status, await r.clone().text()).toBe(200);
    return (await r.json()) as { action: string; fields: { id_token: string; state?: string } };
  };
  return { store, deps, toolKey, fetchLti, authorize };
}

/** Đoạn mã mẫu Node ở mục 13.2, chạy với fetch trỏ vào máy chủ OPEN-EDU trong bộ nhớ. */
type Sample = {
  signJwt(payload: Json, privateJwk: JsonWebKey, kid: string): Promise<string>;
  layAccessToken(o: { issuer: string; clientId: string; privateJwk: JsonWebKey; kid: string; scopes: string[] }): Promise<string>;
  guiDiem(o: { lineitem: string; token: string; sub: string; diem: number; toiDa: number; nhanXet: string }): Promise<void>;
};
function loadSample(fetchImpl: (input: string | URL, init?: RequestInit) => Promise<Response>): Sample {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  return new Function('fetch', `${block('ma-mau-node')}\nreturn { signJwt, layAccessToken, guiDiem };`)(fetchImpl) as Sample;
}

describe('docs/LTI13_HUONG_DAN_KET_NOI.md khớp với máy chủ LTI', () => {
  it('lti_config.json đúng như trang quản trị cho chép', () => {
    expect(example('lti-config')).toEqual(toolConfigJson(ISS, `${LEARNER}/lti/auth`, { clientId: CLIENT_ID, deploymentId: '1' }));
  });

  it('id_token khi học sinh mở app trong khung giống hệt ví dụ (mục 5.1)', async () => {
    const { fetchLti, authorize } = await setup(true);
    const out = await authorize(HS, { redirect_uri: `${TOOL}/lti/launch`, lti_message_hint: LOP, nonce: 'n-7f3c9a', lti_storage_target: '_parent', return_url: LEARNER });
    expect(out.action).toBe(`${TOOL}/lti/launch`);
    expect(out.fields.state).toBe('st-1');
    const jwksRes = await fetchLti(`${ISS}/jwks`);
    expect(jwksRes.headers.get('Cache-Control')).toBe('public, max-age=300');
    const jwks = (await jwksRes.json()) as { keys: (JsonWebKey & { kid: string })[] };
    expect(jwks.keys[0]).toMatchObject({ kty: 'RSA', alg: 'RS256', use: 'sig' });
    expect(decodeJwt(out.fields.id_token).header).toEqual({ alg: 'RS256', typ: 'JWT', kid: jwks.keys[0].kid });
    expect(await verifyJwt(out.fields.id_token, jwks.keys[0])).toEqual(example('id_token-mo-app'));
  });

  it('Deep Linking: yêu cầu, phản hồi theo ví dụ (mục 6) → Trang học → học sinh mở đúng bài', async () => {
    const { store, toolKey, fetchLti, authorize } = await setup(true);
    const sample = loadSample(fetchLti);
    const dl = await authorize(GV, { redirect_uri: `${TOOL}/lti/chon-bai`, lti_message_hint: `dl:${LOP}`, nonce: 'n-dl', return_url: `${TEACHER}/trang-hoc?lop=${LOP}` });
    const req = decodeJwt(dl.fields.id_token).payload;
    const want = example('id_token-chon-bai');
    const settingsKey = 'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings';
    (want[settingsKey] as Json).data = expect.any(String);
    expect(req).toMatchObject(want);
    expect(req).not.toHaveProperty(['https://purl.imsglobal.org/spec/lti/claim/resource_link']);
    expect(req).not.toHaveProperty(['https://purl.imsglobal.org/spec/lti-ags/claim/endpoint']);

    // App trả phản hồi đúng như ví dụ, chỉ thay chuỗi data bằng chuỗi vừa nhận.
    const resp = example('phan-hoi-chon-bai');
    resp['https://purl.imsglobal.org/spec/lti-dl/claim/data'] = (req[settingsKey] as Json).data;
    const jwt = await sample.signJwt(resp, toolKey.privateJwk, toolKey.kid);
    const r = await fetchLti(`${ISS}/deep-link`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ JWT: jwt }).toString() });
    expect(r.status, await r.clone().text()).toBe(303);
    expect(r.headers.get('Location')).toBe(`${TEACHER}/trang-hoc?lop=${LOP}&lti_dl=1`);
    const page = store.data.pages?.[0];
    expect(page).toMatchObject({ contextId: LOP, appId: 'luyen-doc', title: 'Bài 3 - Cây bàng', url: `${TOOL}/lti/launch?bai=3`, custom: { bai: '3' }, scoreMaximum: 10, resourceId: 'bai-3', tag: 'doc-hieu', openIn: 'iframe' });

    // Học sinh mở bài vừa giao (mục 6.4): redirect_uri = url của bài.
    const open = await authorize(HS, { redirect_uri: `${TOOL}/lti/launch?bai=3`, lti_message_hint: `page:${page?.id}`, nonce: 'n-bai' });
    const c = decodeJwt(open.fields.id_token).payload;
    expect(c['https://purl.imsglobal.org/spec/lti/claim/target_link_uri']).toBe(`${TOOL}/lti/launch?bai=3`);
    expect(c['https://purl.imsglobal.org/spec/lti/claim/resource_link']).toEqual({ id: page?.id, title: 'Bài 3 - Cây bàng' });
    expect(c['https://purl.imsglobal.org/spec/lti/claim/custom']).toEqual({ bai: '3', username: 'an5a21', grade: 5, class_name: '5A2', role: 'student' });
    const li = store.items.find((x) => x.resourceLinkId === page?.id);
    expect(li).toMatchObject({ label: 'Bài 3 - Cây bàng', scoreMaximum: 10, resourceId: 'bai-3', tag: 'doc-hieu' });
  });

  it('mã mẫu Node (mục 13.2): lấy token, đọc cột điểm, gửi điểm như ví dụ, đọc lại kết quả', async () => {
    const { toolKey, fetchLti } = await setup(false);
    const sample = loadSample(fetchLti);
    const keyArgs = { issuer: ISS, clientId: CLIENT_ID, privateJwk: toolKey.privateJwk, kid: toolKey.kid };

    // Phản hồi /token đúng dạng ví dụ ở mục 7.1 (assertion kí bằng hàm signJwt của mã mẫu).
    const now = Math.floor(Date.now() / 1000);
    const assertion = await sample.signJwt({ iss: CLIENT_ID, sub: CLIENT_ID, aud: `${ISS}/token`, iat: now, exp: now + 300, jti: crypto.randomUUID() }, toolKey.privateJwk, toolKey.kid);
    const tr = await fetchLti(`${ISS}/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion, scope: `${SCOPE.score} ${SCOPE.lineitem}` }).toString(),
    });
    expect(await tr.json()).toEqual({ ...example('token'), access_token: expect.any(String) });
    // Dùng lại assertion cũ → bị từ chối (mục 7.1, jti dùng một lần).
    const again = await fetchLti(`${ISS}/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion, scope: SCOPE.score }).toString(),
    });
    expect(await again.json()).toEqual({ error: 'invalid_client', error_description: 'client_assertion đã được dùng.' });

    const token = await sample.layAccessToken({ ...keyArgs, scopes: [SCOPE.lineitem, SCOPE.score, SCOPE.resultRead] });
    const lineitem = `${ISS}/ags/${LOP}/lineitems/${COT}`;
    const auth = { Authorization: `Bearer ${token}` };
    const lr = await fetchLti(lineitem, { headers: auth });
    expect(lr.headers.get('Content-Type')).toContain('application/vnd.ims.lis.v2.lineitem+json');
    expect(await lr.json()).toEqual(example('lineitem'));

    // Gửi đúng thân ví dụ ở mục 7.3: 8/10 vào cột 100 điểm → đọc lại 80.
    const sr = await fetchLti(`${lineitem}/scores`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/vnd.ims.lis.v1.score+json' }, body: JSON.stringify(example('score')) });
    expect(sr.status).toBe(200);
    expect(await sr.json()).toEqual({});
    const results = async () => (await (await fetchLti(`${lineitem}/results?user_id=${HS}`, { headers: auth })).json()) as Json[];
    expect(await results()).toEqual([{ id: `${lineitem}/results/${HS}`, scoreOf: lineitem, userId: HS, resultScore: 80, resultMaximum: 100, comment: 'Bài 3 - Cây bàng — đọc hiểu tốt' }]);

    // Hàm guiDiem của mã mẫu: gửi lại 9/10 → ghi đè, không cộng dồn.
    await sample.guiDiem({ lineitem, token, sub: HS, diem: 9, toiDa: 10, nhanXet: 'Lần 2' });
    expect(await results()).toEqual([expect.objectContaining({ userId: HS, resultScore: 90, comment: 'Lần 2' })]);
  });

  it('xAPI theo ví dụ ở mục 8: lưu câu trả lời kèm mã kĩ năng, gửi lại không lưu hai lần', async () => {
    const { store, toolKey, fetchLti } = await setup(false);
    const sample = loadSample(fetchLti);
    const token = await sample.layAccessToken({ issuer: ISS, clientId: CLIENT_ID, privateJwk: toolKey.privateJwk, kid: toolKey.kid, scopes: [SCOPE.xapi] });
    const send = () => fetchLti(`${ISS}/xapi/statements`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Experience-API-Version': '1.0.3' },
      body: JSON.stringify(example('xapi')),
    });
    const r = await send();
    expect(r.status).toBe(200);
    expect(r.headers.get('X-Experience-API-Version')).toBe('1.0.3');
    expect(await r.json()).toEqual(['6f1d2c3b-4a5e-4f60-8b7c-9d0e1f2a3b4c']);
    expect((await send()).status).toBe(200);
    expect(store.xapi).toHaveLength(1);
    expect(store.xapi[0]).toMatchObject({
      appId: 'luyen-doc',
      row: { userId: HS, verb: 'http://adlnet.gov/expapi/verbs/answered', objectId: `${TOOL}/bai/3/cau/2`, objectName: 'Ý chính của đoạn 1 là gì?', success: true, durationSec: 45, skills: ['TV5.DOC.DOC-HIEU-SAU'] },
    });
  });

  it('mọi thông báo lỗi trích nguyên văn ở mục 11 đều có trong mã', () => {
    const src = ['packages/data/src/lti/platform.ts', 'apps/learner/src/pages/connect/LtiAuth.tsx'].map((p) => readFileSync(resolve(ROOT, p), 'utf8')).join('\n');
    const section = DOC.slice(DOC.indexOf('## 11.'), DOC.indexOf('## 12.'));
    const quoted = section.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Thông báo')).flatMap((l) => [...(l.split(' | ')[0].matchAll(/`([^`]+)`/g))].map((m) => m[1]));
    expect(quoted.length).toBeGreaterThan(30);
    const missing = quoted.flatMap((q) => q.split('…').map((x) => x.trim()).filter((x) => x.length > 3)).filter((frag) => !src.includes(frag));
    expect(missing).toEqual([]);
  });
});
