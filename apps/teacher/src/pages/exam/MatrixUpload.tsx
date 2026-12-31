/** Tải ma trận hoặc bản đặc tả từ tệp → xem lại → đưa vào trang soạn ma trận (docs/DE_TU_TEP.md). */
import { useEffect, useMemo, useState } from 'react';
import { EXAM_LEVELS, SUBJECTS, cellKey, subjectsForGrade, type ExamMatrix, type Grade, type SubjectId } from '@openedu/contracts';
import { matrixTotals } from '@openedu/data';
import type { FileDoc, MatrixFileResult, MatrixTemplateKind } from '@openedu/data/import';
import { Btn, Dialog, Field, Seg } from '../../components/common';
import { DocFiles } from '../../components/DocFiles';
import { downloadBytes, errText, loadImportLib, type ImportLib } from '../itembank/lib';
import { LevelTag, fmtPoints } from './shared';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const BY: Record<MatrixFileResult['rows'][number]['by'], string> = { ma: 'theo mã kĩ năng', yccd: 'theo yêu cầu cần đạt', ten: 'theo tên nội dung', mach: 'theo mạch', none: '' };

/** Tệp mẫu (Excel, Word) cho ma trận và bản đặc tả, điền sẵn ví dụ đúng môn, lớp. */
export function MatrixTemplates({ subject, grade }: { subject: SubjectId; grade: Grade }) {
  const [err, setErr] = useState<string | null>(null);
  const go = async (kind: MatrixTemplateKind, word: boolean) => {
    setErr(null);
    try {
      const lib = await loadImportLib();
      const name = `Mẫu ${kind === 'ma-tran' ? 'ma trận' : 'bản đặc tả'} ${SUBJECTS[subject]?.name ?? ''} ${grade}`.trim();
      if (word) downloadBytes(lib.buildMatrixTemplateDocx(kind, subject, grade), `${name}.docx`, lib.DOCX_MIME); else downloadBytes(lib.buildMatrixTemplateXlsx(kind, subject, grade), `${name}.xlsx`, XLSX);
    } catch (e) { setErr(errText(e)); }
  };
  return (
    <div className="mu-tpl">
      <span className="tc-small">Chưa có tệp? Tải mẫu:</span>
      {(['ma-tran', 'dac-ta'] as const).map((k) => (
        <span key={k} className="tc-row">
          <b className="tc-small">{k === 'ma-tran' ? 'Ma trận' : 'Bản đặc tả'}</b>
          <Btn size="sm" kind="ghost" icon="download" onClick={() => void go(k, false)} data-testid={`mu-tpl-${k}-xlsx`}>Excel</Btn>
          <Btn size="sm" kind="ghost" icon="download" onClick={() => void go(k, true)} data-testid={`mu-tpl-${k}-docx`}>Word</Btn>
        </span>
      ))}
      {err ? <span className="tc-small tc-warn" role="alert">{err}</span> : null}
    </div>
  );
}

export function MatrixUploadDialog({ subject, grade, onClose, onUse, replacing }: { subject: SubjectId; grade: Grade; onClose: () => void; onUse: (m: ExamMatrix) => void; /** Đang có ma trận soạn dở sẽ bị thay. */ replacing?: boolean }) {
  const [lib, setLib] = useState<ImportLib | null>(null);
  const [doc, setDoc] = useState<FileDoc | null>(null);
  const [scope, setScope] = useState<{ subject: SubjectId; grade: Grade } | null>(null);
  const [groupBy, setGroupBy] = useState<'content' | 'topic'>('content');
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => { void loadImportLib().then(setLib, () => undefined); }, []);
  const res = useMemo((): { r?: MatrixFileResult; error?: string } => {
    if (!doc || !lib) return {};
    try {
      return { r: lib.parseMatrixDoc(doc, { subject: scope?.subject ?? subject, grade: scope?.grade ?? grade, groupBy, ...(scope ? { force: true } : {}) }) };
    } catch (e) { return { error: errText(e) }; }
  }, [doc, lib, scope, groupBy, subject, grade]);
  const r = res.r;
  const m = r?.matrix;
  const tt = m ? matrixTotals(m) : null;
  const noSkill = r?.rows.filter((x) => x.by === 'none').length ?? 0;
  return (
    <Dialog open wide onClose={onClose} title="Tải ma trận hoặc bản đặc tả từ tệp" footer={<>
      <span className="tc-small tc-muted">{m && tt ? `${m.rows.length} hàng, ${tt.questions} câu, ${fmtPoints(tt.points)} điểm` : 'Có bản đặc tả thì không cần ma trận: máy tự lập ma trận từ bản đặc tả.'}</span>
      <Btn onClick={onClose}>Hủy</Btn>
      <Btn kind="primary" icon="check" disabled={!m} onClick={() => m && onUse({ ...m, title: (title ?? m.title).trim() || m.title })} data-testid="mu-use">Dùng ma trận này</Btn>
    </>}>
      <div className="tc-stack">
        <DocFiles about="ma-tran" hint="Tệp có thể chỉ có ma trận, chỉ có bản đặc tả, hoặc cả hai." onDoc={(d) => { setDoc(d); setScope(null); setTitle(null); setGroupBy('content'); }} />
        <MatrixTemplates subject={scope?.subject ?? m?.subject ?? subject} grade={scope?.grade ?? m?.grade ?? grade} />
        {doc?.demo ? <div className="tc-alert tc-alert--info">Bản dùng thử không có AI nên không đọc được ảnh thật. Dưới đây là bản mẫu để thầy/cô xem cách làm.</div> : null}
        {res.error ? <div className="tc-alert tc-alert--warn" role="alert" data-testid="mu-err">{res.error}</div> : null}
        {r && m && tt ? (
          <section className="mu-res" data-testid="mu-res">
            <p className="tc-small" role="status">{r.kind === 'dac-ta' ? <><b>Đã đọc bản đặc tả.</b> Máy lập ma trận dưới đây từ số câu và yêu cầu cần đạt trong tệp.</> : <><b>Đã đọc ma trận.</b> Thầy/cô xem lại trước khi dùng.</>}{replacing ? ' Ma trận đang soạn sẽ được thay bằng bản này.' : ''}</p>
            <div className="mu-form">
              <Field label="Tên ma trận"><input className="tc-input" value={title ?? m.title} onChange={(e) => setTitle(e.target.value)} data-testid="mu-title" /></Field>
              <Field label="Môn"><select className="tc-input" value={m.subject} onChange={(e) => setScope({ subject: e.target.value as SubjectId, grade: m.grade })} data-testid="mu-subject">{[...new Set([...subjectsForGrade(m.grade, { periodic: true }), m.subject])].map((s) => <option key={s} value={s}>{SUBJECTS[s]?.name ?? s}</option>)}</select></Field>
              <Field label="Lớp"><select className="tc-input" value={m.grade} onChange={(e) => setScope({ subject: m.subject, grade: Number(e.target.value) as Grade })} data-testid="mu-grade">{([1, 2, 3, 4, 5] as Grade[]).map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select></Field>
            </div>
            {r.canGroup ? <Seg label="Mỗi hàng của ma trận là" value={groupBy} onChange={setGroupBy} options={[{ value: 'content', label: 'Từng nội dung' }, { value: 'topic', label: 'Gộp theo mạch' }]} /> : null}
            {r.notes.length || noSkill ? <ul className="tc-bullets mu-notes">{noSkill ? <li><b>{noSkill} hàng</b> máy chưa biết ứng với kĩ năng nào. Vào trang soạn, thầy/cô bấm “0 kĩ năng” ở hàng đó để chọn; chưa chọn thì máy không lấy được câu từ ngân hàng.</li> : null}{r.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
            <div className="tc-tablewrap">
              <table className="tc-table mu-table">
                <thead><tr><th>Mạch kiến thức, nội dung</th>{EXAM_LEVELS.map((l) => <th key={l} className="ex-c"><LevelTag level={l} /></th>)}<th className="ex-c">Tổng</th></tr></thead>
                <tbody>
                  {m.rows.map((row) => {
                    const info = r.rows.find((x) => x.id === row.id);
                    return (
                      <tr key={row.id}>
                        <td><b>{row.label}</b><div className={`tc-small ${row.skills.length ? 'tc-muted' : 'tc-warn'}`}>{row.skills.length ? `${row.skills.length} kĩ năng, chọn ${BY[info?.by ?? 'none']}` : 'Chưa rõ kĩ năng'}</div></td>
                        {EXAM_LEVELS.map((l) => { const c = m.cells[cellKey(row.id, l)]; return <td key={l} className="ex-c">{c ? <>{c.tn ? <div>{c.tn} TN <span className="tc-muted tc-small">× {fmtPoints(c.points)} đ</span></div> : null}{c.tl ? <div>{c.tl} TL <span className="tc-muted tc-small">× {fmtPoints(c.pointsTl ?? c.points)} đ</span></div> : null}</> : <span className="tc-muted">–</span>}</td>; })}
                        <td className="ex-c ex-nowrap"><b>{tt.byRow[row.id]?.questions ?? 0}</b> câu<br /><span className="tc-muted tc-small">{fmtPoints(tt.byRow[row.id]?.points ?? 0)} đ</span></td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot><tr><td>Tổng</td>{EXAM_LEVELS.map((l) => <td key={l} className="ex-c">{tt.byLevel[l].questions} câu, {fmtPoints(tt.byLevel[l].points)} đ</td>)}<td className="ex-c"><b className={tt.points === 10 ? 'ex-ok' : 'tc-warn'}>{fmtPoints(tt.points)} điểm</b></td></tr></tfoot>
              </table>
            </div>
          </section>
        ) : null}
      </div>
    </Dialog>
  );
}
