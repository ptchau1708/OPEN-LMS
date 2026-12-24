import { useEffect, useState } from 'react';
import { builtinSubject, SUBJECTS, subjectGradeNote, TT27_TERM_LABEL, type SchoolSettings, type SubjectId, type SubjectOverride, type SubjectOverrides, type Tt27TermId } from '@openedu/contracts';
import { importSampleContent, useCurrentUser, useDataSource, useItems, useSaveSchoolSettings, useSchoolSettings, type ImportProgress, type ImportReport } from '@openedu/data';
import { Btn, ErrorNote, Field, Loading, PageHead, Seg } from '../../components/common';
import '../../styles/admin.css';

/* ======================= Năm học & kì ======================= */
export function AdminSettings() {
  const q = useSchoolSettings();
  const save = useSaveSchoolSettings();
  const [f, setF] = useState<SchoolSettings | null>(null);
  const [ok, setOk] = useState(false);
  useEffect(() => { if (q.data) setF(q.data); }, [q.data]);
  if (!f) return <div className="tc-page"><Loading /></div>;
  const years = (() => { const y = Number(f.schoolYear.slice(0, 4)) || new Date().getFullYear(); return [y - 1, y, y + 1].map((x) => `${x}-${x + 1}`); })();
  return (
    <div className="tc-page ad-page ad-narrow">
      <PageHead title="Năm học & kì đánh giá" sub="Kì đang đánh giá dùng cho báo cáo “TT27 đã chốt” và mặc định khi xuất TT27." />
      <section className="tc-card tc-stack">
        <ErrorNote error={save.error} />
        <Field label="Tên trường (in trên phiếu)"><input className="tc-input" value={f.schoolName} onChange={(e) => { setF({ ...f, schoolName: e.target.value }); setOk(false); }} /></Field>
        <Field label="Năm học"><Seg label="Năm học" value={f.schoolYear} onChange={(v) => { setF({ ...f, schoolYear: v }); setOk(false); }} options={years.map((y) => ({ value: y, label: y }))} /></Field>
        <Field label="Kì đánh giá hiện tại"><Seg label="Kì" value={f.termId} onChange={(v: Tt27TermId) => { setF({ ...f, termId: v }); setOk(false); }} options={(Object.keys(TT27_TERM_LABEL) as Tt27TermId[]).map((t) => ({ value: t, label: TT27_TERM_LABEL[t] }))} /></Field>
        <Field label="Hạn mức AI chấm bài / giáo viên / ngày" help="Số này dùng để so sánh trên trang Báo cáo trường. Muốn đổi mức chặn thật trên máy chủ, xem mục “Hạn mức AI” trong tài liệu dành cho quản trị.">
          <input className="tc-input tc-input--num" type="number" min={0} max={2000} value={f.aiDailyQuota} onChange={(e) => { setF({ ...f, aiDailyQuota: Number(e.target.value) }); setOk(false); }} />
        </Field>
        <div className="tc-row"><Btn kind="primary" disabled={save.isPending} onClick={() => save.mutate({ ...f, subjects: q.data?.subjects ?? f.subjects }, { onSuccess: () => setOk(true) })}>Lưu</Btn>{ok ? <span className="tc-chip tc-chip--ok">Đã lưu</span> : null}</div>
      </section>
      <SubjectSettings />
      <SampleContent />
    </div>
  );
}

/* ======================= Môn học của trường (danh mục mở) ======================= */
export function SubjectSettings() {
  const q = useSchoolSettings();
  const save = useSaveSchoolSettings();
  const [rows, setRows] = useState<SubjectOverrides>({});
  const [ok, setOk] = useState(false);
  useEffect(() => { if (q.data) setRows(q.data.subjects ?? {}); }, [q.data]);
  const ids = Object.keys(SUBJECTS) as SubjectId[];
  const upd = (id: SubjectId, p: SubjectOverride) => { setRows((r) => ({ ...r, [id]: { ...r[id], ...p } })); setOk(false); };
  const reset = (id: SubjectId) => { setRows((r) => { const n = { ...r }; delete n[id]; return n; }); setOk(false); };
  const clean = (): SubjectOverrides => {
    const out: SubjectOverrides = {};
    for (const id of ids) {
      const o = rows[id];
      if (!o) continue;
      const b = builtinSubject(id)!;
      const e: SubjectOverride = {};
      if (o.name?.trim() && o.name.trim() !== b.name) e.name = o.name.trim();
      if (o.short?.trim() && o.short.trim() !== b.short) e.short = o.short.trim();
      if (o.hidden !== undefined && o.hidden !== !!b.retired) e.hidden = o.hidden;
      if (Object.keys(e).length) out[id] = e;
    }
    return out;
  };
  if (!q.data) return null;
  return (
    <section className="tc-card tc-stack" data-testid="subject-settings">
      <header className="tc-card__head"><h2 className="ad-h2">Môn học của trường</h2></header>
      <p className="tc-muted tc-small">Mặc định theo CT GDPT 2018. Quản trị viên đổi được tên hiển thị (vd đổi “Khác” thành “Giáo dục địa phương”), tên ngắn, hoặc ẩn môn trường không dạy — áp dụng cho mọi tài khoản. Câu hỏi, bài giảng cũ của môn bị ẩn vẫn dùng được.</p>
      <div className="tc-tablewrap">
        <table className="tc-table">
          <thead><tr><th>Môn (gốc)</th><th>Lớp</th><th>Tên hiển thị</th><th>Tên ngắn</th><th>Dùng</th><th /></tr></thead>
          <tbody>
            {ids.map((id) => {
              const b = builtinSubject(id)!;
              const o = rows[id] ?? {};
              const hidden = o.hidden ?? !!b.retired;
              return (
                <tr key={id} className={hidden ? 'tc-muted' : undefined}>
                  <td>{b.name}</td>
                  <td className="tc-small">{subjectGradeNote(id)}</td>
                  <td><input className="tc-input tc-input--sm" aria-label={`Tên hiển thị ${b.name}`} maxLength={40} value={o.name ?? b.name} onChange={(e) => upd(id, { name: e.target.value })} /></td>
                  <td><input className="tc-input tc-input--sm" aria-label={`Tên ngắn ${b.name}`} maxLength={12} style={{ width: 90 }} value={o.short ?? b.short} onChange={(e) => upd(id, { short: e.target.value })} /></td>
                  <td><label className="tc-switch"><input type="checkbox" aria-label={`Dùng môn ${b.name}`} checked={!hidden} onChange={(e) => upd(id, { hidden: !e.target.checked })} /></label></td>
                  <td>{rows[id] ? <Btn size="sm" kind="ghost" icon="retry" onClick={() => reset(id)} aria-label={`Khôi phục ${b.name}`}>Gốc</Btn> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ErrorNote error={save.error} />
      <div className="tc-row"><Btn kind="primary" disabled={save.isPending} onClick={() => save.mutate({ ...q.data!, subjects: clean() }, { onSuccess: () => setOk(true) })} data-testid="subject-save">Lưu môn học</Btn>{ok ? <span className="tc-chip tc-chip--ok">Đã lưu — mọi tài khoản thấy ngay khi mở lại trang</span> : null}</div>
    </section>
  );
}

/* ======================= Kho nội dung mẫu ======================= */
export function SampleContent() {
  const ds = useDataSource();
  const me = useCurrentUser().data;
  const items = useItems({});
  const [prog, setProg] = useState<ImportProgress | null>(null);
  const [rep, setRep] = useState<ImportReport | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [ask, setAsk] = useState(false);
  const busy = !!prog && !rep && !err;
  const run = async () => {
    if (!me) return;
    setAsk(false); setRep(null); setErr(null); setProg({ done: 0, total: 1, label: 'Chuẩn bị' });
    try { setRep(await importSampleContent(ds, me.id, setProg)); void items.refetch(); } catch (e) { setErr(e); }
  };
  return (
    <section className="tc-card tc-stack">
      <header className="tc-card__head"><h2 className="ad-h2">Kho nội dung mẫu</h2></header>
      <p className="tc-muted">Nạp khoảng 120 câu hỏi mẫu (Toán, Tiếng Việt, Tự nhiên và Xã hội, Tiếng Anh lớp 1–5, đã gắn mã kĩ năng), 6 bài giảng mẫu và tiêu chí chấm bài viết vào Ngân hàng câu hỏi. Chạy lại không tạo bản trùng. Thầy/cô sửa, xóa hoặc thêm câu của mình sau.</p>
      <p className="tc-small">Ngân hàng hiện có: <strong>{items.isLoading ? '…' : (items.data?.length ?? 0)}{(items.data?.length ?? 0) >= 500 ? '+' : ''}</strong> câu hỏi.</p>
      <ErrorNote error={err} />
      {busy && prog ? (
        <div role="status"><progress max={prog.total} value={prog.done} style={{ width: '100%' }} /><p className="tc-small tc-muted">{prog.label}: {prog.done}/{prog.total}. Đừng đóng trang.</p></div>
      ) : null}
      {rep ? (
        <div className={rep.failed.length ? 'tc-alert tc-alert--error' : 'tc-alert tc-alert--ok'}>
          <span>Đã nạp {rep.items} câu hỏi, {rep.lessons} bài giảng, {rep.rubrics} tiêu chí chấm.{rep.failed.length ? ` ${rep.failed.length} mục lỗi — mục đầu: ${rep.failed[0]!.id}: ${rep.failed[0]!.error}` : ''}</span>
        </div>
      ) : null}
      {ask ? (
        <div className="tc-row tc-wrap"><span>Nạp nội dung mẫu vào dữ liệu của trường?</span><Btn kind="primary" onClick={() => void run()}>Nạp</Btn><Btn onClick={() => setAsk(false)}>Thôi</Btn></div>
      ) : <div className="tc-row"><Btn icon="upload" disabled={busy || ds.mode === 'demo'} onClick={() => setAsk(true)}>{rep ? 'Nạp lại' : 'Nạp nội dung mẫu'}</Btn>{ds.mode === 'demo' ? <span className="tc-muted tc-small">Chế độ demo đã có sẵn nội dung mẫu.</span> : null}</div>}
    </section>
  );
}
