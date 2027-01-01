/**
 * "Việc hôm nay" của giáo viên: bài cần chấm, tin nhắn phụ huynh chưa đọc, mục chờ gửi phụ huynh,
 * điểm danh hôm nay, bài giao sắp hết hạn — gộp cho mọi lớp của thầy/cô.
 * Dùng cho Tổng quan (thẻ "Việc hôm nay") và số đếm trên thanh bên.
 * Máy chủ đếm sẵn mọi lớp trong một lần gọi (RPC today_work, SQL 41). Bản dùng thử hoặc chưa chạy SQL 41: mỗi lớp một
 * "đầu dò" (component ẩn) tải dữ liệu rồi tự đếm.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ClassInfo, NewsItem, Profile, Submission, SubmissionStatus } from '@openedu/contracts';
import { settledWork, useAssignments, useAttendance, useMyAccess, useNews, useParentQueue, useParentThreads, useSubmissions, useTodayCounts } from '@openedu/data';
import { useClasses } from './focusGrade';
import type { NavBadge } from './nav';
import { sumNews } from './news';

export interface ClassWork {
  classId: string;
  className: string;
  /** Bài viết cần thầy/cô xem: AI đã chấm chờ duyệt, cần xem lại, chờ chấm, lỗi khi chấm. */
  review: number;
  parentUnread: number;
  parentQueue: number;
  /** Hôm nay là ngày học (thứ Hai – thứ Sáu) và lớp chưa điểm danh. */
  attendanceTodo: boolean;
  /** Bài giao hết hạn trong 48 giờ tới. */
  dueSoon: number;
  /** Bài mới trong hộp nộp bài, bài giao em vừa làm xong: thầy/cô chưa xem. */
  drop: number;
  done: number;
  loading: boolean;
  /** Không tải được bài nộp / điểm danh → số đang hiện chưa đủ. */
  failed: boolean;
}

export interface TodayWork {
  classes: ClassWork[];
  total: { review: number; parentUnread: number; parentQueue: number; attendanceTodo: number; dueSoon: number; drop: number; done: number };
  /** Bài mới chưa xem, gộp theo từng hộp, từng bài. */
  news: { drop: NewsItem[]; done: NewsItem[] };
  loading: boolean;
  failed: boolean;
  retry: () => void;
}

const REVIEW: SubmissionStatus[] = ['needs-review', 'graded', 'submitted', 'error'];
/** Bài viết chờ thầy/cô: bỏ bản mà em đã có bản khác được duyệt. */
function waitingCount(subs: Submission[]): number {
  const settled = settledWork(subs);
  return subs.filter((s) => REVIEW.indexOf(s.status) >= 0 && !settled.has(s.id)).length;
}
const EMPTY: TodayWork = { classes: [], total: { review: 0, parentUnread: 0, parentQueue: 0, attendanceTodo: 0, dueSoon: 0, drop: 0, done: 0 }, news: { drop: [], done: [] }, loading: false, failed: false, retry: () => undefined };
const Ctx = createContext<TodayWork>(EMPTY);

export const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const isSchoolDay = (d = new Date()) => d.getDay() >= 1 && d.getDay() <= 5;

function Probe({ cls, report, retryKey }: { cls: ClassInfo; report: (w: ClassWork) => void; retryKey: number }) {
  const day = useMemo(() => todayKey(), []);
  const subs = useSubmissions({ classId: cls.id });
  const threads = useParentThreads(cls.id);
  const queue = useParentQueue(cls.id);
  const att = useAttendance(cls.id, { from: day, to: day });
  const asg = useAssignments({ classId: cls.id });
  const w = useMemo<ClassWork>(() => {
    const now = Date.now();
    return {
      classId: cls.id,
      className: cls.name,
      review: waitingCount(subs.data ?? []),
      parentUnread: (threads.data ?? []).reduce((n, t) => n + (t.unread || 0), 0),
      parentQueue: queue.data?.length ?? 0,
      attendanceTodo: isSchoolDay() && !att.isLoading && !att.isError && !(att.data ?? []).some((r) => r.date === day),
      dueSoon: (asg.data ?? []).filter((a) => !a.withdrawnAt && a.dueAt && new Date(a.dueAt).getTime() > now && new Date(a.dueAt).getTime() - now < 48 * 3_600_000).length,
      drop: 0,
      done: 0,
      loading: subs.isLoading || att.isLoading,
      failed: (subs.isError && !subs.data) || (att.isError && !att.data),
    };
  }, [cls.id, cls.name, subs.data, subs.isLoading, subs.isError, threads.data, queue.data, att.data, att.isLoading, att.isError, asg.data, day]);
  useEffect(() => { report(w); }, [w, report]);
  const again = useRef(() => undefined as void);
  again.current = () => { if (subs.isError) void subs.refetch(); if (att.isError) void att.refetch(); };
  useEffect(() => { if (retryKey) again.current(); }, [retryKey]);
  return null;
}

export function TodayWorkProvider({ user, children }: { user: Profile; children: ReactNode }) {
  const classes = useClasses(user.role === 'admin' ? undefined : user.id);
  // Quản trị thấy mọi lớp của trường — chỉ dò tối đa 6 lớp đầu (ưu tiên khối đang dạy) cho nhẹ.
  const list = useMemo(() => (classes.data ?? []).slice(0, user.role === 'admin' ? 6 : 12), [classes.data, user.role]);
  const day = useMemo(() => todayKey(), []);
  const ids = useMemo(() => list.map((c) => c.id), [list]);
  const counts = useTodayCounts(ids, day);
  const probing = counts.data === null;
  // Phần quản trị đã tắt thì không nhắc việc của phần đó.
  const { can } = useMyAccess();
  const parents = can('phu-huynh');
  const roll = can('diem-danh');
  const news = useNews();
  const box = can('nop-bai');
  const { data: classData, isLoading: classLoading, isError: classError, refetch: refetchClasses } = classes;
  const { data: countData, isLoading: countLoading, isError: countError, refetch: refetchCounts } = counts;
  const [retryKey, setRetryKey] = useState(0);
  const [byId, setById] = useState<Record<string, ClassWork>>({});
  const report = useCallback((w: ClassWork) => {
    setById((m) => {
      const o = m[w.classId];
      if (o && o.review === w.review && o.parentUnread === w.parentUnread && o.parentQueue === w.parentQueue && o.attendanceTodo === w.attendanceTodo && o.dueSoon === w.dueSoon && o.loading === w.loading && o.failed === w.failed && o.className === w.className) return m;
      return { ...m, [w.classId]: w };
    });
  }, []);
  const value = useMemo<TodayWork>(() => {
    const drop = box ? news.filter((x) => x.kind === 'gv-hop-nop') : [];
    const done = news.filter((x) => x.kind === 'gv-lam-xong');
    const counted = new Map((countData ?? []).map((x) => [x.classId, x]));
    const rows = list.map((c): ClassWork | undefined => {
      if (probing) return byId[c.id];
      const x = counted.get(c.id);
      return x && { classId: c.id, className: c.name, review: x.review, parentUnread: x.parentUnread, parentQueue: x.parentQueue, attendanceTodo: isSchoolDay() && !x.attendanceDone, dueSoon: x.dueSoon, drop: 0, done: 0, loading: false, failed: false };
    }).filter((x): x is ClassWork => !!x).map((x) => (parents && roll ? x : { ...x, ...(parents ? {} : { parentUnread: 0, parentQueue: 0 }), ...(roll ? {} : { attendanceTodo: false }) }))
      .map((x) => ({ ...x, drop: sumNews(drop.filter((k) => k.classId === x.classId)), done: sumNews(done.filter((k) => k.classId === x.classId)) }));
    const total = rows.reduce((t, r) => ({
      review: t.review + r.review,
      parentUnread: t.parentUnread + r.parentUnread,
      parentQueue: t.parentQueue + r.parentQueue,
      attendanceTodo: t.attendanceTodo + (r.attendanceTodo ? 1 : 0),
      dueSoon: t.dueSoon + r.dueSoon,
      drop: t.drop, done: t.done,
    }), { ...EMPTY.total, drop: sumNews(drop), done: sumNews(done) });
    return {
      classes: rows, total, news: { drop, done },
      loading: classLoading || countLoading || (probing && (rows.length < list.length || rows.some((r) => r.loading))),
      failed: (classError && !classData) || (countError && !countData) || rows.some((r) => r.failed),
      retry: () => { if (classError) void refetchClasses(); if (probing) setRetryKey((n) => n + 1); else void refetchCounts(); },
    };
  }, [list, byId, probing, parents, roll, news, box, classData, classLoading, classError, refetchClasses, countData, countLoading, countError, refetchCounts]);
  return (
    <Ctx.Provider value={value}>
      {probing ? list.map((c) => <Probe key={c.id} cls={c} report={report} retryKey={retryKey} />) : null}
      {children}
    </Ctx.Provider>
  );
}

export function useTodayWork(): TodayWork {
  return useContext(Ctx);
}

/** Số hiện cạnh mục trên thanh bên. */
export function navBadge(w: TodayWork, key?: NavBadge): number {
  if (key === 'review') return w.total.review;
  if (key === 'parents') return w.total.parentUnread + w.total.parentQueue;
  if (key === 'attendance') return w.total.attendanceTodo;
  if (key === 'drop') return w.total.drop;
  if (key === 'done') return w.total.done;
  return 0;
}
