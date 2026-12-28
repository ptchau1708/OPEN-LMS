/** Hook React Query cho Phase 5 (khóa bắt đầu bằng 'school'). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { ClassSeats, CreateTeacherInput, Grade, LockInput, ParentRegisterInput, ReportRange, Role, SaveClassInput, SaveUserInput, SchoolSettings, SchoolSource, SignupDecision, SignupInput, SignupStatus, SubjectId } from '@openedu/contracts';
import { qk, useCurrentUser, useDataSource } from '../react';
import { getSchoolSource } from './source';

export const schoolKeys = {
  all: ['school'] as const,
  codes: (classId?: string) => ['school', 'codes', classId] as const,
  links: (classId?: string) => ['school', 'links', classId] as const,
  digest: (childId?: string, weekStart?: string) => ['school', 'digest', childId, weekStart ?? null] as const,
  overview: (range?: ReportRange) => ['school', 'overview', range ?? {}] as const,
  gradeHeatmap: (grade?: Grade, subject?: SubjectId) => ['school', 'gradeHeatmap', grade, subject ?? 'toan'] as const,
  settings: ['school', 'settings'] as const,
  users: (f?: { role?: Role; classId?: string }) => ['school', 'users', f ?? {}] as const,
  signups: (status: SignupStatus) => ['school', 'signups', status] as const,
  signupCount: ['school', 'signups', 'count'] as const,
  removed: (classId?: string) => ['school', 'removed', classId] as const,
  seats: (classId?: string) => ['school', 'seats', classId] as const,
  loginCardsAll: ['school', 'loginCards'] as const,
  loginCards: (classId: string) => ['school', 'loginCards', classId] as const,
};

export function useSchoolSource(): SchoolSource {
  return getSchoolSource(useDataSource());
}

/* ---- mã liên kết & phụ huynh ---- */
export function useGuardianCodes(classId?: string) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.codes(classId), queryFn: () => s.listGuardianCodes(classId as string), enabled: !!classId });
}
export function useCreateGuardianCodes() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { classId: string; studentIds?: string[] }) => s.createGuardianCodes(v.classId, v.studentIds),
    onSuccess: (_d, v) => void qc.invalidateQueries({ queryKey: schoolKeys.codes(v.classId) }),
  });
}
export function useRevokeGuardianCode() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (code: string) => s.revokeGuardianCode(code), onSuccess: () => void qc.invalidateQueries({ queryKey: ['school', 'codes'] }) });
}
export function useGuardianLinks(classId?: string) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.links(classId), queryFn: () => s.listGuardianLinks(classId as string), enabled: !!classId });
}
export function useRevokeGuardianLink() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { parentId: string; studentId: string }) => s.revokeGuardianLink(v.parentId, v.studentId),
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ['school', 'links'] });
      void qc.invalidateQueries({ queryKey: qk.children(v.parentId) });
    },
  });
}
export function useRegisterParent() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: ParentRegisterInput) => s.registerParent(v),
    onSuccess: (p) => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(qk.me, p);
    },
  });
}
export function useRedeemGuardianCode() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => s.redeemGuardianCode(code),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['children'] }),
  });
}
export function useParentDigest(childId?: string, weekStart?: string) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.digest(childId, weekStart), queryFn: () => s.getParentDigest(childId as string, weekStart), enabled: !!childId });
}

/* ---- báo cáo ---- */
export function useSchoolOverview(range?: ReportRange, enabled = true) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.overview(range), queryFn: () => s.getSchoolOverview(range), enabled });
}
export function useGradeHeatmap(grade?: Grade, subject?: SubjectId) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.gradeHeatmap(grade, subject), queryFn: () => s.getGradeHeatmap(grade as Grade, subject), enabled: !!grade });
}

/* ---- quản trị ---- */
export function useSchoolSettings(opts: { enabled?: boolean } = {}) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.settings, queryFn: () => s.getSchoolSettings(), enabled: opts.enabled ?? true });
}
export function useSaveSchoolSettings() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: SchoolSettings) => s.saveSchoolSettings(v), onSuccess: () => void qc.invalidateQueries({ queryKey: schoolKeys.all }) });
}
export function useSchoolUsers(filter?: { role?: Role; classId?: string }) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.users(filter), queryFn: () => s.listSchoolUsers(filter) });
}
function invalidateRoster(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: schoolKeys.all });
  void qc.invalidateQueries({ queryKey: ['classes'] });
  void qc.invalidateQueries({ queryKey: ['class'] });
  void qc.invalidateQueries({ queryKey: ['students'] });
  void qc.invalidateQueries({ queryKey: qk.demoUsers });
}
export function useSaveClass() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: SaveClassInput) => s.saveClass(v), onSuccess: () => invalidateRoster(qc) });
}
/* ---- sửa, chuyển lớp, khoá tài khoản; thẻ QR (SQL 42) ---- */
export function useSaveUser() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: SaveUserInput) => s.saveUser(v), onSuccess: () => invalidateRoster(qc) });
}
/** Sửa họ tên học sinh (SQL 43). Tên hiện ở hầu hết các trang nên nạp lại mọi dữ liệu đang mở. */
export function useRenameStudent() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { studentId: string; name: string }) => s.renameStudent(v.studentId, v.name), onSuccess: () => void qc.invalidateQueries() });
}
export function useMoveStudents() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { studentIds: string[]; classId: string | null }) => s.moveStudents(v.studentIds, v.classId), onSuccess: () => invalidateRoster(qc) });
}
/* ---- xoá học sinh khỏi lớp, đưa trở lại (SQL 49): đổi danh sách lớp ở mọi trang nên nạp lại mọi dữ liệu đang mở ---- */
export function useRemovedStudents(classId?: string) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.removed(classId), queryFn: () => s.listRemovedStudents(classId as string), enabled: !!classId, retry: false });
}
export function useRemoveFromClass() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { classId: string; studentIds: string[] }) => s.removeFromClass(v.classId, v.studentIds), onSuccess: () => void qc.invalidateQueries() });
}
export function useRestoreToClass() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { classId: string; studentIds: string[] }) => s.restoreToClass(v.classId, v.studentIds), onSuccess: () => void qc.invalidateQueries() });
}
/* ---- sơ đồ chỗ ngồi (SQL 50) ---- */
export function useClassSeats(classId?: string) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.seats(classId), queryFn: () => s.getClassSeats(classId as string), enabled: !!classId, retry: false });
}
export function useSaveClassSeats() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { classId: string; doc: ClassSeats }) => s.saveClassSeats(v.classId, v.doc), onSuccess: (d, v) => qc.setQueryData(schoolKeys.seats(v.classId), d) });
}
export function useSetLock() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: LockInput) => s.setLock(v), onSuccess: () => invalidateRoster(qc) });
}
export function useLoginCards(classId: string | undefined, enabled = true) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.loginCards(classId ?? ''), queryFn: () => s.listLoginCards(classId!), enabled: !!classId && enabled, retry: false });
}
export function useIssueLoginCards() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (ids: string[]) => s.issueLoginCards(ids), onSuccess: () => void qc.invalidateQueries({ queryKey: schoolKeys.loginCardsAll }) });
}
export function useRevokeLoginCards() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (ids: string[]) => s.revokeLoginCards(ids), onSuccess: () => void qc.invalidateQueries({ queryKey: schoolKeys.loginCardsAll }) });
}
/** Học sinh vào bằng thẻ QR. Xong thì bỏ mọi dữ liệu của người dùng máy trước đó. */
export function useCardSignIn() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => s.signInWithCard(token),
    onSuccess: (p) => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(qk.me, p);
    },
  });
}

export function useCreateTeacher() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: CreateTeacherInput) => s.createTeacher(v), onSuccess: () => invalidateRoster(qc) });
}
export function useBulkCreateStudents() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { classId: string; names: string[] }) => s.bulkCreateStudents(v.classId, v.names), onSuccess: () => invalidateRoster(qc) });
}
/* ---- tự đăng kí, chờ duyệt (SQL 39) ---- */
export function useSignUp() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: SignupInput) => s.signUp(v),
    onSuccess: (p) => {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(qk.me, p);
    },
  });
}
export function useSignups(status: SignupStatus) {
  const s = useSchoolSource();
  return useQuery({ queryKey: schoolKeys.signups(status), queryFn: () => s.listSignups(status), retry: false });
}
/** Số tài khoản chờ duyệt (quản trị). Lỗi / chưa chạy SQL 39 → 0. */
export function useSignupCount(enabled: boolean): number {
  const s = useSchoolSource();
  const q = useQuery({ queryKey: schoolKeys.signupCount, queryFn: () => s.countSignups().catch(() => 0), enabled, refetchInterval: 120_000, retry: false });
  return enabled ? q.data ?? 0 : 0;
}
export function useDecideSignup() {
  const s = useSchoolSource();
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: SignupDecision) => s.decideSignup(v), onSuccess: () => invalidateRoster(qc) });
}
/** Màn chờ duyệt: tự hỏi lại 30 giây một lần (và khi mở lại trang). Vừa được duyệt → tải lại mọi dữ liệu. */
export function useApprovalWatch() {
  const q = useCurrentUser();
  const qc = useQueryClient();
  const { refetch } = q;
  const waiting = !!q.data?.approval;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void refetch(), 30_000);
    return () => { clearInterval(t); };
  }, [waiting, refetch]);
  const check = async () => {
    const r = await refetch();
    if (r.data && !r.data.approval) await qc.invalidateQueries({ predicate: (x) => x.queryKey[0] !== 'me' });
    return r.data ?? null;
  };
  return { me: q.data ?? null, checking: q.isFetching, check };
}

export function useResetPassword() {
  const s = useSchoolSource();
  return useMutation({ mutationFn: (userId: string) => s.resetPassword(userId) });
}
