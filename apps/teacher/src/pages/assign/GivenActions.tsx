/** Các việc làm với một bài đã giao: chia sẻ link, giao lại, sửa, rút lại / hiện lại, xoá. Dùng chung cho danh sách và các trang kết quả. */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Assignment, Profile } from '@openedu/contracts';
import { roundsOf } from '@openedu/data';
import { Btn, Dialog, Loading } from '../../components/common';
import { ShareLinkButton } from '../../components/ShareLink';
import { ShareClassroomButton } from '../bridge/ShareClassroom';
import { qpackSettingsText } from '../qpack/packs';
import { EditAssignmentDialog } from './EditDialog';
import { resultPath } from '../../lib/givenPath';
import { isOther, useGivenReports, type GivenRow } from './given';
import { RetryDialog, roundLabel } from './report';
import { targetOf, useRutXoa, type GivenNotice } from './RutXoa';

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
  const { buttons, ask } = useRutXoa({ t: targetOf(row), me, onNotice, onDeleted, size: 'sm' });
  const out = !!a.withdrawnAt;
  const who = students.filter((s) => !a.studentIds.length || a.studentIds.includes(s.id));
  const pack = a.targetType === 'qpack';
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
          </>
        )}
        {buttons}
      </div>
      {ask}
      {editing ? <EditAssignmentDialog a={a} students={students} onClose={() => setEditing(false)} onSaved={(n) => { setEditing(false); onNotice({ text: `Đã sửa “${n.title}”.` }); }} /> : null}
      {retry ? <Retry row={row} all={all} students={students} me={me} onClose={() => setRetry(false)} onDone={(n) => { setRetry(false); onNotice({ text: `Đã giao lại “${n.title}” (${roundLabel(n)}).` }); if (onDeleted) nav(resultPath(n), { replace: true }); }} /> : null}
    </div>
  );
}
