/**
 * Chặn chọn, chép, dán, kéo thả chữ, bấm chuột phải, in, mở liên kết sang tab mới trong lúc làm bài. Bộ gõ tiếng Việt, gõ gợi ý của bàn
 * phím và nói thay gõ vẫn dùng được. Trình duyệt không cho chặn chụp màn hình.
 */
const isField = (t: EventTarget | null): t is HTMLElement => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
const COPY_KEYS = new Set(['c', 'x', 'v']);
/** In, lưu trang, xem mã trang. */
const PAGE_KEYS = new Set(['p', 's', 'u']);
const PASTE = new Set(['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromDrop', 'insertFromYank']);

export interface AntiCopy {
  /** Em thử chép, dán. */
  onTry: () => void;
  /** Ảnh trong bài (ảnh em đã nộp) mở ngay tại chỗ. */
  onImage: (src: string) => void;
}

export function antiCopy({ onTry, onImage }: AntiCopy): () => void {
  const stop = (e: Event) => { e.preventDefault(); onTry(); };
  const menu = (e: Event) => e.preventDefault();
  const select = (e: Event) => { if (!isField(e.target)) e.preventDefault(); };
  const before = (e: Event) => { if (PASTE.has((e as InputEvent).inputType)) stop(e); };
  const drag = (e: DragEvent) => { if (!(e.target instanceof Element && e.target.closest('[draggable="true"]'))) e.preventDefault(); };
  const key = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (COPY_KEYS.has(k)) stop(e);
    else if (PAGE_KEYS.has(k)) e.preventDefault();
  };
  const link = (e: MouseEvent) => {
    const a = e.target instanceof Element ? e.target.closest('a') : null;
    if (!a || (a.target !== '_blank' && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button !== 1)) return;
    e.preventDefault();
    e.stopPropagation();
    const img = a.querySelector('img');
    if (img) onImage(a.href || img.src);
  };
  // Trình duyệt có công cụ viết hộ, dịch, kiểm tra chữ: ô nào được chọn thì tắt ở ô đó.
  const field = (e: FocusEvent) => {
    if (!isField(e.target)) return;
    e.target.setAttribute('spellcheck', 'false');
    e.target.setAttribute('writingsuggestions', 'false');
    e.target.setAttribute('autocomplete', 'off');
    e.target.setAttribute('data-gramm', 'false');
  };
  const list: [string, (e: never) => void][] = [['copy', stop], ['cut', stop], ['paste', stop], ['contextmenu', menu], ['selectstart', select], ['beforeinput', before], ['dragstart', drag], ['drop', stop], ['keydown', key], ['click', link], ['auxclick', link], ['focusin', field]];
  for (const [n, f] of list) document.addEventListener(n, f as unknown as EventListener, true);
  const root = document.documentElement;
  const had = root.getAttribute('translate');
  root.setAttribute('translate', 'no');
  return () => {
    for (const [n, f] of list) document.removeEventListener(n, f as unknown as EventListener, true);
    if (had === null) root.removeAttribute('translate'); else root.setAttribute('translate', had);
  };
}
