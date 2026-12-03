/**
 * Bảng chấm Excel (tải về cùng bài làm cả lớp → GV chấm tay → tải lên áp cho nhiều HS một lần) và tệp nén bài làm.
 * Thuần (không gọi mạng). docs/LUU_TRU.md
 */
import { zipSync, type Zippable } from 'fflate';
import { TT27_LEVEL_LABEL, type GradeFinal, type Rubric, type SubmissionDetail, type SubmissionStatus, type Tt27Level } from '@openedu/contracts';
import { foldVietnamese } from '../text';
import { readXlsx, writeXlsx, type XlsxCell } from '../import/xlsx';

export const GRADE_SHEET_NAME = 'Bảng chấm';
export const GRADE_SHEET_MAX_ROWS = 300;

type GCol = 'no' | 'name' | 'status' | 'level' | 'score' | 'student' | 'parent' | 'teacher' | 'subId' | 'stuId';
const COLS: { col: GCol; header: (max: number) => string; width: number; aliases: string[] }[] = [
  { col: 'no', header: () => 'STT', width: 5, aliases: ['stt', 'tt'] },
  { col: 'name', header: () => 'Họ và tên', width: 26, aliases: ['ho va ten', 'ho ten', 'hoc sinh', 'ten hoc sinh', 'ten'] },
  { col: 'status', header: () => 'Trạng thái', width: 16, aliases: ['trang thai'] },
  { col: 'level', header: () => 'Mức (T/H/C)', width: 12, aliases: ['muc (t/h/c)', 'muc', 'muc dat', 'danh gia', 'xep loai'] },
  { col: 'score', header: (max) => `Điểm (thang ${String(max).replace('.', ',')})`, width: 12, aliases: ['diem'] },
  { col: 'student', header: () => 'Nhận xét cho học sinh', width: 48, aliases: ['nhan xet cho hoc sinh', 'nhan xet', 'loi nhan cho hoc sinh'] },
  { col: 'parent', header: () => 'Lời nhắn cho phụ huynh', width: 40, aliases: ['loi nhan cho phu huynh', 'nhan xet cho phu huynh', 'phu huynh'] },
  { col: 'teacher', header: () => 'Ghi chú riêng (chỉ thầy/cô thấy)', width: 30, aliases: ['ghi chu rieng (chi thay/co thay)', 'ghi chu rieng', 'ghi chu'] },
  { col: 'subId', header: () => 'Mã bài nộp (đừng sửa)', width: 14, aliases: ['ma bai nop (dung sua)', 'ma bai nop'] },
  { col: 'stuId', header: () => 'Mã học sinh (đừng sửa)', width: 14, aliases: ['ma hoc sinh (dung sua)', 'ma hoc sinh', 'ma hs'] },
];

const fold = (s: string): string => foldVietnamese(String(s ?? '')).replace(/\s+/g, ' ').trim();

export const STATUS_SHORT: Record<SubmissionStatus, string> = {
  submitted: 'Đã nộp', grading: 'Đang chấm', graded: 'Chờ duyệt', 'needs-review': 'Cần xem', approved: 'Đã duyệt', returned: 'Trả lại', error: 'Chưa chấm được',
};

/** "T", "Hoàn thành tốt", "HTT", "Tốt" → 'T'… Không nhận ra → null. */
export function parseLevel(v: string): Tt27Level | null {
  const f = fold(v).replace(/[.\s]+$/, '');
  if (!f) return null;
  if (/^(t|htt|ht tot|hoan thanh tot|tot|a\+?)$/.test(f)) return 'T';
  if (/^(c|cht|chua ht|chua hoan thanh|chua dat|can co gang)$/.test(f)) return 'C';
  if (/^(h|ht|hoan thanh|dat|kha)$/.test(f)) return 'H';
  return null;
}

export interface GradeSheetRow {
  studentId: string;
  name: string;
  submissionId?: string;
  status?: SubmissionStatus;
  level?: Tt27Level;
  total?: number;
  feedbackStudent?: string;
  feedbackParent?: string;
  feedbackTeacher?: string;
}

/**
 * Hàng của bảng chấm từ bài nộp (bài mới nhất của mỗi em) + danh sách lớp (em chưa nộp vẫn có dòng).
 * Chỉ điền sẵn kết quả ĐÃ DUYỆT — bản AI chấm chưa duyệt để trống, tránh tải lên là duyệt luôn bản AI mà GV chưa xem.
 */
export function gradeSheetRows(roster: { id: string; name: string }[], subs: SubmissionDetail[]): GradeSheetRow[] {
  const latest = new Map<string, SubmissionDetail>();
  for (const s of [...subs].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) latest.set(s.studentId, s);
  const ids = [...roster.map((r) => r.id), ...[...latest.keys()].filter((id) => !roster.some((r) => r.id === id))];
  return ids.map((id) => {
    const s = latest.get(id);
    const g = s?.status === 'approved' ? s.final ?? s.grade : undefined;
    return {
      studentId: id,
      name: roster.find((r) => r.id === id)?.name ?? s?.studentName ?? 'Học sinh',
      ...(s ? { submissionId: s.id, status: s.status } : {}),
      ...(g ? { level: g.level, total: g.total, feedbackStudent: g.feedbackStudent, feedbackParent: g.feedbackParent, ...(g.feedbackTeacher ? { feedbackTeacher: g.feedbackTeacher } : {}) } : {}),
    };
  });
}

export function buildGradeSheet(i: { taskTitle: string; className?: string; rubric?: Pick<Rubric, 'title' | 'maxScore' | 'scoring' | 'criteria'>; rows: GradeSheetRow[] }): Uint8Array {
  const noScore = i.rubric?.scoring === 'muc';
  const max = i.rubric?.maxScore && i.rubric.maxScore > 0 ? i.rubric.maxScore : 10;
  const cols = COLS.filter((c) => !(noScore && c.col === 'score'));
  const rows: XlsxCell[][] = [cols.map((c) => c.header(max))];
  i.rows.forEach((r, k) => {
    const v: Record<GCol, XlsxCell> = {
      no: k + 1, name: r.name, status: r.status ? STATUS_SHORT[r.status] : 'Chưa nộp', level: r.level ?? '',
      score: r.total ?? '', student: r.feedbackStudent ?? '', parent: r.feedbackParent ?? '', teacher: r.feedbackTeacher ?? '',
      subId: r.submissionId ?? '', stuId: r.studentId,
    };
    rows.push(cols.map((c) => v[c.col]));
  });
  const info: XlsxCell[][] = [
    ['Thông tin'],
    [`Bài: ${i.taskTitle}`],
    [`Lớp: ${i.className ?? ''}`],
    [`Tiêu chí: ${i.rubric?.title ?? ''} — ${noScore ? 'không tính điểm (chỉ ghi mức T/H/C)' : `thang ${String(max).replace('.', ',')}`}`],
    ...(i.rubric?.criteria.length ? [[`Các tiêu chí: ${i.rubric.criteria.map((c) => (noScore ? c.name : `${c.name} (${String(c.points).replace('.', ',')}đ)`)).join(' · ')}`]] : []),
    [''],
    ['Cách dùng'],
    ['1. Chấm bài (ảnh / chữ trong các thư mục), ghi vào trang “Bảng chấm”: Mức T (Hoàn thành tốt) / H (Hoàn thành) / C (Chưa hoàn thành)' + (noScore ? '.' : ', hoặc điểm (bỏ trống mức thì máy tính mức từ điểm).')],
    ['2. Nhận xét cho học sinh, lời nhắn cho phụ huynh: bỏ trống thì dùng câu mẫu theo mức. Trong ô, Alt + Enter để xuống dòng.'],
    ['3. Không sửa hai cột “Mã …” (máy dùng để biết dòng nào của em nào). Dòng để trống mức và điểm thì giữ nguyên bài đó.'],
    ['4. Lưu tệp, vào app giáo viên → Chấm bài → Bài nộp & lưu trữ → Tải lên bảng chấm. Máy cho xem trước rồi mới lưu & duyệt.'],
  ];
  return writeXlsx([
    { name: GRADE_SHEET_NAME, rows, widths: cols.map((c) => c.width), headerRows: 1, lists: [{ col: cols.findIndex((c) => c.col === 'level'), values: ['T', 'H', 'C'] }] },
    { name: 'Hướng dẫn', rows: info, widths: [120], headerRows: 1 },
  ]);
}

export interface ParsedGradeRow {
  /** Số dòng trong Excel (từ 1). */
  line: number;
  name: string;
  submissionId?: string;
  studentId?: string;
  level?: Tt27Level;
  total?: number;
  feedbackStudent?: string;
  feedbackParent?: string;
  feedbackTeacher?: string;
  problems: string[];
}

export function parseGradeSheet(data: Uint8Array): { rows: ParsedGradeRow[]; errors: string[] } {
  let all: string[][];
  try {
    const wb = readXlsx(data, { sheet: GRADE_SHEET_NAME });
    all = wb.rows;
    if (!all.length) all = readXlsx(data).rows;
  } catch (e) {
    try { all = readXlsx(data).rows; } catch { return { rows: [], errors: [e instanceof Error ? e.message : 'Không đọc được tệp Excel.'] }; }
  }
  let head = -1;
  let map: Partial<Record<GCol, number>> = {};
  for (let i = 0; i < Math.min(10, all.length); i++) {
    const m: Partial<Record<GCol, number>> = {};
    all[i]!.forEach((v, j) => {
      const f = fold(v);
      const hit = COLS.find((c) => c.aliases.includes(f) || (c.col === 'score' && /^diem( \(thang [\d,.]+\))?$/.test(f)));
      if (hit && m[hit.col] === undefined) m[hit.col] = j;
    });
    if (m.name !== undefined && (m.level !== undefined || m.score !== undefined || m.student !== undefined)) { head = i; map = m; break; }
  }
  if (head < 0) return { rows: [], errors: ['Không thấy dòng tiêu đề của bảng chấm (cần cột “Họ và tên” và “Mức” / “Điểm” / “Nhận xét”). Thầy/cô dùng bảng chấm tải về từ app nhé.'] };
  const get = (r: string[], c: GCol): string => (map[c] === undefined ? '' : String(r[map[c]!] ?? '').trim());
  const rows: ParsedGradeRow[] = [];
  for (let i = head + 1; i < all.length && rows.length < GRADE_SHEET_MAX_ROWS; i++) {
    const r = all[i]!;
    const name = get(r, 'name');
    if (!name && !get(r, 'subId') && !get(r, 'stuId')) continue;
    const problems: string[] = [];
    const lv = get(r, 'level');
    const level = lv ? parseLevel(lv) : null;
    if (lv && !level) problems.push(`Mức “${lv}” không hợp lệ (ghi T, H hoặc C).`);
    const sc = get(r, 'score');
    let total: number | undefined;
    if (sc) {
      const n = Number(sc.replace(',', '.'));
      if (Number.isFinite(n) && n >= 0) total = n; else problems.push(`Điểm “${sc}” không hợp lệ.`);
    }
    rows.push({
      line: i + 1, name,
      ...(get(r, 'subId') ? { submissionId: get(r, 'subId') } : {}),
      ...(get(r, 'stuId') ? { studentId: get(r, 'stuId') } : {}),
      ...(level ? { level } : {}),
      ...(total !== undefined ? { total } : {}),
      ...(get(r, 'student') ? { feedbackStudent: get(r, 'student') } : {}),
      ...(get(r, 'parent') ? { feedbackParent: get(r, 'parent') } : {}),
      ...(get(r, 'teacher') ? { feedbackTeacher: get(r, 'teacher') } : {}),
      problems,
    });
  }
  return { rows, errors: rows.length ? [] : ['Bảng chấm chưa có dòng nào.'] };
}

export type GradeSheetAction =
  | { kind: 'grade'; line: number; name: string; studentId: string; submissionId: string; final: Partial<GradeFinal>; changed: boolean }
  /** Em chưa có bài nộp: tạo bài nộp hộ (bài trên giấy) rồi chấm. */
  | { kind: 'paper'; line: number; name: string; studentId: string; final: Partial<GradeFinal> };

export interface GradeSheetPlan {
  actions: GradeSheetAction[];
  skipped: { line: number; name: string; reason: string }[];
  /** Dòng để trống (giữ nguyên). */
  blank: number;
}

/**
 * Đối chiếu bảng chấm với bài nộp của bài này: mã bài nộp → mã HS (bài mới nhất) → họ tên (không dấu, không trùng).
 * Dòng có mức / điểm → chấm (GV tự chấm, lưu & duyệt). Chỉ có nhận xét → giữ mức, điểm cũ (bài đã chấm).
 */
export function planGradeSheet(rows: ParsedGradeRow[], ctx: { subs: SubmissionDetail[]; roster: { id: string; name: string }[]; rubric?: Pick<Rubric, 'maxScore' | 'scoring'> }): GradeSheetPlan {
  const noScore = ctx.rubric?.scoring === 'muc';
  const max = ctx.rubric?.maxScore && ctx.rubric.maxScore > 0 ? ctx.rubric.maxScore : 10;
  const byId = new Map(ctx.subs.map((s) => [s.id, s]));
  const latest = new Map<string, SubmissionDetail>();
  for (const s of [...ctx.subs].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) latest.set(s.studentId, s);
  const nameCount = new Map<string, number>();
  for (const r of ctx.roster) nameCount.set(fold(r.name), (nameCount.get(fold(r.name)) ?? 0) + 1);
  const plan: GradeSheetPlan = { actions: [], skipped: [], blank: 0 };
  const seen = new Set<string>();
  for (const r of rows) {
    const hasGrade = !!r.level || (!noScore && r.total !== undefined);
    const hasText = !!(r.feedbackStudent || r.feedbackParent || r.feedbackTeacher);
    if (!hasGrade && !hasText && !r.problems.length) { plan.blank++; continue; }
    if (r.problems.length) { plan.skipped.push({ line: r.line, name: r.name, reason: r.problems.join(' ') }); continue; }
    if (!noScore && r.total !== undefined && r.total > max + 1e-9) { plan.skipped.push({ line: r.line, name: r.name, reason: `Điểm ${String(r.total).replace('.', ',')} lớn hơn thang ${String(max).replace('.', ',')}.` }); continue; }
    let sub = r.submissionId ? byId.get(r.submissionId) : undefined;
    let studentId = sub?.studentId ?? (r.studentId && ctx.roster.some((x) => x.id === r.studentId) ? r.studentId : undefined) ?? (r.studentId && latest.has(r.studentId) ? r.studentId : undefined);
    if (!studentId && r.name) {
      const f = fold(r.name);
      const hit = ctx.roster.filter((x) => fold(x.name) === f);
      if (hit.length === 1 && (nameCount.get(f) ?? 0) === 1) studentId = hit[0]!.id;
      else if (hit.length > 1) { plan.skipped.push({ line: r.line, name: r.name, reason: 'Trùng tên trong lớp — giữ cột “Mã học sinh” để máy biết em nào.' }); continue; }
    }
    if (!studentId) { plan.skipped.push({ line: r.line, name: r.name, reason: 'Không tìm thấy học sinh này trong lớp.' }); continue; }
    if (seen.has(studentId)) { plan.skipped.push({ line: r.line, name: r.name, reason: 'Em này có hai dòng — chỉ lấy dòng đầu.' }); continue; }
    seen.add(studentId);
    sub ??= latest.get(studentId);
    const prev = sub?.final ?? sub?.grade;
    const final: Partial<GradeFinal> = {};
    if (r.level) final.level = r.level;
    if (!noScore && r.total !== undefined) final.total = r.total;
    if (!hasGrade) {
      if (!prev) { plan.skipped.push({ line: r.line, name: r.name, reason: 'Chưa có mức hoặc điểm (bài chưa chấm).' }); continue; }
      final.level = prev.level;
      final.total = prev.total;
    }
    if (r.feedbackStudent) final.feedbackStudent = r.feedbackStudent; else if (prev?.feedbackStudent && !hasGrade) final.feedbackStudent = prev.feedbackStudent;
    if (r.feedbackParent) final.feedbackParent = r.feedbackParent; else if (prev?.feedbackParent && !hasGrade) final.feedbackParent = prev.feedbackParent;
    if (r.feedbackTeacher !== undefined) final.feedbackTeacher = r.feedbackTeacher;
    const name = ctx.roster.find((x) => x.id === studentId)?.name ?? sub?.studentName ?? r.name;
    if (!sub) { plan.actions.push({ kind: 'paper', line: r.line, name, studentId, final }); continue; }
    const changed = !prev || prev.level !== final.level || (final.total !== undefined && Math.abs(prev.total - final.total) > 1e-9)
      || (!!final.feedbackStudent && final.feedbackStudent !== prev.feedbackStudent) || (!!final.feedbackParent && final.feedbackParent !== prev.feedbackParent)
      || (final.feedbackTeacher !== undefined && final.feedbackTeacher !== (prev.feedbackTeacher ?? '')) || sub.status !== 'approved';
    plan.actions.push({ kind: 'grade', line: r.line, name, studentId, submissionId: sub.id, final, changed });
  }
  return plan;
}

/** Tên tệp / thư mục an toàn trên Windows (bỏ dấu, kí tự lạ). */
export function safeFileName(s: string, max = 60): string {
  const t = String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
  return t || 'bai';
}

export interface ZipEntry {
  path: string;
  data: Uint8Array;
  /** Ảnh JPEG đã nén: lưu nguyên (nhanh). */
  store?: boolean;
}

export function buildZip(entries: ZipEntry[]): Uint8Array {
  const files: Zippable = {};
  for (const e of entries) files[e.path] = [e.data, { level: e.store ? 0 : 6 }];
  return zipSync(files);
}

/** Nội dung nhận xét (đi kèm thư mục bài làm của từng em). */
export function feedbackText(s: SubmissionDetail, rubric?: Pick<Rubric, 'scoring'>): string {
  const g = s.final ?? s.grade;
  if (!g) return '';
  const lines = [
    `Mức: ${TT27_LEVEL_LABEL[g.level]}${rubric?.scoring === 'muc' ? '' : ` · Điểm: ${String(g.total).replace('.', ',')}/${String(g.max).replace('.', ',')}`}`,
    `Trạng thái: ${STATUS_SHORT[s.status]}`,
    '',
    'Nhận xét cho học sinh:', g.feedbackStudent || '(chưa có)',
    '',
    'Lời nhắn cho phụ huynh:', g.feedbackParent || '(chưa có)',
  ];
  if (g.feedbackTeacher) lines.push('', 'Ghi chú riêng:', g.feedbackTeacher);
  return lines.join('\r\n');
}
