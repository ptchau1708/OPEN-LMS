/** Dùng chung cho các trang quản trị (docs/QUAN_TRI.md): tên gọi, câu báo kèm Hoàn tác, danh sách nhật ký, thanh Lưu. */
import type { ReactNode } from 'react';
import { CONTENT_KIND_BY_ID, SITE_COLOR_LABEL, SITE_KEY_LABEL, SUBJECTS, type AdminLogRow, type ContentKind, type SiteColor, type SiteKey, type SubjectId } from '@openedu/contracts';
import { useClasses, useSchoolUsers, type AdminDo } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn, DraftNote, ErrorNote } from '../../../components/common';
import { cx, fmtDateTime, relTime } from '../../../lib/format';
import type { DraftCtl } from '../../../lib/useDraftState';
import '../../../styles/admin.css';
import './quan-tri.css';

export const kindName = (k: string): string =>
  SITE_KEY_LABEL[k as SiteKey] ?? CONTENT_KIND_BY_ID[k as ContentKind]?.label ?? ({ lop: 'Lớp', 'tai-khoan': 'Tài khoản', truong: 'Cài đặt trường' } as Record<string, string>)[k] ?? k;

/** Trang soạn đầy đủ của một mục. */
export function openPath(kind: ContentKind, id: string): string {
  const x = encodeURIComponent(id);
  switch (kind) {
    case 'bai-giang': return `/bai-giang/${x}`;
    case 'cau-hoi': return `/ngan-hang?cau=${x}`;
    case 'goi': return `/ngan-hang?xem=goi&sua-goi=${x}`;
    case 'bai-doc': return `/doc-hieu?bai=${x}`;
    case 'on-thi': return `/on-thi/${x}`;
    case 'de': return `/de-kiem-tra/${x}/ket-qua`;
    case 'tieu-chi': return '/rubric';
    case 'nhan-xet': return '/tt27';
    case 'bai-giao': return '/bao-cao-bai-giao';
    case 'bai-viet': return '/bai-viet';
    case 'trang-hoc': return '/trang-hoc';
    case 'thao-luan': return `/thao-luan/${x}`;
    case 'thong-bao': return '/phu-huynh';
    case 'hop-nop': return `/nop-bai/${x}`;
    case 'giai-dau': return `/dau-truong/giai/${x}`;
  }
}

/** Xong việc: báo một câu, có nút Hoàn tác. */
export function DoNote({ act }: { act: AdminDo }) {
  if (act.error) return <ErrorNote error={act.error} />;
  if (!act.said) return null;
  return (
    <div className="tc-alert tc-alert--ok qt-done" role="status" data-testid="qt-done">
      <span>{act.said}</span>
      <span className="tc-row">
        {act.undoId !== null ? <Btn size="sm" icon="retry" disabled={act.busy} onClick={() => void act.undo()} data-testid="qt-undo">Hoàn tác</Btn> : null}
        <Btn size="sm" kind="ghost" icon="close" aria-label="Đóng" onClick={act.close} />
      </span>
    </div>
  );
}

/** Chân một thẻ cài đặt: Lưu, Về bản gốc. */
export function SaveBar({ act, dirty, saved, problem, draft, onSave, onReset }: { act: AdminDo; dirty: boolean; saved: boolean; problem?: string | null; draft: DraftCtl; onSave: () => void; onReset: () => void }) {
  return (
    <div className={cx('qt-savebar', dirty && 'is-dirty')}>
      {draft.restored && dirty ? <DraftNote onDrop={draft.reset}>Có phần đang sửa dở từ lần trước.</DraftNote> : null}
      <div className="tc-row tc-wrap">
        <Btn kind="primary" icon="check" disabled={!dirty || !!problem || act.busy} onClick={onSave} data-testid="qt-save">{act.busy ? 'Đang lưu…' : 'Lưu'}</Btn>
        {dirty ? <Btn kind="ghost" disabled={act.busy} onClick={draft.reset}>Bỏ thay đổi</Btn> : null}
        {problem ? <span className="tc-small tc-warn" role="alert">{problem}</span> : dirty ? <span className="tc-small tc-muted">Chưa lưu.</span> : null}
        <span className="tc-spacer" />
        {saved ? <Btn kind="ghost" icon="retry" disabled={act.busy} onClick={onReset} data-testid="qt-reset">Về bản gốc</Btn> : null}
      </div>
    </div>
  );
}

const FIELD: Record<string, string> = {
  name: 'Tên', tagHs: 'Dòng chữ app học sinh', tagGv: 'Dòng chữ app giáo viên', logo: 'Logo', loginNote: 'Lời nhắn trang đăng nhập', colorHs: 'Màu app học sinh', colorGv: 'Màu app giáo viên',
  groups: 'Nhóm', items: 'Mục', links: 'Mục tự thêm', tabs: 'Thanh dưới', tiles: 'Ô ở góc lớp', hs: 'App học sinh', gv: 'App giáo viên',
  owner_id: 'Người phụ trách', created_by: 'Người phụ trách', author_id: 'Người phụ trách', ownerId: 'Người phụ trách', createdBy: 'Người phụ trách', teacher_id: 'Chủ nhiệm', class_id: 'Lớp', locked: 'Khoá', role: 'Vai trò', grade: 'Lớp',
  years: 'Năm học', terms: 'Học kì', subjects: 'Môn học', aiLimits: 'Hạn mức AI', aiDailyQuota: 'Hạn mức chấm bằng AI', schoolName: 'Tên trường', schoolYear: 'Năm học', termId: 'Kì đánh giá', T: 'Hoàn thành tốt', H: 'Hoàn thành', C: 'Chưa hoàn thành',
};
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const VALUE: Record<string, string> = { teacher: 'Giáo viên', admin: 'Quản trị' };

/** Đọc một ô trong nhật ký thành tiếng Việt. */
export function useLogText(): (r: AdminLogRow) => string[] {
  const users = useSchoolUsers();
  const classes = useClasses();
  const who = new Map((users.data ?? []).map((u) => [u.id, u.name]));
  const cls = new Map((classes.data ?? []).map((c) => [c.id, c.name]));
  const show = (r: AdminLogRow, field: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return 'trống';
    if (typeof v === 'boolean') return v ? 'có' : 'không';
    if (field === 'logo') return 'ảnh';
    const s = String(v);
    if (/^\d+ mục$/.test(s)) return s;
    const opt = CONTENT_KIND_BY_ID[r.kind as ContentKind]?.fields.find((f) => f.id === field || camel(f.id) === field)?.options?.find((o) => o.value === s)?.label;
    return opt ?? (field.startsWith('color') ? SITE_COLOR_LABEL[s as SiteColor] : undefined) ?? who.get(s) ?? cls.get(s) ?? (field === 'subject' ? SUBJECTS[s as SubjectId]?.name : undefined) ?? (field === 'role' ? VALUE[s] : undefined)
      ?? (/^\d{4}-\d\d-\d\dT/.test(s) ? fmtDateTime(s) : `“${s}”`);
  };
  return (r) => r.changes.map((c) => {
    const label = (CONTENT_KIND_BY_ID[r.kind as ContentKind]?.fields.find((f) => f.id === c.field || camel(f.id) === c.field)?.label) ?? FIELD[c.field] ?? '';
    // Phần có nhiều dòng bên trong: máy chủ chỉ trả dấu ba chấm.
    if (c.from === '…' || c.to === '…') return `${label || 'Nội dung'}: ${c.to === null || c.to === undefined ? 'về bản gốc' : c.from === null || c.from === undefined ? 'đặt riêng cho trường' : 'đã sửa'}`;
    const from = show(r, c.field, c.from);
    const to = show(r, c.field, c.to);
    return `${label ? `${label}: ` : ''}${from} → ${to}`;
  });
}

const DID: Record<AdminLogRow['action'], string> = { 'cai-dat': 'Đổi', sua: 'Sửa', xoa: 'Xoá', them: 'Thêm', 'vai-tro': 'Đổi vai trò', 'hoan-tac': 'Hoàn tác' };

export function LogList({ rows, act, trash }: { rows: AdminLogRow[]; act: AdminDo; trash?: (r: AdminLogRow) => ReactNode }) {
  const text = useLogText();
  return (
    <ul className="tc-list qt-log" data-testid={trash ? 'qt-trash' : 'qt-log'}>
      {rows.map((r) => (
        <li key={r.id} className={cx('qt-log__row', r.undoneAt && 'is-undone')} data-testid="qt-log-row">
          <span className={`qt-log__ico qt-log__ico--${r.action}`} aria-hidden="true"><Icon name={r.action === 'xoa' ? 'trash' : r.action === 'hoan-tac' ? 'retry' : r.action === 'vai-tro' ? 'user' : r.action === 'cai-dat' ? 'settings' : 'pencil'} size={16} /></span>
          <div className="qt-log__main">
            <p><b>{trash ? kindName(r.kind) : `${DID[r.action]} ${kindName(r.kind).toLowerCase()}`}</b>{r.title ? <> · {r.title}</> : null}</p>
            {text(r).slice(0, 4).map((t, i) => <p key={i} className="tc-small tc-muted">{t}</p>)}
            <p className="tc-small tc-muted">{r.byName ?? 'Quản trị'}, <span title={fmtDateTime(r.at)}>{relTime(r.at)}</span>{r.undoneAt ? ' · đã hoàn tác' : ''}{r.rows && r.rows > 1 ? ` · ${r.rows} dòng dữ liệu` : ''}</p>
          </div>
          <div className="tc-row">
            {r.canUndo ? <Btn size="sm" icon="retry" disabled={act.busy} onClick={() => void act.run('', (s) => s.undo(r.id), false)} data-testid="qt-log-undo">{r.action === 'xoa' ? 'Khôi phục' : 'Hoàn tác'}</Btn> : null}
            {trash?.(r)}
          </div>
        </li>
      ))}
    </ul>
  );
}
