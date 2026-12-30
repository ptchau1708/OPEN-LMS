/**
 * Địa chỉ xem tệp có chữ kí và có hạn cho Edge Function `kho-anh` (thẻ <img>, <audio> không gửi kèm được phiên đăng nhập). Mã THUẦN.
 * Ai được cấp địa chỉ thì đã kiểm ở v2.work_files_open. Địa chỉ dùng được 2–4 giờ; trong cùng một khoảng 2 giờ, một tệp luôn ra
 * cùng một địa chỉ để trình duyệt nhớ được ảnh đã tải.
 */
const STEP = 2 * 3600; // giây

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unb64(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  try {
    const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}
async function keyOf(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', new TextEncoder().encode(`openedu-kho-anh:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export interface LinkFile { driveId: string; mime: string }

/** Các mã xem cho nhiều tệp, cùng thứ tự. */
export async function signLinks(files: LinkFile[], secret: string, now: Date): Promise<string[]> {
  const exp = (Math.floor(now.getTime() / 1000 / STEP) + 2) * STEP;
  const key = await keyOf(secret);
  return Promise.all(files.map(async (f) => {
    const body = b64(new TextEncoder().encode(JSON.stringify([f.driveId, f.mime, exp])));
    return `${body}.${b64(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))))}`;
  }));
}

/** null = sai chữ kí hoặc đã hết hạn. */
export async function readLink(token: string, secret: string, now: Date): Promise<(LinkFile & { leftSec: number }) | null> {
  const [body, sig, more] = token.length <= 1000 ? token.split('.') : [];
  const mac = sig && more === undefined ? unb64(sig) : null;
  if (!body || !mac) return null;
  if (!(await crypto.subtle.verify('HMAC', await keyOf(secret), mac, new TextEncoder().encode(body)))) return null;
  try {
    const [driveId, mime, exp] = JSON.parse(new TextDecoder().decode(unb64(body)!)) as [unknown, unknown, unknown];
    const leftSec = Number(exp) - Math.floor(now.getTime() / 1000);
    return typeof driveId === 'string' && typeof mime === 'string' && leftSec > 0 ? { driveId, mime, leftSec } : null;
  } catch {
    return null;
  }
}
