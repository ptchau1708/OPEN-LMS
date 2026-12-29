import { useState } from 'react';
import { importSampleContent, useCurrentUser, useDataSource, useItems, type ImportProgress, type ImportReport } from '@openedu/data';
import { Btn, ErrorNote } from '../../components/common';

/* ======================= Kho nội dung mẫu ======================= */
export function SampleContent() {
  const ds = useDataSource();
  const me = useCurrentUser().data;
  const items = useItems({});
  const [prog, setProg] = useState<ImportProgress | null>(null);
  const [rep, setRep] = useState<ImportReport | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [ask, setAsk] = useState(false);
  const busy = !!prog && !rep && !err;
  const run = async () => {
    if (!me) return;
    setAsk(false); setRep(null); setErr(null); setProg({ done: 0, total: 1, label: 'Chuẩn bị' });
    try { setRep(await importSampleContent(ds, me.id, setProg)); void items.refetch(); } catch (e) { setErr(e); }
  };
  return (
    <section className="tc-card tc-stack">
      <header className="tc-card__head"><h2 className="ad-h2">Kho nội dung mẫu</h2></header>
      <p className="tc-muted">Nạp khoảng 120 câu hỏi mẫu (Toán, Tiếng Việt, Tự nhiên và Xã hội, Tiếng Anh lớp 1–5, đã gắn mã kĩ năng), 6 bài giảng mẫu và tiêu chí chấm bài viết vào Ngân hàng câu hỏi. Chạy lại không tạo bản trùng. Thầy/cô sửa, xóa hoặc thêm câu của mình sau.</p>
      <p className="tc-small">Ngân hàng hiện có: <strong>{items.isLoading ? '…' : (items.data?.length ?? 0)}{(items.data?.length ?? 0) >= 500 ? '+' : ''}</strong> câu hỏi.</p>
      <ErrorNote error={err} />
      {busy && prog ? (
        <div role="status"><progress max={prog.total} value={prog.done} style={{ width: '100%' }} /><p className="tc-small tc-muted">{prog.label}: {prog.done}/{prog.total}. Đừng đóng trang.</p></div>
      ) : null}
      {rep ? (
        <div className={rep.failed.length ? 'tc-alert tc-alert--error' : 'tc-alert tc-alert--ok'}>
          <span>Đã nạp {rep.items} câu hỏi, {rep.lessons} bài giảng, {rep.rubrics} tiêu chí chấm.{rep.failed.length ? ` ${rep.failed.length} mục lỗi — mục đầu: ${rep.failed[0]!.id}: ${rep.failed[0]!.error}` : ''}</span>
        </div>
      ) : null}
      {ask ? (
        <div className="tc-row tc-wrap"><span>Nạp nội dung mẫu vào dữ liệu của trường?</span><Btn kind="primary" onClick={() => void run()}>Nạp</Btn><Btn onClick={() => setAsk(false)}>Thôi</Btn></div>
      ) : <div className="tc-row"><Btn icon="upload" disabled={busy || ds.mode === 'demo'} onClick={() => setAsk(true)}>{rep ? 'Nạp lại' : 'Nạp nội dung mẫu'}</Btn>{ds.mode === 'demo' ? <span className="tc-muted tc-small">Chế độ demo đã có sẵn nội dung mẫu.</span> : null}</div>}
    </section>
  );
}
