/**
 * Đọc hiểu — hiển thị bài đọc cho học sinh (docs/DOC_HIEU.md). Dùng chung: phòng làm bài, kết quả, xem trước của thầy/cô.
 *   PassageView       bài đọc: tên, nguồn, đoạn / khổ thơ đánh số, nghe cả bài / từng đoạn, chữ to / nhỏ, chú giải từ khó
 *   ReadingGate       BẮT BUỘC đọc trước: bài đọc toàn màn hình, cuộn hết bài mới hiện nút "Em đọc xong — làm câu hỏi"
 *   useReadingLayout  tự nhận thiết bị: 'split' (màn hình ngang rộng — chia 2 cột) hoặc 'stack' (điện thoại, máy tính bảng dọc)
 *   PassageSheet      xem lại bài đọc (ngăn kéo toàn màn hình trên điện thoại)
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PASSAGE_GENRE_LABEL, passageBlocks, passageSpeech, type Passage } from '@openedu/contracts';
import { Media, SpeakButton } from '@openedu/ui';
import './reading.css';

export type ReadingLayout = 'split' | 'stack';
const SPLIT_QUERY = '(min-width: 900px) and (min-aspect-ratio: 1/1)';

function subscribeMq(cb: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const mq = window.matchMedia(SPLIT_QUERY);
  mq.addEventListener?.('change', cb);
  window.addEventListener('orientationchange', cb);
  return () => { mq.removeEventListener?.('change', cb); window.removeEventListener('orientationchange', cb); };
}
const splitNow = (): boolean => (typeof window !== 'undefined' && !!window.matchMedia ? window.matchMedia(SPLIT_QUERY).matches : false);

/** Màn hình ngang và rộng (máy tính, máy tính bảng xoay ngang) → 'split'; còn lại (điện thoại, máy tính bảng dọc) → 'stack'. Đổi theo khi xoay máy. */
export function useReadingLayout(): ReadingLayout {
  return useSyncExternalStore(subscribeMq, () => (splitNow() ? 'split' : 'stack'), () => 'stack');
}

/* ---------- cỡ chữ (nhớ trên máy, bọc try/catch) ---------- */
const SIZE_KEY = 'oe.reading.size';
const SIZES = [0.9, 1, 1.15, 1.3] as const;
function loadSize(): number {
  try { const v = Number(localStorage.getItem(SIZE_KEY)); return v >= 0 && v < SIZES.length ? v : 1; } catch { return 1; }
}
function useReadingSize(): [number, (n: number) => void] {
  const [n, setN] = useState(loadSize);
  const set = (v: number): void => {
    const x = Math.max(0, Math.min(SIZES.length - 1, v));
    setN(x);
    try { localStorage.setItem(SIZE_KEY, String(x)); } catch { /* bỏ qua */ }
  };
  return [n, set];
}

export function PassageView({ passage, className, headingLevel = 2 }: { passage: Passage; className?: string; headingLevel?: 2 | 3 }) {
  const [size, setSize] = useReadingSize();
  const blocks = passageBlocks(passage);
  const poem = passage.genre === 'tho';
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <article className={`ae-psg${poem ? ' ae-psg--poem' : ''}${className ? ` ${className}` : ''}`} style={{ ['--rd-scale' as string]: SIZES[size] }} aria-label={`Bài đọc: ${passage.title}`} data-testid="passage-view">
      <header className="ae-psg__head">
        <p className="ae-psg__kicker">📖 Bài đọc · {PASSAGE_GENRE_LABEL[passage.genre]}</p>
        <H className="ae-psg__title">{passage.title}</H>
        <div className="ae-psg__tools">
          <SpeakButton text={passageSpeech(passage)} label="Nghe cả bài" showLabel size="md" className="ae-psg__speak" />
          <span className="ae-psg__size" role="group" aria-label="Cỡ chữ">
            <button type="button" onClick={() => setSize(size - 1)} disabled={size === 0} aria-label="Chữ nhỏ hơn">A−</button>
            <button type="button" onClick={() => setSize(size + 1)} disabled={size === SIZES.length - 1} aria-label="Chữ to hơn">A+</button>
          </span>
        </div>
      </header>
      {passage.image ? <div className="ae-psg__figure"><Media src={passage.image} alt="" className="ae-psg__img" /></div> : null}
      <ol className="ae-psg__blocks">
        {blocks.map((b) => (
          <li key={b.no} className="ae-psg__block">
            <span className="ae-psg__no" aria-label={poem ? `Khổ ${b.no}` : `Đoạn ${b.no}`}>{b.no}</span>
            <div className="ae-psg__text">
              {poem ? b.lines.map((l, i) => <span key={i} className="ae-psg__line">{l}</span>) : <p>{b.lines[0]}</p>}
            </div>
            <SpeakButton text={b.lines.join(poem ? ', ' : ' ')} label={poem ? `Nghe khổ ${b.no}` : `Nghe đoạn ${b.no}`} size="sm" className="ae-psg__blockspeak" />
          </li>
        ))}
      </ol>
      {passage.author ? <p className="ae-psg__author">({passage.author})</p> : null}
      {passage.glossary?.length ? (
        <section className="ae-psg__gloss" aria-label="Giải nghĩa từ khó">
          <strong>Giải nghĩa từ khó</strong>
          <dl>{passage.glossary.map((g) => <div key={g.term}><dt>{g.term}</dt><dd>{g.meaning}</dd></div>)}</dl>
        </section>
      ) : null}
    </article>
  );
}

/**
 * Bắt buộc đọc trước khi làm câu hỏi: nút "Em đọc xong — làm câu hỏi" chỉ hiện khi đã cuộn tới cuối bài.
 * `questions`: số câu hỏi đi kèm (hiện ở cuối bài).
 */
export function ReadingGate({ passage, questions, onDone }: { passage: Passage; questions: number; onDone: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const [reached, setReached] = useState(false);
  useEffect(() => {
    setReached(false);
    const el = end.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setReached(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setReached(true); }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [passage.id]);
  return (
    <section className="ae-gate" aria-label="Đọc bài trước khi làm câu hỏi" data-testid="reading-gate">
      <p className="ae-gate__lead">Em đọc kĩ bài đọc dưới đây rồi mới làm <b>{questions} câu hỏi</b> nhé.</p>
      <PassageView passage={passage} />
      <div ref={end} className="ae-gate__end">
        {reached ? (
          <button type="button" className="ae-gate__go" onClick={onDone} data-testid="reading-done">Em đọc xong — làm câu hỏi</button>
        ) : <p className="ae-gate__hint">Kéo xuống đọc hết bài nhé ↓</p>}
      </div>
    </section>
  );
}

/** Thanh nhỏ dính trên câu hỏi (điện thoại): tên bài đọc + "Xem lại bài đọc". */
export function PassageBar({ passage, onOpen }: { passage: Passage; onOpen: () => void }) {
  return (
    <button type="button" className="ae-psgbar" onClick={onOpen} data-testid="passage-bar">
      <span aria-hidden="true">📖</span>
      <span className="ae-psgbar__title">{passage.title}</span>
      <span className="ae-psgbar__go">Xem lại bài đọc</span>
    </button>
  );
}

/** Xem lại bài đọc: lớp phủ toàn màn hình (điện thoại), đóng thì về đúng câu đang làm. */
export function PassageSheet({ passage, backLabel, onClose }: { passage: Passage; backLabel: string; onClose: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="ae-sheet" role="dialog" aria-modal="true" aria-label={`Bài đọc: ${passage.title}`} data-testid="passage-sheet">
      <div className="ae-sheet__body"><PassageView passage={passage} /></div>
      <div className="ae-sheet__foot"><button ref={btn} type="button" className="ae-gate__go" onClick={onClose} data-testid="passage-sheet-close">{backLabel}</button></div>
    </div>
  );
}
