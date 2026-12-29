/** Đọc mã nguồn: danh sách trang (đường dẫn → tệp) và trang nào mở sang trang nào. Không cần cài thêm gì. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS, NHOM, TEN } from './du-lieu.mjs';

export const GOC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..').replace(/\\/g, '/');
export const doc = (f) => fs.readFileSync(`${GOC}/${f}`, 'utf8').replace(/\r\n/g, '\n');
export const co = (f) => fs.existsSync(`${GOC}/${f}`);

const tep = (tu, spec) => {
  const b = path.posix.join(path.posix.dirname(tu), spec);
  for (const d of ['.tsx', '.ts', '/index.tsx', '/index.ts', '']) if (/\.tsx?$/.test(b + d) && co(b + d)) return b + d;
  return null;
};

/** Các thẻ <Route path="…" element={…} /> và tệp của trang. */
function docRoute(app) {
  const f = app === 'present' ? 'apps/present/src/main.tsx' : `apps/${app}/src/App.tsx`;
  const t = doc(f);
  const ma = new Map();
  for (const m of t.matchAll(/const (\w+) = lazy\(\(\) => import\('([^']+)'\)/g)) ma.set(m[1], tep(f, m[2]));
  for (const m of t.matchAll(/import (?:\{ (\w+) \}|(\w+)) from '(\.\/[^']+)'/g)) ma.set(m[1] ?? m[2], tep(f, m[3]));
  const kq = [];
  for (const m of t.matchAll(/<Route (index|path="([^"]+)") element=\{(.*)\} \/>/g)) {
    const p = m[1] === 'index' ? '/' : `/${m[2].replace(/^\//, '')}`;
    if (p === '/*' || /^<Old/.test(m[3])) continue; // <Old… />: địa chỉ cũ, chỉ chuyển sang trang mới
    const c = [...m[3].matchAll(/<(\w+)/g)].map((x) => x[1]).filter((x) => ma.get(x) && !['Loading', 'Layout'].includes(x));
    kq.push({ app, path: p, file: c.length ? ma.get(c.at(-1)) : null });
  }
  return kq;
}

/** Thực đơn của app giáo viên: tên, mô tả, nhóm của từng mục. */
export function docThucDon() {
  const t = doc('apps/teacher/src/lib/nav.ts');
  const nhom = [...t.slice(t.indexOf('NAV_GROUPS')).matchAll(/\{ id: '([^']+)', label: '([^']+)', icon/g)].map((m) => ({ id: m[1], ten: m[2] }));
  const muc = new Map();
  for (const l of t.slice(t.indexOf('export const NAV: NavItem[]')).split('\n')) {
    const m = l.match(/^  \{ (?:group: '([^']+)', )?to: '([^']+)'.*?label: '([^']+)', desc: '([^']+)'/);
    if (m) muc.set(m[2], { nhom: m[1] ?? 'day', ten: m[3], mo: m[4], qt: /admin: true/.test(l) });
  }
  return { nhom, muc };
}

/** Chuỗi bắt đầu bằng "/" trong mã; ${…} (kể cả lồng nhau) thành ":x". */
function chuoi(t) {
  const kq = [];
  const bien = new Map([...t.matchAll(/const (\w+) = `(\/[^`]*)`/g)].map((m) => [m[1], m[2].replace(/\$\{[^}]*\}/g, ':x')]));
  for (let i = 0; i < t.length; i++) {
    const q = t[i];
    if (q !== "'" && q !== '"' && q !== '`') continue;
    let s = '', j = i + 1, dau = t[j] === '/';
    if (q === '`' && t[j] === '$') { const m = t.slice(j).match(/^\$\{(\w+)\}/); if (m && bien.has(m[1])) { s = bien.get(m[1]); j += m[0].length; dau = true; } }
    if (!dau) continue;
    for (; j < t.length && t[j] !== q && t[j] !== '\n'; j++) {
      if (q === '`' && t[j] === '$' && t[j + 1] === '{') { let sau = 0; do { if (t[j] === '{') sau++; else if (t[j] === '}') sau--; j++; } while (sau && j < t.length); j--; s += ':x'; } else s += t[j];
    }
    if (/^\/[a-z:]/.test(s) || /(?:to=|nav\(|to: |navigate\()\{?$/.test(t.slice(Math.max(0, i - 10), i))) kq.push(s);
  }
  return kq;
}

function khop(routes, l) {
  const a = l.replace(/[?#].*$/, '').replace(/(:x)+$/, ':x').split('/').filter(Boolean);
  let hay = null, cao = -1;
  for (const r of routes) {
    const b = r.path.split('/').filter(Boolean);
    // Phần đuôi "?giao=…" viết trong ${…} dính vào mã trang: "/bai/:x:x" vẫn là "/bai/:id".
    if (a.length !== b.length) continue;
    let d = 0;
    const ok = b.every((x, i) => { if (x[0] === ':') { d += a[i][0] === ':' ? 2 : 1; return true; } if (x === a[i] || a[i] === `${x}:x`) { d += 3; return true; } return false; });
    if (ok && d > cao) { cao = d; hay = r; }
  }
  return hay;
}

/** Thanh bên, đầu trang, chuông… có ở mọi trang nên không tính là liên kết riêng của trang nào. */
const CHUNG = /components\/(Layout|SideNav|CommandPalette|Common|common|NotifyBell|Site|SiteBits)\.tsx$|lib\/(nav|access|deepLink|authLink|vaoThe)\.ts$/;
const MO_NOI_DUNG = 'apps/teacher/src/pages/admin/quantri/chung.tsx';

function lienKet(r, routes) {
  if (!r.file) return [];
  const goc = r.file.split('/src/')[0] + '/src/';
  const trang = new Set(routes.filter((x) => x.app === r.app).map((x) => x.file));
  const xem = new Set(), cho = [r.file], ra = new Set();
  let moNoiDung = false;
  while (cho.length) {
    const f = cho.pop();
    if (!f || xem.has(f)) continue;
    xem.add(f);
    const t = doc(f);
    if (f === MO_NOI_DUNG ? moNoiDung : true) for (const s of chuoi(t)) { const k = khop(routes.filter((x) => x.app === r.app), s); if (k && k.path !== r.path) ra.add(k.path); }
    for (const m of t.matchAll(/import ([^;]*?) from '(\.[^']+)'|import\('(\.[^']+)'\)/g)) {
      const d = tep(f, m[2] ?? m[3]);
      if (!d || !d.startsWith(goc) || trang.has(d) || CHUNG.test(d) || /import type/.test(m[0])) continue;
      if (d === MO_NOI_DUNG && /openPath|LogList/.test(m[1] ?? '')) moNoiDung = true;
      cho.push(d);
    }
  }
  return [...ra];
}

/** Toàn bộ trang, kèm lỗi thiếu tên / thiếu tệp. */
export function docTrang() {
  const { nhom, muc } = docThucDon();
  const loi = [];
  const routes = Object.keys(APPS).flatMap(docRoute);
  const nhomGv = [{ id: 'toi', ten: 'Của tôi' }];
  const trang = routes.map((r) => {
    const n = r.app === 'teacher' ? muc.get(r.path) : undefined;
    const g = TEN[r.app][r.path];
    if (!n && !g) loi.push(`Trang ${r.path} (${APPS[r.app].ngan}) chưa có tên: thêm vào TEN.${r.app} trong tools/so-do/du-lieu.mjs`);
    if (!r.file) loi.push(`Trang ${r.path} (${APPS[r.app].ngan}): không tìm thấy tệp mã`);
    const [ten, mo, nh, cha] = g ?? [n?.ten ?? r.path, n?.mo ?? '', n?.nhom ?? 'day', null];
    return { id: `${r.app}:${r.path}`, app: r.app, path: r.path, file: r.file, ten, mo, nhom: r.path === '/' && r.app === 'teacher' ? 'toi' : nh, cha: cha ? `${r.app}:${cha}` : null, menu: !!n, qt: r.path.startsWith('/quan-tri'), ra: lienKet(r, routes).map((p) => `${r.app}:${p}`) };
  });
  const co2 = new Set(trang.map((p) => p.id));
  for (const a of Object.keys(TEN)) for (const [p, v] of Object.entries(TEN[a])) {
    if (!co2.has(`${a}:${p}`)) loi.push(`TEN.${a} có ${p} nhưng app không còn trang này`);
    if (v[3] && !co2.has(`${a}:${v[3]}`)) loi.push(`TEN.${a} ${p}: trang cha ${v[3]} không có`);
  }
  return { trang, nhom: { teacher: [...nhomGv, ...nhom], learner: NHOM.learner, present: NHOM.present }, loi };
}
