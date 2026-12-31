/**
 * Ghi âm giọng đọc (luyện đọc to của em, giọng đọc mẫu của thầy/cô): micro → MediaRecorder → Blob.
 * Không có micro / trang không https → `problem` (vẫn bấm giờ được, không ghi âm).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { holdAway } from '@openedu/ui';

export type RecState = 'idle' | 'asking' | 'rec' | 'done';

export function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
}

/** Máy không ghi âm được thì nói lí do (null = ghi được). */
export function recordProblem(): string | null {
  if (typeof window === 'undefined') return 'Máy này chưa ghi âm được.';
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (typeof MediaRecorder === 'undefined' || !md || typeof md.getUserMedia !== 'function') {
    return window.isSecureContext === false ? 'Trang cần mở bằng địa chỉ https:// thì mới dùng được micro.' : 'Máy này chưa ghi âm được.';
  }
  return null;
}

export function micError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError')
    return 'Cần cho phép dùng micro: bấm "Cho phép" khi máy hỏi rồi thử lại.';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError')
    return 'Không tìm thấy micro. Cắm tai nghe có micro rồi thử lại.';
  if (name === 'NotReadableError' || name === 'TrackStartError') return 'Micro đang bận (có ứng dụng khác đang dùng). Đóng ứng dụng đó rồi thử lại.';
  return 'Chưa ghi âm được. Thử lại nhé.';
}

/** Ghi âm: start() xin micro rồi ghi; stop() trả bản ghi; `seconds` chạy theo thời gian ghi; tối đa `maxSeconds`. */
export function useAudioRecorder(maxSeconds = 900) {
  const [state, setState] = useState<RecState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const t0 = useRef(0);
  const tick = useRef<number | undefined>(undefined);
  const alive = useRef(true);
  const discard = useRef(false);
  const dur = useRef(0);

  const stopStream = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      discard.current = true;
      window.clearInterval(tick.current);
      try { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); } catch { /* bỏ qua */ }
      stopStream();
    };
  }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const stop = useCallback(() => {
    window.clearInterval(tick.current);
    dur.current = Math.max(0.1, (Date.now() - t0.current) / 1000);
    const r = rec.current;
    if (r && r.state !== 'inactive') { try { r.stop(); } catch { /* bỏ qua */ } }
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (state === 'asking' || state === 'rec') return false;
    setError(null);
    setState('asking');
    let s: MediaStream;
    const asked = holdAway(); // hộp xin micro không phải là rời bài
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      if (alive.current) { setError(micError(e)); setState('idle'); }
      return false;
    } finally { asked(); }
    if (!alive.current) { s.getTracks().forEach((t) => t.stop()); return false; }
    stream.current = s;
    const mime = pickMime();
    let r: MediaRecorder;
    try {
      r = mime ? new MediaRecorder(s, { mimeType: mime }) : new MediaRecorder(s);
    } catch (e) {
      stopStream();
      setError(micError(e));
      setState('idle');
      return false;
    }
    rec.current = r;
    chunks.current = [];
    discard.current = false;
    r.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.current.push(ev.data); };
    r.onstop = () => {
      stopStream();
      rec.current = null;
      if (discard.current || !alive.current) return;
      const b = new Blob(chunks.current, { type: r.mimeType || mime || 'audio/webm' });
      if (!b.size) { setError('Chưa nghe thấy gì. Thử ghi lại nhé.'); setState('idle'); return; }
      setBlob(b);
      setUrl(URL.createObjectURL(b));
      setSeconds(Math.round(dur.current * 10) / 10);
      setState('done');
    };
    r.start(250);
    t0.current = Date.now();
    setSeconds(0);
    setBlob(null);
    setUrl(null);
    setState('rec');
    tick.current = window.setInterval(() => {
      const sec = (Date.now() - t0.current) / 1000;
      setSeconds(Math.floor(sec));
      if (sec >= maxSeconds) stop();
    }, 250);
    return true;
  }, [state, maxSeconds, stop]);

  /** Bỏ bản ghi (đang ghi thì huỷ). */
  const reset = useCallback(() => {
    discard.current = true;
    window.clearInterval(tick.current);
    try { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); } catch { /* bỏ qua */ }
    stopStream();
    setBlob(null);
    setUrl(null);
    setSeconds(0);
    setError(null);
    setState('idle');
  }, []);

  return { state, error, seconds, blob, url, start, stop, reset };
}

/** "2 phút 05 giây" / "45 giây". */
export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return m ? `${m} phút ${String(s % 60).padStart(2, '0')} giây` : `${s} giây`;
}
