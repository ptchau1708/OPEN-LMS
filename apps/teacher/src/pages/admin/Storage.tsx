/**
 * Quản trị → Lưu trữ (docs/LUU_TRU.md): dung lượng ảnh bài nộp + ảnh thảo luận theo từng tài khoản GV
 * (gồm HS các lớp GV phụ trách), tệp mồ côi (bài / thảo luận đã xoá) và dọn tệp mồ côi. Xuất Excel.
 */
import { useMemo, useState } from 'react';
import { fmtBytes, type TeacherStorageRow } from '@openedu/contracts';
import { useOrphanFiles, useRemoveOrphans, useStorageUsage } from '@openedu/data';
import { Btn, ConfirmBar, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { fmtDateTime, relTime } from '../../lib/format';
import { downloadBytes, errText, loadImportLib, todayStamp } from '../itembank/lib';
import { BackupCard } from './Backup';
import { DriveCard } from './Drive';
import '../../styles/admin.css';

type SortKey = 'totalBytes' | 'submissionBytes' | 'discussionBytes' | 'students' | 'submissions' | 'name';
const fold = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export default function AdminStorage() {
  const q = useStorageUsage();
  const [sort, setSort] = useState<SortKey>('totalBytes');
  const [search, setSearch] = useState('');
  const [showOrphans, setShowOrphans] = useState(false);
  const orphans = useOrphanFiles(showOrphans);
  const rm = useRemoveOrphans();
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const r = q.data;
  const rows = useMemo(() => {
    const f = fold(search.trim());
    const list = (r?.rows ?? []).filter((x) => !f || fold(`${x.name} ${x.username ?? ''}`).includes(f));
    return [...list].sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name, 'vi') : (b[sort] as number) - (a[sort] as number) || a.name.localeCompare(b.name, 'vi')));
  }, [r, sort, search]);
  const top = Math.max(1, ...rows.map((x) => x.totalBytes));

  const exportXlsx = async () => {
    if (!r) return;
    try {
      const lib = await loadImportLib();
      const head = ['Giáo viên', 'Tài khoản', 'Số lớp', 'Số HS', 'Bài viết', 'Bài nộp', 'Ảnh bài nộp', 'Dung lượng bài nộp (MB)', 'Ảnh thảo luận', 'Dung lượng thảo luận (MB)', 'Tổng (MB)', 'Tải lên gần nhất'];
      const mb = (n: number) => Math.round((n / 1048576) * 100) / 100;
      const data = rows.map((x) => [x.name, x.username ?? '', x.classes, x.students, x.tasks, x.submissions, x.submissionFiles, mb(x.submissionBytes), x.discussionFiles, mb(x.discussionBytes), mb(x.totalBytes), x.lastUpload ? fmtDateTime(x.lastUpload) : '']);
      data.push(['Tệp mồ côi (bài / thảo luận đã xoá)', '', '', '', '', '', r.orphan.files, mb(r.orphan.bytes), '', '', mb(r.orphan.bytes), '']);
      data.push(['TỔNG CẢ TRƯỜNG', '', '', '', '', '', r.total.files, mb(r.total.submissionBytes), '', mb(r.total.discussionBytes), mb(r.total.bytes), '']);
      downloadBytes(lib.writeXlsx([{ name: 'Lưu trữ theo GV', rows: [head, ...data], widths: [26, 16, 8, 8, 9, 9, 11, 14, 12, 14, 10, 18], headerRows: 1 }]), `luu-tru-theo-giao-vien_${todayStamp()}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    } catch (e) { setMsg(errText(e)); }
  };

  const th = (k: SortKey, label: string, num = true) => (
    <th className={num ? 'ad-num' : undefined} aria-sort={sort === k ? (k === 'name' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="ad-sortbtn" onClick={() => setSort(k)}>{label}{sort === k ? (k === 'name' ? ' ↑' : ' ↓') : ''}</button>
    </th>
  );

  return (
    <div className="tc-page ad-page ad-storage">
      <PageHead title="Lưu trữ" sub="Tải bản sao lưu dữ liệu. Dung lượng ảnh bài nộp và ảnh thảo luận theo từng tài khoản giáo viên — gồm ảnh của học sinh các lớp thầy/cô phụ trách." actions={<>
        <Btn icon="retry" onClick={() => void q.refetch()} disabled={q.isFetching}>{q.isFetching ? 'Đang tính…' : 'Tính lại'}</Btn>
        <Btn icon="download" disabled={!r} onClick={() => void exportXlsx()} data-testid="st-export">Xuất Excel</Btn>
      </>} />
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {msg ? <div className="tc-alert tc-alert--info" role="status">{msg}</div> : null}
      <DriveCard />
      <BackupCard />
      {q.isLoading ? <Loading label="Đang tính dung lượng…" /> : !r ? null : (
        <>
          <section className="ad-st-tiles" aria-label="Tổng cả trường">
            <div className="tc-card ad-st-tile"><span>Tổng dung lượng</span><strong data-testid="st-total">{fmtBytes(r.total.bytes)}</strong><small>{r.total.files} tệp trên máy chủ</small></div>
            <div className="tc-card ad-st-tile"><span>Ảnh bài nộp</span><strong>{fmtBytes(r.total.submissionBytes)}</strong></div>
            <div className="tc-card ad-st-tile"><span>Ảnh thảo luận</span><strong>{fmtBytes(r.total.discussionBytes)}</strong></div>
            {r.pupil ? <div className="tc-card ad-st-tile"><span>Ảnh tự luận, đề kiểm tra, ghi âm</span><strong>{fmtBytes(r.pupil.bytes)}</strong><small>{r.pupil.files} tệp học sinh gửi kèm câu trả lời</small></div> : null}
            <div className="tc-card ad-st-tile"><span>Tệp mồ côi</span><strong>{fmtBytes(r.orphan.bytes)}</strong><small>{r.orphan.files} tệp không còn bài nào dùng</small></div>
          </section>
          <p className="tc-small tc-muted">
            {r.estimated ? 'Bản dùng thử: dung lượng ảnh mẫu là ước tính. ' : ''}Tính lúc {fmtDateTime(r.generatedAt)}. Tệp đã chuyển sang Google Drive không tính ở đây. Lớp có nhiều thầy/cô thì ảnh của lớp tính cho mỗi người.
            Thầy/cô giảm dung lượng ở <b>Chấm bài → Bài nộp &amp; lưu trữ</b>: tải bài làm về máy rồi <b>xoá ảnh, giữ kết quả</b>.
          </p>
          <div className="tc-filters tc-card tc-card--flat">
            <input className="tc-input tc-filters__search" placeholder="Tìm giáo viên…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Tìm giáo viên" />
            <span className="tc-small tc-muted">{rows.length} tài khoản</span>
          </div>
          {!rows.length ? <Empty icon="user" title="Không có tài khoản giáo viên nào" /> : (
            <section className="tc-card tc-card--flush ad-st-wrap">
              <table className="tc-table ad-table" data-testid="st-table">
                <thead>
                  <tr>
                    {th('name', 'Giáo viên', false)}
                    <th className="ad-num">Lớp</th>
                    {th('students', 'HS')}
                    {th('submissions', 'Bài nộp')}
                    {th('submissionBytes', 'Ảnh bài nộp')}
                    {th('discussionBytes', 'Ảnh thảo luận')}
                    {th('totalBytes', 'Tổng')}
                    <th>Tải lên gần nhất</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x: TeacherStorageRow) => (
                    <tr key={x.teacherId} data-testid="st-row">
                      <td><strong>{x.name}</strong>{x.username ? <small className="tc-muted"> · {x.username}</small> : null}{x.role === 'admin' ? <span className="tc-chip">quản trị</span> : null}</td>
                      <td className="ad-num">{x.classes}</td>
                      <td className="ad-num">{x.students}</td>
                      <td className="ad-num">{x.submissions}</td>
                      <td className="ad-num">{fmtBytes(x.submissionBytes)}<small className="tc-muted"> · {x.submissionFiles} ảnh</small></td>
                      <td className="ad-num">{fmtBytes(x.discussionBytes)}<small className="tc-muted"> · {x.discussionFiles} ảnh</small></td>
                      <td className="ad-num ad-st-total">
                        <b>{fmtBytes(x.totalBytes)}</b>
                        <span className="ad-st-bar" aria-hidden="true"><i style={{ width: `${Math.max(x.totalBytes ? 2 : 0, Math.round((x.totalBytes / top) * 100))}%` }} /></span>
                      </td>
                      <td className="tc-small">{x.lastUpload ? <span title={fmtDateTime(x.lastUpload)}>{relTime(x.lastUpload)}</span> : <span className="tc-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="tc-card ad-st-orphan">
            <h2 className="tc-h3">Tệp mồ côi</h2>
            <p className="tc-small">Tệp còn lại của bài viết, câu trả lời, đề kiểm tra, thảo luận đã xoá (không ai xem được nữa): <b>{r.orphan.files} tệp · {fmtBytes(r.orphan.bytes)}</b>.</p>
            {r.orphan.files ? (
              showOrphans ? (
                orphans.isLoading ? <Loading /> : (
                  <>
                    <ErrorNote error={orphans.error ?? rm.error} />
                    <ul className="tc-small ad-st-files">{(orphans.data ?? []).slice(0, 30).map((f) => <li key={`${f.bucket}/${f.path}`}><code>{f.bucket}/{f.path}</code> · {fmtBytes(f.bytes)}</li>)}</ul>
                    {(orphans.data?.length ?? 0) > 30 ? <p className="tc-small tc-muted">… và {(orphans.data?.length ?? 0) - 30} tệp nữa.</p> : null}
                    {ask ? (
                      <ConfirmBar text={`Xoá ${orphans.data?.length ?? 0} tệp mồ côi? Không hoàn tác được.`} confirmLabel="Xoá tệp" busy={rm.isPending} onCancel={() => setAsk(false)}
                        onConfirm={() => rm.mutate(orphans.data ?? [], { onSuccess: (n) => { setAsk(false); setMsg(`Đã xoá ${n} tệp mồ côi.`); void q.refetch(); } })} />
                    ) : <Btn kind="danger" icon="trash" disabled={!orphans.data?.length} onClick={() => setAsk(true)}>Xoá {orphans.data?.length ?? 0} tệp mồ côi</Btn>}
                  </>
                )
              ) : <Btn icon="eye" onClick={() => setShowOrphans(true)}>Xem &amp; dọn tệp mồ côi</Btn>
            ) : <p className="tc-small tc-muted">Không có tệp mồ côi.</p>}
          </section>
        </>
      )}
    </div>
  );
}
