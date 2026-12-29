/** Tài khoản hàng loạt: tách danh sách "Họ tên", sinh tên đăng nhập (an4a1) + mật khẩu (thuần, có kiểm thử). */
import { foldVietnamese } from '../text';
import { secureRandom, type Rand } from './codes';

/** Bỏ dấu, chỉ giữ a–z0–9. */
export function slugAscii(s: string): string {
  return foldVietnamese(s).replace(/[^a-z0-9]/g, '');
}

/** Tên gọi (từ cuối) không dấu: "Nguyễn Thị Ngọc Ánh" → "anh". */
export function givenNameSlug(fullName: string): string {
  const words = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  for (let i = words.length - 1; i >= 0; i--) {
    const s = slugAscii(words[i]);
    if (s) return s.slice(0, 12);
  }
  return 'hs';
}

const HEADER = /^(stt|tt|họ\s*(và\s*)?tên(\s*học\s*sinh)?|ho\s*(va\s*)?ten(\s*hoc\s*sinh)?|họ\s*(và\s*tên\s*)?(đệm|lót)|ho\s*(va\s*ten\s*)?(dem|lot)|họ|ho|tên(\s*học\s*sinh)?|ten(\s*hoc\s*sinh)?|name)$/i;
const FULL = /^(họ\s*(và\s*)?tên(\s*học\s*sinh)?|ho\s*(va\s*)?ten(\s*hoc\s*sinh)?|tên\s*học\s*sinh|ten\s*hoc\s*sinh|name)$/i;
const FAMILY = /^(họ\s*(và\s*tên\s*)?(đệm|lót)|ho\s*(va\s*ten\s*)?(dem|lot)|họ|ho)$/i;
const GIVEN = /^(tên|ten)$/i;
const wordy = (c: string): boolean => /\p{L}/u.test(c) && !/\d/.test(c);
const oneWord = (c: string): boolean => wordy(c) && !/\s/.test(c);

/**
 * Các cột chứa tên: theo dòng tiêu đề nếu có; không thì cột chữ đầu tiên, và cột ngay sau nếu cột đó là TÊN GỌI
 * (Excel tách "Họ đệm" | "Tên"). Cột Giới tính (chỉ có Nam / Nữ) đứng sau họ tên đầy đủ thì không phải tên gọi.
 */
function nameColumns(rows: string[][]): number[] {
  for (const r of rows.slice(0, 10)) {
    const full = r.findIndex((c) => FULL.test(c));
    if (full >= 0) return [full];
    const f = r.findIndex((c) => FAMILY.test(c));
    const g = r.findIndex((c) => GIVEN.test(c));
    if (f >= 0 && g >= 0) return [f, g];
    if (g >= 0) return [g];
  }
  const body = rows.filter((r) => r.length > 1);
  if (!body.length) return [0];
  const width = Math.max(...body.map((r) => r.length));
  const share = (i: number, ok: (c: string) => boolean): number => body.filter((r) => ok(r[i] ?? '')).length / body.length;
  let a = 0;
  while (a < width && share(a, wordy) < 0.5) a++;
  if (a >= width) return [0];
  const b = a + 1;
  if (b < width && share(b, oneWord) > 0.8) {
    const sex = body.every((r) => /^(nam|nữ|nu)$/i.test(r[b] ?? ''));
    const long = body.filter((r) => (r[a] ?? '').split(/\s+/).length >= 3).length >= body.length / 2;
    if (!sex || (!long && !body.some((r) => /^(nữ|nu)$/i.test(r[b] ?? '')))) return [a, b];
  }
  return [a];
}

/** Dán từ Excel/Word: mỗi dòng một em; bỏ STT, mã, cột thừa (tab, ;), dòng tiêu đề, dòng trống; ghép "Họ đệm" + "Tên" nếu ở hai cột. */
export function parseNameList(text: string): string[] {
  const rows = (text ?? '').split(/\r?\n/).map((raw) => raw.split(/\t|;/).map((c) => c.trim())).filter((r) => r.some(Boolean));
  const cols = nameColumns(rows);
  const out: string[] = [];
  for (const r of rows) {
    if (r.some((c) => HEADER.test(c))) continue;
    // Dòng chỉ có tên, hoặc số thứ tự dính liền tên ("3) Lê Đức Anh"): tên nằm ở ô đầu dù các dòng khác xếp cột khác.
    const alone = r.length === 1 || (cols[0] !== 0 && /^\d+\s*[.)\-–]?\s*\p{L}/u.test(r[0]));
    let name = alone ? r[0] : cols.map((c) => r[c] ?? '').filter((c) => /\p{L}/u.test(c)).join(' ');
    name = name.replace(/^\d+\s*[.)\-–]\s*/, '').replace(/^\d+\s+(?=\p{L})/u, '').replace(/\s+/g, ' ').trim();
    if (!/\p{L}/u.test(name)) continue;
    out.push(name.normalize('NFC'));
  }
  return out;
}

/** 6 chữ số, không bắt đầu bằng 0, không quá dễ (không 6 số giống nhau / tăng dần). */
export function generatePassword(rand: Rand = secureRandom): string {
  for (let tries = 0; ; tries++) {
    if (tries > 20) rand = secureRandom; // nguồn ngẫu nhiên tiêm vào bị kẹt (hằng số) → dùng crypto
    let s = String(1 + Math.floor(rand() * 9));
    for (let i = 0; i < 5; i++) s += String(Math.floor(rand() * 10) % 10);
    if (/^(\d)\1{5}$/.test(s) || '0123456789'.includes(s) || s === '123456') continue;
    return s;
  }
}

/** Mật khẩu tạm cho GV / phụ huynh / quản trị: 10 kí tự chữ thường + số, bỏ kí tự dễ nhầm (0 o 1 l i). HS vẫn dùng 6 số cho dễ gõ. */
export function generateTempPassword(rand: Rand = secureRandom): string {
  const ABC = 'abcdefghjkmnpqrstuvwxyz';
  const NUM = '23456789';
  let s = '';
  for (let i = 0; i < 10; i++) { const set = i % 5 === 4 ? NUM : ABC + NUM; s += set[Math.floor(rand() * set.length) % set.length]; }
  return /[a-z]/.test(s) ? s : generateTempPassword(secureRandom);
}

export interface NewAccount {
  name: string;
  username: string;
  password: string;
}

/**
 * Tên đăng nhập = tên gọi + tên lớp + số thứ tự trong lớp: "an4a1". Số bắt đầu từ `startIndex` (số HS hiện có + 1);
 * trùng với tài khoản đã có (cả trường) → tăng số tới khi không trùng.
 */
export function generateStudentAccounts(names: string[], className: string, existing: Iterable<string>, startIndex = 1, rand: Rand = secureRandom): NewAccount[] {
  const taken = new Set([...existing].map((u) => u.toLowerCase()));
  const cls = slugAscii(className) || 'lop';
  const out: NewAccount[] = [];
  let n = Math.max(1, startIndex);
  for (const name of names) {
    const base = givenNameSlug(name) + cls;
    let u = `${base}${n}`;
    let k = n;
    while (taken.has(u)) u = `${base}${++k}`;
    taken.add(u);
    out.push({ name, username: u, password: generatePassword(rand) });
    n++;
  }
  return out;
}

/** GV: "Nguyễn Thị Thu" → "thunt" (tên gọi + chữ đầu họ, đệm); trùng → thêm số. */
export function teacherUsername(fullName: string, existing: Iterable<string>): string {
  const taken = new Set([...existing].map((u) => u.toLowerCase()));
  const words = (fullName ?? '').trim().split(/\s+/).map(slugAscii).filter(Boolean);
  const base = words.length ? words[words.length - 1] + words.slice(0, -1).map((w) => w[0]).join('') : 'gv';
  let u = base;
  for (let i = 2; taken.has(u); i++) u = `${base}${i}`;
  return u;
}
