/**
 * Đọc hiểu — hiển thị bài đọc cho học sinh (docs/DOC_HIEU.md). Dùng chung: phòng làm bài, kết quả, xem trước của thầy/cô.
 *   PassageView       bài đọc: tên, nguồn, "Em cần biết", đoạn / khổ thơ đánh số, chữ to / nhỏ, chú giải từ khó
 *                     + hỗ trợ đọc: nghe và dò theo từng câu (tốc độ, tạm dừng), chạm từ khó xem nghĩa, chế độ dễ đọc, thước đọc,
 *                       làm nổi đoạn chứa câu trả lời (bằng chứng)
 *   ReadingGate       BẮT BUỘC đọc trước: (khởi động từ ngữ nếu bài có) → bài đọc → cuộn hết bài mới hiện "Em đọc xong — làm câu hỏi"
 *   WordWarmup        khởi động: nối từ khó với nghĩa trước khi đọc
 *   EvidenceView      xem lại: "Câu trả lời ở đoạn N" + đoạn văn có câu trích được tô
 *   useReadingLayout  tự nhận thiết bị: 'split' (màn hình ngang rộng — chia 2 cột) hoặc 'stack' (điện thoại, máy tính bảng dọc)
 *   Đợt 3: bài đọc ba mức (bản dễ · bản vừa · bản đầy đủ), ảnh minh hoạ trong kho, đọc theo cặp (bạn nghe chấm — guided.tsx)
 *   Đợt 2 (guided.tsx): bản dễ, đọc từng đoạn, đoán nội dung, ý chính sau đoạn, sơ đồ ý, tự đặt câu hỏi,
 *                     luyện đọc to (ghi âm / bấm giờ → tiếng/phút so với chuẩn lớp)
 *   PassageSheet      xem lại bài đọc (ngăn kéo toàn màn hình trên điện thoại)
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  guideStops, PASSAGE_GENRE_LABEL, PASSAGE_VERSION_LABEL, passageBlocks, passageImageSrc, passageText, passageVersions, passageWords, versionMatches, WARMUP_MAX_PAIRS,
  type MainIdeaAnswer, type OrganizerResult, type Passage, type PassageEvidence, type PassageVersion, type PredictCheck, type ReadingNote, type ReadingSetup,
} from '@openedu/contracts';
import { hasVoice, Media, onVoiceChange, preloadSpeech, sfx, speak, SpeakButton, speechSlack, stopSpeaking, useSpeechOwner, voicesReady } from '@openedu/ui';
import { buildPassageModel, type RSeg, type RSent } from './model';
import { AfterStep, FluencyPanel, MainIdeaCheck, OrganizerTask, PredictStep, type FluencyProps } from './guided';
import './reading.css';

export { buildPassageModel } from './model';
export { FluencyPanel, OrganizerTask, peerFaces, peerTitle, RateGauge, shuffleFixed, type FluencyProps } from './guided';
export { fmtDuration, recordProblem, useAudioRecorder } from './recorder';

const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');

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

/* ---------- lựa chọn đọc của em (nhớ trên máy, bọc try/catch; mọi bài đọc trên trang cùng đổi theo) ---------- */
type PrefKey = 'size' | 'easy' | 'ruler' | 'rate' | 'simple' | 'paged';
const PREF: Record<PrefKey, string> = {
  size: 'oe.reading.size', easy: 'oe.reading.easy', ruler: 'oe.reading.ruler', rate: 'oe.reading.rate', simple: 'oe.reading.simple', paged: 'oe.reading.paged',
};
const prefSubs = new Set<() => void>();
function readPref(k: PrefKey): string | null {
  try { return localStorage.getItem(PREF[k]); } catch { return null; }
}
function writePref(k: PrefKey, v: string): void {
  try { localStorage.setItem(PREF[k], v); } catch { /* bỏ qua */ }
  prefSubs.forEach((f) => f());
}
function usePref(k: PrefKey): string | null {
  return useSyncExternalStore((cb) => { prefSubs.add(cb); return () => { prefSubs.delete(cb); }; }, () => readPref(k), () => null);
}

const SIZES = [0.9, 1, 1.15, 1.3] as const;
const RATES = { cham: 0.7, vua: 0.85, thuong: 1 } as const;
type RateKey = keyof typeof RATES;
const RATE_LABEL: Record<RateKey, string> = { cham: 'Chậm', vua: 'Vừa', thuong: 'Bình thường' };
const NO_VOICE = 'Máy chưa có giọng đọc tiếng Việt';
/** Biểu tượng nhỏ cho nút nghe (vẽ bằng SVG để máy nào cũng hiện giống nhau). */
const Glyph = ({ k }: { k: 'play' | 'pause' | 'stop' }) => (
  <svg className="ae-rd-glyph" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    {k === 'play' ? <path d="M4 2.5v11l9.5-5.5z" fill="currentColor" /> : k === 'pause' ? <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" fill="currentColor" /> : <rect x="3" y="3" width="10" height="10" rx="1.5" fill="currentColor" />}
  </svg>
);

/** Hỗ trợ đọc của em (thầy/cô bật trong hồ sơ học sinh). */
export interface ReadingAssist {
  /** Hỗ trợ nghe: mở sẵn "Nghe và dò theo", đọc chậm hơn. */
  listen?: boolean;
  /** Dễ đọc mặc định (em vẫn tự tắt được). */
  easy?: boolean;
  /** Bài đọc nhiều mức: đọc bản dễ trước (em vẫn chuyển sang bản khác được). */
  simple?: boolean;
  /** Bài đọc ba mức: đọc bản vừa trước (bài chưa có bản vừa → bản dễ). */
  mid?: boolean;
  /** Thầy/cô tắt nghe máy đọc (đọc độc lập): không có "Nghe và dò theo", không nghe "Em cần biết". */
  listenOff?: boolean;
  /** Thầy/cô tắt bản dễ / bản vừa: chỉ có bản đầy đủ. */
  simpleOff?: boolean;
}

/** Bản gần nhất với bản muốn đọc trong các bản bài có (bản dễ ↔ bản vừa thay nhau; không có thì bản đầy đủ). */
export function pickVersion(have: readonly PassageVersion[], want: PassageVersion): PassageVersion {
  const order: Record<PassageVersion, PassageVersion[]> = { simple: ['simple', 'mid', 'full'], mid: ['mid', 'simple', 'full'], full: ['full'] };
  return order[want].find((v) => have.includes(v)) ?? 'full';
}
/** Lựa chọn em đã bấm (lưu trong máy): '1' / '0' là cách lưu cũ (bản dễ / bản đầy đủ). */
export const prefVersion = (v: string | null): PassageVersion | null =>
  v === '1' || v === 'simple' ? 'simple' : v === 'mid' ? 'mid' : v === '0' || v === 'full' ? 'full' : null;

/** Cách đọc (readingSetup) → hỗ trợ của bài đọc. */
export function assistFromSetup(x: Pick<ReadingSetup, 'listen' | 'simple' | 'easy'>): ReadingAssist {
  return { listen: x.listen === 'auto', easy: x.easy, simple: x.simple === 'first', mid: x.simple === 'mid', listenOff: x.listen === 'off', simpleOff: x.simple === 'off' };
}

/** Đoạn cần làm nổi: bằng chứng của câu đang làm / đang xem lại. Đổi `ping` → cuộn tới đoạn đó và nháy sáng. */
export interface PassageFocus {
  blocks: number[];
  quote?: string;
  ping?: number;
}

/* ---------- nghe và dò theo từng câu ---------- */
function useVoice(): boolean {
  const [v, setV] = useState(() => hasVoice('vi-VN'));
  useEffect(() => {
    let alive = true;
    voicesReady().then(() => { if (alive) setV(hasVoice('vi-VN')); });
    const off = onVoiceChange(() => setV(hasVoice('vi-VN')));
    return () => { alive = false; off(); };
  }, []);
  return v;
}

function useReadAlong(sentences: { text: string }[], rate: number) {
  const [cur, setCur] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const token = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const list = useRef(sentences);
  list.current = sentences;
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const halt = (): void => { token.current += 1; window.clearTimeout(timer.current); };
  const claim = useSpeechOwner(() => { halt(); setPlaying(false); });
  const at = useRef<(i: number) => void>(() => undefined);
  at.current = (i: number) => {
    halt();
    const t = token.current;
    const s = list.current[i];
    if (!s) { stopSpeaking(); setPlaying(false); setCur(-1); return; }
    setCur(i);
    setPlaying(true);
    const next = (): void => { if (token.current === t) at.current(i + 1); };
    claim();
    const ok = speak(s.text, { lang: 'vi-VN', rate: rateRef.current, onEnd: next, onFail: () => { if (token.current === t) { halt(); setPlaying(false); } } });
    if (!ok) { halt(); setPlaying(false); return; }
    // Một số trình duyệt không gọi onend — tự sang câu sau khi quá thời gian ước lượng (dư nhiều để không cắt lời).
    timer.current = window.setTimeout(next, (2200 + s.text.length * 150) / rateRef.current + speechSlack());
    const after = list.current[i + 1];
    if (after) preloadSpeech(after.text);
  };
  useEffect(() => () => halt(), []);
  return {
    cur, playing, active: cur >= 0,
    play: useCallback((from?: number) => at.current(from ?? 0), []),
    resume: () => at.current(cur >= 0 ? cur : 0),
    pause: () => { halt(); stopSpeaking(); setPlaying(false); },
    stop: () => { halt(); stopSpeaking(); setPlaying(false); setCur(-1); },
  };
}

/* ---------- bài đọc ---------- */
export function PassageView({ passage, className, headingLevel = 2, assist, focus, upTo, afterBlock, fluency, openFluency, onVersion }: {
  passage: Passage;
  className?: string;
  headingLevel?: 2 | 3;
  assist?: ReadingAssist;
  focus?: PassageFocus | null;
  /** Chỉ hiện tới đoạn / khổ này (đọc từng đoạn, dừng nêu ý chính). */
  upTo?: number;
  /** Vẽ thêm ngay sau một đoạn (câu hỏi ý chính, nút đọc tiếp). */
  afterBlock?: (no: number) => ReactNode;
  /** Luyện đọc to (bài có bật): nút "Đọc to" + bảng ghi âm / bấm giờ. */
  fluency?: FluencyProps;
  /** Mở sẵn bảng luyện đọc to. */
  openFluency?: boolean;
  /** Bản em đang đọc (đầy đủ / bản dễ). */
  onVersion?: (v: PassageVersion) => void;
}) {
  const sizeP = Number(usePref('size') ?? 1);
  const size = sizeP >= 0 && sizeP < SIZES.length ? sizeP : 1;
  const easyP = usePref('easy');
  const easy = easyP === null ? !!assist?.easy : easyP === '1';
  const ruler = usePref('ruler') === '1';
  const rateP = usePref('rate') as RateKey | null;
  const rateKey: RateKey = rateP && rateP in RATES ? rateP : assist?.listen ? 'vua' : 'thuong';
  const voice = useVoice();
  const have: PassageVersion[] = assist?.simpleOff ? ['full'] : passageVersions(passage);
  const hasLevels = have.length > 1;
  const listenOn = !assist?.listenOff;
  const verP = prefVersion(usePref('simple'));
  const version: PassageVersion = pickVersion(have, verP ?? (assist?.simple ? 'simple' : assist?.mid ? 'mid' : 'full'));
  const text = passageText(passage, version);
  const onVer = useRef(onVersion);
  onVer.current = onVersion;
  useEffect(() => { onVer.current?.(version); }, [version, passage.id]);
  const [fluOpen, setFluOpen] = useState(!!openFluency);
  const canFluency = !!fluency && !!passage.fluency;

  // bản dễ / bản vừa khác số đoạn → không chỉ đoạn bằng chứng (số đoạn không khớp)
  const evKey = versionMatches(passage, version) ? (focus?.blocks ?? []).join(',') : '';
  const img = passageImageSrc(passage);
  const model = useMemo(
    () => buildPassageModel({ ...passage, body: text }, focus?.quote && evKey ? { quote: focus.quote, quoteBlocks: evKey.split(',').map(Number) } : {}),
    [passage, text, focus?.quote, evKey],
  );
  const ra = useReadAlong(model.sentences, RATES[rateKey]);
  const poem = passage.genre === 'tho';
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const root = useRef<HTMLElement>(null);
  const blocksRef = useRef<HTMLOListElement>(null);
  const [gl, setGl] = useState<{ gi: number; block: number } | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const [rulerY, setRulerY] = useState<number | null>(null);
  const evBlocks = useMemo(() => new Set(evKey ? evKey.split(',').map(Number) : []), [evKey]);

  // câu đang đọc luôn trong tầm nhìn
  useEffect(() => {
    if (ra.cur < 0) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-s="${ra.cur}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [ra.cur]);
  // bấm "xem đoạn N": cuộn tới đoạn bằng chứng, nháy sáng
  const ping = focus?.ping;
  useEffect(() => {
    if (!ping || !evKey) return;
    const first = Math.min(...evKey.split(',').map(Number));
    const el = root.current?.querySelector<HTMLElement>(`[data-block="${first}"]`);
    el?.scrollIntoView?.({ block: 'center' });
    setFlash(first);
    const t = window.setTimeout(() => setFlash(null), 2400);
    return () => window.clearTimeout(t);
  }, [ping, evKey]);
  useEffect(() => { setGl(null); }, [passage.id]);

  const moveRuler = (e: RPointerEvent<HTMLOListElement>): void => {
    const r = blocksRef.current?.getBoundingClientRect();
    if (r) setRulerY(Math.max(0, Math.min(r.height, e.clientY - r.top)));
  };

  const seg = (g: RSeg, k: number, blockNo: number): ReactNode => {
    const inner = g.quote ? <mark className="ae-rd-quote" data-testid="evidence-quote">{g.text}</mark> : g.text;
    if (g.gloss === undefined) return <span key={k}>{inner}</span>;
    const open = gl?.gi === g.gloss && gl.block === blockNo;
    return (
      <button key={k} type="button" className={cx('ae-rd-gloss', open && 'is-open')} aria-expanded={open}
        aria-label={`${g.text} — xem nghĩa`} data-testid="gloss-term"
        onClick={(e) => { e.stopPropagation(); setGl(open ? null : { gi: g.gloss!, block: blockNo }); }}>{inner}</button>
    );
  };
  const sents = (list: RSent[], blockNo: number): ReactNode => list.map((s) => (
    <span key={s.idx} className={cx('ae-rd-s', ra.cur === s.idx && 'is-reading', ra.active && 'is-tappable')} data-s={s.idx}
      aria-current={ra.cur === s.idx ? 'true' : undefined} onClick={ra.active ? () => ra.play(s.idx) : undefined}>
      {s.segs.map((g, i) => seg(g, i, blockNo))}
    </span>
  ));

  const g = gl ? passage.glossary?.[gl.gi] : undefined;
  return (
    <article ref={root}
      className={cx('ae-psg', poem && 'ae-psg--poem', easy && 'is-easy', ruler && 'has-ruler', className)}
      style={{ ['--rd-scale' as string]: SIZES[size] }} aria-label={`Bài đọc: ${passage.title}`} data-testid="passage-view" data-easy={easy || undefined}>
      <header className="ae-psg__head">
        <p className="ae-psg__kicker">📖 Bài đọc · {PASSAGE_GENRE_LABEL[passage.genre]}</p>
        <H className="ae-psg__title">{passage.title}</H>
      </header>
      <div className={cx('ae-psg__tools', ra.active && 'is-playing', assist?.listen && listenOn && 'is-assist')} role="toolbar" aria-label="Công cụ đọc">
        {!listenOn ? null : !voice ? (
          <span className="ae-rd-novoice" title={NO_VOICE}>🔇 {NO_VOICE}</span>
        ) : ra.active ? (
          <span className="ae-rd-player" role="group" aria-label="Đang nghe và dò theo">
            {ra.playing
              ? <button type="button" className="ae-rd-btn is-main" onClick={ra.pause} data-testid="rd-pause"><Glyph k="pause" /> Tạm dừng</button>
              : <button type="button" className="ae-rd-btn is-main" onClick={ra.resume} data-testid="rd-resume"><Glyph k="play" /> Đọc tiếp</button>}
            <button type="button" className="ae-rd-btn" onClick={ra.stop} data-testid="rd-stop" aria-label="Dừng nghe"><Glyph k="stop" /> Dừng</button>
            <span className="ae-rd-pos" aria-live="polite">Câu {ra.cur + 1}/{model.sentences.length}</span>
          </span>
        ) : (
          <button type="button" className="ae-rd-btn is-main" onClick={() => { sfx.tap(); ra.play(0); }} data-testid="rd-listen">🎧 Nghe và dò theo</button>
        )}
        {voice && listenOn ? (
          <label className="ae-rd-rate">
            <span aria-hidden="true">Tốc độ</span>
            <select value={rateKey} onChange={(e) => writePref('rate', e.target.value)} aria-label="Tốc độ đọc" data-testid="rd-rate">
              {(Object.keys(RATES) as RateKey[]).map((k) => <option key={k} value={k}>{RATE_LABEL[k]}</option>)}
            </select>
          </label>
        ) : null}
        <span className="ae-psg__size" role="group" aria-label="Cỡ chữ">
          <button type="button" onClick={() => writePref('size', String(Math.max(0, size - 1)))} disabled={size === 0} aria-label="Chữ nhỏ hơn">A−</button>
          <button type="button" onClick={() => writePref('size', String(Math.min(SIZES.length - 1, size + 1)))} disabled={size === SIZES.length - 1} aria-label="Chữ to hơn">A+</button>
        </span>
        <button type="button" className={cx('ae-rd-toggle', easy && 'is-on')} aria-pressed={easy} onClick={() => writePref('easy', easy ? '0' : '1')} data-testid="rd-easy"
          title="Chữ thưa, dòng ngắn, nền dịu mắt">Dễ đọc</button>
        <button type="button" className={cx('ae-rd-toggle', ruler && 'is-on')} aria-pressed={ruler} onClick={() => writePref('ruler', ruler ? '0' : '1')} data-testid="rd-ruler"
          title="Dải sáng giúp mắt đi theo từng dòng — di chuột hoặc chạm vào dòng đang đọc">Thước đọc</button>
        {hasLevels ? (
          <span className="ae-rd-seg" role="group" aria-label="Bản đọc">
            {have.map((v) => (
              <button key={v} type="button" aria-pressed={version === v} className={cx('ae-rd-toggle', version === v && 'is-on')} onClick={() => writePref('simple', v)} data-testid={`rd-ver-${v}`}>
                {PASSAGE_VERSION_LABEL[v]}
              </button>
            ))}
          </span>
        ) : null}
        {canFluency ? (
          <button type="button" className={cx('ae-rd-toggle', fluOpen && 'is-on')} aria-pressed={fluOpen} onClick={() => { ra.stop(); setFluOpen((v) => !v); }} data-testid="rd-fluency">🎙 Đọc to</button>
        ) : null}
      </div>
      {canFluency && fluOpen ? (
        <FluencyPanel passage={passage} version={version} syllables={passageWords({ body: text })} fluency={fluency!}
          onListen={() => ra.play(0)} onClose={() => setFluOpen(false)} />
      ) : null}
      {hasLevels && version !== 'full' ? (
        <p className="ae-rd-vernote" data-testid={`rd-${version}-note`}>
          {version === 'simple' ? '📗' : '📘'} Em đang đọc <b>{PASSAGE_VERSION_LABEL[version].toLowerCase()}</b>. Đọc xong, em thử đọc <b>{version === 'simple' && have.includes('mid') ? 'bản vừa' : 'bản đầy đủ'}</b> nhé.
        </p>
      ) : null}
      {assist?.listen && listenOn && voice && !ra.active ? (
        <p className="ae-rd-tip" data-testid="rd-assist-tip">🎧 Bấm <b>Nghe và dò theo</b>: máy đọc từng câu, câu đang đọc sáng màu — em nhìn chữ và đọc thầm theo nhé.</p>
      ) : null}
      {passage.background ? (
        <aside className="ae-rd-bg" aria-label="Em cần biết" data-testid="passage-background">
          <p><b>💡 Em cần biết</b> {passage.background}</p>
          {listenOn ? <SpeakButton text={`Em cần biết. ${passage.background}`} label="Nghe phần Em cần biết" size="sm" /> : null}
        </aside>
      ) : null}
      {img ? <div className="ae-psg__figure" data-testid="passage-image"><Media src={img} alt={`Tranh minh hoạ bài ${passage.title}`} className="ae-psg__img" /></div> : null}
      <ol ref={blocksRef} className="ae-psg__blocks"
        onPointerMove={ruler ? (e) => { if (e.pointerType === 'mouse') moveRuler(e); } : undefined}
        onPointerDown={ruler ? moveRuler : undefined}>
        {model.blocks.filter((b) => !upTo || b.no <= upTo).map((b) => [(
          <li key={b.no} className={cx('ae-psg__block', evBlocks.has(b.no) && 'is-evidence', flash === b.no && 'is-flash')} data-block={b.no}
            data-evidence={evBlocks.has(b.no) || undefined}>
            <span className="ae-psg__no" aria-label={poem ? `Khổ ${b.no}` : `Đoạn ${b.no}`}>{b.no}</span>
            <div className="ae-psg__text">
              {poem ? b.lines.map((l, i) => <span key={i} className="ae-psg__line">{sents(l, b.no)}</span>) : <p>{sents(b.lines[0] ?? [], b.no)}</p>}
            </div>
            {listenOn ? <SpeakButton text={model.sentences.filter((s) => s.block === b.no).map((s) => s.text).join(poem ? ', ' : ' ')} label={poem ? `Nghe khổ ${b.no}` : `Nghe đoạn ${b.no}`} size="sm" className="ae-psg__blockspeak" /> : null}
            {g && gl?.block === b.no ? (
              <div className="ae-rd-gcard" role="region" aria-label={`Giải nghĩa: ${g.term}`} data-testid="gloss-card">
                <p><b>{g.term}</b>: {g.meaning}</p>
                {listenOn ? <SpeakButton text={`${g.term}. ${g.meaning}`} label={`Nghe nghĩa từ ${g.term}`} size="sm" /> : null}
                <button type="button" className="ae-rd-gcard__x" onClick={() => setGl(null)} aria-label="Đóng giải nghĩa">✕</button>
              </div>
            ) : null}
          </li>
        ), afterBlock?.(b.no) ? <li key={`a${b.no}`} className="ae-psg__after">{afterBlock(b.no)}</li> : null])}
        {ruler ? <li className="ae-ruler" aria-hidden="true" style={{ top: rulerY ?? 18 }} data-testid="rd-ruler-band" /> : null}
      </ol>
      {passage.author && (!upTo || upTo >= model.blocks.length) ? <p className="ae-psg__author">({passage.author})</p> : null}
      {passage.glossary?.length ? (
        <section className="ae-psg__gloss" aria-label="Giải nghĩa từ khó">
          <strong>Giải nghĩa từ khó</strong> <span className="ae-psg__glosshint">(chạm vào từ gạch chân trong bài để xem nghĩa)</span>
          <dl>{passage.glossary.map((x) => <div key={x.term}><dt>{x.term}</dt><dd>{x.meaning}</dd></div>)}</dl>
        </section>
      ) : null}
    </article>
  );
}

/* ---------- khởi động từ ngữ: nối từ khó với nghĩa ---------- */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const PAIR_COLORS = 6;

/** Nối từ khó với nghĩa trước khi đọc. Xong (hoặc Bỏ qua) thì gọi onDone. */
export function WordWarmup({ passage, onDone }: { passage: Passage; onDone: () => void }) {
  const pairs = useMemo(() => (passage.glossary ?? []).slice(0, WARMUP_MAX_PAIRS), [passage.glossary]);
  const order = useMemo(() => {
    const r = seeded(passage.id);
    const a = pairs.map((_, i) => i);
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
    if (a.length > 1 && a.every((x, i) => x === i)) a.push(a.shift()!);
    return a;
  }, [passage.id, pairs]);
  const [word, setWord] = useState<number | null>(null);
  const [mean, setMean] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const [bad, setBad] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const finished = pairs.length > 0 && done.length === pairs.length;

  useEffect(() => {
    if (word === null || mean === null) return;
    if (word === mean) {
      sfx.correct();
      setDone((d) => [...d, word]);
      setMsg(done.length + 1 === pairs.length ? 'Giỏi lắm! Em đã hiểu hết các từ khó.' : 'Đúng rồi!');
    } else {
      sfx.tryAgain();
      setBad(mean);
      setMsg('Chưa đúng, em thử nghĩa khác nhé.');
      window.setTimeout(() => setBad(null), 600);
    }
    setWord(null);
    setMean(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word, mean]);

  const colorOf = (i: number): string | undefined => (done.includes(i) ? `is-c${done.indexOf(i) % PAIR_COLORS}` : undefined);
  return (
    <section className="ae-warm" aria-label="Khởi động từ ngữ" data-testid="warmup">
      <h2 className="ae-warm__title">🧩 Khởi động: nối từ với nghĩa</h2>
      <p className="ae-warm__lead">Trước khi đọc <b>{passage.title}</b>, em nối mỗi từ khó với nghĩa của nó: bấm một từ, rồi bấm nghĩa đúng.</p>
      <div className="ae-warm__board">
        <div className="ae-warm__col" role="group" aria-label="Từ khó">
          {pairs.map((p, i) => (
            <button key={i} type="button" className={cx('ae-warm__word', word === i && 'is-sel', colorOf(i))} disabled={done.includes(i)} aria-pressed={word === i}
              onClick={() => { sfx.tap(); setMsg(''); setWord(word === i ? null : i); }} data-testid="warmup-word">
              {done.includes(i) ? '✓ ' : ''}{p.term}
            </button>
          ))}
        </div>
        <div className="ae-warm__col" role="group" aria-label="Nghĩa">
          {order.map((i) => (
            <div key={i} className="ae-warm__mrow">
              <button type="button" className={cx('ae-warm__mean', mean === i && 'is-sel', bad === i && 'is-bad', colorOf(i))} disabled={done.includes(i)} aria-pressed={mean === i}
                onClick={() => { sfx.tap(); setMsg(''); setMean(mean === i ? null : i); }} data-testid="warmup-meaning">
                {pairs[i]!.meaning}
              </button>
              <SpeakButton text={pairs[i]!.meaning} label="Nghe nghĩa này" size="sm" />
            </div>
          ))}
        </div>
      </div>
      <p className="ae-warm__msg" role="status" aria-live="polite">{msg || `Đã nối ${done.length}/${pairs.length}`}</p>
      <div className="ae-warm__acts">
        {finished
          ? <button type="button" className="ae-gate__go" onClick={onDone} data-testid="warmup-done">Đọc bài thôi</button>
          : <button type="button" className="ae-warm__skip" onClick={onDone} data-testid="warmup-skip">Bỏ qua, đọc bài luôn</button>}
      </div>
    </section>
  );
}

/** Đọc có hướng dẫn (gói câu hỏi): ghi chép đọc của em + nơi lưu. */
export interface GuidedReading {
  note?: ReadingNote | null;
  /** Lưu một phần ghi chép (dự đoán, ý chính đoạn, sơ đồ ý, câu hỏi tự đặt). */
  onNote: (patch: { prediction?: string; predictCheck?: PredictCheck; mainIdeas?: Record<string, MainIdeaAnswer>; organizer?: OrganizerResult; ownQuestion?: string }) => void;
}

type GateStage = 'warm' | 'predict' | 'read' | 'organizer' | 'after';

/**
 * Bắt buộc đọc trước khi làm câu hỏi: nút "Em đọc xong — làm câu hỏi" chỉ hiện khi đã cuộn tới cuối bài.
 * Bài có bật khởi động từ ngữ (≥ 2 từ chú giải) thì nối từ trước (`warmup={false}` để bỏ, ví dụ đề kiểm tra).
 * `guided` (gói câu hỏi): thêm các bước của hướng dẫn đọc — đoán nội dung → đọc (dừng nêu ý chính sau đoạn) → sơ đồ ý →
 * em đoán đúng không + tự đặt câu hỏi. Bước đã làm (có trong ghi chép) thì bỏ qua.
 * `questions`: số câu hỏi đi kèm (hiện ở cuối bài).
 */
export function ReadingGate({ passage, questions, onDone, assist, warmup = true, guided, fluency, onVersion, steps }: {
  passage: Passage;
  questions: number;
  onDone: () => void;
  assist?: ReadingAssist;
  warmup?: boolean;
  guided?: GuidedReading;
  fluency?: FluencyProps;
  onVersion?: (v: PassageVersion) => void;
  /** Cách đọc thầy/cô chọn (readingSetup): bật / tắt từng bước; không có = theo bài đọc đã soạn. */
  steps?: ReadingSetup['steps'];
}) {
  const note = guided?.note ?? null;
  const g = guided ? passage.guide : undefined;
  const wantWarm = warmup && (steps ? steps.warmup : !!passage.warmup) && (passage.glossary?.length ?? 0) >= 2;
  const askPredict = !!guided && (steps ? steps.predict : !!g?.predict);
  const askQuestion = !!guided && (steps ? steps.ownQuestion : !!g?.ownQuestion);
  const useStops = !steps || steps.stops;
  const useOrg = !!guided && !!passage.organizer && (!steps || steps.organizer);
  const stages = useMemo<GateStage[]>(() => [
    ...(wantWarm ? (['warm'] as const) : []),
    ...(askPredict && !note?.prediction ? (['predict'] as const) : []),
    'read' as const,
    ...(useOrg && !note?.organizer ? (['organizer'] as const) : []),
    ...((askPredict && !note?.predictCheck) || (askQuestion && !note?.ownQuestion) ? (['after'] as const) : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [passage.id, wantWarm, askPredict, askQuestion, useOrg]);
  const [at, setAt] = useState(0);
  const stage = stages[Math.min(at, stages.length - 1)]!;
  const [prediction, setPrediction] = useState(note?.prediction ?? '');
  const [version, setVersion] = useState<PassageVersion>('full');
  const [doneStops, setDoneStops] = useState<Set<number>>(() => new Set(Object.keys(note?.mainIdeas ?? {}).map(Number)));
  const pagedPref = usePref('paged') === '1';
  // cách đọc "đọc từng đoạn": mở sẵn; em vẫn tắt được (trong bài này)
  const [pagedOwn, setPagedOwn] = useState<boolean | null>(null);
  const paged = pagedOwn ?? (!!steps?.paged || pagedPref);
  const [page, setPage] = useState(1);
  const end = useRef<HTMLDivElement>(null);
  const [reached, setReached] = useState(false);
  useEffect(() => {
    setAt(0);
    setPage(1);
    setPagedOwn(null);
    setDoneStops(new Set(Object.keys(note?.mainIdeas ?? {}).map(Number)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passage.id]);
  const next = () => {
    if (at + 1 >= stages.length) onDone();
    else { setAt(at + 1); window.scrollTo?.({ top: 0 }); }
  };

  // đọc từng đoạn / dừng nêu ý chính
  const nBlocks = passageBlocks({ body: passageText(passage, version), genre: passage.genre }).length;
  const stops = guided && useStops && versionMatches(passage, version) ? guideStops(g).filter((n) => n <= nBlocks) : [];
  const nextStop = stops.find((n) => !doneStops.has(n));
  const limit = Math.min(nextStop ?? Infinity, paged ? page : Infinity);
  const upTo = Number.isFinite(limit) && limit < nBlocks ? limit : nextStop !== undefined && nextStop >= nBlocks ? nBlocks : undefined;
  const allShown = upTo === undefined || (upTo >= nBlocks && nextStop === undefined);
  const after = (no: number): ReactNode => {
    if (stage !== 'read') return null;
    if (nextStop === no && (upTo === no || (upTo === undefined && no === nBlocks))) {
      const check = g?.mainIdeas?.[String(no)] ?? {};
      return (
        <MainIdeaCheck passageId={passage.id} block={no} poem={passage.genre === 'tho'} check={check}
          onDone={(a) => { guided?.onNote({ mainIdeas: { [String(no)]: a } }); setDoneStops((d) => new Set(d).add(no)); setPage((p) => Math.max(p, no + 1)); }} />
      );
    }
    if (paged && upTo === no && no < nBlocks && nextStop !== no) {
      return <button type="button" className="ae-gate__more" onClick={() => { sfx.tap(); setPage(no + 1); }} data-testid="read-next-block">Đọc {passage.genre === 'tho' ? 'khổ' : 'đoạn'} tiếp theo ↓</button>;
    }
    return null;
  };

  useEffect(() => {
    setReached(false);
    const el = end.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setReached(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setReached(true); }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [passage.id, stage, allShown]);

  if (stage === 'warm') {
    return (
      <section className="ae-gate" aria-label="Khởi động trước khi đọc" data-testid="reading-gate">
        <WordWarmup passage={passage} onDone={next} />
      </section>
    );
  }
  if (stage === 'predict') {
    return (
      <section className="ae-gate" aria-label="Đoán nội dung trước khi đọc" data-testid="reading-gate">
        <PredictStep passage={passage} initial={prediction} onDone={(t) => { setPrediction(t); if (t) guided?.onNote({ prediction: t }); next(); }} />
      </section>
    );
  }
  if (stage === 'organizer' && passage.organizer) {
    return (
      <section className="ae-gate" aria-label="Sơ đồ ý của bài" data-testid="reading-gate">
        <OrganizerTask passageId={passage.id} organizer={passage.organizer} onDone={(r) => { guided?.onNote({ organizer: r }); next(); }} />
      </section>
    );
  }
  if (stage === 'after') {
    return (
      <section className="ae-gate" aria-label="Sau khi đọc" data-testid="reading-gate">
        <AfterStep prediction={prediction || note?.prediction} askPredict={askPredict && !note?.predictCheck} askQuestion={askQuestion && !note?.ownQuestion}
          initialQuestion={note?.ownQuestion} onDone={(a) => { guided?.onNote(a); next(); }} />
      </section>
    );
  }
  const last = at + 1 >= stages.length;
  return (
    <section className="ae-gate" aria-label="Đọc bài trước khi làm câu hỏi" data-testid="reading-gate">
      <p className="ae-gate__lead">
        Em đọc kĩ bài đọc dưới đây rồi mới làm <b>{questions} câu hỏi</b> nhé.
        {!stops.length || steps?.paged ? (
          <button type="button" className={cx('ae-rd-toggle', 'ae-gate__paged', paged && 'is-on')} aria-pressed={paged}
            onClick={() => { if (!steps?.paged) writePref('paged', paged ? '0' : '1'); setPagedOwn(!paged); setPage(1); }} data-testid="rd-paged">📄 Đọc từng đoạn</button>
        ) : null}
      </p>
      <PassageView passage={passage} assist={assist} upTo={upTo} afterBlock={after} fluency={fluency}
        onVersion={(v) => { setVersion(v); onVersion?.(v); }} />
      <div ref={end} className="ae-gate__end">
        {!allShown ? null : reached ? (
          <button type="button" className="ae-gate__go" onClick={next} data-testid="reading-done">{last ? 'Em đọc xong — làm câu hỏi' : 'Em đọc xong — tiếp tục'}</button>
        ) : <p className="ae-gate__hint">Kéo xuống đọc hết bài nhé ↓</p>}
      </div>
    </section>
  );
}

/** "Đoạn 2" / "đoạn 2, 3" / "khổ 1". */
export function blockLabel(passage: Pick<Passage, 'genre'>, blocks: number[]): string {
  const w = passage.genre === 'tho' ? 'khổ' : 'đoạn';
  return `${w} ${blocks.join(', ')}`;
}

/** Xem lại: "Câu trả lời ở đoạn N" + đoạn văn (câu trích được tô khi có). */
export function EvidenceView({ passage, evidence }: { passage: Passage; evidence: PassageEvidence }) {
  const [open, setOpen] = useState(false);
  const blocks = evidence.blocks;
  // không tách theo từ chú giải: câu trích tô liền một dải
  const model = useMemo(() => buildPassageModel({ ...passage, glossary: undefined }, evidence.quote ? { quote: evidence.quote, quoteBlocks: blocks } : {}), [passage, evidence.quote, blocks]);
  const shown = model.blocks.filter((b) => blocks.includes(b.no));
  const poem = passage.genre === 'tho';
  return (
    <div className="ae-ev" data-testid="evidence-view">
      <p className="ae-ev__head">
        <span>📍 {blocks.length ? <>Câu trả lời ở <b>{blockLabel(passage, blocks)}</b></> : 'Câu trả lời trong bài đọc'}</span>
        {shown.length ? (
          <button type="button" className="ae-ev__toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="evidence-toggle">
            {open ? 'Thu gọn' : `Xem ${poem ? 'khổ thơ' : 'đoạn văn'}`}
          </button>
        ) : null}
      </p>
      {evidence.quote && !open ? <p className="ae-ev__quote">“{evidence.quote}”</p> : null}
      {open ? (
        <div className="ae-ev__text" data-testid="evidence-text">
          {shown.map((b) => (
            <div key={b.no} className="ae-ev__block">
              <span className="ae-psg__no" aria-label={poem ? `Khổ ${b.no}` : `Đoạn ${b.no}`}>{b.no}</span>
              <p>{b.lines.map((l, li) => (
                <span key={li} className={poem ? 'ae-psg__line' : undefined}>
                  {l.map((s) => s.segs.map((g, k) => (g.quote ? <mark key={`${s.idx}-${k}`} className="ae-rd-quote" data-testid="evidence-quote">{g.text}</mark> : <span key={`${s.idx}-${k}`}>{g.text}</span>)))}
                </span>
              ))}</p>
            </div>
          ))}
        </div>
      ) : null}
    </div>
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
export function PassageSheet({ passage, backLabel, onClose, assist, focus, fluency }: {
  passage: Passage;
  backLabel: string;
  onClose: () => void;
  assist?: ReadingAssist;
  focus?: PassageFocus | null;
  fluency?: FluencyProps;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focus?.ping) btn.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);
  return (
    <div className="ae-sheet" role="dialog" aria-modal="true" aria-label={`Bài đọc: ${passage.title}`} data-testid="passage-sheet">
      <div className="ae-sheet__body"><PassageView passage={passage} assist={assist} focus={focus} fluency={fluency} /></div>
      <div className="ae-sheet__foot"><button ref={btn} type="button" className="ae-gate__go" onClick={onClose} data-testid="passage-sheet-close">{backLabel}</button></div>
    </div>
  );
}
