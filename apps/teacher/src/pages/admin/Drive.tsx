/** Quản trị → Lưu trữ → Google Drive chứa bài của học sinh (docs/NOP_BAI.md): nối, xem dung lượng, gửi thử, ngắt. Ảnh bài làm tự chuyển, không có việc cho quản trị. */
import { useEffect, useState } from 'react';
import { fmtBytes } from '@openedu/contracts';
import { preloadGoogle, useDriveAction, useDriveInfo } from '@openedu/data';
import { Btn, ConfirmBar, ErrorNote, Loading } from '../../components/common';
import { fmtDate, fmtDateTime } from '../../lib/format';

const FULL = 0.9;

export function DriveCard() {
  const q = useDriveInfo();
  const { connect, disconnect, test } = useDriveAction();
  const [ask, setAsk] = useState(false);
  const d = q.data;
  const canConnect = !!d && !d.missing && d.configured && !d.connected;
  useEffect(() => { if (canConnect) preloadGoogle(); }, [canConnect]);
  const other = (connect.error as { code?: string } | null)?.code === 'other_account';
  const w = d?.work;
  const share = d?.limit ? (d.usage ?? 0) / d.limit : 0;
  const store = w?.storeRoom ? (w.storeUsed ?? 0) / w.storeRoom : 0;
  return (
    <section className="tc-card ad-drive" data-testid="drive-card">
      <div className="tc-row tc-wrap">
        <h2>Google Drive chứa bài của học sinh</h2>
        {d?.connected ? <span className="tc-chip tc-chip--ok" data-testid="drive-on">Đã nối</span> : d ? <span className="tc-chip tc-chip--warn" data-testid="drive-off">Chưa nối</span> : null}
      </div>
      <p className="tc-small tc-muted">Tệp gửi vào Hộp nộp bài nằm ở tài khoản Google này. Học sinh nộp xong thì ảnh câu tự luận, Bài viết, đề kiểm tra, bài vẽ và ghi âm tự sang đây, không ai phải bấm gì. {w?.clearAt ? 'Bản ở Supabase được giữ tới 22 giờ ngày cuối tháng rồi tự xoá; kho Supabase đầy 90% thì xoá sớm hơn. ' : ''}OPEN-EDU chỉ thấy các tệp do chính nó tạo, không đọc được tệp khác trong Drive.</p>
      {q.isLoading ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {d?.missing ? <div className="tc-alert tc-alert--warn"><span>{d.lastError ?? 'Máy chủ nhận bài chưa được bật.'}</span></div>
        : d && !d.configured ? <div className="tc-alert tc-alert--warn" data-testid="drive-setup"><span>Máy chủ chưa có mã ứng dụng Google. Làm theo tài liệu “Nối Google Drive” (<b>docs/huong-dan/google-drive.md</b>), rồi quay lại đây.</span></div> : null}
      {d?.connected ? <>
        <dl className="ad-drive__facts">
          <div><dt>Tài khoản</dt><dd data-testid="drive-email">{d.email}</dd></div>
          <div><dt>Hộp nộp bài</dt><dd>{d.files} tệp, {fmtBytes(d.bytes)}</dd></div>
          {w ? <div><dt>Ảnh, ghi âm bài làm</dt><dd data-testid="drive-work">{w.files} tệp, {fmtBytes(w.bytes)}{w.waiting ? `, đang chuyển ${w.waiting} tệp` : ''}</dd></div> : null}
          {w?.clearAt ? <div><dt>Còn giữ ở Supabase</dt><dd data-testid="drive-kept">{w.kept ? `${w.kept} tệp, ${fmtBytes(w.keptBytes ?? 0)}, xoá ngày ${fmtDate(w.clearAt)}` : 'Không có tệp nào'}</dd></div> : null}
          {w?.storeRoom ? <div><dt>Kho Supabase đã dùng</dt><dd data-testid="drive-store">{fmtBytes(w.storeUsed ?? 0)} / {fmtBytes(w.storeRoom)}</dd></div> : null}
          {d.usage != null ? <div><dt>Google Drive đã dùng</dt><dd>{fmtBytes(d.usage)}{d.limit ? ` / ${fmtBytes(d.limit)}` : ''}</dd></div> : null}
          {d.lastOkAt ? <div><dt>Nhận bài gần nhất</dt><dd>{fmtDateTime(d.lastOkAt)}</dd></div> : null}
        </dl>
        {d.limit ? <span className="ad-st-bar ad-drive__bar" role="img" aria-label={`Đã dùng ${Math.round(share * 100)}% dung lượng`}><i style={{ width: `${Math.max(1, Math.min(100, Math.round(share * 100)))}%` }} /></span> : null}
        {share >= FULL ? <div className="tc-alert tc-alert--warn"><span>Drive sắp đầy. Dọn bớt tệp hoặc mua thêm dung lượng, nếu không học sinh sẽ không gửi được bài.</span></div> : null}
        {store >= FULL ? <div className="tc-alert tc-alert--warn" data-testid="drive-store-full"><span>Kho Supabase đã dùng {Math.round(store * 100)}%. {w?.kept ? 'Máy chủ đang tự xoá các ảnh đã có trên Google Drive.' : 'Ảnh đã có trên Google Drive được xoá hết rồi mà vẫn đầy: dọn bớt ảnh thảo luận, gói HTML5 hoặc nâng gói Supabase.'}</span></div> : null}
        {d.lastError ? <div className="tc-alert tc-alert--warn"><span>{d.lastError}</span></div> : null}
        {w?.failed ? <div className="tc-alert tc-alert--warn" data-testid="drive-work-failed"><span>{w.failed} tệp bài làm thử nhiều lần chưa chuyển được{w.error ? ` (${w.error.replace(/\.$/, '')})` : ''}. Các tệp này vẫn xem được, mỗi ngày máy chủ tự thử lại.</span></div> : null}
        {ask ? <ConfirmBar text="Ngắt Google Drive? Học sinh không gửi được vào Hộp nộp bài, và không ai mở được các tệp đã nằm trên Drive, tới khi nối lại đúng tài khoản này." confirmLabel="Ngắt" busy={disconnect.isPending} onCancel={() => setAsk(false)} onConfirm={() => disconnect.mutate(undefined, { onSuccess: () => setAsk(false) })} /> : (
          <div className="tc-row tc-wrap">
            <Btn icon="send" disabled={test.isPending} onClick={() => test.mutate()} data-testid="drive-test">{test.isPending ? 'Đang gửi thử…' : 'Gửi thử một tệp'}</Btn>
            <Btn kind="ghost" onClick={() => setAsk(true)} data-testid="drive-disconnect">Ngắt kết nối</Btn>
          </div>
        )}
        {test.isSuccess ? <div className="tc-alert tc-alert--ok" role="status" data-testid="drive-tested"><span>{test.data ? 'Gửi được. Máy học sinh gửi tệp thẳng lên Google Drive.' : 'Kho dùng được. Trình duyệt này không gửi thẳng lên Google được nên tệp sẽ đi qua máy chủ OPEN-EDU, chậm hơn một chút.'}</span></div> : null}
      </> : null}
      {canConnect ? <>
        {d.lastError ? <div className="tc-alert tc-alert--warn"><span>{d.lastError}</span></div> : null}
        {d.email ? <p className="tc-small">Lần trước dùng tài khoản <b>{d.email}</b>. Nối lại đúng tài khoản này thì mở được các bài đã nộp.</p> : null}
        {w?.waiting ? <p className="tc-small">{w.waiting} ảnh, ghi âm bài làm đang nằm trên máy chủ. Nối Google Drive xong, các tệp này tự chuyển sang.</p> : null}
        <div className="tc-row tc-wrap">
          <Btn kind="primary" icon="check" disabled={connect.isPending} onClick={() => connect.mutate({ loginHint: d.email ?? undefined })} data-testid="drive-connect">{connect.isPending ? 'Đang mở Google…' : d.email ? 'Nối lại Google Drive' : 'Nối Google Drive'}</Btn>
          <span className="tc-small tc-muted">Google hỏi quyền thì đánh dấu đủ các ô.</span>
        </div>
      </> : null}
      {other ? <ConfirmBar text={`${(connect.error as Error).message} Vẫn đổi sang tài khoản khác?`} confirmLabel="Đổi tài khoản" busy={connect.isPending} onCancel={() => connect.reset()} onConfirm={() => connect.mutate({ change: true })} />
        : <ErrorNote error={connect.error} />}
      <ErrorNote error={disconnect.error ?? test.error} />
    </section>
  );
}
