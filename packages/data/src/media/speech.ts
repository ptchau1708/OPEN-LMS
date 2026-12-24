/**
 * Giọng đọc thay cho máy không có giọng tiếng Việt: hỏi kho noi-dung/giong-doc trước, chưa có thì nhờ Edge Function
 * ai-gateway (việc 'speak') tạo một lần. Chỉ dùng ở chế độ Supabase; @openedu/ui gọi hàm này khi trình duyệt không có giọng.
 */
import type { DataSource } from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';
import { CONTENT_BUCKET } from './service';

/** Kết quả: địa chỉ tệp; null = lần này không có; 'off' = trường không mở / hết lượt hôm nay. */
export type CloudSpeaker = (text: string, lang: 'vi-VN' | 'en-US') => Promise<string | null | 'off'>;

/** Giống supabase/functions/ai-gateway/speak.ts. */
export async function speechPath(text: string, lang: string): Promise<string> {
  const clean = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`v1|${lang}|${clean}`));
  return `giong-doc/${Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('')}.wav`;
}

export function getCloudSpeaker(ds: DataSource): CloudSpeaker | null {
  if (ds.mode === 'demo' || typeof crypto === 'undefined' || !crypto.subtle) return null;
  const known = new Map<string, Promise<string | null | 'off'>>();
  const find = async (text: string, lang: 'vi-VN' | 'en-US'): Promise<string | null | 'off'> => {
    const sb = await getSupabaseClient();
    const url = sb.storage.from(CONTENT_BUCKET).getPublicUrl(await speechPath(text, lang)).data.publicUrl;
    const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
    if (head?.ok) return url;
    // Màn TV xem bằng mã lớp (chưa đăng nhập): chỉ nghe được câu đã có trong kho.
    if (!(await sb.auth.getSession()).data.session) return null;
    const { data, error } = await sb.functions.invoke('ai-gateway', { body: { task: 'speak', input: { text, lang } } });
    if (error) {
      // Hàm bản cũ chưa có việc 'speak' (400) → coi như chưa mở.
      const st = (error as { context?: { status?: number } }).context?.status;
      return st === 400 || st === 404 ? 'off' : null;
    }
    const d = data as { url?: string | null } | null;
    return typeof d?.url === 'string' ? d.url : 'off';
  };
  return (text, lang) => {
    const k = `${lang}|${text}`;
    const old = known.get(k);
    if (old) return old;
    const p = find(text, lang).catch(() => null).then((r) => { if (r === null) known.delete(k); return r; });
    known.set(k, p);
    return p;
  };
}
