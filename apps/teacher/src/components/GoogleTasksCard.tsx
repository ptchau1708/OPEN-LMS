/**
 * Thẻ "Việc trên Google Tasks" ở Tổng quan (docs/GOOGLE_TASKS.md, docs/huong-dan/google-tasks.md).
 * Việc GV ghi trên điện thoại (Google Tasks, Gmail, Lịch Google) hiện ở đây; tự lấy lại mỗi 2 phút và khi quay lại tab.
 * Chỉ kết nối được bằng đúng email Google bắt buộc. Trường chưa cài Google → thẻ ẩn (quản trị thấy một dòng nhắc).
 * Đã cài mà máy chủ báo lỗi → thẻ nói rõ lỗi, không ẩn (mất mạng thì thôi: trang đã có lời báo mất mạng riêng).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Profile } from '@openedu/contracts';
import { Icon } from '@openedu/ui';
import {
  dueGroup, dueText, groupTasks, GTasksError, preloadGoogle, taskCounts, useConnectGTasks, useDataSource, useDisconnectGTasks,
  useGTasks, useGTasksDemoAccounts, useGTasksStatus, type GTask,
} from '@openedu/data';
import { Btn, Dialog, ErrorNote } from './common';
import { cx } from '../lib/format';

const SHOW = 8;
const SOURCE_LABEL: Record<NonNullable<GTask['source']>, string> = { gmail: 'Từ Gmail', docs: 'Từ Google Tài liệu', chat: 'Từ Google Chat' };

const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hhmm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '');

export function GoogleTasksCard({ user }: { user: Profile }) {
  const status = useGTasksStatus();
  const s = status.data;
  if (!s) {
    const e = status.error;
    if (!e || (e instanceof GTasksError && e.code === 'network')) return null;
    return (
      <section className="gt-card" aria-labelledby="gt-h" data-testid="gtasks-error">
        <header className="gt-head"><h2 id="gt-h">Việc của tôi trên Google Tasks</h2></header>
        <ErrorNote error={e} onRetry={() => void status.refetch()} />
      </section>
    );
  }
  if (!s.configured) {
    return user.role === 'admin' ? (
      <p className="gt-off tc-muted tc-small" data-testid="gtasks-off">
        <Icon name="check" size={14} /> Google Tasks chưa bật cho trường — xem tài liệu “Kết nối Google Tasks” (docs/huong-dan/google-tasks.md) để cài một lần.
      </p>
    ) : null;
  }
  return (
    <section className="gt-card" aria-labelledby="gt-h" data-testid="gtasks">
      {s.connected ? <Connected email={s.googleEmail ?? ''} /> : <Connect expectedEmail={s.expectedEmail} emailFrom={s.emailFrom} />}
    </section>
  );
}

/* ---------- chưa kết nối ---------- */
function Connect({ expectedEmail, emailFrom }: { expectedEmail: string | null; emailFrom: 'registered' | 'login' | null }) {
  const ds = useDataSource();
  const connect = useConnectGTasks();
  const [choose, setChoose] = useState(false);
  const accounts = useGTasksDemoAccounts(choose);
  useEffect(() => { if (expectedEmail) preloadGoogle(); }, [expectedEmail]);
  const start = () => (ds.mode === 'demo' ? setChoose(true) : connect.mutate({}));
  return (
    <>
      <header className="gt-head">
        <h2 id="gt-h">Việc của tôi trên Google Tasks</h2>
      </header>
      <p className="gt-lead">
        Việc thầy/cô ghi trên điện thoại — ứng dụng <b>Google Tasks</b>, <b>Gmail</b> hay <b>Lịch Google</b> — sẽ tự hiện ở đây.
        OPEN-EDU chỉ <b>xem</b> việc, không sửa hay xoá.
      </p>
      {expectedEmail ? (
        <div className="gt-connect">
          <Btn kind="primary" icon="check" onClick={start} disabled={connect.isPending} data-testid="gtasks-connect">
            {connect.isPending ? 'Đang mở Google…' : 'Kết nối Google Tasks'}
          </Btn>
          <span className="tc-small">
            Chỉ nhận tài khoản Google <b data-testid="gtasks-expected">{expectedEmail}</b>
            <span className="tc-muted">{emailFrom === 'registered' ? ' (quản trị trường đăng kí)' : ' (email đăng nhập của thầy/cô)'}</span>
          </span>
        </div>
      ) : (
        <div className="tc-alert" role="note" data-testid="gtasks-no-email">
          Quản trị trường chưa đăng kí email Google cho thầy/cô. Nhờ quản trị vào <b>Quản trị → Tài khoản → Giáo viên</b>, bấm <b>Email Google</b> và nhập đúng email thầy/cô dùng trên điện thoại.
        </div>
      )}
      <ErrorNote error={connect.error} />
      <Dialog open={choose} onClose={() => setChoose(false)} title="Chọn tài khoản Google (bản demo)">
        <div className="tc-stack">
          <p className="tc-muted tc-small">Bản demo không mở Google thật. Hãy thử chọn nhầm tài khoản cá nhân để xem OPEN-EDU từ chối thế nào.</p>
          {(accounts.data ?? []).map((email) => (
            <button key={email} type="button" className="gt-account" data-testid="gtasks-demo-account"
              onClick={() => { setChoose(false); connect.mutate({ demoEmail: email }); }}>
              <span className="gt-account__dot" aria-hidden="true">{email.charAt(0).toUpperCase()}</span>
              <span>{email}</span>
            </button>
          ))}
        </div>
      </Dialog>
    </>
  );
}

/* ---------- đã kết nối ---------- */
function Connected({ email }: { email: string }) {
  const q = useGTasks(true);
  const disconnect = useDisconnectGTasks();
  const [all, setAll] = useState(false);
  const [ask, setAsk] = useState(false);
  const today = localKey(new Date());
  const tasks = useMemo(() => q.data?.tasks ?? [], [q.data]);
  const groups = useMemo(() => groupTasks(tasks, today), [tasks, today]);
  const counts = useMemo(() => taskCounts(tasks, today), [tasks, today]);
  const manyLists = (q.data?.lists.length ?? 0) > 1;
  const finalErr = q.error instanceof GTasksError && ['revoked', 'not_connected'].includes(q.error.code);
  let left = all ? Infinity : SHOW;

  return (
    <>
      <header className="gt-head">
        <h2 id="gt-h">Việc trên Google Tasks</h2>
        {counts.overdue ? <span className="tc-chip tc-chip--warn" data-testid="gtasks-overdue">{counts.overdue} quá hạn</span> : null}
        {counts.today ? <span className="tc-chip">{counts.today} hôm nay</span> : null}
        <span className="tc-spacer" />
        <span className="tc-muted tc-small" data-testid="gtasks-synced">
          {email}{q.data ? ` · cập nhật lúc ${hhmm(q.data.syncedAt)}` : ''}
        </span>
        <Btn size="sm" icon="retry" onClick={() => void q.refetch()} disabled={q.isFetching} data-testid="gtasks-refresh">{q.isFetching ? 'Đang lấy…' : 'Làm mới'}</Btn>
        <Btn size="sm" kind="ghost" onClick={() => setAsk(true)} data-testid="gtasks-disconnect">Ngắt kết nối</Btn>
      </header>

      {q.isLoading ? <p className="tc-muted">Đang lấy việc từ Google…</p> : null}
      {q.error && !finalErr ? <ErrorNote error={q.error} onRetry={() => void q.refetch()} /> : null}
      {q.data && !tasks.length ? (
        <p className="db-today__clear" data-testid="gtasks-empty"><Icon name="check" size={18} /> Không còn việc nào chưa xong trên Google Tasks.</p>
      ) : null}

      {groups.length ? (
        <div className="gt-groups">
          {groups.map((g) => {
            if (left <= 0) return null;
            const shown = g.tasks.slice(0, left);
            left -= shown.length;
            return (
              <div key={g.key} className={cx('gt-group', `gt-group--${g.key}`)} data-testid={`gtasks-group-${g.key}`}>
                <h3 className="gt-group__h">{g.label} <span className="tc-muted">· {g.tasks.length}</span></h3>
                <ul className="gt-list">
                  {shown.map((t) => (
                    <li key={`${t.listId}/${t.id}`} className="gt-task" data-testid="gtasks-task">
                      <span className="gt-task__box" aria-hidden="true" />
                      <span className="gt-task__main">
                        <span className="gt-task__title">{t.title}</span>
                        {t.notes ? <span className="gt-task__notes">{t.notes}</span> : null}
                        <span className="gt-task__meta">
                          {t.due ? <span className={cx(dueGroup(t.due, today) === 'overdue' && 'gt-due--late')}>{dueText(t.due, today)}</span> : null}
                          {manyLists ? <span>{t.listTitle}</span> : null}
                          {t.parentId ? <span>Việc con</span> : null}
                          {t.source ? <span>{SOURCE_LABEL[t.source]}</span> : null}
                          {t.link ? <a href={t.link.url} target="_blank" rel="noopener noreferrer">{t.link.label}</a> : null}
                        </span>
                      </span>
                      {t.webViewLink ? (
                        <a className="gt-task__open" href={t.webViewLink} target="_blank" rel="noopener noreferrer" title="Mở trên Google Tasks" aria-label={`Mở “${t.title}” trên Google Tasks`}>
                          <Icon name="next" size={16} />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : null}

      {tasks.length > SHOW ? (
        <button type="button" className="gt-more" onClick={() => setAll(!all)} data-testid="gtasks-more">
          {all ? 'Thu gọn' : `Xem thêm ${tasks.length - SHOW} việc`}
        </button>
      ) : null}
      {q.data?.truncated ? <p className="tc-muted tc-small">Thầy/cô có rất nhiều việc — OPEN-EDU chỉ hiện 600 việc đầu tiên.</p> : null}
      <p className="gt-foot tc-muted tc-small">Thêm hoặc đánh dấu xong việc trên điện thoại — trang này tự cập nhật sau khoảng 2 phút (hoặc bấm Làm mới).</p>

      <Dialog open={ask} onClose={() => setAsk(false)} title="Ngắt kết nối Google Tasks?"
        footer={<><Btn onClick={() => setAsk(false)}>Thôi</Btn><Btn kind="danger" disabled={disconnect.isPending} data-testid="gtasks-disconnect-ok"
          onClick={() => disconnect.mutate(undefined, { onSuccess: () => setAsk(false) })}>Ngắt kết nối</Btn></>}>
        <p>OPEN-EDU sẽ trả lại quyền xem việc cho Google và không hiện việc ở Tổng quan nữa. Việc trên Google Tasks của thầy/cô <b>không bị xoá</b>. Muốn dùng lại, bấm Kết nối Google Tasks.</p>
        <ErrorNote error={disconnect.error} />
      </Dialog>
    </>
  );
}
