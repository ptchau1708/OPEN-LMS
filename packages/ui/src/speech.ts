/**
 * Đọc to. Ưu tiên file âm thanh có sẵn; không có thì dùng giọng của trình duyệt.
 * Nhiều máy (Windows, Android cũ) không có giọng tiếng Việt: app đăng kí nguồn đọc thay bằng setCloudSpeaker
 * (docs/KHO_ANH_AM_THANH.md). Không có cả hai → hasVoice() trả false, nút loa tự khoá.
 */
export type SpeakLang = 'vi-VN' | 'en-US';
/** Trả địa chỉ tệp âm thanh; null = lần này không có; 'off' = không dùng được nữa trong phiên này. */
export type CloudSpeaker = (text: string, lang: SpeakLang) => Promise<string | null | 'off'>;

let currentAudio: HTMLAudioElement | null = null;
let cloud: CloudSpeaker | null = null;
/** Đổi mỗi lần bắt đầu / dừng đọc: phần đọc cũ thấy khác thì tự thôi. */
let turn = 0;
const watchers = new Set<() => void>();

/** Nguồn đọc thay khi máy không có giọng (null = bỏ). */
export function setCloudSpeaker(fn: CloudSpeaker | null): void {
  if (cloud === fn) return;
  cloud = fn;
  watchers.forEach((w) => w());
}
/** Báo khi máy có thêm / mất giọng đọc. */
export function onVoiceChange(fn: () => void): () => void {
  watchers.add(fn);
  return () => { watchers.delete(fn); };
}

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

export function findVoice(lang: SpeakLang): SpeechSynthesisVoice | null {
  const s = synth();
  if (!s) return null;
  const voices = s.getVoices();
  const short = lang.slice(0, 2);
  return voices.find((v) => v.lang === lang) || voices.find((v) => v.lang.toLowerCase().startsWith(short)) || null;
}

export function hasVoice(lang: SpeakLang = 'vi-VN'): boolean {
  return !!findVoice(lang) || !!cloud;
}
/** Thời gian chờ thêm (ms) trước khi coi như đã đọc xong: giọng đọc thay phải tải về. */
export function speechSlack(lang: SpeakLang = 'vi-VN'): number {
  return !findVoice(lang) && cloud ? 20_000 : 0;
}

/** Một số trình duyệt nạp danh sách giọng muộn; gọi để chờ. */
export function voicesReady(timeoutMs = 1500): Promise<void> {
  const s = synth();
  if (!s) return Promise.resolve();
  if (s.getVoices().length) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { s.removeEventListener?.('voiceschanged', done); resolve(); };
    s.addEventListener?.('voiceschanged', done);
    setTimeout(done, timeoutMs);
  });
}

export interface SpeakOptions {
  lang?: SpeakLang;
  /** URL âm thanh sinh sẵn; nếu có thì phát file này. */
  audioUrl?: string;
  rate?: number;
  onEnd?: () => void;
  /** Giọng đọc thay không tải được (không có thì gọi onEnd). */
  onFail?: () => void;
}

export function stopSpeaking(): void {
  turn += 1;
  synth()?.cancel();
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
}

const CLOUD_MAX = 280;
/** Chia đoạn dài thành các phần ngắn, cắt ở cuối câu hoặc dấu phẩy, không được thì ở khoảng trắng. */
export function speechParts(text: string, max = CLOUD_MAX): string[] {
  const out: string[] = [];
  let rest = text.replace(/\s+/g, ' ').trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const at = [/[.!?…](?=\s)/g, /[,;:](?=\s)/g, /\s/g].map((re) => { let i = -1; for (const m of head.matchAll(re)) i = m.index + 1; return i; }).find((i) => i > max / 4) ?? max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out.filter((p) => /[\p{L}\p{N}]/u.test(p));
}

function speakCloud(text: string, lang: SpeakLang, opts: SpeakOptions): boolean {
  const parts = cloud ? speechParts(text) : [];
  if (!cloud || !parts.length) return false;
  const get = cloud;
  const my = turn;
  const play = (url: string) => new Promise<void>((ok, no) => {
    const a = new Audio(url);
    currentAudio = a;
    if (opts.rate) a.playbackRate = Math.max(0.6, Math.min(1.5, opts.rate / 0.95));
    a.onended = () => ok();
    a.onerror = () => no(new Error('audio'));
    a.play().catch(no);
  });
  void (async () => {
    try {
      for (let i = 0; i < parts.length; i++) {
        const url = await get(parts[i], lang);
        if (my !== turn) return;
        if (url === 'off') { setCloudSpeaker(null); throw new Error('off'); }
        if (!url) throw new Error('none');
        if (parts[i + 1]) void get(parts[i + 1], lang);
        await play(url);
        if (my !== turn) return;
      }
      opts.onEnd?.();
    } catch {
      if (my === turn) (opts.onFail ?? opts.onEnd)?.();
    }
  })();
  return true;
}

/** Tải trước câu sắp đọc (chỉ khi máy phải dùng giọng đọc thay). */
export function preloadSpeech(text: string, lang: SpeakLang = 'vi-VN'): void {
  if (!cloud || findVoice(lang)) return;
  const p = speechParts(text)[0];
  if (p) void cloud(p, lang);
}

/** Trả về false nếu không đọc được (không có giọng, không có file). */
export function speak(text: string, opts: SpeakOptions = {}): boolean {
  stopSpeaking();
  if (opts.audioUrl) {
    const a = new Audio(opts.audioUrl);
    currentAudio = a;
    a.onended = () => opts.onEnd?.();
    a.play().catch(() => opts.onEnd?.());
    return true;
  }
  const s = synth();
  const lang = opts.lang ?? 'vi-VN';
  const voice = findVoice(lang);
  if (!text.trim()) return false;
  if (!s || !voice) return speakCloud(text, lang, opts);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = voice.lang;
  u.voice = voice;
  u.rate = opts.rate ?? (lang === 'vi-VN' ? 0.95 : 0.9);
  u.onend = () => opts.onEnd?.();
  s.speak(u);
  return true;
}
