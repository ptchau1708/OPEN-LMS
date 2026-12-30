/** Hộp nộp bài — Supabase (SQL 46) và Edge Function `nop-bai`. */
import type {
  DriveInfo, DropBox, DropBoxInput, DropFile, DropFind, DropItem, DropJob, DropList, DropSource, MyDrops,
} from '@openedu/contracts';
import { getSupabaseClient, type V2Client } from '../supabase/client';
import { seeServerTime } from './clock';
import { sendDrop, type DropWire } from './send';

const THUMBS = 'nop-bai-nho';
const DIRECT_KEY = 'openedu:nop-bai:qua-may-chu';
const VI = /[À-ỹ]/;
export class DropError extends Error {
  constructor(message: string, readonly code: string) { super(message); this.name = 'DropError'; }
}
interface PgError { message: string; code?: string }
const noSql = (e: PgError) => e.code === 'PGRST202' || e.code === '42883';

function fail(e: PgError, vi: string): never {
  if (noSql(e)) throw new DropError('Cần chạy tệp SQL 46 (nộp bài) trên Supabase trước.', 'missing');
  throw new DropError(e.message && VI.test(e.message) ? e.message : vi, e.code ?? 'error');
}

async function fnError(error: unknown, vi: string, fn = 'nop-bai'): Promise<DropError> {
  const e = error as { name?: string; context?: Response } | null;
  if (e?.name === 'FunctionsFetchError') {
    return new DropError(typeof navigator !== 'undefined' && navigator.onLine === false ? 'Máy đang mất mạng. Có mạng lại thì bấm Gửi lại nhé.' : 'Chưa kết nối được máy chủ. Thử lại sau ít phút nhé.', 'network');
  }
  type Body = { error?: unknown; code?: unknown } | null | undefined;
  const body = await e?.context?.clone().json().catch(() => null) as Body;
  const status = e?.context?.status ?? 0;
  if (status === 404 && typeof body?.error !== 'string') return new DropError('Máy chủ nhận bài chưa được bật. Báo quản trị trường triển khai hàm ' + fn + '.', 'not_deployed');
  return new DropError(typeof body?.error === 'string' && VI.test(body.error) ? body.error : vi, typeof body?.code === 'string' ? body.code : 'error');
}

/** Không nhúc nhích từng này lâu thì coi là mạng đứng: bỏ lượt gửi thẳng, chuyển sang gửi qua máy chủ. */
const STALL_MS = 45_000;
function putDirect(url: string, f: DropJob['files'][number], onBytes: (n: number) => void): Promise<void> {
  if (!url.startsWith('https://www.googleapis.com/')) return Promise.reject(new Error('địa chỉ lạ'));
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    let dog: ReturnType<typeof setTimeout> | undefined;
    const alive = () => { clearTimeout(dog); dog = setTimeout(() => x.abort(), STALL_MS); };
    x.open('PUT', url);
    x.setRequestHeader('Content-Type', f.mime);
    x.upload.onprogress = (e) => { alive(); onBytes(Math.min(e.loaded, f.blob.size)); };
    x.onload = () => (x.status >= 200 && x.status < 300 ? ok() : no(new Error(String(x.status))));
    x.onerror = x.onabort = () => no(new Error('mạng'));
    x.onloadend = () => clearTimeout(dog);
    alive();
    x.send(f.blob);
  });
}

export class SupabaseDropSource implements DropSource {
  private clientP: Promise<V2Client>;
  constructor(client?: V2Client) { this.clientP = client ? Promise.resolve(client) : getSupabaseClient(); }

  private async rpc<T>(name: string, args: Record<string, unknown>, vi: string): Promise<T> {
    const { data, error } = await (await this.clientP).rpc(name, args);
    if (error) fail(error, vi);
    return data as T;
  }
  private async fn<T>(body: Record<string, unknown>, vi: string): Promise<T> {
    const { data, error } = await (await this.clientP).functions.invoke('nop-bai', { body });
    if (error) throw await fnError(error, vi);
    return data as T;
  }
  /** Đổi đường dẫn ảnh nhỏ trong kho thành địa chỉ xem được. Không kí được thì bỏ, tệp vẫn mở bình thường. */
  private async sign<T extends { files: DropFile[] }>(rows: T[]): Promise<T[]> {
    const paths = [...new Set(rows.flatMap((r) => r.files.map((f) => f.thumb)).filter((x): x is string => !!x))];
    const url = new Map<string, string>();
    const sb = await this.clientP;
    for (let i = 0; i < paths.length; i += 200) {
      const { data } = await sb.storage.from(THUMBS).createSignedUrls(paths.slice(i, i + 200), 3600);
      for (const x of data ?? []) if (x.path && x.signedUrl) url.set(x.path, x.signedUrl);
    }
    return rows.map((r) => ({ ...r, files: r.files.map(({ thumb, ...f }) => ({ ...f, ...(thumb && url.has(thumb) ? { thumb: url.get(thumb) } : {}) })) }));
  }

  async list(classId: string | null, archived: boolean): Promise<DropList> {
    try {
      const r = await this.rpc<DropList>('drop_boxes_list', { p_class: classId, p_archived: archived }, 'Chưa tải được các hộp nộp bài.');
      seeServerTime(r.boxes[0]?.now);
      return r;
    } catch (e) {
      if (e instanceof DropError && e.code === 'missing') return { ready: false, missing: true, boxes: [] };
      throw e;
    }
  }
  private async box<T extends DropBox>(name: string, args: Record<string, unknown>, vi: string): Promise<T> {
    const b = await this.rpc<T>(name, args, vi);
    seeServerTime(b.now);
    return b;
  }
  get(id: string) { return this.box<DropBox & { ready: boolean }>('drop_box_get', { p_box: id }, 'Chưa mở được hộp nộp bài này.'); }
  save(b: DropBoxInput) { return this.box('drop_box_save', { p: b }, 'Chưa lưu được hộp nộp bài.'); }
  open(id: string, o: Parameters<DropSource['open']>[1]) {
    return this.box('drop_box_open', { p_box: id, p_opens: o.opensAt ?? null, p_closes: o.closesAt ?? null, p_students: o.studentIds ?? [], p_name: o.name ?? '' }, 'Chưa mở được hộp nộp bài.');
  }
  close(id: string) { return this.box('drop_box_close', { p_box: id }, 'Chưa đóng được hộp nộp bài.'); }
  until(id: string, closesAt: string | null) { return this.box('drop_box_until', { p_box: id, p_closes: closesAt }, 'Chưa đổi được giờ đóng.'); }
  async remove(id: string) { const n = await this.rpc<number>('drop_box_delete', { p_box: id }, 'Chưa xoá được hộp nộp bài.'); this.sweep(); return n; }
  async find(f: DropFind) {
    const r = await this.rpc<{ total: number; rows: DropItem[] }>('drop_find', { p: Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== '')) }, 'Chưa tìm được bài nộp.');
    return { total: r.total, rows: await this.sign(r.rows) };
  }
  async removeItems(ids: string[]) { const n = await this.rpc<number>('drop_items_delete', { p_items: ids }, 'Chưa xoá được bài nộp.'); this.sweep(); return n; }

  async mine(): Promise<MyDrops> {
    try {
      const r = await this.rpc<MyDrops>('drop_mine', {}, 'Chưa tải được trang nộp bài.');
      return { ready: r.ready, boxes: await Promise.all(r.boxes.map(async (b) => ({ ...b, items: b.items.length ? await this.sign(b.items) : b.items }))) };
    } catch (e) {
      if (e instanceof DropError && e.code === 'missing') return { ready: false, missing: true, boxes: [] };
      throw e;
    }
  }
  send(job: DropJob, onProgress?: (part: number) => void): Promise<void> {
    const wire: DropWire = {
      begin: (j) => this.fn({ action: 'begin', boxId: j.boxId, note: j.note, files: j.files.map((f) => ({ kind: f.kind, name: f.name, mime: f.mime, size: f.blob.size })) }, 'Chưa gửi được bài. Em thử lại nhé.'),
      direct: putDirect,
      relay: async (id, f) => {
        const { error } = await (await this.clientP).functions.invoke(`nop-bai?put=${id}`, { body: f.blob });
        if (error) throw await fnError(error, 'Chưa gửi được tệp. Em thử lại nhé.');
      },
      finish: async (itemId, thumbs) => (await this.fn<{ left: string[] }>({ action: 'finish', itemId, thumbs }, 'Chưa kiểm được bài đã gửi. Em bấm Gửi lại nhé.')).left,
      directOk: () => { try { return sessionStorage.getItem(DIRECT_KEY) !== '1'; } catch { return true; } },
      setDirectOk: (ok) => { try { if (ok) sessionStorage.removeItem(DIRECT_KEY); else sessionStorage.setItem(DIRECT_KEY, '1'); } catch { /* chế độ riêng tư */ } },
    };
    return sendDrop(wire, job, onProgress);
  }
  async removeMine(itemId: string) { await this.rpc('drop_remove_mine', { p_item: itemId }, 'Chưa gỡ được bài.'); this.sweep(); }

  async file(f: Pick<DropFile, 'id' | 'mime'>): Promise<Blob> {
    const b = await this.fn<Blob>({ action: 'open', fileId: f.id }, 'Chưa mở được tệp này.');
    return new Blob([b], { type: f.mime });
  }
  /** Bỏ tệp của bài đã xoá vào thùng rác Drive. Chạy ngầm; chưa xong thì lần xoá sau dọn tiếp. */
  private sweep(turn = 0): void {
    void this.fn<{ left: number }>({ action: 'sweep' }, '').then((r) => { if (r.left > 0 && turn < 10) this.sweep(turn + 1); }).catch(() => undefined);
  }

  async drive(): Promise<DriveInfo> {
    try {
      const i = await this.fn<DriveInfo>({ action: 'status' }, 'Chưa xem được kho Google Drive.');
      if (i.trash > 0 && i.connected) this.sweep();
      return i;
    } catch (e) {
      if (!(e instanceof DropError) || e.code !== 'not_deployed') throw e;
      return { configured: false, connected: false, email: null, files: 0, bytes: 0, trash: 0, missing: true, lastError: e.message };
    }
  }
  connectDrive(o: { code?: string; change?: boolean }) { return this.fn<DriveInfo>({ action: 'connect', ...o }, 'Chưa nối được Google Drive.'); }
  disconnectDrive() { return this.fn<DriveInfo>({ action: 'disconnect' }, 'Chưa ngắt được Google Drive.'); }
  async testDrive(): Promise<boolean> {
    const t = await this.fn<{ id: string; url: string }>({ action: 'test' }, 'Chưa gửi thử được lên Google Drive.');
    await putDirect(t.url, { kind: 'pdf', name: '', mime: 'text/plain', blob: new Blob(['OPEN-EDU chay thu.'], { type: 'text/plain' }) }, () => undefined).catch(() => undefined);
    return (await this.fn<{ direct: boolean }>({ action: 'testDone', id: t.id }, 'Chưa kiểm được tệp thử trên Google Drive.')).direct;
  }
  async carryDrive() {
    const { data, error } = await (await this.clientP).functions.invoke('kho-anh', { body: { action: 'run', retry: true } });
    if (error) throw await fnError(error, 'Chưa chuyển được ảnh sang Google Drive.', 'kho-anh');
    return data as { copied: number; failed: number; stopped?: string };
  }
}
