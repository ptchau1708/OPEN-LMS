/**
 * Khoá refresh token Google trước khi lưu vào v2.google_task_links (AES-GCM, khoá suy từ GOOGLE_CLIENT_SECRET).
 * Lộ bản sao CSDL mà không có secret của Edge Function → token vô dụng. Đổi GOOGLE_CLIENT_SECRET → các kết nối cũ
 * không mở được nữa, GV kết nối lại (docs/GOOGLE_TASKS.md). Mã THUẦN (Web Crypto có sẵn ở Deno và Node ≥ 20).
 */
const PREFIX = 'v1';

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function keyFor(secret: string): Promise<CryptoKey> {
  if (!secret) throw new Error('Thiếu khoá mã hoá.');
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`openedu-google-tasks:${secret}`));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function sealToken(plain: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(secret), new TextEncoder().encode(plain)));
  return `${PREFIX}.${b64url(iv)}.${b64url(ct)}`;
}

/** null = không mở được (sai khoá, dữ liệu hỏng). */
export async function openToken(sealed: string, secret: string): Promise<string | null> {
  const [v, iv, ct] = String(sealed ?? '').split('.');
  if (v !== PREFIX || !iv || !ct) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await keyFor(secret), fromB64url(ct));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}
