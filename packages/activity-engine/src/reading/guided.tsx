/**
 * Đọc hiểu — Đợt 2: các bước đọc có hướng dẫn và luyện đọc to (docs/DOC_HIEU.md › Đợt 2).
 *   PredictStep     trước khi đọc: đọc tên bài, đoán nội dung
 *   MainIdeaCheck   sau đoạn N: chọn / viết ý chính (sai thì đọc lại đoạn, chọn lại)
 *   OrganizerTask   đọc xong: điền sơ đồ ý (trình tự · so sánh · nguyên nhân – kết quả) có từ báo hiệu
 *   AfterStep       đọc xong: em đoán có đúng không, em tự đặt một câu hỏi
 *   FluencyPanel    luyện đọc to: nghe mẫu → ghi âm (hoặc chỉ bấm giờ) → tiếng/phút so với chuẩn lớp → tự đánh giá → gửi thầy/cô
 *                   Đọc theo cặp / nhóm (Đợt 3): bạn cùng nhóm nghe em đọc, chấm 3 điều ngay trên máy em → đổi vai.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FLUENCY_LEVEL_LABEL, FLUENCY_NORM, FLUENCY_SELF_LABEL, fluencyLevel, fluencyRate, fluencyTooFast, passageImageSrc, PASSAGE_VERSION_LABEL, PEER_KEYS, PEER_LABEL, PEER_NOTE_MAX,
  PEER_SCALE_LABEL, PREDICT_CHECK_LABEL, TEXT_STRUCTURE_HINT, TEXT_STRUCTURE_LABEL, TEXT_STRUCTURE_SIGNALS, type FluencyRead, type Grade, type MainIdeaAnswer,
  type MainIdeaCheck as MainIdeaCheckDef, type OrganizerResult, type Passage, type PassageVersion, type PeerKey, type PeerRating, type PeerReview, type PredictCheck,
  type ReadingPartner, type TextOrganizer, type TraitSide,
} from '@openedu/contracts';
import { Media, sfx, unlockAudio } from '@openedu/ui';
import { fmtDuration, recordProblem, useAudioRecorder } from './recorder';

const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');

function seeded(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
/** Trộn cố định theo hạt giống; không để nguyên thứ tự ban đầu. */
export function shuffleFixed<T>(list: T[], seed: string): T[] {
  const r = seeded(seed);
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  if (a.length > 1 && a.every((x, i) => x === list[i])) a.push(a.shift()!);
  return a;
}

/* ---------------- trước khi đọc: đoán nội dung ---------------- */
export function PredictStep({ passage, initial, onDone }: { passage: Passage; initial?: string; onDone: (prediction: string) => void }) {
  const [t, setT] = useState(initial ?? '');
  return (
    <section className="ae-step" aria-label="Đoán nội dung" data-testid="predict-step">
      <h2 className="ae-step__title">🔮 Đoán trước khi đọc</h2>
      <p className="ae-step__lead">Em đọc tên bài{passageImageSrc(passage) ? ' và nhìn tranh' : ''}. Em đoán bài này nói về điều gì?</p>
      <p className="ae-step__name">{passage.title}</p>
      {passageImageSrc(passage) ? <div className="ae-step__img"><Media src={passageImageSrc(passage)!} alt="" /></div> : null}
      <label className="ae-step__field">
        <span>Em đoán:</span>
        <textarea rows={2} maxLength={300} value={t} onChange={(e) => setT(e.target.value)} placeholder="Ví dụ: Bài nói về…" data-testid="predict-input" />
      </label>
      <div className="ae-step__acts">
        <button type="button" className="ae-gate__go" disabled={t.trim().length < 3} onClick={() => { sfx.tap(); onDone(t.trim()); }} data-testid="predict-done">Đọc bài để xem em đoán đúng không</button>
        <button type="button" className="ae-warm__skip" onClick={() => onDone('')} data-testid="predict-skip">Em chưa đoán được</button>
      </div>
    </section>
  );
}

/* ---------------- sau đoạn N: ý chính ---------------- */
export function MainIdeaCheck({ passageId, block, poem, check, onDone }: {
  passageId: string;
  block: number;
  poem: boolean;
  check: MainIdeaCheckDef;
  onDone: (a: MainIdeaAnswer) => void;
}) {
  const unit = poem ? 'Khổ' : 'Đoạn';
  const options = useMemo(() => (check.right ? shuffleFixed([check.right, ...(check.wrong ?? [])], `${passageId}:${block}`) : []), [check, passageId, block]);
  const [first, setFirst] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [text, setText] = useState('');
  const ok = !!pick && pick === check.right;
  const reveal = !ok && tries >= 2;
  if (!check.right) {
    return (
      <div className="ae-mi" role="group" aria-label={`Ý chính ${unit.toLowerCase()} ${block}`} data-testid="mainidea">
        <p className="ae-mi__q">✍️ {unit} {block} nói về điều gì? Em viết một câu ngắn.</p>
        <textarea rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder={`${unit} ${block} kể / tả…`} data-testid="mainidea-text" />
        <button type="button" className="ae-mi__go" disabled={text.trim().length < 5} onClick={() => { sfx.tap(); onDone({ text: text.trim() }); }} data-testid="mainidea-next">
          Đọc tiếp
        </button>
      </div>
    );
  }
  return (
    <div className="ae-mi" role="group" aria-label={`Ý chính ${unit.toLowerCase()} ${block}`} data-testid="mainidea">
      <p className="ae-mi__q">🎯 {unit} {block} nói về điều gì? Em chọn ý đúng nhất.</p>
      <div className="ae-mi__opts">
        {options.map((o) => (
          <button key={o} type="button" disabled={ok || reveal}
            className={cx('ae-mi__opt', pick === o && (o === check.right ? 'is-ok' : 'is-bad'), reveal && o === check.right && 'is-ok')}
            onClick={() => {
              setPick(o);
              if (first === null) setFirst(o);
              if (o === check.right) sfx.correct(); else { sfx.tryAgain(); setTries((n) => n + 1); }
            }} data-testid="mainidea-opt">{o}</button>
        ))}
      </div>
      <p className="ae-mi__fb" role="status" aria-live="polite">
        {ok ? 'Đúng rồi!' : reveal ? `Ý chính là: “${check.right}”. Em đọc lại ${unit.toLowerCase()} ${block} để thấy nhé.` : pick ? `Chưa đúng — em đọc lại ${unit.toLowerCase()} ${block} rồi chọn lại nhé.` : ''}
      </p>
      {ok || reveal ? (
        <button type="button" className="ae-mi__go" onClick={() => onDone({ pick: first ?? pick ?? undefined })} data-testid="mainidea-next">Đọc tiếp</button>
      ) : null}
    </div>
  );
}

/* ---------------- đọc xong: sơ đồ ý ---------------- */
function StructIntro({ o }: { o: TextOrganizer }) {
  return (
    <div className="ae-org__intro">
      <p>Bài này viết theo kiểu <b>{TEXT_STRUCTURE_LABEL[o.kind]}</b>: {TEXT_STRUCTURE_HINT[o.kind].toLowerCase()}</p>
      <p className="ae-org__signals">Từ báo hiệu: {TEXT_STRUCTURE_SIGNALS[o.kind].map((w) => <span key={w}>{w}</span>)}</p>
    </div>
  );
}

export function OrganizerTask({ passageId, organizer, onDone }: { passageId: string; organizer: TextOrganizer; onDone: (r: OrganizerResult) => void }) {
  return (
    <section className="ae-step ae-org" aria-label="Sơ đồ ý của bài" data-testid="organizer">
      <h2 className="ae-step__title">🗺️ Sơ đồ ý của bài</h2>
      <StructIntro o={organizer} />
      {organizer.kind === 'trinh-tu' ? <SequenceTask seed={passageId} steps={organizer.steps ?? []} onDone={onDone} />
        : organizer.kind === 'so-sanh' ? <CompareTask seed={passageId} sides={organizer.sides ?? ['', '']} traits={organizer.traits ?? []} onDone={onDone} />
          : <CauseTask seed={passageId} pairs={organizer.pairs ?? []} onDone={onDone} />}
    </section>
  );
}

/** Trình tự: chạm thẻ để xếp vào ô 1, 2, 3…; chạm ô để bỏ ra. Kiểm tra → ô sai đỏ, sửa lại. */
function SequenceTask({ seed, steps, onDone }: { seed: string; steps: string[]; onDone: (r: OrganizerResult) => void }) {
  const pool0 = useMemo(() => shuffleFixed(steps.map((_, i) => i), `${seed}:tt`), [steps, seed]);
  const [slots, setSlots] = useState<(number | null)[]>(() => steps.map(() => null));
  const [marks, setMarks] = useState<(boolean | null)[]>(() => steps.map(() => null));
  const [res, setRes] = useState<OrganizerResult | null>(null);
  const placed = new Set(slots.filter((x): x is number => x !== null));
  const allOk = marks.every((m) => m === true);
  const give = !allOk && (res?.tries ?? 0) >= 3;
  const put = (i: number) => {
    const at = slots.indexOf(null);
    if (at < 0) return;
    sfx.tap();
    setSlots((s) => s.map((x, k) => (k === at ? i : x)));
  };
  const take = (k: number) => {
    if (marks[k] === true || allOk || give) return;
    setSlots((s) => s.map((x, j) => (j === k ? null : x)));
    setMarks((m) => m.map((x, j) => (j === k ? null : x)));
  };
  const check = () => {
    const m = slots.map((x, k) => x === k);
    const correct = m.filter(Boolean).length;
    setMarks(m);
    setRes((r) => ({ correct: r ? r.correct : correct, total: steps.length, tries: (r?.tries ?? 0) + 1 }));
    if (correct === steps.length) sfx.correct(); else sfx.tryAgain();
  };
  const fixWrong = () => {
    setSlots((s) => s.map((x, k) => (marks[k] === false ? null : x)));
    setMarks((m) => m.map((x) => (x === false ? null : x)));
  };
  return (
    <>
      <p className="ae-step__lead">Em xếp các việc theo đúng thứ tự trong bài: chạm từng thẻ để đặt vào ô 1, 2, 3…</p>
      <ol className="ae-org__seq">
        {slots.map((x, k) => (
          <li key={k} className={cx('ae-org__slot', marks[k] === true && 'is-ok', marks[k] === false && 'is-bad')}>
            <span className="ae-org__no" aria-hidden="true">{k + 1}</span>
            {x !== null || give ? (
              <button type="button" className="ae-org__card is-placed" onClick={() => take(k)} aria-label={`Ô ${k + 1}: ${steps[give ? k : x!]} — chạm để bỏ ra`} data-testid="org-slot">
                {steps[give ? k : x!]}
              </button>
            ) : <span className="ae-org__empty">Ô {k + 1}</span>}
          </li>
        ))}
      </ol>
      {!allOk && !give ? (
        <div className="ae-org__pool" role="group" aria-label="Các việc">
          {pool0.filter((i) => !placed.has(i)).map((i) => (
            <button key={i} type="button" className="ae-org__card" onClick={() => put(i)} data-testid="org-card">{steps[i]}</button>
          ))}
        </div>
      ) : null}
      <OrgFoot res={res} allOk={allOk} give={give} ready={!slots.includes(null)} hasWrong={marks.includes(false)} onCheck={check} onFix={fixWrong} onDone={() => res && onDone(res)}
        giveText="Thứ tự đúng đã hiện ở trên. Em đọc lại bài để thấy nhé." />
    </>
  );
}

/** So sánh: chạm đặc điểm rồi chạm cột (sự vật A · cả hai · sự vật B). */
function CompareTask({ seed, sides, traits, onDone }: { seed: string; sides: [string, string]; traits: { text: string; side: TraitSide }[]; onDone: (r: OrganizerResult) => void }) {
  const order = useMemo(() => shuffleFixed(traits.map((_, i) => i), `${seed}:ss`), [traits, seed]);
  const [where, setWhere] = useState<(TraitSide | null)[]>(() => traits.map(() => null));
  const [sel, setSel] = useState<number | null>(null);
  const [marks, setMarks] = useState<(boolean | null)[]>(() => traits.map(() => null));
  const [res, setRes] = useState<OrganizerResult | null>(null);
  const allOk = marks.every((m) => m === true);
  const give = !allOk && (res?.tries ?? 0) >= 3;
  const cols: { side: TraitSide; label: string }[] = [{ side: 'a', label: `Chỉ ${sides[0]}` }, { side: 'ca-hai', label: 'Cả hai' }, { side: 'b', label: `Chỉ ${sides[1]}` }];
  const place = (side: TraitSide) => {
    if (sel === null) return;
    sfx.tap();
    setWhere((w) => w.map((x, i) => (i === sel ? side : x)));
    setMarks((m) => m.map((x, i) => (i === sel ? null : x)));
    setSel(null);
  };
  const check = () => {
    const m = where.map((x, i) => x === traits[i]!.side);
    const correct = m.filter(Boolean).length;
    setMarks(m);
    setRes((r) => ({ correct: r ? r.correct : correct, total: traits.length, tries: (r?.tries ?? 0) + 1 }));
    if (correct === traits.length) sfx.correct(); else sfx.tryAgain();
  };
  const fixWrong = () => {
    setWhere((w) => w.map((x, i) => (marks[i] === false ? null : x)));
    setMarks((m) => m.map((x) => (x === false ? null : x)));
  };
  const chip = (i: number) => (
    <button key={i} type="button" aria-pressed={sel === i} disabled={allOk || give || marks[i] === true}
      className={cx('ae-org__card', sel === i && 'is-sel', marks[i] === true && 'is-ok', marks[i] === false && 'is-bad')}
      onClick={() => { sfx.tap(); setSel(sel === i ? null : i); }} data-testid="org-trait">{traits[i]!.text}</button>
  );
  return (
    <>
      <p className="ae-step__lead">So sánh <b>{sides[0]}</b> và <b>{sides[1]}</b>: chạm một đặc điểm, rồi chạm cột đúng.</p>
      <div className="ae-org__pool" role="group" aria-label="Các đặc điểm">{order.filter((i) => where[i] === null).map(chip)}</div>
      <div className="ae-org__cols">
        {cols.map((c) => (
          <div key={c.side} className={cx('ae-org__col', `is-${c.side}`)}>
            <button type="button" className="ae-org__colhead" disabled={sel === null} onClick={() => place(c.side)} data-testid="org-col">{c.label}</button>
            <div className="ae-org__colbody">
              {(give ? traits.map((t, i) => (t.side === c.side ? i : -1)).filter((i) => i >= 0) : order.filter((i) => where[i] === c.side)).map(chip)}
            </div>
          </div>
        ))}
      </div>
      <OrgFoot res={res} allOk={allOk} give={give} ready={!where.includes(null)} hasWrong={marks.includes(false)} onCheck={check} onFix={fixWrong} onDone={() => res && onDone(res)}
        giveText="Các đặc điểm đã về đúng cột. Em đọc lại bài để thấy nhé." />
    </>
  );
}

/** Nguyên nhân – kết quả: chạm nguyên nhân rồi chạm kết quả của nó. */
function CauseTask({ seed, pairs, onDone }: { seed: string; pairs: { cause: string; effect: string }[]; onDone: (r: OrganizerResult) => void }) {
  const order = useMemo(() => shuffleFixed(pairs.map((_, i) => i), `${seed}:nn`), [pairs, seed]);
  const [cause, setCause] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const [missed, setMissed] = useState<Set<number>>(new Set());
  const [bad, setBad] = useState<number | null>(null);
  const finished = done.length === pairs.length;
  const pick = (e: number) => {
    if (cause === null) return;
    if (e === cause) { sfx.correct(); setDone((d) => [...d, cause]); setCause(null); }
    else { sfx.tryAgain(); setMissed((m) => new Set(m).add(cause)); setBad(e); window.setTimeout(() => setBad(null), 600); }
  };
  return (
    <>
      <p className="ae-step__lead">Vì sao? Dẫn tới điều gì? Em chạm một <b>nguyên nhân</b>, rồi chạm <b>kết quả</b> của nó.</p>
      <div className="ae-org__cause">
        <div role="group" aria-label="Nguyên nhân">
          <p className="ae-org__colname">Vì… (nguyên nhân)</p>
          {pairs.map((p, i) => (
            <button key={i} type="button" aria-pressed={cause === i} disabled={done.includes(i)}
              className={cx('ae-org__card', cause === i && 'is-sel', done.includes(i) && `is-c${done.indexOf(i) % 6}`)}
              onClick={() => { sfx.tap(); setCause(cause === i ? null : i); }} data-testid="org-cause">{done.includes(i) ? '✓ ' : ''}{p.cause}</button>
          ))}
        </div>
        <span className="ae-org__arrow" aria-hidden="true">→</span>
        <div role="group" aria-label="Kết quả">
          <p className="ae-org__colname">…nên (kết quả)</p>
          {order.map((i) => (
            <button key={i} type="button" disabled={done.includes(i)}
              className={cx('ae-org__card', bad === i && 'is-bad', done.includes(i) && `is-c${done.indexOf(i) % 6}`)}
              onClick={() => pick(i)} data-testid="org-effect">{pairs[i]!.effect}</button>
          ))}
        </div>
      </div>
      <p className="ae-mi__fb" role="status" aria-live="polite">{finished ? 'Giỏi lắm! Em đã nối đúng hết.' : `Đã nối ${done.length}/${pairs.length}`}</p>
      {finished ? (
        <div className="ae-step__acts">
          <button type="button" className="ae-gate__go" onClick={() => onDone({ correct: pairs.length - missed.size, total: pairs.length, tries: missed.size + 1 })} data-testid="org-done">Tiếp tục</button>
        </div>
      ) : null}
    </>
  );
}

function OrgFoot({ res, allOk, give, ready, hasWrong, onCheck, onFix, onDone, giveText }: {
  res: OrganizerResult | null; allOk: boolean; give: boolean; ready: boolean; hasWrong: boolean;
  onCheck: () => void; onFix: () => void; onDone: () => void; giveText: string;
}) {
  return (
    <>
      <p className="ae-mi__fb" role="status" aria-live="polite">
        {allOk ? 'Giỏi lắm! Sơ đồ đúng hết.' : give ? giveText : res && hasWrong ? 'Có ô chưa đúng (màu đỏ). Em bấm "Sửa ô sai" rồi xếp lại nhé.' : ''}
      </p>
      <div className="ae-step__acts">
        {allOk || give ? <button type="button" className="ae-gate__go" onClick={onDone} data-testid="org-done">Tiếp tục</button>
          : hasWrong ? <button type="button" className="ae-gate__go" onClick={onFix} data-testid="org-fix">Sửa ô sai</button>
            : <button type="button" className="ae-gate__go" disabled={!ready} onClick={onCheck} data-testid="org-check">Kiểm tra</button>}
      </div>
    </>
  );
}

/* ---------------- đọc xong: em đoán đúng không, em tự đặt câu hỏi ---------------- */
const STARTERS = ['Vì sao', 'Điều gì', 'Nếu', 'Em nghĩ', 'Làm thế nào'];
export function AfterStep({ prediction, askPredict, askQuestion, initialQuestion, onDone }: {
  prediction?: string;
  askPredict: boolean;
  askQuestion: boolean;
  initialQuestion?: string;
  onDone: (a: { predictCheck?: PredictCheck; ownQuestion?: string }) => void;
}) {
  const [chk, setChk] = useState<PredictCheck | null>(null);
  const [q, setQ] = useState(initialQuestion ?? '');
  const ta = useRef<HTMLTextAreaElement>(null);
  const needP = askPredict && !!prediction;
  const ready = (!needP || !!chk) && (!askQuestion || q.trim().length >= 8);
  return (
    <section className="ae-step" aria-label="Sau khi đọc" data-testid="after-step">
      <h2 className="ae-step__title">💭 Sau khi đọc</h2>
      {needP ? (
        <div className="ae-after__block" role="group" aria-label="Em đoán có đúng không">
          <p>Lúc trước em đoán: <q>{prediction}</q>. Đọc xong, em thấy:</p>
          <div className="ae-mi__opts">
            {(Object.keys(PREDICT_CHECK_LABEL) as PredictCheck[]).map((k) => (
              <button key={k} type="button" aria-pressed={chk === k} className={cx('ae-mi__opt', chk === k && 'is-sel')} onClick={() => { sfx.tap(); setChk(k); }} data-testid="predict-check">
                {PREDICT_CHECK_LABEL[k]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {askQuestion ? (
        <div className="ae-after__block">
          <label className="ae-step__field">
            <span>❓ Em tự đặt <b>một câu hỏi</b> về bài để hỏi bạn (câu hỏi mà phải đọc bài mới trả lời được):</span>
            <textarea ref={ta} rows={2} maxLength={300} value={q} onChange={(e) => setQ(e.target.value)} data-testid="own-question" />
          </label>
          <div className="ae-after__starters" role="group" aria-label="Gợi ý mở đầu câu hỏi">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => { setQ(`${s} `); ta.current?.focus(); }}>{s}…?</button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="ae-step__acts">
        <button type="button" className="ae-gate__go" disabled={!ready} onClick={() => onDone({ ...(chk ? { predictCheck: chk } : {}), ...(askQuestion ? { ownQuestion: q.trim() } : {}) })} data-testid="after-done">
          Làm câu hỏi
        </button>
      </div>
    </section>
  );
}

/* ---------------- luyện đọc to ---------------- */
export interface FluencyProps {
  grade: Grade;
  history: FluencyRead[];
  onSave: (x: { version: PassageVersion; seconds: number; self?: 1 | 2 | 3; audio?: Blob; peer?: { id: string; rating: PeerRating; note?: string } }) => Promise<unknown>;
  /** Đọc theo cặp / nhóm: các bạn cùng nhóm (bạn nghe em đọc và chấm). */
  partners?: ReadingPartner[];
}

const FACE: Record<1 | 2 | 3, string> = { 3: '😊', 2: '🙂', 1: '😐' };
/** "😊 😊 🙂" — bạn chấm (mỗi điều một mặt). */
export function peerFaces(r: PeerRating): string {
  return PEER_KEYS.map((k) => (r[k] ? FACE[r[k]!] : '·')).join(' ');
}
export const peerTitle = (p: PeerReview): string =>
  PEER_KEYS.filter((k) => p.rating[k]).map((k) => `${PEER_LABEL[k]}: ${PEER_SCALE_LABEL[p.rating[k]!]}`).join(' · ') + (p.note ? ` — “${p.note}”` : '');

/** Bạn cùng nhóm nghe em đọc và chấm (trên máy của em). */
function PeerBox({ partners, who, rating, note, onWho, onRate, onNote }: {
  partners: ReadingPartner[];
  who: string | null;
  rating: PeerRating;
  note: string;
  onWho: (id: string | null) => void;
  onRate: (k: PeerKey, v: 1 | 2 | 3) => void;
  onNote: (t: string) => void;
}) {
  const mate = partners.find((p) => p.id === who);
  return (
    <section className="ae-peer" aria-label="Bạn nghe chấm" data-testid="flu-peer">
      <p className="ae-peer__lead"><b>👂 Bạn nghe chấm</b> — em đưa máy cho bạn đã nghe em đọc nhé.</p>
      <div className="ae-peer__who" role="group" aria-label="Bạn nào nghe em đọc?">
        <span>Bạn nào nghe em đọc?</span>
        {partners.map((p) => (
          <button key={p.id} type="button" aria-pressed={who === p.id} className={cx('ae-mi__opt', who === p.id && 'is-sel')}
            onClick={() => onWho(who === p.id ? null : p.id)} data-testid="flu-peer-who">{p.name}</button>
        ))}
      </div>
      {mate ? (
        <>
          <p className="ae-peer__ask">Bạn <b>{mate.name}</b> chấm giúp: bạn em đọc thế nào?</p>
          {PEER_KEYS.map((k) => (
            <div key={k} className="ae-peer__row" role="group" aria-label={PEER_LABEL[k]}>
              <span className="ae-peer__k">{PEER_LABEL[k]}</span>
              {([3, 2, 1] as const).map((v) => (
                <button key={v} type="button" aria-pressed={rating[k] === v} className={cx('ae-mi__opt', rating[k] === v && 'is-sel')}
                  onClick={() => onRate(k, v)} data-testid={`flu-peer-${k}`}>{FACE[v]} {PEER_SCALE_LABEL[v]}</button>
              ))}
            </div>
          ))}
          <label className="ae-peer__note">
            <span>Lời nhắn cho bạn (khen hoặc góp ý — không bắt buộc)</span>
            <input value={note} maxLength={PEER_NOTE_MAX} onChange={(e) => onNote(e.target.value)} placeholder="Ví dụ: Bạn đọc to, rõ. Chỗ dấu phẩy bạn nghỉ hơi nhé." data-testid="flu-peer-note" />
          </label>
        </>
      ) : null}
    </section>
  );
}

/** Thước tốc độ: chuẩn lớp (dải xanh) + tốc độ của em (kim). */
export function RateGauge({ rate, grade }: { rate: number; grade: Grade }) {
  const [lo, hi] = FLUENCY_NORM[grade];
  const max = Math.round(hi * 1.5);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100).toFixed(1)}%`;
  const lv = fluencyLevel(rate, grade);
  return (
    <div className="ae-gauge" data-testid="rate-gauge">
      <div className="ae-gauge__track" aria-hidden="true">
        <span className="ae-gauge__band" style={{ left: pct(lo), width: `calc(${pct(hi)} - ${pct(lo)})` }} />
        <span className={cx('ae-gauge__needle', `is-${lv}`)} style={{ left: pct(rate) }} />
      </div>
      <p className="ae-gauge__legend">
        <span className={cx('ae-gauge__lv', `is-${lv}`)}>{FLUENCY_LEVEL_LABEL[lv]}</span> · chuẩn lớp {grade}: {lo}–{hi} tiếng/phút
      </p>
    </div>
  );
}

const ago = (iso: string): string => {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? `hôm nay ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : d.toLocaleDateString('vi-VN');
};

export function FluencyPanel({ passage, version, syllables, fluency, onListen, onClose }: {
  passage: Passage;
  version: PassageVersion;
  syllables: number;
  fluency: FluencyProps;
  /** Không có giọng mẫu của thầy/cô → nghe máy đọc (đọc dò theo câu). */
  onListen: () => void;
  onClose: () => void;
}) {
  const rec = useAudioRecorder(600);
  const [problem] = useState(recordProblem);
  const [mode, setMode] = useState<'ready' | 'rec' | 'review' | 'saved'>('ready');
  const [timerOnly, setTimerOnly] = useState(false);
  const [sec, setSec] = useState(0);
  const [self, setSelf] = useState<1 | 2 | 3 | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [savedRate, setSavedRate] = useState<number | null>(null);
  const partners = fluency.partners ?? [];
  const [peerWho, setPeerWho] = useState<string | null>(partners.length === 1 ? partners[0]!.id : null);
  const [peerRating, setPeerRating] = useState<PeerRating>({});
  const [peerNote, setPeerNote] = useState('');
  const [peerSent, setPeerSent] = useState<string | null>(null);
  const t0 = useRef(0);
  const tick = useRef<number | undefined>(undefined);
  const model = useRef<HTMLAudioElement | null>(null);
  const [modelOn, setModelOn] = useState(false);
  const play = useRef<HTMLAudioElement | null>(null);
  const prev = fluency.history[0];

  useEffect(() => () => { window.clearInterval(tick.current); model.current?.pause(); play.current?.pause(); }, []);
  useEffect(() => { if (rec.state === 'done' && mode === 'rec') { setSec(rec.seconds); setMode('review'); } }, [rec.state, rec.seconds, mode]);
  useEffect(() => { if (rec.error && mode === 'rec') setMode('ready'); }, [rec.error, mode]);

  const listen = () => {
    unlockAudio();
    if (passage.modelAudioUrl) {
      if (modelOn) { model.current?.pause(); setModelOn(false); return; }
      const a = new Audio(passage.modelAudioUrl);
      model.current = a;
      a.onended = () => setModelOn(false);
      a.onerror = () => { setModelOn(false); setErr('Chưa mở được giọng đọc mẫu.'); };
      void a.play().then(() => setModelOn(true)).catch(() => setModelOn(false));
    } else onListen();
  };
  const begin = async (onlyTimer: boolean) => {
    setErr('');
    model.current?.pause();
    setModelOn(false);
    setSelf(null);
    setSavedRate(null);
    if (!onlyTimer) {
      const ok = await rec.start();
      if (!ok) return;
      setTimerOnly(false);
      setMode('rec');
      sfx.tap();
      return;
    }
    setTimerOnly(true);
    t0.current = Date.now();
    setSec(0);
    setMode('rec');
    sfx.tap();
    tick.current = window.setInterval(() => setSec(Math.floor((Date.now() - t0.current) / 1000)), 250);
  };
  const finish = () => {
    if (timerOnly) {
      window.clearInterval(tick.current);
      setSec(Math.round(((Date.now() - t0.current) / 1000) * 10) / 10);
      setMode('review');
    } else rec.stop();
    sfx.star();
  };
  const cancel = () => { window.clearInterval(tick.current); rec.reset(); setMode('ready'); };
  const again = () => { play.current?.pause(); rec.reset(); setMode('ready'); setSelf(null); setPeerRating({}); setPeerNote(''); };
  const peerOn = !!peerWho && Object.keys(peerRating).length > 0;
  const send = async () => {
    setSaving(true);
    setErr('');
    try {
      const note = peerNote.replace(/\s+/g, ' ').trim();
      await fluency.onSave({
        version, seconds: sec, ...(self ? { self } : {}), ...(!timerOnly && rec.blob ? { audio: rec.blob } : {}),
        ...(peerOn ? { peer: { id: peerWho!, rating: peerRating, ...(note ? { note } : {}) } } : {}),
      });
      setPeerSent(peerOn ? peerWho : null);
      setSavedRate(fluencyRate(syllables, sec));
      setMode('saved');
      sfx.correct();
    } catch (e) {
      setErr((e as Error)?.message || 'Chưa lưu được. Em thử lại nhé.');
    } finally {
      setSaving(false);
    }
  };
  const listenMine = () => {
    if (!rec.url) return;
    unlockAudio();
    play.current?.pause();
    const a = new Audio(rec.url);
    play.current = a;
    void a.play().catch(() => undefined);
  };
  const live = mode === 'rec' ? (timerOnly ? sec : rec.seconds) : sec;
  const rate = fluencyRate(syllables, sec);
  const tooShort = mode === 'review' && sec < 3;
  // bấm "Em đọc xong" khi chưa đọc hết bài → nhanh quá sức người đọc to; không cho lưu
  const tooFast = mode === 'review' && !tooShort && fluencyTooFast(syllables, sec);

  return (
    <div className={cx('ae-flu', mode === 'rec' && 'is-rec')} role="region" aria-label="Luyện đọc to" data-testid="fluency-panel">
      {mode === 'ready' ? (
        <>
          <p className="ae-flu__lead"><b>🎙 Luyện đọc to</b> — {passage.modelAudioUrl ? 'nghe thầy/cô đọc mẫu' : 'nghe máy đọc mẫu'}, rồi em đọc to cả bài{version !== 'full' ? ` (${PASSAGE_VERSION_LABEL[version].toLowerCase()})` : ''} ({syllables} tiếng). Đọc lặp lại 2–3 lần, em sẽ đọc trôi chảy hơn.</p>
          {partners.length ? (
            <p className="ae-flu__note" data-testid="flu-partners">👥 Đọc theo cặp: em đọc cho bạn <b>{partners.map((p) => p.name).join(', ')}</b> nghe — đọc xong, bạn chấm giúp em, rồi hai bạn đổi vai.</p>
          ) : null}
          <div className="ae-flu__acts">
            <button type="button" className="ae-rd-btn" onClick={listen} data-testid="flu-model">{modelOn ? '■ Dừng nghe mẫu' : passage.modelAudioUrl ? '▶ Nghe thầy/cô đọc mẫu' : '▶ Nghe máy đọc mẫu'}</button>
            {problem ? (
              <button type="button" className="ae-rd-btn is-main" onClick={() => void begin(true)} data-testid="flu-timer">⏱ Bắt đầu đọc (bấm giờ)</button>
            ) : (
              <>
                <button type="button" className="ae-rd-btn is-main" onClick={() => void begin(false)} disabled={rec.state === 'asking'} data-testid="flu-start">
                  {rec.state === 'asking' ? 'Đang mở micro…' : '🎙 Bắt đầu đọc và ghi âm'}
                </button>
                <button type="button" className="ae-flu__link" onClick={() => void begin(true)} data-testid="flu-timer">Không ghi âm, chỉ bấm giờ</button>
              </>
            )}
            <button type="button" className="ae-flu__link" onClick={onClose} data-testid="flu-close">Đóng</button>
          </div>
          {problem ? <p className="ae-flu__note">{problem} Em vẫn bấm giờ để biết tốc độ đọc được.</p> : null}
        </>
      ) : mode === 'rec' ? (
        <div className="ae-flu__live">
          <span className={cx('ae-flu__dot', timerOnly && 'is-timer')} aria-hidden="true" />
          <span aria-live="off" className="ae-flu__time" data-testid="flu-time">{timerOnly ? '⏱ Đang bấm giờ' : 'Đang ghi âm'} · {fmtDuration(live)}</span>
          <button type="button" className="ae-rd-btn is-main" onClick={finish} data-testid="flu-stop">■ Em đọc xong</button>
          <button type="button" className="ae-flu__link" onClick={cancel}>Huỷ</button>
        </div>
      ) : mode === 'review' ? (
        tooShort || tooFast ? (
          <div className="ae-flu__acts" data-testid="flu-too-fast">
            <p className="ae-flu__lead">
              {tooShort ? 'Em đọc nhanh quá (dưới 3 giây)' : `Em bấm "Em đọc xong" sau ${fmtDuration(sec)} — nhanh quá, có thể em chưa đọc hết ${syllables} tiếng của bài`} — em đọc lại cả bài, đọc hết rồi mới bấm nhé.
            </p>
            <button type="button" className="ae-rd-btn is-main" onClick={again}>Đọc lại</button>
          </div>
        ) : (
          <>
            <p className="ae-flu__result" data-testid="flu-result">Em đọc <b>{syllables} tiếng</b> trong <b>{fmtDuration(sec)}</b> → <b className="ae-flu__rate">{rate} tiếng/phút</b></p>
            <RateGauge rate={rate} grade={fluency.grade} />
            <div className="ae-flu__self" role="group" aria-label="Em tự đánh giá">
              <span>Em thấy mình đọc:</span>
              {([3, 2, 1] as const).map((k) => (
                <button key={k} type="button" aria-pressed={self === k} className={cx('ae-mi__opt', self === k && 'is-sel')} onClick={() => setSelf(k)} data-testid="flu-self">
                  {k === 3 ? '😊' : k === 2 ? '🙂' : '😐'} {FLUENCY_SELF_LABEL[k]}
                </button>
              ))}
            </div>
            {partners.length ? (
              <PeerBox partners={partners} who={peerWho} rating={peerRating} note={peerNote} onWho={setPeerWho}
                onRate={(k, v) => setPeerRating((r) => ({ ...r, [k]: v }))} onNote={setPeerNote} />
            ) : null}
            <div className="ae-flu__acts">
              {rec.url && !timerOnly ? <button type="button" className="ae-rd-btn" onClick={listenMine} data-testid="flu-listen">▶ Nghe lại giọng em</button> : null}
              <button type="button" className="ae-rd-btn is-main" disabled={saving} onClick={() => void send()} data-testid="flu-send">
                {saving ? 'Đang gửi…' : timerOnly ? 'Lưu kết quả' : 'Gửi thầy/cô'}
              </button>
              <button type="button" className="ae-flu__link" onClick={again}>Đọc lại</button>
            </div>
            {!timerOnly ? <p className="ae-flu__note">Bản ghi chỉ em và thầy/cô của em nghe được; máy giữ 3 bản ghi mới nhất của bài này.</p> : null}
          </>
        )
      ) : (
        <>
          <p className="ae-flu__result" data-testid="flu-saved">
            ✅ Đã lưu lần đọc: <b>{savedRate} tiếng/phút</b>
            {prev ? <> · lần trước {prev.rate}{savedRate !== null && savedRate > prev.rate ? ` — tiến bộ ${savedRate - prev.rate} tiếng/phút!` : ''}</> : null}
          </p>
          {partners.length ? (
            <p className="ae-flu__swap" data-testid="flu-swap">
              🔁 <b>Đổi vai:</b> {peerSent ? `cảm ơn bạn ${partners.find((p) => p.id === peerSent)?.name ?? ''} đã nghe em đọc! ` : ''}Giờ đến lượt bạn {partners.map((p) => p.name).join(', ')} đọc to trên máy của bạn — em nghe và chấm giúp bạn nhé.
            </p>
          ) : null}
          <div className="ae-flu__acts">
            <button type="button" className="ae-rd-btn is-main" onClick={again} data-testid="flu-again">Đọc thêm lần nữa</button>
            <button type="button" className="ae-flu__link" onClick={onClose}>Đóng</button>
          </div>
        </>
      )}
      {rec.error || err ? <p className="ae-flu__err" role="alert">{rec.error || err}</p> : null}
      {fluency.history.length && mode !== 'rec' ? (
        <ul className="ae-flu__hist" aria-label="Các lần em đã đọc" data-testid="flu-history">
          {fluency.history.slice(0, 4).map((r, i) => (
            <li key={r.id}>
              <span>Lần {fluency.history.length - i} · {ago(r.createdAt)}</span>
              <b>{r.rate} tiếng/phút</b>
              {r.correctRate !== undefined ? <span className="ae-flu__graded">thầy/cô đếm: {r.correctRate} tiếng đúng/phút</span> : null}
              {r.comment ? <span className="ae-flu__graded">“{r.comment}”</span> : null}
              {r.peer ? <span className="ae-flu__graded" title={peerTitle(r.peer)} data-testid="flu-peer-got">👂 bạn {r.peer.name ?? ''} chấm: {peerFaces(r.peer.rating)}{r.peer.note ? ` — “${r.peer.note}”` : ''}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
