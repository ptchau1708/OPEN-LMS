/**
 * Tạo bài luyện Ôn thi từ tệp Word theo mẫu (mỗi tệp một bài): đọc tệp → soát từng câu (đủ đáp án chưa) → đặt tên,
 * thời gian, mức đạt → lưu câu vào ngân hàng (giữ thứ tự trong tệp) → tạo bài luyện cho cả khối.
 * Chọn được nhiều tệp hoặc cả thư mục một lần; tệp nào lỗi thì để lại, các tệp khác vẫn tạo.
 */
import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import {
  defaultMinutes, defaultPassScore, ONTHI_STYLES, SUBJECTS, type Grade, type Item, type OnThiStyle, type SpellingMode, type SubjectId,
} from '@openedu/contracts';
import { onThiKeys, useDataSource, useOnThiService, useOnThiSets, validateSet } from '@openedu/data';
import type { DraftItem } from '@openedu/data/import';
import { useQueryClient } from '@tanstack/react-query';
import { Btn, Dialog, ErrorNote, Field, Loading } from '../../components/common';
import { SpellingPick } from '../../components/SpellingPick';
import { SubjectOptions } from '../../components/SubjectOptions';
import { GRADES } from '../../lib/focusGrade';
import { typeLabel } from '../../lib/format';
import { errText, loadImportLib, readFileBytes, type ImportLib } from '../itembank/lib';
import { STYLE_LABEL, downloadOnThiTemplate } from './OnThiHome';

/** Một tệp Word = một bài luyện. */
interface FileRow {
  key: string; fileName: string; drafts: DraftItem[]; ready: DraftItem[]; warn: string[];
  title: string; minutes: number; points: number; passScore: number;
  /** Không đọc được tệp. */
  bad?: string;
  /** Đã tạo xong bài luyện. */
  setId?: string;
}
interface Options { lockOrder: boolean; showBoard: boolean; revealAnswers: boolean; published: boolean; spelling?: SpellingMode }
export interface CreatedSets { ids: string[]; style: OnThiStyle; grade: Grade }

/** Chọn cả thư mục: trình duyệt trên máy tính mới có. */
const FOLDER_ATTR = { webkitdirectory: '' } as InputHTMLAttributes<HTMLInputElement>;
const canPickFolder = () => 'webkitdirectory' in document.createElement('input') && window.matchMedia('(pointer: fine)').matches;

const pathOf = (f: File) => f.webkitRelativePath || f.name;
const uniq = <T,>(a: T[]) => [...new Set(a)];
const gradesOf = (r: FileRow) => uniq(r.ready.map((d) => d.item.grade));
const subjectsOf = (r: FileRow) => uniq(r.ready.map((d) => d.item.subject));
const defaults = (style: OnThiStyle, n: number) => {
  const points = ONTHI_STYLES[style].points;
  return { minutes: defaultMinutes(style, n), points, passScore: defaultPassScore(style, n, points) };
};

/** Lí do chưa tạo được bài từ tệp này (null = tạo được). */
function problemOf(r: FileRow): string | null {
  if (r.bad) return r.bad;
  if (!r.ready.length) return 'Chưa có câu nào sẵn sàng.';
  const g = gradesOf(r), s = subjectsOf(r);
  if (g.length > 1) return `Các câu thuộc nhiều lớp (${g.map((x) => `lớp ${x}`).join(', ')}). Một bài luyện chỉ dành cho một khối.`;
  if (s.length > 1) return `Các câu thuộc nhiều môn (${s.map((x) => SUBJECTS[x]?.name ?? x).join(', ')}). Một bài luyện chỉ có một môn.`;
  return validateSet({ title: r.title, itemIds: r.ready.map((d) => d.rowId), minutes: r.minutes, points: r.points, passScore: r.passScore });
}

async function readRow(lib: ImportLib, f: File, d: { subject: SubjectId; grade: Grade }, style: OnThiStyle): Promise<FileRow> {
  const title = f.name.replace(/\.docx$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) || 'Bài luyện';
  const row: FileRow = { key: `${pathOf(f)}|${f.size}`, fileName: f.name, drafts: [], ready: [], warn: [], title, ...defaults(style, 0) };
  try {
    if (!/\.docx$/i.test(f.name)) throw new Error('Thầy/cô chọn tệp Word đuôi .docx (soạn theo tệp mẫu) nhé.');
    if (f.size > lib.DOCX_MAX_BYTES) throw new Error('Tệp quá lớn (tối đa 15 MB).');
    const t = lib.docxToText(await readFileBytes(f));
    const { drafts } = lib.parseQuestionText(t.text, d, 'docx');
    if (!drafts.length) throw new Error('Không thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1:", "Câu 2:"… và có dòng "Dạng: …" như tệp mẫu.');
    if (t.autoNumbered) row.warn.push(`Tệp có ${t.autoNumbered} đoạn dùng đánh số tự động của Word — số câu / chữ A, B, C ở các đoạn đó có thể bị mất. Nên gõ số bằng tay.`);
    if (t.hasImages) row.warn.push('Tệp có hình ảnh: hình chưa được đưa vào câu hỏi. Thầy/cô thêm hình ở Ngân hàng câu hỏi sau khi tạo bài.');
    const ready = drafts.filter((x) => lib.draftStatus(x) === 'ready');
    return { ...row, drafts, ready, ...defaults(style, ready.length) };
  } catch (e) {
    return { ...row, bad: errText(e) };
  }
}

/** Hộp thoại chỉ gắn vào trang khi đang mở. */
export function WordImportDialog({ onClose, style: style0, grade: grade0, onCreated }: {
  onClose: () => void; style: OnThiStyle; grade: Grade; onCreated: (x: CreatedSets) => void;
}) {
  const ds = useDataSource();
  const svc = useOnThiService();
  const qc = useQueryClient();
  const [lib, setLib] = useState<ImportLib | null>(null);
  const [loadErr, setLoadErr] = useState<unknown>(null);
  const [style, setStyle] = useState<OnThiStyle>(style0);
  const [grade, setGrade] = useState<Grade>(grade0);
  const [subject, setSubject] = useState<SubjectId>(ONTHI_STYLES[style0].subject);
  const [rows, setRows] = useState<FileRow[]>([]);
  const [opts, setOpts] = useState<Options>({ lockOrder: false, showBoard: true, revealAnswers: true, published: true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  /** Câu đã lưu vào ngân hàng (rowId → id): bấm tạo lại sau khi lỗi mạng thì không lưu trùng. */
  const saved = useRef(new Map<string, string>());
  const existing = useOnThiSets({ style }).data;

  const load = () => { setLoadErr(null); loadImportLib().then(setLib, setLoadErr); };
  useEffect(load, []);

  const add = async (list: FileList | null) => {
    if (!lib || !list?.length) return;
    // Chọn cả thư mục: chỉ lấy tệp Word. "~$…" là tệp tạm Word tạo ra khi đang mở.
    const picked = [...list].filter((f) => !f.name.startsWith('~$') && (!f.webkitRelativePath || /\.docx$/i.test(f.name)))
      .sort((a, b) => pathOf(a).localeCompare(pathOf(b), 'vi', { numeric: true }));
    setErr('');
    if (!picked.length) { setErr('Thư mục này không có tệp Word (.docx) nào.'); return; }
    const read: FileRow[] = [];
    for (const [i, f] of picked.entries()) {
      setBusy(`Đang đọc tệp ${i + 1}/${picked.length}…`);
      read.push(await readRow(lib, f, { subject, grade }, style));
    }
    setBusy(null);
    if (!rows.length && read.length === 1 && read[0].bad) { setErr(read[0].bad); return; }
    setRows((old) => [...old, ...read.filter((r) => !old.some((o) => o.key === r.key))]);
  };
  const patch = (key: string, p: Partial<FileRow>) => setRows((old) => old.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const changeStyle = (v: OnThiStyle) => {
    setStyle(v);
    if (!rows.length) setSubject(ONTHI_STYLES[v].subject);
    setRows((old) => old.map((r) => ({ ...r, ...defaults(v, r.ready.length) })));
  };

  const todo = rows.filter((r) => !r.setId && !problemOf(r));
  const made = rows.filter((r) => r.setId);
  const finish = (list: FileRow[]) => onCreated({ ids: list.map((r) => r.setId!), style, grade: gradesOf(list[0])[0] ?? grade });
  const close = () => { if (busy) return; if (made.length) finish(made); else onClose(); };

  const createOne = async (r: FileRow, position: number, label: string): Promise<string> => {
    let next = 0;
    let done = 0;
    const say = () => setBusy(`${label}đang lưu câu hỏi ${done}/${r.ready.length}…`);
    say();
    const worker = async () => {
      while (next < r.ready.length) {
        const d = r.ready[next++];
        if (!saved.current.has(d.rowId)) {
          const tags = uniq([...(d.item.tags ?? []), `onthi:${style}`]);
          saved.current.set(d.rowId, (await ds.saveItem({ ...d.item, tags } as Item)).id);
        }
        done++;
        say();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setBusy(`${label}đang tạo bài luyện…`);
    const set = await svc.saveSet({
      style, title: r.title.trim(), grade: r.ready[0].item.grade, subject: r.ready[0].item.subject, itemIds: r.ready.map((d) => saved.current.get(d.rowId)!),
      minutes: r.minutes, points: r.points, passScore: r.passScore, position,
      lockOrder: opts.lockOrder, showBoard: opts.showBoard, revealAnswers: opts.revealAnswers, status: opts.published ? 'published' : 'draft',
      ...(opts.spelling && r.ready[0].item.subject === 'tieng-viet' ? { spelling: opts.spelling } : {}),
    });
    return set.id;
  };

  const create = async () => {
    if (!todo.length) return;
    setErr('');
    const ok = [...made];
    try {
      setBusy('Đang chuẩn bị…');
      // Bài mới xếp sau các bài đã có của khối đó.
      const last = new Map<number, number>();
      for (const s of await svc.listSets({ style })) last.set(s.grade, Math.max(last.get(s.grade) ?? 0, s.position));
      for (const [i, r] of todo.entries()) {
        const g = r.ready[0].item.grade;
        const position = (last.get(g) ?? 0) + 1;
        const setId = await createOne(r, position, todo.length > 1 ? `Bài ${i + 1}/${todo.length}: ` : '');
        last.set(g, position);
        ok.push({ ...r, setId });
        patch(r.key, { setId });
      }
    } catch (e) {
      setErr(todo.length > 1 ? `${errText(e).replace(/[.\s]+$/, '')}. Đã tạo ${ok.length}/${rows.length} bài. Bấm Tạo bài luyện để làm tiếp các bài còn lại.` : errText(e));
    }
    setBusy(null);
    void qc.invalidateQueries({ queryKey: onThiKeys.all });
    void qc.invalidateQueries({ queryKey: ['items'] });
    if (ok.length === rows.length) finish(ok);
  };

  const one = rows.length === 1 ? rows[0] : null;
  const count = todo.reduce((n, r) => n + r.ready.length, 0);
  const foot = busy ?? (one ? `${one.ready.length}/${one.drafts.length} câu sẵn sàng.`
    : rows.length ? `${made.length ? `Đã tạo ${made.length} bài. ` : ''}${todo.length}/${rows.length} tệp sẵn sàng.` : 'Mỗi tệp Word là một bài luyện.');
  const flag = (k: Exclude<keyof Options, 'spelling'>, text: string) => (
    <label className="tc-check"><input type="checkbox" checked={opts[k]} disabled={!!busy} onChange={(e) => setOpts({ ...opts, [k]: e.target.checked })} /> {text}</label>
  );
  return (
    <Dialog open onClose={close} title="Tạo bài luyện từ tệp Word" wide
      footer={<>
        <span className="tc-small tc-muted ot-foot" role="status">{foot}</span>
        <Btn onClick={close} disabled={!!busy}>{made.length ? 'Xong' : 'Hủy'}</Btn>
        <Btn kind="primary" icon="check" disabled={!!busy || !todo.length} onClick={() => void create()} data-testid="ot-create">{rows.length > 1 ? `Tạo ${todo.length} bài luyện (${count} câu)` : `Tạo bài luyện (${count} câu)`}</Btn>
      </>}>
      {!lib ? (loadErr ? <ErrorNote error={loadErr} onRetry={load} /> : <Loading />) : (
        <div className="ot-import">
          <div className="ot-import__row">
            <Field label="Kiểu bài luyện">
              <select className="tc-input" value={style} onChange={(e) => changeStyle(e.target.value as OnThiStyle)} disabled={!!busy || !!made.length} data-testid="ot-style">
                <option value="tn">Ôn thi {STYLE_LABEL.tn}</option>
                <option value="vio">Ôn thi {STYLE_LABEL.vio}</option>
              </select>
            </Field>
            <Field label="Khối" help="Dùng khi tệp không ghi “Lớp:”.">
              <select className="tc-input" value={grade} onChange={(e) => setGrade(Number(e.target.value) as Grade)} disabled={!!rows.length}>
                {GRADES.map((g) => <option key={g} value={g}>Khối {g}</option>)}
              </select>
            </Field>
            <Field label="Môn" help="Dùng khi tệp không ghi “Môn:”.">
              <select className="tc-input" value={subject} onChange={(e) => setSubject(e.target.value as SubjectId)} disabled={!!rows.length}>
                <SubjectOptions grade={grade} present={[subject]} />
              </select>
            </Field>
          </div>
          <input ref={filesRef} type="file" hidden multiple accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" aria-label="Chọn tệp Word" data-testid="ot-file"
            onChange={(e) => { void add(e.target.files); e.currentTarget.value = ''; }} />
          <input ref={folderRef} type="file" hidden multiple {...FOLDER_ATTR} aria-label="Chọn cả thư mục" data-testid="ot-folder"
            onChange={(e) => { void add(e.target.files); e.currentTarget.value = ''; }} />
          {!rows.length ? (
            <div className="ot-drop">
              <p>Chọn một hoặc nhiều tệp Word (.docx) soạn theo <button type="button" className="tc-link" onClick={() => void downloadOnThiTemplate(style)}>tệp mẫu Ôn thi {STYLE_LABEL[style]}</button>. Câu hỏi giữ đúng thứ tự trong tệp.</p>
              <div className="tc-row">
                <Btn kind="primary" icon="upload" disabled={!!busy} onClick={() => filesRef.current?.click()}>Chọn tệp Word</Btn>
                {canPickFolder() ? <Btn disabled={!!busy} onClick={() => folderRef.current?.click()}>Chọn cả thư mục</Btn> : null}
              </div>
            </div>
          ) : (
            <>
              {one ? (
                <>
                  <p className="tc-small"><b>{one.fileName}</b> · {one.drafts.length} câu · <button type="button" className="tc-link" disabled={!!busy} onClick={() => { setRows([]); setErr(''); }}>Chọn tệp khác</button> · <button type="button" className="tc-link" disabled={!!busy} onClick={() => filesRef.current?.click()}>Thêm tệp</button></p>
                  {one.warn.map((w) => <p key={w} className="tc-alert tc-alert--warn tc-small">{w}</p>)}
                  <Questions lib={lib} drafts={one.drafts} />
                  {one.ready.length < one.drafts.length ? <p className="tc-small tc-muted">Câu chưa sẵn sàng sẽ không vào bài luyện. Thầy/cô sửa trong tệp Word rồi chọn lại tệp.</p> : null}
                  {problemOf(one) ? <p className="tc-alert tc-alert--warn tc-small">{problemOf(one)}</p> : null}
                </>
              ) : (
                <ol className="ot-files" data-testid="ot-files">
                  {rows.map((r, i) => (
                    <FileItem key={r.key} no={i + 1} row={r} lib={lib} busy={!!busy} dup={!!existing?.some((s) => s.grade === gradesOf(r)[0] && s.title === r.title.trim())}
                      onTitle={(title) => patch(r.key, { title })} onRemove={() => setRows((old) => old.filter((x) => x.key !== r.key))} />
                  ))}
                </ol>
              )}
              {!one ? <p className="tc-small"><button type="button" className="tc-link" disabled={!!busy} onClick={() => filesRef.current?.click()}>Thêm tệp</button></p> : null}
              <div className="ot-import__form">
                {one ? (
                  <>
                    <Field label="Tên bài luyện"><input className="tc-input" value={one.title} maxLength={120} onChange={(e) => patch(one.key, { title: e.target.value })} data-testid="ot-title" /></Field>
                    <div className="ot-import__row">
                      <Field label="Thời gian (phút)"><input className="tc-input" type="number" min={1} max={180} value={one.minutes} onChange={(e) => patch(one.key, { minutes: Math.max(1, Math.min(180, Number(e.target.value) || 1)) })} /></Field>
                      <Field label="Điểm mỗi câu"><input className="tc-input" type="number" min={0.5} max={100} step={0.5} value={one.points} onChange={(e) => { const points = Math.min(100, Math.max(0.5, Number(e.target.value) || 1)); patch(one.key, { points, passScore: defaultPassScore(style, one.ready.length, points) }); }} /></Field>
                      <Field label={`Mức đạt (tối đa ${one.ready.length * one.points})`}><input className="tc-input" type="number" min={0} max={one.ready.length * one.points} value={one.passScore} onChange={(e) => patch(one.key, { passScore: Math.max(0, Math.min(one.ready.length * one.points, Number(e.target.value) || 0)) })} data-testid="ot-pass" /></Field>
                    </div>
                  </>
                ) : <p className="tc-small tc-muted">Áp dụng cho tất cả bài. Thời gian và mức đạt đặt theo số câu, sửa được ở từng bài sau khi tạo.</p>}
                {flag('published', 'Hiện cho cả khối tự luyện (bỏ chọn: chỉ dùng để giao bài cho lớp / từng em)')}
                {flag('lockOrder', 'Khóa theo thứ tự: học sinh phải đạt bài trước mới mở bài này')}
                {flag('showBoard', 'Hiện bảng xếp hạng (10 bạn đầu và vị trí của em)')}
                {flag('revealAnswers', 'Cho xem đáp án và giải thích khi xem lại bài')}
                {rows.some((r) => r.ready[0]?.item.subject === 'tieng-viet') ? (
                  <SpellingPick value={opts.spelling} onChange={(spelling) => setOpts((o) => ({ ...o, spelling }))} items={rows.flatMap((r) => r.ready.map((d) => d.item as Item)).filter((i) => i.subject === 'tieng-viet')} />
                ) : null}
              </div>
            </>
          )}
          {err ? <p className="tc-alert tc-alert--error" role="alert">{err}</p> : null}
        </div>
      )}
    </Dialog>
  );
}

/** Một tệp trong danh sách nhiều tệp: tên bài sửa được, bấm "Xem câu" để soát. */
function FileItem({ no, row: r, lib, busy, dup, onTitle, onRemove }: {
  no: number; row: FileRow; lib: ImportLib; busy: boolean; dup: boolean; onTitle: (t: string) => void; onRemove: () => void;
}) {
  const [show, setShow] = useState(false);
  const bad = r.setId ? null : problemOf(r);
  const miss = r.drafts.length - r.ready.length;
  const notes = [bad, !bad && miss ? `${miss} câu chưa sẵn sàng sẽ không vào bài.` : null, dup && !r.setId ? 'Khối này đã có bài cùng tên.' : null, ...r.warn].filter(Boolean) as string[];
  const meta = r.ready.length
    ? `${r.ready.length} câu · ${subjectsOf(r).map((s) => SUBJECTS[s]?.name ?? s).join(', ')} · khối ${gradesOf(r).join(', ')} · ${r.minutes} phút · mức đạt ${r.passScore}/${r.ready.length * r.points}`
    : r.fileName;
  return (
    <li className={`ot-file${notes.length ? ' is-warn' : ''}`}>
      <span className="ot-q__no">{no}</span>
      <div className="ot-file__main">
        <input className="tc-input" value={r.title} maxLength={120} disabled={busy || !!r.setId || !!r.bad} onChange={(e) => onTitle(e.target.value)} aria-label={`Tên bài ${no}`} />
        <span className="tc-small tc-muted">{meta}{r.drafts.length ? <> · <button type="button" className="tc-link" aria-expanded={show} onClick={() => setShow(!show)}>{show ? 'Ẩn câu' : 'Xem câu'}</button></> : null}</span>
        {notes.map((n) => <span key={n} className="ot-q__why">{n}</span>)}
      </div>
      <span className={`tc-chip ${bad ? 'tc-chip--warn' : 'tc-chip--ok'}`}>{r.setId ? 'Đã tạo' : bad ? 'Cần sửa' : 'Sẵn sàng'}</span>
      {r.setId ? null : <Btn size="sm" kind="ghost" icon="trash" disabled={busy} onClick={onRemove} aria-label={`Bỏ tệp ${r.fileName}`} title="Bỏ tệp này" />}
      {show ? <Questions lib={lib} drafts={r.drafts} /> : null}
    </li>
  );
}

function Questions({ lib, drafts }: { lib: ImportLib; drafts: DraftItem[] }) {
  return (
    <ol className="ot-qlist" data-testid="ot-qlist">
      {drafts.map((d, i) => {
        const st = lib.draftStatus(d);
        const why = st === 'ready' ? [] : lib.draftReasons(d);
        return (
          <li key={d.rowId} className={`ot-q ot-q--${st}`}>
            <span className="ot-q__no">{i + 1}</span>
            <span className="ot-q__main">
              <span className="ot-q__type">{typeLabel(d.item.type)}</span>
              <span className="ot-q__text">{d.item.prompt.text || '(chưa có đề)'}</span>
              {why.length ? <span className="ot-q__why">{why.join(' · ')}</span> : null}
            </span>
            <span className={`tc-chip ${st === 'ready' ? 'tc-chip--ok' : 'tc-chip--warn'}`}>{st === 'ready' ? 'Sẵn sàng' : st === 'missing-answer' ? 'Thiếu đáp án' : 'Cần sửa'}</span>
          </li>
        );
      })}
    </ol>
  );
}
