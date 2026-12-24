import type { AccountApproval, Role } from '@openedu/contracts';

/** Tài khoản quản trị đã khoá (SQL 42): dùng chung màn chờ của người chưa được duyệt, kèm lí do. */
export function lockedState(role: Role, reason?: unknown, at?: unknown): AccountApproval {
  return {
    status: 'locked',
    wantRole: role === 'admin' ? 'teacher' : role,
    ...(reason ? { reason: String(reason) } : {}),
    requestedAt: String(at ?? ''),
  };
}
