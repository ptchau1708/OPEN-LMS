/**
 * Bài vẽ, ghi âm, viết, bình chọn trong bài giảng (SQL 53): lưu lại để thầy/cô xem. Tệp nằm trong kho riêng `doc-to`,
 * mỗi câu của mỗi lần giao giữ một bản, em nộp lại thì thay bản cũ. Tải lười để không vào gói tải đầu của app HS.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { OPEN_RESPONSE_PHOTOS, type AnyResponse, type Item, type LessonWork, type LessonWorkFilter } from '@openedu/contracts';
import { AUDIO_MAX_BYTES, audioKind } from './reading/shared';

type Row = Record<string, unknown>;
const BUCKET = 'doc-to';
const KINDS = ['DRAW', 'RECORD_READ', 'OPEN_RESPONSE', 'POLL'];
export const isLessonWork = (type: string) => KINDS.includes(type);

/** CSDL chưa có SQL 53: thôi gọi tới lần mở app sau. */
let off = false;

/** Ảnh vẽ (data URL) → WebP cạnh dài tối đa 1200 px; máy không hỗ trợ WebP thì PNG. */
async function drawing(dataUrl: string): Promise<{ blob: Blob; ext: string } | null> {
  if (!dataUrl.startsWith('data:image/')) return null;
  const img = new Image();
  await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('ảnh hỏng')); img.src = dataUrl; });
  const k = Math.min(1, 1200 / Math.max(img.width, img.height, 1));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.85));
  return blob ? { blob, ext: blob.type === 'image/webp' ? 'webp' : 'png' } : null;
}

async function recording(url: string): Promise<{ blob: Blob; ext: string } | null> {
  if (!/^(blob|data):/.test(url)) return null;
  const blob = await (await fetch(url)).blob();
  return blob.size && blob.size <= AUDIO_MAX_BYTES ? { blob, ext: audioKind(blob.type).ext } : null;
}

const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Lưu bài làm. Lỗi thì bỏ qua: em vẫn học tiếp, chỉ là thầy/cô không có bản xem lại. */
export async function saveLessonWork(sb: SupabaseClient, x: { userId: string; lessonId: string; assignmentId?: string; item: Item; response: AnyResponse }): Promise<void> {
  if (off) return;
  const r = (x.response ?? {}) as Row;
  // Đọc tệp ngay, trước khi trang của em bỏ bản ghi khỏi bộ nhớ.
  const file = x.item.type === 'DRAW' ? drawing(String(r.dataUrl ?? '')) : x.item.type === 'RECORD_READ' ? recording(String(r.audioUrl ?? '')) : null;
  const ready = file ? await file.catch(() => null) : null;
  const body = x.item.type === 'OPEN_RESPONSE' ? { text: String(r.text ?? '').slice(0, 6000), ...(Array.isArray(r.photos) && r.photos.length ? { photos: r.photos.map(String).slice(0, OPEN_RESPONSE_PHOTOS) } : {}), ...(r.voice ? { voice: true } : {}) } : x.item.type === 'POLL' ? { choice: r.choice } : x.item.type === 'RECORD_READ' ? { durationSec: r.durationSec } : {};
  const save = async (path: string | null) => {
    const { data, error } = await sb.rpc('lesson_work_save', { p_lesson: x.lessonId, p_item: x.item.id, p_response: body, p_assignment: x.assignmentId ?? null, p_path: path });
    if (error) {
      if (error.code === 'PGRST202' || /could not find the function/i.test(error.message)) off = true;
      return false;
    }
    if (typeof data === 'string' && data) await sb.storage.from(BUCKET).remove([data]).catch(() => undefined);
    return true;
  };
  // Lưu dòng trước rồi mới tải tệp: CSDL chưa nâng cấp thì không để lại tệp thừa trong kho.
  if (!(await save(null)) || !ready) return;
  const path = `hs/${x.userId}/${rand()}.${ready.ext}`;
  const up = await sb.storage.from(BUCKET).upload(path, ready.blob, { contentType: ready.blob.type.split(';')[0] || 'application/octet-stream', upsert: false });
  if (up.error) return;
  if (!(await save(path))) await sb.storage.from(BUCKET).remove([path]).catch(() => undefined);
}

/** Bài làm của các em trong một bài giảng, kèm link xem có hạn 1 giờ. CSDL chưa có SQL 53 → danh sách trống. */
export async function listLessonWorks(sb: SupabaseClient, f: LessonWorkFilter): Promise<LessonWork[]> {
  let q = sb.from('lesson_works').select('id, user_id, lesson_id, assignment_id, item_id, kind, response, path, at').eq('lesson_id', f.lessonId);
  if (f.assignmentIds) q = q.in('assignment_id', f.assignmentIds);
  if (f.userIds?.length) q = q.in('user_id', f.userIds);
  const { data, error } = await q.order('at', { ascending: false }).limit(1000);
  if (error) {
    if (['42P01', 'PGRST205', '42501'].includes(error.code)) return [];
    throw Object.assign(new Error('Chưa tải được bài làm của các em.'), { friendly: true });
  }
  const rows = (data ?? []) as Row[];
  const paths = rows.map((r) => r.path).filter((p): p is string => typeof p === 'string' && !!p);
  const url = new Map<string, string>();
  for (let i = 0; i < paths.length; i += 200) {
    const s = await sb.storage.from(BUCKET).createSignedUrls(paths.slice(i, i + 200), 3600);
    for (const d of s.data ?? []) if (d.path && d.signedUrl) url.set(d.path, d.signedUrl);
  }
  return rows.map((r) => ({
    id: String(r.id), userId: String(r.user_id), lessonId: String(r.lesson_id), itemId: String(r.item_id), kind: r.kind as LessonWork['kind'],
    response: (r.response ?? {}) as LessonWork['response'], at: String(r.at),
    ...(r.assignment_id ? { assignmentId: String(r.assignment_id) } : {}), ...(url.get(String(r.path)) ? { fileUrl: url.get(String(r.path)) } : {}),
  }));
}
