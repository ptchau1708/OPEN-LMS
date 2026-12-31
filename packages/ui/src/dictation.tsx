/**
 * Nói thay gõ: bấm micrô, nói, chữ tự vào ô viết. Dùng bộ nhận giọng nói của trình duyệt (Chrome, Edge, Safari).
 * Máy nghe từng câu rồi tự nghe tiếp tới khi em bấm dừng; im lặng lâu thì tự tắt.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { joinSpoken } from '@openedu/contracts';
import { holdAway } from './awayPass';
import { Icon } from './components/Icon';
import { stopSpeaking } from './speech';

interface Recognizer {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
const engine = (): (new () => Recognizer) | undefined => {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** Số lượt liền không nghe thấy tiếng thì tự tắt. */
const QUIET = 2;
const NO_ENGINE = 'Trình duyệt này chưa nghe được tiếng nói. Em mở bằng Chrome, hoặc bấm nút micrô trên bàn phím của máy.';
const PROBLEM: Record<string, string> = {
  'not-allowed': 'Máy chưa cho dùng micrô. Em nhờ người lớn bấm cho phép micrô cho trang này.',
  'service-not-allowed': 'Máy chưa cho dùng micrô. Em nhờ người lớn bấm cho phép micrô, hoặc bấm nút micrô trên bàn phím của máy.',
  'audio-capture': 'Không thấy micrô trên máy này.',
  network: 'Mất mạng nên chưa nghe được. Em gõ chữ, hoặc thử lại sau nhé.',
  'language-not-supported': NO_ENGINE,
};
/** Mỗi lúc chỉ một ô nghe. */
let stopOther: (() => void) | null = null;

export interface DictationOptions {
  value: string;
  onChange: (text: string) => void;
  lang?: string;
  /** Số chữ cái tối đa của ô viết. */
  max?: number;
  disabled?: boolean;
  /** Tắt hẳn: không hiện nút. */
  off?: boolean;
  /** Gọi khi có lời nói đã vào ô viết. */
  onUse?: () => void;
  label?: string;
}

/** `button`: nút micrô; `note`: lời đang nghe hoặc câu báo, đặt dưới hàng nút. */
export function useDictation(o: DictationOptions): { button: ReactNode; note: ReactNode; on: boolean } {
  const [on, setOn] = useState(false);
  const [heard, setHeard] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const opt = useRef(o);
  opt.current = o;
  const st = useRef<{ rec: Recognizer | null; want: boolean; heard: string; quiet: number }>({ rec: null, want: false, heard: '', quiet: 0 });

  /** Đưa câu vừa nghe vào ô viết. true = có chữ mới. */
  const commit = (): boolean => {
    const said = st.current.heard.trim();
    st.current.heard = '';
    if (!said) return false;
    const { value, onChange, lang = 'vi-VN', max = Infinity, onUse } = opt.current;
    const next = joinSpoken(value, said, lang).slice(0, max);
    if (next === value) return false;
    opt.current = { ...opt.current, value: next };
    onChange(next);
    onUse?.();
    return true;
  };
  const listen = () => {
    const C = engine();
    const s = st.current;
    if (!C) return;
    const r = new C();
    r.lang = opt.current.lang ?? 'vi-VN';
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    const asked = holdAway(); // hộp xin micro không phải là rời bài
    r.onstart = asked;
    r.onresult = (e) => { s.heard = Array.from(e.results).map((x) => x[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' '); setHeard(s.heard); };
    r.onerror = (e) => {
      asked();
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      s.want = false;
      setMsg(PROBLEM[e.error ?? ''] ?? 'Chưa nghe được. Em bấm micrô để thử lại nhé.');
    };
    r.onend = () => {
      asked();
      s.rec = null;
      const got = commit();
      setHeard('');
      s.quiet = got ? 0 : s.quiet + 1;
      const full = opt.current.value.length >= (opt.current.max ?? Infinity);
      if (s.want && !full && s.quiet < QUIET) { listen(); return; }
      if (s.want) setMsg(full ? 'Ô viết đã đủ chữ.' : 'Chưa nghe thấy tiếng em. Bấm micrô để nói tiếp.');
      s.want = false;
      setOn(false);
    };
    s.rec = r;
    try { r.start(); } catch { asked(); s.rec = null; s.want = false; setOn(false); setMsg('Chưa bật được micrô. Em thử lại nhé.'); }
  };
  const stop = () => { st.current.want = false; st.current.rec?.stop(); };
  const toggle = () => {
    if (on) { stop(); return; }
    if (!engine()) { setMsg(NO_ENGINE); return; }
    stopOther?.();
    stopOther = stop;
    stopSpeaking();
    setMsg(null);
    st.current.want = true;
    st.current.quiet = 0;
    setOn(true);
    listen();
  };
  /** Rời ô viết: giữ câu đang nói dở, tắt micrô. Hết giờ, đã nộp (`keep` = false) thì bỏ. */
  const leave = (keep: boolean) => {
    const s = st.current;
    s.want = false;
    if (!s.rec) return;
    s.rec.onstart = s.rec.onend = s.rec.onresult = s.rec.onerror = null;
    s.rec.abort();
    s.rec = null;
    if (keep) commit(); else s.heard = '';
  };
  const dead = !!o.disabled || !!o.off;
  useEffect(() => { if (dead) { leave(false); setOn(false); setHeard(''); } }, [dead]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => leave(true), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (dead) return { button: null, note: null, on: false };
  return {
    on,
    button: (
      <button type="button" className={`k-btn k-btn--${on ? 'danger' : 'secondary'} k-mic${on ? ' is-on' : ''}`} aria-pressed={on} onClick={toggle} data-testid="dictate">
        <Icon name={on ? 'stop' : 'mic'} size={24} /><span>{on ? 'Đang nghe, bấm để dừng' : o.label ?? 'Nói để viết'}</span>
      </button>
    ),
    note: on ? <p className="k-mic__note" role="status" data-testid="dictate-note">{heard ? <>{heard}…</> : 'Em nói đi. Đọc “dấu chấm”, “dấu phẩy”, “xuống dòng” khi cần.'}</p>
      : msg ? <p className="k-mic__note is-warn" role="status" data-testid="dictate-note">{msg}</p> : null,
  };
}
