/** Các việc làm với một bài đã giao: chia sẻ link, giao lại, sửa, rút lại / hiện lại, xoá. Dùng chung cho danh sách và các trang kết quả. */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Assignment, Profile } from '@openedu/contracts';
import { roundsOf, useDeleteAssignment, useWithdrawAssignment } from '@openedu/data';
import { Btn, ConfirmBar, Dialog, ErrorNote, Loading } from '../../components/common';
import { ShareLinkButton } from '../../components/ShareLink';
import { ShareClassroomButton } from '../bridge/ShareClassroom';
import { qpackSettingsText } from '../qpack/packs';
import { EditAssignmentDialog } from './EditDialog';
import { resultPath } from '../../lib/givenPath';
import { isOther, useGivenReports, type GivenRow } from './given';
import { RetryDialog, roundLabel } from './report';

/** Báo việc vừa làm; rút / hiện lại thì kèm nút làm ngược lại. */
export type GivenNotice = { text: string } | { pulled: Assignment };

export function NoticeBar({ notice, all, onNotice }: { notice: GivenNotice | null; all: Assignment[]; onNotice: (n: GivenNotice | null) => void }) {
  const pull = useWithdrawAssignment();
  if (!notice) return null;
  const close = <Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => onNotice(null)} />;
  if ('text' in notice) return <div className="tc-alert tc-alert--ok tc-row gb-notice" role="status" data-testid="assign-ok"><span>{notice.text}</span>{close}</div>;
  const a = notice.pulled;
  // Rút một lượt mà lớp còn lượt khác của cùng nội dung: học sinh vẫn thấy lượt kia.
  const twin = a.withdrawnAt ? all.find((x) => x.id !== a.id && !x.withdrawnAt && x.targetType === a.targetType && x.targetId === a.targetId) : undefined;
  return (
    <>
      <div className="tc-alert tc-alert--ok tc-row gb-notice" role="status" data-testid="assign-pulled">
        <span>{a.withdrawnAt
          ? <>Đã rút “{a.title}”. Học sinh không còn thấy bài, kết quả vẫn giữ ở mục Đã rút.{twin ? ` Lớp còn “${twin.title}”${(twin.round ?? 1) > 1 ? ` (${roundLabel(twin)})` : ''} cùng nội dung đang giao, muốn ẩn hẳn thì rút cả bài đó.` : ''}</>
          : <>Học sinh thấy lại “{a.title}”.{a.dueAt && Date.parse(a.dueAt) < Date.now() ? ' Hạn nộp đã qua, bấm Sửa để dời hạn.' : ''}</>}</span>
        <Btn size="sm" disabled={pull.isPending} onClick={() => pull.mutate({ id: a.id, on: !a.withdrawnAt }, { onSuccess: (n) => onNotice({ pulled: n }) })} data-testid="assign-pull-undo">{a.withdrawnAt ? 'Hiện lại' : 'Rút lại'}</Btn>
        {close}
      </div>
      <ErrorNote error={pull.error} />
    </>
  );
}

/** Mở hộp Giao lại khi đã có kết quả của lượt gần nhất (để biết em nào chưa đạt). */
function Retry({ row, all, students, me, onClose, onDone }: { row: GivenRow; all: Assignment[]; students: Profile[]; me: Profile; onClose: () => void; onDone: (a: Assignment) => void }) {
  const rounds = roundsOf(row.a, all);
  const last = rounds[rounds.length - 1] ?? row.a;
  const rep = useGivenReports([{ ...row, a: last }], students);
  if (!rep.settled) return <Dialog open title="Giao lại" onClose={onClose}><Loading /></Dialog>;
  return <RetryDialog base={row.a} rounds={rounds} report={rep.reports[last.id]} students={students} me={me} onClose={onClose} onDone={onDone} />;
}

export function GivenActions({ row, me, students, all, onNotice, onDeleted, share = true }: {
  row: GivenRow; me: Profile; students: Profile[]; all: Assignment[]; onNotice: (n: GivenNotice | null) => void; onDeleted?: () => void;
  /** Trang đã có nút chia sẻ riêng thì tắt. */
  share?: boolean;
}) {
  const { a } = row;
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [retry, setRetry] = useState(false);
  const [asking, setAsking] = useState(false);
  const pull = useWithdrawAssignment();
  const del = useDeleteAssignment();
  const out = !!a.withdrawnAt;
  const who = students.filter((s) => !a.studentIds.length || a.studentIds.includes(s.id));
  const pack = a.targetType === 'qpack';
  // Dòng có thể rời danh sách ngay khi rút hay xoá: chờ lời hứa (mutateAsync) để vẫn báo được.
  const doPull = (on: boolean) => { setAsking(false); pull.mutateAsync({ id: a.id, on }).then((n) => onNotice({ pulled: n }), () => undefined); };
  const doDelete = () => { del.mutateAsync(a.id).then(() => { setAsking(false); onNotice({ text: `Đã xoá “${a.title}”.` }); onDeleted?.(); }, () => undefined); };
  const again = () => (pack ? void nav(`/giao-bai/moi?lop=${encodeURIComponent(a.classId)}&goi=${encodeURIComponent(a.targetId)}`, { state: { mau: a } }) : setRetry(true));
  return (
    <div className="gb-acts" data-testid="given-actions">
      <div className="tc-row tc-wrap">
        {share && !out && row.share ? <ShareLinkButton info={{ ...row.share, students: who, ...(pack && a.qpack ? { note: qpackSettingsText(a.qpack) } : {}) }} /> : null}
        {!out && (a.targetType === 'lesson' || a.targetType === 'package') ? <ShareClassroomButton giao={a.id} kind={a.targetType} id={a.targetId} title={a.title} compact /> : null}
        {isOther(row.kind) ? (row.manage ? <Link className="tc-btn tc-btn--default tc-btn--sm" to={row.manage.to}>{row.manage.label}</Link> : null) : (
          <>
            {out || a.targetType === 'practice' ? null : <Btn size="sm" icon="retry" title={pack ? 'Giao gói này thêm một lần, thành bài mới' : 'Các em làm lại từ đầu, kết quả lượt trước vẫn giữ'} onClick={again} data-testid="assign-retry">Giao lại</Btn>}
            <Btn size="sm" icon="pencil" title="Sửa tên, đối tượng, hạn nộp" onClick={() => setEditing(true)} data-testid="assign-edit">Sửa</Btn>
            {out
              ? <Btn size="sm" kind="primary" disabled={pull.isPending} onClick={() => doPull(false)} data-testid="assign-show">Hiện lại cho HS</Btn>
              : <Btn size="sm" disabled={pull.isPending} title="Ẩn bài với học sinh, giữ kết quả. Hiện lại lúc nào cũng được." onClick={() => doPull(true)} data-testid="assign-withdraw">Rút lại</Btn>}
            <Btn size="sm" kind="danger" icon="trash" aria-label={`Xoá bài đã giao ${a.title}`} onClick={() => setAsking(true)} data-testid="assign-delete">Xoá</Btn>
          </>
        )}
      </div>
      <ErrorNote error={pull.error ?? del.error} />
      {asking ? <ConfirmBar text={`Xoá hẳn “${a.title}”? Không lấy lại được; ${pack ? 'bài làm và điểm của các em trong gói này cũng mất theo' : 'báo cáo của bài giao cũng mất (tiến độ học vẫn giữ trong hồ sơ em)'}.${out ? '' : ' Chỉ muốn ẩn với học sinh thì bấm Rút lại.'}`} busy={del.isPending} onCancel={() => setAsking(false)} onConfirm={doDelete} /> : null}
      {editing ? <EditAssignmentDialog a={a} students={students} onClose={() => setEditing(false)} onSaved={(n) => { setEditing(false); onNotice({ text: `Đã sửa “${n.title}”.` }); }} /> : null}
      {retry ? <Retry row={row} all={all} students={students} me={me} onClose={() => setRetry(false)} onDone={(n) => { setRetry(false); onNotice({ text: `Đã giao lại “${n.title}” (${roundLabel(n)}).` }); if (onDeleted) nav(resultPath(n), { replace: true }); }} /> : null}
    </div>
  );
}
