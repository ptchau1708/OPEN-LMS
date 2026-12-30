/** Quản trị → Bảng quản trị: việc đang chờ, con số, sửa gì ở đâu, thay đổi gần đây (docs/QUAN_TRI.md). */
import { Link } from 'react-router';
import { CONTENT_KINDS } from '@openedu/contracts';
import { useAdminDo, useAdminLog, useAdminOverview } from '@openedu/data';
import { Icon, type IconName } from '@openedu/ui';
import { ErrorNote, Loading, PageHead } from '../../../components/common';
import { DoNote, LogList } from './chung';

interface Place { label: string; to: string; what: string }
const PLACES: { label: string; icon: IconName; items: Place[] }[] = [
  { label: 'Giao diện', icon: 'image', items: [
    { label: 'Tên, logo, màu', to: '/quan-tri/giao-dien?the=thuong-hieu', what: 'Tên ứng dụng, logo trường, màu của hai app, lời nhắn trang đăng nhập' },
    { label: 'Bảng tin', to: '/quan-tri/giao-dien?the=bang-tin', what: 'Dòng tin hiện đầu trang cho học sinh, giáo viên, phụ huynh' },
    { label: 'Thực đơn giáo viên', to: '/quan-tri/giao-dien?the=thuc-don', what: 'Đổi tên, xếp lại, ẩn, thêm mục trên thanh bên' },
    { label: 'Trang nhà học sinh', to: '/quan-tri/giao-dien?the=trang-nha', what: 'Các nút thanh dưới, các ô ở góc lớp' },
    { label: 'Sửa chữ', to: '/quan-tri/giao-dien?the=sua-chu', what: 'Thay bất kì câu chữ nào trên màn hình' },
  ] },
  { label: 'Nội dung', icon: 'book', items: [
    { label: 'Nội dung toàn trường', to: '/quan-tri/noi-dung', what: 'Bài giảng, câu hỏi, gói, bài đọc, đề, bài giao, thảo luận… của mọi thầy cô' },
    { label: 'Danh mục kĩ năng', to: '/ki-nang', what: 'Môn, mạch, kĩ năng của chương trình' },
    { label: 'Tủ đồ, huy hiệu', to: '/quan-tri/danh-muc', what: 'Tên món đồ, số hoa cần đổi; tên, mốc nhận huy hiệu' },
    { label: 'Mẫu dùng chung', to: '/quan-tri/mau', what: 'Hành vi thi đua, mẫu tin phụ huynh, câu nhận xét khi chấm bài' },
  ] },
  { label: 'Người dùng', icon: 'user', items: [
    { label: 'Tài khoản', to: '/quan-tri/tai-khoan', what: 'Tạo, sửa, khoá, cấp lại mật khẩu, đổi vai trò' },
    { label: 'Duyệt tài khoản', to: '/quan-tri/duyet-tai-khoan', what: 'Người mới đăng kí' },
    { label: 'Quản lí lớp', to: '/quan-tri/lop', what: 'Lớp, chủ nhiệm, thầy cô cùng dạy' },
    { label: 'Phân quyền', to: '/phan-quyen', what: 'Ai được dùng chức năng, ứng dụng nào' },
  ] },
  { label: 'Hệ thống', icon: 'settings', items: [
    { label: 'Cài đặt trường', to: '/quan-tri/cai-dat', what: 'Ngày bắt đầu học kì, hạn mức AI, thêm hoặc ẩn môn' },
    { label: 'Lưu trữ, sao lưu', to: '/quan-tri/luu-tru', what: 'Dung lượng, Google Drive, tải bản sao lưu' },
    { label: 'Ứng dụng kết nối', to: '/quan-tri/ung-dung', what: 'Ứng dụng ngoài (LTI)' },
    { label: 'Nhật ký, thùng rác', to: '/quan-tri/nhat-ky', what: 'Ai đã đổi gì, hoàn tác, khôi phục, lỗi app' },
  ] },
];

export default function BangQuanTri() {
  const q = useAdminOverview();
  const log = useAdminLog({ limit: 6 });
  const act = useAdminDo();
  const d = q.data;
  const t = d?.todo;
  const todo = t ? [
    { n: t.signups, text: 'người mới chờ duyệt tài khoản', to: '/quan-tri/duyet-tai-khoan' },
    { n: t.reports, text: 'ý kiến thảo luận bị báo cáo', to: '/thao-luan' },
    { n: t.noClass, text: 'học sinh chưa xếp lớp', to: '/quan-tri/tai-khoan' },
    { n: t.noTeacher, text: 'lớp chưa có chủ nhiệm', to: '/quan-tri/lop' },
    { n: t.errors, text: 'lỗi app ghi được trong 7 ngày', to: '/quan-tri/nhat-ky?the=loi' },
  ].filter((x) => x.n > 0) : [];
  const n = (k: string) => (d?.counts as Record<string, number> | undefined)?.[k] ?? 0;
  return (
    <div className="tc-page" data-testid="qt-home">
      <PageHead title="Bảng quản trị" sub="Sửa giao diện, nội dung, người dùng của cả trường. Đổi nhầm thì hoàn tác được." />
      <DoNote act={act} />
      {q.isPending ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {d ? <>
        <section className="tc-card" aria-labelledby="qt-todo">
          <h2 id="qt-todo" className="ad-h2">Cần xử lí</h2>
          {todo.length ? (
            <ul className="qt-todo">{todo.map((x) => <li key={x.to}><Link to={x.to}><b>{x.n}</b> {x.text}<Icon name="next" size={16} /></Link></li>)}</ul>
          ) : <p className="tc-muted qt-tight">Không có việc nào đang chờ.</p>}
        </section>
        <section className="tc-card" aria-labelledby="qt-count">
          <h2 id="qt-count" className="ad-h2">Toàn trường đang có</h2>
          <ul className="qt-counts">
            {[['hoc-sinh', 'Học sinh', '/quan-tri/tai-khoan'], ['giao-vien', 'Giáo viên', '/quan-tri/tai-khoan'], ['phu-huynh', 'Phụ huynh', '/quan-tri/tai-khoan'], ['lop', 'Lớp', '/quan-tri/lop']].map(([k, label, to]) => <li key={k}><Link to={to!}><b>{n(k!)}</b><span>{label}</span></Link></li>)}
            {CONTENT_KINDS.filter((k) => n(k.id) > 0).map((k) => <li key={k.id}><Link to={`/quan-tri/noi-dung?loai=${k.id}`}><b>{n(k.id)}</b><span>{k.label}</span></Link></li>)}
          </ul>
        </section>
      </> : null}
      <section className="tc-card" aria-labelledby="qt-places">
        <h2 id="qt-places" className="ad-h2">Sửa gì, ở đâu</h2>
        <div className="qt-places">
          {PLACES.map((g) => (
            <div key={g.label}>
              <h3><Icon name={g.icon} size={18} /> {g.label}</h3>
              <ul>{g.items.map((p) => <li key={p.to}><Link to={p.to}>{p.label}</Link><span className="tc-small tc-muted">{p.what}</span></li>)}</ul>
            </div>
          ))}
        </div>
      </section>
      {log.data?.length ? (
        <section className="tc-card" aria-labelledby="qt-recent">
          <div className="tc-row"><h2 id="qt-recent" className="ad-h2">Thay đổi gần đây</h2><span className="tc-spacer" /><Link to="/quan-tri/nhat-ky">Xem hết</Link></div>
          <LogList rows={log.data} act={act} />
        </section>
      ) : null}
    </div>
  );
}
