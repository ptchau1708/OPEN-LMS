/** Quản trị → Giao diện: tên, logo, màu; bảng tin; thực đơn giáo viên; trang nhà học sinh; sửa chữ (docs/QUAN_TRI.md). */
import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router';
import { type Site, type SiteKey } from '@openedu/contracts';
import { useAdminDo, useSiteQuery, type AdminDo } from '@openedu/data';
import { ErrorNote, Loading, PageHead } from '../../../components/common';
import { DoNote } from './chung';
import { BangTin } from './BangTin';
import { ThuongHieu } from './ThuongHieu';
import { MenuGv, MenuHs } from './ThucDon';

const SuaChu = lazy(() => import('./SuaChu'));

type Tab = 'thuong-hieu' | 'bang-tin' | 'thuc-don' | 'trang-nha' | 'sua-chu';
const TABS: { id: Tab; label: string; sub: string }[] = [
  { id: 'thuong-hieu', label: 'Tên, logo, màu', sub: 'Tên ứng dụng, logo và màu mà cả trường nhìn thấy.' },
  { id: 'bang-tin', label: 'Bảng tin', sub: 'Dòng tin ở đầu trang: nghỉ lễ, lịch họp, nhắc việc. Hẹn giờ hiện và giờ tắt được.' },
  { id: 'thuc-don', label: 'Thực đơn giáo viên', sub: 'Thanh bên của app giáo viên. Ẩn ở đây chỉ dọn cho gọn, vẫn tìm được bằng Ctrl+K; muốn khoá hẳn một chức năng thì dùng trang Phân quyền.' },
  { id: 'trang-nha', label: 'Trang nhà học sinh', sub: 'Các nút ở thanh dưới và các ô ở góc lớp. Muốn khoá hẳn một phần với học sinh thì dùng trang Phân quyền.' },
  { id: 'sua-chu', label: 'Sửa chữ', sub: 'Tìm một câu chữ trên màn hình rồi viết lại theo ý trường mình.' },
];

export interface TabProps<K extends SiteKey> { value: Site[K]; act: AdminDo; save: (key: K, value: Site[K] | null) => Promise<boolean> }

export default function GiaoDien() {
  const [sp, setSp] = useSearchParams();
  const tab = TABS.find((t) => t.id === sp.get('the')) ?? TABS[0]!;
  const q = useSiteQuery();
  const act = useAdminDo();
  const save = <K extends SiteKey>(key: K, value: Site[K] | null) => act.run(value === null ? 'Đã về bản gốc.' : 'Đã lưu. Máy đang mở app thấy thay đổi sau vài phút, hoặc ngay khi tải lại trang.', (s) => s.save(key, value));
  const ready = !!q.data && !q.isPlaceholderData;
  const site = q.data ?? {};
  // Lưu xong (hoặc quản trị khác vừa đổi) thì phần nhập lấy lại từ bản mới.
  const k = (x: unknown) => JSON.stringify(x ?? null);
  return (
    <div className="tc-page">
      <PageHead title="Giao diện" sub={tab.sub} />
      <div className="tc-tabs qt-tabs" role="tablist" aria-label="Phần giao diện">
        {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={t.id === tab.id} onClick={() => { act.close(); setSp({ the: t.id }, { replace: true }); }}>{t.label}</button>)}
      </div>
      <DoNote act={act} />
      {!ready && !q.error ? <Loading /> : null}
      <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      {ready ? (
        tab.id === 'thuong-hieu' ? <ThuongHieu key={k(site.brand)} value={site.brand} act={act} save={save} />
          : tab.id === 'bang-tin' ? <BangTin key={k(site.banners)} value={site.banners} act={act} save={save} />
            : tab.id === 'thuc-don' ? <MenuGv key={k(site.menuGv)} value={site.menuGv} act={act} save={save} />
              : tab.id === 'trang-nha' ? <MenuHs key={k(site.menuHs)} value={site.menuHs} act={act} save={save} />
                : <Suspense fallback={<Loading />}><SuaChu key={k(site.words)} value={site.words} act={act} save={save} /></Suspense>
      ) : null}
    </div>
  );
}
