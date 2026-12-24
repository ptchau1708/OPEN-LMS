/** Việc 'speak' của ai-gateway: kho trước, hạn mức, OpenRouter rồi Gemini. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { speechPath as pathInApp } from '../media/speech';

interface SpeakDeps {
  env: (n: string) => string | undefined; takeQuota: () => Promise<boolean>; schoolUsed: () => Promise<number>;
  publicUrl: (p: string) => string; exists: (p: string) => Promise<boolean>; save: (p: string, b: Uint8Array) => Promise<boolean>;
}
// Mã Edge Function viết cho Deno (đường dẫn .ts, biến Deno) nên nạp lúc chạy, không đưa vào phần kiểm tra kiểu của gói này.
const FN = new URL('../../../../supabase/functions/ai-gateway/speak.ts', import.meta.url).href;
const { handleSpeak, speechPath, toWav } = await import(/* @vite-ignore */ FN) as {
  handleSpeak: (i: Record<string, unknown>, d: SpeakDeps) => Promise<unknown>;
  speechPath: (t: string, l: string) => Promise<string>;
  toWav: (b: Uint8Array) => Uint8Array;
};

const wav = toWav(new Uint8Array(4000));
function deps(env: Record<string, string>, o: Partial<SpeakDeps> = {}) {
  const saved: string[] = [];
  const d: SpeakDeps = {
    env: (n) => env[n], takeQuota: async () => true, schoolUsed: async () => 0,
    publicUrl: (p) => `https://kho/${p}`, exists: async () => false, save: async (p) => { saved.push(p); return true; }, ...o,
  };
  return { d, saved };
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('giọng đọc thay', () => {
  it('app và máy chủ đặt tên tệp giống nhau', async () => {
    for (const t of ['Con mèo ngủ.', ' Bài  1:\nLũy tre ', 'Học vần: ươ, ưa']) expect(await pathInApp(t, 'vi-VN')).toBe(await speechPath(t, 'vi-VN'));
  });
  it('câu đã có trong kho thì không gọi dịch vụ, không trừ lượt', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    const take = vi.fn(async () => true);
    const r = await handleSpeak({ text: 'Xin chào' }, deps({ GEMINI_API_KEY: 'k' }, { exists: async () => true, takeQuota: take }).d);
    expect(r).toMatchObject({ provider: 'cache' });
    expect(f).not.toHaveBeenCalled(); expect(take).not.toHaveBeenCalled();
  });
  it('tắt, hết lượt, chưa có kho → url null kèm lí do', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(wav, { headers: { 'content-type': 'audio/wav' } })));
    expect(await handleSpeak({ text: 'a' }, deps({}).d)).toEqual({ url: null, reason: 'off' });
    expect(await handleSpeak({ text: 'a' }, deps({ GEMINI_API_KEY: 'k', AI_SPEAK: 'off' }).d)).toEqual({ url: null, reason: 'off' });
    expect(await handleSpeak({ text: 'a' }, deps({ OPENROUTER_API_KEY: 'k' }, { takeQuota: async () => false }).d)).toEqual({ url: null, reason: 'quota' });
    expect(await handleSpeak({ text: 'a' }, deps({ OPENROUTER_API_KEY: 'k', AI_DAILY_LIMIT_SPEAK_SCHOOL: '5' }, { schoolUsed: async () => 5 }).d)).toEqual({ url: null, reason: 'quota' });
    expect(await handleSpeak({ text: 'a' }, deps({ OPENROUTER_API_KEY: 'k' }, { save: async () => false }).d)).toEqual({ url: null, reason: 'not_ready' });
  });
  it('OpenRouter lỗi thì chuyển sang Gemini, đọc được âm thanh base64', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      urls.push(u);
      if (u.includes('openrouter')) return new Response('{"error":{}}', { status: 500 });
      return Response.json({ steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'audio', data: Buffer.from(wav).toString('base64') }] }] });
    }));
    const { d, saved } = deps({ OPENROUTER_API_KEY: 'k', GEMINI_API_KEY: 'g' });
    const r = await handleSpeak({ text: 'Con mèo ngủ.', lang: 'vi-VN' }, d);
    expect(r).toMatchObject({ provider: 'gemini', url: `https://kho/${saved[0]}` });
    expect(urls).toHaveLength(2);
  });
  it('câu trống, chỉ có dấu, quá dài → báo lỗi', async () => {
    for (const text of ['', '...', 'a'.repeat(301)]) await expect(handleSpeak({ text }, deps({ GEMINI_API_KEY: 'k' }).d)).rejects.toMatchObject({ status: 400 });
  });
  it('PCM được bọc thành WAV, WAV thì giữ nguyên', () => {
    expect(wav.length).toBe(4044);
    expect(toWav(wav)).toBe(wav);
  });
});
