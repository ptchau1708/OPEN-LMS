/** Dòng báo bài mới chưa xem ở đầu danh sách: lớp nào có bài mới, và nút đánh dấu đã xem hết. */
import { Link } from 'react-router';
import type { ClassInfo, NewsItem } from '@openedu/contracts';
import { useMarkNotificationsRead } from '@openedu/data';
import { Icon } from '@openedu/ui';
import { sumNews } from '../lib/news';

export function NewsBar({ news, classId, classes, to, what }: { news: NewsItem[]; classId: string; classes: ClassInfo[]; to: (classId: string) => string; what: string }) {
  const read = useMarkNotificationsRead();
  if (!news.length) return null;
  const mine = sumNews(news.filter((x) => x.classId === classId));
  const rest = classes.filter((c) => c.id !== classId).map((c) => ({ c, n: sumNews(news.filter((x) => x.classId === c.id)) })).filter((x) => x.n);
  return (
    <div className="tc-fresh-bar" role="status" data-testid="news-bar">
      <Icon name="bell" size={18} />
      <span>{mine ? <><b>{mine} {what}</b> thầy/cô chưa xem</> : <>Lớp đang chọn không có {what}</>}{rest.length ? <>. Lớp khác: {rest.map(({ c, n }, i) => <span key={c.id}>{i ? ', ' : ''}<Link to={to(c.id)}>{c.name} ({n})</Link></span>)}</> : null}</span>
      <button type="button" className="tc-linkbtn" disabled={read.isPending} onClick={() => read.mutate(news.flatMap((x) => x.ids))} data-testid="news-seen">Đánh dấu đã xem hết</button>
    </div>
  );
}
