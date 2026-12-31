/**
 * Tệp Excel điểm danh (docs/DIEM_DANH.md): xuất tuần / tháng, tệp mẫu để điền, đọc lại rồi đối chiếu. THUẦN, có kiểm thử.
 * Một trang tính cho cả ba việc: mỗi em một dòng, mỗi ngày một cột, ghi x / M / P / K.
 *
 * Nhập: đọc tệp (parseAttendance) → đối chiếu với lớp và với buổi đã có (planAttendance) → GV xem trước → rowsToSave.
 * Buổi chưa điểm danh thì lưu; buổi đã có mà khác thì CHỈ đổi khi GV chọn đúng buổi đó.
 */
import { ATTENDANCE_LABEL, type AttendanceRecord, type AttendanceStatus } from '@openedu/contracts';
import { addDays, attendanceRateText, attendanceTally, classAttendance, dowOf, DOW_SHORT, isRealDay, type AttendanceTally } from '../attendance';
import { foldVietnamese } from '../text';
import { detectTable, detectWorkbook, normLabel, type DetectedTable } from './detect';
import { matchRows, normCode, normName, type MatchStudent } from './match';
import { cellText, colLetters, readXlsx, writeXlsx, type XCell, type XSheet, type XSheetSpec } from './xlsx';

export const ATTENDANCE_SHEET_NAME = 'Điểm danh';
/** Kí hiệu trong tệp. "-" = buổi đó chưa ghi cho em. */
export const ATTENDANCE_MARK: Record<AttendanceStatus, string> = { 'co-mat': 'x', muon: 'M', 'vang-co-phep': 'P', 'vang-khong-phep': 'K' };
const NONE = '-';
const LEGEND = `x: có mặt · M: đi muộn · P: vắng có phép · K: vắng không phép · ${NONE}: chưa ghi`;
export const ATTENDANCE_MAX_BYTES = 5 * 1024 * 1024;
const MAX_DAYS = 250;

/** Học sinh của lớp; mã lấy ở externalCode, em chưa có thì tên đăng nhập. */
export type AttendanceStudent = MatchStudent;

const vn = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
/** "2027-01-04" → "Thứ Hai 04/01/2027". */
const DOW_LONG = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export const attendanceDayText = (day: string): string => `${DOW_LONG[dowOf(day)]} ${vn(day)}`;

/* ------------------------------ xuất ------------------------------ */
export interface AttendanceSheetInput {
  className: string;
  /** "Tháng 12/2026", "Tuần 28/12/2026 – 03/01/2027". */
  label: string;
  students: AttendanceStudent[];
  records: AttendanceRecord[];
  /** Tệp mẫu: thêm cột trống cho những ngày này (ngày đã điểm danh thì vẫn có sẵn kết quả). */
  blankDays?: string[];
}

export function attendanceBook(i: AttendanceSheetInput): Uint8Array {
  const a = classAttendance(i.students, i.records);
  const days = [...new Set([...a.dates, ...(i.blankDays ?? [])])].sort();
  const has = new Set(a.dates);
  const head: XCell[] = ['STT', 'Mã học sinh', 'Họ và tên', ...days.map((d) => `${DOW_SHORT[dowOf(d)]}\n${d.slice(8)}/${d.slice(5, 7)}\n${d.slice(0, 4)}`), 'Có mặt', 'Đi muộn', 'Vắng có phép', 'Vắng không phép', 'Chuyên cần'];
  const rows: XCell[][] = a.students.map((s, k) => {
    const st = i.students[k]!;
    return [k + 1, st.externalCode || st.username || '', s.name,
      ...days.map((d) => { if (!has.has(d)) return null; const m = a.mark(d, s.studentId); return m ? ATTENDANCE_MARK[m] : NONE; }),
      s.present, s.late, s.excused, s.unexcused, attendanceRateText(s.rate)];
  });
  const line = (label: string, pick: (t: AttendanceTally) => number): XCell[] => [null, null, label, ...days.map((d) => (a.byDate[d] ? pick(a.byDate[d]!) : null)), null, null, null, null, null];
  const absent = line('Số em vắng', (t) => t.excused + t.unexcused);
  const t = a.total;
  const total: XCell[] = [null, null, 'Cả lớp (lượt)', ...days.map(() => null), t.present, t.late, t.excused, t.unexcused, attendanceRateText(t.rate)];
  const from = 3; const n = days.length;
  const sheet: XSheetSpec = {
    name: ATTENDANCE_SHEET_NAME, header: 3, freezeCols: 3, landscape: true, textCols: [1],
    centerCols: [0, ...days.map((_d, k) => from + k), ...[0, 1, 2, 3, 4].map((k) => from + n + k)],
    widths: [5, 15, 26, ...days.map(() => 6.5), 8, 8, 9, 9, 10],
    rows: [[`ĐIỂM DANH LỚP ${i.className} — ${i.label.toUpperCase()}`], [LEGEND], [], head, ...rows, absent, line('Số em đi muộn', (x) => x.late), total],
  };
  const help: XSheetSpec = {
    name: 'Cách điền', header: 0, freeze: false, widths: [110],
    rows: [['Cách điền rồi nhập lại vào OPEN-EDU'],
      ['1. Mỗi cột là một ngày. Ghi x (có mặt), M (đi muộn), P (vắng có phép), K (vắng không phép).'],
      ['2. Trong một cột đã ghi, ô bỏ trống được hiểu là có mặt. Cả lớp có mặt thì ghi x vào ít nhất một em.'],
      ['3. Cột bỏ trống hết: coi như chưa điểm danh ngày đó, app bỏ qua.'],
      ['4. Thêm ngày: chèn một cột trước cột “Có mặt”, ghi ngày ở dòng tiêu đề, ví dụ 04/01/2027.'],
      ['5. Giữ nguyên cột Mã học sinh và Họ và tên. Các cột tổng không cần sửa, app tự tính lại.'],
      ['6. Lưu tệp, mở OPEN-EDU → Điểm danh → Nhập Excel, chọn tệp. App cho xem trước rồi mới lưu.']],
  };
  return writeXlsx([sheet, help]);
}

/** Thứ Hai → thứ Sáu trong khoảng, không quá hôm nay (cột của tệp mẫu). */
export function schoolDaysOf(from: string, to: string, today: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && d <= today; d = addDays(d, 1)) if (dowOf(d) >= 1 && dowOf(d) <= 5) out.push(d);
  return out;
}

/* ------------------------------ đọc ------------------------------ */
/** Kí hiệu hoặc chữ trong ô → trạng thái; '' = ô trống, 'none' = "-"; null = không hiểu. "v" không nhận: có người ghi là có mặt, có người ghi là vắng. */
export function parseMark(v: XCell | undefined): AttendanceStatus | '' | 'none' | null {
  const s = foldVietnamese(cellText(v)).replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/^[-–—]+$/.test(s)) return 'none';
  if (/^(x|co|co mat|✓|✔)$/.test(s)) return 'co-mat';
  if (/^(m|muon|di muon|tre|di tre)$/.test(s)) return 'muon';
  if (/^(p|cp|vp|vang p|vang cp|co phep|vang co phep|nghi co phep)$/.test(s)) return 'vang-co-phep';
  if (/^(k|kp|vk|vang k|vang kp|khong phep|ko phep|vang khong phep|vang ko phep|nghi khong phep)$/.test(s)) return 'vang-khong-phep';
  return null;
}

/** Ngày ở tiêu đề cột: ô ngày của Excel, "T2 04/01/2027", "4-1-2027", "2027-01-04", "04/01" (năm gần nhất chưa quá hôm nay). null = không phải ngày. */
export function parseHeadDay(v: XCell | undefined, today: string): { day: string } | { bad: string } | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : { day: v.toISOString().slice(0, 10) };
  const s = cellText(v).replace(/\s+/g, ' ').trim();
  const iso = /(?:^|\D)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(s);
  const m = iso ? null : /(?:^|[^\d/.-])(\d{1,2})\s?[/.-]\s?(\d{1,2})(?:\s?[/.-]\s?|\s)?(\d{4}|\d{2})?(?!\d)/.exec(s);
  if (!iso && !m) return null;
  const p = (x: string) => x.padStart(2, '0');
  if (iso) { const day = `${iso[1]}-${p(iso[2]!)}-${p(iso[3]!)}`; return isRealDay(day) ? { day } : { bad: s }; }
  const md = `${p(m![2]!)}-${p(m![1]!)}`;
  if (m![3]) { const day = `${m![3].length === 2 ? `20${m![3]}` : m![3]}-${md}`; return isRealDay(day) ? { day } : { bad: s }; }
  const y = Number(today.slice(0, 4));
  const day = [y, y - 1].map((x) => `${x}-${md}`).find((d) => isRealDay(d) && d <= today);
  return day ? { day } : { bad: s };
}

export interface AttendanceProblem {
  /** "Dòng 7", "Cột F", "Ô F7". */
  where: string;
  /** Tên trong tệp hoặc ngày, để GV dò lại. */
  what: string;
  reason: string;
}
export interface ParsedAttendanceRow { line: number; code: string; name: string; marks: Record<string, AttendanceStatus | '' | 'none' | null> }
export interface ParsedAttendance {
  className?: string;
  days: string[];
  /** Cột có ngày nhưng cả cột để trống. */
  blankDays: string[];
  rows: ParsedAttendanceRow[];
  problems: AttendanceProblem[];
  /** Có chữ ở đây thì không đọc tiếp được. */
  error?: string;
}

const TOTAL_ROW = /^(ca lop|cong|tong cong|tong so.*|so em .*)$/;
const fail = (error: string): ParsedAttendance => ({ days: [], blankDays: [], rows: [], problems: [], error });
/** Tên lớp ghi ở dòng đầu của tệp xuất từ app: "ĐIỂM DANH LỚP 4A — THÁNG 12/2026", "CHUYÊN CẦN THÁNG 12/2026 — LỚP 4A". */
function classOf(sheet: XSheet, before: number): string | undefined {
  for (const row of sheet.rows.slice(0, before)) {
    const m = /^(?:điểm danh|chuyên cần)\b.*?lớp\s+(.+?)(?:\s+[—–]\s.*)?$/iu.exec(cellText(row[0]).normalize('NFC').trim());
    if (m) return m[1]!.trim();
  }
  return undefined;
}

export function parseAttendance(data: Uint8Array, today: string): ParsedAttendance {
  if (data.length > ATTENDANCE_MAX_BYTES) return fail('Tệp quá lớn (trên 5 MB). Thầy/cô kiểm tra lại xem có chọn nhầm tệp không.');
  let sheets: XSheet[];
  try { sheets = readXlsx(data).sheets; } catch (e) { return fail(e instanceof Error ? e.message : 'Không đọc được tệp Excel.'); }
  const own = sheets.find((s) => s.name === ATTENDANCE_SHEET_NAME);
  let sheet = own; let table: DetectedTable | null = own ? detectTable(own) : null;
  if (!table) { const w = detectWorkbook(sheets); if (w) { sheet = sheets[w.sheetIndex]; table = w.table; } }
  if (!sheet || !table) return fail('Không thấy bảng điểm danh trong tệp (cần cột “Họ và tên”). Thầy/cô dùng tệp mẫu tải ở đây nhé.');

  const problems: AttendanceProblem[] = [];
  // Dòng tổng ở cuối bảng không phải học sinh.
  const t = table;
  const body = sheet.rows.map((r, i) => ({ r, i })).slice(t.headerEnd + 1).filter(({ r }) => !isTotal(r, t));
  const last = Math.max(...(['stt', 'code', 'name', 'lastName', 'firstName'] as const).map((k) => t.col[k] ?? -1));
  const col = new Map<string, number>();
  const blankDays: string[] = [];
  const width = sheet.rows.reduce((w, r) => Math.max(w, r.length), 0);
  for (let c = last + 1; c < width; c++) {
    const heads = sheet.rows.slice(table.headerStart, table.headerEnd + 1).map((r) => r[c]).filter((v) => cellText(v).trim());
    const text = heads.map((v) => cellText(v).replace(/\s+/g, ' ').trim()).join(' ');
    const cells = body.map(({ r }) => parseMark(r[c])).filter((v) => v !== '');
    const got = heads.map((v) => parseHeadDay(v, today)).find((x) => x);
    const where = `Cột ${colLetters(c)}`;
    if (!got) {
      // Cột tổng hay ghi chú thì thôi; cột có x/M/P/K mà không đọc được ngày thì phải báo.
      if (cells.some((v) => v && v !== 'none') && !/^(co mat|di muon|vang co phep|vang khong phep|chuyen can|ghi chu.*)$/.test(normLabel(text))) problems.push({ where, what: text || '(không có tiêu đề)', reason: 'Có điểm danh nhưng tiêu đề không phải ngày. Ghi ngày dạng 04/01/2027.' });
      continue;
    }
    if ('bad' in got) { problems.push({ where, what: got.bad, reason: 'Ngày này không có thật.' }); continue; }
    if (got.day > today) { if (cells.length) problems.push({ where, what: vn(got.day), reason: 'Ngày này chưa tới.' }); continue; }
    if (got.day < addDays(today, -400)) { problems.push({ where, what: vn(got.day), reason: 'Ngày này cách đây hơn một năm, thầy/cô xem lại năm.' }); continue; }
    if (col.has(got.day)) { problems.push({ where, what: vn(got.day), reason: `Trùng ngày với cột ${colLetters(col.get(got.day)!)}, chỉ lấy cột đó.` }); continue; }
    if (!cells.length) { blankDays.push(got.day); continue; }
    col.set(got.day, c);
  }
  if (!col.size && !problems.length) return fail(blankDays.length ? 'Các cột ngày trong tệp đều để trống. Thầy/cô ghi x, M, P, K rồi chọn lại tệp.' : 'Không thấy cột ngày nào trong tệp (tiêu đề dạng 04/01/2027). Thầy/cô dùng tệp mẫu tải ở đây nhé.');
  if (col.size > MAX_DAYS) return fail(`Tệp có ${col.size} ngày, nhiều quá. Thầy/cô chia ra từng học kì nhé.`);

  const rows: ParsedAttendanceRow[] = [];
  for (const { r, i } of body) {
    const name = nameOf(r, table);
    const code = table.col.code !== undefined ? cellText(r[table.col.code]).trim() : '';
    const marks = Object.fromEntries([...col].map(([d, c]) => [d, parseMark(r[c])]));
    if (!name && !code) {
      if (Object.values(marks).some((v) => v !== '')) problems.push({ where: `Dòng ${i + 1}`, what: '(không có tên)', reason: 'Có điểm danh nhưng thiếu họ tên.' });
      continue;
    }
    if (!name && !Object.values(marks).some((v) => v !== '')) continue;
    for (const [d, c] of col) if (marks[d] === null) problems.push({ where: `Ô ${colLetters(c)}${i + 1}`, what: `${name || code}, ${vn(d)}`, reason: `“${cellText(r[c]).trim().slice(0, 20)}” không hiểu được. Chỉ ghi x, M, P hoặc K.` });
    rows.push({ line: i + 1, code, name, marks });
  }
  const className = classOf(sheet, table.headerStart);
  return { days: [...col.keys()].sort(), blankDays: blankDays.sort(), rows, problems, ...(className ? { className } : {}), ...(rows.length ? {} : { error: 'Tệp chưa có dòng học sinh nào.' }) };
}

function nameOf(r: XCell[], t: DetectedTable): string {
  const own = t.col.name !== undefined ? cellText(r[t.col.name]) : '';
  const full = own.trim() ? own : t.col.lastName !== undefined && t.col.firstName !== undefined ? `${cellText(r[t.col.lastName])} ${cellText(r[t.col.firstName])}` : '';
  return full.replace(/\s+/g, ' ').trim().normalize('NFC');
}
/** Dòng cộng ở cuối bảng: không số thứ tự, không mã, tên là "Số em vắng", "Cả lớp"… (họ Tống, họ Công vẫn là học sinh). */
function isTotal(r: XCell[], t: DetectedTable): boolean {
  const empty = (k: 'stt' | 'code') => t.col[k] === undefined || !cellText(r[t.col[k]!]).trim();
  return empty('stt') && empty('code') && TOTAL_ROW.test(normLabel(nameOf(r, t)));
}

/* ------------------------------ đối chiếu ------------------------------ */
export interface AttendanceChange { studentId: string; name: string; from: AttendanceStatus; to: AttendanceStatus }
export interface AttendanceDayPlan {
  date: string;
  /** Lớp chưa điểm danh ngày này. */
  isNew: boolean;
  /** Em chưa có điểm danh ngày này: ghi thêm, không đè lên gì. */
  add: Record<string, AttendanceStatus>;
  /** Em đã có điểm danh mà tệp ghi khác: chỉ đổi khi GV chọn. */
  changes: AttendanceChange[];
  same: number;
  /** Cả lớp theo tệp. */
  tally: AttendanceTally;
  /** Em trong lớp mà ngày này không lấy được từ tệp (thiếu dòng, ô lỗi, "-") và cũng chưa có điểm danh. */
  missing: string[];
}
export interface AttendancePlan {
  days: AttendanceDayPlan[];
  /** Dòng đúng: tên trong tệp → em trong lớp. */
  matched: { line: number; name: string; studentId: string; studentName: string }[];
  problems: AttendanceProblem[];
  blankDays: string[];
  /** Em trong lớp không có dòng nào trong tệp. */
  absent: string[];
  error?: string;
}

const same = (a: string, b: string) => a.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim() === b.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
/** "Minh Hải" và "Nguyễn Minh Hải" là một người (app ghi tên ngắn, sổ ghi tên đầy đủ). */
const near = (a: string, b: string) => { const x = normName(a); const y = normName(b); return x === y || x.endsWith(` ${y}`) || y.endsWith(` ${x}`); };

export function planAttendance(p: ParsedAttendance, ctx: { className: string; students: AttendanceStudent[]; records: AttendanceRecord[] }): AttendancePlan {
  const plan: AttendancePlan = { days: [], matched: [], problems: [...p.problems], blankDays: p.blankDays, absent: [] };
  if (p.error) return { ...plan, error: p.error };
  const cls = (s: string) => foldVietnamese(s).replace(/^lop\s*/, '').replace(/\s+/g, '');
  if (p.className && cls(p.className) !== cls(ctx.className)) return { ...plan, error: `Tệp này ghi lớp ${p.className}, còn thầy/cô đang mở lớp ${ctx.className}. Chọn đúng lớp ở đầu trang rồi tải lại tệp (nếu lớp đã đổi tên thì sửa tên lớp ở dòng đầu của tệp).` };

  const byId = new Map(ctx.students.map((s) => [s.id, s]));
  const m = matchRows(p.rows.map((r) => ({ row: r.line, code: r.code, name: r.name })), ctx.students);
  const taken = new Map<string, ParsedAttendanceRow>();
  p.rows.forEach((r, k) => {
    const bad = (reason: string) => { plan.problems.push({ where: `Dòng ${r.line}`, what: r.name || r.code, reason }); };
    // Cùng họ tên không dấu (Hoa, Hoà): chọn em viết đúng dấu như trong tệp nếu chỉ có một.
    const exact = m[k]!.candidates.map((id) => byId.get(id)!).filter((s) => same(s.name, r.name));
    // Hai dòng cùng một em (khớp mã hoặc họ tên): nhận em đó, dòng sau báo trùng ở dưới.
    const coded = m[k]!.candidates.map((id) => byId.get(id)!).filter((s, _i, l) => (r.code && [s.externalCode, s.username].some((x) => normCode(x) === normCode(r.code))) || (l.length === 1 && normName(s.name) === normName(r.name)));
    const s = byId.get(m[k]!.studentId ?? '') ?? (coded.length === 1 ? coded[0] : exact.length === 1 ? exact[0] : undefined);
    if (!s) return bad(m[k]!.status === 'missing' ? `Không có em này trong lớp ${ctx.className}.` : `Trong lớp có ${m[k]!.candidates.length > 1 ? `${m[k]!.candidates.length} em` : 'em'} tên giống thế này (${m[k]!.candidates.map((id) => byId.get(id)!.name).join(', ')}). Ghi đúng Mã học sinh để app biết là em nào.`);
    if (r.name && !near(r.name, s.name)) return bad(`Mã ${r.code} là của em ${s.name}, không phải tên này. Xem lại cột Mã học sinh.`);
    if (r.code && s.externalCode && normCode(r.code) !== normCode(s.externalCode) && normCode(r.code) !== normCode(s.username)) return bad(`Mã ${r.code} không phải của em ${s.name} trong lớp ${ctx.className}.`);
    const first = taken.get(s.id);
    if (first) return bad(`Em ${s.name} đã có ở dòng ${first.line}, chỉ lấy dòng đó.`);
    taken.set(s.id, r);
    plan.matched.push({ line: r.line, name: r.name || r.code, studentId: s.id, studentName: s.name });
  });
  plan.absent = ctx.students.filter((s) => !taken.has(s.id)).map((s) => s.name);
  if (!taken.size) return { ...plan, error: `Không em nào trong tệp có ở lớp ${ctx.className}. Thầy/cô xem lại đã chọn đúng lớp, đúng tệp chưa.` };

  const saved = new Map(ctx.records.map((r) => [r.date, r.entries]));
  for (const date of p.days) {
    const old = saved.get(date) ?? {};
    const day: AttendanceDayPlan = { date, isNew: !Object.keys(old).length, add: {}, changes: [], same: 0, tally: attendanceTally([]), missing: [] };
    const all: (AttendanceStatus | undefined)[] = [];
    for (const s of ctx.students) {
      const v = taken.get(s.id)?.marks[date];
      const to = v === '' ? 'co-mat' : v && v !== 'none' ? v : undefined;
      const from = old[s.id];
      all.push(to);
      if (!to) { if (!from) day.missing.push(s.name); }
      else if (!from) day.add[s.id] = to;
      else if (from === to) day.same++;
      else day.changes.push({ studentId: s.id, name: s.name, from, to });
    }
    day.tally = attendanceTally(all);
    if (day.tally.days) plan.days.push(day);
  }
  return plan;
}

/** Những gì sẽ ghi: buổi mới, em còn thiếu; phần khác với buổi đã có chỉ ghi ở ngày nằm trong `overwrite`. */
export function rowsToSave(plan: AttendancePlan, classId: string, overwrite: ReadonlySet<string>): AttendanceRecord[] {
  return plan.days.map((d) => ({ classId, date: d.date, entries: { ...d.add, ...(overwrite.has(d.date) ? Object.fromEntries(d.changes.map((c) => [c.studentId, c.to])) : {}) } }))
    .filter((r) => Object.keys(r.entries).length);
}
export const attendanceChangeText = (c: AttendanceChange): string => `${c.name} (${ATTENDANCE_LABEL[c.from].toLowerCase()} → ${ATTENDANCE_LABEL[c.to].toLowerCase()})`;
