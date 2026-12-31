/**
 * Ô chọn tệp dùng chung cho Tải ma trận / bản đặc tả và Tạo đề từ tệp (docs/DE_TU_TEP.md):
 * Word, Excel, PDF, ảnh; nhiều tệp một lúc (từng trang ảnh, tệp đề + tệp đáp án); hoặc dán chữ.
 */
import { useRef, useState } from 'react';
import { useDataSource } from '@openedu/data';
import type { FileDoc } from '@openedu/data/import';
import { Btn } from './common';
import { DOC_ACCEPT, DOC_MAX_FILES, isImageFile, readDocFiles, type ReadAbout } from '../lib/docFile';
import { errText, loadImportLib } from '../pages/itembank/lib';

export function DocFiles({ about, onDoc, hint }: { about: ReadAbout; onDoc: (doc: FileDoc | null, name: string) => void; hint: string }) {
  const ds = useDataSource();
  const input = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState('');

  const read = async (list: File[]) => {
    const id = ++run.current;
    setErr(null);
    setStale(false);
    setStep('Đang mở tệp…');
    try {
      const lib = await loadImportLib();
      const doc = await readDocFiles(lib, ds, list, about, (t) => { if (run.current === id) setStep(t); });
      if (run.current === id) onDoc(doc, list[0]!.name);
    } catch (e) {
      if (run.current !== id) return;
      onDoc(null, '');
      setErr((e as { needsKey?: boolean }).needsKey ? `${errText(e)} Tệp Word, Excel và PDF có chữ thì máy đọc được ngay, không cần AI. Thầy/cô cũng có thể dán chữ vào ô bên dưới.` : errText(e));
    } finally {
      if (run.current === id) setStep(null);
    }
  };
  const add = (list: File[] | null) => {
    const got = [...(list ?? [])];
    if (!got.length) return;
    const next = [...files, ...got].slice(0, DOC_MAX_FILES);
    setFiles(next);
    // Ảnh thường có nhiều trang: đợi thầy/cô thêm đủ rồi mới đọc
    if (next.some(isImageFile)) { setStale(true); setErr(null); } else void read(next);
  };
  const change = (next: File[]) => {
    run.current++;
    setStep(null);
    setErr(null);
    setFiles(next);
    if (!next.length) { setStale(false); onDoc(null, ''); } else if (next.some(isImageFile)) setStale(true); else void read(next);
  };
  const takePaste = async () => {
    run.current++;
    setErr(null);
    const lib = await loadImportLib();
    onDoc(lib.docFromText(paste), 'Chữ dán vào');
  };
  const up = (i: number) => change(files.map((f, k) => (k === i - 1 ? files[i]! : k === i ? files[i - 1]! : f)));

  return (
    <div className="df" data-testid="doc-files">
      <div className={`df-drop ${over ? 'is-over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]); }}>
        <input ref={input} type="file" className="tc-sr" tabIndex={-1} aria-hidden multiple accept={DOC_ACCEPT} data-testid="doc-file" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <input ref={cam} type="file" className="tc-sr" tabIndex={-1} aria-hidden accept="image/*" capture="environment" data-testid="doc-cam" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <div className="tc-row tc-wrap">
          <Btn kind={files.length ? undefined : 'primary'} icon="upload" onClick={() => input.current?.click()} disabled={!!step}>{files.length ? 'Thêm tệp' : 'Chọn tệp'}</Btn>
          <Btn icon="camera" onClick={() => cam.current?.click()} disabled={!!step}>Chụp ảnh</Btn>
          <span className="tc-small tc-muted">Word, Excel, PDF hoặc ảnh. Kéo thả vào đây cũng được.</span>
        </div>
        <p className="tc-small tc-muted">{hint}</p>
        {files.length ? (
          <ul className="df-list">
            {files.map((f, i) => (
              <li key={`${f.name}${f.size}${i}`}>
                <span className="df-name">{files.length > 1 ? `${i + 1}. ` : ''}{f.name}</span>
                {i > 0 ? <button type="button" className="ex-link" onClick={() => up(i)} aria-label={`Đưa ${f.name} lên trước`}>Đưa lên</button> : null}
                <button type="button" className="ex-link" onClick={() => change(files.filter((_x, k) => k !== i))} aria-label={`Bỏ tệp ${f.name}`}>Bỏ</button>
              </li>
            ))}
          </ul>
        ) : null}
        {stale && !step ? (
          <div className="tc-row tc-wrap">
            <Btn kind="primary" icon="play" onClick={() => void read(files)} data-testid="doc-read">Đọc {files.length > 1 ? `${files.length} tệp` : 'ảnh này'}</Btn>
            <span className="tc-small tc-muted">Còn trang nào nữa thì bấm “Thêm tệp” trước. Mỗi ảnh dùng một lượt AI.</span>
          </div>
        ) : null}
        {step ? <p className="df-step" role="status"><span className="tc-spin" aria-hidden />{step}</p> : null}
      </div>
      {err ? <div className="tc-alert tc-alert--warn" role="alert" data-testid="doc-err">{err}</div> : null}
      <details className="df-paste">
        <summary>Hoặc dán chữ</summary>
        <textarea className="tc-input" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Dán chữ vào đây" placeholder={about === 'ma-tran' ? 'Bôi đen cả bảng trong Word / Excel, chép rồi dán vào đây.' : 'Dán cả đề và đáp án vào đây.'} data-testid="doc-paste" />
        <Btn size="sm" onClick={() => void takePaste()} disabled={paste.trim().length < 10} data-testid="doc-paste-go">Đọc chữ vừa dán</Btn>
      </details>
    </div>
  );
}
