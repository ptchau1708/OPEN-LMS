/**
 * Đồ dùng cho câu viết (OPEN_RESPONSE): gửi ảnh bài viết tay, nói thay gõ. App bọc trang làm bài bằng AnswerToolsProvider;
 * không bọc thì ô viết chỉ có chữ như cũ (xem trước, chơi trực tiếp).
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { OPEN_RESPONSE_PHOTOS } from '@openedu/contracts';
import { Button, Icon } from '@openedu/ui';

export interface AnswerTools {
  /** Nén, cất ảnh; trả mã ảnh để ghi vào câu trả lời. */
  addPhoto?: (f: Blob) => Promise<string>;
  /** Em bỏ ảnh vừa chọn: xoá tệp cho nhẹ kho. */
  dropPhoto?: (ref: string) => void;
  /** Mã ảnh → địa chỉ xem được (có hạn). Thiếu mã nào là không mở được ảnh đó. */
  photoUrls: (refs: string[]) => Promise<Record<string, string>>;
  /** Có nút Nói để viết. */
  voice?: boolean;
}
const Ctx = createContext<AnswerTools | null>(null);
export const AnswerToolsProvider = Ctx.Provider;
export const useAnswerTools = () => useContext(Ctx);

/** Ảnh em gửi. `onRemove`: đang làm bài, hiện nút bỏ. */
export function AnswerPhotos({ refs, onRemove }: { refs: string[]; onRemove?: (index: number) => void }) {
  const tools = useAnswerTools();
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [bad, setBad] = useState(false);
  const key = refs.join('|');
  useEffect(() => {
    if (!tools || !key) return;
    let live = true;
    setBad(false);
    tools.photoUrls(key.split('|')).then((u) => { if (live) setUrls(u); }, () => { if (live) setBad(true); });
    return () => { live = false; };
  }, [tools, key]);
  if (!refs.length) return null;
  return (
    <ul className="ae-photos" data-testid="answer-photos">
      {refs.map((r, i) => (
        <li key={`${i}:${r}`}>
          {urls[r] ? <a href={urls[r]} target="_blank" rel="noopener noreferrer" title="Mở ảnh cỡ lớn"><img src={urls[r]} alt={`Ảnh bài làm ${i + 1}`} /></a>
            : <span className="ae-photos__wait">{bad || !tools || Object.keys(urls).length ? `Ảnh ${i + 1} chưa mở được` : 'Đang mở ảnh…'}</span>}
          {onRemove ? <button type="button" aria-label={`Bỏ ảnh ${i + 1}`} onClick={() => onRemove(i)}><Icon name="close" size={18} /></button> : null}
        </li>
      ))}
    </ul>
  );
}

/** Hai nút Chụp ảnh, Chọn ảnh. */
export function usePhotoPicker({ refs, onAdd, off }: { refs: string[]; onAdd: (ref: string) => void; off: boolean }) {
  const tools = useAnswerTools();
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (off || !tools?.addPhoto) return { buttons: null, note: null };
  const add = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    setErr(null);
    setBusy(true);
    let left = OPEN_RESPONSE_PHOTOS - refs.length;
    try {
      for (const f of files) {
        if (left-- <= 0) { setErr(`Mỗi câu gửi tối đa ${OPEN_RESPONSE_PHOTOS} ảnh.`); break; }
        if (f.type && !f.type.startsWith('image/')) throw new Error('Em chọn tệp ảnh nhé.');
        onAdd(await tools.addPhoto!(f));
      }
    } catch (e) {
      setErr(e instanceof Error && /[À-ỹ]/.test(e.message) ? e.message : 'Chưa gửi được ảnh. Em kiểm tra mạng rồi thử lại nhé.');
    }
    setBusy(false);
  };
  const full = refs.length >= OPEN_RESPONSE_PHOTOS;
  const input = (ref: typeof cam, camera: boolean) => (
    <input ref={ref} type="file" accept="image/*" hidden {...(camera ? { capture: 'environment' as const } : { multiple: true, 'data-testid': 'or-photo-file' })} onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
  );
  return {
    buttons: (
      <>
        <Button size="md" variant="secondary" icon={<Icon name="camera" size={24} />} disabled={busy || full} onClick={() => cam.current?.click()} data-testid="or-photo-cam">Chụp ảnh</Button>
        <Button size="md" variant="secondary" icon={<Icon name="image" size={24} />} disabled={busy || full} onClick={() => pick.current?.click()} data-testid="or-photo-pick">Chọn ảnh</Button>
        {input(cam, true)}{input(pick, false)}
      </>
    ),
    note: busy ? <p className="k-mic__note" role="status">Đang gửi ảnh…</p> : err ? <p className="k-mic__note is-warn" role="alert">{err}</p> : null,
  };
}
