/**
 * Đề kiểm tra trong tệp (Word, PDF, ảnh AI chép, chữ dán) → từng câu để thầy/cô soát rồi thành đề của app — docs/DE_TU_TEP.md. THUẦN.
 *
 * Nhận: phần I / II (trắc nghiệm, tự luận), điểm từng câu / từng phần, mức (M1), lựa chọn A–D, đúng – sai, nối cột, điền chỗ chấm,
 * các ý a) b) c), bài đọc, và phần "ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM" (bảng đáp án ngang / dọc, hướng dẫn chấm từng câu).
 * Mỗi câu có hai cách chấm: MÁY chấm (câu hỏi trong ngân hàng) hoặc THẦY/CÔ chấm (câu tự luận của đề). Không ném lỗi trừ khi không có câu nào.
 */
import {
  SUBJECTS, TT27_TERM_LABEL, uid, type Exam, type ExamEssay, type ExamLevel, type ExamQType, type Grade, type Item, type SubjectId, type Tt27TermId,
} from '@openedu/contracts';
import { checkItem } from '../import/check';
import { rowTexts, type DocBlock, type DocGrid, type FileDoc } from '../import/docBlocks';
import { ANSWER_LINE, SECTION, TF_STEM, findInline, leadOption, nextLetter, resolveChoiceAnswer, splitRun, tfTail, type Opt } from '../import/textParser';
import { letterId, makeMcq, makeShort, passageFromText, type DraftPassage } from '../import/types';
import { foldVietnamese } from '../text';
import { ESSAY_MAX } from './essay';
import { freeExam, withSlots } from './freeExam';
import { setItemLevel } from './matrix';
import { detectExamMeta, type ExamFileMeta } from './matrixFile';

const fold = (s: string): string => foldVietnamese(s).replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const num = (s: string): number => Number(s.replace(',', '.'));
const r2 = (v: number): number => Math.round(v * 100) / 100;
const q4 = (v: number): number => Math.max(0.25, Math.round(v * 4) / 4);
const vn = (v: number): string => String(r2(v)).replace('.', ',');

/* ---------------- mẫu chữ ---------------- */
const Q_WORD = /^(?:câu(?:\s*hỏi)?|bài(?:\s*tập)?)\s*(\d{1,2})\s?([a-h](?=\s*[.:)(]))?(?![\p{L}\d]|\s*[-–]\s*(?:câu|bài)?\s*\d+\s*[):]|\s*(?:đến|và|,)\s*(?:câu\s*)?\d)\s*[.:)\-–]?\s*(.*)$/iu;
const Q_NUM = /^(\d{1,2})\s*(?:[.)](?:\s+|(?=\p{L}))|\/\s+(?=\D))(\S.*)$/u;
const PART_HEAD = /^(?:[*•-]\s*)?(?:(?:\d|[A-C]|[IVX]{1,4})\s*[.):/]\s*)?(?:phần\s*(?:\d|[A-C]|[IVX]{1,4})?\s*[.:–-]?\s*)?(?:câu hỏi\s+)?(?:trắc nghiệm|tự luận|TNKQ|đọc hiểu|đọc thành tiếng)(?:\s+(?:khách quan|văn bản|nhiều lựa chọn))?\s*(?:[(:.–-].*)?$/iu;
/** Phần chỉ có một đề bài, không đánh số câu: "II. Tập làm văn (8 điểm)". */
const TASK_HEAD = /chính\s*tả|tập\s*làm\s*văn|viết\s*(?:đoạn|bài)/iu;
const END = /^[\s\-–—*_.=]*h[ếê]t[\s\-–—*_.=!]*$/iu;
const ONLY_DOTS = /^(?:[a-h]\s*\)\s*)?[\s.…_·]+$/iu;
const WORKSPACE = /^(?:bài\s*(?:giải|làm)|trả\s*lời|lời\s*giải|giải)\s*[:.]?\s*[.…_\s]*$/iu;
const ANSWER_HEAD = /^(?:[IVX\dA-C]{1,4}\s*[.)]\s*)?(?:bảng\s+)?(?:hướng\s*dẫn\s*(?:chấm|đánh\s*giá|cho\s*điểm|giải)|đáp\s*án|biểu\s*điểm|thang\s*điểm|cách\s*(?:chấm|đánh\s*giá|cho\s*điểm))/iu;
const POINTS_CELL = /^\(?\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)?\s*\)?$/iu;
const POINTS_IN = /\(?\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)(?![\p{L}])\s*\)?/iu;
/** Chỗ chấm để điền: dấu chấm liên tiếp, "…", gạch dưới, ô vuông. */
const BLANK = /(?:\.{3,}|…+|_{3,}|(?:\.\s){3,}\.?)(?:[\s.…_]*[.…_]{2,})?|[☐□▢]/gu;
const hasBlank = (s: string): boolean => new RegExp(BLANK.source, 'u').test(s);
const OPEN_ASK = /đặt\s*(?:một\s*|\d\s*)?câu(?!\s*hỏi)|viết\s*(?:một|\d+|đoạn|bài|tiếp|lại|câu)|đoạn văn|nêu\s|em hãy|theo em|vì sao|tại sao|giải thích|kể (?:tên|lại)|trình bày|bài văn|nhận xét|cảm nghĩ|chính tả|tập làm văn/iu;
const COMPUTE = /^(?:đặt\s*tính|tính|tìm|rút\s*gọn|quy\s*đồng|đổi|thực\s*hiện|so\s*sánh)(?![\p{L}])/iu;
const BY_HAND = /đặt\s*tính|thuận\s*tiện|cách\s*(?:nhanh|hợp\s*lí|hợp\s*lý)|hai\s*cách|trình\s*bày|giải\s*(?:bài\s*)?toán/iu;
const EXPR = /\d.*[+\-–−×x:=*/].*\d/u;

/* ---------------- kiểu ---------------- */
export type ExamGrader = 'may' | 'gv';
export interface ExamFileQ {
  key: string;
  /** Số câu như trong tệp: "9", "9b". */
  no: string;
  part: ExamQType;
  how: ExamGrader;
  /** Câu máy chấm (không có: chỉ thầy/cô chấm được). */
  item?: Item;
  /** Nội dung khi thầy/cô chấm. */
  essay: { prompt: string; guide: string; lines: number };
  points: number;
  /** Tệp có ghi điểm của câu (hoặc của phần) hay máy tạm chia. */
  pointsGiven: boolean;
  level: ExamLevel;
  levelGiven: boolean;
  notes: string[];
  /** Tách được từng ý thành câu riêng. */
  split?: ExamFileQ[];
  /** Câu gốc trước khi tách (để gộp lại). */
  whole?: ExamFileQ;
}
export interface ExamFileResult {
  title: string;
  meta: ExamFileMeta & { subject: SubjectId; grade: Grade; durationMin: number };
  questions: ExamFileQ[];
  /** Bài đọc trong đề và các câu thuộc bài đó. */
  passages: { passage: DraftPassage; keys: string[] }[];
  notes: string[];
  /** Tệp có phần đáp án / hướng dẫn chấm. */
  hasAnswers: boolean;
}
export class ExamFileError extends Error { readonly friendly = true }

/* ---------------- dòng ---------------- */
interface L { text: string; /** Hàng của bảng: từng ô. */ cells?: string[]; grid?: DocGrid }
function linesOf(blocks: DocBlock[]): L[] {
  const out: L[] = [];
  for (const b of blocks) {
    if (b.kind === 'line') { out.push(...b.text.split('\n').map((text) => ({ text: text.trim() }))); continue; }
    out.push({ text: '', grid: b.grid });
  }
  return out;
}
/** Bảng trong phần đề: bảng xếp lựa chọn / hai ý trên một hàng → dòng chữ; bảng số liệu → "a | b". */
function gridLines(g: DocGrid): L[] {
  const seen = new Set<number>();
  return g.cells.flatMap((r): L[] => {
    const cells = r.filter((c) => !seen.has(c.id) && seen.add(c.id)).map((c) => c.text).filter((t) => t.trim());
    if (!cells.length) return [];
    if (cells.some((c) => c.includes('\n'))) return cells.flatMap((c) => c.split('\n')).map((text) => ({ text: text.trim() }));
    const opts = cells.some((c) => /^\(?[A-Ha-h]\s*[.)]/.test(c));
    return [{ text: cells.join(opts || cells.length < 3 ? '    ' : ' | '), cells }];
  });
}

const partOf = (l: string): ExamQType | null => { const f = fold(l); return /trac nghiem|tnkq/.test(f) ? 'tn' : /tu luan|tap lam van|chinh ta/.test(f) ? 'tl' : null; };
const isSection = (l: string): boolean => l.length < 160 && !Q_WORD.test(l) && (SECTION.test(l) || PART_HEAD.test(l));
const eachPoints = (l: string): number | null => { const m = l.match(/mỗi\s+(?:câu|ý|đáp\s*án|bài)[^\d]{0,40}(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)(?!\p{L})/iu); return m ? num(m[1]!) : null; };

/* ---------------- tách phần đề ---------------- */
interface Sec { part: ExamQType | null; total: number | null; each: number | null; title: string }
interface RawQ { no: string; sec: Sec; lines: string[]; rows: string[][] }

function splitExam(lines: L[]): { qs: RawQ[]; readings: { text: string[]; from: number }[] } {
  const flat = lines.flatMap((l) => (l.grid ? gridLines(l.grid) : [l]));
  const qs: RawQ[] = [];
  const readings: { text: string[]; from: number }[] = [];
  let sec: Sec = { part: null, total: null, each: null, title: '' };
  let cur: RawQ | null = null;
  let buf: string[] = [];
  let last = 0;
  // trong mỗi phần: có "Câu 1" / "Bài 1" thì chỉ nhận kiểu đó
  const worded: boolean[] = [];
  let w = false;
  for (let i = flat.length - 1; i >= 0; i--) { if (Q_WORD.test(flat[i]!.text)) w = true; worded[i] = w; if (isSection(flat[i]!.text)) w = false; }
  const anyWord = flat.some((l) => Q_WORD.test(l.text));
  let inWord = false;
  /** Hết một phần mà chưa có câu nào: phần Chính tả / Tập làm văn chính là một câu. */
  const endSec = (): void => {
    if (!TASK_HEAD.test(sec.title) || qs.some((q) => q.sec === sec)) return;
    const name = sec.title.replace(/^[^\p{L}]*(?:[IVX\d]+\s*[.)/:]\s*)?/u, '').trim();
    qs.push({ no: String(Math.max(0, ...qs.map((q) => parseInt(q.no, 10) || 0)) + 1), sec, lines: [name, ...buf], rows: [] });
    buf = [];
  };
  const startQ = (no: string, rest: string): void => {
    if (buf.join(' ').split(/\s+/).length >= 40) readings.push({ text: buf, from: qs.length });
    buf = [];
    cur = { no, sec, lines: rest ? [rest] : [], rows: [] };
    qs.push(cur);
    last = parseInt(no, 10);
  };
  flat.forEach((l, i) => {
    const t = l.text;
    if (END.test(t)) { endSec(); cur = null; return; }
    if (t && isSection(t)) {
      endSec();
      const total = t.match(POINTS_IN);
      const each = eachPoints(t);
      sec = { part: partOf(t) ?? (/^[IVX]|^phần/iu.test(t) ? null : sec.part), total: total && !(each && num(total[1]!) === each) ? num(total[1]!) : null, each, title: t };
      cur = null; buf = []; last = 0; inWord = false;
      return;
    }
    const m = t.match(Q_WORD);
    if (m) { inWord = true; startQ(`${Number(m[1])}${(m[2] ?? '').toLowerCase()}`, m[3]!); return; }
    const n = !inWord && !(worded[i] && anyWord) ? t.match(Q_NUM) : null;
    if (n && (Number(n[1]) === last + 1 || (Number(n[1]) === 1 && !cur) || (last === 0 && !cur))) { startQ(String(Number(n[1])), n[2]!); return; }
    if (cur) { cur.lines.push(t); if (l.cells) cur.rows.push(l.cells); return; }
    if (t) { const e = eachPoints(t); if (e) sec.each = e; if (qs.length || sec.title) buf.push(t); }
  });
  endSec();
  return { qs, readings };
}

/* ---------------- phần đáp án ---------------- */
interface Ans { part: ExamQType | null; answer?: string; guide: string[]; points?: number }
const cleanGuide = (s: string): string => s.replace(/\s*\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ)\s*\)\s*$/iu, '').trim();

/**
 * Nhiều đáp án trên một dòng, trộn chữ cái và số: "1.B 2. 3/4 3. C", "Câu 1: B; Câu 2: 3/4".
 * Số câu phải liền nhau và mỗi đáp án ngắn; không chắc thì trả null để đọc như một dòng thường
 * ("1. Mở bài 2. Thân bài" là dàn ý, không phải đáp án câu 1, câu 2).
 */
function answerRun(t: string, wordStyle: boolean): [string, string][] | null {
  const at: { no: number; from: number; to: number; word: boolean; mark: string }[] = [];
  for (const m of t.matchAll(/(^|[\s;,|])(câu\s*)?(\d{1,2})\s*(?:([.):])(?:\s+|(?=\D))|([-–])\s*(?=[A-H](?![\p{L}\d])))/giu)) {
    const no = Number(m[3]);
    const word = !!m[2];
    const mark = m[4] ?? m[5]!;
    // cùng một kiểu ghi: "Câu 1: 1 - b, 2 - a" là đáp án nối cột của câu 1, không phải câu 1 và câu 2
    if (at.length ? no !== at[at.length - 1]!.no + 1 || word !== at[0]!.word || mark !== at[0]!.mark : m.index !== 0) continue;
    at.push({ no, from: m.index, to: m.index + m[0].length, word, mark });
  }
  if (at.length < 2) return null;
  const out = at.map((a, i): [string, string] => [String(a.no), t.slice(a.to, at[i + 1]?.from).replace(/^\s+|[\s.,;|]+$/g, '')]);
  if (out.some(([, v]) => !v || v.length > 24)) return null;
  const sure = at.every((a) => a.word) || out.some(([, v]) => /^[A-H]$/i.test(v)) || (!wordStyle && out.every(([, v]) => /^[-−]?\d/.test(v)));
  return sure ? out : null;
}

function readAnswers(lines: L[]): Map<string, Ans[]> {
  const out = new Map<string, Ans[]>();
  let part: ExamQType | null = null;
  let cur: Ans | null = null;
  const open = (no: string, fresh = false): Ans => {
    const list = out.get(no) ?? [];
    const same = !fresh ? list.find((a) => a.part === part) : undefined;
    const a: Ans = same ?? { part, guide: [] };
    if (!same) out.set(no, [...list, a]);
    return a;
  };
  const put = (no: string, v: string): void => { const a = open(no); if (v && !/^[-–—]$/.test(v)) a.answer = v; };
  const PAIRS = /^(?:(?:câu\s*)?\d{1,2}\s*[.\-:)–]?\s*[A-Ha-h]\s*[,;|.]?\s*){2,}$/iu;
  const nums = (c: string): string | null => c.trim().match(/^(?:câu|bài)?\s*(\d{1,2}[a-h]?)\s*[.:]?$/iu)?.[1] ?? null;
  let wordStyle = lines.some((l) => Q_WORD.test(l.text) || l.grid?.cells.some((r) => r.some((c) => Q_WORD.test(c.text))));
  const line = (t: string, table = false): void => {
    if (!t) return;
    if (isSection(t)) { part = partOf(t) ?? part; cur = null; return; }
    if (!table && /^(?:lưu\s*ý|ghi\s*chú|chú\s*ý)/iu.test(t)) { cur = null; return; }
    if (PAIRS.test(t)) { for (const m of t.matchAll(/(\d{1,2})\s*[.\-:)–]?\s*([A-Ha-h])(?!\p{L})/gu)) put(m[1]!, m[2]!.toUpperCase()); return; }
    const run = answerRun(t, wordStyle);
    if (run) { for (const [no, v] of run) put(no, /^[a-h]$/.test(v) ? v.toUpperCase() : v); return; }
    // hai dòng chữ "Câu 1 2 3" / "Đáp án A B C"
    const rn = t.match(/^(?:câu(?:\s*hỏi)?|stt|số)\s*:?\s+((?:\d{1,2}\s+)+\d{1,2})$/iu);
    if (rn) { pendingNums = rn[1]!.trim().split(/\s+/); return; }
    if (pendingNums) {
      const v = t.replace(/^(?:đáp\s*án|đ\.?\s*a|ý\s*đúng|trả\s*lời|kết\s*quả)\s*:?\s*/iu, '').split(/\s+/);
      const k = pendingNums;
      pendingNums = null;
      if (v.length === k.length) { k.forEach((n, i) => put(n, v[i]!)); return; }
    }
    const m = t.match(Q_WORD) ?? (!wordStyle ? t.match(Q_NUM) : null);
    if (m) {
      const no = `${Number(m[1])}${m.length > 3 ? (m[2] ?? '').toLowerCase() : ''}`;
      let rest = (m.length > 3 ? m[3] : m[2]) ?? '';
      cur = open(no);
      const lead = rest.match(/^\(?\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)(?!\p{L})\s*\)?\s*[-–:.]*\s*/iu);
      if (lead) { cur.points = num(lead[1]!); rest = rest.slice(lead[0].length); }
      if (/^(?:mỗi\s+(?:ý|phép|câu|số)|đặt tính và tính đúng|gồm\s+\d)/iu.test(rest)) { cur.guide.push(rest); return; }
      const v = cleanGuide(rest).replace(/^(?:đáp\s*án|chọn|khoanh(?:\s*vào)?)\s*:?\s*/iu, '');
      if (v && v.length <= 60 && !cur.answer && !/^a\s*[.)]/.test(v)) cur.answer = v.replace(/\.$/, '');
      if (rest) cur.guide.push(rest);
      return;
    }
    cur?.guide.push(t);
  };
  let pendingNums: string[] | null = null;
  for (const l of lines) {
    if (!l.grid) { line(l.text); continue; }
    const g = l.grid.cells;
    const used = new Set<number>();
    // bảng ngang: hàng số câu, ngay dưới là hàng đáp án (có thể nhiều cặp hàng)
    for (let r = 0; r + 1 < g.length; r++) {
      if (used.has(r)) continue;
      const head = g[r]!;
      const ns = head.map((c) => nums(c.text));
      const k = ns.filter(Boolean).length;
      const seq = ns.filter((n): n is string => !!n).map((n) => parseInt(n, 10));
      if (k < 2 || k < head.filter((c) => c.text).length - 2 || seq.some((n, i) => i > 0 && n !== seq[i - 1]! + 1)) continue;
      const below = g[r + 1]!;
      if (below.filter((c) => nums(c.text)).length > k / 2 && !/đáp|đ\/?a|kết quả/iu.test(below[0]!.text)) continue;
      ns.forEach((n, c) => { if (n) put(n, below[c]!.text.replace(/\n/g, ' ').trim()); });
      used.add(r); used.add(r + 1);
    }
    if (used.size) continue;
    // bảng dọc: cột Câu | Đáp án | Điểm
    const hd = g[0]!.map((c) => fold(c.text));
    const noCol = hd.findIndex((t) => /^(?:cau|bai|stt|tt)\b/.test(t) && t.length < 14);
    const isNo = noCol >= 0 && g.slice(1).some((r) => nums(r[noCol]!.text));
    const headRow = hd.some((t) => /dap an|noi dung|huong dan|loi giai|diem/.test(t) && t.length < 40);
    if (isNo) wordStyle = true;
    const seen = new Set<number>();
    g.forEach((row, r) => {
      if (r === 0 && headRow) return;
      const cells = row.map((c, i) => ({ c, i })).filter(({ c }) => c.text && !seen.has(c.id) && seen.add(c.id));
      if (!cells.length) return;
      let pts = '';
      const lastC = cells[cells.length - 1]!;
      if (cells.length > 1 && lastC.i > 0 && POINTS_CELL.test(lastC.c.text)) { pts = lastC.c.text.match(POINTS_CELL)![1]!; cells.pop(); }
      if (isNo && cells[0]!.i === noCol) {
        const n = nums(cells[0]!.c.text);
        if (n) { cells.shift(); cur = open(n); if (!cells.length) { if (pts) cur.points = num(pts); return; }
          const body = cells.map(({ c }) => c.text).join('    ');
          if (body.length <= 60 && !/\n/.test(body) && !cur.answer) cur.answer = body;
          cur.guide.push(`${body}${pts ? ` (${vn(num(pts))} điểm)` : ''}`);
          return; }
      }
      const text = cells.map(({ c }) => c.text).join('    ');
      const ls = text.split('\n');
      ls.forEach((t, i) => line(`${t}${pts && i === ls.length - 1 && !new RegExp(POINTS_IN.source, 'iu').test(t) ? ` (${vn(num(pts))} điểm)` : ''}`, true));
    });
  }
  return out;
}

/* ---------------- đọc một câu ---------------- */
interface Part { label: string; text: string }
interface Body { stem: string; opts: Opt[]; parts: Part[]; marked: number[]; answer?: string; points?: number; level?: ExamLevel }

function takeRun(lines: string[], first: 'A' | 'a'): { stem: string[]; opts: Opt[]; tail: string[] } | null {
  const stem: string[] = [];
  const opts: Opt[] = [];
  const tail: string[] = [];
  for (const line of lines) {
    if (!opts.length) {
      const lead = leadOption(line, first);
      if (lead) { opts.push(...splitRun(lead.rest, lead.marked, first, 0)); continue; }
      const hit = findInline(line, first);
      if (hit && (findInline(line, nextLetter(first, 1), hit.end) || first === 'a')) { stem.push(line.slice(0, hit.index)); opts.push(...splitRun(line.slice(hit.end), hit.marked, first, 0)); continue; }
      stem.push(line);
      continue;
    }
    const lead = leadOption(line, nextLetter(first, opts.length));
    if (lead) opts.push(...splitRun(lead.rest, lead.marked, first, opts.length));
    else if (line.trim() && !ONLY_DOTS.test(line)) {
      const o = opts[opts.length - 1]!;
      if (first === 'a') o.text = `${o.text}\n${line.trim()}`; else if (!o.text || line.length < 60) o.text = `${o.text} ${line.trim()}`.trim(); else tail.push(line);
    }
  }
  return opts.length >= 2 ? { stem, opts, tail } : null;
}

function readBody(q: RawQ): Body {
  let lines = q.lines.map((l) => l.trim());
  const b: Body = { stem: '', opts: [], parts: [], marked: [] };
  // "(0,5 điểm)", "(M1 – 0,5đ)", "(Mức 2)" ở đầu câu; điểm ở cuối dòng đầu
  let head = lines[0] ?? '';
  for (let i = 0; i < 3; i++) {
    const m = head.match(/^\s*(?:[([]([^()[\]]{1,40})[)\]]|(M\s*[1-4](?![\p{L}\d])(?:\s*[-–]\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ))?))\s*[.:\-–]?\s*/iu);
    const c = m ? m[1] ?? m[2]! : '';
    const lv = c.match(/(?:^|[^\p{L}])(?:M|mức(?:\s*độ)?)\s*([1-4])(?!\d)/iu) ?? (/nhận biết/iu.test(c) ? ['', '1'] : /thông hiểu|kết nối/iu.test(c) ? ['', '2'] : /vận dụng/iu.test(c) ? ['', '3'] : null);
    const pt = c.match(/(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)(?!\p{L})/iu);
    if (!m || (!lv && !pt)) break;
    if (lv) b.level = Math.min(3, Number(lv[1])) as ExamLevel;
    if (pt) b.points = num(pt[1]!);
    head = head.slice(m[0].length);
  }
  if (b.points === undefined) {
    const m = head.match(/\s*\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*\)\s*([.:]?)\s*$/iu);
    const mid = m ? null : head.match(/^(.{3,40}?)\s*\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*\)\s*[.:]?\s*/iu);
    if (m) { b.points = num(m[1]!); head = head.slice(0, m.index) + m[2]; } else if (mid) { b.points = num(mid[2]!); head = `${mid[1]}: ${head.slice(mid[0].length)}`; }
  }
  lines[0] = head;
  // đáp án ghi ngay dưới câu
  const keep: string[] = [];
  for (const l of lines) {
    const a = keep.length ? l.match(ANSWER_LINE) : null;
    if (a && a[1]!.trim() && !ONLY_DOTS.test(a[1]!)) { b.answer = a[1]!.trim(); continue; }
    if (WORKSPACE.test(l) || (ONLY_DOTS.test(l) && l)) continue;
    keep.push(l);
  }
  lines = keep.filter((l, i) => l || (keep[i - 1] && keep[i + 1]));
  const up = takeRun(lines, 'A');
  if (up) {
    b.opts = up.opts;
    b.stem = [...up.stem, ...up.tail].join('\n');
  } else {
    const lo = takeRun(lines, 'a');
    if (lo) { b.parts = lo.opts.map((o, i) => ({ label: letterId(i), text: o.text })); b.stem = lo.stem.join('\n'); b.marked = lo.opts.flatMap((o, i) => (o.marked ? [i] : [])); }
    else b.stem = lines.join('\n');
  }
  if (up) { const mk = up.opts.flatMap((o, i) => (o.marked ? [i] : [])); if (mk.length && mk.length < up.opts.length) b.marked = mk; }
  b.stem = b.stem.replace(/[✓✔☑]/g, '').replace(/\n{2,}/g, '\n').replace(/[ ]{5,}/g, '    ').trim();
  return b;
}

/* ---------------- đáp án cho chỗ trống ---------------- */
/** Hướng dẫn chấm của từng ý: "a) … b) …". */
function guideParts(guide: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const lines = guide.map((l) => l.replace(/^[-–•+]\s+(?=\(?[a-h]\s*[.)])/u, ''));
  let label = '';
  for (const l of lines) {
    const m = l.match(/^\(?([a-h])\s*[.)]\s*(.*)$/);
    if (m) {
      label = m[1]!;
      let rest = m[2]!;
      for (;;) {
        const next = findInline(rest, nextLetter(label, 1));
        if (!next || !/\)|\s{2}/.test(rest.slice(next.index, next.end))) break;
        out.set(label, `${out.get(label) ?? ''}${out.has(label) ? '\n' : ''}${rest.slice(0, next.index).replace(/[\s|]+$/, '').trim()}`);
        label = nextLetter(label, 1);
        rest = rest.slice(next.end).trim();
      }
      out.set(label, `${out.get(label) ?? ''}${out.has(label) ? '\n' : ''}${rest}`);
    } else if (label) out.set(label, `${out.get(label)}\n${l}`);
  }
  return out;
}
const tidyAnswer = (s: string): string => s.replace(/^[\s:|–-]+(?=\D)|^[\s|]+/u, '').replace(/[\s.;,|]+$/u, '').trim();
const alts = (s: string): string[] => [...new Set(s.split(/\s+hoặc(?:\s+là)?\s+/iu).map(tidyAnswer).filter(Boolean))];

/** Đáp án của các chỗ trống trong một ý, lấy từ lời ghi ở phần đáp án. Không chắc → mảng rỗng ở chỗ đó. */
export function blankAnswers(text: string, guide: string): string[][] {
  const segs = text.split(new RegExp(BLANK.source, 'gu'));
  const k = segs.length - 1;
  const none = Array.from({ length: k }, () => [] as string[]);
  if (!k) return none;
  let g = guide.replace(/\s*\(\s*\d+(?:[.,]\d+)?\s*(?:điểm|đ)\s*\)/giu, '').trim();
  let extra: string[] = [];
  g = g.replace(/\s*\((?:chấp nhận|có thể|hoặc|hs có thể)([^)]*)\)/giu, (_m, x: string) => { extra = alts(x.replace(/^\s*(?:cả\s+)?(?:ghi|viết|cách\s+ghi|cách\s+viết|là)?\s*:?\s*/iu, '')); return ''; }).trim();
  g = g.split('\n')[0]!.trim();
  if (!g) return none;
  const flat = (s: string): string => s.toLowerCase().replace(/[\s:.]+/g, ' ').trim();
  // tệp chép lại cả câu đã điền: khớp từng khúc chữ quanh chỗ trống
  const re = new RegExp(`^${segs.map((s) => flat(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*[:.]?\\s*')).join('\\s*(.+?)\\s*')}[.\\s]*$`, 'iu');
  const whole = segs.some((s) => flat(s).length > 1) ? g.match(re) : null;
  if (whole && whole.length === k + 1) return whole.slice(1).map((v) => alts(v));
  const last = (piece: string, before: string): string => {
    const eq = piece.lastIndexOf('=');
    if (eq >= 0) return piece.slice(eq + 1);
    const m = [...piece.matchAll(/(?:^|\s)(?:là|bằng|được|:)\s*:?\s+/giu)].pop();
    if (m && /\p{L}/u.test(before)) return piece.slice(m.index! + m[0].length);
    return piece;
  };
  const strip = (v: string, after: string): string => {
    const u = after.trim().match(/^[^\s.,;)]+/u)?.[0];
    const t = tidyAnswer(v);
    return u && t.toLowerCase().endsWith(u.toLowerCase()) && t.length > u.length && /[\d\s]$/.test(t.slice(0, -u.length)) ? tidyAnswer(t.slice(0, -u.length)) : t;
  };
  let pieces = [g];
  if (k > 1) {
    pieces = [/\s*;\s*/, /,\s+/, /\s+và\s+/iu].map((s) => g.split(s).filter((x) => x.trim())).find((p) => p.length === k) ?? [];
    if (!pieces.length) { const n = g.match(/\d+(?:[.,]\d+)?(?:\/\d+)?/g) ?? []; if (n.length === k) pieces = n; else return none; }
  }
  const res = pieces.map((p, i) => alts(strip(last(p, segs[i]!), segs[i + 1]!)));
  if (extra.length) res[k - 1] = [...new Set([...res[k - 1]!, ...extra])];
  return res;
}

/* ---------------- dựng câu ---------------- */
const base = (d: { subject: SubjectId; grade: Grade }, text: string) => ({ id: uid('it'), grade: d.grade, subject: d.subject, prompt: { text }, stars: 1 });

/** Chữ có chỗ chấm → đoạn {{b1}}…; `ans` theo thứ tự chỗ trống. */
function fillItem(d: { subject: SubjectId; grade: Grade }, prompt: string, chunks: { text: string; ans: string[][] }[]): Item {
  let n = 0;
  const blanks: Record<string, string[]> = {};
  const passage = chunks.map(({ text, ans }) => { let k = 0; return text.replace(new RegExp(BLANK.source, 'gu'), () => { const id = `b${++n}`; blanks[id] = ans[k++] ?? []; return `{{${id}}}`; }); }).join('\n');
  return { ...base(d, prompt || 'Điền vào chỗ chấm'), type: 'FILL_IN_PASSAGE', payload: { passage }, key: { blanks } } as Item;
}
/** "Viết số thích hợp vào chỗ chấm: 5 km² 8 ha = …… km²." → lời dẫn + phần có chỗ trống. */
function splitLead(stem: string): { prompt: string; body: string } {
  const at = stem.search(new RegExp(BLANK.source, 'u'));
  const cut = Math.max(stem.lastIndexOf(': ', at), stem.lastIndexOf(':\n', at), stem.lastIndexOf('\n', at));
  return cut > 8 ? { prompt: stem.slice(0, cut + 1).trim(), body: stem.slice(cut + 1).trim() } : { prompt: '', body: stem };
}

function truthList(s: string): (boolean | null)[] {
  return s.split(/[^\p{L}]+/u).filter((w) => /^(?:đúng|sai|đ|s)$/iu.test(w)).map((w) => /^đ/iu.test(w));
}

function build(q: RawQ, a: Ans | undefined, d: { subject: SubjectId; grade: Grade }): Omit<ExamFileQ, 'points' | 'pointsGiven'> & { points?: number; compute?: boolean } {
  const b = readBody(q);
  const answer = (b.answer ?? a?.answer ?? '').trim();
  const guide = a?.guide ?? [];
  const notes: string[] = [];
  const key = uid('cau');
  const f = fold(b.stem);
  const isMath = d.subject === 'toan';
  let part: ExamQType = q.sec.part ?? (b.opts.length >= 2 ? 'tn' : 'tl');
  let how: ExamGrader = 'gv';
  let item: Item | undefined;
  let split: ExamFileQ[] | undefined;
  let compute = false;
  const partText = b.parts.map((p) => `${p.label}) ${p.text}`).join('\n');
  const full = [b.stem, b.opts.map((o, i) => `${String.fromCharCode(65 + i)}. ${o.text}`).join('\n'), partText].filter(Boolean).join('\n');

  // a. b. c. viết thường mà là lựa chọn: đáp án là một chữ cái, hoặc các ý ngắn đứng sau câu hỏi ở phần trắc nghiệm
  const lowerChoice = b.parts.length >= 3 && !TF_STEM.test(b.stem) && !b.parts.some((p) => hasBlank(p.text))
    && (/^\(?[a-h]\)?$/i.test(answer) || (part === 'tn' && /[?:]$/.test(b.stem.trim()) && !COMPUTE.test(b.stem) && b.parts.every((p) => p.text.length < 120)));
  const options = b.opts.length >= 2 ? b.opts.map((o) => o.text) : lowerChoice ? b.parts.map((p) => p.text) : [];
  const gp = guideParts(guide.length && guide.some((l) => /^\W*a\s*[.)]/.test(l)) ? guide : answer ? [answer] : guide);

  if (options.length >= 2) {
    let correct = answer ? resolveChoiceAnswer(answer, options) ?? [] : [];
    if (answer && !correct.length) notes.push(`Không hiểu đáp án “${answer}”.`);
    if (!correct.length && b.marked.length) correct = b.marked;
    const multi = correct.length > 1 || /(?:các|những)\s+(?:đáp án|câu|ý|số|phân số|chữ)[^?]*(?:đúng|sau)\s*[?:]?.*(?:chọn nhiều|nhiều đáp án)|chọn\s+(?:2|3|hai|ba)\s+(?:đáp án|ý|câu)/iu.test(b.stem);
    item = makeMcq(b.stem || 'Chọn đáp án đúng', options, correct, d, multi);
    how = 'may';
    if (options.some((o) => !o)) notes.push('Có lựa chọn trống (có thể là hình hoặc công thức máy không đọc được).');
  } else if (TF_STEM.test(b.stem) && b.parts.length >= 2) {
    const list = truthList(answer);
    const truth: Record<string, boolean> = {};
    const st = b.parts.map((p, i) => {
      const t = tfTail(p.text.replace(/\s*[☐□▢]\s*$/u, ''));
      const v = t?.value ?? (list.length === b.parts.length ? list[i]! : null) ?? truthList(gp.get(p.label) ?? '')[0] ?? null;
      if (v !== null) truth[p.label] = v;
      return { id: p.label, text: (t?.text ?? p.text).replace(new RegExp(BLANK.source, 'gu'), '').replace(/\(\s*\)|\[\s*\]/g, '').replace(/\s{2,}/g, ' ').trim() };
    });
    if (st.length <= 6) { item = { ...base(d, b.stem), type: 'TRUE_FALSE_MULTI', payload: { statements: st }, key: { truth } } as Item; how = 'may'; }
  } else if (/^noi\b/.test(f) && q.rows.filter((r) => r.length === 2).length >= 2) {
    const rows = q.rows.filter((r) => r.length === 2 && !/^(?:cột\s*)?[AB]$/iu.test(r[0]!.trim()));
    const cut = (s: string): string => s.replace(/^\s*(?:\d{1,2}|[a-hA-H])\s*[.)]\s*/, '').trim();
    const pairs: Record<string, string> = {};
    for (const m of `${answer} ${guide.join(' ')}`.matchAll(/(\d)\s*(?:[-–→>:]|nối với)+\s*([a-h])(?!\p{L})/giu)) pairs[`t${m[1]}`] = `p${m[2]!.toLowerCase().charCodeAt(0) - 96}`;
    item = { ...base(d, b.stem.split('\n')[0]!), type: 'MATCHING', payload: { left: rows.map((r, i) => ({ id: `t${i + 1}`, text: cut(r[0]!) })), right: rows.map((r, i) => ({ id: `p${i + 1}`, text: cut(r[1]!) })) }, key: { pairs } } as Item;
    how = 'may';
  } else {
    const open = !isMath && OPEN_ASK.test(b.stem);
    const fillParts = b.parts.length >= 2 && b.parts.every((p) => hasBlank(p.text)) && !open;
    const calc = COMPUTE.test(b.stem) && (b.parts.length ? b.parts.every((p) => EXPR.test(p.text) || hasBlank(p.text)) : EXPR.test(b.stem));
    if (fillParts || (calc && b.parts.length >= 2)) {
      const chunks = b.parts.map((p) => {
        const text = hasBlank(p.text) ? p.text : `${p.text.replace(/\s*=\s*\??\s*$/, '')} = ……`;
        const g = gp.get(p.label) ?? '';
        return { label: p.label, text, ans: blankAnswers(text, g || (answer && b.parts.length === 1 ? answer : '')), g };
      });
      item = fillItem(d, b.stem.replace(/\s*:?\s*$/, ':'), chunks.map((c) => ({ text: `${c.label}) ${c.text}`, ans: c.ans })));
      compute = !fillParts;
      how = fillParts ? 'may' : 'gv';
      split = chunks.map((c): ExamFileQ => {
        const it = fillItem(d, b.stem.replace(/\s*:?\s*$/, ':'), [{ text: c.text, ans: c.ans }]);
        return { key: uid('cau'), no: `${q.no}${c.label}`, part, how, item: it, essay: { prompt: `${b.stem}\n${c.text}`, guide: c.g, lines: 3 }, points: 0, pointsGiven: true, level: 1, levelGiven: false, notes: [] };
      });
    } else if (!b.parts.length && hasBlank(b.stem) && !open) {
      const { prompt, body } = splitLead(b.stem);
      item = fillItem(d, prompt, [{ text: body, ans: blankAnswers(body, answer || guide.join('\n')) }]);
      how = 'may';
    } else if (!b.parts.length && (calc || (answer && answer.length <= 40 && (part === 'tn' || !OPEN_ASK.test(b.stem))))) {
      const val = answer ? alts(answer.includes('=') ? answer.slice(answer.lastIndexOf('=') + 1) : answer) : guide.length ? alts(cleanGuide(guide[0]!).split('=').pop()!) : [];
      item = makeShort(b.stem, val.filter((v) => v.length <= 60 && !v.includes(';')), d);
      compute = calc;
      how = part === 'tn' || (calc && !BY_HAND.test(b.stem) && val.length > 0) ? 'may' : 'gv';
    } else if (part === 'tn') { how = 'gv'; part = 'tl'; notes.push('Không thấy lựa chọn A, B, C, D: máy tạm để thầy/cô chấm.'); }
  }
  if (compute && how === 'gv' && !BY_HAND.test(b.stem) && item) how = 'may';
  const text = guide.length ? guide.join('\n').trim() : answer;
  const kind = how === 'may' && !compute ? 1 : compute || part === 'tn' ? 2 : 3;
  const level = b.level ?? (kind as ExamLevel);
  if (item && how === 'may' && !hasKey(item)) notes.push('Tệp chưa có đáp án câu này.');
  if (how === 'gv' && !text) notes.push('Tệp chưa có hướng dẫn chấm câu này.');
  if (/hình (?:vẽ|bên|dưới|sau)|bức tranh|biểu đồ|quan sát|tia số/iu.test(full) && !/hình (?:sau đây|thang|tam giác)/iu.test(full)) notes.push('Câu có nhắc tới hình: thầy/cô thêm hình nếu cần.');
  const lines = how === 'gv' ? Math.max(4, Math.min(16, (b.parts.length || 1) * 4 + (/bài giải|hỏi|tính diện tích/iu.test(full) ? 4 : 0))) : 6;
  if (item && text && how === 'may' && text.length > 3 && text !== answer) item.explanation = text.slice(0, 2000);
  return {
    key, no: q.no, part, how, ...(item ? { item } : {}), essay: { prompt: full.slice(0, 4000), guide: text.replace(/ \| (?=[a-h]\s*\)|đáp\s*số)/giu, '\n').slice(0, 4000), lines },
    ...(b.points ?? a?.points ? { points: b.points ?? a?.points } : {}), level, levelGiven: b.level !== undefined, notes, ...(split ? { split } : {}), ...(compute ? { compute } : {}),
  };
}

/** Câu đã đủ đáp án để máy chấm. */
export function hasKey(item: Item): boolean {
  switch (item.type) {
    case 'MCQ': return !!item.key?.correct;
    case 'MCQ_MULTIPLE': return !!item.key?.correct?.length;
    case 'SHORT_ANSWER': return !!item.key?.accepted?.some((x) => x.trim());
    case 'FILL_IN_PASSAGE': { const v = Object.values(item.key?.blanks ?? {}); return v.length > 0 && v.every((x) => x.some((y) => y.trim())); }
    case 'TRUE_FALSE_MULTI': return item.payload.statements.every((s) => typeof item.key?.truth?.[s.id] === 'boolean');
    case 'MATCHING': return item.payload.left.every((l) => item.payload.right.some((r) => r.id === item.key?.pairs?.[l.id]));
    default: return item.key != null;
  }
}

/* ---------------- sửa câu trên màn hình soát ---------------- */
/** "3 m = {{b1}} cm" + đáp án → "3 m = [300] cm": đề và đáp án trong một ô chữ. Nhiều cách viết đúng: [0,5 | 1/2]. */
export function fillToText(item: Item): string {
  if (item.type !== 'FILL_IN_PASSAGE') return '';
  return item.payload.passage.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_m, id: string) => `[${(item.key?.blanks?.[id] ?? []).join(' | ')}]`);
}
/** Ngược lại. "[Hình: …]" là chú thích hình, không phải chỗ trống. */
export function textToFill(item: Item, text: string): Item {
  let n = 0;
  const blanks: Record<string, string[]> = {};
  const passage = text.replace(/\[(?!\s*hình\s*:)([^\][]*)\]/giu, (_m, a: string) => { const id = `b${++n}`; blanks[id] = [...new Set(a.split('|').map((x) => x.trim()).filter(Boolean))]; return `{{${id}}}`; });
  return { ...item, type: 'FILL_IN_PASSAGE', payload: { ...(item.type === 'FILL_IN_PASSAGE' ? item.payload : {}), passage }, key: { blanks } } as Item;
}
/** Câu thầy/cô chấm → câu trả lời ngắn cho máy chấm; đáp án lấy ở dòng "Đáp số" (không có thì để thầy/cô điền). */
export function toAuto(q: ExamFileQ, d: { subject: SubjectId; grade: Grade }): ExamFileQ {
  if (q.item) return { ...q, how: 'may' };
  const m = q.essay.guide.match(/đáp\s*số\s*:?\s*(.+)/iu) ?? q.essay.guide.match(/=\s*([^=\n]+?)\s*(?:\(\s*\d+(?:[.,]\d+)?\s*điểm\s*\))?\s*$/iu);
  const ans = m ? tidyAnswer(m[1]!.replace(/\s*\((?!\d+\/)[^)]*\)/g, '')) : '';
  return { ...q, how: 'may', item: makeShort(q.essay.prompt, ans && ans.length <= 60 && !/;/.test(ans) ? alts(ans) : [], d) };
}
/** Điều còn thiếu của một câu (rỗng: xong). */
export function questionProblem(q: ExamFileQ): string {
  if (q.how === 'gv') return q.essay.prompt.trim() ? '' : 'Chưa có đề bài.';
  if (!q.item?.prompt.text.trim()) return 'Chưa có câu hỏi.';
  const c = checkItem(q.item);
  return c.problems[0] ? `${c.problems[0]}.` : q.item.type === 'FILL_IN_PASSAGE' && !Object.keys(q.item.key?.blanks ?? {}).length ? 'Chưa có chỗ trống: đặt đáp án trong ngoặc vuông, ví dụ 3 m = [300] cm.' : hasKey(q.item) ? '' : 'Chưa có đáp án.';
}

/* ---------------- tách ý / gộp ---------------- */
export function splitQuestion(q: ExamFileQ): ExamFileQ[] {
  if (!q.split?.length) return [q];
  const each = q.points / q.split.length;
  const even = Math.abs(each * 4 - Math.round(each * 4)) < 1e-9;
  return q.split.map((s, i) => ({
    ...s, how: 'may', points: even ? each : i === 0 ? r2(q.points - q4(each) * (q.split!.length - 1)) : q4(each), pointsGiven: q.pointsGiven, level: q.level, levelGiven: q.levelGiven,
    notes: s.item && !hasKey(s.item) ? ['Tệp chưa có đáp án câu này.'] : [], whole: q,
  }));
}
/** Gộp lại câu đã tách (bất kì ý nào của câu đó). */
export function joinQuestion(list: ExamFileQ[], q: ExamFileQ): ExamFileQ[] {
  if (!q.whole) return list;
  const w = q.whole;
  const at = list.findIndex((x) => x.whole?.key === w.key);
  return list.filter((x) => x.whole?.key !== w.key).flatMap((x, i) => (i === at ? [w, x] : [x])).concat(at >= list.filter((x) => x.whole?.key !== w.key).length ? [w] : []);
}

/* ---------------- cả tệp ---------------- */
export interface ExamFileOptions { subject: SubjectId; grade: Grade; termId?: Tt27TermId; force?: boolean }

export function parseExamDoc(doc: FileDoc, o: ExamFileOptions): ExamFileResult {
  const all = linesOf(doc.blocks);
  const notes = [...doc.notes];
  // phần đáp án bắt đầu ở đâu
  let seenQ = false;
  let cut = all.length;
  const texts = all.map((l) => l.text || (l.grid ? rowTexts(l.grid.cells[0] ?? []).join(' ') : ''));
  const startsAnswers = (i: number): boolean => {
    const t = texts[i]!;
    if (all[i]!.grid || !ANSWER_HEAD.test(t) || t.length > 140) return false;
    const strong = /hướng\s*dẫn\s*(?:chấm|đánh|cho)|biểu\s*điểm|thang\s*điểm/iu.test(t) || (t === t.toUpperCase() && t.length > 5);
    if (!strong && /[:=]\s*\S/.test(t)) return false;
    if (strong) return true;
    const nx = all.slice(i + 1, i + 5).find((l) => l.text || l.grid);
    return !!nx && (!!nx.grid || isSection(nx.text) || Q_WORD.test(nx.text) || /^(?:(?:câu\s*)?\d{1,2}\s*[.\-:)–]?\s*[A-H](?!\p{L})[\s,;|.]*){2,}/iu.test(nx.text) || /^câu\s+\d+\s+\d+/iu.test(nx.text));
  };
  for (let i = 0; i < all.length; i++) {
    if (!seenQ && (Q_WORD.test(texts[i]!) || Q_NUM.test(texts[i]!))) seenQ = true;
    if (seenQ && startsAnswers(i)) { cut = i; break; }
  }
  // Tệp có nhiều đề: chỉ lấy đề đầu
  let examLines = all.slice(0, cut);
  const heads = examLines.flatMap((l, i) => (/^(?:mã\s*)?đề\s*(?:số\s*)?\d{1,3}\s*$/iu.test(l.text) ? [i] : []));
  if (heads.length >= 2) {
    const [x, y] = heads as [number, number];
    if (examLines.slice(x, y).some((l) => Q_WORD.test(l.text))) { examLines = [...examLines.slice(0, x), ...examLines.slice(x + 1, y)]; notes.push('Tệp có nhiều đề: máy chỉ lấy đề đầu tiên. Đề khác thầy/cô tách ra tệp riêng rồi tải lên.'); }
  }
  const det = detectExamMeta(texts.slice(0, 30));
  const subject = (o.force ? undefined : det.subject) ?? o.subject;
  const grade = (o.force ? undefined : det.grade) ?? o.grade;
  const termId = det.termId ?? o.termId;
  const d = { subject, grade };
  const { qs, readings } = splitExam(examLines);
  if (!qs.length) throw new ExamFileError('Máy không thấy câu hỏi nào trong tệp (mỗi câu cần bắt đầu bằng “Câu 1.”, “Bài 1.” hoặc “1.”). Thầy/cô kiểm tra lại tệp nhé.');
  const answers = cut < all.length ? readAnswers(all.slice(cut)) : new Map<string, Ans[]>();
  const taken = new Set<Ans>();
  const ansFor = (q: RawQ): Ans | undefined => {
    const list = (answers.get(q.no) ?? []).filter((a) => !taken.has(a));
    const hit = list.find((a) => a.part && a.part === q.sec.part) ?? list.find((a) => !a.part || !q.sec.part) ?? (qs.filter((x) => x.no === q.no).length === 1 ? list[0] : undefined);
    if (hit) taken.add(hit);
    return hit;
  };
  const built = qs.map((q) => ({ q, r: build(q, ansFor(q), d) }));

  // điểm: của câu → "mỗi câu 0,5 điểm" → chia đều phần còn lại của phần → mặc định
  let guessed = 0;
  const questions: ExamFileQ[] = built.map(({ q, r }) => {
    let points = r.points;
    let given = points !== undefined;
    if (points === undefined && q.sec.each) { points = q.sec.each; given = true; }
    if (points === undefined && q.sec.total) {
      const mates = built.filter((x) => x.q.sec === q.sec);
      const known = mates.reduce((a, x) => a + (x.r.points ?? 0), 0);
      const n = mates.filter((x) => x.r.points === undefined).length;
      const each = (q.sec.total - known) / n;
      if (each > 0) { points = each; given = Math.abs(each * 4 - Math.round(each * 4)) < 1e-9; }
    }
    if (points === undefined) { points = r.part === 'tn' ? 0.5 : 1; guessed++; }
    const { compute: _c, ...rest } = r;
    void _c;
    return { ...rest, points: q4(points), pointsGiven: given };
  });
  if (guessed) notes.push(`Có ${guessed} câu tệp không ghi điểm: máy tạm đặt 0,5 điểm (trắc nghiệm) và 1 điểm (tự luận).`);
  if (questions.some((q) => !q.levelGiven)) notes.push('Mức 1, 2, 3 của câu do máy tạm đặt. Thầy/cô xem lại nếu cần thống kê theo mức.');

  // Tối đa 5 câu thầy/cô chấm: câu tính toán đã có đáp án thì chuyển sang máy chấm
  const byHand = () => questions.filter((q) => q.how === 'gv');
  if (byHand().length > ESSAY_MAX) {
    const n = byHand().length;
    const calc = (q: ExamFileQ): number => (q.item?.type === 'FILL_IN_PASSAGE' ? 0 : 1);
    for (const q of [...questions].reverse().sort((x, y) => calc(x) - calc(y))) if (byHand().length > ESSAY_MAX && q.how === 'gv' && q.item && hasKey(q.item)) q.how = 'may';
    notes.push(byHand().length > ESSAY_MAX ? `Đề có ${byHand().length} câu thầy/cô chấm, app nhận tối đa ${ESSAY_MAX}. Thầy/cô chuyển bớt sang máy chấm hoặc bỏ bớt câu.` : `Đề có ${n} câu tự luận, app nhận tối đa ${ESSAY_MAX} câu thầy/cô chấm: máy chuyển câu tính toán có sẵn đáp án sang máy chấm.`);
  }
  // Số chỗ trống mỗi ý không đều thì tách từng ý để điểm mỗi ý đúng như tệp ghi
  const out = questions.flatMap((q) => {
    if (q.how !== 'may' || !q.split || q.item?.type !== 'FILL_IN_PASSAGE') return [q];
    const counts = q.split.map((s) => (s.item?.type === 'FILL_IN_PASSAGE' ? Object.keys(s.item.key?.blanks ?? {}).length : 1));
    const each = q.points / q.split.length;
    return new Set(counts).size > 1 && Math.abs(each * 4 - Math.round(each * 4)) < 1e-9 ? splitQuestion(q) : [q];
  });
  const passages = readings.slice(0, 3).flatMap((r, i) => {
    const from = r.from;
    const to = readings[i + 1]?.from ?? qs.length;
    const inSec = qs.slice(from, to).filter((q) => q.sec === qs[from]!.sec);
    const keys = questions.slice(from, from + inSec.length).map((q) => q.key);
    const clean = r.text.filter((l) => !/^(?:đọc thầm|đọc bài|đọc đoạn|dựa vào|em hãy đọc|khoanh|đọc và)/iu.test(l) && !eachPoints(l));
    if (clean.join(' ').split(/\s+/).length < 35) return [];
    const short = clean[0]!.length <= 70 && !/[.!?]$/.test(clean[0]!);
    return [{ passage: passageFromText((short ? clean.slice(1) : clean).join('\n'), short ? clean[0]!.replace(/^(?:bài|đọc)\s*:\s*/iu, '') : 'Bài đọc', uid('doc')), keys }];
  });
  if (!answers.size && !out.some((q) => q.item && hasKey(q.item))) notes.push('Tệp không có phần đáp án: thầy/cô điền đáp án từng câu, hoặc tải thêm tệp đáp án cùng lúc.');
  const title = `Kiểm tra ${SUBJECTS[subject]?.name ?? ''} ${grade}${termId ? ` – ${TT27_TERM_LABEL[termId]}` : ''}`.replace(/\s+/g, ' ');
  return { title, meta: { subject, grade, ...(termId ? { termId } : {}), durationMin: det.durationMin ?? 40 }, questions: out, passages, notes: [...new Set(notes)], hasAnswers: answers.size > 0 };
}

/* ---------------- thành đề ---------------- */
/** Hai câu y hệt nhau cả đáp án (không kể mức, thẻ, mã câu): dùng lại được, khỏi lưu thêm. */
export function sameContent(a: Item, b: Item): boolean {
  const pick = (x: Item): string => JSON.stringify([x.type, x.prompt.text.trim(), x.prompt.image ?? '', x.payload, x.key], (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, y]) => y !== undefined).sort(([p], [q]) => (p < q ? -1 : 1))) : v));
  return pick(a) === pick(b);
}

/** Câu cho ngân hàng: gắn mức, giữ nguyên phần còn lại. */
export const bankItem = (q: ExamFileQ): Item | null => (q.item ? (setItemLevel(q.item, q.level) as Item) : null);

/** Các câu đã soát (câu máy chấm đã có mã câu trong ngân hàng) → đề nháp. */
export function examFromFile(
  r: { title: string; meta: ExamFileResult['meta'] },
  list: (Pick<ExamFileQ, 'key' | 'part' | 'how' | 'essay' | 'points' | 'level'> & { itemId?: string })[],
  o: { classId: string; now?: Date; guard?: Exam['guard'] },
): Exam {
  const now = o.now ?? new Date();
  const auto = list.filter((q) => q.how === 'may');
  const slots = auto.map((q, i) => ({ id: `t${i + 1}`, no: i + 1, rowId: q.part, level: q.level, qtype: q.part, points: q.points, itemId: q.itemId ?? null }));
  const essays: ExamEssay[] = list.filter((q) => q.how === 'gv').map((q, i) => ({
    id: `tl${now.getTime().toString(36)}${i + 1}`, prompt: q.essay.prompt, points: q.points, ...(q.essay.guide.trim() ? { guide: q.essay.guide } : {}), allowText: true, allowFiles: true, lines: q.essay.lines,
  }));
  const base = freeExam({ subject: r.meta.subject, grade: r.meta.grade, classId: o.classId, now, ...(r.meta.termId ? { termId: r.meta.termId } : {}), ...(o.guard ? { guard: o.guard } : {}) });
  return { ...withSlots(base, slots), title: r.title, durationMin: r.meta.durationMin, ...(essays.length ? { essays } : {}) };
}
