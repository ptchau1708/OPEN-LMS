/**
 * Kho ảnh và âm thanh của bài giảng, câu hỏi (docs/KHO_ANH_AM_THANH.md): GV tải từ máy lên, nhận về một địa chỉ dùng ngay.
 * Supabase: kho công khai "noi-dung" (SQL 42) — ai có địa chỉ đều xem được, nên không đưa ảnh có mặt học sinh lên đây.
 * Demo: nhúng thẳng vào nội dung (data URL) nên chỉ nhận tệp nhỏ.
 */
import { useMemo } from 'react';
import type { DataSource } from '@openedu/contracts';
import { useDataSource } from '../react';
import { getSupabaseClient } from '../supabase/client';
import { compressWorkImage } from '../workImage';

export const CONTENT_BUCKET = 'noi-dung';
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const DEMO_MAX_BYTES = 400 * 1024;
const KEEP_BYTES = 1024 * 1024;

export interface MediaService {
  /** Nén nếu cần rồi lưu → địa chỉ ảnh. */
  image: (f: Blob) => Promise<string>;
  /** Lưu tệp âm thanh → địa chỉ. */
  audio: (f: Blob) => Promise<string>;
}

const friendly = (m: string, extra: object = {}) => Object.assign(new Error(m), { friendly: true, ...extra });
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
};
const plainType = (t: string) => t.split(';')[0].trim().toLowerCase();

/** PNG / WebP / GIF nhỏ giữ nguyên (nền trong, ảnh động); ảnh khác nén về JPEG cạnh dài ≤ 1600. */
export async function prepareImage(f: Blob, maxSide = 1600): Promise<Blob> {
  const t = plainType(f.type);
  if (t && !t.startsWith('image/')) throw friendly('Tệp này không phải ảnh. Thầy/cô chọn ảnh JPG hoặc PNG nhé.');
  if (t === 'image/svg+xml') throw friendly('Chưa nhận ảnh SVG. Thầy/cô chọn ảnh JPG hoặc PNG nhé.');
  if ((t === 'image/png' || t === 'image/webp') && f.size <= KEEP_BYTES) return f;
  if (t === 'image/gif' && f.size <= 3 * KEEP_BYTES) return f;
  try {
    return (await compressWorkImage(f, { maxSide })).blob ?? f;
  } catch {
    throw friendly('Không mở được ảnh này. Thầy/cô chọn ảnh JPG hoặc PNG khác nhé.');
  }
}
function checkAudio(f: Blob, max: number): string {
  const t = plainType(f.type);
  if (!t.startsWith('audio/') || !EXT[t]) throw friendly('Chưa nhận loại tệp này. Thầy/cô dùng tệp mp3, m4a, wav hoặc ogg nhé.');
  if (f.size > max) throw friendly(`Tệp âm thanh lớn hơn ${max >= 1024 * 1024 ? `${Math.round(max / 1024 / 1024)} MB` : `${Math.round(max / 1024)} KB`}. Thầy/cô cắt ngắn rồi thử lại nhé.`);
  return t;
}
function toDataUrl(b: Blob): Promise<string> {
  return new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(friendly('Không đọc được tệp.'));
    r.readAsDataURL(b);
  });
}

const demoService: MediaService = {
  async image(f) {
    const b = await prepareImage(f, 800);
    const small = b.size > DEMO_MAX_BYTES ? ((await compressWorkImage(b, { maxSide: 800, quality: 0.7 })).blob ?? b) : b;
    if (small.size > DEMO_MAX_BYTES) throw friendly('Bản chạy thử chỉ nhận ảnh nhỏ. Thầy/cô chọn ảnh khác nhé.');
    return toDataUrl(small);
  },
  async audio(f) {
    checkAudio(f, DEMO_MAX_BYTES);
    return toDataUrl(f);
  },
};

const NEED_SQL42 = 'Kho ảnh và âm thanh chưa mở. Quản trị cần chạy tệp SQL 42 trong Supabase (docs/KHO_ANH_AM_THANH.md).';

async function put(b: Blob, type: string): Promise<string> {
  const sb = await getSupabaseClient();
  const { data: s } = await sb.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw friendly('Thầy/cô đăng nhập lại nhé.');
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, '0')).join('');
  const path = `${uid}/${rnd}.${EXT[type] ?? 'bin'}`;
  const { error } = await sb.storage.from(CONTENT_BUCKET).upload(path, b, { contentType: type, upsert: false, cacheControl: '31536000' });
  if (error) {
    const m = error.message ?? '';
    if (/bucket not found/i.test(m)) throw friendly(NEED_SQL42, { needSql: 42 });
    if (/row-level security|violates|unauthorized/i.test(m)) throw friendly('Tài khoản này không tải tệp lên kho được.');
    throw friendly('Chưa tải lên được. Thầy/cô kiểm tra mạng rồi thử lại nhé.');
  }
  return sb.storage.from(CONTENT_BUCKET).getPublicUrl(path).data.publicUrl;
}

const supabaseService: MediaService = {
  async image(f) {
    const b = await prepareImage(f);
    return put(b, plainType(b.type) || 'image/jpeg');
  },
  async audio(f) {
    return put(f, checkAudio(f, MAX_AUDIO_BYTES));
  },
};

export const getMediaService = (ds: DataSource): MediaService => (ds.mode === 'demo' ? demoService : supabaseService);

/** Bộ tải ảnh / âm thanh cho các màn soạn bài, soạn câu hỏi. */
export function useMediaUploader(): MediaService {
  const ds = useDataSource();
  return useMemo(() => getMediaService(ds), [ds]);
}
