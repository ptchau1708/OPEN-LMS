/** Bài giáo viên đã thu hồi, đã xóa: câu chữ và quy tắc cho học sinh (hàm thuần). */
import type { AppNotification, GoneHow, GoneItem, GoneKind } from '@openedu/contracts';

export const GONE_TITLE: Record<GoneHow, string> = { rut: 'Giáo viên đã thu hồi đề', xoa: 'Giáo viên đã xóa đề' };
export const GONE_KIND: Record<GoneKind, string> = {
  lesson: 'Bài giảng', qpack: 'Gói câu hỏi', package: 'Bài học tương tác', practice: 'Bài luyện tập', onthi: 'Bài ôn thi', exam: 'Bài kiểm tra', work: 'Bài viết', drop: 'Hộp nộp bài',
};
/** Dòng báo ở trang Hôm nay, Ôn thi, Nộp bài tự ẩn sau bấy nhiêu ngày (em bấm Đã hiểu thì ẩn ngay). */
export const GONE_DAYS = 7;

export const goneKey = (g: Pick<GoneItem, 'kind' | 'id'>) => `${g.kind}:${g.id}`;

/** Bài em vừa mở có phải bài đã rút, đã xóa không. `target`: mã bài giảng hay gói, khi địa chỉ không kèm mã bài giao. */
export function findGone(list: readonly GoneItem[], id: string | undefined, target?: string): GoneItem | undefined {
  return (id ? list.find((g) => g.id === id) : undefined) ?? (target ? list.find((g) => g.target === target) : undefined);
}

export interface GoneRow { key: string; how: GoneHow; kind: GoneKind; title: string; sub: string; keys: string[] }
/** Các dòng báo: cùng loại bài và cùng cách (thu hồi, xóa) thì gộp một dòng. Mới nhất trước. */
export function goneRows(list: readonly GoneItem[], o: { kinds?: readonly GoneKind[]; hidden?: ReadonlySet<string>; now?: number; /** Trang riêng của loại bài: cả bài không ở Hôm nay. */ all?: boolean } = {}): GoneRow[] {
  const from = (o.now ?? Date.now()) - GONE_DAYS * 86_400_000;
  const by = new Map<string, GoneItem[]>();
  for (const g of [...list].sort((a, b) => b.at.localeCompare(a.at))) {
    if ((g.quiet && !o.all) || Date.parse(g.at) < from || o.hidden?.has(goneKey(g)) || (o.kinds && !o.kinds.includes(g.kind))) continue;
    const key = `${g.how}-${g.kind}`;
    (by.get(key) ?? by.set(key, []).get(key)!).push(g);
  }
  return [...by].map(([key, l]) => {
    const { how, kind } = l[0]!;
    const what = l.length > 1 ? `${l.length} ${GONE_KIND[kind].toLowerCase()}` : GONE_KIND[kind];
    return { key, how, kind, title: GONE_TITLE[how], sub: `${what}. Em không cần làm nữa.`, keys: l.map(goneKey) };
  });
}

/** Thông báo cũ của em (bài mới, sắp hết hạn, đã chấm) mà bài nay đã rút hoặc xóa. */
export function goneOfNotice(n: Pick<AppNotification, 'ref' | 'link'>, list: readonly GoneItem[]): GoneItem | undefined {
  if (!list.length) return undefined;
  const ids = [n.ref?.assignmentId, n.ref?.onthiAssignmentId, n.ref?.taskId].filter((x): x is string => typeof x === 'string');
  // Thông báo không kèm mã: lấy mã ở địa chỉ (?giao=…, hoặc đoạn cuối).
  if (!ids.length && n.link) {
    const [path = '', query = ''] = n.link.split('?');
    const raw = new URLSearchParams(query).get('giao') ?? path.split('/').pop();
    if (raw) ids.push(raw);
  }
  return list.find((g) => ids.includes(g.id));
}
/** Bỏ tên bài khỏi thông báo của bài đã rút, đã xóa; bấm vào không mở bài nữa. */
export function maskNotice<T extends AppNotification>(n: T, list: readonly GoneItem[]): T {
  const g = goneOfNotice(n, list);
  return g ? { ...n, title: GONE_TITLE[g.how], body: `${GONE_KIND[g.kind]}. Em không cần làm nữa.`, link: null } : n;
}
