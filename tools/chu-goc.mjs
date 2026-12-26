/**
 * Lấy câu chữ tiếng Việt hiện trên màn hình của app học sinh, app giáo viên từ mã nguồn, để quản trị tìm và thay
 * (Quản trị → Giao diện → Sửa chữ, docs/QUAN_TRI.md). Dùng như một phần cắm Vite: import từ 'virtual:chu-goc'.
 * Xem thử: node tools/chu-goc.mjs [chữ cần tìm]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(path.join(ROOT, 'apps/teacher/package.json'))('typescript');
const SHARED = ['packages/ui/src', 'packages/activity-engine/src', 'packages/lesson-player/src'];
const DIRS = { hs: ['apps/learner/src', ...SHARED], gv: ['apps/teacher/src', ...SHARED] };
const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
const NBSP = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"' };
export const plain = (s) => s.replace(/&(nbsp|amp|lt|gt|quot);/g, (_, k) => NBSP[k]).normalize('NFC').replace(/\s+/g, ' ').trim();
/** Bỏ chuỗi không phải câu chữ hiện ra: từ khoá tìm, mẫu, đường dẫn, bài đọc dài. */
const ok = (s) => s.length >= 2 && s.length <= 240 && /\p{L}/u.test(s) && !/^[a-z0-9-]+$/.test(s) && !/^https?:|^\/|^#|[{}<>]/.test(s);

export function stringsOf(code, file = 'x.tsx') {
  const out = new Set();
  const src = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const add = (raw, jsx) => { const s = plain(raw); if (ok(s) && (jsx || VI.test(s))) out.add(s); };
  const walk = (n) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    if (ts.isJsxText(n)) add(n.text, true);
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) add(n.text, false);
    ts.forEachChild(n, walk);
  };
  walk(src);
  return out;
}
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return /^(__tests__|test|node_modules)$/.test(e.name) ? [] : files(p);
    return /\.tsx?$/.test(e.name) && !/\.(test|d)\.tsx?$/.test(e.name) ? [p] : [];
  });
}
export function collect() {
  return Object.fromEntries(Object.entries(DIRS).map(([app, dirs]) => {
    const all = new Set();
    for (const d of dirs) for (const f of files(path.join(ROOT, d))) for (const s of stringsOf(fs.readFileSync(f, 'utf8'), f)) all.add(s);
    return [app, [...all].sort((a, b) => a.length - b.length || a.localeCompare(b, 'vi'))];
  }));
}

export function chuGoc() {
  const id = 'virtual:chu-goc';
  return {
    name: 'chu-goc',
    resolveId: (x) => (x === id ? `\0${id}` : undefined),
    load: (x) => (x === `\0${id}` ? `export default ${JSON.stringify(collect())}` : undefined),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t = Date.now();
  const r = collect();
  const q = process.argv.slice(2).join(' ').toLowerCase();
  for (const [app, list] of Object.entries(r)) {
    console.log(`${app}: ${list.length} câu, ${Math.round(JSON.stringify(list).length / 1024)} KB`);
    if (q) console.log(list.filter((s) => s.toLowerCase().includes(q)).slice(0, 20));
  }
  console.log(`${Date.now() - t} ms`);
}
