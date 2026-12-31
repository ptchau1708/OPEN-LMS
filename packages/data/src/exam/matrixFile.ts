/**
 * Ma trận đề / bản đặc tả trong tệp (Word, Excel, PDF, ảnh AI chép) → ma trận của app — docs/DE_TU_TEP.md. THUẦN.
 *
 * Nhận các mẫu trường hay dùng:
 *  - cột Mức 1 / 2 / 3 (hoặc Nhận biết / Thông hiểu – Kết nối / Vận dụng), dưới mỗi mức có TN / TL;
 *    hoặc TN / TL ở trên, mức ở dưới; mức 4 (Vận dụng cao) gộp vào mức 3;
 *  - mỗi mạch một hàng, hoặc ba hàng Số câu / Câu số / Số điểm;
 *  - ô ghi "2TN", "1 TL (C9)", "C1, C2", "2 (1đ)", "2 câu 1 điểm";
 *  - bản đặc tả có cột Yêu cầu cần đạt: kĩ năng của từng hàng lấy theo yêu cầu cần đạt;
 *  - bảng ghi mức theo hàng (cột Mức độ, cột Hình thức, cột Số câu, Số điểm).
 */
import {
  EXAM_LEVELS, SKILL_BY_CODE, SUBJECTS, TT27_TERM_LABEL, cellKey, skillsFor, type ExamLevel, type ExamMatrix, type ExamQType, type Grade, type MatrixCell, type MatrixRow, type Skill, type SubjectId, type Tt27TermId,
} from '@openedu/contracts';
import { rowTexts, type DocGrid, type FileDoc } from '../import/docBlocks';
import { detectDocMeta } from '../import/meta';
import { foldVietnamese } from '../text';
import { defaultRows, matrixTotals } from './matrix';

const fold = (s: string): string => foldVietnamese(s).replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const num = (s: string): number => Number(s.replace(',', '.'));
const quarter = (v: number): boolean => Math.abs(v * 4 - Math.round(v * 4)) < 1e-6;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const vn = (v: number): string => String(r2(v)).replace('.', ',');

/* ---------------- phần đầu đề ---------------- */
export interface ExamFileMeta { subject?: SubjectId; grade?: Grade; termId?: Tt27TermId; durationMin?: number }

/** "cuối học kì I", "GK1", "cuối năm" → kì; "Thời gian: 40 phút" → thời gian; môn, lớp như khi nhập câu hỏi. */
export function detectExamMeta(lines: string[]): ExamFileMeta {
  const head = lines.map((l) => l.trim()).filter(Boolean).slice(0, 25);
  const m = detectDocMeta(head);
  const out: ExamFileMeta = { ...(m.subject ? { subject: m.subject } : {}), ...(m.grade ? { grade: m.grade } : {}) };
  for (const l of head) {
    const f = fold(l);
    if (!out.termId) {
      const k = f.match(/(giua|cuoi)\s*(?:hoc\s*)?(?:ki|ky|hk)\s*(ii|i|2|1)(?![a-z0-9])/) ?? f.match(/\b(g|c)(?:h?k)\s*(ii|i|2|1)(?![a-z0-9])/);
      if (k) { const two = k[2] === 'ii' || k[2] === '2'; const mid = k[1]![0] === 'g'; out.termId = mid ? (two ? 'GK2' : 'GK1') : two ? 'CN' : 'CK1'; } else if (/cuoi nam(?! hoc \d)/.test(f)) out.termId = 'CN';
    }
    const t = out.durationMin ? null : f.match(/(?:thoi gian|tg)[^\d]{0,40}(\d{2,3})\s*(?:phut|p\b|')/) ?? f.match(/\((\d{2,3})\s*phut\)/) ?? f.match(/kiem tra\s+(\d{2,3})\s*phut/);
    if (t && Number(t[1]) >= 10 && Number(t[1]) <= 180) out.durationMin = Number(t[1]);
  }
  return out;
}

/* ---------------- đọc tiêu đề cột ---------------- */
type Metric = 'count' | 'points' | 'refs';
interface Col { role: 'value' | 'total' | 'topic' | 'content' | 'desc' | 'metric' | 'level' | 'type' | 'other'; level?: ExamLevel; type?: ExamQType; metric?: Metric; four?: boolean }

function levelOf(f: string): { level: ExamLevel; four?: boolean } | null {
  const n = f.match(/\bmuc\s*(?:do\s*)?(1|2|3|4|iv|iii|ii|i)\b/) ?? f.match(/\bm([1-4])\b/);
  if (n) { const v = ({ i: 1, ii: 2, iii: 3, iv: 4 } as Record<string, number>)[n[1]!] ?? Number(n[1]); return v === 4 ? { level: 3, four: true } : { level: v as ExamLevel }; }
  if (/van dung cao|\bvdc\b/.test(f)) return { level: 3, four: true };
  if (/van dung|\bvd\b/.test(f)) return { level: 3 };
  if (/thong hieu|ket noi|^hieu$|\bth\b/.test(f)) return { level: 2 };
  if (/nhan biet|^biet$|\bnb\b/.test(f)) return { level: 1 };
  return null;
}
function typeOf(f: string): ExamQType | null {
  const tn = /\btnkq\b|\btn\b|trac nghiem|khach quan|lua chon|dung\s*[-/,]?\s*sai|noi cot|ghep noi/.test(f);
  const tl = /\btl\b|tu luan|tra loi ngan|dien khuyet/.test(f);
  return tn === tl ? null : tn ? 'tn' : 'tl';
}
/** "Số câu", "Câu số", "Số điểm"… (nhãn hàng hoặc nhãn cột). */
function metricOf(f: string): Metric | null {
  const s = f.replace(/[():.]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > 34) return null;
  if (/^(?:cau so|cau thu|vi tri cau|so thu tu cau|thu tu cau)/.test(s)) return 'refs';
  if (/^(?:tong )?(?:so cau|sc)\b/.test(s)) return 'count';
  if (/^(?:tong )?(?:so diem|diem|sd)\b/.test(s)) return 'points';
  return null;
}
const isTotal = (f: string): boolean => /(?:^|[^a-z])(?:tong|cong|ti le|ty le)(?![a-z])/.test(f) || /%/.test(f);
const headerToken = (t: string): boolean => {
  const f = fold(t);
  return !!f && f.length <= 60 && (!!levelOf(f) || !!typeOf(f) || !!metricOf(f) || isTotal(f) || /^(?:t ?t|stt)$/.test(f) || /mach|chu de|chuong|noi dung|don vi|yeu cau|muc do|hinh thuc|linh vuc|kien thuc|ki nang|ky nang/.test(f));
};
/** Ô số liệu: "2", "(1)", "2 TN (C1, C2)", "1 câu". */
const bareNumber = (t: string): boolean => /^\(?\d+(?:[.,]\d+)?\)?\s*(?:$|\(|tn|tl|câu|đ)/i.test(t.trim());

/** Các hàng tiêu đề của bảng: [từ, đến). null = bảng này không phải ma trận. */
function headerRange(g: DocGrid): [number, number] | null {
  let from = -1;
  let to = -1;
  for (let r = 0; r < g.cells.length; r++) {
    const t = rowTexts(g.cells[r]!).filter(Boolean);
    const hits = t.filter(headerToken).length;
    const head = hits >= 2 && hits >= t.length / 2 && !t.some(bareNumber);
    if (from < 0) { if (head) { from = r; to = r + 1; } else if (r > 12) return null; continue; }
    // hàng số thứ tự cột (1) (2) (3)…
    if (r === to && t.length >= 3 && t.every((x, i) => new RegExp(`^\\(?${i + 1}\\)?$`).test(x.trim()))) { to = r + 1; continue; }
    if (r !== to) break;
    if (!head) {
      // hàng dưới của ô tiêu đề gộp dọc
      const above = new Set(g.cells[r - 1]!.map((c) => c.id));
      if (g.cells[r]!.some((c) => c.text && above.has(c.id)) && hits >= 1 && !t.some(bareNumber)) { to = r + 1; continue; }
      break;
    }
    // hàng dữ liệu kiểu "Nhận biết | TN" (mức ghi theo hàng) không phải tiêu đề
    if (t.length <= 3 && !g.cells[r]!.some((c, i) => c.id === g.cells[r - 1]![i]?.id)) break;
    to = r + 1;
  }
  return from < 0 ? null : [from, to];
}

function columns(g: DocGrid, [h0, h1]: [number, number]): Col[] {
  const w = g.cells[0]!.length;
  const body = g.cells.slice(h1);
  const cols: Col[] = [];
  for (let c = 0; c < w; c++) {
    const stack = [...new Map(g.cells.slice(h0, h1).map((r) => [r[c]!.id, r[c]!.text])).values()].filter(Boolean).map(fold);
    const all = stack.join(' | ');
    const cells = body.map((r) => fold(r[c]!.text)).filter(Boolean);
    const share = (f: (t: string) => unknown): number => (cells.length ? cells.filter(f).length / cells.length : 0);
    const own = [...stack].reverse();
    const lv = own.map(levelOf).find(Boolean) ?? null;
    const type = own.map(typeOf).find(Boolean) ?? undefined;
    const metric = own.map(metricOf).find(Boolean) ?? undefined;
    const numbers = share((t) => /\d/.test(t) && t.length <= 40);
    const named = /mach|chu de|chuong|noi dung|don vi|yeu cau|linh vuc|kien thuc|ki nang|ky nang/.test(all) && !/muc do(?! danh gia| kien thuc)|hinh thuc/.test(all);
    if (share((t) => t.split('\n').every((x) => metricOf(x))) >= 0.5) cols.push({ role: 'metric' });
    else if (stack.some((s) => isTotal(s)) && !lv) cols.push({ role: 'total', ...(metric ? { metric } : {}) });
    else if (stack.some((s) => /^tong/.test(s))) cols.push({ role: 'total', ...(metric ? { metric } : {}) });
    else if (lv && !/yeu cau|noi dung|chu de/.test(own[0] ?? '') && share((t) => t.length > 60) < 0.4) cols.push({ role: 'value', level: lv.level, ...(lv.four ? { four: true } : {}), ...(type ? { type } : {}), ...(metric ? { metric } : {}) });
    else if (!named && share((t) => t.length < 40 && levelOf(t)) >= 0.5) cols.push({ role: 'level' });
    else if (!named && share((t) => t.length < 40 && typeOf(t)) >= 0.5) cols.push({ role: 'type' });
    else if ((type || metric) && numbers >= 0.3) cols.push({ role: 'value', ...(type ? { type } : {}), ...(metric ? { metric } : {}) });
    else if (/yeu cau|yccd|dac ta|bieu hien|muc do danh gia|muc do kien thuc/.test(all)) cols.push({ role: 'desc' });
    else if (/noi dung|don vi|bai hoc/.test(all)) cols.push({ role: 'content' });
    else if (/mach|chu de|chuong|linh vuc|kien thuc|ki nang|ky nang|phan mon/.test(all)) cols.push({ role: 'topic' });
    else cols.push({ role: 'other' });
  }
  if (!cols.some((c) => c.role === 'topic')) { const i = cols.findIndex((c) => c.role === 'content'); if (i >= 0) cols[i] = { role: 'topic' }; }
  return cols;
}

/* ---------------- đọc một ô ---------------- */
interface Val { n?: number; pts?: number; type?: ExamQType; /** Điểm ghi ngay trong ô cùng số câu: chưa rõ là điểm cả ô hay mỗi câu. */ inline?: boolean }

/** "1,2", "C1; C3", "1 - 4", "9a, 9b" → số câu. */
function countRefs(s: string): number {
  const seen = new Set<string>();
  for (const m of fold(s).replace(/cau|bai|c(?=\s*\d)/g, ' ').matchAll(/(\d+)\s*(?:-|den|→)\s*(\d+)|(\d+[a-z]?)/g)) {
    if (m[3]) seen.add(m[3].replace(/[a-z]$/, ''));
    else for (let i = Number(m[1]); i <= Math.min(Number(m[2]), Number(m[1]) + 40); i++) seen.add(String(i));
  }
  return seen.size;
}
function oneValue(seg: string, metric?: Metric): Val {
  let f = fold(seg);
  if (metric === 'points') { const m = f.match(/\d+(?:[.,]\d+)?/); return m ? { pts: num(m[0]) } : {}; }
  if (metric === 'refs') { const n = countRefs(f); return n ? { n } : {}; }
  const p = f.match(/(\d+(?:[.,]\d+)?)\s*(?:diem|d)(?![a-z])/);
  const pts = p ? num(p[1]!) : undefined;
  if (p) f = f.replace(p[0], ' ');
  const refs = f.match(/(?:cau|c)\s*\.?\s*(?:so\s*)?\d+[a-z]?(?:\s*(?:[,;&+]|va|-)\s*(?:cau\s*|c\s*)?\d+[a-z]?)*/);
  const refN = refs ? countRefs(refs[0]) : 0;
  if (refs) f = f.replace(refs[0], ' ');
  const half = f.match(/(\d+)\s*\/\s*(\d+)/);
  const m = half ? null : f.match(/\d+(?:[.,]\d+)?/);
  let n = half ? Math.max(1, Math.round(Number(half[1]) / Number(half[2]))) : m ? num(m[0]) : undefined;
  if (n !== undefined && !Number.isInteger(n)) return pts === undefined && !metric ? { pts: n } : { n: Math.ceil(n), ...(pts !== undefined ? { pts, inline: true } : {}) };
  if (n === undefined && refN) n = refN;
  return { ...(n !== undefined ? { n } : {}), ...(pts !== undefined ? { pts, ...(n !== undefined ? { inline: true } : {}) } : {}) };
}
function readValue(text: string, metric?: Metric): Val[] {
  const t = text.trim();
  if (!t || /^[-–—/x.…\s]+$/i.test(t)) return [];
  const f = fold(t.replace(/\n/g, ' ; '));
  // "2TN 1TL", "TN: 2; TL: 1"
  const marks = [...f.matchAll(/(\d+)\s*(?:cau\s*)?(tnkq|tn|tl)(?![a-z])|(tnkq|tn|tl)\s*[:-]?\s*(\d+)(?![.,]\d)/g)];
  if (marks.length && metric !== 'points' && metric !== 'refs') {
    return marks.map((m, i) => {
      const seg = f.slice(m.index! + m[0].length, marks[i + 1]?.index ?? f.length);
      const p = seg.match(/(\d+(?:[.,]\d+)?)\s*(?:diem|d)(?![a-z])/);
      return { n: Number(m[1] ?? m[4]), type: (m[2] ?? m[3])!.startsWith('tn') ? 'tn' as const : 'tl' as const, ...(p ? { pts: num(p[1]!), inline: true } : {}) };
    });
  }
  const v = oneValue(t.replace(/\n/g, ' '), metric);
  return v.n !== undefined || v.pts !== undefined ? [v] : [];
}

/* ---------------- gom theo mạch ---------------- */
interface Slot { n: number; pts?: number; inline?: boolean }
interface Raw { topic: string; content: string; desc: string[]; cells: Map<string, Slot> }
const slotKey = (l: ExamLevel, t: ExamQType): string => `${l}:${t}`;

interface Read { rows: Raw[]; levelPts: Map<string, number>; total?: number; four: boolean; noType: boolean; hasDesc: boolean; count: number }

function readGrid(g: DocGrid): Read | null {
  const hr = headerRange(g);
  if (!hr) return null;
  const cols = columns(g, hr);
  const values = cols.map((c, i) => [c, i] as const).filter(([c]) => c.role === 'value');
  const levelCol = cols.findIndex((c) => c.role === 'level');
  const typeCol = cols.findIndex((c) => c.role === 'type');
  if (!values.length || (!values.some(([c]) => c.level) && levelCol < 0)) return null;
  const at = (role: Col['role']): number[] => cols.map((c, i) => (c.role === role ? i : -1)).filter((i) => i >= 0);
  const [topicC, contentC, descC, metricC] = [at('topic'), at('content'), at('desc'), at('metric')];
  const out: Read = { rows: [], levelPts: new Map(), four: false, noType: false, hasDesc: false, count: 0 };
  const by = new Map<string, Raw>();
  let topic = '';
  let content = '';
  const pick = (row: DocGrid['cells'][number], idx: number[]): string => [...new Set(idx.map((i) => row[i]!.text.replace(/\n/g, ' ').trim()))].filter(Boolean).join(' – ');
  for (const row of g.cells.slice(hr[1])) {
    const t = pick(row, topicC);
    const c = pick(row, contentC);
    const firstTexts = rowTexts(row).filter(Boolean);
    const first = fold(firstTexts[0] ?? '');
    const total = isTotal(fold(t)) || isTotal(fold(c)) || /^(?:tong|cong|ti le|ty le)(?![a-z])/.test(first);
    // nhãn Số câu / Số điểm nằm ở cột riêng, hoặc ngay trong cột mạch
    let metrics: (Metric | null)[] = [null];
    const mt = metricC.length ? row[metricC[0]!]!.text : '';
    if (mt.trim()) metrics = mt.split('\n').map((x) => metricOf(fold(x))).filter((x) => x !== null);
    const inTopic = metricOf(fold(t)) ?? metricOf(fold(c));
    if (!mt.trim() && inTopic) metrics = [inTopic];
    if (!metrics.length) metrics = [null];
    if (!total) {
      if (t && !metricOf(fold(t))) { if (t !== topic) content = ''; topic = t; }
      if (c && !metricOf(fold(c))) content = c;
    }
    if (total) {
      for (const [col, i] of values) {
        const mm = metrics[0] ?? col.metric ?? (/diem/.test(first) ? 'points' : null);
        if (mm !== 'points' || !col.level) continue;
        // ô gộp TN + TL của một mức chỉ tính một lần
        const same = values.filter(([c2, j]) => c2.level === col.level && row[j]!.id === row[i]!.id);
        if (same[0]![1] !== i) continue;
        const v = readValue(row[i]!.text, 'points')[0]?.pts;
        if (v) { const k = `${col.level}:${same.length > 1 || !col.type ? '*' : col.type}`; out.levelPts.set(k, (out.levelPts.get(k) ?? 0) + v); }
      }
      if (/diem/.test(first) || metrics[0] === 'points') {
        // cột tổng tách TN | TL (cộng lại), hoặc TN | TL | Tổng (lấy ô lớn nhất)
        const ids = new Set<number>();
        const v = cols.flatMap((col, i) => { const x = row[i]!; if (col.role !== 'total' || col.metric === 'count' || /%/.test(x.text) || ids.has(x.id)) return []; ids.add(x.id); const p = readValue(x.text, 'points')[0]?.pts; return p ? [p] : []; });
        const sum = v.reduce((a, b) => a + b, 0);
        const big = Math.max(0, ...v);
        const t10 = v.length > 1 && Math.abs(big * 2 - sum) < 0.01 ? big : sum;
        if (t10 > 0 && t10 <= 20) out.total = Math.max(out.total ?? 0, t10);
      }
      continue;
    }
    if (!topic && !content) continue;
    const key = `${fold(topic)}|${fold(content)}`;
    let raw = by.get(key);
    if (!raw) { raw = { topic, content, desc: [], cells: new Map() }; by.set(key, raw); out.rows.push(raw); }
    for (const i of descC) { const d = row[i]!.text.trim(); if (d && !raw.desc.includes(d)) { raw.desc.push(d); if (d.length > 25) out.hasDesc = true; } }
    const rowLevel = levelCol >= 0 ? levelOf(fold(row[levelCol]!.text)) : null;
    const rowType = typeCol >= 0 ? typeOf(fold(row[typeCol]!.text)) : null;
    if (rowLevel?.four) out.four = true;
    const seen = new Set<number>();
    for (const [col, i] of values) {
      const cell = row[i]!;
      if (!cell.text || seen.has(cell.id)) continue;
      seen.add(cell.id);
      const level = col.level ?? rowLevel?.level;
      if (!level) continue;
      const lines = metrics.length > 1 ? cell.text.split('\n') : [cell.text];
      metrics.forEach((metric, k) => {
        const text = metrics.length > 1 ? (lines.length === metrics.length ? lines[k]! : k === 0 ? cell.text : '') : cell.text;
        for (const v of readValue(text, metric ?? col.metric)) {
          const type = v.type ?? col.type ?? rowType ?? null;
          if (!type) out.noType = true;
          if (col.four) out.four = true;
          const sk = slotKey(level, type ?? 'tn');
          const cur = raw!.cells.get(sk) ?? { n: 0 };
          // hàng "Câu số" chỉ bổ sung khi chưa có số câu
          const isRef = (metric ?? col.metric) === 'refs';
          const n = v.n === undefined ? cur.n : isRef ? cur.n || v.n : (col.four || rowLevel?.four ? cur.n : 0) + v.n;
          raw!.cells.set(sk, { n: isRef || v.n === undefined ? n : Math.max(n, 0), ...(v.pts !== undefined ? { pts: (col.four ? cur.pts ?? 0 : 0) + v.pts, inline: !!v.inline } : cur.pts !== undefined ? { pts: cur.pts, inline: !!cur.inline } : {}) });
        }
      });
    }
  }
  out.rows = out.rows.filter((r) => [...r.cells.values()].some((s) => s.n > 0));
  out.count = out.rows.reduce((a, r) => a + [...r.cells.values()].reduce((x, s) => x + s.n, 0), 0);
  return out.count ? out : null;
}

/* ---------------- kĩ năng của từng hàng ---------------- */
const STOP = new Set('duoc cac mot va cua trong voi hoac de theo co la o tu ve khi do nay truong hop don gian thuc hien nhan biet van dung su nhung cho den qua bang viec giai quyet van de gan lien quan bai toan thong thong hieu so'.split(' '));
const words = (s: string): string[] => fold(s).replace(/[^a-z0-9²³]+/g, ' ').split(' ').filter((w) => w && !STOP.has(w));
const bag = new Map<string, Set<string>>();
const skillBag = (s: string): Set<string> => { let b = bag.get(s); if (!b) bag.set(s, b = new Set(words(s))); return b; };
const common = (a: Set<string>, b: Set<string>): number => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };

/** Tên mạch viết gọn / viết kiểu cũ → mã nội dung của môn Toán. */
const TOAN_TOPICS: [RegExp, string[]][] = [
  [/so hoc|so va (?:cac )?phep tinh|so va dai so/, ['STN', 'PT', 'TN', 'BT', 'GQ', 'PS', 'PSPT', 'STP', 'STPPT', 'TSPT']],
  [/so tu nhien/, ['STN', 'PT', 'TN']],
  [/(?:phep tinh|cong|tru|nhan|chia).*so thap phan/, ['STPPT']],
  [/so thap phan/, ['STP', 'STPPT']],
  [/(?:phep tinh|cong|tru|nhan|chia).*phan so/, ['PSPT', 'PS']],
  [/phan so|hon so/, ['PS', 'PSPT']],
  [/ti so|ty so|phan tram/, ['TSPT']],
  [/hinh hoc va do luong|yeu to hinh hoc|hinh hoc/, ['HH', 'DL']],
  [/dai luong|do luong|don vi do/, ['DL']],
  [/thong ke|xac suat|bieu do/, ['TK', 'XS']],
  [/giai toan|loi van/, ['GQ']],
];

export interface SkillMatch { skills: string[]; by: 'ma' | 'yccd' | 'ten' | 'mach' | 'none' }
/** Kĩ năng hợp với một hàng: mã ghi trong tệp → yêu cầu cần đạt → tên nội dung → tên mạch. */
export function matchRowSkills(row: { topic: string; content?: string; desc?: string[] }, subject: SubjectId, grade: Grade): SkillMatch {
  const pool: Skill[] = skillsFor(subject, grade);
  const codes = [...new Set([row.topic, row.content ?? '', ...(row.desc ?? [])].join(' ').match(/[A-Za-z]{1,6}[1-5]\.[A-Za-z0-9-]+\.[A-Za-z0-9-]+/g) ?? [])].map((c) => c.toUpperCase()).filter((c) => SKILL_BY_CODE[c]);
  if (codes.length) return { skills: codes, by: 'ma' };
  const hit = new Set<string>();
  for (const s of (row.desc ?? []).flatMap((d) => d.split(/\n|(?:^|\s)[-–•+*]\s+|;\s+|\.\s+(?=\p{Lu})/u)).map((x) => x.trim()).filter((x) => x.length >= 12)) {
    const b = new Set(words(s));
    if (b.size < 2) continue;
    let best: { c: string; v: number } | null = null;
    for (const k of pool) {
      const kb = skillBag(k.text);
      const n = common(b, kb);
      if (n < 2) continue;
      const v = (2 * n) / (b.size + kb.size) + (0.25 * n) / Math.min(b.size, kb.size);
      if (v >= 0.62 && (!best || v > best.v)) best = { c: k.code, v };
    }
    if (best) hit.add(best.c);
  }
  if (hit.size) return { skills: pool.filter((k) => hit.has(k.code)).map((k) => k.code), by: 'yccd' };
  const named = (label: string): string[] => {
    const got = new Set<string>();
    for (const ph of [label, ...label.split(/[,;+.]| – /)]) {
      const b = new Set(words(ph));
      if (b.size < 2) continue;
      for (const k of pool) { const sb = skillBag(k.short); const n = common(b, sb); if (n >= 2 && n / sb.size >= 0.66 && n / b.size >= 0.6) got.add(k.code); }
    }
    return pool.filter((k) => got.has(k.code)).map((k) => k.code);
  };
  const themed = (label: string): string[] => {
    const f = fold(label);
    if (!f) return [];
    const rows = defaultRows(subject, grade);
    const b = new Set(words(label));
    const same = rows.filter((r) => { const rb = skillBag(r.label); return fold(r.label) === f || (rb.size > 0 && common(b, rb) / Math.max(rb.size, b.size) >= 0.75); });
    if (same.length) return same.flatMap((r) => r.skills);
    if (subject === 'toan') {
      const got = new Set<string>();
      for (const ph of f.split(/[,;+]| va (?=so |phep |hinh |do |ti )/)) { const m = TOAN_TOPICS.find(([re]) => re.test(ph)); if (m) for (const t of m[1]) got.add(t); }
      const whole = TOAN_TOPICS.find(([re]) => re.test(f));
      if (!got.size && whole) whole[1].forEach((t) => got.add(t));
      if (got.size) return rows.filter((r) => got.has(r.id)).flatMap((r) => r.skills);
    }
    const kin = pool.filter((k) => { const sb = skillBag(k.topic); return sb.size > 0 && common(b, sb) / Math.max(sb.size, b.size) >= 0.7; });
    return kin.map((k) => k.code);
  };
  for (const label of [row.content ?? '', row.topic]) {
    if (!label.trim()) continue;
    const a = named(label);
    if (a.length) return { skills: a, by: 'ten' };
    const t = themed(label);
    if (t.length) return { skills: [...new Set(t)], by: 'mach' };
  }
  return { skills: [], by: 'none' };
}

/* ---------------- kết quả ---------------- */
export interface MatrixFileRow { id: string; label: string; topic: string; content: string; by: SkillMatch['by']; desc: string[] }
export interface MatrixFileResult {
  kind: 'ma-tran' | 'dac-ta';
  matrix: ExamMatrix;
  rows: MatrixFileRow[];
  notes: string[];
  /** Tệp có cả mạch (chủ đề) lẫn nội dung: gộp theo mạch được. */
  canGroup: boolean;
  detected: ExamFileMeta;
}
export interface MatrixFileOptions { subject: SubjectId; grade: Grade; termId?: Tt27TermId; durationMin?: number; groupBy?: 'content' | 'topic'; /** Giữ môn / lớp thầy/cô đã chọn, không theo tệp. */ force?: boolean }

export class MatrixFileError extends Error { readonly friendly = true }

const clean = (s: string): string => s.replace(/^\s*(?:\d{1,2}|[IVX]{1,4}|[A-Ha-h])\s*[.):]\s*/, '').replace(/\s+/g, ' ').replace(/[:;,.\s]+$/, '').trim();

/** Điểm mỗi câu cho các ô tệp không ghi điểm: theo tổng điểm từng mức, rồi theo tổng 10 điểm, rồi mức thường dùng. */
function fillPoints(rd: Read, notes: string[]): void {
  const slots = rd.rows.flatMap((r) => [...r.cells.entries()].map(([k, s]) => ({ level: Number(k[0]) as ExamLevel, type: k.slice(2) as ExamQType, s }))).filter((x) => x.s.n > 0);
  const target = rd.total ?? 10;
  // "2 (0,5đ)": điểm cả ô hay mỗi câu? Lấy cách cho tổng gần tổng điểm của tệp hơn.
  const inline = slots.filter((x) => x.s.inline && x.s.pts !== undefined && x.s.n > 1);
  if (inline.length) {
    const rest = slots.filter((x) => !inline.includes(x)).reduce((a, x) => a + (x.s.pts ?? 0), 0);
    const asAll = rest + inline.reduce((a, x) => a + x.s.pts!, 0);
    const asEach = rest + inline.reduce((a, x) => a + x.s.pts! * x.s.n, 0);
    if (Math.abs(asEach - target) < Math.abs(asAll - target)) inline.forEach((x) => { x.s.pts = x.s.pts! * x.s.n; });
  }
  const missing = slots.filter((x) => x.s.pts === undefined);
  if (!missing.length) return;
  const setEach = (list: typeof slots, each: number) => list.forEach((x) => { x.s.pts = each * x.s.n; });
  const count = (list: typeof slots) => list.reduce((a, x) => a + x.s.n, 0);
  let byLevel = 0;
  const split = (list: typeof slots, pts: number): boolean => {
    const tn = list.filter((x) => x.type === 'tn');
    const tl = list.filter((x) => x.type === 'tl');
    const [a, b] = [count(tn), count(tl)];
    if (!a || !b) { const each = pts / (a + b); if (!(each > 0) || !quarter(each)) return false; setEach(list, each); return true; }
    for (const p of [0.5, 1, 0.25, 0.75]) { const q = (pts - p * a) / b; if (q >= 0.5 && quarter(q) && q >= p) { setEach(tn, p); setEach(tl, q); return true; } }
    return false;
  };
  for (const l of EXAM_LEVELS) {
    for (const t of ['tn', 'tl'] as const) { const p = rd.levelPts.get(`${l}:${t}`); const list = missing.filter((x) => x.level === l && x.type === t && x.s.pts === undefined); if (p && list.length) { const known = slots.filter((x) => x.level === l && x.type === t && x.s.pts !== undefined).reduce((a, x) => a + x.s.pts!, 0); if (split(list, p - known)) byLevel++; } }
    const p = rd.levelPts.get(`${l}:*`);
    const list = missing.filter((x) => x.level === l && x.s.pts === undefined);
    if (p && list.length) { const known = slots.filter((x) => x.level === l && x.s.pts !== undefined).reduce((a, x) => a + x.s.pts!, 0); if (split(list, p - known)) byLevel++; }
  }
  const left = slots.filter((x) => x.s.pts === undefined);
  if (!left.length) { notes.push('Tệp không ghi điểm từng ô: máy chia theo tổng điểm của từng mức. Thầy/cô xem lại cột Điểm/câu.'); return; }
  const known = slots.filter((x) => x.s.pts !== undefined).reduce((a, x) => a + x.s.pts!, 0);
  if (!split(left, target - known)) { setEach(left.filter((x) => x.type === 'tn'), 0.5); setEach(left.filter((x) => x.type === 'tl'), 1); }
  notes.push(byLevel ? 'Có ô tệp không ghi điểm: máy tạm chia. Thầy/cô xem lại cột Điểm/câu.' : 'Tệp không ghi điểm: máy tạm chia để tổng gần 10 điểm. Thầy/cô xem lại cột Điểm/câu.');
}

/** Đọc ma trận / bản đặc tả. Không thấy bảng nào hợp → ném MatrixFileError (lời báo cho thầy/cô). */
export function parseMatrixDoc(doc: FileDoc, o: MatrixFileOptions): MatrixFileResult {
  const reads = doc.blocks.flatMap((b) => (b.kind === 'table' ? [readGrid(b.grid)] : [])).filter((x): x is Read => !!x);
  if (!reads.length) {
    throw new MatrixFileError(doc.blocks.some((b) => b.kind === 'table')
      ? 'Tệp có bảng nhưng máy không nhận ra cột mức độ (Mức 1, Mức 2, Mức 3 hoặc Nhận biết, Thông hiểu, Vận dụng). Thầy/cô xem lại hàng tiêu đề, hoặc dùng tệp mẫu.'
      : 'Máy không thấy bảng ma trận nào trong tệp. Thầy/cô kiểm tra lại tệp, hoặc dùng tệp mẫu.');
  }
  // Tệp có cả ma trận lẫn bản đặc tả: số câu lấy ở bảng ghi điểm / nhiều câu hơn, yêu cầu cần đạt lấy ở bản đặc tả.
  const spec = reads.find((r) => r.hasDesc);
  const plain = reads.find((r) => !r.hasDesc);
  const main = !spec ? reads.reduce((a, b) => (b.count > a.count ? b : a)) : spec;
  const notes: string[] = [...doc.notes];
  if (spec && plain && !spec.levelPts.size && ![...spec.rows].some((r) => [...r.cells.values()].some((s) => s.pts !== undefined))) {
    main.levelPts = plain.levelPts;
    main.total ??= plain.total;
    // điểm trong bảng ma trận theo cùng ô
    const pts = new Map<string, number>();
    for (const r of plain.rows) for (const [k, s] of r.cells) if (s.pts !== undefined && s.n) pts.set(`${fold(clean(r.content || r.topic))}|${k}`, s.pts / s.n);
    for (const r of main.rows) for (const [k, s] of r.cells) { const p = pts.get(`${fold(clean(r.content || r.topic))}|${k}`); if (p !== undefined && s.n) s.pts = p * s.n; }
  }
  const lines = doc.blocks.flatMap((b) => (b.kind === 'line' ? [b.text] : rowTexts(b.grid.cells[0] ?? []).slice(0, 2)));
  const det = detectExamMeta(lines);
  const subject = (o.force ? undefined : det.subject) ?? o.subject;
  const grade = (o.force ? undefined : det.grade) ?? o.grade;
  const termId = det.termId ?? o.termId;
  fillPoints(main, notes);
  if (main.four) notes.push('Tệp có Mức 4 (Vận dụng cao): máy gộp vào Mức 3.');
  if (main.noType) notes.push('Có ô không ghi TN hay TL: máy tạm coi là trắc nghiệm.');

  const canGroup = main.rows.some((r) => r.content) && new Set(main.rows.map((r) => fold(r.topic))).size < main.rows.length;
  const groups = new Map<string, Raw>();
  for (const r of main.rows) {
    const key = o.groupBy === 'topic' && r.topic ? fold(clean(r.topic)) : `${fold(clean(r.topic))}|${fold(clean(r.content))}`;
    const g = groups.get(key);
    if (!g) { groups.set(key, { topic: r.topic, content: o.groupBy === 'topic' && r.topic ? '' : r.content, desc: [...r.desc, ...(o.groupBy === 'topic' && r.content ? [r.content] : [])], cells: new Map([...r.cells].map(([k, s]) => [k, { ...s }])) }); continue; }
    g.desc.push(...r.desc, ...(r.content ? [r.content] : []));
    for (const [k, s] of r.cells) { const c = g.cells.get(k); if (c) { c.n += s.n; c.pts = (c.pts ?? 0) + (s.pts ?? 0); } else g.cells.set(k, { ...s }); }
  }
  const rows: MatrixRow[] = [];
  const info: MatrixFileRow[] = [];
  const cells: Record<string, MatrixCell> = {};
  const used = new Set<string>();
  const uneven: string[] = [];
  for (const g of groups.values()) {
    const label = (clean(g.content) || clean(g.topic)).slice(0, 120);
    let id = fold(label).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'mach';
    for (let i = 2; used.has(id); i++) id = `${id.replace(/-\d+$/, '')}-${i}`;
    used.add(id);
    const m = matchRowSkills({ topic: clean(g.topic), content: clean(g.content), desc: g.desc }, subject, grade);
    rows.push({ id, label, skills: m.skills });
    info.push({ id, label, topic: clean(g.topic), content: clean(g.content), by: m.by, desc: g.desc });
    for (const l of EXAM_LEVELS) {
      const tn = g.cells.get(slotKey(l, 'tn'));
      const tl = g.cells.get(slotKey(l, 'tl'));
      if (!tn?.n && !tl?.n) continue;
      const each = (s: Slot | undefined): number | undefined => {
        if (!s?.n) return undefined;
        const p = (s.pts ?? 0) / s.n;
        if (quarter(p) && p > 0) return r2(p);
        if (s.pts) uneven.push(`${label} mức ${l}`);
        return Math.max(0.25, Math.round(p * 4) / 4);
      };
      const a = each(tn);
      const b = each(tl);
      cells[cellKey(id, l)] = { tn: tn?.n ?? 0, tl: tl?.n ?? 0, points: a ?? b ?? 0.5, ...(a !== undefined && b !== undefined && a !== b ? { pointsTl: b } : {}) };
    }
  }
  if (uneven.length) notes.push(`Điểm chia không đều, máy làm tròn tới 0,25 ở: ${uneven.slice(0, 3).join('; ')}${uneven.length > 3 ? '…' : ''}.`);
  const none = info.filter((r) => r.by === 'none');
  if (none.length) notes.push(`Chưa nhận ra kĩ năng của: ${none.slice(0, 4).map((r) => `“${r.label}”`).join(', ')}${none.length > 4 ? '…' : ''}. Thầy/cô bấm “0 kĩ năng” ở hàng đó để chọn.`);
  const title = `${SUBJECTS[subject]?.name ?? 'Đề'} ${grade}${termId ? ` – ${TT27_TERM_LABEL[termId]}` : ''}`;
  const matrix: ExamMatrix = { id: '', title, subject, grade, ...(termId ? { termId } : {}), durationMin: det.durationMin ?? o.durationMin ?? 40, rows, cells };
  const total = matrixTotals(matrix).points;
  const want = main.total;
  if (want && Math.abs(want - total) > 0.01) notes.push(`Tệp ghi tổng ${vn(want)} điểm, máy cộng được ${vn(total)} điểm. Thầy/cô đối chiếu lại.`);
  return { kind: main.hasDesc ? 'dac-ta' : 'ma-tran', matrix, rows: info, notes: [...new Set(notes)], canGroup, detected: det };
}
