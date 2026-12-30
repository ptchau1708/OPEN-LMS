/** Thông báo bản demo: lưu trên trình duyệt, mỗi người một danh sách, có vài tin mẫu theo vai trò. */
import type { AppNotification, NewsItem, NewsKind, NotifyPrefs, Profile } from '@openedu/contracts';
import { DEFAULT_NOTIFY_PREFS } from '@openedu/contracts';

/** grp, from: nhóm để gộp và lúc có tin đầu tiên của nhóm. */
type Saved = AppNotification & { grp?: string; from?: string };
interface Store { items: Record<string, Saved[]>; prefs: Record<string, NotifyPrefs>; seeded: Record<string, true>; next: number; once: string[] }
const NEWS: readonly string[] = ['gv-hop-nop', 'gv-lam-xong'] satisfies NewsKind[];
const HALF_DAY = 12 * 3_600_000;
const KEY = 'oe.notify.demo.v1';
const listeners = new Set<() => void>();

function read(): Store {
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Store | null;
    if (s && typeof s === 'object') return { items: s.items ?? {}, prefs: s.prefs ?? {}, seeded: s.seeded ?? {}, next: s.next ?? 1, once: s.once ?? [] };
  } catch { /* làm lại */ }
  return { items: {}, prefs: {}, seeded: {}, next: 1, once: [] };
}
function write(s: Store) {
  globalThis.localStorage?.setItem(KEY, JSON.stringify(s));
  listeners.forEach((f) => f());
}

function seedFor(u: Profile): Omit<AppNotification, 'id'>[] {
  const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  const n = (kind: string, title: string, body: string, link: string, h: number, ref: Record<string, unknown> = {}) => ({ kind, title, body, link, ref, count: 1, at: at(h), readAt: null });
  if (u.role === 'teacher' || u.role === 'admin') {
    return [
      // Lớp 4A có sẵn bài mới để xem số báo ở thanh bên, Việc hôm nay (khớp dữ liệu mẫu của hộp nộp bài và đề kiểm tra).
      ...(u.id === 'u-cothu' ? [
        n('gv-hop-nop', '1 bài mới trong hộp: Vẽ tranh ngôi nhà của em', 'Ngọc Lan vừa nộp bài.', '/nop-bai/hop-tranh-c-4a', 3.4, { boxId: 'hop-tranh-c-4a', classId: 'c-4a', studentId: 'u-lan4a2' }),
        n('gv-lam-xong', '1 em nộp bài kiểm tra: Kiểm tra cuối học kì I – Toán 4', 'Phương Thảo vừa nộp bài.', '/de-kiem-tra/ex-toan4-ck1-4a/ket-qua', 15, { giao: 'ex-toan4-ck1-4a', loai: 'exam', classId: 'c-4a', studentId: 'u-thao4a8' }),
      ] : []),
      n('gv-tin-nhan', 'Bố bạn Ngọc Lan (phụ huynh Ngọc Lan)', 'Chào thầy/cô, sáng mai cháu Lan đi khám răng nên xin vào lớp muộn một tiết ạ.', '/phu-huynh?the=tin-nhan&em=u-lan4a2', 20, { studentId: 'u-lan4a2' }),
      n('gv-nop-bai', '3 bài mới cần chấm: Tả cây bàng', 'Minh Hải vừa nộp bài.', '/cham-bai', 26),
      n('gv-lien-ket', '1 phụ huynh mới liên kết', 'Bố bạn Ngọc Lan (Bố) của Ngọc Lan', '/phu-huynh?the=lien-ket', 48),
    ];
  }
  if (u.role === 'parent') {
    return [
      n('ph-thong-bao', 'Cô Thu: Họp phụ huynh cuối học kì I', 'Kính mời quý phụ huynh dự họp lúc 8:00 sáng thứ Bảy tuần sau.', '/phu-huynh?tin=ph-demo-1', 26, { postId: 'ph-demo-1' }),
      n('ph-khen', 'Con được thầy/cô khen: Chú ý nghe giảng', '', '/phu-huynh', 30),
      n('ph-ban-tin', 'Bản tin tuần của con đã có', 'Xem con học thế nào trong tuần.', '/phu-huynh', 70),
    ];
  }
  return [
    n('hs-bai-moi', 'Bài mới: Ôn tập cuối tuần', 'Hạn: 20:00 Chủ nhật', '/', 3),
    n('hs-khen', 'Em được thầy/cô khen: Chú ý nghe giảng', '+1 điểm thi đua', '/toi', 26),
  ];
}

export const demoNotify = {
  subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; },
  list(u: Profile): AppNotification[] {
    const s = read();
    if (!s.seeded[u.id]) {
      s.seeded[u.id] = true;
      s.items[u.id] = [...seedFor(u).map((x) => ({ ...x, id: s.next++ })), ...(s.items[u.id] ?? [])];
      write(s);
    }
    return [...(s.items[u.id] ?? [])].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
  },
  add(userIds: string[], x: Omit<AppNotification, 'id' | 'at' | 'readAt' | 'count'>) {
    const s = read();
    for (const id of userIds) (s.items[id] ??= []).push({ ...x, id: s.next++, at: new Date().toISOString(), readAt: null, count: 1 });
    write(s);
  },
  /** Như add, nhưng gộp vào thông báo chưa đọc cùng nhóm trong 12 giờ. `%s` trong tiêu đề là số tin đã gộp (bản thật: v2._notify). */
  tell(userIds: string[], grp: string, x: Omit<AppNotification, 'id' | 'at' | 'readAt' | 'count'>) {
    const s = read();
    const now = new Date();
    for (const id of userIds) {
      const list = (s.items[id] ??= []);
      const old = [...list].reverse().find((it) => it.grp === grp && !it.readAt && now.getTime() - Date.parse(it.from ?? it.at) < HALF_DAY);
      const count = (old?.count ?? 0) + 1;
      const next = { ...x, title: x.title.replace('%s', String(count)), count, at: now.toISOString() };
      if (old) Object.assign(old, next);
      else list.push({ ...next, id: s.next++, readAt: null, grp, from: next.at });
    }
    write(s);
  },
  /** true = lần đầu gặp khoá này. */
  once(key: string): boolean {
    const s = read();
    if (s.once.includes(key)) return false;
    s.once = [...s.once, key].slice(-2000);
    write(s);
    return true;
  },
  /** Bài mới chưa xem, gộp theo từng hộp / từng bài (bản thật: v2_private.notify_news). */
  news(u: Profile): NewsItem[] {
    const by = new Map<string, NewsItem>();
    for (const it of this.list(u) as Saved[]) {
      const ref = it.ref?.boxId ?? it.ref?.giao;
      if (it.readAt || !NEWS.includes(it.kind) || typeof ref !== 'string') continue;
      const classId = typeof it.ref.classId === 'string' ? it.ref.classId : null;
      const key = `${it.kind}|${ref}|${classId}`;
      const x = by.get(key) ?? { kind: it.kind as NewsKind, ref, classId, n: 0, since: it.at, ids: [], link: it.link ?? '/' };
      const from = it.from ?? it.at;
      by.set(key, { ...x, n: x.n + it.count, since: from < x.since ? from : x.since, ids: [...x.ids, it.id] });
    }
    return [...by.values()];
  },
  /** Hộp / bài đã xoá, cất, rút: thôi báo với mọi người. */
  forget(key: 'boxId' | 'giao', value: string) {
    const s = read();
    let hit = false;
    for (const list of Object.values(s.items)) for (const it of list) if (!it.readAt && it.ref?.[key] === value) { it.readAt = new Date().toISOString(); hit = true; }
    if (hit) write(s);
  },
  read(userId: string, ids?: number[]): number {
    const s = read();
    let n = 0;
    for (const it of s.items[userId] ?? []) if (!it.readAt && (!ids || ids.includes(it.id))) { it.readAt = new Date().toISOString(); n++; }
    write(s);
    return n;
  },
  markRef(userId: string, key: string, value: string) {
    const s = read();
    for (const it of s.items[userId] ?? []) if (!it.readAt && it.ref?.[key] === value) it.readAt = new Date().toISOString();
    write(s);
  },
  prefs(userId: string): NotifyPrefs { return { ...DEFAULT_NOTIFY_PREFS, ...(read().prefs[userId] ?? {}), devices: 0 }; },
  savePrefs(userId: string, p: Partial<NotifyPrefs>): NotifyPrefs {
    const s = read();
    s.prefs[userId] = { ...this.prefs(userId), ...p, devices: 0 };
    write(s);
    return s.prefs[userId]!;
  },
};
