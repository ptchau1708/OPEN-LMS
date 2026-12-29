import { useEffect, useState } from 'react';
import type { DropFile, DropItem } from '@openedu/contracts';
import { fmtBytes } from '@openedu/contracts';
import { getDropSource, useDataSource, useDropAction, useDropFile } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn, ConfirmBar, Dialog, ErrorNote, Loading } from '../../components/common';
import { cx, fmtDateTime } from '../../lib/format';
import { itemTitle, Thumb } from './lib';

export const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/ogg': 'ogg' };
const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const fileName = (i: DropItem, f: DropFile) => `${clean(i.className)} - ${clean(i.studentName)} - ${clean(i.boxTitle).slice(0, 60)} - lần ${i.turn}${i.files.length > 1 ? ` - ${f.pos}` : ''}.${EXT[f.mime] ?? 'bin'}`;

/** Trang PDF thành ảnh: xem được trên mọi máy, không cần phần mềm đọc PDF. */
const PDF_SHOW = 30;
function PdfView({ blob }: { blob: Blob }) {
  const [pages, setPages] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    void import('../../lib/pdfPages').then((m) => m.pdfToImages(new File([blob], 'bai.pdf', { type: 'application/pdf' }), (_i, n) => { if (live) setTotal(n); }, {
      max: PDF_SHOW,
      onImage: (img) => { if (!live) return false; const u = URL.createObjectURL(img); urls.push(u); setPages([...urls]); return true; },
    })).catch((e: unknown) => { if (live) setError(e); });
    return () => { live = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [blob]);
  if (error) return <ErrorNote error={error} />;
  return (
    <div className="nb-pdf" data-testid="nb-pdf">
      {pages.map((u, i) => <img key={u} src={u} alt={`Trang ${i + 1}`} />)}
      {!total || pages.length < Math.min(total, PDF_SHOW) ? <Loading label={total ? `Đang mở trang ${pages.length + 1}/${total}…` : 'Đang mở PDF…'} /> : null}
      {total > PDF_SHOW ? <p className="tc-muted">Tệp có {total} trang, ở đây hiện {PDF_SHOW} trang đầu. Bấm Tải tệp về để xem hết.</p> : null}
    </div>
  );
}

function FileView({ f, turn }: { f: DropFile; turn: number }) {
  const q = useDropFile(f);
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [f.id]);
  if (q.error) return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.url || !q.blob) return f.kind === 'anh' && f.thumb ? <div className="nb-photo is-wait"><img src={f.thumb} alt="" /><Loading label="Đang tải ảnh gốc…" /></div> : <Loading label="Đang tải tệp…" />;
  if (f.kind === 'pdf') return <PdfView blob={q.blob} />;
  if (f.kind === 'am-thanh') {
    return (
      <div className="nb-audio">
        <Icon name="speaker" size={48} />
        <strong>{f.name}</strong>
        <audio controls src={q.url} onError={() => setBad(true)} data-testid="nb-audio" />
        {bad ? <p className="tc-warn">Trình duyệt này không phát được loại tệp này. Thầy/cô mở bằng Chrome, hoặc bấm Tải tệp về.</p> : null}
      </div>
    );
  }
  return <div className="nb-photo"><img src={q.url} alt={`Bài nộp, tệp ${f.pos}`} style={{ transform: `rotate(${turn}deg)` }} className={cx(turn % 180 !== 0 && 'is-side')} data-testid="nb-photo" /></div>;
}

/** Xem bài: tệp lớn bên trái, thông tin bên phải; phím ← → sang tệp, bài khác. */
export function XemBai({ items, index, onIndex, onClose }: { items: DropItem[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const ds = useDataSource();
  const item = items[index];
  const [pos, setPos] = useState(0);
  const [turn, setTurn] = useState(0);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const act = useDropAction();
  useEffect(() => { setPos(0); setAsk(false); setError(null); }, [item?.id]);
  useEffect(() => setTurn(0), [item?.id, pos]);
  const f = item?.files[pos] ?? item?.files[0];
  const step = (d: 1 | -1) => {
    const p = pos + d;
    if (item && p >= 0 && p < item.files.length) setPos(p);
    else if (items[index + d]) onIndex(index + d);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('audio, input, textarea, select')) return;
      if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  if (!item || !f) return null;
  const download = async (files: DropFile[]) => {
    setBusy(true); setError(null);
    try { const s = await getDropSource(ds); for (const x of files) saveBlob(await s.file(x), fileName(item, x)); } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <Dialog open full title={itemTitle(item)} onClose={onClose} footer={<>
      <span className="tc-small tc-muted">{index + 1}/{items.length} bài</span>
      <span className="tc-grow" />
      <Btn icon="back" disabled={!items[index - 1]} onClick={() => onIndex(index - 1)} data-testid="nb-prev">Bài trước</Btn>
      <Btn icon="next" disabled={!items[index + 1]} onClick={() => onIndex(index + 1)} data-testid="nb-next">Bài sau</Btn>
    </>}>
      <div className="nb-view" data-testid="nb-view">
        <div className="nb-view__file"><FileView key={f.id} f={f} turn={turn} /></div>
        <aside className="nb-view__info tc-stack">
          <div>
            <strong>{item.boxTitle}</strong>
            <p className="tc-small tc-muted">Lớp {item.className} · nộp lúc {fmtDateTime(item.sentAt)}{item.turn > 1 ? ` · lần ${item.turn}` : ''}</p>
          </div>
          {item.note ? <blockquote className="nb-note">{item.note}</blockquote> : null}
          {item.files.length > 1 ? (
            <div className="nb-strip" role="group" aria-label="Các tệp trong bài">
              {item.files.map((x, i) => <button key={x.id} type="button" aria-pressed={i === pos} aria-label={`Tệp ${i + 1}`} onClick={() => setPos(i)}><Thumb files={[x]} /></button>)}
            </div>
          ) : null}
          <p className="tc-small tc-muted">{f.name} · {fmtBytes(f.size)}</p>
          <div className="tc-row tc-wrap">
            {f.kind === 'anh' ? <Btn size="sm" icon="retry" onClick={() => setTurn((t) => t + 90)}>Xoay ảnh</Btn> : null}
            <Btn size="sm" icon="download" className="nb-down" disabled={busy} onClick={() => void download([f])} data-testid="nb-download">{busy ? 'Đang tải…' : 'Tải tệp về'}</Btn>
            {item.files.length > 1 ? <Btn size="sm" disabled={busy} onClick={() => void download(item.files)}>Tải cả {item.files.length} tệp</Btn> : null}
          </div>
          <ErrorNote error={error ?? act.error} />
          {ask ? <ConfirmBar text={`Xoá bài này của ${item.studentName}? Tệp sẽ vào thùng rác Google Drive.`} confirmLabel="Xoá bài" busy={act.isPending} onCancel={() => setAsk(false)}
            onConfirm={() => act.mutate({ do: 'removeItems', ids: [item.id] }, { onSuccess: () => { if (items.length < 2) onClose(); else onIndex(Math.min(index, items.length - 2)); setAsk(false); } })} />
            : <Btn size="sm" kind="ghost" icon="trash" onClick={() => setAsk(true)} data-testid="nb-del-item">Xoá bài này</Btn>}
        </aside>
      </div>
    </Dialog>
  );
}
