/**
 * Soạn bài đọc — Đợt 2 + 3 (docs/DOC_HIEU.md): bài đọc ba mức (bản dễ, bản vừa), luyện đọc to + giọng đọc mẫu,
 * hướng dẫn đọc (đoán nội dung, ý chính sau đoạn, tự đặt câu hỏi), sơ đồ ý (trình tự / so sánh / nguyên nhân – kết quả).
 */
import { useRef, useState } from 'react';
import {
  ORGANIZER_LIMITS, organizerError, passageBlocks, passageWords, TEXT_STRUCTURE_HINT, TEXT_STRUCTURE_LABEL, TEXT_STRUCTURES, type PassageBlock, type PassageGenre,
  type ReadingGuide, type TextOrganizer, type TextStructure, type TraitSide,
} from '@openedu/contracts';
import { useUploadModelAudio, useUploadPassageImage } from '@openedu/data';
import { fmtDuration, recordProblem, useAudioRecorder } from '@openedu/activity-engine/reading';
import { Btn, ErrorNote } from '../../components/common';

const cx = (...a: (string | false | null | undefined)[]): string => a.filter(Boolean).join(' ');

export interface Dot2State {
  simple: string;
  /** Bản vừa (Đợt 3 — SQL 37). */
  mid: string;
  fluency: boolean;
  audio: string;
  audioUrl: string;
  guide: ReadingGuide;
  org?: TextOrganizer;
}

/** Một mục gập / mở của hộp soạn. */
function Section({ title, sub, on, children, testId }: { title: string; sub: string; on: boolean; children: React.ReactNode; testId: string }) {
  return (
    <details className="dh-d2" data-testid={testId} open={on || undefined}>
      <summary><b>{title}</b>{on ? <span className="dh-d2__on">đang dùng</span> : null}<span className="tc-small tc-muted">{sub}</span></summary>
      <div className="dh-d2__body">{children}</div>
    </details>
  );
}

/* ---------------- bài đọc ba mức: bản dễ, bản vừa ---------------- */
function LevelText({ label, hint, genre, body, value, onChange, testId }: {
  label: string; hint: string; genre: PassageGenre; body: string; value: string; onChange: (v: string) => void; testId: 'simple' | 'mid';
}) {
  const full = passageBlocks({ body, genre }).length;
  const n = value.trim() ? passageBlocks({ body: value, genre }).length : 0;
  const unit = genre === 'tho' ? 'khổ' : 'đoạn';
  return (
    <label className="tc-field">
      <span className="tc-field__label">{label}</span>
      <textarea className="tc-input" rows={5} value={value} onChange={(e) => onChange(e.target.value)} maxLength={20000}
        placeholder={`${hint} Giữ đúng ${full} ${unit} như bản đầy đủ (mỗi ${unit === 'khổ' ? 'khổ cách nhau một dòng trống' : 'dòng một đoạn'}).`}
        aria-label={`${label} của bài đọc`} data-testid={`dh-${testId}`} />
      {value.trim() ? (
        <span className={cx('tc-small', n !== full ? 'tc-warn' : 'tc-muted')} data-testid={`dh-${testId}-check`}>
          {label}: {n} {unit}, {passageWords({ body: value })} chữ · bản đầy đủ: {full} {unit}, {passageWords({ body })} chữ.
          {n !== full ? ` Nên giữ đúng ${full} ${unit} để "Câu trả lời ở ${unit} N", ý chính từng ${unit} vẫn đúng với bản này.` : ''}
        </span>
      ) : null}
    </label>
  );
}

export function SimpleField({ genre, body, value, onChange, mid, onMid }: {
  genre: PassageGenre; body: string; value: string; onChange: (v: string) => void; mid: string; onMid: (v: string) => void;
}) {
  return (
    <Section title="Bài đọc nhiều mức — bản dễ, bản vừa" sub="Cùng nội dung, ba mức khó: bản dễ (câu ngắn, từ quen) · bản vừa · bản đầy đủ (bài gốc)." on={!!value.trim() || !!mid.trim()} testId="dh-d2-simple">
      <LevelText label="Bản dễ" hint="Viết lại bài bằng câu ngắn, từ quen." genre={genre} body={body} value={value} onChange={onChange} testId="simple" />
      <LevelText label="Bản vừa" hint="Không bắt buộc: giữ phần lớn câu của bài gốc, thay vài từ khó, tách câu dài." genre={genre} body={body} value={mid} onChange={onMid} testId="mid" />
      <p className="tc-small tc-muted">Học sinh chọn bản để đọc (Bản dễ · Bản vừa · Bản đầy đủ). Cách đọc của bài giao (hoặc hồ sơ em) có thể mở sẵn <b>bản dễ</b> hoặc <b>bản vừa</b> trước; em vẫn chuyển sang bản khác được. Bản vừa cần chạy SQL 37.</p>
    </Section>
  );
}

/* ---------------- ảnh minh hoạ (Đợt 3) ---------------- */
export interface PassageImage { path: string; url: string }
export function ImageField({ value, onChange }: { value: PassageImage; onChange: (v: PassageImage) => void }) {
  const up = useUploadPassageImage();
  const file = useRef<HTMLInputElement>(null);
  const [link, setLink] = useState(value.path.startsWith('https://') ? value.path : '');
  const linkBad = !!link.trim() && !/^https:\/\/\S+$/.test(link.trim());
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return;
    up.mutate(f, { onSuccess: (r) => { setLink(''); onChange(r); } });
  };
  return (
    <Section title="Ảnh minh hoạ" sub="Tranh / ảnh giúp em đoán nội dung trước khi đọc và hiểu bài hơn." on={!!value.url} testId="dh-d2-image">
      {value.url ? (
        <div className="dh-img">
          <img src={value.url} alt="Ảnh minh hoạ bài đọc" className="dh-img__preview" data-testid="dh-image-preview" />
          <Btn size="sm" kind="ghost" icon="trash" onClick={() => { setLink(''); onChange({ path: '', url: '' }); }} data-testid="dh-image-clear">Bỏ ảnh</Btn>
        </div>
      ) : null}
      <div className="tc-row tc-wrap">
        <Btn size="sm" icon="upload" disabled={up.isPending} onClick={() => file.current?.click()} data-testid="dh-image-pick">{up.isPending ? 'Đang tải ảnh…' : value.url ? 'Đổi ảnh' : 'Tải ảnh lên'}</Btn>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} data-testid="dh-image-file" />
        <span className="tc-small tc-muted">hoặc dán link ảnh:</span>
        <input className="tc-input dh-img__link" value={link} placeholder="https://…" onChange={(e) => setLink(e.target.value)}
          onBlur={() => { const t = link.trim(); if (t && !linkBad) onChange({ path: t, url: t }); }} aria-label="Link ảnh minh hoạ" data-testid="dh-image-url" />
      </div>
      {linkBad ? <p className="tc-small tc-warn">Link ảnh phải bắt đầu bằng https://</p> : null}
      <p className="tc-small tc-muted">Ảnh được nén nhỏ (JPEG) trước khi lưu. Chọn ảnh tự chụp / tự vẽ hoặc ảnh được phép dùng. Ảnh tải lên cần chạy SQL 37.</p>
      <ErrorNote error={up.error} />
    </Section>
  );
}

/* ---------------- luyện đọc to + giọng mẫu ---------------- */
export function FluencyField({ on, audioUrl, onToggle, onAudio }: { on: boolean; audioUrl: string; onToggle: (v: boolean) => void; onAudio: (path: string, url: string) => void }) {
  const rec = useAudioRecorder(600);
  const up = useUploadModelAudio();
  const [problem] = useState(recordProblem);
  const file = useRef<HTMLInputElement>(null);
  const send = (b: Blob) => up.mutate(b, { onSuccess: (r) => { onAudio(r.path, r.url); rec.reset(); } });
  return (
    <Section title="Luyện đọc to" sub="Học sinh nghe mẫu, ghi âm đọc cả bài; máy tính tiếng/phút so với chuẩn lớp; thầy/cô nghe và chấm." on={on} testId="dh-d2-fluency">
      <label className="tc-check dh-warmcheck">
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} data-testid="dh-fluency" />
        <span>Bật luyện đọc to cho bài này (nút <b>🎙 Đọc to</b> trên bài đọc của học sinh)</span>
      </label>
      {on ? (
        <div className="dh-d2__audio">
          <p className="tc-small"><b>Giọng đọc mẫu</b> (không bắt buộc — không có thì học sinh nghe máy đọc):</p>
          {audioUrl ? <audio controls src={audioUrl} className="dh-d2__player" data-testid="dh-model-audio" /> : null}
          <div className="tc-row tc-wrap">
            {rec.state === 'rec' ? (
              <>
                <span className="dh-d2__rec" aria-live="off">● Đang ghi · {fmtDuration(rec.seconds)}</span>
                <Btn size="sm" kind="primary" onClick={rec.stop}>Dừng</Btn>
                <Btn size="sm" kind="ghost" onClick={rec.reset}>Huỷ</Btn>
              </>
            ) : rec.state === 'done' && rec.url ? (
              <>
                <audio controls src={rec.url} className="dh-d2__player" />
                <Btn size="sm" kind="primary" disabled={up.isPending} onClick={() => rec.blob && send(rec.blob)}>{up.isPending ? 'Đang tải lên…' : 'Dùng bản ghi này'}</Btn>
                <Btn size="sm" kind="ghost" onClick={rec.reset}>Ghi lại</Btn>
              </>
            ) : (
              <>
                {!problem ? <Btn size="sm" icon="mic" disabled={rec.state === 'asking'} onClick={() => void rec.start()}>{audioUrl ? 'Ghi lại giọng mẫu' : 'Ghi âm giọng mẫu'}</Btn> : null}
                <Btn size="sm" kind="ghost" onClick={() => file.current?.click()}>Tải tệp âm thanh…</Btn>
                <input ref={file} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); e.target.value = ''; }} />
                {audioUrl ? <Btn size="sm" kind="ghost" onClick={() => onAudio('', '')}>Bỏ giọng mẫu</Btn> : null}
              </>
            )}
          </div>
          {problem ? <p className="tc-small tc-muted">{problem} Thầy/cô vẫn tải tệp âm thanh lên được (mp3, m4a, webm, tối đa 10 MB).</p> : null}
          {rec.error ? <p className="tc-small tc-warn">{rec.error}</p> : null}
          <ErrorNote error={up.error} />
        </div>
      ) : null}
    </Section>
  );
}

/* ---------------- hướng dẫn đọc ---------------- */
export function GuideField({ blocks, unit, value, onChange }: { blocks: PassageBlock[]; unit: string; value: ReadingGuide; onChange: (g: ReadingGuide) => void }) {
  const mi = value.mainIdeas ?? {};
  const on = !!value.predict || !!value.ownQuestion || Object.keys(mi).length > 0;
  const setMi = (no: number, v: { right?: string; wrong?: string[] } | null) => {
    const next = { ...mi };
    if (v === null) delete next[String(no)]; else next[String(no)] = v;
    onChange({ ...value, mainIdeas: next });
  };
  return (
    <Section title="Hướng dẫn đọc (chiến lược đọc)" sub="Đoán nội dung trước khi đọc, dừng nêu ý chính sau đoạn, tự đặt câu hỏi sau khi đọc." on={on} testId="dh-d2-guide">
      <label className="tc-check dh-warmcheck">
        <input type="checkbox" checked={!!value.predict} onChange={(e) => onChange({ ...value, predict: e.target.checked })} data-testid="dh-guide-predict" />
        <span>Trước khi đọc: đọc tên bài, đoán nội dung (đọc xong em tự kiểm tra lại)</span>
      </label>
      <label className="tc-check dh-warmcheck">
        <input type="checkbox" checked={!!value.ownQuestion} onChange={(e) => onChange({ ...value, ownQuestion: e.target.checked })} data-testid="dh-guide-question" />
        <span>Sau khi đọc: em tự đặt một câu hỏi về bài (thầy/cô xem ở trang theo dõi bài giao)</span>
      </label>
      <p className="tc-small"><b>Dừng nêu ý chính</b> sau {unit}: có ý đúng → em chọn (ý sai giúp em phân biệt); để trống → em tự viết một câu.</p>
      {blocks.length ? (
        <ol className="dh-d2__stops">
          {blocks.map((b) => {
            const v = mi[String(b.no)];
            return (
              <li key={b.no}>
                <label className="tc-check">
                  <input type="checkbox" checked={!!v} onChange={(e) => setMi(b.no, e.target.checked ? {} : null)} data-testid="dh-stop" />
                  <span>Sau {unit} {b.no}: <span className="tc-muted">{b.lines.join(' ').slice(0, 70)}…</span></span>
                </label>
                {v ? (
                  <div className="dh-d2__mi">
                    <input className="tc-input" value={v.right ?? ''} maxLength={200} placeholder="Ý chính đúng (để trống = em tự viết)" onChange={(e) => setMi(b.no, { ...v, right: e.target.value })}
                      aria-label={`Ý chính đúng của ${unit} ${b.no}`} data-testid="dh-stop-right" />
                    {v.right?.trim() ? (
                      <textarea className="tc-input" rows={2} value={(v.wrong ?? []).join('\n')} placeholder="Ý chưa đúng — mỗi dòng một ý (tối đa 3)"
                        onChange={(e) => setMi(b.no, { ...v, wrong: e.target.value.split('\n').slice(0, 3) })} aria-label={`Ý chưa đúng của ${unit} ${b.no}`} data-testid="dh-stop-wrong" />
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : <p className="tc-small tc-muted">(Nhập nội dung bài đọc trước.)</p>}
    </Section>
  );
}

/* ---------------- sơ đồ ý ---------------- */
const SIDE_LABEL: Record<TraitSide, string> = { a: 'Chỉ A', b: 'Chỉ B', 'ca-hai': 'Cả hai' };

export function OrganizerField({ value, onChange }: { value?: TextOrganizer; onChange: (o?: TextOrganizer) => void }) {
  const kind = value?.kind;
  const bad = value ? organizerError(value) : null;
  const setKind = (k: TextStructure | '') => {
    if (!k) return onChange(undefined);
    if (k === 'trinh-tu') onChange({ kind: k, steps: value?.steps ?? ['', '', ''] });
    else if (k === 'so-sanh') onChange({ kind: k, sides: value?.sides ?? ['', ''], traits: value?.traits ?? [{ text: '', side: 'a' }, { text: '', side: 'b' }, { text: '', side: 'ca-hai' }] });
    else onChange({ kind: k, pairs: value?.pairs ?? [{ cause: '', effect: '' }, { cause: '', effect: '' }] });
  };
  return (
    <Section title="Sơ đồ ý (cấu trúc văn bản)" sub="Đọc xong, học sinh điền sơ đồ: trình tự, so sánh hoặc nguyên nhân – kết quả. Hợp nhất với văn bản thông tin." on={!!value} testId="dh-d2-org">
      <label className="tc-field">
        <span className="tc-field__label">Kiểu bài</span>
        <select className="tc-input" value={kind ?? ''} onChange={(e) => setKind(e.target.value as TextStructure | '')} data-testid="dh-org-kind">
          <option value="">Không dùng sơ đồ ý</option>
          {TEXT_STRUCTURES.map((k) => <option key={k} value={k}>{TEXT_STRUCTURE_LABEL[k]} — {TEXT_STRUCTURE_HINT[k]}</option>)}
        </select>
      </label>
      {value?.kind === 'trinh-tu' ? (
        <label className="tc-field">
          <span className="tc-field__label">Các bước theo đúng thứ tự (mỗi dòng một bước, {ORGANIZER_LIMITS.steps[0]}–{ORGANIZER_LIMITS.steps[1]} bước)</span>
          <textarea className="tc-input" rows={4} value={(value.steps ?? []).join('\n')} onChange={(e) => onChange({ ...value, steps: e.target.value.split('\n').slice(0, 6) })} data-testid="dh-org-steps" />
        </label>
      ) : null}
      {value?.kind === 'so-sanh' ? (
        <>
          <div className="tc-row tc-wrap">
            {[0, 1].map((i) => (
              <input key={i} className="tc-input dh-d2__side" maxLength={40} placeholder={i ? 'Sự vật B (ví dụ: chó)' : 'Sự vật A (ví dụ: mèo)'} value={value.sides?.[i] ?? ''}
                onChange={(e) => { const s = [...(value.sides ?? ['', ''])] as [string, string]; s[i] = e.target.value; onChange({ ...value, sides: s }); }} data-testid="dh-org-side" />
            ))}
          </div>
          {(value.traits ?? []).map((t, i) => (
            <div key={i} className="tc-row tc-wrap dh-d2__row">
              <input className="tc-input" maxLength={160} placeholder="Đặc điểm" value={t.text} onChange={(e) => onChange({ ...value, traits: (value.traits ?? []).map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} data-testid="dh-org-trait" />
              <select className="tc-input dh-d2__sel" value={t.side} onChange={(e) => onChange({ ...value, traits: (value.traits ?? []).map((x, j) => (j === i ? { ...x, side: e.target.value as TraitSide } : x)) })} aria-label="Thuộc về">
                {(Object.keys(SIDE_LABEL) as TraitSide[]).map((k) => <option key={k} value={k}>{k === 'a' ? `Chỉ ${value.sides?.[0] || 'A'}` : k === 'b' ? `Chỉ ${value.sides?.[1] || 'B'}` : 'Cả hai'}</option>)}
              </select>
              <Btn size="sm" kind="ghost" icon="close" aria-label="Bỏ đặc điểm" onClick={() => onChange({ ...value, traits: (value.traits ?? []).filter((_, j) => j !== i) })} />
            </div>
          ))}
          {(value.traits ?? []).length < 8 ? <Btn size="sm" kind="ghost" icon="plus" onClick={() => onChange({ ...value, traits: [...(value.traits ?? []), { text: '', side: 'a' }] })}>Thêm đặc điểm</Btn> : null}
        </>
      ) : null}
      {value?.kind === 'nguyen-nhan' ? (
        <>
          {(value.pairs ?? []).map((p, i) => (
            <div key={i} className="tc-row tc-wrap dh-d2__row">
              <input className="tc-input" maxLength={160} placeholder="Vì… (nguyên nhân)" value={p.cause} onChange={(e) => onChange({ ...value, pairs: (value.pairs ?? []).map((x, j) => (j === i ? { ...x, cause: e.target.value } : x)) })} data-testid="dh-org-cause" />
              <span aria-hidden="true">→</span>
              <input className="tc-input" maxLength={160} placeholder="…nên (kết quả)" value={p.effect} onChange={(e) => onChange({ ...value, pairs: (value.pairs ?? []).map((x, j) => (j === i ? { ...x, effect: e.target.value } : x)) })} data-testid="dh-org-effect" />
              <Btn size="sm" kind="ghost" icon="close" aria-label="Bỏ cặp" onClick={() => onChange({ ...value, pairs: (value.pairs ?? []).filter((_, j) => j !== i) })} />
            </div>
          ))}
          {(value.pairs ?? []).length < 5 ? <Btn size="sm" kind="ghost" icon="plus" onClick={() => onChange({ ...value, pairs: [...(value.pairs ?? []), { cause: '', effect: '' }] })}>Thêm cặp</Btn> : null}
        </>
      ) : null}
      {bad ? <p className="tc-small tc-warn" data-testid="dh-org-error">{bad}</p> : null}
    </Section>
  );
}
