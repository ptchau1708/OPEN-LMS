/**
 * Gọi Google Drive API v3 trên một `fetch` tiêm vào — Edge Function `nop-bai` dùng, kiểm thử bằng phản hồi giả. Mã THUẦN.
 *
 *  - Quyền xin là `drive.file`: app chỉ thấy tệp và thư mục do chính nó tạo, không đọc được phần còn lại của Drive.
 *  - Mã tệp được xin TRƯỚC (files.generateIds) rồi mới gửi: gửi lại cùng mã thì Google trả 409 chứ không tạo tệp trùng,
 *    và máy chủ biết ngay tệp nào để kiểm sau khi máy học sinh gửi thẳng lên Drive.
 */
export const DRIVE_API = 'https://www.googleapis.com/drive/v3';
export const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_SCOPES = ['openid', 'email', DRIVE_SCOPE] as const;
const FOLDER = 'application/vnd.google-apps.folder';

export type DriveFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array }) => Promise<Response>;
export type DriveErrorCode = 'network' | 'revoked' | 'not_found' | 'full' | 'rate' | 'server' | 'api_disabled' | 'scope' | 'exists' | 'bad_request';

const MSG: Record<Exclude<DriveErrorCode, 'bad_request'>, string> = {
  network: 'Máy chủ chưa kết nối được tới Google Drive. Thử lại sau ít phút.',
  revoked: 'Google không còn cho OPEN-EDU dùng kho Drive này. Quản trị cần nối lại Google Drive.',
  not_found: 'Không tìm thấy tệp trên Google Drive. Có thể tệp đã bị xoá hoặc chuyển đi trong Drive.',
  full: 'Kho Google Drive đã đầy. Quản trị cần dọn bớt hoặc mua thêm dung lượng.',
  rate: 'Google Drive đang bận. Đợi một phút rồi thử lại.',
  server: 'Máy chủ Google Drive đang bận. Thử lại sau ít phút.',
  api_disabled: 'Dự án Google Cloud của trường chưa bật "Google Drive API". Báo quản trị trường.',
  scope: 'Lúc nối chưa đánh dấu ô cho phép OPEN-EDU lưu tệp vào Google Drive. Quản trị nối lại và đánh dấu ô đó.',
  exists: 'Tệp này đã có trên Google Drive.',
};

export class DriveError extends Error {
  constructor(readonly code: DriveErrorCode, readonly status: number, message?: string) {
    super(message ?? (code === 'bad_request' ? `Google Drive báo lỗi ${status}.` : MSG[code]));
    this.name = 'DriveError';
  }
}

export function driveErrorOf(status: number, raw: string): DriveError {
  if (status === 401) return new DriveError('revoked', status);
  if (status === 404) return new DriveError('not_found', status);
  if (status === 409) return new DriveError('exists', status);
  if (status === 403) {
    if (/storageQuotaExceeded|activeItemCreationLimitExceeded/i.test(raw)) return new DriveError('full', status);
    if (/accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(raw)) return new DriveError('api_disabled', status);
    if (/rateLimit|dailyLimit/i.test(raw)) return new DriveError('rate', status);
    if (/insufficient|SCOPE/i.test(raw)) return new DriveError('scope', status);
  }
  if (status === 429) return new DriveError('rate', status);
  if (status >= 500) return new DriveError('server', status);
  return new DriveError('bad_request', status);
}

export interface DriveStat { id: string; size: number; mime: string; trashed: boolean }
export interface DriveAbout { email: string; /** Không có = không giới hạn. */ limit?: number; usage: number }

const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

export class DriveApi {
  /** token(true) = xin khoá mới vì khoá đang giữ bị từ chối. */
  constructor(private fetch: DriveFetch, private token: (fresh?: boolean) => Promise<string>, private wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {}

  /** Gọi Google; 401 thì xin khoá mới một lần, bận thì thử lại hai lần. */
  private async call(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Response> {
    let fresh = false;
    for (let turn = 0; ; turn++) {
      const auth = { Authorization: `Bearer ${await this.token(fresh)}` };
      let res: Response | null = null;
      try {
        res = await this.fetch(url, { ...init, headers: { ...init.headers, ...auth } });
      } catch { /* mất mạng: thử lại bên dưới */ }
      if (res?.ok) return res;
      const err = res ? driveErrorOf(res.status, await res.text().catch(() => '')) : new DriveError('network', 0);
      if (err.status === 401 && !fresh) { fresh = true; continue; }
      if (turn < 2 && (err.code === 'rate' || err.code === 'server' || err.code === 'network')) { await this.wait(400 * 3 ** turn); continue; }
      throw err;
    }
  }

  private async json(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<Record<string, unknown>> {
    const v: unknown = await (await this.call(url, init)).json().catch(() => null);
    return v && typeof v === 'object' ? v as Record<string, unknown> : {};
  }

  async about(): Promise<DriveAbout> {
    const r = await this.json(`${DRIVE_API}/about?fields=user(emailAddress),storageQuota(limit,usage)`);
    const q = (r.storageQuota ?? {}) as Record<string, unknown>;
    return { email: String((r.user as { emailAddress?: string } | undefined)?.emailAddress ?? ''), usage: num(q.usage), ...(q.limit != null ? { limit: num(q.limit) } : {}) };
  }

  async ids(count: number): Promise<string[]> {
    const r = await this.json(`${DRIVE_API}/files/generateIds?count=${count}&space=drive&type=files`);
    const ids = (Array.isArray(r.ids) ? r.ids : []).filter((x): x is string => typeof x === 'string' && x.length > 0);
    if (ids.length < count) throw new DriveError('server', 200);
    return ids;
  }

  /** Tạo thư mục với mã xin trước; đã có (người khác vừa tạo) thì thôi. */
  async makeFolder(f: { id: string; name: string; parent?: string }): Promise<void> {
    try {
      await this.call(`${DRIVE_API}/files?fields=id`, {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ id: f.id, name: f.name, mimeType: FOLDER, ...(f.parent ? { parents: [f.parent] } : {}) }),
      });
    } catch (e) {
      if (!(e instanceof DriveError) || e.code !== 'exists') throw e;
    }
  }

  /**
   * Mở lượt gửi, trả địa chỉ nhận tệp. Địa chỉ này chỉ gửi được đúng một tệp, không đọc được gì trong Drive.
   * `origin`: trang của học sinh — Google cần biết để trình duyệt được gửi thẳng tới địa chỉ này.
   */
  async startUpload(f: { id: string; name: string; mime: string; size: number; parent: string; origin?: string }): Promise<string> {
    const res = await this.call(`${DRIVE_UPLOAD}?uploadType=resumable&fields=id,size`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': f.mime, 'X-Upload-Content-Length': String(f.size),
        ...(f.origin ? { Origin: f.origin } : {}),
      },
      body: JSON.stringify({ id: f.id, name: f.name, mimeType: f.mime, parents: [f.parent] }),
    });
    const url = res.headers.get('Location') ?? '';
    if (!url.startsWith('https://www.googleapis.com/')) throw new DriveError('server', res.status);
    return url;
  }

  /** Máy chủ gửi hộ (khi trình duyệt không gửi thẳng được). */
  async putBytes(url: string, mime: string, bytes: Uint8Array): Promise<void> {
    let res: Response;
    try {
      res = await this.fetch(url, { method: 'PUT', headers: { 'Content-Type': mime }, body: bytes });
    } catch {
      throw new DriveError('network', 0);
    }
    if (!res.ok) throw driveErrorOf(res.status, await res.text().catch(() => ''));
    await res.body?.cancel().catch(() => undefined);
  }

  /** null = chưa có tệp này. */
  async stat(id: string): Promise<DriveStat | null> {
    try {
      const r = await this.json(`${DRIVE_API}/files/${encodeURIComponent(id)}?fields=id,size,mimeType,trashed`);
      return { id, size: num(r.size), mime: String(r.mimeType ?? ''), trashed: r.trashed === true };
    } catch (e) {
      if (e instanceof DriveError && e.code === 'not_found') return null;
      throw e;
    }
  }

  /** `range`: đầu mục Range của trình duyệt (nghe ghi âm từ giữa chừng). */
  open(id: string, range?: string): Promise<Response> {
    return this.call(`${DRIVE_API}/files/${encodeURIComponent(id)}?alt=media`, range ? { headers: { Range: range } } : {});
  }

  /** Bỏ vào thùng rác của Drive (Google giữ 30 ngày rồi mới xoá hẳn). Tệp không còn cũng coi là xong. */
  async trash(id: string): Promise<void> {
    try {
      await this.call(`${DRIVE_API}/files/${encodeURIComponent(id)}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: '{"trashed":true}' });
    } catch (e) {
      if (!(e instanceof DriveError) || e.code !== 'not_found') throw e;
    }
  }
}
