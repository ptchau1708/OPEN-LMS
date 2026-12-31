/**
 * Nhập câu hỏi nhanh (tệp Excel/Word, dán văn bản, AI) — kiểu dùng chung.
 * Mọi nguồn đều cho ra DraftItem[] để GV soát ở MỘT màn hình rồi mới lưu vào ngân hàng.
 */
import {
  cleanOrganizer, ORGANIZER_LIMITS, PASSAGE_BACKGROUND_MAX, uid, type GlossEntry, type Grade, type Item, type ItemBase, type PassageEvidence, type PassageGenre,
  type SubjectId, type TextOrganizer, type TraitSide,
} from '@openedu/contracts';
import type { Term } from '../items/xep';

export type DraftStatus = 'ready' | 'missing-answer' | 'review';
export type DraftSource = 'text' | 'xlsx' | 'docx' | 'ai' | 'manual';

export interface DraftItem {
  /** Id của dòng trên màn hình soát (không phải id câu hỏi). */
  rowId: string;
  item: Item;
  source: DraftSource;
  /** Lí do cần GV xem lại (khối chữ không hiểu được, AI mẫu…). Có giá trị → trạng thái 'review' cho tới khi GV sửa hoặc bấm "Đã xem". */
  review?: string;
  /** Ghi chú nhẹ (không chặn lưu). */
  notes: string[];
  /** Văn bản gốc của khối (để GV đối chiếu). */
  raw?: string;
  /** true: dòng có "Mã câu" trùng một câu đã có → lưu là CẬP NHẬT câu đó. */
  updatesExisting?: boolean;
  /** true: kết quả mẫu của chế độ demo (không phải AI thật). */
  demo?: boolean;
  /** Trường GV/tệp đã ghi rõ — thao tác "đặt cho tất cả" vẫn ghi đè, nhưng mặc định của hộp thoại thì không. */
  given?: { subject?: boolean; grade?: boolean; difficulty?: boolean; term?: boolean };
  /** Gói câu hỏi ghi trong tệp (dòng "Tên gói:" / cột Tên gói) — màn hình soát tạo gói theo tên này. */
  pack?: DraftPack;
  /** Bài đọc (đọc hiểu) của câu: dòng "Bài đọc:" / đoạn văn trước Câu 1 / cột Mã bài đọc. Các câu cùng `key` chung một bài đọc. */
  passage?: DraftPassage;
  /** Dòng "Bằng chứng:" của câu (đoạn chứa câu trả lời + câu trích) — lưu vào bài đọc khi lưu. */
  evidence?: PassageEvidence;
}

/** Bài đọc đọc từ tệp. */
export interface DraftPassage {
  key: string;
  title: string;
  author?: string;
  genre: PassageGenre;
  body: string;
  glossary?: GlossEntry[];
  /** Dòng "Em cần biết:" / "Kiến thức nền:" của bài đọc. */
  background?: string;
  /** "Bản dễ:" / "Bản vừa:" — bài đọc nhiều mức. */
  simpleBody?: string;
  midBody?: string;
  /** "Sơ đồ ý: Trình tự | So sánh: A | B | Nguyên nhân – kết quả" + các dòng "- …". */
  organizer?: TextOrganizer;
  /** "Ảnh: https://…" (Word) / cột Ảnh minh hoạ (Excel). */
  image?: string;
  /** "Luyện đọc to: có". */
  fluency?: boolean;
}

const AUTHOR_LINE = /^\(?\s*((?:theo|trích|trích từ|nguồn|sưu tầm)\b.*?)\s*\)?\.?$/i;
const GENRE_LINE = /^thể\s*loại\s*[:：]\s*(.+)$/i;
const AUTHOR_FIELD = /^(?:tác\s*giả|nguồn)\s*[:：]\s*(.+)$/i;
const GLOSS_HEAD = /^(?:chú\s*giải|giải\s*nghĩa(?:\s*từ)?|từ\s*ngữ|từ\s*khó)\s*[:：]?\s*(.*)$/i;
const GLOSS_LINE = /^[-*•+]?\s*([^:：]{1,60}?)\s*[:：–—-]\s+(.+)$/;
const BACKGROUND_LINE = /^(?:em\s*cần\s*biết|kiến\s*thức\s*nền)\s*[:：]\s*(.+)$/i;
/** Mở phần chú giải (dòng tiêu đề, có thể kèm từ đầu tiên sau dấu hai chấm) — dùng để thoát khỏi phần bản dễ / bản vừa / sơ đồ ý. */
const GLOSS_START = /^(?:chú\s*giải|giải\s*nghĩa(?:\s*từ)?|từ\s*ngữ|từ\s*khó)\s*(?:[:：].*)?$/i;
const SIMPLE_HEAD = /^bản\s*dễ(?:\s*\([^)]*\))?\s*[:：]\s*(.*)$/i;
const MID_HEAD = /^bản\s*vừa(?:\s*\([^)]*\))?\s*[:：]\s*(.*)$/i;
const ORG_HEAD = /^sơ\s*đồ(?:\s*ý)?\s*[:：]\s*(.+)$/i;
const IMAGE_LINE = /^(?:ảnh|hình|tranh)(?:\s*minh\s*hoạ|\s*minh\s*họa)?\s*[:：]\s*(https:\/\/\S+)$/i;
const FLUENCY_LINE = /^luyện\s*đọc\s*to\s*[:：]\s*(.+)$/i;
const ARROW = /\s*(?:→|->|=>)\s*/;
const yes = (v: string): boolean => /^(có|co|x|yes|bật|bat|1|true|đúng)$/i.test(v.trim());

/** Bỏ gạch đầu dòng / số thứ tự đầu dòng ("- ", "• ", "1. ", "Bước 1:"). */
const bullet = (l: string): string => l.replace(/^(?:[-*•+]\s*|\d{1,2}[.)]\s+|bước\s*\d{1,2}\s*[:：.]\s*)/i, '').trim();

/**
 * Sơ đồ ý từ chữ (mẫu Word, ô Excel):
 *   "Trình tự" + mỗi dòng một bước;  "So sánh: Mèo | Chó" + "- đặc điểm → Mèo / Chó / Cả hai";
 *   "Nguyên nhân – kết quả" + "- nguyên nhân → kết quả". Không đủ → undefined.
 */
export function organizerFromText(head: string, lines: string[]): TextOrganizer | undefined {
  const h = head.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const items = lines.map(bullet).filter(Boolean);
  if (/trinh\s*tu/.test(h)) return cleanOrganizer({ kind: 'trinh-tu', steps: items.slice(0, ORGANIZER_LIMITS.steps[1]) }) ?? undefined;
  if (/nguyen\s*nhan|ket\s*qua/.test(h)) {
    const pairs = items.map((l) => l.split(ARROW)).filter((p) => p.length === 2 && p[0]!.trim() && p[1]!.trim())
      .map((p) => ({ cause: p[0]!.trim(), effect: p[1]!.trim() })).slice(0, ORGANIZER_LIMITS.pairs[1]);
    return cleanOrganizer({ kind: 'nguyen-nhan', pairs }) ?? undefined;
  }
  if (/so\s*sanh/.test(h)) {
    const rest = head.replace(/^[^:：]*[:：]/, '').trim();
    const sides = (rest.includes('|') ? rest.split('|') : rest.split(/\s+(?:và|với|\/)\s+/i)).map((x) => x.trim()).filter(Boolean);
    if (sides.length !== 2) return undefined;
    const f = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
    const traits = items.map((l) => l.split(ARROW)).filter((p) => p.length === 2 && p[0]!.trim()).map((p) => {
      const s = f(p[1]!);
      const side: TraitSide | null = s === f(sides[0]!) || s === 'a' ? 'a' : s === f(sides[1]!) || s === 'b' ? 'b' : /ca\s*hai|giong|chung/.test(s) ? 'ca-hai' : null;
      return side ? { text: p[0]!.trim(), side } : null;
    }).filter((x): x is { text: string; side: TraitSide } => !!x).slice(0, ORGANIZER_LIMITS.traits[1]);
    return cleanOrganizer({ kind: 'so-sanh', sides: [sides[0]!, sides[1]!], traits }) ?? undefined;
  }
  return undefined;
}

/** Nội dung một bản (bản dễ / bản vừa): như bản đầy đủ — văn xuôi mỗi dòng một đoạn; thơ giữ dòng trống giữa các khổ. */
export function versionText(lines: string[], genre: PassageGenre): string {
  const b = [...lines];
  while (b.length && !b[0]!.trim()) b.shift();
  while (b.length && !b[b.length - 1]!.trim()) b.pop();
  return genre === 'tho' ? b.join('\n').replace(/\n{3,}/g, '\n\n').trim() : b.map((l) => l.trim()).filter(Boolean).join('\n');
}

/** "thơ" / "văn xuôi" / "văn bản thông tin" → thể loại. */
export function genreOf(v: string): PassageGenre | null {
  const f = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();
  if (/\btho\b/.test(f)) return 'tho';
  if (/thong tin/.test(f)) return 'thong-tin';
  if (/van xuoi|truyen|mieu ta|ke chuyen/.test(f)) return 'van-xuoi';
  return null;
}

/**
 * Đoạn văn → bài đọc: nhận dòng "Thể loại:", "Tác giả: / Nguồn:", dòng cuối "(Theo …)", phần "Chú giải:" (- từ: nghĩa).
 * Đợt 3: "Bản dễ:" / "Bản vừa:" (các dòng dưới tới mục kế tiếp), "Sơ đồ ý: …" (+ các dòng "- …"), "Ảnh: https://…", "Luyện đọc to: có".
 * Không ghi thể loại: nhiều dòng ngắn → thơ, còn lại văn xuôi.
 */
export function passageFromText(text: string, title: string, key: string): DraftPassage {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());
  const body: string[] = [];
  const glossary: GlossEntry[] = [];
  let genre: PassageGenre | null = null;
  let author: string | undefined;
  let background: string | undefined;
  let inGloss = false;
  let sec: 'body' | 'simple' | 'mid' | 'org' = 'body';
  const simple: string[] = [];
  const mid: string[] = [];
  const org: string[] = [];
  let orgHead = '';
  let image: string | undefined;
  let fluency: boolean | undefined;
  for (const l of lines) {
    const sh = l.match(SIMPLE_HEAD) ?? l.match(MID_HEAD);
    if (sh) {
      sec = SIMPLE_HEAD.test(l) ? 'simple' : 'mid';
      inGloss = false;
      if (sh[1]!.trim()) (sec === 'simple' ? simple : mid).push(sh[1]!.trim());
      continue;
    }
    const oh = l.match(ORG_HEAD);
    if (oh) { sec = 'org'; inGloss = false; orgHead = oh[1]!.trim(); continue; }
    const im = l.match(IMAGE_LINE);
    if (im) { image = im[1]; continue; }
    const fl = l.match(FLUENCY_LINE);
    if (fl) { fluency = yes(fl[1]!); continue; }
    if (sec !== 'body' && !GLOSS_START.test(l) && !BACKGROUND_LINE.test(l) && !GENRE_LINE.test(l) && !AUTHOR_FIELD.test(l)) {
      (sec === 'simple' ? simple : sec === 'mid' ? mid : org).push(l);
      continue;
    }
    if (GLOSS_START.test(l)) sec = 'body';
    const bg = l.match(BACKGROUND_LINE);
    if (bg) { background = bg[1].trim().slice(0, PASSAGE_BACKGROUND_MAX); continue; }
    const g = l.match(GENRE_LINE);
    if (g) { genre = genreOf(g[1]) ?? genre; continue; }
    const a = l.match(AUTHOR_FIELD);
    if (a) { author = a[1].trim(); continue; }
    const gh = !inGloss ? l.match(GLOSS_HEAD) : null;
    if (gh && (gh[1] === '' || GLOSS_LINE.test(gh[1]))) {
      inGloss = true;
      const first = gh[1] ? gh[1].match(GLOSS_LINE) : null;
      if (first) glossary.push({ term: first[1].trim(), meaning: first[2].trim() });
      continue;
    }
    if (inGloss) {
      const m = l.match(GLOSS_LINE);
      if (m) { glossary.push({ term: m[1].trim(), meaning: m[2].trim() }); continue; }
      if (!l) continue;
      inGloss = false;
    }
    body.push(l);
  }
  // dòng nguồn ở cuối bài
  while (body.length && !body[body.length - 1]) body.pop();
  const last = body[body.length - 1];
  const am = last ? last.match(AUTHOR_LINE) : null;
  if (am && last.length <= 120 && (/^\(/.test(last) || /^(theo|trích|nguồn|sưu tầm)\b/i.test(last))) {
    author ??= am[1].replace(/^\(|\)$/g, '').trim();
    body.pop();
  }
  while (body.length && !body[0]) body.shift();
  while (body.length && !body[body.length - 1]) body.pop();
  const nonEmpty = body.filter(Boolean);
  const looksPoem = nonEmpty.length >= 4 && nonEmpty.filter((l) => l.length <= 50).length >= nonEmpty.length * 0.75;
  const g2 = genre ?? (looksPoem ? 'tho' : 'van-xuoi');
  // văn xuôi: bỏ dòng trống (mỗi dòng một đoạn); thơ: giữ một dòng trống giữa các khổ
  const text2 = g2 === 'tho' ? body.join('\n').replace(/\n{3,}/g, '\n\n') : nonEmpty.join('\n');
  const simpleBody = versionText(simple, g2);
  const midBody = versionText(mid, g2);
  const organizer = orgHead ? organizerFromText(orgHead, org) : undefined;
  return {
    key, title: title.trim() || 'Bài đọc', genre: g2, body: text2, ...(author ? { author } : {}), ...(glossary.length ? { glossary } : {}), ...(background ? { background } : {}),
    ...(simpleBody ? { simpleBody } : {}), ...(midBody ? { midBody } : {}), ...(organizer ? { organizer } : {}), ...(image ? { image } : {}), ...(fluency ? { fluency } : {}),
  };
}

/** Gói ghi trong tệp: tên + mạch kiến thức (chữ như tệp ghi; màn hình soát đối chiếu với danh mục mạch). */
export interface DraftPack {
  title: string;
  topics: string[];
}

/** "Số thập phân; Các phép tính với số thập phân" → danh sách mạch (ngăn bằng ; hoặc |, không có thì bằng dấu phẩy). */
export function splitTopics(v: string): string[] {
  const t = String(v ?? '').trim();
  if (!t) return [];
  const parts = /[;|\n]/.test(t) ? t.split(/\s*[;|\n]\s*/) : t.split(/\s*,\s*/);
  return [...new Set(parts.map((x) => x.trim().replace(/\.$/, '')).filter(Boolean))];
}

export interface ImportDefaults {
  grade: Grade;
  subject: SubjectId;
  difficulty?: ItemBase['difficulty'];
  skills?: string[];
  /** Học kì chung của cả tệp / gói (dòng "Học kì: 2" ở đầu). */
  term?: Term;
}

export const DEFAULT_IMPORT: ImportDefaults = { grade: 5, subject: 'toan' };

export const DIFFICULTY_LABEL: Record<NonNullable<ItemBase['difficulty']>, string> = {
  'nhan-biet': 'Nhận biết',
  'ket-noi': 'Kết nối',
  'van-dung': 'Vận dụng',
};

export const STATUS_LABEL: Record<DraftStatus, string> = {
  ready: 'Sẵn sàng',
  'missing-answer': 'Thiếu đáp án',
  review: 'Cần xem lại',
};

export function newRowId(): string {
  return uid('row');
}

export const letterId = (i: number): string => String.fromCharCode(97 + i);

/** Dựng nhanh các dạng thường gặp (dùng chung cho bộ đọc văn bản, Excel, lưới gõ nhanh). */
export function makeMcq(prompt: string, options: string[], correct: number[], d: ImportDefaults, forceMulti = false): Item {
  const opts = options.map((text, i) => ({ id: letterId(i), text }));
  const base = { id: uid('it'), grade: d.grade, subject: d.subject, prompt: { text: prompt }, stars: 1 };
  const ids = correct.filter((i) => i >= 0 && i < opts.length).map(letterId);
  if (forceMulti || ids.length > 1) return { ...base, type: 'MCQ_MULTIPLE', payload: { options: opts, columns: 1 }, key: { correct: ids } };
  return { ...base, type: 'MCQ', payload: { options: opts, columns: 1 }, key: { correct: ids[0] ?? '' } };
}

const UNITS = ['mm', 'cm', 'dm', 'm', 'km', 'g', 'kg', 'tạ', 'tấn', 'yến', 'ml', 'l', 'lít', 'giờ', 'phút', 'giây', 'ngày', 'tuần', 'tháng', 'năm', 'đồng', 'cm2', 'dm2', 'm2', 'km2', 'cm²', 'dm²', 'm²', 'km²', 'cm3', 'dm3', 'm3', 'cm³', 'dm³', 'm³', '%', '°', '°C', 'độ'];
/** Số nguyên có thể cách nhóm nghìn: 5 400 000. */
const NUM = /^-?(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d+)?$/;

/** "25 cm" → { value: '25', unit: 'cm' }; không phải số + đơn vị quen thuộc → null. */
export function splitUnit(answer: string): { value: string; unit: string } | null {
  const m = answer.trim().match(/^(-?(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d+)?(?:\/\d+)?)\s*([^\d\s].*)$/);
  if (!m) return null;
  const unit = m[2].trim().replace(/\.$/, '');
  return UNITS.some((u) => u.toLowerCase() === unit.toLowerCase()) ? { value: m[1], unit } : null;
}

export function makeShort(prompt: string, answers: string[], d: ImportDefaults, unit?: string): Item {
  let accepted = answers.map((a) => a.trim()).filter(Boolean);
  let u = unit?.trim() || undefined;
  if (!u && accepted.length === 1) {
    const s = splitUnit(accepted[0]);
    if (s) {
      accepted = [s.value];
      u = s.unit;
    }
  }
  const numeric = accepted.length > 0 && accepted.every((a) => NUM.test(a));
  return {
    id: uid('it'), type: 'SHORT_ANSWER', grade: d.grade, subject: d.subject, prompt: { text: prompt }, stars: 1,
    payload: { ...(numeric ? { inputMode: 'numeric' as const } : {}), ...(u ? { unit: u } : {}) },
    key: { accepted },
  };
}

export const TRUE_FALSE = ['Đúng', 'Sai'] as const;

export function makeTrueFalse(prompt: string, answer: boolean | null, d: ImportDefaults): Item {
  return makeMcq(prompt, [...TRUE_FALSE], answer === null ? [] : [answer ? 0 : 1], d);
}

export function isTrueFalse(item: Item): boolean {
  return item.type === 'MCQ' && item.payload.options.length === 2 && item.payload.options[0].text === 'Đúng' && item.payload.options[1].text === 'Sai';
}

export function applyDefaults(item: Item, d: ImportDefaults): Item {
  const out = { ...item } as Item;
  if (d.difficulty && !out.difficulty) out.difficulty = d.difficulty;
  if (d.skills?.length && !out.skills?.length) out.skills = [...d.skills];
  return out;
}
