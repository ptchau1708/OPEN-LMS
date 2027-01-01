/** Tệp Excel thống kê bài kiểm tra của lớp và của một em (docs/THONG_KE_KIEM_TRA.md). THUẦN, có kiểm thử. */
import { EXAM_LEVEL_LABEL, subjectName } from '@openedu/contracts';
import {
  discriminationText, examTermName, pctText, PUPIL_EXAM_STATE_LABEL, PUPIL_NEED_LABEL,
  type ExamClassStats, type ExamSpanStat, type ExamTrend, type PupilExamStats,
} from '../exam/stats';
import { writeXlsx, type XCell } from './xlsx';

const vn = (iso: string) => { const d = new Date(Date.parse(iso) + 7 * 3_600_000).toISOString(); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };
const pct = (p: number | null): XCell => (p === null ? '' : Math.round(p * 100));
const ratio = (a: number, b: number): XCell => (b ? Math.round((a / b) * 1000) / 10 : '');
const num = (n: number | null): XCell => n ?? '';
const TREND: Record<ExamTrend, string> = { tang: 'Tăng', giam: 'Giảm', deu: 'Giữ đều' };
const trendText = (t: ExamTrend | null, d: number | null) => (t ? `${TREND[t]}${t !== 'deu' && d ? ` ${String(Math.abs(d)).replace('.', ',')} điểm` : ''}` : '');

export interface ExamStatsBookInput {
  className: string;
  /** "Học kì I năm học 2026–2027", "Từ trước tới nay"… */
  label: string;
  /** "Mọi môn", "Toán, bài cuối học kì I"… */
  scope: string;
  stats: ExamClassStats;
  timeline: ExamSpanStat[];
  /** Đề bài của câu (để trang "Từng câu" đọc được). */
  itemText: (id: string) => string;
}

export function examStatsBook(i: ExamStatsBookInput): Uint8Array {
  const s = i.stats;
  const title = `THỐNG KÊ BÀI KIỂM TRA LỚP ${i.className} — ${i.label.toUpperCase()} — ${i.scope.toUpperCase()}`;
  const pupils = s.pupils;
  const cells = new Map(pupils.map((p) => [p.id, new Map(p.scores.map((x) => [x.examId, x.score10]))]));
  return writeXlsx([
    { name: 'Tổng hợp', header: 1, widths: [34, 14, 70], centerCols: [1], rows: [[title], ['Chỉ số', 'Kết quả', 'Cách hiểu'],
      ['Số bài kiểm tra', s.exams.length, 'Đề đã giao và đã tới giờ mở trong đợt'],
      ['Lượt làm bài', s.done, `Trên ${s.assigned} lượt được giao (${ratio(s.done, s.assigned)}%)`],
      ['Lượt không làm', s.missing, 'Đề đã đóng mà em chưa nộp'],
      ['Bài chờ chấm tự luận', s.pending, 'Chưa có điểm nên chưa tính vào trung bình'],
      ['Điểm trung bình', num(s.mean), 'Trung bình cộng điểm thang 10 của mọi bài đã có điểm'],
      ['Trung vị', num(s.median), 'Một nửa số bài đạt từ mức này trở lên; không bị kéo lệch bởi vài bài quá cao hoặc quá thấp'],
      ['Độ lệch chuẩn', num(s.sd), 'Dưới 1,5: các em khá đều nhau. Trên 2,5: chênh lệch nhiều, nên chia nhóm khi ôn'],
      ['Từ 5 điểm trở lên (%)', ratio(s.pass, s.scored), `${s.pass} trên ${s.scored} bài có điểm`],
      ['Hoàn thành tốt: 9–10 điểm', s.levels.T, `${ratio(s.levels.T, s.scored)}% số bài có điểm`],
      ['Hoàn thành: 5–8 điểm', s.levels.H, `${ratio(s.levels.H, s.scored)}%`],
      ['Chưa hoàn thành: dưới 5 điểm', s.levels.C, `${ratio(s.levels.C, s.scored)}%`]] },
    { name: 'Phổ điểm', header: 1, centerCols: [0, 1, 2], rows: [[title], ['Điểm', 'Số bài', 'Tỉ lệ (%)'], ...s.distribution.map((n, k): XCell[] => [k, n, ratio(n, s.scored)])] },
    { name: 'Từng bài', header: 1, landscape: true, freezeCols: 1, centerCols: Array.from({ length: 16 }, (_, k) => k + 4), rows: [[title],
      ['Bài kiểm tra', 'Môn', 'Kì', 'Ngày mở', 'Được giao', 'Đã làm', 'Không làm', 'Chờ chấm', 'Trung bình', 'Trung vị', 'Độ lệch chuẩn', 'Cao nhất', 'Thấp nhất', '9–10 điểm', '5–8 điểm', 'Dưới 5', 'Từ 5 trở lên (%)', 'Tỉ lệ điểm đạt của câu (%)', 'Độ tin cậy (alpha)'],
      ...s.exams.map((r): XCell[] => [r.exam.title, subjectName(r.exam.subject), examTermName(r.exam.termId), vn(r.exam.openAt), r.assigned, r.done, r.missing, r.pending, num(r.mean), num(r.median), num(r.sd), num(r.max), num(r.min), r.levels.T, r.levels.H, r.levels.C, ratio(r.pass, r.scored), pct(r.p), num(r.alpha)])] },
    { name: 'Từng em', header: 1, landscape: true, freezeCols: 2, centerCols: [0, 2, 3, 4, 5, 6, 7], rows: [[title],
      ['STT', 'Họ và tên', 'Đã làm', 'Được giao', 'Không làm', 'Trung bình', 'Cao nhất', 'Thấp nhất', 'Xu hướng', 'Phần yếu nhất', 'Nhận định'],
      ...pupils.map((p, k): XCell[] => [k + 1, `${p.name}${p.left ? ' (đã chuyển lớp)' : ''}`, p.done, p.assigned, p.missing, num(p.mean), num(p.best), num(p.worst), trendText(p.trend, p.delta), p.weak ? `${p.weak.label} (${pctText(p.weak.p)})` : '', PUPIL_NEED_LABEL[p.need]])] },
    { name: 'Điểm từng bài', header: 1, landscape: true, freezeCols: 2, centerCols: [0, ...s.exams.map((_, k) => k + 2), s.exams.length + 2], rows: [[title],
      ['STT', 'Họ và tên', ...s.exams.map((r) => `${r.exam.title} (${vn(r.exam.openAt).slice(0, 5)})`), 'Trung bình'],
      ...pupils.map((p, k): XCell[] => [k + 1, p.name, ...s.exams.map((r): XCell => cells.get(p.id)?.get(r.exam.id) ?? ''), num(p.mean)]),
      [null, 'Trung bình lớp', ...s.exams.map((r) => num(r.mean)), num(s.mean)]] },
    { name: 'Nội dung', header: 1, centerCols: [2, 3, 4, 5, 6, 7, 8], rows: [[title],
      ['Môn', 'Mạch nội dung', 'Số câu', 'Lượt trả lời', 'Đạt chung (%)', `${EXAM_LEVEL_LABEL[1]} (%)`, `${EXAM_LEVEL_LABEL[2]} (%)`, `${EXAM_LEVEL_LABEL[3]} (%)`, 'Số em đạt dưới 50%'],
      ...s.topics.map((t): XCell[] => [subjectName(t.subject), t.label, t.questions, t.n, pct(t.p), pct(t.levels[1].p), pct(t.levels[2].p), pct(t.levels[3].p), t.weak.length])] },
    { name: 'Từng câu', header: 1, landscape: true, centerCols: [1, 2, 3, 6, 7, 8], widths: [30, 6, 6, 8, 26, 60], rows: [[title],
      ['Bài kiểm tra', 'Đề', 'Câu', 'Mức', 'Nội dung', 'Câu hỏi', 'Số em làm', 'Tỉ lệ đạt (%)', 'Độ phân biệt', 'Nhận xét câu'],
      ...[...s.questions].sort((a, b) => a.p - b.p).map((q): XCell[] => [q.examTitle, q.variant, q.no, q.level, q.topic, i.itemText(q.itemId), q.n, pct(q.p), num(q.d), discriminationText(q.d)])] },
    { name: 'Qua các đợt', header: 1, centerCols: [1, 2, 3, 4, 5], rows: [[`SO SÁNH QUA CÁC ĐỢT — LỚP ${i.className} — ${i.scope.toUpperCase()}`], ['Đợt', 'Số bài', 'Đã làm', 'Được giao', 'Trung bình', 'Từ 5 trở lên (%)'],
      ...i.timeline.map((t): XCell[] => [t.label, t.exams, t.done, t.assigned, num(t.mean), ratio(t.pass, t.scored)])] },
  ]);
}

export function pupilExamBook(i: { name: string; className?: string; label: string; stats: PupilExamStats }): Uint8Array {
  const s = i.stats;
  const title = `KẾT QUẢ KIỂM TRA CỦA ${i.name.toUpperCase()}${i.className ? ` — LỚP ${i.className}` : ''} — ${i.label.toUpperCase()}`;
  return writeXlsx([
    { name: 'Các bài kiểm tra', header: 1, landscape: true, centerCols: [4, 5, 6, 7, 8], rows: [[title],
      ['Bài kiểm tra', 'Môn', 'Kì', 'Ngày mở', 'Điểm', 'Trung bình lớp', 'Câu đã trả lời', 'Số câu', 'Phút làm bài', 'Trạng thái'],
      ...s.rows.map((r): XCell[] => [r.exam.title, subjectName(r.exam.subject), examTermName(r.exam.termId), vn(r.exam.openAt), r.score10 ?? '', r.classMean ?? '', r.answered ?? '', r.questions, r.minutes ?? '', PUPIL_EXAM_STATE_LABEL[r.state]]),
      ['Trung bình', '', '', '', num(s.mean), num(s.classMean), '', '', '', '']] },
    { name: 'Nội dung', header: 1, centerCols: [2, 3, 4, 5, 6], rows: [[title], ['Môn', 'Mạch nội dung', 'Số câu đã làm', 'Đạt chung (%)', `${EXAM_LEVEL_LABEL[1]} (%)`, `${EXAM_LEVEL_LABEL[2]} (%)`, `${EXAM_LEVEL_LABEL[3]} (%)`],
      ...s.topics.map((t): XCell[] => [subjectName(t.subject), t.label, t.n, pct(t.p), pct(t.levels[1].p), pct(t.levels[2].p), pct(t.levels[3].p)])] },
    { name: 'Hướng hỗ trợ', header: 1, widths: [6, 40, 90], centerCols: [0], rows: [[title], ['STT', 'Việc nên làm', 'Vì sao, làm thế nào'], ...s.advice.map((a, k): XCell[] => [k + 1, a.title, a.detail])] },
  ]);
}
