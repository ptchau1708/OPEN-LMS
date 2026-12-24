/**
 * /goi/<mã thầy cô>/<mã gói>/<đường dẫn> → tệp của gói HTML5 trong kho "goi-html5" của Supabase, đúng loại tệp.
 * Kho trả HTML dưới dạng chữ thường nên gói không chạy thẳng từ kho được; hàm này chỉ đọc đúng một kho đó.
 * Biến môi trường của project Vercel: SUPABASE_URL (địa chỉ project, không bí mật). Hướng dẫn: docs/KHO_ANH_AM_THANH.md.
 */
const TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', xhtml: 'application/xhtml+xml', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', map: 'application/json', wasm: 'application/wasm', xml: 'application/xml; charset=utf-8', xsd: 'application/xml', dtd: 'application/xml-dtd',
  txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', vtt: 'text/vtt; charset=utf-8', srt: 'text/plain; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', bmp: 'image/bmp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', eot: 'application/vnd.ms-fontobject', pdf: 'application/pdf',
};

/** Giống storageKey trong packages/data/src/media/goi.ts. */
export function storageKey(path) {
  let out = '';
  for (const b of new TextEncoder().encode(path.normalize('NFC'))) {
    const c = String.fromCharCode(b);
    out += /[A-Za-z0-9._/-]/.test(c) ? c : `=${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

/** Đường dẫn trong kho, hoặc null khi địa chỉ không phải của một gói. */
export function keyOf(pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return null; }
  const m = /^\/goi\/([0-9a-f]{8}-[0-9a-f-]{27}\/[A-Za-z0-9_-]{1,80}\/[^\\]+)$/i.exec(p);
  if (!m || m[1].split('/').some((x) => x === '..' || x === '.' || x === '')) return null;
  return storageKey(m[1]);
}

/**
 * Vercel chuyển /goi/… tới hàm này, đường dẫn gốc nằm trong ?p=… (vercel.json). Đọc p ở dạng thô để giữ dấu "+";
 * tên tệp có dấu có thể bị mã hoá hai lần nên thử thêm cách đọc thứ hai.
 */
export function keysOf(url) {
  const u = new URL(url);
  const raw = u.pathname.startsWith('/goi/') ? u.pathname : `/goi/${/[?&]p=([^&]*)/.exec(u.search)?.[1] ?? ''}`;
  let twice = '';
  try { twice = decodeURIComponent(raw); } catch { /* bỏ qua */ }
  return [...new Set([keyOf(raw), twice.includes('%') ? keyOf(twice) : null])].filter(Boolean);
}

export function typeOf(key) {
  const ext = /\.([A-Za-z0-9]+)$/.exec(key);
  return (ext && TYPES[ext[1].toLowerCase()]) || 'application/octet-stream';
}

const plain = (status, text) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

async function serve(request) {
  const base = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) return plain(503, 'Chưa đặt biến SUPABASE_URL.');
  const keys = keysOf(request.url);
  if (!keys.length) return plain(404, 'Không có tệp này.');
  const range = request.headers.get('range');
  let key = keys[0], res;
  for (key of keys) {
    res = await fetch(`${base}/storage/v1/object/public/goi-html5/${key}`, { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers: range ? { range } : {} });
    if (res.ok || res.status === 416) break;
  }
  if (!res.ok) return plain(res.status === 416 ? 416 : 404, 'Không có tệp này.');
  const h = new Headers({
    'content-type': typeOf(key),
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
    'x-robots-tag': 'noindex',
    'accept-ranges': 'bytes',
  });
  for (const k of ['content-range', 'etag', 'last-modified']) { const v = res.headers.get(k); if (v) h.set(k, v); }
  if (!res.headers.get('content-encoding')) { const n = res.headers.get('content-length'); if (n) h.set('content-length', n); }
  return new Response(request.method === 'HEAD' ? null : res.body, { status: res.status, headers: h });
}

export const GET = serve;
export const HEAD = serve;
