/** /nop-bai, /nop-bai/:id — em gửi ảnh, PDF, ghi âm vào hộp thầy/cô đang mở (docs/NOP_BAI.md). */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { DROP_KINDS, dropCanSend, dropTodo, type DropFile, type DropJob, type DropKind, type DropUpload, type MyDropBox, type MyDropItem } from '@openedu/contracts';
import { prepareDropFile, recordedDropFile, useDropFile, useMyDrops, useRemoveMyDrop, useSendDrop } from '@openedu/data';
import { fmtDuration, recordProblem, useAudioRecorder } from '@openedu/activity-engine/reading/recorder.ts';
import { Button, Icon, sfx, SpeakButton } from '@openedu/ui';
import { EmptyState, ErrorState, LoadingScreen, TopBack } from '../../components/Common';
import GoneRows, { MissingWork } from '../../components/Gone';
import { useMe } from '../../lib/util';
import '../../styles/nop-bai.css';

const DOW = ['Chủ Nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
const p2 = (n: number) => String(n).padStart(2, '0');
/** "20:00 hôm nay", "7:30 ngày mai", "20:00 thứ Ba, 29/12" */
export function whenText(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const gap = Math.round((day(d) - day(now)) / 86400_000);
  const hm = `${d.getHours()}:${p2(d.getMinutes())}`;
  return gap === 0 ? `${hm} hôm nay` : gap === 1 ? `${hm} ngày mai` : gap === -1 ? `${hm} hôm qua` : `${hm} ${DOW[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}`;
}
const stateLine = (b: MyDropBox) => b.state === 'mo' ? (b.closesAt ? `Đóng lúc ${whenText(b.closesAt)}` : 'Đang mở') : b.state === 'sap-mo' ? `Mở lúc ${whenText(b.opensAt!)}` : 'Đã đóng';

const DROP = ['drop'] as const;
export function NopBaiHome() {
  const nav = useNavigate();
  const q = useMyDrops();
  const boxes = q.data?.boxes ?? [];
  const live = boxes.filter((b) => b.state !== 'dong');
  const shut = boxes.filter((b) => b.state === 'dong');
  const [all, setAll] = useState(false);
  const card = (b: MyDropBox) => {
    const todo = dropTodo(b);
    return (
      <button key={b.id} type="button" className={`ln-nb-box is-${b.state}`} onClick={() => { sfx.tap(); nav(`/nop-bai/${b.id}`); }} data-testid="nb-box">
        <span className="ln-nb-box__ic" aria-hidden="true"><Icon name={todo ? 'upload' : b.items.length ? 'check' : b.state === 'sap-mo' ? 'clock' : 'lock'} size={30} /></span>
        <span className="ln-nb-box__text"><strong>{b.title}</strong><small>{stateLine(b)}{b.items.length ? `, em đã nộp ${b.items.length} lần` : b.state === 'dong' ? ', em chưa nộp' : ''}</small></span>
        {todo ? <span className="ln-nb-box__go">Nộp bài</span> : <Icon name="next" size={24} />}
      </button>
    );
  };
  return (
    <div className="ln-page ln-nb">
      <TopBack title="Nộp bài" />
      <GoneRows kinds={DROP} all />
      {q.isPending ? <LoadingScreen /> : q.isError ? <ErrorState message={(q.error as Error).message} onRetry={() => void q.refetch()} />
        : !boxes.length ? <EmptyState title="Chưa có hộp nộp bài" text="Khi thầy/cô mở hộp, em gửi ảnh, PDF hoặc ghi âm ở đây nhé." /> : <>
          <div className="ln-nb-list">{live.length ? live.map(card) : <p className="ln-nb-none">Bây giờ chưa có hộp nào mở.</p>}</div>
          {shut.length ? <section className="ln-nb-list">
            <h2 className="ln-h2">Hộp đã đóng</h2>
            {(all ? shut : shut.slice(0, 5)).map(card)}
            {shut.length > 5 && !all ? <Button variant="secondary" onClick={() => setAll(true)}>Xem thêm {shut.length - 5} hộp</Button> : null}
          </section> : null}
        </>}
    </div>
  );
}

/** Tệp đang chọn dở, giữ tới khi gửi xong: em lỡ bấm Quay lại vẫn còn. Khoá có mã em nên máy dùng chung không lẫn. */
interface Tray { files: DropUpload[]; note: string; job?: DropJob; /** Lượt đang chạy; em sang trang khác thì vẫn chạy tiếp. true = đã nộp. */ run?: Promise<boolean> }
const trays = new Map<string, Tray>();
const EMPTY: Tray = { files: [], note: '' };
const stay = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };

export default function NopBaiPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const me = useMe();
  const q = useMyDrops();
  const box = q.data?.boxes.find((b) => b.id === id);
  const [view, setView] = useState<DropFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (q.isPending) return <LoadingScreen />;
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => void q.refetch()} />;
  if (!box) return <MissingWork id={id}><ErrorState title="Không thấy hộp nộp bài này" message="Có thể giáo viên đã thu hồi hộp, hoặc hộp này của lớp khác." extra={<Button size="lg" onClick={() => nav('/nop-bai')}>Xem các hộp</Button>} /></MissingWork>;
  const key = `${me.id}:${box.id}`;
  const can = q.data.ready && dropCanSend(box);
  // Hộp đóng đúng lúc em đang gửi: máy chủ vẫn nhận nốt lần gửi đã bắt đầu, nên ô gửi phải ở lại.
  const half = busy || !!trays.get(key)?.job?.itemId || !!trays.get(key)?.run;
  return (
    <div className="ln-page ln-nb">
      <TopBack title={box.title} to="/nop-bai" />
      <div className="ln-nb-body">
        <p className={`ln-nb-state is-${box.state}`} role="status" data-testid="nb-state"><Icon name={box.state === 'mo' ? 'clock' : 'lock'} size={22} /> {stateLine(box)}</p>
        {box.note ? <section className="ln-nb-note"><p>{box.note}</p><SpeakButton text={box.note} size="sm" label="Nghe lời dặn" /></section> : null}
        {done ? <p className="ln-nb-done" role="status" data-testid="nb-done"><Icon name="check" size={30} /> Đã nộp! Thầy/cô nhận được bài của em rồi.</p> : null}
        {can || half ? <Composer key={box.id} box={box} trayKey={key} open={can} again={done} onBusy={setBusy} onDone={setDone} />
          : done ? null : box.state === 'mo' ? !q.data.ready ? <p className="ln-nb-hint">Trường chưa nối kho lưu bài nên chưa gửi được. Em báo thầy/cô nhé.</p>
            : <p className="ln-nb-hint">Em nộp rồi. Muốn nộp lại, em nhờ thầy/cô mở thêm nhé.</p>
          : box.state === 'dong' && !box.items.length ? <p className="ln-nb-hint">Hộp đã đóng. Nếu em chưa kịp nộp, em nhờ thầy/cô mở lại nhé.</p> : null}
        {box.items.length ? <section className="ln-nb-sent" data-testid="nb-mine">
          <h2 className="ln-h2">Bài em đã nộp</h2>
          {box.items.map((i) => <Sent key={i.id} item={i} canRemove={box.state === 'mo'} onView={setView} />)}
        </section> : null}
      </div>
      {view ? <Viewer f={view} onClose={() => setView(null)} /> : null}
    </div>
  );
}

const fileIcon = (k: DropKind) => (k === 'anh' ? 'image' : k === 'pdf' ? 'scroll' : 'speaker') as 'image' | 'scroll' | 'speaker';

function Composer({ box, trayKey, open, again, onBusy, onDone }: {
  box: MyDropBox; trayKey: string; /** false = hộp đã đóng, chỉ gửi nốt lần đang dở. */ open: boolean; again: boolean; onBusy: (on: boolean) => void; onDone: (on: boolean) => void;
}) {
  const [tray, setTray0] = useState<Tray>(() => trays.get(trayKey) ?? EMPTY);
  const setTray = (f: (t: Tray) => Tray) => setTray0((t) => { const n = f(t); trays.set(trayKey, n); return n; });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [run, setRun] = useState<Promise<boolean> | null>(() => trays.get(trayKey)?.run ?? null);
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const send = useSendDrop();
  const { files, note } = tray;
  const room = box.maxFiles - files.length;
  const has = (k: DropKind) => box.kinds.includes(k);
  const sending = !!run;

  useEffect(() => {
    if (!run) return;
    let here = true;
    onBusy(true);
    void run.then((ok) => {
      if (!here) return;
      setRun(null);
      setTray0(trays.get(trayKey) ?? EMPTY);
      if (ok) { sfx.fanfare(); onDone(true); } else { sfx.tryAgain(); setErr((x) => x ?? 'Chưa gửi được bài. Em bấm Gửi lại nhé.'); }
      onBusy(false);
    });
    return () => { here = false; };
  }, [run, trayKey, onBusy, onDone]);

  const put = (list: DropUpload[]) => { onDone(false); setTray((t) => ({ ...t, job: undefined, files: [...t.files, ...list].slice(0, box.maxFiles) })); };
  const add = async (list: FileList | null) => {
    const chosen = Array.from(list ?? []);
    if (!chosen.length) return;
    setErr(null);
    setBusy(true);
    const ok: DropUpload[] = [];
    let bad = chosen.length > room ? `Mỗi lần nộp tối đa ${box.maxFiles} tệp. Em nộp thêm ở lần sau nhé.` : null;
    for (const f of chosen.slice(0, room)) {
      try { ok.push(await prepareDropFile(f, box.kinds)); } catch (e) { bad = e instanceof Error ? e.message : 'Tệp không mở được. Em chọn tệp khác nhé.'; }
    }
    put(ok);
    setErr(bad);
    setBusy(false);
  };
  const submit = () => {
    setErr(null);
    const job = tray.job ?? { boxId: box.id, files, note: note.trim() };
    window.addEventListener('beforeunload', stay);
    const r = send.mutateAsync(job).then(() => { trays.delete(trayKey); return true; }, (e: unknown) => {
      trays.set(trayKey, { ...tray, job });
      setErr(e instanceof Error ? e.message : 'Chưa gửi được bài. Em thử lại nhé.');
      return false;
    }).finally(() => window.removeEventListener('beforeunload', stay));
    setTray((t) => ({ ...t, job, run: r }));
    setRun(r);
  };

  return (
    <section className="ln-nb-compose" aria-label="Gửi bài">
      <h2 className="ln-h2">{!open ? 'Gửi nốt bài đang dở' : again ? 'Nộp thêm bài khác' : 'Chọn bài để gửi'}</h2>
      {!open && !sending ? <p className="ln-nb-hint">Hộp vừa đóng, nhưng em vẫn gửi nốt bài này được.</p> : null}
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      <input ref={pick} type="file" multiple={box.maxFiles > 1} accept={DROP_KINDS.filter((k) => has(k.key)).map((k) => k.accept).join(',')} hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} data-testid="nb-file" />
      {open && room > 0 && !sending ? (
        <div className="ln-nb-ways">
          {has('anh') ? <button type="button" disabled={busy} onClick={() => { sfx.tap(); cam.current?.click(); }}><Icon name="camera" size={36} /><strong>Chụp ảnh</strong></button> : null}
          <button type="button" disabled={busy} onClick={() => { sfx.tap(); pick.current?.click(); }} data-testid="nb-pick"><Icon name={box.kinds.length === 1 ? fileIcon(box.kinds[0]) : 'upload'} size={36} /><strong>{busy ? 'Đang mở tệp…' : 'Chọn tệp có sẵn'}</strong><small>{box.kinds.map((k) => ({ anh: 'ảnh', pdf: 'PDF', 'am-thanh': 'mp3, m4a' })[k]).join(', ')}</small></button>
          {has('am-thanh') ? <Recorder disabled={busy} onDone={(b) => put([recordedDropFile(b, files.filter((f) => f.kind === 'am-thanh').length + 1)])} /> : null}
        </div>
      ) : null}
      {files.length ? (
        <ul className="ln-nb-files" data-testid="nb-chosen">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <Preview f={f} />
              <span className="ln-nb-files__name">{f.name}</span>
              {open && !sending ? <button type="button" className="ln-nb-x" aria-label={`Bỏ ${f.name}`} onClick={() => { sfx.tap(); setTray((t) => ({ ...t, job: undefined, files: t.files.filter((_, j) => j !== i) })); }}><Icon name="close" size={22} /></button> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {files.length ? <label className="ln-nb-msg">Lời nhắn cho thầy/cô (không bắt buộc)
        <textarea rows={2} maxLength={500} value={note} disabled={sending || !open} onChange={(e) => { const v = e.target.value; setTray((t) => ({ ...t, note: v, job: t.job?.itemId ? t.job : undefined })); }} />
      </label> : null}
      {err ? <p className="ln-nb-err" role="alert" data-testid="nb-err">{err}</p> : null}
      {sending ? <div className="ln-nb-prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(send.part * 100)} aria-label="Đang gửi bài"><i style={{ width: `${Math.max(4, Math.round(send.part * 100))}%` }} /><span>Đang gửi {Math.round(send.part * 100)}%. Em đừng tắt trang nhé.</span></div>
        : files.length ? <Button size="xl" block icon={<Icon name="send" size={28} />} disabled={busy} onClick={submit} data-testid="nb-send">{err && tray.job ? 'Gửi lại' : 'Gửi bài'}</Button> : null}
    </section>
  );
}

function Preview({ f }: { f: DropUpload }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { if (f.kind !== 'am-thanh') return; const u = URL.createObjectURL(f.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [f]);
  if (f.thumb) return <img src={`data:image/jpeg;base64,${f.thumb}`} alt="" />;
  if (f.kind === 'am-thanh') return url ? <audio controls src={url} /> : null;
  return <span className="ln-nb-fic"><Icon name="scroll" size={34} /></span>;
}

function Recorder({ onDone, disabled }: { onDone: (b: Blob) => void; disabled: boolean }) {
  const rec = useAudioRecorder(600);
  const cant = recordProblem();
  const { blob, reset } = rec;
  const give = useRef(onDone);
  give.current = onDone;
  useEffect(() => { if (blob) { give.current(blob); reset(); } }, [blob, reset]);
  if (cant) return null;
  const on = rec.state === 'rec';
  return (
    <button type="button" className={on ? 'is-rec' : undefined} disabled={disabled || rec.state === 'asking'} onClick={() => { if (on) rec.stop(); else { sfx.tap(); void rec.start(); } }} data-testid="nb-rec">
      <Icon name={on ? 'stop' : 'mic'} size={36} /><strong>{on ? 'Dừng ghi' : rec.state === 'asking' ? 'Em bấm Cho phép…' : 'Ghi âm'}</strong>
      <small role="status">{on ? fmtDuration(rec.seconds) : rec.error ?? 'tối đa 10 phút'}</small>
    </button>
  );
}

function Sent({ item, canRemove, onView }: { item: MyDropItem; canRemove: boolean; onView: (f: DropFile) => void }) {
  const rm = useRemoveMyDrop();
  const [ask, setAsk] = useState(false);
  return (
    <article className="ln-nb-turn" data-testid="nb-turn">
      <header><strong>Lần {item.turn}</strong><small>{whenText(item.sentAt)}</small></header>
      <div className="ln-nb-thumbs">
        {item.files.map((f) => <button key={f.id} type="button" onClick={() => { sfx.tap(); onView(f); }} aria-label={`Xem tệp ${f.pos}`}>{f.thumb ? <img src={f.thumb} alt="" loading="lazy" /> : <Icon name={fileIcon(f.kind)} size={32} />}</button>)}
      </div>
      {item.note ? <p>“{item.note}”</p> : null}
      {rm.error ? <p className="ln-nb-err" role="alert">{(rm.error as Error).message}</p> : null}
      {!canRemove ? null : ask ? (
        <div className="ln-nb-ask"><span>Gỡ bài này? Thầy/cô sẽ không thấy bài nữa.</span>
          <Button variant="danger" disabled={rm.isPending} onClick={() => rm.mutate(item.id)} data-testid="nb-remove-yes">Gỡ bài</Button><Button variant="secondary" onClick={() => setAsk(false)}>Giữ lại</Button></div>
      ) : <button type="button" className="ln-nb-link" onClick={() => setAsk(true)} data-testid="nb-remove">Gỡ bài này</button>}
    </article>
  );
}

function Viewer({ f, onClose }: { f: DropFile; onClose: () => void }) {
  const q = useDropFile(f);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', k);
    box.current?.querySelector('button')?.focus();
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div ref={box} className="ln-nb-view" role="dialog" aria-modal="true" aria-label="Xem bài đã nộp" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <Button icon={<Icon name="close" size={26} />} variant="secondary" aria-label="Đóng" onClick={onClose} className="ln-nb-view__x" />
      {q.error ? <p className="ln-nb-err" role="alert">{(q.error as Error).message}</p> : !q.url ? <p className="ln-nb-view__wait">Đang mở…</p>
        : f.kind === 'anh' ? <img src={q.url} alt="Bài em đã nộp" /> : f.kind === 'am-thanh' ? <audio controls autoPlay src={q.url} />
          : <a className="k-btn k-btn--primary k-btn--lg" href={q.url} download={f.name || 'bai-nop.pdf'}><span className="k-btn__label">Tải tệp PDF về máy</span></a>}
    </div>
  );
}
