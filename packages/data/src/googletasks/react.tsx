/** Hook Google Tasks (khoá react-query bắt đầu bằng 'gtasks'). */
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GTasksStatus } from '../gtasks';
import { GTASKS_SCOPES } from '../gtasks';
import { requestGoogleCode } from '../export/gis';
import { useCurrentUser, useDataSource } from '../react';
import { GTasksError, getGTasks } from './source';

/** Việc trên điện thoại có thể đổi bất cứ lúc nào: tự lấy lại mỗi 2 phút khi trang đang mở, và khi quay lại tab. */
export const GTASKS_REFRESH_MS = 120_000;
/** Lỗi phải kết nối lại / quản trị phải làm — thử lại vô ích. */
const FINAL = new Set(['revoked', 'not_connected', 'no_email', 'not_configured', 'wrong_email', 'scope', 'config', 'api_disabled', 'redirect_mismatch', 'forbidden', 'need_sql']);

export function useGTasksSource() {
  return getGTasks(useDataSource());
}

function useStaff() {
  const me = useCurrentUser().data;
  return !!me && (me.role === 'teacher' || me.role === 'admin');
}

export function useGTasksStatus(enabled = true) {
  const src = useGTasksSource();
  const staff = useStaff();
  return useQuery({ queryKey: ['gtasks', 'status'], queryFn: () => src.status(), enabled: enabled && staff, staleTime: 60_000, retry: (n, e) => n < 1 && !(e instanceof GTasksError && FINAL.has(e.code)) });
}

export function useGTasks(enabled = true) {
  const src = useGTasksSource();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['gtasks', 'list'],
    queryFn: () => src.list(),
    enabled,
    staleTime: 30_000,
    refetchInterval: GTASKS_REFRESH_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: (n, e) => n < 1 && !(e instanceof GTasksError && FINAL.has(e.code)),
  });
  // Quyền bị gỡ / chưa kết nối → tải lại trạng thái để thẻ hiện nút Kết nối.
  const code = q.error instanceof GTasksError ? q.error.code : '';
  useEffect(() => {
    if (code === 'revoked' || code === 'not_connected') void qc.invalidateQueries({ queryKey: ['gtasks', 'status'] });
  }, [code, qc]);
  return q;
}

/** Kết nối. Supabase: mở cửa sổ Google (chọn sẵn email bắt buộc) rồi gửi mã lên máy chủ. Demo: demoEmail. */
export function useConnectGTasks() {
  const ds = useDataSource();
  const src = useGTasksSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (arg: { demoEmail?: string } = {}) => {
      if (ds.mode === 'demo') return src.connect({ demoEmail: arg.demoEmail });
      const st = qc.getQueryData<GTasksStatus>(['gtasks', 'status']);
      const code = await requestGoogleCode(GTASKS_SCOPES, { loginHint: st?.expectedEmail ?? undefined });
      return src.connect({ code });
    },
    onSuccess: (st) => {
      qc.setQueryData(['gtasks', 'status'], st);
      void qc.invalidateQueries({ queryKey: ['gtasks', 'list'] });
    },
  });
}

export function useDisconnectGTasks() {
  const src = useGTasksSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => src.disconnect(),
    onSuccess: (st) => {
      qc.setQueryData(['gtasks', 'status'], st);
      qc.removeQueries({ queryKey: ['gtasks', 'list'] });
    },
  });
}

export function useGTasksDemoAccounts(enabled: boolean) {
  const src = useGTasksSource();
  return useQuery({ queryKey: ['gtasks', 'demo-accounts'], queryFn: () => src.demoAccounts?.() ?? Promise.resolve([]), enabled: enabled && !!src.demoAccounts });
}

/** Quản trị: email Google của GV. data null = CSDL chưa chạy SQL 38. */
export function useStaffGoogleEmails(enabled = true) {
  const src = useGTasksSource();
  return useQuery({ queryKey: ['gtasks', 'staff'], queryFn: () => src.staffEmails(), enabled });
}

export function useSetGoogleEmail() {
  const src = useGTasksSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, email }: { userId: string; email: string | null }) => src.setEmail(userId, email),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['gtasks'] }),
  });
}
