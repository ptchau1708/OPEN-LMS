/**
 * Bài mới của học sinh mà thầy/cô chưa xem (nộp vào hộp, làm xong bài giao): số đếm từng mục trên thanh bên, Việc hôm nay,
 * dấu "mới" trong danh sách. Mở trang của hộp / của bài thì coi như đã xem.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import type { NewsItem, NewsKind } from '@openedu/contracts';
import { useMarkNotificationsRead, useNews } from '@openedu/data';

export const sumNews = (list: NewsItem[]) => list.reduce((n, x) => n + x.n, 0);
const pathOf = (link: string) => link.split('?')[0]!;

/** Bài vừa được coi là đã xem ở trang đang mở: khoá → em nộp từ lúc nào là mới. Rời trang thì quên. */
let shown: ReadonlyMap<string, string> = new Map();
const subs = new Set<() => void>();
const put = (m: ReadonlyMap<string, string>) => { shown = m; subs.forEach((f) => f()); };
const keyOf = (kind: NewsKind, ref: string) => `${kind}:${ref}`;

/** Gọi một lần ở khung trang: đang mở đúng trang của bài thì đánh dấu đã xem (thẻ trình duyệt đang ẩn thì chưa). */
export function useSeeNews(): void {
  const path = useLocation().pathname;
  const news = useNews();
  const read = useMarkNotificationsRead().mutate;
  const [awake, setAwake] = useState(() => !document.hidden);
  useEffect(() => {
    const f = () => setAwake(!document.hidden);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  useEffect(() => () => { if (shown.size) put(new Map()); }, [path]);
  const here = useMemo(() => news.filter((x) => pathOf(x.link) === path), [news, path]);
  useEffect(() => {
    if (!awake || !here.length) return;
    const m = new Map(shown);
    for (const x of here) { const k = keyOf(x.kind, x.ref); if (!m.has(k) || m.get(k)! > x.since) m.set(k, x.since); }
    put(m);
    read(here.flatMap((x) => x.ids));
  }, [awake, here, read]);
}

/** Em nộp từ lúc này là mới; null = không có bài mới. */
export function useFresh(kind: NewsKind, ref: string | undefined): (at: string | null | undefined) => boolean {
  const news = useNews(kind);
  const map = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => shown);
  const since = ref ? news.find((x) => x.ref === ref)?.since ?? map.get(keyOf(kind, ref)) ?? null : null;
  return useMemo(() => {
    // Giờ nộp và giờ báo ghi cách nhau vài mili giây.
    const t = since ? Date.parse(since) - 2000 : Infinity;
    return (at) => !!at && Date.parse(at) >= t;
  }, [since]);
}
