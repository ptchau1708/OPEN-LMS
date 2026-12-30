/**
 * Ảnh bài viết tay kèm câu trả lời viết (OPEN_RESPONSE). Bản thật: kho riêng `doc-to`, hs/<mã em>/<tệp>.jpg, chỉ em, thầy/cô của em
 * và quản trị mở được. Bản dùng thử: ảnh nhỏ nằm ngay trong câu trả lời. Ảnh nén trước khi gửi (khoảng 100–200 KB).
 */
import { useMemo } from 'react';
import type { DataSource } from '@openedu/contracts';
import { useDataSource } from './react';
import { getSupabaseClient } from './supabase/client';
import { compressWorkImage } from './workImage';

const BUCKET = 'doc-to';
const HOUR = 3600;

async function addPhoto(ds: DataSource, f: Blob): Promise<string> {
  const demo = ds.mode === 'demo';
  const im = await compressWorkImage(f, demo ? { maxSide: 900, quality: 0.6 } : { maxSide: 1400, quality: 0.72 });
  if (demo) return im.url;
  const sb = await getSupabaseClient();
  const uid = (await sb.auth.getSession()).data.session?.user.id;
  if (!uid) throw new Error('Em đăng nhập lại rồi gửi ảnh nhé.');
  const blob = im.blob ?? (await (await fetch(im.url)).blob());
  const path = `hs/${uid}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error('Chưa gửi được ảnh. Em kiểm tra mạng rồi thử lại nhé.');
  return path;
}

async function photoUrls(refs: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const paths = refs.filter((r) => !r.startsWith('data:image/'));
  for (const r of refs) if (r.startsWith('data:image/')) out[r] = r;
  if (paths.length) {
    const { data, error } = await (await getSupabaseClient()).storage.from(BUCKET).createSignedUrls(paths, HOUR);
    if (error) throw error;
    for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  }
  return out;
}

/** Đồ dùng cho AnswerToolsProvider. `write` = false: chỉ xem ảnh (trang chấm, trang kết quả). */
export function useAnswerPhotos(write = true) {
  const ds = useDataSource();
  return useMemo(() => {
    // Chỉ xoá ngay ảnh gửi ở lượt này: ảnh của lượt trước có thể còn nằm trong bài đã nộp (quản trị dọn sau).
    const mine = new Set<string>();
    return {
      photoUrls,
      ...(write ? {
        addPhoto: async (f: Blob) => { const ref = await addPhoto(ds, f); mine.add(ref); return ref; },
        dropPhoto: (ref: string) => { if (ref.startsWith('hs/') && mine.delete(ref)) void getSupabaseClient().then((sb) => sb.storage.from(BUCKET).remove([ref])).catch(() => undefined); },
      } : {}),
    };
  }, [ds, write]);
}
