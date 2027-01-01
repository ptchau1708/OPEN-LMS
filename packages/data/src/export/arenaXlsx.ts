/** Tệp Excel thống kê leo tháp, đấu 1–1, giải đấu của lớp và của một em (docs/DAU_TRUONG.md mục 6). THUẦN, có kiểm thử. */
import { subjectName, type ArenaClassStats, type ArenaPupilStats, type ArenaPupilTotals } from '@openedu/contracts';
import { arenaAnswered, arenaClassTotals, arenaPlays, arenaSubjects, arenaTopics, cupResultText, medalText, meanFloors, type ArenaBucket } from '../arena/stats';
import type { ExamAdvice } from '../exam/stats';
import { writeXlsx, type XCell } from './xlsx';

const vn = (iso: string | undefined) => { if (!iso) return ''; const d = new Date(Date.parse(iso) + 7 * 3_600_000).toISOString(); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };
const pct = (a: number, b: number): XCell => (b ? Math.round((a / b) * 100) : '');
const one = (n: number | null): XCell => (n === null ? '' : Math.round(n * 10) / 10);
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => k + from);

export interface ArenaBookInput {
  className: string;
  /** "Học kì I năm học 2026–2027", "Từ trước tới nay"… */
  label: string;
  students: { id: string; name: string }[];
  stats: ArenaClassStats;
  buckets: ArenaBucket[];
}
export function arenaBook(i: ArenaBookInput): Uint8Array {
  const by = new Map(i.stats.pupils.map((p) => [p.userId, p]));
  const list = i.students.map((s) => ({ ...s, t: by.get(s.id) })).filter((x): x is { id: string; name: string; t: ArenaPupilTotals } => !!x.t);
  const c = arenaClassTotals(list.map((x) => x.t));
  const title = `THỐNG KÊ ĐẤU TRƯỜNG LỚP ${i.className} — ${i.label.toUpperCase()}`;
  const row = (n: XCell, name: string, t: ArenaPupilTotals, last: string): XCell[] => {
    const a = arenaAnswered(t);
    return [n, name, t.tower.runs, t.tower.runs ? t.tower.best : '', one(meanFloors(t)), pct(t.tower.correct, t.tower.answered),
      t.duel.played, t.duel.wins, t.duel.draws, t.duel.losses, t.duel.bot, pct(t.duel.correct, t.duel.answered),
      t.cup.cups, t.cup.played, t.cup.wins, medalText(t.cup), pct(t.cup.correct, t.cup.answered), a.n, pct(a.correct, a.n), last];
  };
  return writeXlsx([
    { name: 'Từng em', header: 1, landscape: true, freezeCols: 2, centerCols: [0, ...range(2, 19)], rows: [[title],
      ['STT', 'Họ và tên', 'Leo tháp: số lượt', 'Tầng cao nhất', 'Trung bình tầng', 'Đúng khi leo (%)', 'Đấu 1–1: số trận', 'Thắng', 'Hoà', 'Thua', 'Trong đó với Robo', 'Đúng khi đấu (%)',
        'Giải đấu: số giải', 'Số trận', 'Trận thắng', 'Thành tích', 'Đúng trong giải (%)', 'Tổng số câu', 'Đúng chung (%)', 'Chơi gần nhất'],
      ...list.map((x, k) => row(k + 1, x.name, x.t, vn(x.t.lastAt))),
      row(null, 'Cả lớp', { userId: '', tower: c.tower, duel: c.duel, cup: c.cup }, '')] },
    { name: 'Theo thời gian', header: 1, centerCols: [1, 2, 3, 4], rows: [[title], ['Thời gian', 'Leo tháp (lượt)', 'Đấu 1–1 (lượt)', 'Giải đấu (lượt)', 'Tổng'],
      ...i.buckets.map((b): XCell[] => [b.title, b.tower, b.duel, b.cup, b.total])] },
    { name: 'Theo môn', header: 1, centerCols: [1, 2, 3], rows: [[title], ['Môn', 'Số câu đã trả lời', 'Số câu đúng', 'Đúng (%)'],
      ...arenaSubjects(i.stats.tallies).map((s): XCell[] => [subjectName(s.subject), s.n, s.correct, pct(s.correct, s.n)])] },
    { name: 'Phần kiến thức', header: 1, centerCols: [2, 3, 4], rows: [[`${title} (phần sai nhiều đứng trước)`], ['Môn', 'Mạch nội dung', 'Số câu đã trả lời', 'Số câu đúng', 'Đúng (%)'],
      ...arenaTopics(i.stats.tallies).map((t): XCell[] => [subjectName(t.subject), t.label, t.n, t.correct, pct(t.correct, t.n)])] },
    { name: 'Em chưa chơi', header: 1, centerCols: [0], rows: [[title], ['STT', 'Họ và tên'], ...list.filter((x) => !arenaPlays(x.t)).map((x, k): XCell[] => [k + 1, x.name])] },
  ]);
}

export function pupilArenaBook(i: { name: string; className?: string; label: string; stats: ArenaPupilStats; advice: ExamAdvice[] }): Uint8Array {
  const s = i.stats, t = s.totals, a = arenaAnswered(t);
  const title = `ĐẤU TRƯỜNG VÀ LEO THÁP CỦA ${i.name.toUpperCase()}${i.className ? ` — LỚP ${i.className}` : ''} — ${i.label.toUpperCase()}`;
  return writeXlsx([
    { name: 'Tóm tắt', header: 1, widths: [34, 30], rows: [[title], ['Chỉ số', 'Kết quả'],
      ['Leo tháp: số lượt', t.tower.runs], ['Leo tháp: tầng cao nhất', t.tower.runs ? t.tower.best : ''], ['Leo tháp: trung bình mỗi lượt (tầng)', one(meanFloors(t))], ['Leo tháp: đúng (%)', pct(t.tower.correct, t.tower.answered)],
      ['Đấu 1–1: số trận', t.duel.played], ['Đấu 1–1: thắng', t.duel.wins], ['Đấu 1–1: hoà', t.duel.draws], ['Đấu 1–1: thua', t.duel.losses], ['Đấu 1–1: đúng (%)', pct(t.duel.correct, t.duel.answered)],
      ['Giải đấu: số giải', t.cup.cups], ['Giải đấu: trận thắng trên số trận', t.cup.played ? `${t.cup.wins}/${t.cup.played}` : ''], ['Giải đấu: thành tích', medalText(t.cup)],
      ['Tổng số câu đã trả lời', a.n], ['Đúng chung (%)', pct(a.correct, a.n)]] },
    { name: 'Leo tháp', header: 1, centerCols: [0, 1, 2, 3, 4], rows: [[title], ['Ngày', 'Số tầng', 'Câu đã trả lời', 'Câu đúng', 'Kết thúc'],
      ...s.runs.map((r): XCell[] => [vn(r.at), r.floors, r.answered, r.correct, r.done ? 'Hết ba trái tim' : 'Em dừng giữa chừng'])] },
    { name: 'Đấu 1–1', header: 1, landscape: true, centerCols: [0, 4, 5, 6, 7, 8], rows: [[title], ['Ngày', 'Đấu với', 'Lớp', 'Môn', 'Kết quả', 'Em đúng', 'Bạn đúng', 'Số câu', 'Điểm em – bạn', 'Ghi chú'],
      ...s.duels.map((d): XCell[] => [vn(d.at), d.opponent, d.opponentClass ?? '', subjectName(d.subject), d.outcome === 'win' ? 'Thắng' : d.outcome === 'draw' ? 'Hoà' : 'Thua', d.correct, d.opponentCorrect, d.total, `${d.points} – ${d.opponentPoints}`,
        d.left === 'em' ? 'Em rời trận' : d.left === 'ban' ? 'Bạn rời trận' : ''])] },
    { name: 'Giải đấu', header: 1, centerCols: [0, 3, 4, 5, 6], rows: [[title], ['Ngày', 'Giải', 'Môn', 'Thành tích', 'Trận thắng', 'Số trận', 'Đúng (%)'],
      ...s.cups.map((c): XCell[] => [vn(c.at), c.title, subjectName(c.subject), cupResultText(c), c.wins, c.played, pct(c.correct, c.answered)])] },
    { name: 'Phần kiến thức', header: 1, centerCols: [2, 3, 4], rows: [[title], ['Môn', 'Mạch nội dung', 'Số câu đã trả lời', 'Số câu đúng', 'Đúng (%)'],
      ...arenaTopics(s.tallies).map((x): XCell[] => [subjectName(x.subject), x.label, x.n, x.correct, pct(x.correct, x.n)])] },
    { name: 'Việc nên làm', header: 1, widths: [6, 40, 90], centerCols: [0], rows: [[title], ['STT', 'Việc', 'Vì sao'], ...i.advice.map((x, k): XCell[] => [k + 1, x.title, x.detail])] },
  ]);
}
