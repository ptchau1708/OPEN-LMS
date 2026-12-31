/** Nguồn của bông hoa, cộng theo lớp, gộp nhật ký. THUẦN, có kiểm thử. Bản SQL: v2._flower_src, v2.flower_stats, v2.flower_log (SQL 62). */
import type { FlowerLog, FlowerOrigin, FlowerRange, FlowerRow, FlowerSource, FlowerStudent, RewardEntry, SubjectId } from '@openedu/contracts';

/** Thứ tự này dùng cho cột của bảng và tệp Excel. */
export const FLOWER_SOURCES: { id: FlowerSource; name: string; hint: string }[] = [
  { id: 'bai-giang', name: 'Bài giảng', hint: 'Trả lời đúng trong bài giảng, hoàn thành bài' },
  { id: 'truc-tiep', name: 'Trực tiếp', hint: 'Trả lời đúng, được thưởng trong giờ học trực tiếp' },
  { id: 'luyen-dang', name: 'Luyện theo dạng', hint: 'Tự luyện trong mục Ôn thi' },
  { id: 'on-lai', name: 'Ôn lại cho chắc', hint: 'Bộ câu ôn lại phần còn yếu' },
  { id: 'leo-thap', name: 'Leo tháp', hint: 'Trả lời đúng khi leo tháp' },
  { id: 'dau', name: 'Đấu trường', hint: 'Đấu 1–1, giải đấu' },
  { id: 'bai-viet', name: 'Bài viết', hint: 'Bài viết được thầy/cô duyệt' },
  { id: 'khen', name: 'Thầy/cô khen', hint: 'Lời khen ở Thi đua, khen thưởng' },
  { id: 'tu-luyen', name: 'Tự luyện (lượt cũ)', hint: 'Câu tự luyện từ trước khi app ghi rõ mục: Leo tháp, Ôn lại cho chắc hoặc Luyện theo dạng' },
];
const ORDER = new Map(FLOWER_SOURCES.map((s, i) => [s.id, i]));
const NAMES: Record<string, string> = { ...Object.fromEntries(FLOWER_SOURCES.map((s) => [s.id, s.name])), 'doi-do': 'Đổi đồ linh vật' };
export const flowerSourceName = (id: FlowerSource | 'doi-do'): string => NAMES[id] ?? NAMES['tu-luyen']!;

export const FLOWER_ORIGINS: readonly FlowerOrigin[] = ['leo-thap', 'on-lai', 'luyen-dang'];

/** Nguồn của một dòng sổ thưởng ở bản demo. `sourceId` của câu trả lời là "<câu>@<bài giảng | practice | arena>". */
export function flowerSourceOf(r: Pick<RewardEntry, 'sourceType' | 'sourceId' | 'origin'>): FlowerSource | 'doi-do' {
  const scope = r.sourceId?.includes('@') ? r.sourceId.slice(r.sourceId.lastIndexOf('@') + 1) : '';
  switch (r.sourceType) {
    case 'shop': return 'doi-do';
    case 'lesson': return 'bai-giang';
    case 'live': return 'truc-tiep';
    case 'work': return 'bai-viet';
    case 'behavior': case 'bonus': return 'khen';
    case 'arena': return r.origin ?? (scope === 'arena' || r.sourceId === 'leo-thap' ? 'leo-thap' : 'dau');
    default: return scope && scope !== 'practice' ? 'bai-giang' : r.origin ?? 'tu-luyen';
  }
}

const within = (at: string, r: FlowerRange) => { const t = Date.parse(at); return (!r.from || t >= Date.parse(r.from)) && (!r.to || t < Date.parse(r.to)); };
/** YYYY-MM-DD theo giờ Việt Nam. */
const vnDay = (at: string) => new Date(Date.parse(at) + 7 * 3_600_000).toISOString().slice(0, 10);

export function flowerStats(entries: RewardEntry[], studentIds: string[], range: FlowerRange): FlowerStudent[] {
  const by = new Map(studentIds.map((id): [string, FlowerStudent] => [id, { userId: id, balance: 0, spent: 0, sources: {} }]));
  for (const e of entries) {
    const s = by.get(e.userId);
    if (!s || !e.coins) continue;
    s.balance += e.coins;
    if (!within(e.at, range)) continue;
    if (e.coins < 0) { s.spent -= e.coins; continue; }
    const src = flowerSourceOf(e) as FlowerSource;
    s.sources[src] = (s.sources[src] ?? 0) + e.coins;
  }
  return [...by.values()].map((s) => ({ ...s, balance: Math.max(0, s.balance) }));
}

export interface FlowerLookup { lesson: (id: string) => { title: string; subject: SubjectId } | undefined; itemSubject: (id: string) => SubjectId | undefined }

export function flowerLog(entries: RewardEntry[], studentIds: string[], range: FlowerRange, look: FlowerLookup, limit = 3000): FlowerLog {
  const ids = new Set(studentIds);
  const rows = new Map<string, FlowerRow>();
  for (const e of entries) {
    if (!ids.has(e.userId) || !e.coins || !within(e.at, range)) continue;
    const source = flowerSourceOf(e);
    const cut = e.sourceId?.lastIndexOf('@') ?? -1;
    const answer = cut > 0;
    const lesson = e.sourceType === 'lesson' ? look.lesson(e.sourceId ?? '') : answer ? look.lesson(e.sourceId!.slice(cut + 1)) : undefined;
    const title = lesson?.title ?? (answer ? undefined : e.reason || undefined);
    const subject = lesson?.subject ?? (answer ? look.itemSubject(e.sourceId!.slice(0, cut)) : undefined);
    const day = vnDay(e.at);
    const key = [e.userId, day, source, title ?? '', subject ?? ''].join('|');
    const row = rows.get(key) ?? { userId: e.userId, day, at: e.at, source, ...(title ? { title } : {}), ...(subject ? { subject } : {}), coins: 0 };
    row.coins += e.coins;
    if (e.at > row.at) row.at = e.at;
    if (answer) row.answers = (row.answers ?? 0) + 1;
    else if (e.sourceType === 'lesson') row.done = true;
    else row.times = (row.times ?? 0) + 1;
    rows.set(key, row);
  }
  const all = [...rows.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.userId.localeCompare(b.userId));
  return { rows: all.slice(0, limit), more: all.length > limit };
}

/* ------------------------------ tổng của lớp ------------------------------ */
export const earnedOf = (s: Pick<FlowerStudent, 'sources'>): number => Object.values(s.sources).reduce((a, n) => a + (n ?? 0), 0);

export interface FlowerTotals {
  earned: number; spent: number; balance: number;
  /** Số em nhận được hoa trong đợt. */
  students: number;
  /** Chỉ những nguồn có hoa, theo thứ tự cố định. */
  sources: { id: FlowerSource; name: string; coins: number; students: number }[];
}
export function flowerTotals(list: FlowerStudent[]): FlowerTotals {
  const m = new Map<FlowerSource, { coins: number; students: number }>();
  let earned = 0, spent = 0, balance = 0, students = 0;
  for (const s of list) {
    const e = earnedOf(s);
    earned += e; spent += s.spent; balance += s.balance; if (e > 0) students++;
    for (const [k, n] of Object.entries(s.sources) as [FlowerSource, number][]) {
      if (!n) continue;
      const x = m.get(k) ?? { coins: 0, students: 0 };
      x.coins += n; x.students++; m.set(k, x);
    }
  }
  return { earned, spent, balance, students, sources: [...m].map(([id, v]) => ({ id, name: flowerSourceName(id), ...v })).sort((a, b) => (ORDER.get(a.id) ?? 99) - (ORDER.get(b.id) ?? 99)) };
}

/** "12 câu đúng, hoàn thành bài", "2 lần". Một lời khen thì không cần ghi gì. */
export function flowerRowDetail(r: Pick<FlowerRow, 'answers' | 'times' | 'done'>): string {
  return [r.answers ? `${r.answers} câu đúng` : '', r.done ? 'hoàn thành bài' : '', (r.times ?? 0) > 1 ? `${r.times} lần` : ''].filter(Boolean).join(', ');
}

/** Tên bài, lời khen, món đồ (bỏ phần đã có ở cột Việc); câu tự luyện không có tên thì trả undefined. */
export function flowerRowTitle(r: Pick<FlowerRow, 'title'>): string | undefined {
  return r.title?.replace(/^(Thầy\/cô khen|Đổi hoa lấy|Hoàn thành bài|Bài làm được thầy\/cô duyệt|Leo tháp): /, '') || undefined;
}
