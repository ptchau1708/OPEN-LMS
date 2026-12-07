/**
 * Trang A4 xem trước — cùng mô hình với tệp Word (printdoc.ts), để "thấy gì xuất nấy".
 */
import type { CSSProperties, ReactNode } from 'react';
import type { ExamPrintSetup } from '@openedu/contracts';
import { LEVEL_SHORT, MARGIN_MM, passageLead, scoringNote, type KeyDoc, type PaperDoc, type PrintBlock, type PrintHead, type PrintPassage, type PrintSeg } from '@openedu/data';
import { fmtPoints } from './shared';

export function sheetStyle(s: ExamPrintSetup): CSSProperties {
  const m = MARGIN_MM[s.margins];
  return {
    fontFamily: s.fontFamily === 'Arial' ? 'Arial, Helvetica, sans-serif' : "'Times New Roman', Times, serif",
    fontSize: `${s.fontSize}pt`,
    padding: `${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm`,
  };
}

/** @page theo lề đã chọn khi in từ trình duyệt. */
export function PrintPageStyle({ setup }: { setup: ExamPrintSetup }) {
  const m = MARGIN_MM[setup.margins];
  return <style>{`@media print { @page { size: A4; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; } .ex-sheet { padding: 0 !important; } }`}</style>;
}

function Segs({ segs }: { segs: PrintSeg[] }) {
  return <>{segs.map((s, i) => ('t' in s ? <span key={i}>{s.t}</span> : 'b' in s ? <b key={i}>{s.b}</b> : 'chip' in s ? <span key={i} className="ex-chip">{s.chip}</span> : <span key={i} className={`ex-dots${s.dots === 'long' ? ' ex-dots--long' : ''}`} />))}</>;
}

function Block({ b }: { b: PrintBlock }) {
  switch (b.k) {
    case 'options': {
      const cols = b.opts.length === 3 ? 3 : Math.min(4, b.opts.length);
      return (
        <ol className={`ex-opts ${b.grid ? 'ex-opts--grid' : 'ex-opts--list'}`} style={b.grid ? { gridTemplateColumns: `repeat(${cols}, 1fr)` } : undefined}>
          {b.opts.map((o) => <li key={o.label}><b>{o.label}.</b> {o.text}{o.image ? <img className="ex-opt__img" src={o.image} alt="" /> : null}</li>)}
        </ol>
      );
    }
    case 'line':
      return <p className="ex-blank"><Segs segs={b.segs} /></p>;
    case 'note':
      return <p className="ex-blank ex-note">{b.text}</p>;
    case 'list':
      return <ol className="ex-blank ex-tf" type={b.marker}>{b.lines.map((l, i) => <li key={i}><Segs segs={l} /></li>)}</ol>;
    case 'match':
      return <div className="ex-match"><ol>{b.left.map((x) => <li key={x}>{x}</li>)}</ol><ol>{b.right.map((x) => <li key={x}>{x}</li>)}</ol></div>;
    default:
      return null;
  }
}

function Head({ h, children }: { h: PrintHead; children?: ReactNode }) {
  return (
    <>
      <header className="ex-sheet__head">
        <div className="ex-c">
          {h.authority ? <div>{h.authority.toUpperCase()}</div> : null}
          <b>{h.school.toUpperCase()}</b>
          <div className="ex-rule" />
        </div>
        <div className="ex-c">
          <b>{h.examName.toUpperCase()}</b>
          {h.schoolYear ? <><br /><b>{h.schoolYear}</b></> : null}
          <br /><b>{h.subjectLine}</b>
          <br /><i>{h.timeLine}</i>
          <br /><i className="ex-small">(không kể thời gian phát đề)</i>
        </div>
      </header>
      {children}
    </>
  );
}

/** Bài đọc trên đề in (trước câu đầu tiên của bài). */
function PassageBlock({ p }: { p: PrintPassage }) {
  return (
    <div className={`ex-psg${p.repeat ? ' ex-psg--ref' : ''}`} data-testid="print-passage">
      <p className="ex-psg__lead"><i>{passageLead(p)}</i></p>
      {p.repeat ? null : (
        <>
          <p className="ex-psg__title"><b>{p.title}</b></p>
          <div className={`ex-psg__body${p.genre === 'tho' ? ' is-tho' : ''}`}>
            {p.blocks.map((lines, i) => (
              p.genre === 'tho'
                ? <p key={i} className="ex-psg__stanza">{lines.map((l, k) => <span key={k}>{l}<br /></span>)}</p>
                : <p key={i} className="ex-psg__para">{lines.join(' ')}</p>
            ))}
          </div>
          {p.author ? <p className="ex-psg__author"><i>({p.author})</i></p> : null}
          {p.glossary.length ? <p className="ex-psg__gloss"><i>Chú giải: </i>{p.glossary.map((g, i) => <span key={i}><b>{g.term}</b>: {g.meaning}{i < p.glossary.length - 1 ? '; ' : '.'}</span>)}</p> : null}
        </>
      )}
    </div>
  );
}

export function PaperSheet({ doc, setup }: { doc: PaperDoc; setup: ExamPrintSetup }) {
  return (
    <article className="ex-sheet" style={sheetStyle(setup)} data-testid="print-paper">
      <Head h={doc.head}><div className="ex-codebox"><span>{doc.head.codeLabel}</span></div></Head>
      {setup.studentInfo ? <p className="ex-info">Họ và tên: <span className="ex-dots ex-dots--fill" /> Lớp: <span className="ex-dots ex-dots--cls" /></p> : null}
      {setup.scoreBox ? (
        <table className="ex-scorebox"><tbody>
          <tr><th>Điểm</th><th>Nhận xét của giáo viên</th></tr>
          <tr><td /><td><div className="ex-line" /><div className="ex-line" /></td></tr>
        </tbody></table>
      ) : null}
      {setup.signatures ? <div className="ex-signs"><div><b>Giáo viên coi kiểm tra</b><br /><i>(kí, ghi rõ họ tên)</i></div><div><b>Giáo viên chấm</b><br /><i>(kí, ghi rõ họ tên)</i></div></div> : null}
      {doc.parts.map((p) => (
        <section key={p.title} className="ex-part">
          <h3>{p.title} <span>({fmtPoints(p.points)} điểm)</span></h3>
          {p.questions.map((q) => (
            <div key={q.no} className="ex-qwrap">
            {q.kind === 'item' && q.passage ? <PassageBlock p={q.passage} /> : null}
            <div className="ex-q">
              <p className="ex-q__stem"><b>Câu {q.no}.</b>{setup.showPoints ? <i> ({fmtPoints(q.points)} điểm)</i> : null} {q.stem}</p>
              {q.image ? <img className="ex-q__img" src={q.image} alt="" /> : null}
              {q.kind === 'item' ? q.blocks.map((b, i) => <Block key={i} b={b} />) : <div className="ex-lines">{Array.from({ length: q.lines }, (_, i) => <div key={i} className="ex-line" />)}</div>}
            </div>
            </div>
          ))}
        </section>
      ))}
      <p className="ex-end"><b>— HẾT —</b></p>
    </article>
  );
}

export function KeySheet({ doc, setup }: { doc: KeyDoc; setup: ExamPrintSetup }) {
  const hasBase = doc.rows.some((r) => r.baseNo);
  return (
    <article className="ex-sheet ex-sheet--key" style={sheetStyle(setup)} data-testid="print-key">
      <Head h={doc.head} />
      <h2>ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM — {doc.head.codeLabel.toUpperCase()}</h2>
      <table className="ex-keytable">
        <thead><tr><th>Câu</th>{hasBase ? <th>Câu gốc</th> : null}<th>Mức</th><th>Đáp án</th><th>Điểm</th><th>Hướng dẫn chấm</th></tr></thead>
        <tbody>
          {doc.rows.map((r) => (
            <tr key={r.no}>
              <td className="ex-c">{r.no}</td>{hasBase ? <td className="ex-c">{r.baseNo ?? ''}</td> : null}
              <td className="ex-c">{r.level ? LEVEL_SHORT[r.level] : 'TL'}</td><td><b>{r.answer}</b></td><td className="ex-c">{fmtPoints(r.points)}</td>
              <td className="ex-small ex-pre">{r.guide}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ex-small"><i>{scoringNote(doc.total)}</i></p>
    </article>
  );
}

export function SummarySheet({ head, table, setup }: { head: PrintHead; table: { codes: string[]; rows: { no: number; cells: string[] }[] }; setup: ExamPrintSetup }) {
  return (
    <article className="ex-sheet ex-sheet--key" style={sheetStyle(setup)} data-testid="print-summary">
      <Head h={head} />
      <h2>BẢNG ĐÁP ÁN CÁC MÃ ĐỀ</h2>
      <table className="ex-keytable ex-sumtable">
        <thead><tr><th>Câu</th>{table.codes.map((c) => <th key={c}>Mã {c}</th>)}</tr></thead>
        <tbody>{table.rows.map((r) => <tr key={r.no}><th>{r.no}</th>{r.cells.map((x, i) => <td key={i}>{x}</td>)}</tr>)}</tbody>
      </table>
      <p className="ex-small"><i>Câu tự luận và câu nối / sắp xếp: xem phiếu đáp án của từng mã đề.</i></p>
    </article>
  );
}
