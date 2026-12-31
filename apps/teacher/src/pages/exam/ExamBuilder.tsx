import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { EXAM_LEVEL_LABEL, EXAM_QTYPE_LABEL, EXAM_SORT_LABEL, SUBJECTS, TT27_TERM_LABEL, fitSubjectToGrade, subjectsForGrade, GUARD_OFF, GUARD_ON, type Exam, type ExamEssay, type ExamLevel, type ExamMatrix, type ExamShortfall, type ExamSlot, type ExamSortMode, type ExamVariant, type Grade, type Item, type Profile, type SubjectId, type Tt27TermId } from '@openedu/contracts';
import { ESSAY_MAX, GUARD_NEED_SQL, SWAP_DEFAULT, addToExam, freeExam, itemLine, isFreeExam, spreadPoints, withSlots, essayErrors, essayFromItem, essayMax, guardMissed, itemLevel, useDocHieuService, moveSlot, newEssay, openSlots, orderPaper, paperPoints, skillLabel, swapCandidates, swapSlot, useExam, useExamMatrices, useExamService, useItems, useItemsByIds, useSaveExam, type SwapFilter } from '@openedu/data';
import { useClasses, useFocusGrade } from '../../lib/focusGrade';
import { Btn, DateInput, Dialog, Empty, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import { GuardField } from '../../components/Guard';
import { BankItemPreview, ItemPickerDialog, TypeBadge } from '../../components/items';
import { shorten, toLocalInput } from '../../lib/format';
import { ExamTabs, LevelTag, fmtPoints } from './shared';
import { DuplicateDialog } from './DuplicateDialog';
import { BankPickDialog, QuickPickDialog } from './FreePick';

const HOUR = 3_600_000;
const TERMS: Tt27TermId[] = ['GK1', 'CK1', 'GK2', 'CN'];

function draftFrom(m: ExamMatrix, paper: Exam['paper'], classId: string): Exam {
  const open = new Date(Math.ceil(Date.now() / (15 * 60_000)) * 15 * 60_000);
  return {
    id: '', title: `Kiểm tra ${m.title}`, matrixId: m.id, subject: m.subject, grade: m.grade, ...(m.termId ? { termId: m.termId } : {}),
    classId, durationMin: m.durationMin, openAt: open.toISOString(), closeAt: new Date(open.getTime() + 7 * 24 * HOUR).toISOString(),
    resultsPolicy: 'after-release', releasedAt: null, maxAttempts: 1, onlineVariants: 'AB', fullscreenPrompt: true, guard: GUARD_ON, status: 'draft',
    rows: m.rows.map((r) => ({ id: r.id, label: r.label })), paper,
  };
}

/** Tên bài vẫn là tên máy đặt thì đổi theo môn, lớp; thầy/cô đã sửa thì giữ. */
function retitle(e: Exam, subject: SubjectId, grade: Grade): string {
  const auto = (s: SubjectId, g: Grade) => `Kiểm tra ${SUBJECTS[s]?.name ?? ''} ${g}`;
  return e.title === auto(e.subject, e.grade) ? auto(subject, grade) : e.title;
}

/** Ô chữ cao theo nội dung (3–10 dòng), khỏi phải cuộn mới đọc hết đề. */
const textRows = (v?: string): number => Math.min(10, Math.max(3, (v ?? '').split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / 95)), 0)));

function PointsInput({ no, value, onChange }: { no: number; value: number; onChange: (v: number) => void }) {
  const [raw, setRaw] = useState<string | null>(null);
  const done = () => { const v = Number((raw ?? '').replace(',', '.')); setRaw(null); if (raw !== null && Number.isFinite(v) && v > 0) onChange(Math.max(0.25, Math.min(10, Math.round(v * 4) / 4))); };
  return <label className="tc-row tc-small"><input className="tc-input tc-input--sm tc-input--num" inputMode="decimal" aria-label={`Điểm câu ${no}`} value={raw ?? fmtPoints(value)} onChange={(e) => setRaw(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} /> đ</label>;
}

export default function ExamBuilder({ user }: { user: Profile }) {
  const { examId } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const svc = useExamService();
  const mq = useExamMatrices();
  const eq = useExam(examId);
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  const save = useSaveExam();
  const [exam, setExam] = useState<Exam | null>(null);
  const [shortfalls, setShortfalls] = useState<ExamShortfall[]>([]);
  const [variant, setVariant] = useState<ExamVariant>('A');
  const [busy, setBusy] = useState(false);
  const [bankPick, setBankPick] = useState(false);
  const dh = useDocHieuService();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [swap, setSwap] = useState<ExamSlot | null>(null);
  const [sf, setSf] = useState<SwapFilter>(SWAP_DEFAULT);
  const [preview, setPreview] = useState<Item | null>(null);
  const [dupOpen, setDupOpen] = useState(false);
  const [adding, setAdding] = useState<'bank' | 'quick' | null>(null);
  const focus = useFocusGrade().grade;
  /** Vừa tạo từ tệp: nhắc bước tiếp theo. */
  const fromFile = (useLocation().state as { tuTep?: { cau: number } } | null)?.tuTep;

  const matrixId = exam?.matrixId ?? sp.get('maTran') ?? '';
  const matrix = mq.data?.find((m) => m.id === matrixId) ?? null;

  const generate = async (m: ExamMatrix, base: Exam | null) => {
    setBusy(true);
    try {
      const r = await svc.generate(m);
      setShortfalls(r.shortfalls);
      const cls = (classes.data ?? []).find((c) => c.grade === m.grade) ?? classes.data?.[0];
      const so = base?.setup?.sort;
      setExam(base ? { ...base, paper: so && so !== 'manual' && so !== 'type' ? orderPaper(r.paper, base.rows, so) : r.paper, ...(so === 'manual' || so === 'type' ? { setup: { ...base.setup, sort: 'matrix' } } : {}) } : draftFrom(m, r.paper, cls?.id ?? ''));
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (exam) return;
    if (examId && eq.data) setExam(eq.data);
    else if (!examId && sp.get('tuDo') && classes.data) {
      const cls = classes.data.find((c) => c.grade === focus) ?? classes.data[0];
      setExam(freeExam({ subject: 'toan', grade: cls?.grade ?? focus, classId: cls?.id ?? '', guard: GUARD_ON }));
    } else if (!examId && matrix && classes.data) void generate(matrix, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId, eq.data, matrix, classes.data]);

  const ids = useMemo(() => (exam ? [...exam.paper.A, ...exam.paper.B].map((s) => s.itemId).filter((x): x is string => !!x) : []), [exam]);
  const items = useItemsByIds(ids);
  const map = items.data ?? {};
  const bank = useItems(exam ? { subject: exam.subject, grade: exam.grade } : undefined, { enabled: !!exam && !!swap });
  const swapRow = swap ? matrix?.rows.find((r) => r.id === swap.rowId) : undefined;
  const swapCur = swap?.itemId ? map[swap.itemId] : undefined;
  const cands = useMemo(() => {
    if (!swap || !exam || !bank.data) return null;
    const used = exam.paper[variant].map((x) => x.itemId).filter((x): x is string => !!x);
    return swapCandidates(bank.data, exam, swap, swapRow, swapCur, sf, used);
  }, [swap, exam, bank.data, variant, swapRow, swapCur, sf]);

  if (!exam) {
    if ((examId && eq.isLoading) || mq.isLoading || classes.isLoading || busy) return <div className="tc-page"><Loading label="Đang chọn câu từ ngân hàng…" /></div>;
    if (eq.error) return <div className="tc-page"><ErrorNote error={eq.error} /></div>;
    return <div className="tc-page"><Empty title="Không tìm thấy ma trận hoặc đề">Quay lại <a href="/de-kiem-tra">Đề kiểm tra</a>.</Empty></div>;
  }
  const free = isFreeExam(exam);
  const slots = exam.paper[variant];
  const missing = openSlots(exam.paper).filter((o) => exam.onlineVariants === 'AB' || o.variant === 'A');
  /** Thầy/cô vừa sửa đề: lời nhắc lỗi của lần bấm trước không còn đúng nữa, bỏ đi. */
  const change = (e: Exam) => { setExam(e); setMsg((m) => (m && !m.ok ? null : m)); };
  const set = (p: Partial<Exam>) => change({ ...exam, ...p });
  /** Đề tự chọn câu: sửa danh sách câu (đề B luôn chép theo). */
  const setSlots = (list: ExamSlot[]) => change(withSlots(exam, list));
  const patchSlot = (id: string, p: Partial<ExamSlot>) => setSlots(slots.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const rowLabel = (id: string) => exam.rows.find((r) => r.id === id)?.label ?? id;

  const openSwap = (s: ExamSlot) => {
    setSf({ ...SWAP_DEFAULT, sameRow: !!matrix });
    setSwap(s);
  };
  const sort: ExamSortMode = exam.setup?.sort ?? 'matrix';
  const typeOf = (id: string) => map[id]?.type;
  const setSort = (m: ExamSortMode) => change({ ...exam, setup: { ...exam.setup, sort: m }, paper: orderPaper(exam.paper, exam.rows, m, typeOf) });
  const move = (s: ExamSlot, d: -1 | 1) => { const paper = moveSlot(exam.paper, variant, s.id, d); if (free) setSlots(paper.A); else change({ ...exam, setup: { ...exam.setup, sort: 'manual' }, paper }); };
  const essays = exam.essays ?? [];
  const setEssays = (list: ExamEssay[]) => change({ ...exam, essays: list });
  const putEssay = (i: number, p: Partial<ExamEssay>) => setEssays(essays.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const autoPts = paperPoints(slots);
  const totalPts = Math.round((autoPts + essayMax(essays)) * 100) / 100;
  const pick = (c: Item) => {
    if (!swap) return;
    if (free) { patchSlot(swap.id, { itemId: c.id }); setSwap(null); return; }
    let paper = swapSlot(exam.paper, variant, swap.id, c.id);
    if (sort === 'type') paper = orderPaper(paper, exam.rows, 'type', (id) => (id === c.id ? c.type : typeOf(id)));
    change({ ...exam, paper });
    setSwap(null);
  };
  const doSave = (status: Exam['status']) => {
    if (free && !slots.length && !essays.length) { setMsg({ ok: false, text: 'Đề chưa có câu nào. Thầy/cô bấm “Chọn câu từ ngân hàng” hoặc “Máy chọn nhanh”.' }); return; }
    if (!exam.title.trim()) { setMsg({ ok: false, text: 'Đặt tên bài trước khi lưu.' }); return; }
    if (status === 'published' && missing.length) { setMsg({ ok: false, text: `Còn ${missing.length} ô chưa có câu. Thầy/cô chọn câu (nút “Chọn câu”) hoặc ${free ? 'bỏ câu đó' : 'giảm số câu trong ma trận'}.` }); return; }
    const ee = essayErrors(exam.essays);
    if (status === 'published' && ee.length) { setMsg({ ok: false, text: ee.join(' ') }); return; }
    if (!exam.classId) { setMsg({ ok: false, text: 'Chọn lớp làm bài.' }); return; }
    save.mutate({ ...exam, status }, {
      onSuccess: (saved) => {
        setExam(saved);
        const missed = guardMissed(exam.guard, saved.guard);
        setMsg({ ok: !missed, text: `${status === 'published' ? 'Đã giao đề. Học sinh thấy bài ở mục Hôm nay khi đến giờ mở.' : 'Đã lưu nháp.'}${missed ? ` ${GUARD_NEED_SQL}` : ''}` });
        if (!examId) nav(`/de-kiem-tra/${saved.id}/sua`, { replace: true });
      },
      onError: (e) => setMsg({ ok: false, text: (e as Error).message }),
    });
  };

  return (
    <div className="tc-page ex-page">
      <PageHead title={exam.title || 'Đề mới'} sub={`${matrix ? `Từ ma trận “${matrix.title}” · ` : ''}${slots.filter((s) => s.itemId).length} câu máy chấm (${fmtPoints(autoPts)} đ)${essays.length ? ` + ${essays.length} câu tự luận GV chấm (${fmtPoints(essayMax(essays))} đ)` : ''} · tổng ${fmtPoints(totalPts)} điểm`}
        actions={<>
          {matrix ? <Btn icon="retry" onClick={() => void generate(matrix, exam)} disabled={busy}>Chọn lại cả đề</Btn> : null}
          <Btn onClick={() => doSave('draft')} disabled={save.isPending}>Lưu nháp</Btn>
          {exam.id ? <Btn onClick={() => nav(`/de-kiem-tra/${exam.id}/in`)}>Bản in &amp; Word</Btn> : null}
          {exam.id ? <Btn onClick={() => setDupOpen(true)} data-testid="builder-dup">Giao thêm lớp</Btn> : null}
          <Btn kind="primary" icon="check" onClick={() => doSave('published')} disabled={save.isPending}>{exam.status === 'published' ? 'Lưu thay đổi' : 'Giao cho lớp'}</Btn>
        </>} />
      <ExamTabs exam={exam} />
      {msg ? <div className={`tc-alert ${msg.ok ? 'tc-alert--ok' : 'tc-alert--warn'}`} role="status">{msg.text}</div> : null}
      {fromFile && !msg ? <div className="tc-alert tc-alert--ok" role="status" data-testid="from-file">Đã tạo đề nháp từ tệp{fromFile.cau ? `, ${fromFile.cau} câu máy chấm đã vào ngân hàng riêng của thầy/cô` : ''}. Thầy/cô xem lại thời gian mở, đóng đề rồi bấm “Giao cho lớp”, hoặc mở “Bản in”.</div> : null}
      {shortfalls.length ? (
        <section className="tc-alert tc-alert--warn ex-short" aria-label="Ngân hàng còn thiếu">
          <div><b>Ngân hàng câu hỏi chưa đủ cho ma trận:</b>
            <ul>{shortfalls.map((s) => <li key={`${s.rowId}${s.level}${s.qtype}`}>{s.message}{s.missing > 0 && s.reusedInB ? `; đề B dùng lại ${s.reusedInB} câu` : ''}</li>)}</ul>
            <span className="tc-small">Thêm câu ở Ngân hàng câu hỏi (gắn kĩ năng + độ khó), hoặc chọn tay câu khác cho ô thiếu.</span>
          </div>
        </section>
      ) : null}
      <div className="ex-build">
        <section className="tc-card tc-card--flush">
          <div className="ex-pad tc-row ex-between ex-wrap">
            {free ? (
              <span className="tc-row ex-wrap">
                <Btn size="sm" kind={slots.length ? undefined : 'primary'} icon="plus" onClick={() => setAdding('bank')} data-testid="free-bank">Chọn câu từ ngân hàng</Btn>
                <Btn size="sm" icon="play" onClick={() => setAdding('quick')} data-testid="free-quick">Máy chọn nhanh</Btn>
                <Btn size="sm" disabled={!slots.length || essayMax(essays) >= 10} onClick={() => setSlots(spreadPoints(slots, 10 - essayMax(essays)))} title="Chia lại điểm các câu máy chấm để cả đề đúng 10 điểm" data-testid="free-spread">Chia đủ 10 điểm</Btn>
              </span>
            ) : <Seg label="Đề" value={variant} onChange={setVariant} options={[{ value: 'A', label: 'Đề A' }, { value: 'B', label: 'Đề B' }]} />}
            {free ? null : <label className="tc-row tc-small">Thứ tự câu trong đề
              <select className="tc-input tc-input--sm" value={sort} onChange={(e) => setSort(e.target.value as ExamSortMode)} data-testid="exam-sort">
                {(Object.keys(EXAM_SORT_LABEL) as ExamSortMode[]).map((m) => <option key={m} value={m} disabled={m === 'manual' && sort !== 'manual'}>{EXAM_SORT_LABEL[m]}</option>)}
              </select>
            </label>}
          </div>
          <p className="ex-pad ex-pad--top0 tc-muted tc-small">Trắc nghiệm trước, tự luận sau. Dùng ▲ ▼ để tự đổi chỗ câu. Khi làm trực tuyến, thứ tự câu và đáp án được xáo riêng cho từng em; bản in dùng thứ tự này (hoặc mã đề ở trang Bản in).</p>
          {free && !slots.length ? <Empty icon="puzzle" title="Đề chưa có câu nào">Chọn từng câu trong ngân hàng, hoặc để máy chọn nhanh theo số câu mỗi mức. Câu viết dài thì thêm ở phần tự luận bên dưới.</Empty> : null}
          <ol className="ex-slots">
            {slots.map((s, i) => {
              const it = s.itemId ? map[s.itemId] : undefined;
              return (
                <li key={s.id} className={s.itemId ? '' : 'is-missing'}>
                  <span className="ex-no">{s.no}</span>
                  <div className="ex-slot__body">
                    <div className="tc-row ex-wrap">{free ? (
                      <>
                        <select className="tc-input tc-input--sm" aria-label={`Mức câu ${s.no}`} value={s.level} onChange={(e) => patchSlot(s.id, { level: Number(e.target.value) as ExamLevel })}>{[1, 2, 3].map((l) => <option key={l} value={l}>Mức {l}</option>)}</select>
                        <span className="tc-chip">{EXAM_QTYPE_LABEL[s.qtype]}</span>
                        <PointsInput no={s.no} value={s.points} onChange={(points) => patchSlot(s.id, { points })} />
                      </>
                    ) : <><LevelTag level={s.level} /><span className="tc-chip">{EXAM_QTYPE_LABEL[s.qtype]}</span><span className="tc-small tc-muted">{rowLabel(s.rowId)}</span><span className="tc-small"><b>{fmtPoints(s.points)}</b> đ</span></>}{it ? <TypeBadge type={it.type} /> : null}</div>
                    <p className="ex-slot__q">{it ? shorten(itemLine(it), 160) : s.itemId ? '…' : 'Chưa có câu phù hợp trong ngân hàng.'}</p>
                  </div>
                  <span className="tc-row ex-slot__act">
                    <span className="ex-move">
                      <button type="button" aria-label={`Đưa câu ${s.no} lên`} disabled={i === 0 || slots[i - 1]!.qtype !== s.qtype} onClick={() => move(s, -1)}>▲</button>
                      <button type="button" aria-label={`Đưa câu ${s.no} xuống`} disabled={i === slots.length - 1 || slots[i + 1]!.qtype !== s.qtype} onClick={() => move(s, 1)}>▼</button>
                    </span>
                    {it ? <Btn size="sm" kind="ghost" icon="eye" aria-label="Xem câu" onClick={() => setPreview(it)} /> : null}
                    <Btn size="sm" onClick={() => openSwap(s)} data-testid="exam-swap">{s.itemId ? 'Đổi câu' : 'Chọn câu'}</Btn>
                    {free ? <Btn size="sm" kind="ghost" icon="trash" aria-label={`Bỏ câu ${s.no}`} onClick={() => setSlots(slots.filter((x) => x.id !== s.id))} /> : null}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="ex-pad ex-essays">
            <div className="tc-row ex-between ex-wrap">
              <h2 className="ex-h2">Phần tự luận (thầy/cô chấm) <span className="tc-muted tc-small">— không bắt buộc</span></h2>
              <span className="tc-row">
                <Btn size="sm" icon="book" disabled={essays.length >= ESSAY_MAX} onClick={() => setBankPick(true)} title="Lấy câu “Trả lời viết” có sẵn (ngân hàng / đọc hiểu) làm câu tự luận" data-testid="essay-from-bank">Lấy từ ngân hàng</Btn>
                <Btn size="sm" icon="plus" disabled={essays.length >= ESSAY_MAX} onClick={() => setEssays([...essays, newEssay(essays.length + 1)])} data-testid="essay-add">Thêm câu tự luận</Btn>
              </span>
            </div>
            {!essays.length ? <p className="tc-small tc-muted">Câu viết đoạn văn, trình bày bài giải… Học sinh gõ bài hoặc chụp ảnh / tải PDF; thầy/cô chấm ở trang Kết quả, điểm cộng với phần máy chấm (thang 10, làm tròn theo TT27, thấp nhất 0).</p> : null}
            {essays.map((e, i) => (
              <div key={e.id} className="ex-essay" data-testid="essay-edit">
                <div className="tc-row ex-between"><b>Câu tự luận {i + 1}</b><Btn size="sm" kind="ghost" icon="trash" aria-label={`Xoá câu tự luận ${i + 1}`} onClick={() => setEssays(essays.filter((_, k) => k !== i))} /></div>
                <Field label="Đề bài"><textarea className="tc-input" rows={textRows(e.prompt)} maxLength={4000} value={e.prompt} onChange={(ev) => putEssay(i, { prompt: ev.target.value })} placeholder="Vd: Viết đoạn văn (5–7 câu) tả một người thân trong gia đình em." /></Field>
                <Field label="Hướng dẫn chấm / đáp án (chỉ thầy/cô thấy)"><textarea className="tc-input" rows={textRows(e.guide)} maxLength={4000} value={e.guide ?? ''} onChange={(ev) => putEssay(i, { guide: ev.target.value })} placeholder="Vd: Đủ bố cục 0,5 đ; tả được ngoại hình 0,5 đ; …" /></Field>
                <div className="tc-row ex-wrap ex-essay__opts">
                  <label className="tc-row tc-small">Điểm <input className="tc-input tc-input--sm tc-input--num" inputMode="decimal" value={String(e.points).replace('.', ',')} onChange={(ev) => { const v = Number(ev.target.value.replace(',', '.')); if (Number.isFinite(v)) putEssay(i, { points: v }); }} aria-label={`Điểm câu tự luận ${i + 1}`} /></label>
                  <label className="tc-row tc-small">Dòng kẻ trên bản in <input className="tc-input tc-input--sm tc-input--num" inputMode="numeric" value={e.lines ?? 8} onChange={(ev) => putEssay(i, { lines: Math.max(0, Math.min(40, Number(ev.target.value) || 0)) })} /></label>
                  <label className="tc-switch tc-small"><input type="checkbox" checked={e.allowText} onChange={(ev) => putEssay(i, { allowText: ev.target.checked })} /> HS gõ bài</label>
                  <label className="tc-switch tc-small"><input type="checkbox" checked={e.allowFiles} onChange={(ev) => putEssay(i, { allowFiles: ev.target.checked })} /> HS chụp ảnh / tải PDF</label>
                </div>
              </div>
            ))}
            {essays.length ? <p className={`tc-small ${Math.abs(totalPts - 10) > 1e-9 ? 'ex-warn' : 'tc-muted'}`}>Tổng điểm đề: {fmtPoints(totalPts)}{Math.abs(totalPts - 10) > 1e-9 ? ' — khác 10, máy sẽ quy về thang 10 khi tính điểm.' : '.'}</p> : null}
          </div>
        </section>
        <aside className="tc-card ex-settings">
          <h2 className="ex-h2">Cài đặt bài kiểm tra</h2>
          <Field label="Tên bài"><input className="tc-input" value={exam.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          {free ? (
            <div className="ex-dates">
              <Field label="Môn"><select className="tc-input" value={exam.subject} onChange={(e) => set({ subject: e.target.value as SubjectId, title: retitle(exam, e.target.value as SubjectId, exam.grade) })} data-testid="free-subject">{[...new Set([...subjectsForGrade(exam.grade, { periodic: true }), exam.subject])].map((x) => <option key={x} value={x}>{SUBJECTS[x]?.name ?? x}</option>)}</select></Field>
              <Field label="Khối lớp"><select className="tc-input" value={exam.grade} onChange={(e) => { const g = Number(e.target.value) as Grade; const subject = fitSubjectToGrade(exam.subject, g, { periodic: true }); set({ grade: g, subject, title: retitle(exam, subject, g) }); }} data-testid="free-grade">{([1, 2, 3, 4, 5] as Grade[]).map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select></Field>
              <Field label="Kì kiểm tra"><select className="tc-input" value={exam.termId ?? ''} onChange={(e) => set({ termId: (e.target.value || undefined) as Tt27TermId | undefined })}><option value="">(không gắn kì)</option>{TERMS.map((t) => <option key={t} value={t}>{TT27_TERM_LABEL[t]}</option>)}</select></Field>
            </div>
          ) : null}
          <Field label="Lớp"><select className="tc-input" value={exam.classId} onChange={(e) => set({ classId: e.target.value })}><option value="">Chọn lớp…</option>{(classes.data ?? []).map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}</select></Field>
          <div className="ex-dates">
            <Field label="Mở đề"><DateInput type="datetime-local" className="tc-input" value={toLocalInput(new Date(exam.openAt))} onChange={(e) => e.target.value && set({ openAt: new Date(e.target.value).toISOString() })} /></Field>
            <Field label="Đóng đề"><DateInput type="datetime-local" className="tc-input" value={toLocalInput(new Date(exam.closeAt))} onChange={(e) => e.target.value && set({ closeAt: new Date(e.target.value).toISOString() })} /></Field>
          </div>
          <Field label="Thời gian làm bài (phút)"><input className="tc-input tc-input--num" inputMode="numeric" value={exam.durationMin} onChange={(e) => set({ durationMin: Math.max(5, Math.min(180, Number(e.target.value) || 5)) })} /></Field>
          <Field label="Điểm hiện cho học sinh"><Seg label="Khi nào hiện điểm" value={exam.resultsPolicy} onChange={(v) => set({ resultsPolicy: v })} options={[{ value: 'immediate', label: 'Ngay khi nộp' }, { value: 'after-release', label: 'Khi GV công bố' }]} /></Field>
          {free ? null : <Field label="Làm trực tuyến" help="Đề A/B: máy chia ngẫu nhiên đề cho từng em (bạn ngồi cạnh thường khác đề).">
            <Seg label="Đề trực tuyến" value={exam.onlineVariants} onChange={(v) => set({ onlineVariants: v })} options={[{ value: 'A', label: 'Chỉ đề A' }, { value: 'AB', label: 'Đề A và B' }]} />
          </Field>}
          <Field label="Số lần làm"><Seg label="Số lần làm" value={exam.maxAttempts} onChange={(v) => set({ maxAttempts: v })} options={[{ value: 1, label: '1 lần' }, { value: 2, label: '2 lần' }]} /></Field>
          <GuardField value={exam.guard ?? GUARD_OFF} onChange={(guard) => set({ guard })} collect />
          {exam.guard?.on ? null : <label className="tc-switch"><input type="checkbox" checked={exam.fullscreenPrompt} onChange={(e) => set({ fullscreenPrompt: e.target.checked })} /> Gợi ý bật toàn màn hình khi bắt đầu</label>}
          <p className="tc-small tc-muted">{exam.guard?.on ? 'Máy còn ghi lại (không trừ điểm) khi bài mở ở 2 nơi, trả lời quá nhanh.' : 'Máy ghi nhận lại (không trừ điểm): rời màn hình, thoát toàn màn hình, thử dán chữ, mở bài ở 2 nơi, trả lời quá nhanh.'} Mỗi câu chỉ có đáp án ở máy chủ.</p>
        </aside>
      </div>
      {save.error ? <ErrorNote error={save.error} /> : null}
      <Dialog open={!!swap} onClose={() => setSwap(null)} title={swap ? `Câu ${swap.no} — chọn câu khác trong ngân hàng` : ''} wide>
        {swap ? (
          <div className="ex-swap">
            {swapCur ? <div className="ex-swap__cur"><span className="tc-small tc-muted">Câu đang dùng</span><p>{shorten(itemLine(swapCur), 200)}</p><span className="tc-small tc-muted">{(swapCur.skills ?? []).map(skillLabel).join(' · ')}</span></div> : null}
            <div className="ex-swap__filters" role="group" aria-label="Lọc câu thay thế">
              <label className="tc-switch tc-small"><input type="checkbox" checked={sf.sameLevel} onChange={(e) => setSf({ ...sf, sameLevel: e.target.checked })} /> Cùng mức ({EXAM_LEVEL_LABEL[swap.level]})</label>
              <label className="tc-switch tc-small"><input type="checkbox" checked={sf.sameRow} disabled={!swapRow} onChange={(e) => setSf({ ...sf, sameRow: e.target.checked })} /> Cùng mạch nội dung ({rowLabel(swap.rowId)})</label>
              <label className="tc-switch tc-small"><input type="checkbox" checked={sf.sameSkill} disabled={!swapCur?.skills?.length} onChange={(e) => setSf({ ...sf, sameSkill: e.target.checked })} /> Cùng kĩ năng với câu đang dùng</label>
              <input className="tc-input tc-input--sm" type="search" placeholder="Tìm trong đề bài…" value={sf.q ?? ''} onChange={(e) => setSf({ ...sf, q: e.target.value })} aria-label="Tìm câu" />
            </div>
            <p className="tc-small tc-muted">Luôn cùng môn, cùng lớp, cùng dạng {EXAM_QTYPE_LABEL[swap.qtype]} để giữ cách chấm của ô. {cands ? `${cands.length} câu phù hợp.` : ''}</p>
            {!cands ? <Loading /> : !cands.length ? <Empty title="Không có câu phù hợp">Bỏ bớt điều kiện lọc, hoặc thêm câu vào Ngân hàng (gắn kĩ năng và mức).</Empty> : (
              <ul className="ex-cands" data-testid="swap-cands">
                {cands.slice(0, 60).map((c) => {
                  const lv = itemLevel(c).level;
                  return (
                    <li key={c.id}>
                      <div>
                        <div className="tc-row ex-wrap"><LevelTag level={lv} />{lv !== swap.level ? <span className="tc-chip tc-chip--warn">khác mức ô</span> : null}<TypeBadge type={c.type} /><span className="tc-small tc-muted">{(c.skills ?? []).map(skillLabel).join(' · ')}</span></div>
                        <p>{shorten(itemLine(c), 180)}</p>
                      </div>
                      <span className="tc-row"><Btn size="sm" kind="ghost" icon="eye" aria-label="Xem" onClick={() => setPreview(c)} /><Btn size="sm" kind="primary" onClick={() => pick(c)}>Chọn</Btn></span>
                    </li>
                  );
                })}
              </ul>
            )}
            {cands && cands.length > 60 ? <p className="tc-small tc-muted">Hiện 60 câu đầu — gõ từ khoá để tìm nhanh hơn.</p> : null}
          </div>
        ) : null}
      </Dialog>
      {adding === 'bank' ? <BankPickDialog exam={exam} onClose={() => setAdding(null)} onAdd={(list) => { setAdding(null); change(addToExam(exam, list)); }} /> : null}
      {adding === 'quick' ? <QuickPickDialog exam={exam} onClose={() => setAdding(null)} onAdd={(list) => { setAdding(null); change(addToExam(exam, list)); if (!list.length) setMsg({ ok: false, text: 'Ngân hàng chưa có câu nào hợp các mức đã chọn.' }); }} /> : null}
      {dupOpen ? <DuplicateDialog exam={exam} classes={classes.data ?? []} onClose={() => setDupOpen(false)} onDone={(m) => { setDupOpen(false); setMsg({ ok: true, text: m }); }} /> : null}
      <Dialog open={!!preview} onClose={() => setPreview(null)} title="Xem câu hỏi" wide>{preview ? <BankItemPreview item={preview} /> : null}</Dialog>
      <ItemPickerDialog
        open={bankPick}
        onClose={() => setBankPick(false)}
        grade={exam.grade}
        subject={exam.subject}
        type="OPEN_RESPONSE"
        title="Lấy câu “Trả lời viết” làm câu tự luận"
        onPick={(it) => {
          setBankPick(false);
          void dh.forItems([it.id]).catch(() => []).then((ps) => {
            const title = ps.find((p) => p.itemIds.includes(it.id))?.title;
            setExam((x) => (x ? { ...x, essays: [...(x.essays ?? []), essayFromItem(it, (x.essays?.length ?? 0) + 1, title)].slice(0, ESSAY_MAX) } : x));
          });
        }}
      />
    </div>
  );
}
