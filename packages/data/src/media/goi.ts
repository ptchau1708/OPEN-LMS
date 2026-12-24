/**
 * Tải gói HTML5 (H5P / SCORM / HTML) đã giải nén từ trình duyệt của GV lên kho "goi-html5" (SQL 42).
 * Gói chạy qua máy chủ nội dung riêng (content-host → /goi/…), không chạy thẳng từ kho (docs/KHO_ANH_AM_THANH.md).
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { uid as newId, type ContentPackage, type PackageKind } from '@openedu/contracts';
import { hasContentOrigin, contentOrigin } from '../env';
import { useDataSource } from '../react';
import { getSupabaseClient } from '../supabase/client';

export const PACKAGE_BUCKET = 'goi-html5';
export const goiHtml5 = { maxFiles: 1500, maxTotalBytes: 150 * 1024 * 1024, maxFileBytes: 50 * 1024 * 1024 } as const;

export interface PackageFile { path: string; size: number }
export interface UploadProgress { done: number; total: number; bytes: number; totalBytes: number }
export interface UploadPackageInput {
  kind: PackageKind;
  title: string;
  entry: string;
  files: PackageFile[];
  /** Giải nén một nhóm tệp (theo đường dẫn trong gói). */
  read: (paths: string[]) => Record<string, Uint8Array>;
  onProgress?: (p: UploadProgress) => void;
}

/**
 * Kho chỉ nhận tên tệp không dấu: kí tự khác đổi thành "=XX" (mã UTF-8). content-host/api/goi.mjs đổi giống hệt khi đọc.
 */
export function storageKey(path: string): string {
  let out = '';
  for (const b of new TextEncoder().encode(path.normalize('NFC'))) {
    const c = String.fromCharCode(b);
    out += /[A-Za-z0-9._/-]/.test(c) ? c : `=${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

const friendly = (m: string, extra: object = {}) => Object.assign(new Error(m), { friendly: true, ...extra });

/** Lí do chưa tải gói lên được (null = được). */
export function packageUploadProblem(mode: 'demo' | 'supabase' | string): string | null {
  if (mode === 'demo') return 'Bản chạy thử không tải gói lên được. Trên bản chạy thật của trường, gói được tải lên ngay tại đây.';
  if (!hasContentOrigin()) return 'Trường chưa mở máy chủ chạy gói HTML5. Quản trị làm theo mục “Gói HTML5” trong docs/KHO_ANH_AM_THANH.md.';
  return null;
}

/** Chia nhóm để không giải nén cả gói vào bộ nhớ một lúc. */
export function batches(files: PackageFile[], maxBytes = 16 * 1024 * 1024, maxCount = 60): PackageFile[][] {
  const out: PackageFile[][] = [];
  let cur: PackageFile[] = [];
  let n = 0;
  for (const f of files) {
    if (cur.length && (n + f.size > maxBytes || cur.length >= maxCount)) { out.push(cur); cur = []; n = 0; }
    cur.push(f); n += f.size;
  }
  if (cur.length) out.push(cur);
  return out;
}

export function checkPackageFiles(files: PackageFile[]): void {
  const total = files.reduce((a, f) => a + f.size, 0);
  if (!files.length) throw friendly('Gói không có tệp nào.');
  if (files.length > goiHtml5.maxFiles) throw friendly(`Gói có ${files.length} tệp, nhiều hơn mức ${goiHtml5.maxFiles}.`);
  if (total > goiHtml5.maxTotalBytes) throw friendly(`Gói nặng ${Math.round(total / 1048576)} MB, hơn mức 150 MB. Thầy/cô giảm bớt video trong gói nhé.`);
  const big = files.find((f) => f.size > goiHtml5.maxFileBytes);
  if (big) throw friendly(`Tệp “${big.path}” nặng hơn 50 MB nên chưa tải lên được.`);
  if (files.some((f) => /(^|\/)\.\.(\/|$)|^\/|\\/.test(f.path))) throw friendly('Gói có đường dẫn tệp không hợp lệ.');
}

async function upload(input: UploadPackageInput): Promise<ContentPackage> {
  checkPackageFiles(input.files);
  const sb = await getSupabaseClient();
  const { data: s } = await sb.auth.getSession();
  const owner = s.session?.user.id;
  if (!owner) throw friendly('Thầy/cô đăng nhập lại nhé.');
  const id = newId('pkg');
  const root = `${owner}/${id}/`;
  const store = sb.storage.from(PACKAGE_BUCKET);
  const p: UploadProgress = { done: 0, total: input.files.length, bytes: 0, totalBytes: input.files.reduce((a, f) => a + f.size, 0) };
  const sent: string[] = [];
  const one = async (f: PackageFile, body: Uint8Array) => {
    const key = root + storageKey(f.path);
    let last = '';
    for (let k = 0; k < 3; k++) {
      const { error } = await store.upload(key, new Blob([body as BlobPart]), { contentType: 'application/octet-stream', upsert: false, cacheControl: '31536000' });
      // "đã có": lần thử trước đã lên tới nơi, chỉ mất tin trả lời.
      if (!error || /already exists|duplicate/i.test(error.message ?? '')) { sent.push(key); p.done++; p.bytes += f.size; input.onProgress?.({ ...p }); return; }
      last = error.message ?? '';
      if (/bucket not found/i.test(last)) throw friendly('Kho gói HTML5 chưa mở. Quản trị cần chạy tệp SQL 42 trong Supabase.', { needSql: 42 });
      if (/row-level security|violates|unauthorized/i.test(last)) throw friendly('Tài khoản này không tải gói lên được.');
      await new Promise((r) => setTimeout(r, 600 * (k + 1)));
    }
    throw friendly('Mạng chập chờn nên gói chưa lên hết. Thầy/cô thử lại nhé.', { cause: last });
  };
  try {
    for (const group of batches(input.files)) {
      const data = input.read(group.map((f) => f.path));
      const queue = [...group];
      const worker = async () => {
        for (let f = queue.shift(); f; f = queue.shift()) {
          const body = data[f.path];
          if (!body) throw friendly(`Không đọc được tệp “${f.path}” trong gói.`);
          await one(f, body);
        }
      };
      await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
    }
  } catch (e) {
    // Dọn phần đã lên, không để rác trong kho.
    for (let i = 0; i < sent.length; i += 100) await store.remove(sent.slice(i, i + 100)).catch(() => undefined);
    throw e;
  }
  return { id, kind: input.kind, title: input.title, baseUrl: `${contentOrigin()}goi/${root}`, entry: input.entry, ownerId: owner, createdAt: new Date().toISOString() };
}

/** Thư mục trong kho của một gói tải lên bằng app (gói đặt nơi khác → null). */
export function packageFolder(p: Pick<ContentPackage, 'id' | 'baseUrl'>): string | null {
  const m = /\/goi\/([0-9a-f-]{36}\/[A-Za-z0-9_-]+)\/$/i.exec(p.baseUrl);
  return m && m[1].endsWith(`/${p.id}`) ? m[1] : null;
}

/** Xoá các tệp của gói trong kho (gói đã bỏ khỏi danh sách). Không xoá được thì thôi, gói vẫn đã bỏ. */
export async function removePackageFiles(p: Pick<ContentPackage, 'id' | 'baseUrl'>): Promise<void> {
  const root = packageFolder(p);
  if (!root) return;
  const store = (await getSupabaseClient()).storage.from(PACKAGE_BUCKET);
  const walk = async (dir: string): Promise<string[]> => {
    const out: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data } = await store.list(dir, { limit: 1000, offset });
      for (const x of data ?? []) out.push(...(x.id ? [`${dir}/${x.name}`] : await walk(`${dir}/${x.name}`)));
      if ((data?.length ?? 0) < 1000) return out;
    }
  };
  const all = await walk(root);
  for (let i = 0; i < all.length; i += 100) await store.remove(all.slice(i, i + 100));
}

/** Tải gói lên rồi ghi vào danh sách gói. */
export function useUploadPackage() {
  const ds = useDataSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UploadPackageInput) => {
      const why = packageUploadProblem(ds.mode);
      if (why) throw friendly(why);
      const pkg = await upload(input);
      try {
        return await ds.savePackage(pkg);
      } catch (e) {
        await removePackageFiles(pkg).catch(() => undefined);
        throw e;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['packages'] }),
  });
}
