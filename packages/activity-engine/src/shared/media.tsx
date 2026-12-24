/**
 * Tải ảnh / âm thanh từ máy cho màn soạn câu hỏi, soạn bài giảng (docs/KHO_ANH_AM_THANH.md).
 * App cung cấp nơi lưu qua MediaUploadProvider; không có (app học sinh, trang thử) thì các nút tự ẩn.
 */
import { createContext, useContext, useRef, useState, type ClipboardEvent, type ReactNode } from 'react';
import { recordProblem, useAudioRecorder } from '../reading/recorder';

export interface MediaUploader {
  image: (f: Blob) => Promise<string>;
  audio: (f: Blob) => Promise<string>;
}
const Ctx = createContext<MediaUploader | null>(null);

export function MediaUploadProvider({ value, children }: { value: MediaUploader; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useMediaUpload = (): MediaUploader | null => useContext(Ctx);

/** Ảnh / âm thanh do app lưu (địa chỉ dài, không cần cho GV xem). */
export const isUploadedMedia = (v: string | undefined): boolean => !!v && (v.startsWith('data:') || v.includes('/object/public/noi-dung/'));

const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Chưa tải lên được. Thử lại nhé.');

/** Chọn / dán (Ctrl+V) ảnh → tải lên → trả địa chỉ. */
export function useImagePick(onDone: (url: string) => void) {
  const up = useMediaUpload();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const send = async (f: Blob | null | undefined) => {
    if (!f || !up || busy) return;
    setBusy(true); setError(null);
    try { done.current(await up.image(f)); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return {
    ready: !!up, busy, error,
    pick: () => file.current?.click(),
    onPaste: (e: ClipboardEvent) => {
      const f = up ? Array.from(e.clipboardData.files).find((x) => x.type.startsWith('image/')) : undefined;
      if (f) { e.preventDefault(); void send(f); }
    },
    input: up ? <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/*" hidden data-testid="media-image-file" onChange={(e) => { void send(e.target.files?.[0]); e.target.value = ''; }} /> : null,
  };
}

/** Nút "Tải ảnh" + dòng báo lỗi, đặt cạnh ô dán địa chỉ ảnh. */
export function ImagePickButton({ pick }: { pick: ReturnType<typeof useImagePick> }) {
  if (!pick.ready) return null;
  return (
    <>
      <button type="button" className="ae-ed-btn ae-ed-pick" disabled={pick.busy} onClick={pick.pick} data-testid="media-image-pick">{pick.busy ? 'Đang tải…' : 'Tải ảnh'}</button>
      {pick.input}
    </>
  );
}
export const PickError = ({ error }: { error: string | null }) => (error ? <span className="ae-ed-pick__err" role="alert">{error}</span> : null);

/** Âm thanh của câu hỏi: ghi âm giọng thầy/cô, tải tệp từ máy, hoặc dán địa chỉ. */
export function AudioField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const up = useMediaUpload();
  const rec = useAudioRecorder(180);
  const [problem] = useState(recordProblem);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (f: Blob | null | undefined) => {
    if (!f || !up || busy) return;
    setBusy(true); setError(null);
    try { onChange(await up.audio(f)); rec.reset(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const mine = isUploadedMedia(value);
  return (
    <div className="ae-ed-audio" data-testid="media-audio">
      {value ? <audio controls src={value} className="ae-ed-audio__player" data-testid="media-audio-player" /> : null}
      {up ? (
        <div className="ae-ed-audio__row">
          {rec.state === 'rec' ? (
            <>
              <span className="ae-ed-audio__rec">● Đang ghi {rec.seconds} giây</span>
              <button type="button" className="ae-ed-btn ae-ed-btn--primary" onClick={rec.stop} data-testid="media-rec-stop">Dừng</button>
            </>
          ) : rec.state === 'done' && rec.url ? (
            <>
              <audio controls src={rec.url} className="ae-ed-audio__player" />
              <button type="button" className="ae-ed-btn ae-ed-btn--primary" disabled={busy} onClick={() => void send(rec.blob)} data-testid="media-rec-use">{busy ? 'Đang tải…' : 'Dùng bản ghi này'}</button>
              <button type="button" className="ae-ed-btn" onClick={rec.reset}>Ghi lại</button>
            </>
          ) : (
            <>
              {!problem ? <button type="button" className="ae-ed-btn" disabled={rec.state === 'asking' || busy} onClick={() => void rec.start()} data-testid="media-rec-start">Ghi âm giọng tôi</button> : null}
              <button type="button" className="ae-ed-btn" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Đang tải…' : 'Tải tệp âm thanh'}</button>
              {value ? <button type="button" className="ae-ed-btn" onClick={() => onChange('')}>Bỏ âm thanh</button> : null}
              <input ref={file} type="file" accept="audio/*" hidden data-testid="media-audio-file" onChange={(e) => { void send(e.target.files?.[0]); e.target.value = ''; }} />
            </>
          )}
        </div>
      ) : null}
      {!mine ? <input className="ae-ed-input" value={value} aria-label="Địa chỉ tệp âm thanh" placeholder={up ? 'hoặc dán địa chỉ https://…/doc-de.mp3' : 'https://…/doc-de.mp3'} spellCheck={false} onChange={(e) => onChange(e.target.value)} /> : null}
      <PickError error={error ?? rec.error} />
    </div>
  );
}
