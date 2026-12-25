/** Hook cho phân quyền (khóa bắt đầu bằng 'access'). */
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { appKey, pageKey, type AccessGroup } from '@openedu/contracts';
import { useLtiTools } from '../connect';
import { useClassPages, type ClassPage } from '../pages';
import { useCurrentUser, useDataSource } from '../react';
import { getAccessSource } from './source';

/** Bản đọc được gần nhất: mở app là ẩn đúng ngay, mất mạng vẫn giữ. */
const LAST = (uid: string) => `oe-quyen:${uid}`;
function readLast(uid: string): string[] | undefined {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(LAST(uid)) ?? 'null');
    return Array.isArray(v) ? v.map(String) : undefined;
  } catch { return undefined; }
}
function keepLast(uid: string, off: string[]): void {
  try { window.localStorage.setItem(LAST(uid), JSON.stringify(off)); } catch { /* máy không cho lưu */ }
}

export interface MyAccess {
  off: ReadonlySet<string>;
  can: (key: string) => boolean;
  /** Trang học: tính cả trang chứa nó và ứng dụng nó mở. */
  canPage: (p: Pick<ClassPage, 'id' | 'parentId' | 'appId'>, all: ClassPage[]) => boolean;
}

/** Người đang đăng nhập được dùng những gì. Quản trị, phụ huynh: mọi thứ. Đọc lỗi thì theo lần đọc trước, chưa có thì mở (máy chủ vẫn chặn). */
export function useMyAccess(): MyAccess {
  const ds = useDataSource();
  const qc = useQueryClient();
  const me = useCurrentUser().data;
  const uid = me && !me.approval && (me.role === 'student' || me.role === 'teacher') ? me.id : '';
  const q = useQuery({
    queryKey: ['access', 'me', uid],
    queryFn: async () => {
      const off = await (await getAccessSource(ds)).myOff();
      // Thầy/cô vừa đổi quyền: đọc lại danh sách ứng dụng, trang học (máy chủ đã lọc theo quyền cũ).
      if ((readLast(uid) ?? []).join() !== off.join()) { void qc.invalidateQueries({ queryKey: ['connect'] }); void qc.invalidateQueries({ queryKey: ['pages'] }); void qc.invalidateQueries({ queryKey: ['discuss'] }); }
      keepLast(uid, off);
      return off;
    },
    enabled: !!uid, staleTime: 60_000, refetchInterval: 5 * 60_000, refetchOnWindowFocus: true, retry: 1, placeholderData: () => readLast(uid),
  });
  const list = q.data ?? (uid ? readLast(uid) : undefined);
  const sig = (list ?? []).join('|');
  return useMemo(() => {
    const off = new Set(sig ? sig.split('|') : []);
    const can = (key: string) => !off.has(key);
    return {
      off, can,
      canPage: (p, all) => {
        if (!can('ung-dung') || (p.appId && !can(appKey(p.appId)))) return false;
        for (let cur: Pick<ClassPage, 'id' | 'parentId'> | undefined = p, d = 0; cur && d < 6; d++) {
          if (!can(pageKey(cur.id))) return false;
          const up: string | null = cur.parentId;
          cur = up ? all.find((x) => x.id === up) : undefined;
        }
        return true;
      },
    };
  }, [sig]);
}

/** Góc "Ứng dụng học" của học sinh: chỉ những trang, ứng dụng em được mở. */
export function useOpenApps(classId?: string | null) {
  const acc = useMyAccess();
  const tools = useLtiTools();
  const pages = useClassPages(classId);
  return {
    tools, pages,
    toolList: useMemo(() => (acc.can('ung-dung') ? (tools.data ?? []).filter((t) => acc.can(appKey(t.id))) : []), [acc, tools.data]),
    pageList: useMemo(() => (pages.data ?? []).filter((p) => acc.canPage(p, pages.data ?? [])), [acc, pages.data]),
  };
}

/** Bảng quyền của một lớp; null = phần của quản trị; undefined = chưa chọn lớp. */
export function useAccessBoard(classId: string | null | undefined) {
  const ds = useDataSource();
  return useQuery({ queryKey: ['access', 'board', classId ?? ''], queryFn: async () => (await getAccessSource(ds)).board(classId ?? null), enabled: classId !== undefined, retry: 1 });
}

export type AccessChange = { group: AccessGroup; key: string } & ({ allow: boolean } | { allowed: string[] });
export function useSetAccess() {
  const ds = useDataSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: AccessChange) => {
      const s = await getAccessSource(ds);
      return 'allow' in v ? s.switchAll(v.group, v.key, v.allow) : s.pick(v.group, v.key, v.allowed);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['access'] }),
  });
}
