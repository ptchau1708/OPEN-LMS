/** Quản trị → Cài đặt trường: tên trường, năm học, ngày học kì, hạn mức AI, môn học (docs/QUAN_TRI.md). */
import { useEffect, useState, type FormEvent } from 'react';
import {
  AI_LIMITS, builtinSubject, EXTRA_SUBJECT_COLORS, extraSubjectId, isExtraSubject, SUBJECTS, subjectGradeNote, TT27_TERM_LABEL,
  type AiLimitId, type AiLimits, type SchoolSettings, type SubjectId, type SubjectOverride, type SubjectOverrides, type Tt27TermId,
} from '@openedu/contracts';
import { periodRange, useSaveSchoolSettings, useSchoolSettings } from '@openedu/data';
import { Btn, DateInput, ErrorNote, Field, GroupField, Loading, PageHead, Seg } from '../../components/common';
import { cx } from '../../lib/format';
import { SampleContent } from './NoiDungMau';
import '../../styles/admin.css';

export default function AdminSettings() {
  const q = useSchoolSettings();
  // Lưu xong thì thẻ dựng lại từ bản mới, nên thẻ nào "Đã lưu" phải nhớ ở đây.
  const [done, setDone] = useState('');
  if (!q.data) return <div className="tc-page">{q.error ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : <Loading />}</div>;
  const k = (x: unknown) => JSON.stringify(x ?? null);
  const s = q.data;
  return (
    <div className="tc-page ad-page ad-narrow">
      <PageHead title="Cài đặt trường" sub="Năm học, học kì, hạn mức AI và các môn học của trường. Đổi nhầm thì hoàn tác ở Nhật ký." />
      <YearCard key={`n${k([s.schoolName, s.schoolYear, s.termId, s.terms])}`} s={s} done={done} setDone={setDone} />
      <AiCard key={`a${k(s.aiLimits)}`} s={s} done={done} setDone={setDone} />
      <SubjectSettings key={`m${k(s.subjects)}`} s={s} done={done} setDone={setDone} />
      <SampleContent />
    </div>
  );
}

interface CardProps { s: SchoolSettings; done: string; setDone: (card: string) => void }
function useCardSave(card: string, { done, setDone }: CardProps) {
  const save = useSaveSchoolSettings();
  return {
    pending: save.isPending, error: save.error, ok: done === card,
    touch: () => { if (done) setDone(''); if (save.error) save.reset(); },
    go: (s: SchoolSettings) => { setDone(''); save.mutateAsync(s).then(() => setDone(card), () => undefined); },
  };
}
const Saved = ({ on }: { on: boolean }) => (on ? <span className="tc-chip tc-chip--ok" role="status">Đã lưu</span> : null);

/* ======================= năm học, học kì ======================= */
const dmy = (iso: string) => iso.split('-').reverse().join('/');
function YearCard(p: CardProps) {
  const { s } = p;
  const save = useCardSave('nam-hoc', p);
  const [f, setF] = useState(() => ({ schoolName: s.schoolName, schoolYear: s.schoolYear, termId: s.termId, terms: s.terms ?? {} }));
  const upd = (x: Partial<typeof f>) => { setF((o) => ({ ...o, ...x })); save.touch(); };
  const y = Number(f.schoolYear.slice(0, 4)) || new Date().getFullYear();
  const years = [y - 1, y, y + 1].map((x) => `${x}-${x + 1}`);
  const t = f.terms[f.schoolYear] ?? { hk1: '', hk2: '' };
  const setTerm = (x: Partial<typeof t>) => {
    const n = { ...t, ...x };
    const { [f.schoolYear]: _old, ...rest } = f.terms;
    upd({ terms: n.hk1 || n.hk2 ? { ...rest, [f.schoolYear]: n } : rest });
  };
  const half = !!t.hk1 !== !!t.hk2;
  const wrong = !half && !!t.hk1 && !(t.hk1 >= `${y}-07-01` && t.hk1 <= `${y}-11-30` && t.hk2 >= `${y}-12-01` && t.hk2 <= `${y + 1}-04-30`);
  const problem = half ? 'Chọn đủ ngày của cả hai học kì.' : wrong ? 'Học kì I bắt đầu từ tháng 7 đến tháng 11, học kì II từ tháng 12 đến tháng 4.' : null;
  // Đọc lại bằng đúng hàm mà báo cáo dùng.
  const day = (iso: string, back = 0) => dmy(new Date(Date.parse(iso) + 7 * 3_600_000 - back).toISOString().slice(0, 10));
  const hk = (at: string) => { const r = periodRange('hoc-ki', new Date(`${at}T12:00:00+07:00`), problem ? {} : f.terms); return `${day(r.from)} đến ${day(r.to, 86_400_000)}`; };
  return (
    <section className="tc-card tc-stack" data-testid="cd-nam-hoc">
      <header className="tc-card__head"><h2 className="ad-h2">Trường, năm học</h2></header>
      <Field label="Tên trường (in trên phiếu)"><input className="tc-input" value={f.schoolName} maxLength={120} onChange={(e) => upd({ schoolName: e.target.value })} /></Field>
      <Field label="Năm học"><Seg label="Năm học" value={f.schoolYear} onChange={(v) => upd({ schoolYear: v })} options={years.map((v) => ({ value: v, label: v }))} /></Field>
      <Field label="Kì đánh giá hiện tại" help="Dùng cho báo cáo “TT27 đã chốt” và khi xuất nhận xét.">
        <Seg label="Kì" value={f.termId} onChange={(v: Tt27TermId) => upd({ termId: v })} options={(Object.keys(TT27_TERM_LABEL) as Tt27TermId[]).map((x) => ({ value: x, label: TT27_TERM_LABEL[x] }))} />
      </Field>
      <GroupField label={`Ngày bắt đầu học kì, năm học ${f.schoolYear}`} help="Bảng điểm bài giao và thống kê thi đua theo học kì tính từ các ngày này. Để trống thì học kì I từ 1/9, học kì II từ 16/1.">
        <div className="ad-terms">
          <label><span>Học kì I</span><DateInput className="tc-input" type="date" value={t.hk1} min={`${y}-07-01`} max={`${y}-11-30`} onChange={(e) => setTerm({ hk1: e.target.value })} data-testid="cd-hk1" /></label>
          <label><span>Học kì II</span><DateInput className="tc-input" type="date" value={t.hk2} min={`${y}-12-01`} max={`${y + 1}-04-30`} onChange={(e) => setTerm({ hk2: e.target.value })} data-testid="cd-hk2" /></label>
        </div>
        <p className="tc-small tc-muted" data-testid="cd-hk-doc">Học kì I: {hk(!problem && t.hk1 ? t.hk1 : `${y}-09-15`)}. Học kì II: {hk(!problem && t.hk2 ? t.hk2 : `${y + 1}-03-01`)}.</p>
      </GroupField>
      <ErrorNote error={save.error} />
      <div className="tc-row tc-wrap">
        <Btn kind="primary" disabled={save.pending || !!problem} onClick={() => save.go({ ...s, ...f, schoolName: f.schoolName.trim() })} data-testid="cd-nam-hoc-luu">Lưu</Btn>
        {problem ? <span className="tc-small tc-warn" role="alert">{problem}</span> : null}<Saved on={save.ok} />
      </div>
    </section>
  );
}

/* ======================= hạn mức AI ======================= */
function AiCard(p: CardProps) {
  const { s } = p;
  const save = useCardSave('ai', p);
  const [v, setV] = useState<Partial<Record<AiLimitId, string>>>(() => Object.fromEntries(Object.entries(s.aiLimits ?? {}).map(([k, n]) => [k, String(n)])));
  const bad = AI_LIMITS.some((l) => { const x = v[l.id]; return !!x && !(/^\d{1,4}$/.test(x) && Number(x) <= 2000); });
  const out = () => Object.fromEntries(AI_LIMITS.filter((l) => v[l.id]).map((l) => [l.id, Number(v[l.id])])) as AiLimits;
  return (
    <section className="tc-card tc-stack" data-testid="cd-ai">
      <header className="tc-card__head"><h2 className="ad-h2">Hạn mức AI mỗi ngày</h2></header>
      <p className="tc-muted tc-small">Số lượt tối đa mỗi người được dùng trong một ngày. Để trống thì theo mức có sẵn, ghi 0 để tắt. Có tác dụng ngay sau khi lưu.</p>
      <ul className="ad-limits">
        {AI_LIMITS.map((l) => (
          <li key={l.id}>
            <label htmlFor={`ai-${l.id}`}><b>{l.label}</b><span className="tc-small tc-muted">{l.who}</span></label>
            <input id={`ai-${l.id}`} className="tc-input tc-input--num" inputMode="numeric" maxLength={4} value={v[l.id] ?? ''} placeholder={String(l.base)} onChange={(e) => { setV((o) => ({ ...o, [l.id]: e.target.value.trim() })); save.touch(); }} data-testid={`ai-${l.id}`} />
            <span className="tc-small tc-muted">{v[l.id] === '0' ? 'đang tắt' : 'lượt'}</span>
          </li>
        ))}
      </ul>
      <ErrorNote error={save.error} />
      <div className="tc-row tc-wrap">
        <Btn kind="primary" disabled={save.pending || bad} onClick={() => { const { aiLimits: _old, ...rest } = s; const a = out(); const next = { ...rest, aiDailyQuota: a.grade ?? AI_LIMITS.find((l) => l.id === 'grade')!.base }; save.go(Object.keys(a).length ? { ...next, aiLimits: a } : next); }} data-testid="ai-save">Lưu hạn mức</Btn>
        {bad ? <span className="tc-small tc-warn" role="alert">Mỗi ô ghi số từ 0 đến 2000.</span> : null}<Saved on={save.ok} />
      </div>
    </section>
  );
}

/* ======================= môn học của trường ======================= */
const GRADES = [1, 2, 3, 4, 5];
function GradePick({ value, onChange, label }: { value: number[]; onChange: (g: number[]) => void; label: string }) {
  return (
    <div className="ad-grades" role="group" aria-label={label}>
      {GRADES.map((g) => <button key={g} type="button" className={cx('ad-grade', value.includes(g) && 'is-on')} aria-pressed={value.includes(g)} aria-label={`Lớp ${g}`} onClick={() => onChange(value.includes(g) ? value.filter((x) => x !== g) : [...value, g].sort())}>{g}</button>)}
    </div>
  );
}
function ColorPick({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <select className="tc-input tc-input--sm" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {EXTRA_SUBJECT_COLORS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
    </select>
  );
}
const colorOf = (id?: string) => (EXTRA_SUBJECT_COLORS.find((c) => c.id === id) ?? EXTRA_SUBJECT_COLORS[0]!);

function SubjectSettings(p: CardProps) {
  const { s } = p;
  const save = useCardSave('mon', p);
  const [rows, setRows] = useState<SubjectOverrides>(s.subjects ?? {});
  const [adding, setAdding] = useState(false);
  const builtin = (Object.keys(SUBJECTS) as SubjectId[]).filter((id) => !isExtraSubject(id));
  const extra = (Object.keys(rows) as SubjectId[]).filter(isExtraSubject);
  const upd = (id: SubjectId, x: SubjectOverride) => { setRows((r) => ({ ...r, [id]: { ...r[id], ...x } })); save.touch(); };
  const drop = (id: SubjectId) => { setRows((r) => { const n = { ...r }; delete n[id]; return n; }); save.touch(); };
  const clean = (): SubjectOverrides => {
    const out: SubjectOverrides = {};
    for (const id of builtin) {
      const o = rows[id];
      if (!o) continue;
      const b = builtinSubject(id)!;
      const e: SubjectOverride = {};
      if (o.name?.trim() && o.name.trim() !== b.name) e.name = o.name.trim();
      if (o.short?.trim() && o.short.trim() !== b.short) e.short = o.short.trim();
      if (o.hidden !== undefined && o.hidden !== !!b.retired) e.hidden = o.hidden;
      if (Object.keys(e).length) out[id] = e;
    }
    for (const id of extra) { const o = rows[id]!; out[id] = { name: o.name!.trim(), short: o.short?.trim() || o.name!.trim().slice(0, 12), grades: o.grades ?? [], color: colorOf(o.color).id, ...(o.hidden ? { hidden: true } : {}) }; }
    return out;
  };
  const problem = extra.some((id) => !rows[id]?.name?.trim()) ? 'Có môn chưa đặt tên.' : extra.some((id) => !rows[id]?.grades?.length) ? 'Chọn lớp học cho từng môn thêm.' : null;
  const put = (o: Required<Pick<SubjectOverride, 'name' | 'short' | 'grades' | 'color'>>) => {
    const id = extraSubjectId(o.name, (x) => x in rows);
    setRows((r) => ({ ...r, [id]: o })); setAdding(false); save.touch();
  };
  return (
    <section className="tc-card tc-stack" data-testid="subject-settings">
      <header className="tc-card__head"><h2 className="ad-h2">Môn học của trường</h2></header>
      <p className="tc-muted tc-small">Các môn gốc theo CT GDPT 2018: đổi tên hoặc ẩn môn trường không dạy. Thêm được môn riêng của trường, vd Giáo dục địa phương, Kĩ năng sống. Dùng chung cho giáo viên và học sinh; ẩn môn không xoá câu hỏi, bài học đã có.</p>
      {extra.length ? (
        <ul className="ad-extra" aria-label="Môn trường tự thêm">
          {extra.map((id) => {
            const o = rows[id]!;
            const n = o.name || 'môn này';
            return (
              <li key={id} className={cx(o.hidden && 'is-off')} data-testid={`mon-${id}`}>
                <span className="ad-dot" style={{ background: `var(${colorOf(o.color).colorVar})` }} aria-hidden="true" />
                <input className="tc-input tc-input--sm ad-extra__name" aria-label={`Tên môn ${n}`} maxLength={40} value={o.name ?? ''} onChange={(e) => upd(id, { name: e.target.value })} />
                <input className="tc-input tc-input--sm ad-extra__short" aria-label={`Tên ngắn ${n}`} maxLength={12} value={o.short ?? ''} placeholder="Tên ngắn" onChange={(e) => upd(id, { short: e.target.value })} />
                <GradePick label={`Lớp học môn ${n}`} value={o.grades ?? []} onChange={(grades) => upd(id, { grades })} />
                <ColorPick label={`Màu môn ${n}`} value={colorOf(o.color).id} onChange={(color) => upd(id, { color })} />
                <label className="tc-check"><input type="checkbox" checked={!o.hidden} onChange={(e) => upd(id, { hidden: !e.target.checked })} /> <span>Dùng</span></label>
                <Btn size="sm" kind="ghost" icon="trash" aria-label={`Xoá môn ${n}`} title="Xoá được khi môn chưa có câu hỏi, bài học nào" onClick={() => drop(id)} />
              </li>
            );
          })}
        </ul>
      ) : null}
      {adding ? <NewSubject onAdd={put} onClose={() => setAdding(false)} /> : <div className="tc-row"><Btn icon="plus" onClick={() => setAdding(true)} data-testid="mon-them">Thêm môn của trường</Btn></div>}
      <div className="tc-tablewrap">
        <table className="tc-table">
          <thead><tr><th>Môn (gốc)</th><th>Lớp</th><th>Tên hiển thị</th><th>Tên ngắn</th><th>Dùng</th><th /></tr></thead>
          <tbody>
            {builtin.map((id) => {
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
                  <td>{rows[id] ? <Btn size="sm" kind="ghost" icon="retry" onClick={() => drop(id)} aria-label={`Khôi phục ${b.name}`}>Gốc</Btn> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ErrorNote error={save.error} />
      <div className="tc-row tc-wrap">
        <Btn kind="primary" disabled={save.pending || !!problem} onClick={() => { const { subjects: _old, ...rest } = s; const m = clean(); save.go(Object.keys(m).length ? { ...rest, subjects: m } : rest); }} data-testid="subject-save">Lưu môn học</Btn>
        {problem ? <span className="tc-small tc-warn" role="alert">{problem}</span> : null}<Saved on={save.ok} />
      </div>
    </section>
  );
}

function NewSubject({ onAdd, onClose }: { onAdd: (o: { name: string; short: string; grades: number[]; color: string }) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [short, setShort] = useState('');
  const [grades, setGrades] = useState<number[]>(GRADES);
  const [color, setColor] = useState<string>(EXTRA_SUBJECT_COLORS[0]!.id);
  const [auto, setAuto] = useState(true);
  // Tên ngắn gợi ý: chữ đầu của từng tiếng.
  useEffect(() => { if (auto) setShort(name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join('').slice(0, 12)); }, [name, auto]);
  const taken = Object.values(SUBJECTS).some((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  const go = (e: FormEvent) => { e.preventDefault(); if (name.trim() && grades.length && !taken) onAdd({ name: name.trim(), short: short.trim(), grades, color }); };
  return (
    <form className="tc-card tc-card--flat tc-stack" onSubmit={go} aria-label="Thêm môn của trường">
      <div className="ad-new">
        <Field label="Tên môn"><input className="tc-input" autoFocus maxLength={40} value={name} placeholder="vd: Giáo dục địa phương" onChange={(e) => setName(e.target.value)} data-testid="mon-ten" /></Field>
        <Field label="Tên ngắn"><input className="tc-input" maxLength={12} value={short} onChange={(e) => { setAuto(false); setShort(e.target.value); }} /></Field>
        <GroupField label="Lớp học môn này"><GradePick label="Lớp học môn mới" value={grades} onChange={setGrades} /></GroupField>
        <Field label="Màu"><ColorPick label="Màu môn mới" value={color} onChange={setColor} /></Field>
      </div>
      {taken ? <p className="tc-small tc-warn" role="alert">Đã có môn tên này.</p> : null}
      <div className="tc-row"><Btn kind="primary" type="submit" disabled={!name.trim() || !grades.length || taken} data-testid="mon-them-ok">Thêm vào danh sách</Btn><Btn onClick={onClose}>Thôi</Btn></div>
    </form>
  );
}
