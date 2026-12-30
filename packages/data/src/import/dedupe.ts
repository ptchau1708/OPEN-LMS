/**
 * Phát hiện câu trùng (thuần): cùng lời dẫn VÀ cùng nội dung sau khi chuẩn hoá. Nhiều câu khác nhau dùng chung một lời dẫn
 * ("Mỗi nhận định sau đúng hay sai?", "Chọn dấu >, <, = thích hợp.") nên không bao giờ chỉ so lời dẫn.
 */
import type { Choice, Item, ItemType } from '@openedu/contracts';

/** Chuẩn hoá đề: bỏ "Câu 1:", chữ thường, gộp khoảng trắng, bỏ dấu câu cuối. GIỮ dấu tiếng Việt ("ma" ≠ "má"). */
export function promptKey(text: string): string {
  return (text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/^\s*(?:câu|bài|câu hỏi)\s*\d+\s*[.:)\-–]?\s*/i, '')
    .replace(/[\s ]+/g, ' ')
    .replace(/\s*([?:.,;!…])\s*/g, '$1')
    .replace(/[.:;,!?…\s_]+$/g, '')
    .trim();
}

const texts = (list: Choice[] | undefined): string[] => (list ?? []).map((c) => promptKey(c.text?.trim() || c.image || ''));
const bag = (list: Choice[] | undefined): string => texts(list).sort().join('|');
const labels = (list: { label?: string }[] | undefined): string => (list ?? []).map((x) => promptKey(x.label ?? '')).sort().join('|');

const BLANK = /\{\{\s*([\w-]+)\s*\}\}/g;
/**
 * Đoạn có chỗ trống: mã chỗ trống không quan trọng ({{b1}} = {{x}}). Đoạn ngắn ("a) {{d1}} b) {{d2}}") chưa đủ phân biệt
 * thì kèm nội dung của từng chỗ trống.
 */
function blanksKey(passage: string, inside: (id: string) => string): string {
  const p = passage ?? '';
  const own = p.replace(BLANK, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
  const body = promptKey(p.replace(BLANK, '{{}}'));
  return own.length >= LONG_PROMPT ? body : `${body}#${[...p.matchAll(BLANK)].map((m) => inside(m[1]!)).join('|')}`;
}

/** Nội dung riêng của câu (lựa chọn, nhận định, thẻ, đoạn điền…); rỗng: lời dẫn đã là toàn bộ câu. */
export function contentKey(item: Item): string {
  switch (item.type) {
    case 'MCQ':
    case 'MCQ_MULTIPLE':
    case 'LISTEN_CHOOSE':
    case 'POLL':
      return bag(item.payload.options);
    case 'TRUE_FALSE_MULTI':
      return bag(item.payload.statements);
    case 'ORDERING':
      return bag(item.payload.items);
    case 'MATCHING':
      return [...texts(item.payload.left), ...texts(item.payload.right)].sort().join('|');
    case 'SENTENCE_SCRAMBLE':
      return bag(item.payload.words);
    case 'WORD_CLASSIFY':
      return `${bag(item.payload.words)}#${labels(item.payload.groups)}`;
    case 'DRAG_DROP':
      return `${bag(item.payload.tokens)}#${labels(item.payload.zones)}`;
    case 'FILL_IN_PASSAGE':
      return blanksKey(item.payload.passage, (id) => promptKey(item.key?.blanks?.[id]?.[0] ?? ''));
    case 'INLINE_DROPDOWN':
      return blanksKey(item.payload.passage, (id) => bag(item.payload.dropdowns?.[id]));
    case 'HOTSPOT':
      return `${item.payload.image ?? ''}#${labels(item.payload.regions)}`;
    case 'RECORD_READ':
      return promptKey(item.payload.text);
    case 'MATH_MANIPULATIVE':
      return item.payload.kind === 'sticks' ? `${(item.payload.operands ?? []).join(item.payload.op)}` : `clock:${item.key?.value ?? ''}`;
    case 'SHORT_ANSWER':
      return (item.key?.accepted ?? []).map(promptKey).sort().join('|');
    case 'DRAW':
      return item.payload.background ?? '';
    default:
      return '';
  }
}

/** Trắc nghiệm một đáp án và nhiều đáp án so được với nhau; các dạng khác phải cùng dạng. */
const family = (t: ItemType): string => (t === 'MCQ_MULTIPLE' ? 'MCQ' : t);

/** Hai câu cùng có (ảnh, âm thanh…) mà khác nhau. Chỉ một bên có thì chưa kết luận: tệp Word, Excel không mang ảnh theo. */
const clash = (a: string | undefined, b: string | undefined): boolean => !!a?.trim() && !!b?.trim() && promptKey(a) !== promptKey(b);

function correctTexts(item: Item): string[] {
  if (item.type !== 'MCQ' && item.type !== 'MCQ_MULTIPLE' && item.type !== 'LISTEN_CHOOSE') return [];
  const ids = item.key ? ([] as string[]).concat(item.key.correct ?? []) : [];
  return texts(item.payload.options.filter((o) => ids.includes(o.id))).sort();
}

/**
 * Lời dẫn dài giống hệt nhau, nội dung lệch chút ít vẫn là một câu: trắc nghiệm cùng đáp án đúng và chung từ nửa số lựa chọn
 * (đổi vài phương án nhiễu); điền ngắn có chung một cách trả lời, hoặc một bên chưa có đáp án.
 */
function nearlySame(a: Item, b: Item): boolean {
  if (a.type === 'SHORT_ANSWER' && b.type === 'SHORT_ANSWER') {
    const x = (a.key?.accepted ?? []).map(promptKey).filter(Boolean);
    const y = new Set((b.key?.accepted ?? []).map(promptKey).filter(Boolean));
    return !x.length || !y.size || x.some((v) => y.has(v));
  }
  const right = correctTexts(a);
  if (!right.length || right.join('|') !== correctTexts(b).join('|')) return false;
  const p = a.payload as { options: Choice[] };
  const q = b.payload as { options: Choice[] };
  const other = new Set(texts(q.options));
  const shared = texts(p.options).filter((t) => other.has(t)).length;
  return shared >= 2 && shared * 2 >= Math.min(p.options.length, q.options.length);
}

/** Lời dẫn từ chừng này kí tự trở lên mới xét "lệch chút ít"; lời dẫn ngắn ("Tính:") thì nội dung phải giống hẳn. */
const LONG_PROMPT = 20;

export interface DupIndex {
  byPrompt: Map<string, Item[]>;
}

export function buildDupIndex(bank: Item[]): DupIndex {
  const byPrompt = new Map<string, Item[]>();
  for (const it of bank) {
    const k = promptKey(it.prompt?.text ?? '');
    if (!k) continue;
    const l = byPrompt.get(k);
    if (l) l.push(it);
    else byPrompt.set(k, [it]);
  }
  return { byPrompt };
}

export function isSameQuestion(a: Item, b: Item): boolean {
  const k = promptKey(a.prompt?.text ?? '');
  if (!k || k !== promptKey(b.prompt?.text ?? '')) return false;
  if (family(a.type) !== family(b.type) || clash(a.prompt.image, b.prompt.image)) return false;
  // Câu nghe: nội dung phải nghe mới là câu hỏi, lời dẫn thường giống nhau.
  if (a.type === 'LISTEN_CHOOSE' && (clash(a.prompt.speak, b.prompt.speak) || clash(a.prompt.audio, b.prompt.audio))) return false;
  return contentKey(a) === contentKey(b) || (k.length >= LONG_PROMPT && nearlySame(a, b));
}

/** Câu trong ngân hàng trùng với `item` (bỏ qua chính nó theo id). */
export function findDuplicate(item: Item, index: DupIndex, fits: (b: Item) => boolean = () => true): Item | null {
  const k = promptKey(item.prompt?.text ?? '');
  if (!k) return null;
  return (index.byPrompt.get(k) ?? []).find((b) => b.id !== item.id && fits(b) && isSameQuestion(item, b)) ?? null;
}

/** Bài đọc của câu: hai bài đọc khác nhau có thể hỏi câu y hệt ("Bài thơ có mấy khổ?"), đó không phải câu trùng. */
export interface DupPassages {
  /** Nội dung bài đọc của từng câu sắp nhập (theo chỉ số); null: câu không thuộc bài đọc. */
  drafts: (string | null | undefined)[];
  /** Các bài đọc đã có. Chưa tải xong (undefined) thì so như câu thường. */
  bank?: { body: string; itemIds: string[] }[];
}

/**
 * Với mỗi câu sắp nhập: id câu trùng trong ngân hàng ('bank:<id>') hoặc trùng với một câu ĐỨNG TRƯỚC trong cùng lô
 * ('batch:<chỉ số>'); không trùng → null.
 */
export function markDuplicates(items: Item[], bank: Item[], passages?: DupPassages): (string | null)[] {
  const index = buildDupIndex(bank);
  const own = items.map((_, i) => promptKey(passages?.drafts[i] ?? ''));
  const read = new Map<string, string[]>();
  for (const p of passages?.bank ?? []) for (const id of p.itemIds) read.set(id, [...(read.get(id) ?? []), promptKey(p.body)]);
  return items.map((it, i) => {
    const b = findDuplicate(it, index, (x) => !passages?.bank || (read.get(x.id) ?? ['']).includes(own[i]!));
    if (b) return `bank:${b.id}`;
    for (let j = 0; j < i; j++) if (items[j].id !== it.id && own[j] === own[i] && isSameQuestion(it, items[j])) return `batch:${j}`;
    return null;
  });
}
