/**
 * Câu tự luận dài trong bài kiểm tra: em gõ bài và/hoặc tải ảnh chụp / tệp PDF bài làm trên giấy.
 * Thầy/cô chấm tay; điểm cộng với phần máy chấm.
 */
import { useRef, useState } from 'react';
import { ESSAY_MAX_FILES, type ExamEssay, type ExamEssayFile } from '@openedu/contracts';
import { compressWorkImage, useMyAccess } from '@openedu/data';
import { Button, Icon, useDictation } from '@openedu/ui';
import { errText } from '../../lib/util';

const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function EssayAnswer({ essay, text, files, onText, onUpload, onRemove, bigText }: {
  essay: Omit<ExamEssay, 'guide'>;
  text: string;
  files: ExamEssayFile[];
  onText: (t: string) => void;
  onUpload: (blob: Blob, name: string) => Promise<void>;
  onRemove: (f: ExamEssayFile) => void;
  bigText?: boolean;
}) {
  const pick = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { can } = useMyAccess();
  const mic = useDictation({ value: text, onChange: onText, max: 20000, off: !essay.allowText || !can('noi-thay-go') });
  const add = async (list: FileList | null) => {
    const arr = Array.from(list ?? []);
    setErr(null);
    for (const f of arr) {
      if (files.length >= ESSAY_MAX_FILES) { setErr(`Mỗi câu tối đa ${ESSAY_MAX_FILES} tệp.`); break; }
      try {
        setBusy(`Đang tải ${f.name}…`);
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
          if (f.size > 10 * 1024 * 1024) throw new Error('Tệp PDF tối đa 10 MB.');
          await onUpload(f, f.name);
        } else if (f.type.startsWith('image/')) {
          const c = await compressWorkImage(f);
          const blob = c.blob ?? (await (await fetch(c.url)).blob());
          await onUpload(blob, f.name.replace(/\.\w+$/, '') + '.jpg');
        } else throw new Error('Em chọn ảnh hoặc tệp PDF nhé.');
      } catch (e) {
        setErr(errText(e, 'Chưa tải được tệp. Em thử lại nhé.'));
      }
    }
    setBusy(null);
  };
  return (
    <div className={`ln-ex-essay${bigText ? ' is-big' : ''}`} data-testid="exam-essay">
      <p className="ln-ex-essay__prompt">{essay.prompt}</p>
      {essay.image ? <img className="ln-ex-essay__img" src={essay.image} alt="Hình của đề bài" /> : null}
      {essay.allowText ? (
        <label className="ln-ex-essay__text">
          <span>Bài làm của em</span>
          <textarea rows={10} value={text} maxLength={20000} onChange={(e) => onText(e.target.value)} placeholder="Em gõ bài làm vào đây…" data-testid="exam-essay-text" />
        </label>
      ) : null}
      {mic.button ? <div className="ln-ex-essay__btns">{mic.button}</div> : null}
      {mic.note}
      {essay.allowFiles ? (
        <div className="ln-ex-essay__files">
          <p className="ln-ex-essay__hint">{essay.allowText ? 'Hoặc chụp ảnh bài làm trên giấy / chọn tệp PDF:' : 'Em làm bài ra giấy, rồi chụp ảnh hoặc chọn tệp PDF:'}</p>
          <div className="ln-ex-essay__btns">
            <Button size="md" variant="secondary" icon={<Icon name="camera" size={22} />} disabled={!!busy || files.length >= ESSAY_MAX_FILES} onClick={() => cam.current?.click()}>Chụp ảnh</Button>
            <Button size="md" variant="secondary" icon={<Icon name="image" size={22} />} disabled={!!busy || files.length >= ESSAY_MAX_FILES} onClick={() => pick.current?.click()}>Chọn ảnh / PDF</Button>
          </div>
          <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
          <input ref={pick} type="file" accept="image/*,application/pdf,.pdf" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} data-testid="exam-essay-file" />
          {busy ? <p className="ln-ex-essay__hint" role="status">{busy}</p> : null}
          {err ? <p className="ln-ex-essay__err" role="alert">{err}</p> : null}
          {files.length ? (
            <ul className="ln-ex-essay__list">
              {files.map((f) => (
                <li key={f.path ?? f.url}>
                  {f.kind === 'image' && f.url ? <img src={f.url} alt={f.name} /> : <span className="ln-ex-essay__pdf" aria-hidden="true">PDF</span>}
                  <span className="ln-ex-essay__name">{f.name}<small>{fmtSize(f.bytes)}</small></span>
                  <button type="button" className="ln-ex-essay__rm" aria-label={`Bỏ tệp ${f.name}`} onClick={() => onRemove(f)}><Icon name="close" size={18} /></button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
