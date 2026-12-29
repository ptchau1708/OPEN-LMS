/**
 * Danh sách học sinh toàn trường và danh sách giáo viên bằng Excel (Quản trị → Tài khoản).
 * Tệp có thể là tệp mẫu của app, một trang tính nhiều lớp (có cột Lớp), mỗi lớp một trang tính ("5A1", "5A2"…),
 * hoặc nhiều bảng trên một trang, mỗi bảng có dòng "LỚP 5A1" phía trên. Thuần, có kiểm thử.
 */
import { sortByVnName, type Grade } from '@openedu/contracts';
import { foldVietnamese } from '../text';
import { detectTable, kindOfLabel, normLabel, type DetectedRow, type DetectedTable } from './detect';
import { matchRows, normCode, normName, type MatchStudent } from './match';
import { cellText, readXlsx, writeXlsx, type XCell, type XSheet, type XSheetSpec } from './xlsx';

/** "Lớp 5A1", "5a1", "5/1" → khoá để so tên lớp. */
export const classKey = (s: string | undefined): string => foldVietnamese(s ?? '').replace(/^\s*lop\b/, '').replace(/[^a-z0-9]/g, '');

/** Khối suy từ tên lớp kiểu 5A, 5A1, 5/1; tên khác → undefined. */
export function gradeOfClassName(name: string): Grade | undefined {
  const m = /^([1-5])([a-z]\d{0,2}|\d{1,2})$/.exec(/[,;]/.test(name) ? '' : classKey(name));
  return m ? (Number(m[1]) as Grade) : undefined;
}

const CLASS_IN_TITLE = /\blop\s*:?\s*([1-5]\s?[a-z]\d{0,2}|[1-5]\s?[/.-]\s?\d{1,2})(?![a-z0-9])/;
const CLASS_AS_NAME = /^\s*(?:lop\s*)?([1-5]\s?[a-z]\d{0,2}|[1-5]\s?[/.-]\s?\d{1,2})\s*$/;
const tidy = (s: string): string => s.replace(/\s+/g, '').toUpperCase();

/** Tên lớp ghi trong các dòng tên bảng, không có thì theo tên trang tính; không thấy → ''. */
function classOfTable(rows: XCell[][], headerStart: number, sheetName: string): string {
  for (let r = headerStart - 1; r >= 0; r--) {
    for (const c of rows[r] ?? []) {
      if (typeof c !== 'string') continue;
      const m = CLASS_IN_TITLE.exec(foldVietnamese(c)) ?? CLASS_AS_NAME.exec(foldVietnamese(c));
      if (m) return tidy(m[1]);
    }
  }
  const m = CLASS_AS_NAME.exec(foldVietnamese(sheetName));
  return m ? tidy(m[1]) : '';
}

export interface RosterRow {
  /** Khoá duy nhất trong tệp: "trang tính:dòng" (dòng đếm từ 1 như trong Excel). */
  key: string;
  sheet: string;
  line: number;
  code: string;
  name: string;
  /** Tên lớp như ghi trong tệp ('' = tệp không ghi). */
  className: string;
}

const isHeaderRow = (row: XCell[] | undefined): boolean => {
  const kinds = new Set((row ?? []).map((v) => (typeof v === 'string' ? kindOfLabel(v) : 'other')));
  kinds.delete('other');
  return (kinds.has('name') || (kinds.has('lastName') && kinds.has('firstName'))) && kinds.size >= 2;
};

/** Mọi bảng danh sách trên một trang tính (mỗi lớp một bảng nối nhau cũng được). */
function tablesOf(sheet: XSheet): { table: DetectedTable; from: number; rows: XCell[][]; students: DetectedRow[] }[] {
  const out: { table: DetectedTable; from: number; rows: XCell[][]; students: DetectedRow[] }[] = [];
  let from = 0;
  while (from < sheet.rows.length) {
    let next = -1;
    let seen = false;
    for (let r = from; r < sheet.rows.length; r++) {
      if (!isHeaderRow(sheet.rows[r])) continue;
      if (seen) { next = r; break; }
      seen = true;
    }
    // Bảng sau bắt đầu ngay sau dòng học sinh cuối của bảng trước (để giữ dòng "LỚP …" phía trên tiêu đề).
    const end = next < 0 ? sheet.rows.length : next;
    const rows = sheet.rows.slice(from, end);
    const merges = sheet.merges.filter((m) => m.r1 >= from && m.r2 < end).map((m) => ({ ...m, r1: m.r1 - from, r2: m.r2 - from }));
    const table = detectTable({ ...sheet, rows, merges }, rows.length, true);
    if (table) out.push({ table, from, rows, students: table.students });
    if (next < 0) break;
    const last = table?.students.at(-1);
    from = last ? from + last.row + 1 : next;
    if (from > next) from = next;
  }
  return out;
}

/** Đọc mọi học sinh trong tệp Excel, kèm lớp của từng em. */
export function readRoster(bytes: Uint8Array): RosterRow[] {
  const wb = readXlsx(bytes);
  const out: RosterRow[] = [];
  for (const sheet of wb.sheets) {
    if (sheet.hidden || /^huong dan/.test(normLabel(sheet.name))) continue;
    let above = '';
    for (const t of tablesOf(sheet)) {
      // Bảng in lại dòng tiêu đề ở mỗi trang giấy, không ghi lại tên lớp: vẫn là lớp của bảng trước.
      const label = classOfTable(t.rows, t.table.headerStart, sheet.name) || above;
      above = label;
      const cc = t.table.col.class;
      for (const s of t.students) {
        const line = t.from + s.row;
        const merged = cc !== undefined && !s.className ? sheet.merges.find((m) => line >= m.r1 && line <= m.r2 && cc >= m.c1 && cc <= m.c2) : undefined;
        const own = s.className || (merged ? cellText(sheet.rows[merged.r1]?.[merged.c1] ?? null).trim() : '');
        out.push({ key: `${sheet.name}:${line + 1}`, sheet: sheet.name, line: line + 1, code: s.code, name: s.name, className: (own || label).replace(/^\s*l[ớơo]p\s+/i, '').trim() });
      }
    }
  }
  if (!out.length) throw new Error('Không thấy học sinh nào trong tệp. Tệp cần có dòng tiêu đề với cột “Họ và tên” (hoặc “Họ đệm” và “Tên”); thầy/cô có thể dùng tệp mẫu.');
  return out;
}

/* ---------------- so với học sinh đang có ---------------- */

/**
 * new: chưa có → tạo · same: đã có trong lớp · code: đã có, thêm / đổi mã học sinh · elsewhere: đang ở lớp khác ·
 * unsure: có thể trùng một em đã có, để thầy cô quyết · twice: đã có ở dòng phía trên trong tệp.
 */
export type RosterState = 'new' | 'same' | 'code' | 'elsewhere' | 'unsure' | 'twice';

export interface RosterItem extends RosterRow {
  state: RosterState;
  /** Em đã có trong hệ thống. */
  student?: MatchStudent & { classId?: string };
  /** Em cùng họ tên ở lớp khác (chỉ để nhắc). */
  namesake?: MatchStudent & { classId?: string };
}

export interface RosterGroup {
  /** Khoá nhóm (classKey; '' = tệp không ghi lớp). */
  id: string;
  className: string;
  /** Lớp đang có ứng với nhóm. */
  classId?: string;
  rows: RosterItem[];
}

export interface RosterStudent extends MatchStudent { classId?: string }

/** Gom học sinh trong tệp theo lớp và cho biết em nào đã có. `target`: nhóm → lớp thầy cô tự chọn. */
export function planRoster(rows: RosterRow[], classes: { id: string; name: string }[], students: RosterStudent[], target: Record<string, string | undefined> = {}): RosterGroup[] {
  const groups = new Map<string, RosterGroup>();
  for (const r of rows) {
    const id = classKey(r.className);
    let g = groups.get(id);
    if (!g) {
      const classId = target[id] ?? classes.find((c) => id && classKey(c.name) === id)?.id;
      g = { id, className: r.className, ...(classId && classes.some((c) => c.id === classId) ? { classId } : {}), rows: [] };
      groups.set(id, g);
    }
    g.rows.push({ ...r, state: 'new' });
  }
  const byCode = new Map<string, RosterStudent>();
  for (const s of students) if (normCode(s.externalCode)) byCode.set(normCode(s.externalCode), s);
  const codesSeen = new Set<string>();
  for (const g of groups.values()) {
    const here = g.classId ? students.filter((s) => s.classId === g.classId) : [];
    const matches = matchRows(g.rows.map((r, i) => ({ row: i, code: r.code, name: r.name })), here);
    const names = new Map<string, RosterItem>();
    g.rows.forEach((r, i) => {
      const m = matches[i]!;
      const code = normCode(r.code);
      const twin = names.get(normName(r.name));
      if (code && codesSeen.has(code)) { r.state = 'twice'; return; }
      if (code) codesSeen.add(code);
      const other = code ? byCode.get(code) : undefined;
      if (other && other.classId !== g.classId) { r.state = 'elsewhere'; r.student = other; return; }
      if (m.studentId) {
        r.student = here.find((s) => s.id === m.studentId)!;
        // Khớp theo tên nhưng hai mã khác nhau: có thể là hai em trùng tên.
        r.state = !code || normCode(r.student.externalCode) === code ? 'same' : r.student.externalCode ? 'unsure' : 'code';
      } else if (m.status === 'ambiguous') {
        r.state = 'unsure';
        const c = here.find((s) => s.id === m.candidates[0]);
        if (c) r.student = c;
      } else if (twin && !(code && twin.code)) r.state = 'unsure';
      else {
        const same = students.filter((s) => s.classId !== g.classId && normName(s.name) === normName(r.name));
        // Em cùng họ tên đang chưa có lớp: nhiều khả năng là em cũ quay lại, đừng tạo thêm tài khoản.
        const free = same.find((s) => !s.classId);
        if (free) { r.state = 'elsewhere'; r.student = free; } else if (same[0]) r.namesake = same[0];
      }
      if (!twin) names.set(normName(r.name), r);
    });
  }
  return [...groups.values()];
}

/* ---------------- giáo viên ---------------- */

export interface TeacherRow {
  key: string;
  line: number;
  name: string;
  username: string;
  className: string;
}

export function readTeachers(bytes: Uint8Array): TeacherRow[] {
  const wb = readXlsx(bytes);
  for (const sheet of wb.sheets) {
    if (sheet.hidden || /^huong dan/.test(normLabel(sheet.name))) continue;
    const t = detectTable(sheet, 60, true);
    if (!t?.students.length) continue;
    const at = (re: RegExp) => t.columns.find((c) => re.test(normLabel(c.label)))?.index;
    const user = at(/^(ten dang nhap|tai khoan|user ?name)/);
    const cls = at(/chu nhiem/) ?? t.col.class;
    const cell = (r: number, c: number | undefined) => (c === undefined ? '' : cellText(sheet.rows[r]?.[c] ?? null).trim());
    return t.students.map((s) => ({ key: `${sheet.name}:${s.row + 1}`, line: s.row + 1, name: s.name, username: cell(s.row, user).toLowerCase().replace(/\s+/g, ''), className: cell(s.row, cls).replace(/^\s*l[ớơo]p\s+/i, '') }));
  }
  throw new Error('Không thấy giáo viên nào trong tệp. Tệp cần có dòng tiêu đề với cột “Họ và tên”; thầy/cô có thể dùng tệp mẫu.');
}

/** unsure: cùng họ tên với một thầy cô đã có nhưng ghi tên đăng nhập khác — thầy cô quản trị quyết. */
export type TeacherState = 'new' | 'same' | 'unsure' | 'taken' | 'twice';
export interface TeacherItem extends TeacherRow {
  state: TeacherState;
  /** Lớp chủ nhiệm: gán được, lớp đã có chủ nhiệm, lớp chưa có (tạo mới), tên lớp không hiểu. */
  homeroom?: { kind: 'assign' | 'has' | 'create' | 'bad'; classId?: string; name: string; grade?: Grade };
}

export function planTeachers(rows: TeacherRow[], teachers: { name: string; username?: string }[], usernames: Iterable<string>, classes: { id: string; name: string; teacherId?: string }[]): TeacherItem[] {
  const taken = new Set([...usernames].map((u) => u.toLowerCase()));
  const names = new Set(teachers.map((t) => normName(t.name)));
  const own = new Map(teachers.filter((t) => t.username).map((t) => [t.username!.toLowerCase(), normName(t.name)]));
  const inFile = new Set<string>();
  const claimed = new Set<string>();
  return rows.map((r) => {
    const n = normName(r.name);
    const state: TeacherState = (r.username ? own.get(r.username) === n : names.has(n)) ? 'same' : r.username && taken.has(r.username) ? 'taken' : inFile.has(r.username || n) ? 'twice' : names.has(n) ? 'unsure' : 'new';
    inFile.add(r.username || n);
    const key = classKey(r.className);
    const c = key ? classes.find((x) => classKey(x.name) === key) : undefined;
    const grade = gradeOfClassName(r.className);
    const free = !claimed.has(key);
    if (key && state === 'new') claimed.add(key);
    const homeroom: TeacherItem['homeroom'] = !key || (state !== 'new' && state !== 'unsure') ? undefined
      : c ? { kind: c.teacherId || !free ? 'has' : 'assign', classId: c.id, name: c.name }
        : !free ? { kind: 'has', name: r.className } : grade ? { kind: 'create', name: tidy(r.className), grade } : { kind: 'bad', name: r.className };
    return { ...r, state, ...(homeroom ? { homeroom } : {}) };
  });
}

/* ---------------- tệp mẫu và danh sách tải về ---------------- */

const PUPIL_HEAD = ['STT', 'Họ và tên', 'Lớp', 'Mã học sinh'];
const TEACHER_HEAD = ['STT', 'Họ và tên', 'Tên đăng nhập', 'Lớp chủ nhiệm'];

/** Tệp mẫu danh sách học sinh. `className`: chỉ cho một lớp (điền sẵn cột Lớp). */
export function studentTemplateXlsx(className?: string): Uint8Array {
  const blank: XCell[][] = Array.from({ length: className ? 45 : 60 }, (_, i) => [i + 1, null, className ?? null, null]);
  return writeXlsx([
    { name: className ? `Lớp ${className}` : 'Học sinh', rows: [PUPIL_HEAD, ...blank], header: 0, textCols: [2, 3], widths: [6, 32, 10, 20] },
    guide([
      ['Họ và tên', 'Bắt buộc. Có thể tách thành hai cột “Họ đệm” và “Tên”.'],
      ['Lớp', 'Ví dụ 5A1. Nhiều lớp ghi chung một trang, hoặc mỗi lớp một trang tính đặt tên theo lớp.'],
      ['Mã học sinh', 'Không bắt buộc. Có mã thì lần sau app nhận ra em dù tên có sửa.'],
      ['Mật khẩu', 'App tự tạo tên đăng nhập và mật khẩu, hiện một lần để in phiếu.'],
      ['Ví dụ', '1 | Nguyễn Minh An | 5A1 | 7900123456'],
    ]),
  ]);
}

export function teacherTemplateXlsx(): Uint8Array {
  return writeXlsx([
    { name: 'Giáo viên', rows: [TEACHER_HEAD, ...Array.from({ length: 40 }, (_, i): XCell[] => [i + 1, null, null, null])], header: 0, textCols: [2, 3], widths: [6, 32, 22, 16] },
    guide([
      ['Họ và tên', 'Bắt buộc.'],
      ['Tên đăng nhập', 'Không bắt buộc. Để trống thì app tự đặt từ tên, ví dụ Nguyễn Thị Thu thành thunt.'],
      ['Lớp chủ nhiệm', 'Không bắt buộc. Lớp chưa có trong app thì được tạo mới; lớp đã có chủ nhiệm thì giữ nguyên.'],
      ['Mật khẩu', 'App tự tạo mật khẩu tạm, hiện một lần để in phiếu. Thầy cô đổi mật khẩu ở lần đăng nhập đầu.'],
      ['Ví dụ', '1 | Nguyễn Thị Thu |  | 5A1'],
    ]),
  ]);
}

function guide(rows: [string, string][]): XSheetSpec {
  return { name: 'Hướng dẫn', rows: [['Cột', 'Cách ghi'], ...rows], header: 0, widths: [18, 90] };
}

/** Danh sách học sinh toàn trường; cùng cột với tệp mẫu nên sửa rồi nhập lại được. */
export function studentListXlsx(classes: { name: string; students: MatchStudent[] }[]): Uint8Array {
  let n = 0;
  const rows = classes.flatMap((c) => sortByVnName(c.students, 'ten').map((s): XCell[] => [++n, s.name, c.name, s.externalCode ?? '', s.username ?? '']));
  return writeXlsx([{ name: 'Học sinh', rows: [[...PUPIL_HEAD, 'Tên đăng nhập'], ...rows], header: 0, textCols: [2, 3, 4], widths: [6, 32, 10, 20, 22] }]);
}

export function teacherListXlsx(list: { name: string; username?: string; homeroom: string[]; coTeach: string[] }[]): Uint8Array {
  return writeXlsx([{
    name: 'Giáo viên',
    rows: [[...TEACHER_HEAD, 'Lớp cùng dạy'], ...sortByVnName(list, 'ten').map((t, i): XCell[] => [i + 1, t.name, t.username ?? '', t.homeroom.join(', '), t.coTeach.join(', ')])],
    header: 0, textCols: [2, 3, 4], widths: [6, 32, 22, 16, 24],
  }]);
}
