/** Gói HTML5 (H5P · SCORM · HTML): chọn tệp nén → tải lên kho của trường → dùng ngay (docs/KHO_ANH_AM_THANH.md). */
import { useState } from 'react';
import { uid, type ContentPackage, type PackageKind } from '@openedu/contracts';
import { checkPackageFiles, packageUploadProblem, removePackageFiles, useDataSource, useDeletePackage, usePackages, useSavePackage, useUploadPackage, type UploadProgress } from '@openedu/data';
import { Btn, ConfirmBar, Dialog, ErrorNote, Field } from '../../components/common';
import { contentOrigin } from '../../lib/env';
import { detectPackage, fmtBytes, readPackageFiles, type DetectedPackage } from '../../lib/pkgDetect';

const KIND_LABEL: Record<PackageKind, string> = { h5p: 'H5P', scorm12: 'SCORM 1.2', scorm2004: 'SCORM 2004', html: 'HTML5' };

export function PackageImportDialog({ open, onClose, ownerId, onRegistered }: { open: boolean; onClose: () => void; ownerId: string; onRegistered?: (p: ContentPackage) => void }) {
  const ds = useDataSource();
  const pkgs = usePackages();
  const delPkg = useDeletePackage();
  const [askDel, setAskDel] = useState<string | null>(null);
  const save = useSavePackage();
  const up = useUploadPackage();
  const [det, setDet] = useState<DetectedPackage | null>(null);
  const [buf, setBuf] = useState<ArrayBuffer | null>(null);
  const [fileName, setFileName] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [title, setTitle] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<UploadProgress | null>(null);
  const [saved, setSaved] = useState<ContentPackage | null>(null);
  const why = packageUploadProblem(ds.mode);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr(null); setDet(null); setSaved(null); setBuf(null); setBusy(true); setFileName(f.name); up.reset(); save.reset();
    try {
      const b = await f.arrayBuffer();
      const d = detectPackage(b, f.name);
      checkPackageFiles(d.files);
      setBuf(b); setDet(d); setTitle(d.title);
    } catch (e) {
      setErr(e instanceof Error ? e : new Error('Không đọc được tệp nén này.'));
    } finally {
      setBusy(false);
    }
  };
  const done = (p: ContentPackage) => { setSaved(p); setProg(null); setBuf(null); onRegistered?.(p); };
  const send = () => {
    if (!det || !buf) return;
    setErr(null);
    up.mutate({ kind: det.kind, title: title.trim() || det.title, entry: det.entry, files: det.files, read: (paths) => readPackageFiles(buf, det.rootFolder, paths), onProgress: setProg }, { onSuccess: done, onError: () => setProg(null) });
  };
  /** Gói đã đặt sẵn ở máy chủ nội dung: chỉ ghi địa chỉ. */
  const register = () => {
    if (!det) return;
    const b = baseUrl.trim().endsWith('/') ? baseUrl.trim() : `${baseUrl.trim()}/`;
    try { new URL(b); } catch { setErr(new Error('Địa chỉ thư mục gói chưa đúng, ví dụ https://goi.truong.vn/packages/ten-goi/')); return; }
    save.mutate({ id: uid('pkg'), kind: det.kind, title: title.trim() || fileName, baseUrl: b, entry: det.entry, ownerId, createdAt: new Date().toISOString() }, { onSuccess: done });
  };
  const pct = prog ? Math.round((prog.bytes / Math.max(1, prog.totalBytes)) * 100) : 0;

  return (
    <Dialog open={open} onClose={() => { if (!up.isPending) onClose(); }} title="Nhập gói HTML5 (H5P · SCORM · HTML)" wide footer={<>
      <Btn onClick={onClose} disabled={up.isPending}>Đóng</Btn>
      {det && !saved && !why ? <Btn kind="primary" icon="upload" onClick={send} disabled={up.isPending || !title.trim()} data-testid="pkg-upload">{up.isPending ? `Đang tải lên ${pct}%` : 'Tải gói lên'}</Btn> : null}
    </>}>
      <div className="tc-stack">
        {why ? <div className="tc-alert tc-alert--info" data-testid="pkg-why"><span>{why}</span></div> : null}
        <label className="tc-drop">
          <input type="file" accept=".zip,.h5p,application/zip" disabled={up.isPending} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <strong>{busy ? 'Đang đọc tệp…' : fileName || 'Chọn tệp .zip hoặc .h5p'}</strong>
          <span className="tc-muted tc-small">Tối đa 150 MB. Chỉ dùng gói tự làm hoặc được phép dùng.</span>
        </label>
        <ErrorNote error={err ?? up.error ?? save.error} />
        {det && !saved ? (
          <>
            <Field label="Tên gói"><input className="tc-input" value={title} disabled={up.isPending} onChange={(e) => setTitle(e.target.value)} data-testid="pkg-title" /></Field>
            <p className="tc-small tc-muted">{KIND_LABEL[det.kind]} · {det.fileCount} tệp · {fmtBytes(det.totalBytes)}</p>
            {det.warnings.map((w) => <p key={w} className="tc-small tc-warn">{w}</p>)}
            {up.isPending ? <progress className="tc-w100" max={100} value={pct} aria-label="Tiến độ tải gói lên" /> : null}
            <details className="tc-small">
              <summary>Gói đã đặt sẵn ở máy chủ nội dung</summary>
              <div className="tc-stack">
                <Field label="Địa chỉ thư mục gói" help={`Tệp ${det.entry || 'h5p.json'} phải mở được ngay trong thư mục này.`}><input className="tc-input" value={baseUrl} placeholder={`${contentOrigin()}packages/ten-goi/`} onChange={(e) => setBaseUrl(e.target.value)} spellCheck={false} data-testid="pkg-base" /></Field>
                <div><Btn size="sm" onClick={register} disabled={save.isPending || !baseUrl.trim()} data-testid="pkg-register">Ghi vào danh sách</Btn></div>
              </div>
            </details>
          </>
        ) : null}
        {saved ? <div className="tc-alert tc-alert--ok" role="status" data-testid="pkg-saved"><span>Đã thêm gói <strong>{saved.title}</strong>. Thầy/cô chèn vào bài giảng hoặc giao cho học sinh được ngay.</span></div> : null}
        <section>
          <h3 className="tc-h3">Gói đã có ({pkgs.data?.length ?? 0})</h3>
          <ul className="tc-list tc-list--plain">
            {(pkgs.data ?? []).map((p) => (
              <li key={p.id} className="tc-pkgrow">
                <span className="tc-chip">{KIND_LABEL[p.kind]}</span><strong>{p.title}</strong>
                {askDel === p.id
                  ? <ConfirmBar text={`Xoá gói “${p.title}”? Bài giảng / bài đã giao đang dùng gói này sẽ không mở được nữa.`} busy={delPkg.isPending} onCancel={() => setAskDel(null)} onConfirm={() => delPkg.mutate(p.id, { onSuccess: () => { setAskDel(null); void removePackageFiles(p).catch(() => undefined); } })} />
                  : <Btn size="sm" kind="ghost" icon="trash" aria-label={`Xoá gói ${p.title}`} onClick={() => setAskDel(p.id)} />}
              </li>
            ))}
          </ul>
          <ErrorNote error={delPkg.error} />
        </section>
      </div>
    </Dialog>
  );
}
