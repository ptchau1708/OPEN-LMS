import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { EXAM_LEVELS, SUBJECTS, fitSubjectToGrade, subjectsForGrade, TT27_TERM_LABEL, cellKey, skillsFor, type ExamLevel, type ExamMatrix, type Grade, type MatrixCell, type SubjectId, type Tt27TermId } from '@openedu/contracts';
import { defaultRows, itemLevel, itemQType, matrixTotals, skillLabel, useDeleteMatrix, useExamMatrices, useItems, useSaveMatrix, validateMatrix } from '@openedu/data';
import { Btn, ConfirmBar, Dialog, DraftNote, ErrorNote, Field, Loading, PageHead } from '../../components/common';
import { ExamTabs, LevelTag, fmtPoints } from './shared';
import { MatrixUploadDialog } from './MatrixUpload';
import { downloadBytes, errText, loadImportLib } from '../itembank/lib';
import { useFocusGrade } from '../../lib/focusGrade';
import { dropDraft, readDraft, writeDraft } from '../../lib/draft';

const GRADES: Grade[] = [1, 2, 3, 4, 5];
const TERMS: Tt27TermId[] = ['GK1', 'CK1', 'GK2', 'CN'];
const POINTS = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3];
const pointList = (p: number) => (POINTS.includes(p) ? POINTS : [...POINTS, p].sort((a, b) => a - b));
const FILE_MSG = 'Đã đưa ma trận từ tệp vào đây, chưa lưu. Thầy/cô xem số câu, điểm và kĩ năng từng hàng rồi bấm Lưu.';

function blank(subject: SubjectId = 'toan', grade: Grade = 4): ExamMatrix {
  return { id: '', title: '', subject, grade, termId: 'CK1', durationMin: 40, rows: defaultRows(subject, grade).slice(0, 4), cells: {} };
}

export default function MatrixEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  /** Ma trận vừa đọc từ tệp ở trang Đề kiểm tra. */
  const fromFile = (useLocation().state as { maTran?: ExamMatrix } | null)?.maTran;
  const mq = useExamMatrices();
  const save = useSaveMatrix();
  const del = useDeleteMatrix();
  const focus = useFocusGrade().grade;
  const [m, setM] = useState<ExamMatrix | null>(null);
  const [skillRow, setSkillRow] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [upload, setUpload] = useState(false);
  const base = useRef<ExamMatrix | null>(null);
  const draftKey = `ma-tran:${id}`;
  useEffect(() => {
    if (m || (id !== 'moi' && !mq.data)) return;
    const first = (id === 'moi' ? undefined : mq.data?.find((x) => x.id === id)) ?? blank('toan', focus);
    base.current = first;
    if (id === 'moi' && fromFile) { setM(fromFile); setMsg(FILE_MSG); void nav('.', { replace: true, state: null }); return; }
    // Phần đang soạn dở trên máy này (ma trận đã lưu: chỉ khi bản lưu vẫn như lúc đó).
    const d = readDraft<{ b: string; v: ExamMatrix }>(draftKey);
    const ok = !!d?.v && (id === 'moi' || d.b === JSON.stringify(first));
    setM(ok ? d.v : first);
    setRestored(ok);
  }, [id, mq.data, m, focus, draftKey, fromFile, nav]);
  useEffect(() => {
    if (!m || !base.current) return;
    const b = JSON.stringify(base.current);
    if (JSON.stringify(m) === b) dropDraft(draftKey); else writeDraft(draftKey, { b, v: m });
  }, [m, draftKey]);
  const bank = useItems(m ? { subject: m.subject, grade: m.grade } : undefined);
  /** Số câu có trong ngân hàng cho từng ô (TN/TL). */
  const avail = useMemo(() => {
    const out: Record<string, { tn: number; tl: number }> = {};
    if (!m) return out;
    for (const it of bank.data ?? []) {
      const q = itemQType(it);
      if (!q) continue;
      const l = itemLevel(it).level;
      for (const r of m.rows) if ((it.skills ?? []).some((s) => r.skills.includes(s))) {
        const k = cellKey(r.id, l);
        out[k] = out[k] ?? { tn: 0, tl: 0 };
        out[k][q]++;
      }
    }
    return out;
  }, [bank.data, m]);

  if (!m) return <div className="tc-page"><Loading /></div>;
  const totals = matrixTotals(m);
  const problems = validateMatrix(m);
  const set = (p: Partial<ExamMatrix>) => setM({ ...m, ...p });
  const setCell = (rowId: string, l: ExamLevel, p: Partial<MatrixCell>) => {
    const k = cellKey(rowId, l);
    const cur = m.cells[k] ?? { tn: 0, tl: 0, points: l === 1 ? 0.5 : 1 };
    set({ cells: { ...m.cells, [k]: { ...cur, ...p } } });
  };
  const num = (v: string, max = 20) => Math.max(0, Math.min(max, Math.round(Number(v.replace(',', '.')) || 0)));
  const pts = (v: string) => Math.max(0, Math.min(10, Math.round((Number(v.replace(',', '.')) || 0) * 4) / 4));
  const changeScope = (subject: SubjectId, grade: Grade) => set({ subject, grade, rows: defaultRows(subject, grade).slice(0, 4), cells: {} });
  const all = defaultRows(m.subject, m.grade);
  const unused = all.filter((r) => !m.rows.some((x) => x.id === r.id));
  const row = m.rows.find((r) => r.id === skillRow);

  const onSave = (then?: 'ra-de') => {
    if (problems.length) { setMsg(problems[0]); return; }
    save.mutate(m, {
      onSuccess: (saved) => { base.current = saved; dropDraft(draftKey); setRestored(false); setM(saved); setMsg('Đã lưu ma trận.'); if (then) nav(`/de-kiem-tra/ra-de?maTran=${encodeURIComponent(saved.id)}`); else if (id === 'moi') nav(`/de-kiem-tra/ma-tran/${saved.id}`, { replace: true }); },
      onError: (e) => setMsg((e as Error).message),
    });
  };

  const onDownload = async () => {
    try {
      const lib = await loadImportLib();
      downloadBytes(lib.buildMatrixXlsx(m), `${lib.matrixFileName(m)}.xlsx`, lib.XLSX_MIME);
    } catch (e) { setMsg(errText(e)); }
  };

  return (
    <div className="tc-page ex-page">
      <PageHead title={m.id ? `Ma trận: ${m.title}` : 'Ma trận mới'} sub="Mỗi ô: số câu trắc nghiệm (TN), tự luận ngắn (TL) và điểm mỗi câu. “có N” = số câu đang có trong ngân hàng cho ô đó (ô tô cam: chưa đủ)."
        actions={<><Btn icon="upload" onClick={() => setUpload(true)} data-testid="mt-upload">Tải lên từ tệp</Btn><Btn icon="download" onClick={() => void onDownload()} disabled={!totals.questions} title="Tệp Excel có ma trận và bản đặc tả" data-testid="mt-download">Tải về Excel</Btn><Btn onClick={() => onSave()} disabled={save.isPending}>Lưu</Btn><Btn kind="primary" icon="play" onClick={() => onSave('ra-de')} disabled={save.isPending}>Lưu và ra đề</Btn></>} />
      <ExamTabs />
      {msg ? <div className={`tc-alert ${msg.startsWith('Đã') ? 'tc-alert--ok' : 'tc-alert--warn'}`} role="status">{msg}</div> : null}
      {restored ? <DraftNote onDrop={() => { setM(base.current); setRestored(false); }}>Đang mở lại ma trận soạn dở lần trước, chưa lưu.</DraftNote> : null}
      <section className="tc-card ex-form">
        <Field label="Tên ma trận"><input className="tc-input" value={m.title} placeholder="Toán 4 – Cuối học kì I" onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Môn"><select className="tc-input" value={m.subject} onChange={(e) => changeScope(e.target.value as SubjectId, m.grade)}>{[...new Set([...subjectsForGrade(m.grade, { periodic: true }), m.subject])].map((s) => <option key={s} value={s}>{SUBJECTS[s]?.name ?? s}</option>)}</select></Field>
        <Field label="Lớp"><select className="tc-input" value={m.grade} onChange={(e) => { const g = Number(e.target.value) as Grade; changeScope(fitSubjectToGrade(m.subject, g, { periodic: true }), g); }}>{GRADES.map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select></Field>
        <Field label="Kì kiểm tra"><select className="tc-input" value={m.termId ?? ''} onChange={(e) => set({ termId: (e.target.value || undefined) as Tt27TermId | undefined })}><option value="">(không gắn kì)</option>{TERMS.map((t) => <option key={t} value={t}>{TT27_TERM_LABEL[t]}</option>)}</select></Field>
        <Field label="Thời gian (phút)"><input className="tc-input tc-input--num" inputMode="numeric" value={m.durationMin} onChange={(e) => set({ durationMin: Math.max(5, Math.min(180, num(e.target.value, 180))) })} /></Field>
      </section>
      <section className="tc-card tc-card--flush">
        <div className="tc-tablewrap">
          <table className="tc-table ex-matrix">
            <thead>
              <tr><th>Mạch kiến thức</th>{EXAM_LEVELS.map((l) => <th key={l} className="ex-c"><LevelTag level={l} /><div className="ex-sub"><span>TN</span><span>TL</span><span>Điểm/câu</span></div></th>)}<th className="ex-c">Tổng</th><th /></tr>
            </thead>
            <tbody>
              {m.rows.map((r) => (
                <tr key={r.id}>
                  <td className="ex-rowname">
                    <input className="tc-input tc-input--sm" value={r.label} aria-label="Tên mạch" onChange={(e) => set({ rows: m.rows.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)) })} />
                    <button type="button" className="ex-link" onClick={() => setSkillRow(r.id)}>{r.skills.length} kĩ năng</button>
                  </td>
                  {EXAM_LEVELS.map((l) => {
                    const c = m.cells[cellKey(r.id, l)];
                    const a = avail[cellKey(r.id, l)] ?? { tn: 0, tl: 0 };
                    const short = (c?.tn ?? 0) > a.tn || (c?.tl ?? 0) > a.tl;
                    return (
                      <td key={l} className={`ex-cell ${short ? 'is-short' : ''}`}>
                        <label><input className="tc-input tc-input--sm" inputMode="numeric" aria-label={`TN mức ${l} ${r.label}`} value={c?.tn ?? 0} onChange={(e) => setCell(r.id, l, { tn: num(e.target.value) })} /><small title={`Ngân hàng có ${a.tn} câu`}>có {a.tn}</small></label>
                        <label><input className="tc-input tc-input--sm" inputMode="numeric" aria-label={`TL mức ${l} ${r.label}`} value={c?.tl ?? 0} onChange={(e) => setCell(r.id, l, { tl: num(e.target.value) })} /><small title={`Ngân hàng có ${a.tl} câu`}>có {a.tl}</small></label>
                        <label><select className="tc-input tc-input--sm" aria-label={`Điểm mỗi câu mức ${l} ${r.label}`} value={c?.points ?? (l === 1 ? 0.5 : 1)} onChange={(e) => setCell(r.id, l, { points: pts(e.target.value) })}>{pointList(c?.points ?? 1).map((p) => <option key={p} value={p}>{fmtPoints(p)}</option>)}</select>{c?.tn && c.tl ? <small>mỗi câu TN</small> : null}</label>
                        {c?.tn && c.tl ? <label className="ex-tlpts">mỗi câu TL <select className="tc-input tc-input--sm" aria-label={`Điểm mỗi câu TL mức ${l} ${r.label}`} value={c.pointsTl ?? c.points} onChange={(e) => setCell(r.id, l, { pointsTl: pts(e.target.value) })}>{pointList(c.pointsTl ?? c.points).map((p) => <option key={p} value={p}>{fmtPoints(p)}</option>)}</select></label> : null}
                      </td>
                    );
                  })}
                  <td className="ex-c ex-nowrap"><b>{totals.byRow[r.id]?.questions ?? 0}</b> câu<br /><span className="tc-muted">{fmtPoints(totals.byRow[r.id]?.points ?? 0)} đ</span></td>
                  <td><Btn size="sm" kind="ghost" icon="trash" aria-label={`Bỏ mạch ${r.label}`} onClick={() => set({ rows: m.rows.filter((x) => x.id !== r.id) })} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>
                  {unused.length ? (
                    <select className="tc-input tc-input--sm" value="" aria-label="Thêm mạch kiến thức" onChange={(e) => { const r = all.find((x) => x.id === e.target.value); if (r) set({ rows: [...m.rows, r] }); }}>
                      <option value="">+ Thêm mạch kiến thức…</option>
                      {unused.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </select>
                  ) : null}
                </td>
                {EXAM_LEVELS.map((l) => <td key={l} className="ex-c"><b>{totals.byLevel[l].questions}</b> câu · {fmtPoints(totals.byLevel[l].points)} đ <span className="tc-muted">({totals.points ? Math.round((totals.byLevel[l].points / totals.points) * 100) : 0}%)</span></td>)}
                <td className="ex-c ex-nowrap"><b className={totals.points === 10 ? 'ex-ok' : 'tc-warn'}>{fmtPoints(totals.points)} điểm</b><br /><span className="tc-muted">{totals.questions} câu</span></td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {totals.points !== 10 && totals.questions ? <p className="tc-warn tc-small ex-pad">Tổng điểm đang là {fmtPoints(totals.points)} — bài KTĐK thường là 10 điểm.</p> : null}
      </section>
      <details className="tc-card ex-help">
        <summary>Mức của câu hỏi được tính thế nào?</summary>
        <p className="tc-small">Mức 1 (nhận biết) ← độ khó “nhận biết”, Mức 2 (kết nối) ← “kết nối”, Mức 3 (vận dụng) ← “vận dụng”. Thầy/cô có thể gắn thẻ <code>muc:1</code>, <code>muc:2</code>, <code>muc:3</code> trong Ngân hàng câu hỏi để đặt mức khác. Câu chưa có độ khó được coi là Mức 1. TN = chọn, nối, sắp xếp, kéo thả…; TL = điền số / từ.</p>
      </details>
      {m.id ? (confirmDel ? <ConfirmBar text="Xóa ma trận này? Các đề đã ra vẫn giữ nguyên." onCancel={() => setConfirmDel(false)} onConfirm={() => del.mutate(m.id, { onSuccess: () => nav('/de-kiem-tra') })} busy={del.isPending} /> : <div><Btn kind="danger" icon="trash" onClick={() => setConfirmDel(true)}>Xóa ma trận</Btn></div>) : null}
      {save.error ? <ErrorNote error={save.error} /> : null}
      {upload ? <MatrixUploadDialog subject={m.subject} grade={m.grade} replacing={totals.questions > 0} onClose={() => setUpload(false)} onUse={(x) => { setUpload(false); setRestored(false); setMsg(FILE_MSG); setM({ ...m, ...x, id: m.id, title: m.title.trim() && m.id ? m.title : x.title }); }} /> : null}
      <Dialog open={!!row} onClose={() => setSkillRow(null)} title={`Kĩ năng của mạch “${row?.label ?? ''}”`} wide footer={<Btn kind="primary" onClick={() => setSkillRow(null)}>Xong</Btn>}>
        {row ? (
          <div className="ex-skills">
            {skillsFor(m.subject, m.grade).map((s) => (
              <label key={s.code} className="tc-switch">
                <input type="checkbox" checked={row.skills.includes(s.code)} onChange={(e) => set({ rows: m.rows.map((x) => (x.id === row.id ? { ...x, skills: e.target.checked ? [...x.skills, s.code] : x.skills.filter((k) => k !== s.code) } : x)) })} />
                <span>{skillLabel(s.code)} <span className="tc-muted tc-small">{s.topic}</span></span>
              </label>
            ))}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
