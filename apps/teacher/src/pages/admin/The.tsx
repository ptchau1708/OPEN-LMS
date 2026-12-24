/** Thẻ QR đăng nhập cho học sinh nhỏ: chọn em, làm thẻ, in, thu hồi (docs/QUAN_LI_TAI_KHOAN.md). */
import { useEffect, useMemo, useState } from 'react';
import { QrCode } from '@openedu/ui';
import type { LoginCard } from '@openedu/contracts';
import { useIssueLoginCards, useLoginCards, useRevokeLoginCards, useSchoolSettings } from '@openedu/data';
import { Btn, Dialog, ErrorNote, Loading } from '../../components/common';
import { learnerBase } from './util';
import '../../styles/admin.css';

/** Mã nằm sau dấu # nên trình duyệt không gửi kèm khi tải trang. */
export const cardUrl = (token: string) => `${learnerBase()}/vao-the#${token}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' });

export function LoginCardsDialog({ cls, students, onClose, onIssued }: { cls: { id: string; name: string }; students: { id: string; name: string }[]; onClose: () => void; onIssued: (cards: LoginCard[]) => void }) {
  const q = useLoginCards(cls.id);
  const issue = useIssueLoginCards();
  const revoke = useRevokeLoginCards();
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const have = useMemo(() => new Map((q.data ?? []).map((c) => [c.userId, c])), [q.data]);
  // Chọn sẵn các em chưa có thẻ.
  useEffect(() => { if (q.data && !picked) setPicked(new Set(students.filter((s) => !have.has(s.id)).map((s) => s.id))); }, [q.data, picked, students, have]);
  const sel = picked ?? new Set<string>();
  const ids = students.filter((s) => sel.has(s.id)).map((s) => s.id);
  const old = ids.filter((id) => have.has(id)).length;
  const busy = issue.isPending || revoke.isPending;
  const flip = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  return (
    <Dialog open onClose={onClose} title={`Thẻ QR đăng nhập · Lớp ${cls.name}`} wide
      footer={<>
        <Btn onClick={onClose}>Đóng</Btn>
        {old ? <Btn kind="danger" disabled={busy} onClick={() => revoke.mutate(ids, { onSuccess: () => setPicked(new Set()) })} data-testid="cards-revoke">{revoke.isPending ? 'Đang thu hồi…' : `Thu hồi ${old} thẻ`}</Btn> : null}
        <Btn kind="primary" disabled={!ids.length || busy || !!q.error} onClick={() => issue.mutate(ids, { onSuccess: onIssued })} data-testid="cards-issue">{issue.isPending ? 'Đang làm…' : `Làm ${ids.length || ''} thẻ và in`}</Btn>
      </>}>
      <div className="tc-stack">
        <ErrorNote error={q.error ?? issue.error ?? revoke.error} />
        <p>Em quét thẻ là vào học, không phải gõ mật khẩu. Hợp với lớp 1, lớp 2.</p>
        <p className="tc-muted tc-small">Ai cầm thẻ cũng vào được tài khoản của em, nên giữ thẻ như giữ mật khẩu. Mất thẻ thì làm thẻ mới hoặc thu hồi ở đây.</p>
        {q.isPending ? <Loading /> : q.error ? null : (
          <>
            <label className="tc-row"><input type="checkbox" checked={ids.length === students.length && ids.length > 0} ref={(el) => { if (el) el.indeterminate = ids.length > 0 && ids.length < students.length; }} onChange={(e) => setPicked(e.target.checked ? new Set(students.map((s) => s.id)) : new Set())} data-testid="cards-all" /> Chọn cả lớp ({students.length} em)</label>
            <ul className="ad-cardlist">
              {students.map((s) => {
                const c = have.get(s.id);
                return (
                  <li key={s.id}>
                    <label><input type="checkbox" checked={sel.has(s.id)} onChange={() => flip(s.id)} /> <span>{s.name}</span></label>
                    <span className="tc-muted tc-small">{c ? `Có thẻ từ ${day(c.issuedAt)}${c.lastUsedAt ? `, dùng ${day(c.lastUsedAt)}` : ', chưa dùng'}` : 'Chưa có thẻ'}</span>
                  </li>
                );
              })}
            </ul>
            {old ? <p className="tc-alert tc-alert--warn" role="status">Làm thẻ mới thì {old} thẻ cũ không dùng được nữa.</p> : null}
          </>
        )}
      </div>
    </Dialog>
  );
}

/** Tờ thẻ để in, cắt theo đường chấm. Mã chỉ hiện ở đây một lần. */
export function LoginCardSheet({ cards, onBack }: { cards: LoginCard[]; onBack: () => void }) {
  const school = useSchoolSettings().data;
  return (
    <div className="tc-page ad-print">
      <div className="tc-row tc-wrap tc-noprint">
        <Btn icon="back" onClick={onBack}>Quay lại</Btn>
        <Btn kind="primary" onClick={() => window.print()}>In thẻ ({cards.length})</Btn>
        <span className="tc-alert tc-alert--info">Thẻ chỉ hiện một lần: in ngay. Nên ép nhựa để em dùng lâu.</span>
      </div>
      <div className="ad-slips ad-slips--acc">
        {cards.map((c) => (
          <article key={c.userId} className="ad-slip ad-slip--card" data-testid="login-card">
            <header className="ad-slip__head"><strong>{school?.schoolName || 'OPEN-EDU'}</strong><span>{c.className ? `Lớp ${c.className}` : ''}</span></header>
            <QrCode value={cardUrl(c.token)} size={150} title={`Thẻ đăng nhập của ${c.name}`} />
            <p className="ad-slip__lead"><strong>{c.name}</strong></p>
            <p className="ad-slip__fine">Mở máy ảnh, quét mã để vào học. Không cho bạn khác mượn thẻ.</p>
          </article>
        ))}
      </div>
    </div>
  );
}
