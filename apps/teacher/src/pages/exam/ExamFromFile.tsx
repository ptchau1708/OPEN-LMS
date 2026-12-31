/**
 * Tạo đề từ tệp (/de-kiem-tra/tu-tep): chọn tệp → soát từng câu → lưu câu máy chấm vào ngân hàng riêng của mình và mở đề nháp.
 * Xem docs/DE_TU_TEP.md.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { GUARD_ON, SUBJECTS, TT27_TERM_LABEL, passageError, subjectsForGrade, type Exam, type ExamLevel, type Grade, type Item, type Profile, type SubjectId, type Tt27TermId } from '@openedu/contracts';
import { ESSAY_MAX, qpackResolveTopics, useDataSource, useItems, useSaveExam, useSavePassage } from '@openedu/data';
import type { ExamFileQ, ExamFileResult, FileDoc } from '@openedu/data/import';
import { Btn, ConfirmBar, Dialog, DraftNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { DocFiles } from '../../components/DocFiles';
import { ItemStudio, TypeBadge } from '../../components/items';
import { dropDraft, readDraft, writeDraft } from '../../lib/draft';
import { useClasses, useFocusGrade } from '../../lib/focusGrade';
import { downloadBytes, errText, loadImportLib, type ImportLib } from '../itembank/lib';
import { ExamTabs, fmtPoints } from './shared';

/** Bài đọc: `id` có khi đã lưu mà bước sau bị lỗi, bấm lại thì ghi đè chứ không lưu thêm. */
type Reading = ExamFileResult['passages'][number] & { id?: string };
type Work = Pick<ExamFileResult, 'title' | 'meta' | 'questions' | 'notes' | 'hasAnswers'> & { passages: Reading[]; classId: string; demo?: boolean; file: string };
const belongs = (p: Reading, q: ExamFileQ): boolean => p.keys.includes(q.key) || (!!q.whole && p.keys.includes(q.whole.key));
const DRAFT = 'de-tu-tep';
const TERMS: Tt27TermId[] = ['GK1', 'CK1', 'GK2', 'CN'];
const textRows = (v: string, min: number): number => Math.min(12, Math.max(min, v.split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 140)), 0)));
const sum = (l: ExamFileQ[]) => Math.round(l.reduce((a, q) => a + q.points, 0) * 100) / 100;

export default function ExamFromFile({ user }: { user: Profile }) {
  const nav = useNavigate();
  const ds = useDataSource();
  const focus = useFocusGrade().grade;
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const saveExam = useSaveExam();
  const savePassage = useSavePassage();
  const [lib, setLib] = useState<ImportLib | null>(null);
  const [w, setW] = useState<Work | null>(null);
  const [restored, setRestored] = useState(false);
  const [next, setNext] = useState<Work | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [studio, setStudio] = useState<ExamFileQ | null>(null);
  const touched = useRef(false);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { void loadImportLib().then(setLib, (e) => setErr(errText(e))); }, []);
  useEffect(() => { const d = readDraft<Work>(DRAFT); if (d?.questions?.length) { setW(d); setRestored(true); touched.current = true; } }, []);
  useEffect(() => { if (w && touched.current) writeDraft(DRAFT, w); }, [w]);
  const bank = useItems(w ? { subject: w.meta.subject, grade: w.meta.grade } : undefined, { enabled: !!w });

  const onDoc = async (doc: FileDoc | null, file: string) => {
    setErr(null);
    if (!doc) return;
    try {
      // chọn tệp ngay lúc trang vừa mở: phần đọc tệp có thể chưa tải xong, phải đợi chứ không bỏ qua
      const l = await loadImportLib();
      setLib(l);
      const r = l.parseExamDoc(doc, { subject: w?.meta.subject ?? 'toan', grade: w?.meta.grade ?? focus });
      const cls = (classes.data ?? []).find((c) => c.grade === r.meta.grade) ?? (classes.data?.length === 1 ? classes.data[0] : undefined);
      const got: Work = { ...r, classId: w?.classId || (cls?.id ?? ''), file, ...(doc.demo ? { demo: true } : {}) };
      if (w && touched.current) setNext(got); else { setW(got); setRestored(false); }
    } catch (e) { setErr(errText(e)); }
  };
  const edit = (p: Partial<Work>) => { touched.current = true; setW((x) => (x ? { ...x, ...p } : x)); };
  const setMeta = (p: Partial<Work['meta']>) => w && edit({ meta: { ...w.meta, ...p } });
  const setQs = (questions: ExamFileQ[]) => edit({ questions });
  const put = (q: ExamFileQ) => w && setQs(w.questions.map((x) => (x.key === q.key ? q : x)));

  const qs = useMemo(() => w?.questions ?? [], [w?.questions]);
  const auto = qs.filter((q) => q.how === 'may');
  const hand = qs.filter((q) => q.how === 'gv');
  const bad = useMemo(() => (lib ? qs.map((q) => ({ q, why: lib.questionProblem(q) })).filter((x) => x.why) : []), [lib, qs]);
  const stop = !w ? '' : !qs.length ? 'Đề chưa có câu nào.' : bad.length ? `${bad.length} câu chưa xong: ${bad.slice(0, 6).map((x) => `câu ${x.q.no}`).join(', ')}${bad.length > 6 ? '…' : ''}.` : hand.length > ESSAY_MAX ? `Đang có ${hand.length} câu thầy/cô chấm, tối đa ${ESSAY_MAX}.` : !w.title.trim() ? 'Chưa có tên bài.' : !w.classId ? 'Chưa chọn lớp làm bài.' : '';

  /** Lưu câu (dùng lại câu y hệt của chính mình), lưu bài đọc, rồi tạo đề nháp. Lỗi giữa chừng thì bấm lại, câu đã lưu không lưu thêm lần nữa. */
  const create = async () => {
    if (!w || !lib || stop) return;
    setErr(null);
    const now = new Map(qs.map((q) => [q.key, q] as const));
    const read = [...w.passages];
    try {
      const index = lib.buildDupIndex((bank.data ?? []).filter((b) => b.ownerId === user.id));
      const ids = new Map<string, string>();
      let n = 0;
      for (const q of auto) {
        setBusy(`Đang lưu câu ${++n}/${auto.length}…`);
        const it = { ...lib.bankItem(q)!, subject: w.meta.subject, grade: w.meta.grade } as Item;
        const dup = w.passages.some((p) => belongs(p, q)) ? null : lib.findDuplicate(it, index);
        const old = dup ? (await ds.getItems([dup.id]))[0] : undefined;
        if (old && lib.sameContent(old, it)) { ids.set(q.key, old.id); continue; }
        const saved = await ds.saveItem(it);
        ids.set(q.key, saved.id);
        now.set(q.key, { ...q, item: { ...q.item!, id: saved.id } as Item });
      }
      const lead = new Map<string, string>();
      for (const [i, p] of w.passages.entries()) {
        const mine = [...now.values()].filter((q) => belongs(p, q));
        const itemIds = mine.flatMap((q) => ids.get(q.key) ?? []).slice(0, 30);
        const d = p.passage;
        if (!itemIds.length || passageError({ title: d.title || 'Bài đọc', body: d.body, itemIds, topics: [] })) {
          // Không có câu máy chấm nào của bài đọc: đưa bài đọc vào đầu câu tự luận đầu tiên của bài để học sinh vẫn đọc được
          const first = mine.find((q) => q.how === 'gv');
          if (first) lead.set(first.key, `${d.title}\n${d.body}\n\n`);
          continue;
        }
        setBusy('Đang lưu bài đọc…');
        const saved = await savePassage.mutateAsync({ ...(read[i]!.id ? { id: read[i]!.id } : {}), title: d.title.trim() || 'Bài đọc', genre: d.genre, body: d.body, ...(d.author ? { author: d.author } : {}), ...(d.glossary?.length ? { glossary: d.glossary } : {}), subject: w.meta.subject, grade: w.meta.grade, topics: qpackResolveTopics(['Đọc'], w.meta.subject, w.meta.grade).topics, itemIds });
        read[i] = { ...read[i]!, id: saved.id };
      }
      setBusy('Đang tạo đề…');
      const exam: Exam = lib.examFromFile({ title: w.title.trim(), meta: w.meta }, [...now.values()].map((q) => ({ ...q, itemId: ids.get(q.key), essay: { ...q.essay, prompt: `${lead.get(q.key) ?? ''}${q.essay.prompt}`.slice(0, 4000) } })), { classId: w.classId, guard: GUARD_ON });
      const saved = await saveExam.mutateAsync(exam);
      touched.current = false;
      dropDraft(DRAFT);
      void nav(`/de-kiem-tra/${saved.id}/sua`, { state: { tuTep: { cau: auto.length } } });
    } catch (e) {
      edit({ questions: [...now.values()], passages: read });
      setErr(`Chưa tạo xong đề: ${errText(e)} Thầy/cô bấm “Tạo đề” lại, câu đã lưu không bị lưu thêm lần nữa.`);
    } finally { setBusy(null); }
  };
  const showFirstBad = () => { const k = bad[0]?.q.key; const el = k ? list.current?.querySelector<HTMLElement>(`[data-key="${k}"]`) : null; el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true }); };
  const template = async () => { try { const l = await loadImportLib(); downloadBytes(l.buildExamTemplateDocx(), 'Mẫu đề kiểm tra.docx', l.DOCX_MIME); } catch (e) { setErr(errText(e)); } };

  return (
    <div className="tc-page ex-page">
      <PageHead title="Tạo đề từ tệp" sub="Tải đề có sẵn lên, soát lại từng câu, rồi giao cho lớp hoặc in như các đề khác." actions={<Btn icon="download" onClick={() => void template()} data-testid="ef-template">Tải đề mẫu (Word)</Btn>} />
      <ExamTabs />
      {restored && w ? <DraftNote onDrop={() => { dropDraft(DRAFT); touched.current = false; setW(null); setRestored(false); }}>Đang mở lại đề đọc từ “{w.file}” lần trước, chưa tạo xong.</DraftNote> : null}
      <section className="tc-card">
        <DocFiles about="de" hint="Tốt nhất là tệp có cả đề và đáp án. Đáp án ở tệp riêng thì chọn cả hai tệp. Đề chụp nhiều trang thì chọn hết các ảnh." onDoc={(d, n) => void onDoc(d, n)} />
      </section>
      {next ? <ConfirmBar text={`Vừa đọc “${next.file}” (${next.questions.length} câu). Thay các câu đang soát bên dưới?`} confirmLabel="Thay" onCancel={() => setNext(null)} onConfirm={() => { setW(next); touched.current = false; setNext(null); setRestored(false); }} /> : null}
      {err ? <div className="tc-alert tc-alert--warn" role="alert" data-testid="ef-err">{err}</div> : null}
      {w && !lib ? <Loading /> : null}
      {w && lib ? (
        <>
          {w.demo ? <div className="tc-alert tc-alert--info">Bản dùng thử không có AI nên không đọc được ảnh thật. Dưới đây là đề mẫu để thầy/cô xem cách làm.</div> : null}
          <section className="tc-card ef-meta">
            <Field label="Tên bài"><input className="tc-input" value={w.title} onChange={(e) => edit({ title: e.target.value })} maxLength={200} data-testid="ef-title" /></Field>
            <Field label="Môn"><select className="tc-input" value={w.meta.subject} onChange={(e) => setMeta({ subject: e.target.value as SubjectId })} data-testid="ef-subject">{[...new Set([...subjectsForGrade(w.meta.grade, { periodic: true }), w.meta.subject])].map((s) => <option key={s} value={s}>{SUBJECTS[s]?.name ?? s}</option>)}</select></Field>
            <Field label="Khối lớp"><select className="tc-input" value={w.meta.grade} onChange={(e) => setMeta({ grade: Number(e.target.value) as Grade })} data-testid="ef-grade">{([1, 2, 3, 4, 5] as Grade[]).map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select></Field>
            <Field label="Kì kiểm tra"><select className="tc-input" value={w.meta.termId ?? ''} onChange={(e) => setMeta({ termId: (e.target.value || undefined) as Tt27TermId | undefined })}><option value="">(không gắn kì)</option>{TERMS.map((t) => <option key={t} value={t}>{TT27_TERM_LABEL[t]}</option>)}</select></Field>
            <Field label="Lớp làm bài"><select className="tc-input" value={w.classId} onChange={(e) => edit({ classId: e.target.value })} data-testid="ef-class"><option value="">Chọn lớp…</option>{(classes.data ?? []).map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}</select></Field>
            <Field label="Thời gian (phút)"><input className="tc-input tc-input--num" inputMode="numeric" value={w.meta.durationMin} onChange={(e) => setMeta({ durationMin: Math.max(5, Math.min(180, Number(e.target.value) || 5)) })} /></Field>
          </section>
          {w.notes.length ? <section className="tc-alert tc-alert--info ef-notes"><ul className="tc-bullets">{w.notes.map((n) => <li key={n}>{n}</li>)}</ul></section> : null}
          {w.passages.map((p, i) => (
            <section key={p.passage.key} className="tc-card ef-passage" data-testid="ef-passage">
              <div className="tc-row ex-between"><h2 className="ex-h2">Bài đọc của {p.keys.length} câu</h2><Btn size="sm" kind="ghost" icon="trash" onClick={() => edit({ passages: w.passages.filter((_x, k) => k !== i) })}>Bỏ bài đọc</Btn></div>
              <Field label="Tên bài đọc"><input className="tc-input" value={p.passage.title} onChange={(e) => edit({ passages: w.passages.map((x, k) => (k === i ? { ...x, passage: { ...x.passage, title: e.target.value } } : x)) })} /></Field>
              <Field label="Nội dung"><textarea className="tc-input" rows={6} value={p.passage.body} onChange={(e) => edit({ passages: w.passages.map((x, k) => (k === i ? { ...x, passage: { ...x.passage, body: e.target.value } } : x)) })} /></Field>
            </section>
          ))}
          <ol className="ef-list" ref={list}>
            {qs.map((q) => (
              <QuestionCard key={q.key} q={q} lib={lib} problem={bad.find((x) => x.q.key === q.key)?.why ?? ''} onChange={put}
                onRemove={() => setQs(qs.filter((x) => x.key !== q.key))}
                onSplit={() => setQs(qs.flatMap((x) => (x.key === q.key ? lib.splitQuestion(x) : [x])))}
                onJoin={() => setQs(lib.joinQuestion(qs, q))}
                onHow={(how) => put(how === 'may' ? lib.toAuto(q, w.meta) : { ...q, how })}
                onStudio={() => setStudio(q)} />
            ))}
          </ol>
          <div className="ef-bar" data-testid="ef-bar">
            <div>
              <b className={sum(qs) === 10 ? 'ex-ok' : 'tc-warn'}>{fmtPoints(sum(qs))} điểm</b> <span className="tc-small ef-bar__more">{auto.length} câu máy chấm ({fmtPoints(sum(auto))} đ), {hand.length} câu thầy/cô chấm ({fmtPoints(sum(hand))} đ)</span>
              <div className={`tc-small ${stop ? 'tc-warn' : 'tc-muted'}`} role="status">{busy ?? (stop || (sum(qs) === 10 ? 'Câu máy chấm được lưu vào ngân hàng riêng.' : 'Tổng khác 10: máy sẽ quy về thang 10 khi tính điểm.'))} {bad.length && !busy ? <button type="button" className="ex-link" onClick={showFirstBad}>Tới câu đó</button> : null}</div>
            </div>
            <Btn kind="primary" icon="check" disabled={!!stop || !!busy} onClick={() => void create()} data-testid="ef-create">Tạo đề</Btn>
          </div>
        </>
      ) : null}
      {studio?.item ? (
        <Dialog open full title={`Câu ${studio.no}: thêm hình, sửa chi tiết`} onClose={() => setStudio(null)} footer={<><Btn onClick={() => setStudio(null)}>Hủy</Btn><Btn kind="primary" onClick={() => { put(studio); setStudio(null); }} data-testid="ef-studio-ok">Dùng câu này</Btn></>}>
          <ItemStudio item={studio.item} onChange={(item) => setStudio({ ...studio, item })} />
        </Dialog>
      ) : null}
    </div>
  );
}

function QuestionCard({ q, lib, problem, onChange, onRemove, onSplit, onJoin, onHow, onStudio }: { q: ExamFileQ; lib: ImportLib; problem: string; onChange: (q: ExamFileQ) => void; onRemove: () => void; onSplit: () => void; onJoin: () => void; onHow: (h: ExamFileQ['how']) => void; onStudio: () => void }) {
  const pts = (v: string) => { const n = Number(v.replace(',', '.')); if (Number.isFinite(n)) onChange({ ...q, points: Math.max(0, Math.min(10, n)), pointsGiven: true }); };
  const [raw, setRaw] = useState<string | null>(null);
  const essay = (p: Partial<ExamFileQ['essay']>) => onChange({ ...q, essay: { ...q.essay, ...p } });
  return (
    <li className={`tc-card ef-q ${problem ? 'is-bad' : ''}`} data-key={q.key} data-testid="ef-q">
      <div className="ef-q__head">
        <b className="ef-no">Câu {q.no}</b>
        <Seg label={`Cách chấm câu ${q.no}`} value={q.how} onChange={onHow} options={[{ value: 'may', label: 'Máy chấm' }, { value: 'gv', label: 'Thầy/cô chấm' }]} />
        <label className="tc-row tc-small">Điểm <input className="tc-input tc-input--sm tc-input--num" inputMode="decimal" aria-label={`Điểm câu ${q.no}`} value={raw ?? fmtPoints(q.points)} onChange={(e) => { setRaw(e.target.value); pts(e.target.value); }} onBlur={() => { setRaw(null); if (q.points * 4 % 1) onChange({ ...q, points: Math.max(0.25, Math.round(q.points * 4) / 4) }); }} /></label>
        <select className="tc-input tc-input--sm" aria-label={`Mức câu ${q.no}`} value={q.level} onChange={(e) => onChange({ ...q, level: Number(e.target.value) as ExamLevel, levelGiven: true })}>{[1, 2, 3].map((l) => <option key={l} value={l}>Mức {l}</option>)}</select>
        <span className="ef-q__act">
          {q.how === 'may' && q.split && q.split.length > 1 ? <Btn size="sm" kind="ghost" onClick={onSplit} title="Mỗi ý a, b, c thành một câu, chia đều điểm">Tách từng ý</Btn> : null}
          {q.whole ? <Btn size="sm" kind="ghost" onClick={onJoin} title="Gộp các ý lại thành một câu như trong tệp">Gộp lại</Btn> : null}
          {q.how === 'may' ? <Btn size="sm" kind="ghost" icon="image" onClick={onStudio}>Thêm hình, sửa kĩ</Btn> : null}
          <Btn size="sm" kind="ghost" icon="trash" aria-label={`Bỏ câu ${q.no}`} onClick={onRemove} />
        </span>
      </div>
      {problem || q.notes.length ? <p className="tc-small tc-warn ef-why" role="status">{[...new Set([problem, ...q.notes.filter((n) => !(problem && /chưa có đáp án/.test(n)) && !(!problem && /chưa có đáp án/.test(n)))])].filter(Boolean).join(' ')}</p> : null}
      {q.how === 'gv' ? (
        <>
          <Field label="Đề bài"><textarea className="tc-input" rows={textRows(q.essay.prompt, 2)} maxLength={4000} value={q.essay.prompt} onChange={(e) => essay({ prompt: e.target.value })} /></Field>
          <Field label="Hướng dẫn chấm / đáp án (chỉ thầy/cô thấy)"><textarea className="tc-input" rows={textRows(q.essay.guide, 2)} maxLength={4000} value={q.essay.guide} onChange={(e) => essay({ guide: e.target.value })} /></Field>
        </>
      ) : q.item ? <ItemFields item={q.item} no={q.no} lib={lib} onChange={(item) => onChange({ ...q, item })} /> : null}
    </li>
  );
}

/** Sửa nhanh ngay trên trang: đề, lựa chọn, đáp án. Dạng khác thì mở "Thêm hình, sửa kĩ". */
function ItemFields({ item, no, lib, onChange }: { item: Item; no: string; lib: ImportLib; onChange: (it: Item) => void }) {
  const [text, setText] = useState<string | null>(null);
  const prompt = <Field label="Câu hỏi"><textarea className="tc-input" rows={textRows(item.prompt.text, 1)} value={item.prompt.text} onChange={(e) => onChange({ ...item, prompt: { ...item.prompt, text: e.target.value } } as Item)} aria-label={`Câu hỏi ${no}`} /></Field>;
  const pic = item.prompt.image ? <img className="ef-pic" src={item.prompt.image} alt="Hình của câu hỏi" /> : null;
  if (item.type === 'MCQ' || item.type === 'MCQ_MULTIPLE') {
    const multi = item.type === 'MCQ_MULTIPLE';
    const right: string[] = item.type === 'MCQ_MULTIPLE' ? item.key?.correct ?? [] : item.key?.correct ? [item.key.correct] : [];
    const put = (correct: string[], many = multi) => onChange((many ? { ...item, type: 'MCQ_MULTIPLE', key: { correct } } : { ...item, type: 'MCQ', key: { correct: correct[0] ?? '' } }) as Item);
    return (
      <>
        {prompt}{pic}
        <fieldset className="ef-opts"><legend className="tc-small">Bấm chọn đáp án đúng</legend>
          {item.payload.options.map((o, i) => (
            <div key={o.id} className={`ef-opt ${right.includes(o.id) ? 'is-right' : ''}`}>
              <label><input type={multi ? 'checkbox' : 'radio'} name={`ef-${item.id}`} checked={right.includes(o.id)} onChange={(e) => put(multi ? (e.target.checked ? [...right, o.id] : right.filter((x) => x !== o.id)) : [o.id])} aria-label={`Đáp án ${String.fromCharCode(65 + i)} câu ${no}`} /> {String.fromCharCode(65 + i)}.</label>
              {o.image ? <img className="ef-pic ef-pic--s" src={o.image} alt="" /> : null}
              <input className="tc-input tc-input--sm" value={o.text ?? ''} aria-label={`Nội dung ${String.fromCharCode(65 + i)} câu ${no}`} onChange={(e) => onChange({ ...item, payload: { ...item.payload, options: item.payload.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) } } as Item)} />
            </div>
          ))}
          <label className="tc-switch tc-small"><input type="checkbox" checked={multi} onChange={(e) => put(right, e.target.checked)} /> Có nhiều đáp án đúng</label>
        </fieldset>
      </>
    );
  }
  if (item.type === 'FILL_IN_PASSAGE') {
    const v = text ?? lib.fillToText(item);
    return (
      <>
        {prompt}{pic}
        <Field label="Chỗ trống" help="Đáp án đặt trong ngoặc vuông [ ]. Nhiều cách viết đúng thì cách nhau bằng dấu |, ví dụ [0,5 | 1/2]. Học sinh chỉ thấy ô trống."><textarea className="tc-input" rows={textRows(v, 1)} value={v} onChange={(e) => { setText(e.target.value); onChange(lib.textToFill(item, e.target.value)); }} onBlur={() => setText(null)} aria-label={`Chỗ trống câu ${no}`} /></Field>
      </>
    );
  }
  if (item.type === 'SHORT_ANSWER') {
    const v = text ?? (item.key?.accepted ?? []).join(' | ');
    return (
      <>
        {prompt}{pic}
        <div className="ef-short">
          <Field label="Đáp án đúng" help="Nhiều cách viết đúng thì cách nhau bằng dấu |"><input className="tc-input" value={v} onChange={(e) => { setText(e.target.value); const accepted = e.target.value.split('|').map((x) => x.trim()).filter(Boolean); const { inputMode: _m, ...rest } = item.payload; void _m; onChange({ ...item, payload: { ...rest, ...(accepted.length && accepted.every((a) => /^-?\d[\d ]*(?:[.,]\d+)?$/.test(a)) ? { inputMode: 'numeric' } : {}) }, key: { ...item.key, accepted } } as Item); }} onBlur={() => setText(null)} aria-label={`Đáp án câu ${no}`} /></Field>
          <Field label="Đơn vị"><input className="tc-input" value={item.payload.unit ?? ''} onChange={(e) => onChange({ ...item, payload: { ...item.payload, unit: e.target.value || undefined } } as Item)} aria-label={`Đơn vị câu ${no}`} /></Field>
        </div>
      </>
    );
  }
  if (item.type === 'TRUE_FALSE_MULTI') {
    const truth = item.key?.truth ?? {};
    return (
      <>
        {prompt}{pic}
        <ul className="ef-tf">{item.payload.statements.map((s) => (
          <li key={s.id}>
            <input className="tc-input tc-input--sm" value={s.text ?? ''} aria-label={`Nhận định ${s.id} câu ${no}`} onChange={(e) => onChange({ ...item, payload: { ...item.payload, statements: item.payload.statements.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)) } })} />
            {([true, false] as const).map((b) => <label key={String(b)} className={truth[s.id] === b ? 'is-right' : ''}><input type="radio" name={`ef-${item.id}-${s.id}`} checked={truth[s.id] === b} onChange={() => onChange({ ...item, key: { ...item.key, truth: { ...truth, [s.id]: b } } })} /> {b ? 'Đúng' : 'Sai'}</label>)}
          </li>
        ))}</ul>
      </>
    );
  }
  if (item.type === 'MATCHING') {
    const pairs = item.key?.pairs ?? {};
    return (
      <>
        {prompt}{pic}
        <ul className="ef-tf">{item.payload.left.map((l) => (
          <li key={l.id}><span>{l.text}</span><span aria-hidden>→</span>
            <select className="tc-input tc-input--sm" value={pairs[l.id] ?? ''} aria-label={`Nối “${l.text}” với`} onChange={(e) => onChange({ ...item, key: { ...item.key, pairs: { ...pairs, [l.id]: e.target.value } } })}><option value="">Chọn…</option>{item.payload.right.map((r) => <option key={r.id} value={r.id}>{r.text}</option>)}</select>
          </li>
        ))}</ul>
      </>
    );
  }
  return <>{prompt}{pic}<p className="tc-small tc-muted"><TypeBadge type={item.type} /> Muốn sửa thêm thì bấm “Thêm hình, sửa kĩ”.</p></>;
}
