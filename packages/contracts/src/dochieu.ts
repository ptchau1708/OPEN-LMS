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
export function passageError(p: Pick<Passage, 'title' | 'body' | 'itemIds' | 'topics'>): string | null {
  if (!p.title?.trim()) return 'Bài đọc cần có tên.';
  if (p.title.trim().length > 150) return 'Tên bài đọc tối đa 150 kí tự.';
  if (!p.body?.trim()) return 'Bài đọc chưa có nội dung.';
  if (p.body.length > PASSAGE_MAX_CHARS) return `Bài đọc tối đa ${PASSAGE_MAX_CHARS.toLocaleString('vi-VN')} kí tự.`;
  if ((p.topics ?? []).length > 3) return 'Chọn tối đa 3 mạch kiến thức.';
  if ((p.itemIds ?? []).length > PASSAGE_MAX_ITEMS) return `Một bài đọc tối đa ${PASSAGE_MAX_ITEMS} câu hỏi.`;
  if (new Set(p.itemIds ?? []).size !== (p.itemIds ?? []).length) return 'Bài đọc có câu hỏi bị lặp.';
  return null;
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
