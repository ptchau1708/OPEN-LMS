/**
 * Việc 'speak' của ai-gateway: đọc thành tiếng cho máy không có giọng tiếng Việt (docs/KHO_ANH_AM_THANH.md).
 * Mỗi câu chỉ tạo một lần rồi cất trong kho công khai noi-dung/giong-doc/<mã băm>.wav; lần sau app lấy thẳng từ kho.
 *
 * Vào: { text (≤ 300 kí tự), lang: 'vi-VN' | 'en-US' } → { url, provider } hoặc { url: null, reason: 'off' | 'quota' | 'not_ready' }.
 * Dùng khoá AI sẵn có: OpenRouter trước, rồi Gemini. Tắt hẳn: AI_SPEAK=off. Đổi giọng / mô hình: AI_SPEAK_VOICE, AI_SPEAK_MODEL
 * (đổi rồi thì các câu đã cất vẫn giữ giọng cũ). Hạn mức mỗi ngày, chỉ tính câu mới: AI_DAILY_LIMIT_SPEAK mỗi người (80),
 * AI_DAILY_LIMIT_SPEAK_SCHOOL cả trường (600).
 */
import { HttpError, isObject, type JsonObject } from '../_shared/http.ts';

export const SPEAK_MAX_CHARS = 300;
const BUCKET = 'noi-dung';
const DEFAULT_MODEL = 'gemini-3.8-flash-lite-tts';

export interface SpeakDeps {
  env: (name: string) => string | undefined;
  /** Lấy 1 lượt của người này; false = hết lượt. */
  takeQuota: () => Promise<boolean>;
  /** Số câu cả trường đã tạo hôm nay. */
  schoolUsed: () => Promise<number>;
  publicUrl: (path: string) => string;
  exists: (path: string) => Promise<boolean>;
  /** false = kho chưa có (chưa chạy SQL 42). */
  save: (path: string, body: Uint8Array) => Promise<boolean>;
}
export type SpeakResult = { url: string; provider: 'cache' | 'openrouter' | 'gemini' } | { url: null; reason: 'off' | 'quota' | 'not_ready' };

/** Cùng cách tính với packages/data/src/media/speech.ts: app hỏi thẳng kho trước khi gọi hàm này. */
export function cleanSpeech(s: string): string {
  return s.normalize('NFC').replace(/\s+/g, ' ').trim();
}
export async function speechPath(text: string, lang: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`v1|${lang}|${cleanSpeech(text)}`));
  return `giong-doc/${Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('')}.wav`;
}

/** PCM 16 bit, 1 kênh → WAV. Đã là WAV thì giữ nguyên. */
export function toWav(b: Uint8Array, rate = 24_000): Uint8Array {
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF') return b;
  const out = new Uint8Array(44 + b.length);
  const v = new DataView(out.buffer);
  const w = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  w(0, 'RIFF'); v.setUint32(4, 36 + b.length, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, b.length, true);
  out.set(b, 44);
  return out;
}
function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function post(url: string, headers: Record<string, string>, body: JsonObject): Promise<Response> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

async function viaOpenRouter(text: string, key: string, model: string, voice: string, appUrl: string): Promise<Uint8Array> {
  const res = await post('https://openrouter.ai/api/v1/audio/speech', { Authorization: `Bearer ${key}`, 'HTTP-Referer': appUrl, 'X-Title': 'OPEN-EDU' }, {
    model: model.includes('/') ? model : `google/${model}`, input: text, voice, response_format: 'wav',
  });
  if (/json|text\//i.test(res.headers.get('content-type') ?? '')) throw new Error('OpenRouter không trả âm thanh');
  return toWav(new Uint8Array(await res.arrayBuffer()));
}

async function viaGemini(text: string, key: string, model: string, voice: string): Promise<Uint8Array> {
  const res = await post('https://generativelanguage.googleapis.com/v1beta/interactions', { 'x-goog-api-key': key }, {
    model: model.replace(/^google\//, ''),
    input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: 'warm, clear and unhurried, reading to young pupils' }] }] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice }] },
  });
  const data = await res.json() as unknown;
  for (const st of isObject(data) && Array.isArray(data.steps) ? data.steps : []) {
    for (const c of isObject(st) && Array.isArray(st.content) ? st.content : []) {
      if (isObject(c) && typeof c.data === 'string' && c.data.length > 100) return toWav(fromBase64(c.data));
    }
  }
  throw new Error('Gemini không trả âm thanh');
}

const posInt = (v: string | undefined, d: number) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : d; };

export async function handleSpeak(input: JsonObject, d: SpeakDeps): Promise<SpeakResult> {
  const text = typeof input.text === 'string' ? cleanSpeech(input.text) : '';
  if (!text || text.length > SPEAK_MAX_CHARS || !/[\p{L}\p{N}]/u.test(text)) throw new HttpError(400, 'Câu cần đọc chưa đúng.', 'bad_text');
  const lang = input.lang === 'en-US' ? 'en-US' : 'vi-VN';
  const path = await speechPath(text, lang);
  if (await d.exists(path)) return { url: d.publicUrl(path), provider: 'cache' };
  const or = d.env('OPENROUTER_API_KEY');
  const gm = d.env('GEMINI_API_KEY');
  if ((!or && !gm) || (d.env('AI_SPEAK') ?? '').toLowerCase() === 'off') return { url: null, reason: 'off' };
  if ((await d.schoolUsed()) >= posInt(d.env('AI_DAILY_LIMIT_SPEAK_SCHOOL'), 600) || !(await d.takeQuota())) return { url: null, reason: 'quota' };

  const model = d.env('AI_SPEAK_MODEL') || DEFAULT_MODEL;
  const voice = d.env('AI_SPEAK_VOICE') || 'Kore';
  let wav: Uint8Array | null = null;
  let provider: 'openrouter' | 'gemini' = 'openrouter';
  if (or) {
    try { wav = await viaOpenRouter(text, or, model, voice, d.env('APP_URL') || 'https://open-edu.app'); } catch (e) { console.error('speak openrouter', String(e).slice(0, 300)); }
  }
  if (!wav && gm) {
    provider = 'gemini';
    try { wav = await viaGemini(text, gm, model, voice); } catch (e) { console.error('speak gemini', String(e).slice(0, 300)); }
  }
  if (!wav || wav.length < 1000) throw new HttpError(502, 'Chưa đọc được câu này. Em thử lại nhé.', 'speak_failed');
  if (!(await d.save(path, wav))) return { url: null, reason: 'not_ready' };
  return { url: d.publicUrl(path), provider };
}
