/** Quản trị → Nhật ký, thùng rác, lỗi app (docs/QUAN_TRI.md). */
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useAdminDo, useAdminErrors, useAdminLog } from '@openedu/data';
import { Btn, ConfirmBar, Empty, ErrorNote, Loading, PageHead, Seg } from '../../../components/common';
import { fmtDateTime } from '../../../lib/format';
import { DoNote, LogList } from './chung';

type Tab = 'nhat-ky' | 'thung-rac' | 'loi';
const SUB: Record<Tab, string> = {
  'nhat-ky': 'Những gì quản trị đã đổi, giữ 400 ngày. Bấm Hoàn tác để trả về như trước.',
  'thung-rac': 'Mục đã xoá ở trang Nội dung toàn trường nằm đây 60 ngày. Khôi phục thì trở lại đủ cả bài làm của học sinh.',
  loi: 'Lỗi hai app tự gửi về khi chạy trên máy thầy cô, học sinh. Gửi danh sách này cho người làm phần mềm khi cần.',
};

export default function NhatKy() {
  const [sp, setSp] = useSearchParams();
  const the = sp.get('the');
  const tab: Tab = the === 'thung-rac' || the === 'loi' ? the : 'nhat-ky';
  const act = useAdminDo();
  return (
    <div className="tc-page">
      <PageHead title="Nhật ký, thùng rác" sub={SUB[tab]} actions={<Seg<Tab> label="Xem" value={tab} onChange={(v) => setSp(v === 'nhat-ky' ? {} : { the: v }, { replace: true })} options={[{ value: 'nhat-ky', label: 'Nhật ký' }, { value: 'thung-rac', label: 'Thùng rác' }, { value: 'loi', label: 'Lỗi app' }]} />} />
      <DoNote act={act} />
      {tab === 'loi' ? <Errors act={act} /> : <Log key={tab} trash={tab === 'thung-rac'} act={act} />}
    </div>
  );
}

function Log({ trash, act }: { trash: boolean; act: ReturnType<typeof useAdminDo> }) {
  const [limit, setLimit] = useState(40);
  const q = useAdminLog({ trash, limit });
  const [ask, setAsk] = useState<number | null>(null);
  const rows = q.data ?? [];
  return (
    <section className="tc-card">
      {q.isPending ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.data && !rows.length ? <Empty icon={trash ? 'trash' : 'clock'} title={trash ? 'Thùng rác trống' : 'Chưa có thay đổi nào'} /> : null}
      {ask !== null ? <ConfirmBar text={`Xoá hẳn “${rows.find((r) => r.id === ask)?.title ?? ''}”? Không lấy lại được nữa.`} confirmLabel="Xoá hẳn" busy={act.busy} onCancel={() => setAsk(null)} onConfirm={() => void act.run('Đã xoá hẳn.', (s) => s.purge([ask]), false).then(() => setAsk(null))} /> : null}
      <LogList rows={rows} act={act} trash={trash ? (r) => <Btn size="sm" kind="danger" icon="trash" disabled={act.busy} onClick={() => setAsk(r.id)} data-testid="qt-purge">Xoá hẳn</Btn> : undefined} />
      {rows.length >= limit && limit < 200 ? <div className="qt-more"><Btn onClick={() => setLimit(200)}>Xem thêm</Btn></div> : null}
    </section>
  );
}

function Errors({ act }: { act: ReturnType<typeof useAdminDo> }) {
  const q = useAdminErrors();
  const [ask, setAsk] = useState(false);
  const rows = q.data ?? [];
  // Gộp các lỗi giống nhau.
  const groups = [...rows.reduce((m, r) => { const k = `${r.app}|${r.message}`; m.set(k, [...(m.get(k) ?? []), r]); return m; }, new Map<string, typeof rows>()).values()];
  return (
    <section className="tc-card">
      {q.isPending ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {q.data && !rows.length ? <Empty icon="check" title="Không có lỗi nào" /> : null}
      {rows.length ? (ask ? <ConfirmBar text={`Xoá danh sách ${rows.length} lỗi?`} confirmLabel="Xoá" busy={act.busy} onCancel={() => setAsk(false)} onConfirm={() => void act.run('Đã dọn danh sách lỗi.', (s) => s.clearErrors(), false).then(() => setAsk(false))} />
        : <div className="tc-row"><span className="tc-muted">{rows.length} lần, {groups.length} loại lỗi</span><span className="tc-spacer" /><Btn size="sm" icon="trash" onClick={() => setAsk(true)}>Dọn danh sách</Btn></div>) : null}
      <ul className="tc-list">
        {groups.map((g) => {
          const r = g[0]!;
          return (
            <li key={r.id} className="qt-log__row">
              <div className="qt-log__main">
                <p><b>{r.app === 'teacher' ? 'App giáo viên' : r.app === 'learner' ? 'App học sinh' : 'Màn hình lớp'}</b>{g.length > 1 ? ` · ${g.length} lần` : ''}</p>
                <p className="tc-small qt-break">{r.message}</p>
                <p className="tc-small tc-muted qt-break">{fmtDateTime(r.at)}{r.who ? ` · ${r.who}` : ''}{r.url ? ` · ${r.url.replace(/^https?:\/\/[^/]+/, '')}` : ''}{r.version ? ` · bản ${r.version}` : ''}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
