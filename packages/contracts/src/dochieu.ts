/**
 * Đọc hiểu (Tiếng Việt) — docs/DOC_HIEU.md.
 * Bài đọc là một phần RIÊNG: tên bài, tác giả / nguồn, thể loại, nội dung (chia đoạn / khổ thơ), chú giải từ khó.
 * Câu hỏi đọc hiểu vẫn là câu của ngân hàng (chấm riêng từng câu); bài đọc giữ danh sách câu theo thứ tự (`itemIds`).
 * Một câu thuộc tối đa một bài đọc. Câu đi đâu (gói câu hỏi, bài giao…) thì bài đọc đi theo đó.
 */
import type { Grade, Item } from './items';
import type { SubjectId } from './subjects';

export type PassageGenre = 'van-xuoi' | 'tho' | 'thong-tin';
export const PASSAGE_GENRE_LABEL: Record<PassageGenre, string> = { 'van-xuoi': 'Văn xuôi', tho: 'Thơ', 'thong-tin': 'Văn bản thông tin' };

export interface GlossEntry {
  term: string;
  meaning: string;
}

/**
 * Bằng chứng trong bài đọc cho một câu hỏi: đoạn / khổ chứa câu trả lời (đánh số từ 1) + câu trích (không bắt buộc).
 * HS đang làm bài (khi bài cho xem gợi ý) chỉ thấy số đoạn; câu trích chỉ trả về khi em được xem đáp án.
 */
export interface PassageEvidence {
  blocks: number[];
  quote?: string;
}

export interface Passage {
  id: string;
  title: string;
  /** "Theo Hà Ân", "Trích …", "Nguồn: …" — ghi như sách. */
  author?: string;
  genre: PassageGenre;
  /**
   * Nội dung. Văn xuôi / văn bản thông tin: mỗi dòng (không rỗng) là một đoạn.
   * Thơ: mỗi dòng là một dòng thơ, dòng trống ngăn các khổ.
   */
  body: string;
  image?: string;
  glossary?: GlossEntry[];
  /** "Em cần biết" — kiến thức nền ngắn hiện trên đầu bài đọc (không bắt buộc). */
  background?: string;
  /** Khởi động từ ngữ trước khi đọc: nối từ khó với nghĩa (cần ≥ 2 từ chú giải). */
  warmup?: boolean;
  /** Bằng chứng của từng câu hỏi (theo id câu). */
  evidence?: Record<string, PassageEvidence>;
  subject: SubjectId;
  grade: Grade;
  /** Mạch kiến thức (0–3). */
  topics: string[];
  /** Câu hỏi đọc hiểu theo thứ tự làm. */
  itemIds: string[];
  note?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
  /** Số gói câu hỏi có câu của bài đọc này (GV). */
  packs?: number;
}

export type PassageInput = Omit<Passage, 'id' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt' | 'packs'> & { id?: string };

export const PASSAGE_MAX_CHARS = 20_000;
export const PASSAGE_MAX_ITEMS = 30;
export const PASSAGE_BACKGROUND_MAX = 600;
export const EVIDENCE_QUOTE_MAX = 300;
/** Số cặp tối đa của trò khởi động từ ngữ. */
export const WARMUP_MAX_PAIRS = 6;

/** Đoạn (văn xuôi) hoặc khổ thơ, đánh số từ 1. */
export interface PassageBlock {
  no: number;
  lines: string[];
}

/** Chia nội dung thành đoạn / khổ để hiển thị có số thứ tự. */
export function passageBlocks(p: Pick<Passage, 'body' | 'genre'>): PassageBlock[] {
  const raw = String(p.body ?? '').replace(/\r\n?/g, '\n');
  if (p.genre === 'tho') {
    return raw.split(/\n\s*\n/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean)).filter((l) => l.length).map((lines, i) => ({ no: i + 1, lines }));
  }
  return raw.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => ({ no: i + 1, lines: [l] }));
}

/** Số chữ (tiếng) của bài đọc. */
export function passageWords(p: Pick<Passage, 'body'>): number {
  return String(p.body ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export type PassageLength = 'ngan' | 'vua' | 'dai';
export const PASSAGE_LENGTH_LABEL: Record<PassageLength, string> = { ngan: 'Ngắn (dưới 150 chữ)', vua: 'Vừa (150–300 chữ)', dai: 'Dài (trên 300 chữ)' };
export const passageLength = (p: Pick<Passage, 'body'>): PassageLength => {
  const n = passageWords(p);
  return n < 150 ? 'ngan' : n <= 300 ? 'vua' : 'dai';
};

/** Câu đọc cho máy đọc to cả bài. */
export function passageSpeech(p: Pick<Passage, 'title' | 'author' | 'body' | 'genre'>): string {
  const blocks = passageBlocks(p).map((b) => b.lines.join(p.genre === 'tho' ? ', ' : ' '));
  return [p.title, ...blocks, p.author ?? ''].filter(Boolean).join('. ').replace(/\.\s*\./g, '.');
}

/** Lỗi khi lưu bài đọc (null = hợp lệ). */
export function passageError(p: Pick<Passage, 'title' | 'body' | 'itemIds' | 'topics'> & Partial<Pick<Passage, 'background'>>): string | null {
  if (!p.title?.trim()) return 'Bài đọc cần có tên.';
  if (p.title.trim().length > 150) return 'Tên bài đọc tối đa 150 kí tự.';
  if (!p.body?.trim()) return 'Bài đọc chưa có nội dung.';
  if (p.body.length > PASSAGE_MAX_CHARS) return `Bài đọc tối đa ${PASSAGE_MAX_CHARS.toLocaleString('vi-VN')} kí tự.`;
  if ((p.topics ?? []).length > 3) return 'Chọn tối đa 3 mạch kiến thức.';
  if ((p.itemIds ?? []).length > PASSAGE_MAX_ITEMS) return `Một bài đọc tối đa ${PASSAGE_MAX_ITEMS} câu hỏi.`;
  if (new Set(p.itemIds ?? []).size !== (p.itemIds ?? []).length) return 'Bài đọc có câu hỏi bị lặp.';
  if ((p.background ?? '').trim().length > PASSAGE_BACKGROUND_MAX) return `Phần "Em cần biết" tối đa ${PASSAGE_BACKGROUND_MAX} kí tự.`;
  return null;
}

/* ============================ câu trong bài, bằng chứng ============================ */

/** Gộp khoảng trắng, chuẩn NFC, chữ thường — để dò câu trích trong bài. */
export const foldQuote = (s: string): string => String(s ?? '').normalize('NFC').replace(/[“”"«»]/g, '').replace(/…|\.\.\./g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Chia một dòng (đoạn văn) thành câu, GIỮ nguyên mọi kí tự (nối lại bằng '' ra đúng dòng cũ).
 * Câu kết thúc ở . ! ? … (kèm dấu đóng ngoặc / ngoặc kép) rồi khoảng trắng; dấu chấm trong số (3.5) không ngắt.
 */
export function splitSentences(line: string): string[] {
  const s = String(line ?? '');
  const out: string[] = [];
  let start = 0;
  const re = /([.!?…]+)(["”’»)\]]*)(\s+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const end = m.index + m[0].length;
    const before = s[m.index - 1] ?? '';
    const after = s[end] ?? '';
    if (m[1] === '.' && /\d/.test(before) && /\d/.test(after)) continue;
    if (s.slice(start, m.index).trim()) { out.push(s.slice(start, end)); start = end; }
  }
  if (start < s.length) {
    if (s.slice(start).trim() || !out.length) out.push(s.slice(start));
    else out[out.length - 1] += s.slice(start);
  }
  return out;
}

/** Câu đọc to theo thứ tự (đọc dò theo câu): mỗi câu văn xuôi / mỗi dòng thơ. */
export function passageSentences(p: Pick<Passage, 'body' | 'genre'>): { block: number; line: number; text: string }[] {
  const out: { block: number; line: number; text: string }[] = [];
  for (const b of passageBlocks(p)) {
    b.lines.forEach((l, li) => {
      const parts = p.genre === 'tho' ? [l] : splitSentences(l);
      for (const t of parts) if (t.trim()) out.push({ block: b.no, line: li, text: t.trim() });
    });
  }
  return out;
}

/** Đoạn / khổ chứa câu trích (số từ 1), hoặc 0 nếu không thấy. */
export function quoteBlock(p: Pick<Passage, 'body' | 'genre'>, quote: string): number {
  const q = foldQuote(quote);
  if (!q) return 0;
  for (const b of passageBlocks(p)) if (foldQuote(b.lines.join(' ')).includes(q)) return b.no;
  return 0;
}

/** Bằng chứng hợp lệ để lưu: đoạn trong khoảng 1..số đoạn (bỏ trùng, tăng dần, tối đa 5), câu trích ≤ 300 kí tự. Bỏ câu không thuộc bài. */
export function cleanEvidence(p: Pick<Passage, 'body' | 'genre' | 'itemIds'> & { evidence?: Record<string, PassageEvidence> }): Record<string, PassageEvidence> {
  const n = passageBlocks(p).length;
  const out: Record<string, PassageEvidence> = {};
  for (const id of p.itemIds) {
    const e = p.evidence?.[id];
    if (!e) continue;
    const blocks = [...new Set((e.blocks ?? []).map(Number).filter((x) => Number.isInteger(x) && x >= 1 && x <= n))].sort((a, b) => a - b).slice(0, 5);
    const quote = String(e.quote ?? '').replace(/\s+/g, ' ').trim().slice(0, EVIDENCE_QUOTE_MAX);
    if (!blocks.length && !quote) continue;
    out[id] = { blocks, ...(quote ? { quote } : {}) };
  }
  return out;
}

/**
 * Dòng "Bằng chứng:" trong tệp Word → bằng chứng. Nhận: "đoạn 2", "đoạn 2, 3", "khổ 1–2", "đoạn 2: Bà em dậy…",
 * "đoạn 4 — “Mỗi hạt gạo…”", hoặc chỉ câu trích trong ngoặc kép. Không đọc được → null.
 */
export function parseEvidence(v: string): PassageEvidence | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const qm = s.match(/[“"«]([^”"»]+)[”"»]/);
  let quote = qm ? qm[1]!.trim() : '';
  let head = qm ? s.slice(0, qm.index) : s;
  if (!qm) {
    // dấu ngăn giữa số đoạn và câu trích: ":" hoặc gạch ngang — gạch nối hai số ("1–2") là khoảng đoạn, không phải dấu ngăn
    const sep = [...head.matchAll(/\s*[:：—–]\s*|\s+-\s+/g)].find((m) => !/^\d/.test(head.slice((m.index ?? 0) + m[0].length)));
    if (sep && sep.index !== undefined && /\d/.test(head.slice(0, sep.index))) {
      quote = head.slice(sep.index + sep[0].length).trim();
      head = head.slice(0, sep.index);
    } else if (!/^\s*(?:đoạn|khổ|doan|kho)?\s*\d/i.test(head)) {
      quote = head.trim();
      head = '';
    }
  }
  const blocks: number[] = [];
  for (const m of head.matchAll(/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/g)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let x = Math.min(a, b); x <= Math.max(a, b) && blocks.length < 5; x++) if (x >= 1 && !blocks.includes(x)) blocks.push(x);
  }
  quote = quote.replace(/^[“"«]|[”"»]$/g, '').replace(/\s+/g, ' ').trim().slice(0, EVIDENCE_QUOTE_MAX);
  if (!blocks.length && !quote) return null;
  return { blocks: blocks.sort((a, b) => a - b), ...(quote ? { quote } : {}) };
}

/* ============================ kĩ năng đọc (PIRLS) ============================ */

/**
 * 4 quá trình đọc hiểu (khung PIRLS) — gắn vào câu bằng tag `kn:…`:
 *   tim  Tìm thông tin nêu trực tiếp trong bài
 *   suy  Suy luận đơn giản (điều bài không nói thẳng)
 *   tong Hiểu ý, tổng hợp (ý chính, nối các ý, hiểu nhân vật)
 *   danh Đánh giá, liên hệ (nhận xét nội dung / cách viết, liên hệ bản thân)
 */
export type ReadingSkill = 'tim' | 'suy' | 'tong' | 'danh';
export const READING_SKILLS: readonly ReadingSkill[] = ['tim', 'suy', 'tong', 'danh'];
export const READING_SKILL_LABEL: Record<ReadingSkill, string> = { tim: 'Tìm thông tin', suy: 'Suy luận', tong: 'Hiểu ý, tổng hợp', danh: 'Đánh giá, liên hệ' };
export const READING_SKILL_SHORT: Record<ReadingSkill, string> = { tim: 'Tìm', suy: 'Suy luận', tong: 'Tổng hợp', danh: 'Đánh giá' };
export const READING_SKILL_HINT: Record<ReadingSkill, string> = {
  tim: 'Thông tin nói thẳng trong bài (ai, cái gì, ở đâu, khi nào)',
  suy: 'Suy ra điều bài không nói thẳng (vì sao, cảm xúc, nghĩa của từ)',
  tong: 'Nêu ý chính, nối các ý, hiểu nhân vật, sắp xếp sự việc',
  danh: 'Nhận xét nội dung / cách viết, nêu ý kiến, liên hệ bản thân',
};
export const READING_SKILL_TAG = 'kn:';
const SKILL_SET = new Set<string>(READING_SKILLS);

/** Kĩ năng đọc của câu (tag `kn:…`), hoặc undefined. */
export function itemSkill(it: { tags?: string[] }): ReadingSkill | undefined {
  for (const t of it.tags ?? []) if (t.startsWith(READING_SKILL_TAG) && SKILL_SET.has(t.slice(3))) return t.slice(3) as ReadingSkill;
  return undefined;
}

/** Đặt (hoặc bỏ) kĩ năng đọc trong danh sách tag. */
export function withSkillTag(tags: string[] | undefined, skill: ReadingSkill | undefined): string[] {
  const rest = (tags ?? []).filter((t) => !t.startsWith(READING_SKILL_TAG));
  return skill ? [...rest, `${READING_SKILL_TAG}${skill}`] : rest;
}

const foldVi = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

/** Chữ thầy/cô ghi (Word: "Kĩ năng đọc: Suy luận") → kĩ năng. Nhận cả số 1–4, "tìm thông tin", "đánh giá"… */
export function parseReadingSkill(v: string): ReadingSkill | undefined {
  const f = foldVi(v).replace(/^kn:/, '');
  if (!f) return undefined;
  if (SKILL_SET.has(f)) return f as ReadingSkill;
  if (/^[1-4]$/.test(f)) return READING_SKILLS[Number(f) - 1];
  if (/tim|truy xuat|nhan biet thong tin|thong tin truc tiep/.test(f)) return 'tim';
  if (/suy/.test(f)) return 'suy';
  if (/tong hop|hieu y|y chinh|giai thich|ket noi/.test(f)) return 'tong';
  if (/danh gia|lien he|nhan xet|van dung|phan hoi/.test(f)) return 'danh';
  return undefined;
}

export type SkillCounts = Record<ReadingSkill | 'none', number>;
export function skillCounts(items: { tags?: string[] }[]): SkillCounts {
  const c: SkillCounts = { tim: 0, suy: 0, tong: 0, danh: 0, none: 0 };
  for (const it of items) c[itemSkill(it) ?? 'none'] += 1;
  return c;
}

/** Nhắc thầy/cô khi bộ câu của một bài đọc lệch kĩ năng (PIRLS gợi ý ~20% tìm · 30% suy luận · 30% tổng hợp · 20% đánh giá). */
export function skillWarnings(c: SkillCounts): string[] {
  const tagged = c.tim + c.suy + c.tong + c.danh;
  const total = tagged + c.none;
  const out: string[] = [];
  if (!total) return out;
  if (!tagged) return total >= 2 ? ['Chưa gắn kĩ năng đọc cho câu nào — gắn để biết bộ câu có cân đối không và xem kết quả theo kĩ năng.'] : [];
  if (c.none) out.push(`Còn ${c.none} câu chưa gắn kĩ năng đọc.`);
  if (tagged >= 3 && c.tim / tagged > 0.6) out.push('Hơn 60% là câu tìm thông tin — nên thêm câu suy luận, hiểu ý, đánh giá để luyện đọc sâu.');
  if (tagged >= 4 && c.suy + c.tong === 0) out.push('Chưa có câu suy luận / hiểu ý — học sinh cần luyện suy ra điều bài không nói thẳng.');
  if (tagged >= 4 && c.danh === 0) out.push('Chưa có câu đánh giá, liên hệ — nên có ít nhất 1 câu để học sinh nêu ý kiến của mình.');
  if (tagged >= 3 && c.tim === 0) out.push('Chưa có câu tìm thông tin — nên có 1–2 câu dễ mở đầu để học sinh đọc chậm cũng làm được.');
  return out;
}

/** Kết quả một kĩ năng: tổng số câu và tổng điểm (mỗi câu 0..1). */
export interface ReadingSkillStat {
  skill: ReadingSkill;
  total: number;
  score: number;
}
/** Dưới mức này (tỉ lệ đúng) là cần hỗ trợ. */
export const SKILL_WEAK = 0.5;
export const skillPct = (s: Pick<ReadingSkillStat, 'total' | 'score'>): number => (s.total ? Math.round((s.score / s.total) * 100) : 0);

/** Gộp kết quả từng câu (id → 0..1) theo kĩ năng của câu. Câu chưa gắn kĩ năng bỏ qua. */
export function skillStats(results: Record<string, number>, skillOf: (itemId: string) => ReadingSkill | undefined): ReadingSkillStat[] {
  const m = new Map<ReadingSkill, ReadingSkillStat>();
  for (const [id, f] of Object.entries(results)) {
    const k = skillOf(id);
    if (!k) continue;
    const s = m.get(k) ?? { skill: k, total: 0, score: 0 };
    s.total += 1;
    s.score += Math.max(0, Math.min(1, Number(f) || 0));
    m.set(k, s);
  }
  return READING_SKILLS.filter((k) => m.has(k)).map((k) => ({ ...m.get(k)!, score: Math.round(m.get(k)!.score * 100) / 100 }));
}

/** Nhóm cần hỗ trợ theo kĩ năng: em có tỉ lệ đúng < 50% ở kĩ năng đó. */
export function skillSupportGroups<T extends { studentId: string; name: string }>(rows: (T & { stats: ReadingSkillStat[] })[]): { skill: ReadingSkill; students: (T & { pct: number })[] }[] {
  return READING_SKILLS.map((k) => ({
    skill: k,
    students: rows.flatMap((r) => {
      const s = r.stats.find((x) => x.skill === k);
      return s && s.total > 0 && s.score / s.total < SKILL_WEAK ? [{ ...r, pct: skillPct(s) }] : [];
    }).sort((a, b) => a.pct - b.pct),
  })).filter((g) => g.students.length > 0);
}

/** Một nhóm câu liền nhau: cùng một bài đọc, hoặc câu không có bài đọc (passage undefined). */
export interface PassageGroup<T extends { id: string } = Item> {
  passage?: Passage;
  items: T[];
  /** Vị trí (0-based) của câu đầu nhóm trong danh sách gốc. */
  start: number;
}

/**
 * Nhóm câu theo bài đọc, GIỮ thứ tự gốc: câu của cùng bài đọc đứng liền nhau thì thành một nhóm.
 * (Gói câu hỏi đã sắp câu của một bài đọc liền nhau; nếu bị xen thì thành nhiều nhóm cùng bài đọc.)
 */
export function groupByPassage<T extends { id: string }>(items: T[], passages: Passage[]): PassageGroup<T>[] {
  const of = new Map<string, Passage>();
  for (const p of passages) for (const id of p.itemIds) if (!of.has(id)) of.set(id, p);
  const out: PassageGroup<T>[] = [];
  items.forEach((it, i) => {
    const p = of.get(it.id);
    const last = out[out.length - 1];
    if (last && last.passage?.id === p?.id) last.items.push(it);
    else out.push({ ...(p ? { passage: p } : {}), items: [it], start: i });
  });
  return out;
}

/** Sắp lại danh sách id: câu của cùng bài đọc đứng liền nhau, theo thứ tự trong bài đọc, ở vị trí câu đầu tiên của bài. */
export function orderByPassage(ids: string[], passages: Passage[]): string[] {
  const of = new Map<string, Passage>();
  for (const p of passages) for (const id of p.itemIds) if (!of.has(id)) of.set(id, p);
  const out: string[] = [];
  const done = new Set<string>();
  for (const id of ids) {
    if (done.has(id)) continue;
    const p = of.get(id);
    if (!p) { out.push(id); done.add(id); continue; }
    for (const x of p.itemIds) if (ids.includes(x) && !done.has(x)) { out.push(x); done.add(x); }
  }
  return out;
}

export interface PassageFilter {
  grade?: Grade;
  subject?: SubjectId;
}

export interface DocHieuService {
  /** GV: danh sách bài đọc (mới sửa trước). */
  list(f?: PassageFilter): Promise<Passage[]>;
  get(id: string): Promise<Passage>;
  save(p: PassageInput): Promise<Passage>;
  /** Xoá bài đọc (câu hỏi vẫn còn trong ngân hàng, trở thành câu thường). */
  remove(id: string): Promise<void>;
  /** Bài đọc của các câu (ai đăng nhập cũng gọi được; bài đọc không có đáp án). */
  forItems(itemIds: string[]): Promise<Passage[]>;
}
