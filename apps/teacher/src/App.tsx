import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router';
import { CatalogGate, useCurrentUser, useEmbedOriginsSync, useMediaUploader } from '@openedu/data';
import { setEmbedOrigins } from '@openedu/lesson-player';
import { Layout } from './components/Layout';
import { FocusGradeProvider } from './lib/focusGrade';
import { MediaUploadProvider } from '@openedu/activity-engine/media';
import { Empty, Loading } from './components/common';
import { useSiteApply } from './components/Site';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Lessons } from './pages/Lessons';

const LessonEditor = lazy(() => import('./pages/editor/LessonEditor'));
const ItemBank = lazy(() => import('./pages/ItemBank'));
const DocHieu = lazy(() => import('./pages/dochieu/DocHieu'));
const PassagePrint = lazy(() => import('./pages/dochieu/PassagePrint'));
const GivenHome = lazy(() => import('./pages/assign/GivenHome'));
const NewAssign = lazy(() => import('./pages/assign/NewAssign'));
const AssignmentResult = lazy(() => import('./pages/assign/Result'));
const Classes = lazy(() => import('./pages/Classes'));
const LiveStart = lazy(() => import('./pages/LiveStart'));
const PastLives = lazy(() => import('./pages/live/PastLives'));
const LiveControl = lazy(() => import('./pages/LiveControl'));
const PaperCards = lazy(() => import('./pages/live/PaperCards'));
const DiscussList = lazy(() => import('./pages/discuss/DiscussList'));
const DiscussBoard = lazy(() => import('./pages/discuss/DiscussBoard'));
const DiscussTv = lazy(() => import('./pages/discuss/DiscussTv'));
const SoDoLop = lazy(() => import('./pages/lop/SoDoLop'));
const Heatmap = lazy(() => import('./pages/Heatmap'));
const SkillCatalog = lazy(() => import('./pages/SkillCatalog'));
const KnowledgeRedirect = lazy(() => import('./pages/Heatmap').then((m) => ({ default: m.KnowledgeRedirect })));
const StudentProfile = lazy(() => import('./pages/StudentProfile'));
const Students = lazy(() => import('./pages/Students'));
const WorkTasks = lazy(() => import('./pages/assess/WorkTasks'));
const BatchUpload = lazy(() => import('./pages/assess/BatchUpload'));
const ReviewQueue = lazy(() => import('./pages/assess/Review'));
const Submissions = lazy(() => import('./pages/assess/Submissions'));
const ReviewScreen = lazy(() => import('./pages/assess/Review').then((m) => ({ default: m.ReviewScreen })));
const Rubrics = lazy(() => import('./pages/assess/Rubrics'));
const Tt27 = lazy(() => import('./pages/assess/Tt27'));
const BehaviorPage = lazy(() => import('./pages/assess/Behavior'));
const ClassGardenTeacher = lazy(() => import('./pages/rewards/ClassGarden'));
const ExamStats = lazy(() => import('./pages/exam/ExamStats'));
const BongHoa = lazy(() => import('./pages/rewards/BongHoa'));
const Attendance = lazy(() => import('./pages/assess/Attendance'));
const ExamHome = lazy(() => import('./pages/exam/ExamHome'));
const MatrixEditor = lazy(() => import('./pages/exam/MatrixEditor'));
const ExamBuilder = lazy(() => import('./pages/exam/ExamBuilder'));
const ExamFromFile = lazy(() => import('./pages/exam/ExamFromFile'));
const ExamPrint = lazy(() => import('./pages/exam/ExamPrint'));
const ExamResults = lazy(() => import('./pages/exam/ExamResults'));
const OnThiHome = lazy(() => import('./pages/onthi/OnThiHome'));
const OnThiDetail = lazy(() => import('./pages/onthi/OnThiDetail'));
const OnThiAssignDetail = lazy(() => import('./pages/onthi/AssignDetail'));
const QPackAssignTrack = lazy(() => import('./pages/qpack/AssignTrack'));
const Reports = lazy(() => import('./pages/admin/Reports'));
const GradeMap = lazy(() => import('./pages/admin/GradeMap'));
const PhanQuyen = lazy(() => import('./pages/PhanQuyen'));
const ParentHub = lazy(() => import('./pages/parents/ParentHub'));
const NotifySettings = lazy(() => import('./pages/NotifySettings'));
const PersonalSettings = lazy(() => import('./pages/PersonalSettings'));
const AdminClasses = lazy(() => import('./pages/admin/Lop'));
const AdminUsers = lazy(() => import('./pages/admin/TaiKhoan'));
const AdminSettings = lazy(() => import('./pages/admin/CaiDatTruong'));
const ConnectApps = lazy(() => import('./pages/admin/ConnectApps'));
const AdminStorage = lazy(() => import('./pages/admin/Storage'));
const BridgePage = lazy(() => import('./pages/bridge/BridgePage'));
const ClassPages = lazy(() => import('./pages/pages/ClassPages'));
const TeacherLtiAuth = lazy(() => import('./pages/pages/LtiAuth'));
const BehaviorStats = lazy(() => import('./pages/assess/BehaviorStats'));
const ChangePassword = lazy(() => import('./pages/Password'));
const ArenaHome = lazy(() => import('./pages/arena/ArenaHome'));
const CupDetail = lazy(() => import('./pages/arena/CupDetail'));
const CupTv = lazy(() => import('./pages/arena/CupTv'));
const Certificates = lazy(() => import('./pages/arena/Certificates'));
const NopBai = lazy(() => import('./pages/nopbai/NopBai'));
const HopNopBai = lazy(() => import('./pages/nopbai/HopNopBai'));
const Waiting = lazy(() => import('./pages/Waiting'));
const QuanTri = lazy(() => import('./pages/admin/quantri/BangQuanTri'));
const NoiDung = lazy(() => import('./pages/admin/quantri/NoiDung'));
const GiaoDien = lazy(() => import('./pages/admin/quantri/GiaoDien'));
const DanhMuc = lazy(() => import('./pages/admin/quantri/DanhMuc'));
const MauChung = lazy(() => import('./pages/admin/quantri/MauChung'));
const NhatKy = lazy(() => import('./pages/admin/quantri/NhatKy'));
const AdminSignups = lazy(() => import('./pages/admin/Signups'));
const ForcedChange = lazy(() => import('./pages/Password').then((m) => ({ default: m.ForcedChange })));

export function App() {
  const me = useCurrentUser();
  useSiteApply();
  const staff = !me.data?.approval && (me.data?.role === 'teacher' || me.data?.role === 'admin');
  useEmbedOriginsSync(setEmbedOrigins, staff);
  const uploader = useMediaUploader();
  if (me.isLoading) return <div className="tc-app theme-pro tc-center"><Loading /></div>;
  const user = me.data;
  // Tự đăng kí, quản trị chưa duyệt → chỉ thấy màn chờ.
  if (user?.approval) return <Suspense fallback={<Loading />}><Waiting user={user} /></Suspense>;
  if (!user || (user.role !== 'teacher' && user.role !== 'admin')) return <Login wrongRole={user ?? null} />;
  // Mật khẩu tạm do quản trị cấp → đổi trước khi vào (docs/MAT_KHAU.md).
  if (user.mustChangePassword) return <Suspense fallback={<Loading />}><ForcedChange user={user} /></Suspense>;
  return (
    <CatalogGate>
    <MediaUploadProvider value={uploader}>
    <FocusGradeProvider userId={user.id}>
    <Routes>
      <Route path="lti/auth" element={<Suspense fallback={<Loading />}><TeacherLtiAuth user={user} /></Suspense>} />
      <Route path="thao-luan/:id/tv" element={<Suspense fallback={<Loading />}><DiscussTv /></Suspense>} />
      <Route path="dau-truong/giai/:id/tv" element={<Suspense fallback={<Loading />}><CupTv /></Suspense>} />
      <Route element={<Layout user={user} />}>
        <Route index element={<Dashboard user={user} />} />
        <Route path="bai-giang" element={<Lessons user={user} />} />
        <Route path="bai-giang/:id" element={<Suspense fallback={<Loading label="Đang mở trình soạn…" />}><LessonEditor user={user} /></Suspense>} />
        <Route path="ngan-hang" element={<Suspense fallback={<Loading />}><ItemBank /></Suspense>} />
        <Route path="doc-hieu" element={<Suspense fallback={<Loading />}><DocHieu /></Suspense>} />
        <Route path="doc-hieu/:id/in" element={<Suspense fallback={<Loading />}><PassagePrint /></Suspense>} />
        <Route path="giao-bai" element={<Suspense fallback={<Loading />}><GivenHome user={user} /></Suspense>} />
        <Route path="giao-bai/moi" element={<Suspense fallback={<Loading />}><NewAssign user={user} /></Suspense>} />
        <Route path="giao-bai/xem/:id" element={<Suspense fallback={<Loading />}><AssignmentResult user={user} /></Suspense>} />
        <Route path="giao-bai/goi/:id" element={<Suspense fallback={<Loading />}><QPackAssignTrack user={user} /></Suspense>} />
        <Route path="lop" element={<Suspense fallback={<Loading />}><Classes user={user} /></Suspense>} />
        <Route path="kien-thuc" element={<Suspense fallback={<Loading />}><KnowledgeRedirect user={user} /></Suspense>} />
        <Route path="ki-nang" element={<Suspense fallback={<Loading />}><SkillCatalog user={user} /></Suspense>} />
        <Route path="lop/:classId/so-do" element={<Suspense fallback={<Loading />}><SoDoLop user={user} /></Suspense>} />
        <Route path="lop/:classId/ban-do-kien-thuc" element={<Suspense fallback={<Loading />}><Heatmap user={user} /></Suspense>} />
        <Route path="hoc-sinh" element={<Suspense fallback={<Loading />}><Students user={user} /></Suspense>} />
        <Route path="hoc-sinh/:studentId" element={<Suspense fallback={<Loading />}><StudentProfile user={user} /></Suspense>} />
        <Route path="truc-tiep" element={<Suspense fallback={<Loading />}><LiveStart user={user} /></Suspense>} />
        <Route path="dau-truong" element={<Suspense fallback={<Loading />}><ArenaHome user={user} /></Suspense>} />
        <Route path="dau-truong/giai/:id" element={<Suspense fallback={<Loading />}><CupDetail user={user} /></Suspense>} />
        <Route path="dau-truong/giay-khen" element={<Suspense fallback={<Loading />}><Certificates user={user} /></Suspense>} />
        <Route path="on-thi" element={<Suspense fallback={<Loading />}><OnThiHome user={user} /></Suspense>} />
        <Route path="on-thi/giao/:id" element={<Suspense fallback={<Loading />}><OnThiAssignDetail user={user} /></Suspense>} />
        <Route path="on-thi/:id" element={<Suspense fallback={<Loading />}><OnThiDetail user={user} /></Suspense>} />
        <Route path="thao-luan" element={<Suspense fallback={<Loading />}><DiscussList user={user} /></Suspense>} />
        <Route path="thao-luan/:id" element={<Suspense fallback={<Loading />}><DiscussBoard user={user} /></Suspense>} />
        <Route path="nop-bai" element={<Suspense fallback={<Loading />}><NopBai user={user} /></Suspense>} />
        <Route path="nop-bai/:id" element={<Suspense fallback={<Loading />}><HopNopBai user={user} /></Suspense>} />
        <Route path="truc-tiep/da-day" element={<Suspense fallback={<Loading />}><PastLives user={user} /></Suspense>} />
        <Route path="truc-tiep/da-day/:sessionId" element={<Suspense fallback={<Loading />}><PastLives user={user} /></Suspense>} />
        <Route path="truc-tiep/the-giay" element={<Suspense fallback={<Loading />}><PaperCards user={user} /></Suspense>} />
        <Route path="truc-tiep/:sessionId" element={<Suspense fallback={<Loading />}><LiveControl user={user} /></Suspense>} />
        <Route path="bai-viet" element={<Suspense fallback={<Loading />}><WorkTasks user={user} /></Suspense>} />
        <Route path="bai-viet/:taskId/chup" element={<Suspense fallback={<Loading />}><BatchUpload /></Suspense>} />
        <Route path="cham-bai" element={<Suspense fallback={<Loading />}><ReviewQueue user={user} /></Suspense>} />
        <Route path="cham-bai/:submissionId" element={<Suspense fallback={<Loading />}><ReviewScreen user={user} /></Suspense>} />
        <Route path="bai-nop" element={<Suspense fallback={<Loading />}><Submissions user={user} /></Suspense>} />
        <Route path="rubric" element={<Suspense fallback={<Loading />}><Rubrics user={user} /></Suspense>} />
        <Route path="tt27" element={<Suspense fallback={<Loading />}><Tt27 user={user} /></Suspense>} />
        <Route path="thi-dua" element={<Suspense fallback={<Loading />}><BehaviorPage user={user} /></Suspense>} />
        <Route path="vuon-lop" element={<Suspense fallback={<Loading />}><ClassGardenTeacher user={user} /></Suspense>} />
        <Route path="bong-hoa" element={<Suspense fallback={<Loading />}><BongHoa user={user} /></Suspense>} />
        <Route path="diem-danh" element={<Suspense fallback={<Loading />}><Attendance user={user} /></Suspense>} />
        <Route path="de-kiem-tra" element={<Suspense fallback={<Loading />}><ExamHome user={user} /></Suspense>} />
        <Route path="de-kiem-tra/thong-ke" element={<Suspense fallback={<Loading />}><ExamStats user={user} /></Suspense>} />
        <Route path="de-kiem-tra/ma-tran/:id" element={<Suspense fallback={<Loading />}><MatrixEditor /></Suspense>} />
        <Route path="de-kiem-tra/tu-tep" element={<Suspense fallback={<Loading />}><ExamFromFile user={user} /></Suspense>} />
        <Route path="de-kiem-tra/ra-de" element={<Suspense fallback={<Loading />}><ExamBuilder user={user} /></Suspense>} />
        <Route path="de-kiem-tra/:examId/sua" element={<Suspense fallback={<Loading />}><ExamBuilder user={user} /></Suspense>} />
        <Route path="de-kiem-tra/:examId/in" element={<Suspense fallback={<Loading />}><ExamPrint /></Suspense>} />
        <Route path="de-kiem-tra/:examId/ket-qua" element={<Suspense fallback={<Loading />}><ExamResults user={user} /></Suspense>} />
        <Route path="bao-cao" element={<Suspense fallback={<Loading />}><Reports user={user} /></Suspense>} />
        <Route path="bao-cao/ban-do-khoi" element={<Suspense fallback={<Loading />}><GradeMap user={user} /></Suspense>} />
        <Route path="phan-quyen" element={<Suspense fallback={<Loading />}><PhanQuyen user={user} /></Suspense>} />
        <Route path="phu-huynh" element={<Suspense fallback={<Loading />}><ParentHub user={user} /></Suspense>} />
        <Route path="thong-bao" element={<Suspense fallback={<Loading />}><NotifySettings /></Suspense>} />
        <Route path="cai-dat" element={<Suspense fallback={<Loading />}><PersonalSettings /></Suspense>} />
        <Route path="thi-dua/thong-ke" element={<Suspense fallback={<Loading />}><BehaviorStats user={user} /></Suspense>} />
        <Route path="bao-cao-bai-giao" element={<OldReport />} />
        <Route path="doi-mat-khau" element={<Suspense fallback={<Loading />}><ChangePassword /></Suspense>} />
        <Route path="trang-hoc" element={<Suspense fallback={<Loading />}><ClassPages user={user} /></Suspense>} />
        <Route path="ung-dung-cua-toi" element={user.role === 'admin' ? <Navigate to="/quan-tri/ung-dung" replace /> : <Suspense fallback={<Loading />}><ConnectApps mine /></Suspense>} />
        <Route path="xuat-nhap" element={<Suspense fallback={<Loading />}><BridgePage user={user} /></Suspense>} />
        <Route path="quan-tri" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><QuanTri /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/noi-dung" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><NoiDung /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/giao-dien" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><GiaoDien /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/danh-muc" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><DanhMuc /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/mau" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><MauChung /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/nhat-ky" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><NhatKy /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/lop" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><AdminClasses /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/tai-khoan" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><AdminUsers /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/duyet-tai-khoan" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><AdminSignups /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/luu-tru" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><AdminStorage /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/cai-dat" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><AdminSettings /></Suspense> : <AdminOnly />} />
        <Route path="quan-tri/ung-dung" element={user.role === 'admin' ? <Suspense fallback={<Loading />}><ConnectApps /></Suspense> : <AdminOnly />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </FocusGradeProvider>
    </MediaUploadProvider>
    </CatalogGate>
  );
}

/** Địa chỉ cũ của Báo cáo bài giao: giờ là mục Bảng điểm trong Giao bài & kết quả. */
function OldReport() {
  const n = new URLSearchParams(useLocation().search);
  n.set('xem', 'bang');
  return <Navigate to={`/giao-bai?${n.toString()}`} replace />;
}

/** GV mở địa chỉ của quản trị (vd bấm link được gửi): nói rõ thay vì lặng lẽ đưa về Tổng quan. */
function AdminOnly() {
  return (
    <div className="tc-page" data-testid="admin-only">
      <Empty icon="lock" title="Trang này chỉ dành cho quản trị trường">
        <p className="tc-muted">Cần dùng trang này, thầy/cô nhờ quản trị trường làm giúp hoặc đăng nhập bằng tài khoản quản trị.</p>
        <Link className="tc-btn tc-btn--primary" to="/">Về Tổng quan</Link>
      </Empty>
    </div>
  );
}
