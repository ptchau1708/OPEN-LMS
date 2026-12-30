/**
 * Bài nộp & lưu trữ (docs/LUU_TRU.md): xem bài nộp theo bài (nhiều HS) hoặc theo học sinh (nhiều bài), dung lượng ảnh,
 * tải bài làm cả lớp về máy (tệp nén: ảnh / chữ từng em + đề bài + bảng chấm Excel), tải lên bảng chấm,
 * xoá ảnh bài làm (giữ mức, điểm, nhận xét) hoặc xoá hẳn nhiều bài một lần.
 */
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { fmtBytes, isNoScore, TT27_LEVEL_LABEL, type Profile, type Rubric, type SubmissionDetail, type WorkTask } from '@openedu/contracts';
import { fmtScore, isLegacyTaskId, useClearSubmissionFiles, useRemoveSubmissions, useRubrics, useSubmissionFileInfo, useSubmissions, useWorkTasks } from '@openedu/data';
import { Btn, ConfirmBar, Empty, ErrorNote, Loading, PageHead, Seg } from '../../components/common';
import { ClassPicker, LevelBadge, StatusChip, useClassPick, useRoster } from '../../lib/assess';
import { cx, fmtDateTime, relTime } from '../../lib/format';
import { downloadBytes, errText, loadImportLib, todayStamp } from '../itembank/lib';
import { NoticeBar, useRutXoa, type GivenNotice } from '../assign/RutXoa';
import { GradeSheetUpload } from './GradeSheetUpload';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Ảnh bài làm → byte (dataURL hoặc URL có ký). */
async function imageData(url: string): Promise<Uint8Array> {
  if (url.startsWith('data:')) {
    const b64 = url.slice(url.indexOf(',') + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
const extOf = (url: string): string => (url.startsWith('data:image/png') || /\.png(\?|$)/i.test(url) ? 'png' : /\.svg(\?|$)/i.test(url) ? 'svg' : /\.webp(\?|$)/i.test(url) ? 'webp' : 'jpg');
const enc = (s: string) => new TextEncoder().encode(s.replace(/\r?\n/g, '\r\n'));

export default function Submissions({ user }: { user: Profile }) {
  const { list: classes, cls, classId, setClassId, classes: cq } = useClassPick(user);
  const [sp, setSp] = useSearchParams();
  const by: 'bai' | 'hs' = sp.get('xem') === 'hs' ? 'hs' : 'bai';
  const setParam = (k: string, v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const tasks = useWorkTasks(classId ? { classId } : undefined);
  const subs = useSubmissions(classId ? { classId } : undefined);
  const rubrics = useRubrics();
  const { roster } = useRoster(cls);
  const taskId = sp.get('bai') ?? tasks.data?.[0]?.id ?? '';
  const studentId = sp.get('hs') ?? roster[0]?.id ?? '';
  const task = tasks.data?.find((t) => t.id === taskId);
  const [notice, setNotice] = useState<GivenNotice | null>(null);
  const { buttons, ask: askRemove } = useRutXoa({
    t: { kind: 'work', id: taskId, title: task?.title ?? '', ...(task?.withdrawnAt ? { withdrawnAt: task.withdrawnAt } : {}) },
    me: user, onNotice: setNotice, onDeleted: () => setParam('bai', ''), ...(isLegacyTaskId(taskId) ? { only: 'xoa' as const } : {}),
  });
  const rubricOf = (t?: WorkTask): Rubric | undefined => rubrics.data?.find((r) => r.id === t?.rubricId);
  const rubric = rubricOf(task);

  const rows: SubmissionDetail[] = useMemo(() => {
    const all = subs.data ?? [];
    const order = new Map(roster.map((r, i) => [r.id, i]));
    return by === 'bai'
      ? all.filter((s) => s.taskId === taskId).sort((a, b) => (order.get(a.studentId) ?? 999) - (order.get(b.studentId) ?? 999) || b.createdAt.localeCompare(a.createdAt))
      : all.filter((s) => s.studentId === studentId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [subs.data, by, taskId, studentId, roster]);
  const ids = useMemo(() => rows.map((s) => s.id), [rows]);
  const info = useSubmissionFileInfo(ids);
  const usage = (s: SubmissionDetail) => info.data?.[s.id] ?? { files: s.images.length, bytes: 0 };
  const sumBytes = (list: SubmissionDetail[]) => list.reduce((a, s) => a + usage(s).bytes, 0);
  const sumFiles = (list: SubmissionDetail[]) => list.reduce((a, s) => a + usage(s).files, 0);

  const [picked, setPicked] = useState<string[]>([]);
  const pickedRows = rows.filter((s) => picked.includes(s.id));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const missing = by === 'bai' ? roster.filter((r) => (!task?.studentIds.length || task.studentIds.includes(r.id)) && !rows.some((s) => s.studentId === r.id)) : [];

  const clear = useClearSubmissionFiles();
  const remove = useRemoveSubmissions();
  const [ask, setAsk] = useState<null | 'clear' | 'remove'>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [upload, setUpload] = useState(false);

  const doClear = () => clear.mutate(picked, {
    onSuccess: (r) => { setAsk(null); setPicked([]); setToast({ text: `Đã xoá ${r.files} ảnh của ${r.cleared} bài. Mức, điểm, nhận xét vẫn giữ.` }); },
    onError: (e) => { setAsk(null); setToast({ text: errText(e), error: true }); },
  });
  const doRemove = () => remove.mutate(picked, {
    onSuccess: (r) => { setAsk(null); setPicked([]); setToast({ text: `Đã xoá hẳn ${r.removed} bài nộp (${r.files} ảnh).` }); },
    onError: (e) => { setAsk(null); setToast({ text: errText(e), error: true }); },
  });

  /** Tải về: tệp nén ảnh / chữ / nhận xét từng bài (+ đề bài, bảng chấm khi xem theo bài). */
  const download = async (list: SubmissionDetail[], withSheet: boolean) => {
    setBusy('Đang chuẩn bị…');
    setToast(null);
    try {
      const lib = await loadImportLib();
      const entries: { path: string; data: Uint8Array; store?: boolean }[] = [];
      const fails: string[] = [];
      const total = list.reduce((a, s) => a + s.images.length, 0);
      let done = 0;
      const nameOf = (s: SubmissionDetail) => roster.find((r) => r.id === s.studentId)?.name ?? s.studentName ?? 'Hoc sinh';
      const taskOf = (s: SubmissionDetail) => tasks.data?.find((t) => t.id === s.taskId);
      const seen = new Map<string, number>();
      for (const s of list) {
        const t = taskOf(s);
        const no = by === 'bai' ? String((roster.findIndex((r) => r.id === s.studentId) + 1) || 99).padStart(2, '0') : '';
        let folder = by === 'bai' ? `${no}_${lib.safeFileName(nameOf(s), 40)}` : lib.safeFileName(t?.title ?? s.taskTitle ?? 'Bai', 50);
        const k = (seen.get(folder) ?? 0) + 1;
        seen.set(folder, k);
        if (k > 1) folder += `_lan-${k}`;
        for (let i = 0; i < s.images.length; i++) {
          const im = s.images[i]!;
          setBusy(`Đang tải ảnh ${++done}/${total}…`);
          try { entries.push({ path: `${folder}/trang-${i + 1}.${extOf(im.url)}`, data: await imageData(im.url), store: true }); } catch { fails.push(`${folder}/trang-${i + 1}`); }
        }
        if (s.text?.trim()) entries.push({ path: `${folder}/bai-danh-may.txt`, data: enc(s.text) });
        if (s.filesClearedAt && !s.images.length) entries.push({ path: `${folder}/anh-da-xoa.txt`, data: enc(`Ảnh bài làm đã được xoá ngày ${fmtDateTime(s.filesClearedAt)} (giữ mức, điểm, nhận xét).`) });
        const fb = lib.feedbackText(s, rubricOf(t));
        if (fb) entries.push({ path: `${folder}/nhan-xet.txt`, data: enc(fb) });
      }
      if (by === 'bai' && task) {
        entries.push({ path: '00_de-bai.txt', data: enc(`${task.title}\n\n${task.prompt.text}`) });
        if (withSheet) {
          const sheet = lib.buildGradeSheet({ taskTitle: task.title, className: cls?.name, rubric, rows: lib.gradeSheetRows(roster.filter((r) => !task.studentIds.length || task.studentIds.includes(r.id)), rows) });
          entries.push({ path: `00_bang-cham_${lib.safeFileName(task.title, 40)}.xlsx`, data: sheet });
        }
      }
      if (fails.length) entries.push({ path: '00_anh-chua-tai-duoc.txt', data: enc(`Các ảnh sau chưa tải được (mạng chập chờn hoặc ảnh đã bị xoá):\n${fails.join('\n')}`) });
      setBusy('Đang nén…');
      const zip = lib.buildZip(entries);
      const base = by === 'bai' ? `bai-lam_${lib.safeFileName(task?.title ?? 'bai', 40)}_lop-${lib.safeFileName(cls?.name ?? '', 10)}` : `bai-lam_${lib.safeFileName(roster.find((r) => r.id === studentId)?.name ?? 'hoc-sinh', 40)}`;
      downloadBytes(zip, `${base}_${todayStamp()}.zip`, 'application/zip');
      setToast({ text: `Đã tải ${list.length} bài (${entries.filter((e) => e.store).length} ảnh)${withSheet ? ' kèm bảng chấm Excel' : ''}.${fails.length ? ` ${fails.length} ảnh chưa tải được — xem tệp 00_anh-chua-tai-duoc.txt.` : ''}`, error: fails.length > 0 });
    } catch (e) {
      setToast({ text: errText(e), error: true });
    } finally {
      setBusy(null);
    }
  };
  const downloadSheet = async () => {
    if (!task) return;
    try {
      const lib = await loadImportLib();
      const sheet = lib.buildGradeSheet({ taskTitle: task.title, className: cls?.name, rubric, rows: lib.gradeSheetRows(roster.filter((r) => !task.studentIds.length || task.studentIds.includes(r.id)), rows) });
      downloadBytes(sheet, `bang-cham_${lib.safeFileName(task.title, 40)}_lop-${lib.safeFileName(cls?.name ?? '', 10)}.xlsx`, XLSX);
    } catch (e) { setToast({ text: errText(e), error: true }); }
  };

  const noScoreOf = (s: SubmissionDetail) => isNoScore(rubricOf(tasks.data?.find((t) => t.id === s.taskId)));
  const result = (s: SubmissionDetail) => {
    const g = s.final ?? s.grade;
    if (!g) return <LevelBadge />;
    return <span className="tc-row"><LevelBadge level={g.level} />{noScoreOf(s) ? <small className="tc-muted">{TT27_LEVEL_LABEL[g.level]}</small> : <span><b>{fmtScore(g.total)}</b><small className="tc-muted">/{g.max}</small></span>}</span>;
  };
  const allPicked = rows.length > 0 && rows.every((s) => picked.includes(s.id));

  return (
    <div className="tc-page tc-subs">
      <PageHead title="Bài nộp & lưu trữ" sub="Tải bài làm cả lớp về máy (kèm bảng chấm Excel), chấm tay rồi tải bảng chấm lên một lần. Xoá ảnh bài làm cũ cho nhẹ dung lượng — vẫn giữ mức, điểm, nhận xét." actions={<>
        <ClassPicker list={classes} value={classId} onChange={(id) => { setPicked([]); setClassId(id); }} />
        <Link className="tc-btn tc-btn--ghost" to={`/cham-bai?lop=${classId}`}>Về Chấm bài</Link>
      </>} />
      <div className="tc-filters tc-card tc-card--flat">
        <Seg label="Xem theo" value={by} onChange={(v) => { setPicked([]); setParam('xem', v === 'hs' ? 'hs' : ''); }} options={[{ value: 'bai' as const, label: 'Theo bài (cả lớp)' }, { value: 'hs' as const, label: 'Theo học sinh' }]} />
        {by === 'bai' ? (
          <select className="tc-input" aria-label="Chọn bài" value={taskId} onChange={(e) => { setPicked([]); setParam('bai', e.target.value); }} data-testid="subs-task">
            {(tasks.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        ) : (
          <select className="tc-input" aria-label="Chọn học sinh" value={studentId} onChange={(e) => { setPicked([]); setParam('hs', e.target.value); }} data-testid="subs-student">
            {roster.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <span className="tc-small tc-muted" data-testid="subs-summary">{rows.length} bài nộp · {sumFiles(rows)} ảnh{info.data ? ` · ${fmtBytes(sumBytes(rows))}` : ''}</span>
      </div>

      {by === 'bai' && task ? (
        <div className="tc-subs__tools tc-card tc-card--flat" role="group" aria-label="Tải bài làm và bảng chấm">
          <Btn kind="primary" icon="download" disabled={!!busy || !rows.length} onClick={() => void download(rows, true)} data-testid="subs-zip-all">Tải bài làm cả lớp (.zip + bảng chấm)</Btn>
          <Btn icon="download" disabled={!!busy} onClick={() => void downloadSheet()} data-testid="subs-sheet">Chỉ tải bảng chấm (Excel)</Btn>
          <Btn icon="pencil" disabled={!!busy} onClick={() => setUpload(true)} data-testid="subs-upload">Tải lên bảng chấm</Btn>
          <span className="tc-ebar__spacer" />
          {buttons}
          <span className="tc-small tc-muted">Chấm tay trên bảng chấm (mức T/H/C{isNoScore(rubric) ? '' : ', điểm'}, nhận xét) rồi tải lên: máy lưu &amp; duyệt cho nhiều em một lần.</span>
        </div>
      ) : null}
      {by === 'bai' && task ? askRemove : null}
      <NoticeBar notice={notice} onNotice={setNotice} />
      {by === 'bai' && task?.withdrawnAt && !notice ? <div className="tc-alert tc-alert--warn" role="status" data-testid="withdrawn-note">Bài đã rút lại lúc {fmtDateTime(task.withdrawnAt)}: học sinh không thấy đề bài, bài đã nộp vẫn giữ.</div> : null}
      {busy ? <div className="tc-alert tc-alert--info" role="status">{busy}</div> : null}
      {toast ? <div className={cx('tc-alert', toast.error ? 'tc-alert--error' : 'tc-alert--ok')} role="status" data-testid="subs-toast"><span>{toast.text}</span><Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => setToast(null)} /></div> : null}
      <ErrorNote error={cq.error ?? subs.error ?? tasks.error ?? info.error} onRetry={() => { void subs.refetch(); void info.refetch(); }} />

      {cq.isLoading || subs.isLoading || tasks.isLoading ? <Loading /> : !cls ? <Empty icon="team" title="Chưa có lớp nào" /> : by === 'bai' && !task ? (
        <Empty icon="pencil" title="Lớp chưa có bài viết nào"><Link to={`/bai-viet?lop=${classId}`}>Giao bài viết</Link></Empty>
      ) : (
        <>
          {picked.length ? (
            <div className="tc-qbbar tc-subs__bar" data-testid="subs-bar">
              <strong className="tc-small">Đã chọn {picked.length} bài · {sumFiles(pickedRows)} ảnh{info.data ? ` · ${fmtBytes(sumBytes(pickedRows))}` : ''}</strong>
              <Btn size="sm" kind="ghost" onClick={() => setPicked([])}>Bỏ chọn</Btn>
              <span className="tc-ebar__spacer" />
              <Btn size="sm" icon="download" disabled={!!busy} onClick={() => void download(pickedRows, false)} data-testid="subs-zip">Tải về (.zip)</Btn>
              <Btn size="sm" icon="trash" disabled={!sumFiles(pickedRows) || clear.isPending} onClick={() => setAsk('clear')} data-testid="subs-clear" title="Xoá ảnh bài làm, giữ mức, điểm, nhận xét và chữ đánh máy">Xoá ảnh, giữ kết quả</Btn>
              <Btn size="sm" kind="danger" icon="trash" disabled={remove.isPending} onClick={() => setAsk('remove')} data-testid="subs-remove">Xoá hẳn</Btn>
            </div>
          ) : null}
          {ask === 'clear' ? <ConfirmBar text={`Xoá ${sumFiles(pickedRows)} ảnh của ${picked.length} bài? Mức, điểm, nhận xét và chữ đánh máy vẫn giữ; học sinh, phụ huynh vẫn xem được kết quả nhưng không xem lại được ảnh. Không hoàn tác được.`} confirmLabel="Xoá ảnh" busy={clear.isPending} onCancel={() => setAsk(null)} onConfirm={doClear} /> : null}
          {ask === 'remove' ? <ConfirmBar text={`Xoá hẳn ${picked.length} bài nộp? Mất cả ảnh, mức, điểm, nhận xét; hồ sơ học sinh không còn các bài này. Không hoàn tác được — nên tải về máy trước.`} confirmLabel="Xoá hẳn" busy={remove.isPending} onCancel={() => setAsk(null)} onConfirm={doRemove} /> : null}

          {!rows.length ? <Empty icon="pencil" title={by === 'bai' ? 'Chưa có em nào nộp bài này' : 'Em này chưa nộp bài nào'} /> : (
            <section className="tc-card tc-card--flush">
              <table className="tc-table tc-subs__table" data-testid="subs-table">
                <thead>
                  <tr>
                    <th className="tc-subs__check"><input type="checkbox" aria-label="Chọn tất cả" checked={allPicked} onChange={(e) => setPicked(e.target.checked ? ids : [])} data-testid="subs-all" /></th>
                    <th>{by === 'bai' ? 'Học sinh' : 'Bài'}</th>
                    <th>Trạng thái</th>
                    <th>Kết quả</th>
                    <th className="ad-num">Ảnh</th>
                    <th className="ad-num">Dung lượng</th>
                    <th>Nộp lúc</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const u = usage(s);
                    const label = by === 'bai' ? (roster.find((r) => r.id === s.studentId)?.name ?? s.studentName ?? 'Học sinh') : (s.taskTitle ?? 'Bài');
                    return (
                      <tr key={s.id} className={cx(picked.includes(s.id) && 'is-picked')} data-testid="subs-row">
                        <td className="tc-subs__check"><input type="checkbox" aria-label={`Chọn bài của ${label}`} checked={picked.includes(s.id)} onChange={() => toggle(s.id)} /></td>
                        <td><strong>{label}</strong>{s.submittedBy === 'teacher' ? <small className="tc-muted"> · GV nộp hộ</small> : null}</td>
                        <td><StatusChip status={s.status} /></td>
                        <td>{result(s)}</td>
                        <td className="ad-num">{s.filesClearedAt && !s.images.length ? <span className="tc-chip" title={`Đã xoá ảnh ${fmtDateTime(s.filesClearedAt)}`}>Đã xoá ảnh</span> : u.files || '—'}</td>
                        <td className="ad-num">{u.files ? (info.data ? fmtBytes(u.bytes) : '…') : '—'}</td>
                        <td className="tc-small" title={fmtDateTime(s.createdAt)}>{relTime(s.createdAt)}</td>
                        <td><Link className="tc-btn tc-btn--sm tc-btn--ghost" to={`/cham-bai/${s.id}?lop=${classId}`}>Mở</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
          {missing.length ? <p className="tc-small tc-muted" data-testid="subs-missing">Chưa nộp ({missing.length}): {missing.map((r) => r.name).join(', ')}. Có thể chấm bài trên giấy của các em này bằng bảng chấm (máy tạo bài nộp hộ).</p> : null}
        </>
      )}
      {upload && task ? <GradeSheetUpload user={user} task={task} className={cls?.name} rubric={rubric} roster={roster} subs={(subs.data ?? []).filter((s) => s.taskId === task.id)} onClose={() => setUpload(false)} onDone={(text) => setToast({ text })} /> : null}
    </div>
  );
}
