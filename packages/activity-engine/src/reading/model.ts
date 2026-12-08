/**
 * Mô hình hiển thị bài đọc: đoạn / khổ → dòng → câu → mẩu chữ (từ chú giải, câu trích).
 * Thứ tự câu trùng với passageSentences (đọc dò theo câu tô đúng câu đang đọc).
 */
import { passageBlocks, splitSentences, type Passage } from '@openedu/contracts';

export interface RSeg {
  text: string;
  /** Vị trí từ chú giải (trong passage.glossary) — lần xuất hiện đầu tiên của từ trong bài. */
  gloss?: number;
  /** Thuộc câu trích (bằng chứng). */
  quote?: boolean;
}
export interface RSent {
  idx: number;
  segs: RSeg[];
}
export interface RBlock {
  no: number;
  lines: RSent[][];
}
export interface RModel {
  blocks: RBlock[];
  /** Câu để đọc to theo thứ tự. */
  sentences: { idx: number; block: number; text: string }[];
}

interface Mark {
  block: number;
  line: number;
  start: number;
  end: number;
  gloss?: number;
  quote?: boolean;
}

const WORD = /[\p{L}\p{N}]/u;
const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Vị trí đầu tiên của `term` trong `line` (không phân biệt hoa thường, đúng ranh giới từ). */
function findTerm(line: string, term: string): [number, number] | null {
  const t = term.normalize('NFC').trim();
  if (!t) return null;
  const re = new RegExp(escRe(t).replace(/\s+/g, '\\s+'), 'giu');
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    const a = m.index;
    const b = a + m[0].length;
    if (!WORD.test(line[a - 1] ?? '') && !WORD.test(line[b] ?? '')) return [a, b];
    re.lastIndex = a + 1;
  }
  return null;
}

/** Câu trích → biểu thức dò bỏ qua khác biệt dấu câu / khoảng trắng / ngoặc kép. */
function quoteRe(quote: string): RegExp | null {
  const words = quote.normalize('NFC').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return null;
  return new RegExp(words.map(escRe).join('[^\\p{L}\\p{N}]+'), 'iu');
}

export function buildPassageModel(p: Pick<Passage, 'body' | 'genre' | 'glossary'>, opts: { quote?: string; quoteBlocks?: number[] } = {}): RModel {
  const blocks = passageBlocks(p);
  const poem = p.genre === 'tho';
  const marks: Mark[] = [];
  // Từ chú giải: lần xuất hiện đầu tiên trong bài.
  (p.glossary ?? []).forEach((g, gi) => {
    for (const b of blocks) {
      for (const [li, l] of b.lines.entries()) {
        const hit = findTerm(l.normalize('NFC'), g.term);
        if (hit) {
          const [start, end] = hit;
          if (!marks.some((m) => m.block === b.no && m.line === li && m.start < end && start < m.end)) marks.push({ block: b.no, line: li, start, end, gloss: gi });
          return;
        }
      }
    }
  });
  // Câu trích: trong các đoạn bằng chứng (hoặc cả bài).
  const qre = opts.quote ? quoteRe(opts.quote) : null;
  if (qre) {
    const want = opts.quoteBlocks?.length ? new Set(opts.quoteBlocks) : null;
    outer: for (const b of blocks) {
      if (want && !want.has(b.no)) continue;
      for (const [li, l] of b.lines.entries()) {
        const m = qre.exec(l.normalize('NFC'));
        if (m) { marks.push({ block: b.no, line: li, start: m.index, end: m.index + m[0].length, quote: true }); break outer; }
      }
    }
  }

  let idx = 0;
  const sentences: RModel['sentences'] = [];
  const out: RBlock[] = blocks.map((b) => ({
    no: b.no,
    lines: b.lines.map((raw, li) => {
      const line = raw.normalize('NFC');
      const parts = poem ? [line] : splitSentences(line);
      const lm = marks.filter((m) => m.block === b.no && m.line === li);
      let pos = 0;
      const sents: RSent[] = [];
      for (const part of parts) {
        const s0 = pos;
        const s1 = pos + part.length;
        pos = s1;
        const cuts = new Set<number>([s0, s1]);
        for (const m of lm) {
          if (m.start > s0 && m.start < s1) cuts.add(m.start);
          if (m.end > s0 && m.end < s1) cuts.add(m.end);
        }
        const pts = [...cuts].sort((a, c) => a - c);
        const segs: RSeg[] = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i]!;
          const c = pts[i + 1]!;
          const text = line.slice(a, c);
          if (!text) continue;
          const g = lm.find((m) => m.gloss !== undefined && m.start <= a && c <= m.end);
          const q = lm.some((m) => m.quote && m.start <= a && c <= m.end);
          segs.push({ text, ...(g ? { gloss: g.gloss } : {}), ...(q ? { quote: true } : {}) });
        }
        if (!part.trim()) {
          // khoảng trắng lẻ (không thành câu): gắn vào câu trước
          const last = sents[sents.length - 1];
          if (last) last.segs.push(...segs);
          continue;
        }
        sents.push({ idx, segs });
        sentences.push({ idx, block: b.no, text: part.trim() });
        idx += 1;
      }
      return sents;
    }),
  }));
  return { blocks: out, sentences };
}
