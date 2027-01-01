/**
 * Rút lại / hiện lại và xoá bài đã giao, dùng chung cho mọi loại bài: danh sách Bài đã giao, trang kết quả và trang riêng của từng loại.
 * Rút lại: học sinh chỉ thấy "Giáo viên đã thu hồi đề" (xóa: "Giáo viên đã xóa đề"), bài làm và điểm vẫn giữ. Hộp nộp bài: rút là đóng và cất cả hộp.
 */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Assignment, DropBox, OnThiAssignment, Profile } from '@openedu/contracts';
import { getDropSource, GONE_TITLE, onThiKeys, useDataSource, useExamService, useOnThiService, type GivenKind } from '@openedu/data';
import { Btn, ConfirmBar, ErrorNote } from '../../components/common';
import { roundLabel } from './report';
import type { GivenRow } from './given';
import './giao.css';

/** Bài đang rút / xoá. `id`: mã bài giao (bài giảng, gói), mã đề, mã bài viết, mã hộp. */
export interface PullTarget {
  kind: GivenKind; id: string; title: string; withdrawnAt?: string;
  /** Bài giảng, gói câu hỏi, gói HTML5. */
  a?: Assignment;
  onthi?: Pick<OnThiAssignment, 'targets' | 'createdBy' | 'createdByName'>;
  box?: DropBox;
}
export function targetOf(row: GivenRow): PullTarget {
  const { a, kind } = row;
  const base = { kind, title: a.title, ...(a.withdrawnAt ? { withdrawnAt: a.withdrawnAt } : {}) };
  if (row.drop) return { ...base, id: row.drop.box.id, title: row.drop.box.title, box: row.drop.box };
  if (row.onthi) return { ...base, id: row.onthi.id, onthi: row.onthi };
  return kind === 'exam' || kind === 'work' ? { ...base, id: a.targetId } : { ...base, id: a.id, a };
}
/** Ôn thi: chỉ người giao và quản trị rút, xoá được (máy chủ cũng chặn). Các loại khác: thầy/cô của lớp. */
export const mayPull = (t: PullTarget, me: Profile) => !t.onthi || t.onthi.createdBy === me.id || me.role === 'admin';

/** Báo việc vừa làm; rút / hiện lại thì kèm nút làm ngược lại. */
export type GivenNotice = { text: string } | { pulled: PullTarget };

/** Rút, hiện lại hay xoá xong thì mọi nơi có bài này phải tải lại. */
function useRefresh() {
  const qc = useQueryClient();
  return () => { for (const queryKey of [['assignments'], ['todayTasks'], ['qpack', 'report'], ['exam'], onThiKeys.all, ['workTasks'], ['submissions'], ['nopbai'], ['other-report'], ['notify']]) void qc.invalidateQueries({ queryKey }); };
}

export function usePull() {
  const ds = useDataSource();
  const exam = useExamService();
  const onthi = useOnThiService();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async ({ t, on }: { t: PullTarget; on: boolean }): Promise<PullTarget> => {
      if (t.kind === 'exam') await exam.withdrawExam(t.id, on);
      else if (t.kind === 'onthi') await onthi.withdrawAssignment(t.id, on);
      else if (t.kind === 'work') await ds.withdrawWorkTask(t.id, on);
      else if (t.box) return { ...t, box: await (await getDropSource(ds)).save({ ...t.box, archived: on }), withdrawnAt: on ? new Date().toISOString() : undefined };
      else { const a = await ds.withdrawAssignment(t.id, on); return { ...t, a, withdrawnAt: a.withdrawnAt }; }
      return { ...t, withdrawnAt: on ? new Date().toISOString() : undefined };
    },
    onSuccess: refresh,
  });
}

function useRemove() {
  const ds = useDataSource();
  const exam = useExamService();
  const onthi = useOnThiService();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: async (t: PullTarget): Promise<void> => {
      if (t.kind === 'exam') await exam.deleteExam(t.id);
      else if (t.kind === 'onthi') await onthi.deleteAssignment(t.id);
      else if (t.kind === 'work') await ds.deleteWorkTask(t.id);
      else if (t.box) await (await getDropSource(ds)).remove(t.id);
      else await ds.deleteAssignment(t.id);
    },
    onSuccess: refresh,
  });
}

const classesText = (t: PullTarget) => ((t.onthi?.targets.length ?? 1) > 1 ? ` Bài này giao cho ${t.onthi!.targets.length} lớp, làm ở đây là làm với cả ${t.onthi!.targets.length} lớp.` : '');
/** Câu hỏi trước khi xoá: nói rõ mất những gì. */
export function removeText(t: PullTarget): string {
  const hide = t.withdrawnAt ? '' : ' Chỉ muốn ẩn với học sinh thì bấm Rút lại.';
  if (t.box) {
    const n = t.box.rounds.length;
    return `Xoá hẳn hộp “${t.title}”${n > 1 ? `, cả ${n} đợt nộp` : ''}${t.box.items ? ` và ${t.box.items} bài đã nộp? Tệp sẽ vào thùng rác Google Drive.` : '?'}${hide}`;
  }
  if (t.kind === 'exam') return `Xoá hẳn đề “${t.title}”? Không lấy lại được; bài làm và điểm của các em cũng mất theo, cả trong thống kê và hồ sơ.${t.withdrawnAt ? '' : ' Muốn giữ điểm thì bấm Rút lại.'}`;
  if (t.kind === 'onthi') return `Xoá bài giao “${t.title}”? Bài làm của các em vẫn giữ, tính vào luyện tự do.${classesText(t)}${hide}`;
  if (t.kind === 'work') return `Xoá hẳn “${t.title}”? Không lấy lại được; mọi bài các em đã nộp (ảnh, điểm, nhận xét) cũng mất theo.${hide}`;
  return `Xoá hẳn “${t.title}”? Không lấy lại được; ${t.kind === 'qpack' ? 'bài làm và điểm của các em trong gói này cũng mất theo' : 'báo cáo của bài giao cũng mất (tiến độ học vẫn giữ trong hồ sơ em)'}.${hide}`;
}

export function NoticeBar({ notice, all = [], onNotice }: { notice: GivenNotice | null; all?: Assignment[]; onNotice: (n: GivenNotice | null) => void }) {
  const pull = usePull();
  if (!notice) return null;
  const close = <Btn size="sm" kind="ghost" icon="close" aria-label="Đóng thông báo" onClick={() => onNotice(null)} />;
  if ('text' in notice) return <div className="tc-alert tc-alert--ok tc-row gb-notice" role="status" data-testid="assign-ok"><span>{notice.text}</span>{close}</div>;
  const t = notice.pulled;
  const a = t.a;
  const out = !!t.withdrawnAt;
  const what = `${t.box ? 'hộp ' : ''}“${t.title}”`;
  // Rút một lượt mà lớp còn lượt khác của cùng nội dung: học sinh vẫn thấy lượt kia.
  const twin = a && out ? all.find((x) => x.id !== a.id && !x.withdrawnAt && x.targetType === a.targetType && x.targetId === a.targetId) : undefined;
  return (
    <>
      <div className="tc-alert tc-alert--ok tc-row gb-notice" role="status" data-testid="assign-pulled">
        <span>{out
          ? <>Đã rút {what}. Học sinh không còn thấy tên {t.box ? 'hộp' : 'bài'}, chỉ thấy “{GONE_TITLE.rut}”. {t.box ? 'Bài đã nộp' : 'Kết quả'} vẫn giữ ở mục Đã rút.{twin ? ` Lớp còn “${twin.title}”${(twin.round ?? 1) > 1 ? ` (${roundLabel(twin)})` : ''} cùng nội dung đang giao, muốn ẩn hẳn thì rút cả bài đó.` : ''}</>
          : <>Học sinh thấy lại {what}.{t.box ? ' Hộp đang đóng, bấm Mở lại khi muốn nhận bài tiếp.' : a?.dueAt && Date.parse(a.dueAt) < Date.now() ? ' Hạn nộp đã qua, bấm Sửa để dời hạn.' : ''}</>}</span>
        <Btn size="sm" disabled={pull.isPending} onClick={() => pull.mutate({ t, on: !out }, { onSuccess: (n) => onNotice({ pulled: n }) })} data-testid="assign-pull-undo">{out ? 'Hiện lại' : 'Rút lại'}</Btn>
        {close}
      </div>
      <ErrorNote error={pull.error} />
    </>
  );
}

/** Hai nút Rút lại (hoặc Hiện lại cho HS) và Xoá; câu hỏi trước khi xoá hiện ở `ask` để trang tự đặt chỗ. */
export function useRutXoa({ t, me, onNotice, onDeleted, size, only }: {
  t: PullTarget; me: Profile; onNotice: (n: GivenNotice | null) => void; onDeleted?: () => void; size?: 'sm';
  /** Chỉ hiện nút Xoá (đề còn nháp, bài chuyển từ app cũ: học sinh vốn không thấy). */
  only?: 'xoa';
}) {
  const [asking, setAsking] = useState(false);
  const pull = usePull();
  const del = useRemove();
  const out = !!t.withdrawnAt;
  // Dòng có thể rời danh sách ngay khi rút hay xoá: chờ lời hứa (mutateAsync) để vẫn báo được.
  const doPull = (on: boolean) => { setAsking(false); pull.mutateAsync({ t, on }).then((n) => onNotice({ pulled: n }), () => undefined); };
  const doDelete = () => { del.mutateAsync(t).then(() => { setAsking(false); onNotice({ text: `Đã xoá ${t.box ? 'hộp ' : ''}“${t.title}”.` }); onDeleted?.(); }, () => undefined); };
  if (!mayPull(t, me)) {
    return { asking: false, buttons: <span className="tc-small tc-muted" data-testid="assign-not-mine">Bài do {t.onthi?.createdByName ?? 'thầy/cô khác'} giao, chỉ người giao rút hoặc xoá được.</span>, ask: null };
  }
  return {
    asking,
    buttons: (
      <>
        {only ? null : out
          ? <Btn size={size} kind="primary" disabled={pull.isPending} onClick={() => doPull(false)} data-testid="assign-show">Hiện lại cho HS</Btn>
          : <Btn size={size} disabled={pull.isPending} title={`${t.box ? 'Đóng hộp và ẩn với học sinh, giữ bài đã nộp.' : 'Ẩn bài với học sinh, giữ kết quả.'} Hiện lại lúc nào cũng được.${classesText(t)}`} onClick={() => doPull(true)} data-testid="assign-withdraw">Rút lại</Btn>}
        <Btn size={size} kind="danger" icon="trash" aria-label={`Xoá ${t.box ? 'hộp' : 'bài đã giao'} ${t.title}`} onClick={() => setAsking(true)} data-testid="assign-delete">Xoá</Btn>
      </>
    ),
    ask: (
      <>
        <ErrorNote error={pull.error ?? del.error} />
        {asking ? <ConfirmBar text={removeText(t)} busy={del.isPending} onCancel={() => setAsking(false)} onConfirm={doDelete} /> : null}
      </>
    ),
  };
}
