/**
 * Giao bài & kết quả (/giao-bai): một nơi cho mọi bài đã giao của lớp. docs/BAO_CAO_BAI_GIAO.md
 * - Bài đã giao: danh sách mọi loại bài, tìm, lọc, xem kết quả, sửa, rút, giao lại.
 * - Bảng điểm (?xem=bang): từng em × từng bài theo tuần, tháng, học kì; xuất Excel.
 * Lớp, mục đang xem, bộ lọc nằm trên địa chỉ: mở một bài rồi quay lại vẫn đúng chỗ.
 */
import { useCallback } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import type { ClassInfo, Profile } from '@openedu/contracts';
import { useMyAccess, useStudents } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { Btn, Empty, ErrorNote, Loading, PageHead } from '../../components/common';
import { ClassPicker, useClassPick } from '../../lib/assess';
import { useGivenRows } from './given';
import { GivenList } from './GivenList';
import { ScoreTable } from './ScoreTable';
import './giao.css';

/** Ít lớp thì hiện nút từng lớp, nhiều lớp (quản trị) thì dùng ô chọn. */
export function PickClass({ list, value, onChange }: { list: ClassInfo[]; value: string; onChange: (id: string) => void }) {
  if (list.length <= 4) return <ClassPicker list={list} value={value} onChange={onChange} />;
  return <select className="tc-input gb-sel" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Chọn lớp">{list.map((c) => <option key={c.id} value={c.id}>Lớp {c.name}</option>)}</select>;
}

export default function GivenHome({ user }: { user: Profile }) {
  const { list, cls, classId, setClassId, classes } = useClassPick(user);
  const [sp, setSp] = useSearchParams();
  const put = useCallback((v: Record<string, string>) => setSp((p) => { const n = new URLSearchParams(p); for (const [k, x] of Object.entries(v)) if (x) n.set(k, x); else n.delete(k); return n; }, { replace: true }), [setSp]);
  const students = useStudents(classId || undefined);
  const { can } = useMyAccess();
  const given = useGivenRows(classId);
  const board = sp.get('xem') === 'bang';
  // Địa chỉ cũ của trang Giao bài: ?goi=, ?bai= mở thẳng phần giao bài mới.
  if (sp.get('goi') || sp.get('bai')) return <Navigate to={`/giao-bai/moi?${sp.toString()}`} replace />;
  if (classes.isLoading) return <Loading />;
  const make = <Link className="tc-btn tc-btn--primary" to={`/giao-bai/moi${classId ? `?lop=${encodeURIComponent(classId)}` : ''}`} data-testid="given-new"><Icon name="plus" size={18} /><span>Giao bài mới</span></Link>;
  return (
    <div className="tc-page tc-page--wide gb-page">
      <PageHead title="Giao bài & kết quả" sub="Mọi bài đã giao cho lớp ở một nơi: ai xong, ai chưa, điểm, câu sai nhiều." actions={<><PickClass list={list} value={classId} onChange={setClassId} />{make}</>} />
      <div className="tc-tabs gb-tabs" role="tablist" aria-label="Xem bài giao">
        <button type="button" role="tab" aria-selected={!board} onClick={() => put({ xem: '' })} data-testid="given-view-list">Bài đã giao</button>
        <button type="button" role="tab" aria-selected={board} onClick={() => put({ xem: 'bang' })} data-testid="given-view-board">Bảng điểm</button>
        {can('de-kiem-tra') ? <Link className="gb-tablink" to={`/de-kiem-tra/thong-ke${classId ? `?lop=${encodeURIComponent(classId)}` : ''}`} data-testid="given-exam-stats"><Icon name="chart" size={16} /> Thống kê bài kiểm tra</Link> : null}
      </div>
      <ErrorNote error={given.error ?? students.error} onRetry={() => { given.refetch(); void students.refetch(); }} />
      {given.failed.length ? <div className="tc-alert tc-alert--warn" role="status"><span>Chưa tải được: {given.failed.join(', ')}.</span><Btn size="sm" onClick={given.refetch}>Thử lại</Btn></div> : null}
      {!cls ? <Empty icon="team" title="Thầy/cô chưa có lớp nào">Quản trị tạo lớp và phân công chủ nhiệm ở mục Quản lí lớp.</Empty>
        : given.isLoading ? <Loading />
          : board ? <ScoreTable key={classId} rows={given.rows} cls={cls} students={students.data} sp={sp} put={put} />
            : <GivenList key={classId} classes={list} rows={given.rows} all={given.assignments} me={user} students={students.data} sp={sp} put={put} />}
    </div>
  );
}
