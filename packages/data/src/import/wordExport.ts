/**
 * Xuất câu hỏi, gói, bài đọc, bài ôn thi ra Word (.docx) theo đúng cách viết của các tệp mẫu → sửa trong Word rồi tải lên lại được.
 * Tệp chỉ chứa chữ: ảnh, tệp âm thanh không ghi vào (đếm ở `media` để báo thầy/cô). Thuần (không DOM).
 */
import { PASSAGE_GENRE_LABEL, SUBJECTS, type Grade, type Item, type Passage, type SubjectId, type TextOrganizer } from '@openedu/contracts';
import { termTagOf } from '../items/xep';
import { hasMedia, itemToLines, type ItemLinesContext } from './itemLines';
import { buildSimpleDocx, type DocxPara } from './wordTemplate';

export interface WordSection {
  /** Tên gói. Bỏ trống: câu không thuộc gói nào (các phần này phải đứng trước phần có tên gói). */
  pack?: string;
  topics?: string[];
  /** Môn, lớp chung của phần (câu khác môn / lớp thì tự ghi riêng). */
  subject?: SubjectId;
  grade?: Grade;
  items: Item[];
  /** Bài đọc của các câu trong phần. */
  passages?: Passage[];
}

export interface WordExport {
  bytes: Uint8Array;
  lines: string[];
  /** Số câu đã ghi. */
  count: number;
  /** Số câu / bài đọc có ảnh hoặc âm thanh mà tệp chữ không chứa được. */
  media: number;
}

const norm = (s: string | undefined): string[] => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());

function organizerLines(o: TextOrganizer): string[] {
  if (o.kind === 'trinh-tu') return ['Sơ đồ ý: Trình tự', ...(o.steps ?? []).map((s) => `- ${s}`)];
  if (o.kind === 'nguyen-nhan') return ['Sơ đồ ý: Nguyên nhân – kết quả', ...(o.pairs ?? []).map((p) => `- ${p.cause} → ${p.effect}`)];
  const [a, b] = o.sides ?? ['A', 'B'];
  return [`Sơ đồ ý: So sánh: ${a} | ${b}`, ...(o.traits ?? []).map((t) => `- ${t.text} → ${t.side === 'ca-hai' ? 'Cả hai' : t.side === 'a' ? a : b}`)];
}

/** Phần bài đọc (trước Câu 1), theo mẫu Word đọc hiểu. */
export function passageLines(p: Passage): string[] {
  const body = (s: string | undefined): string[] => { const l = norm(s); return p.genre === 'tho' ? l : l.filter(Boolean); };
  const src = p.author?.trim() ?? '';
  const bracket = /^(?:theo|trích|nguồn|sưu tầm)\s/i.test(src) && src.length <= 110;
  return [
    `Bài đọc: ${p.title}`,
    `Thể loại: ${PASSAGE_GENRE_LABEL[p.genre]}`,
    ...(src && !bracket ? [`Tác giả: ${src}`] : []),
    ...(p.background?.trim() ? [`Em cần biết: ${norm(p.background).filter(Boolean).join(' ')}`] : []),
    ...(p.image && /^https:\/\/\S+$/.test(p.image) ? [`Ảnh: ${p.image}`] : []),
    ...body(p.body),
    ...(bracket ? [`(${src})`] : []),
    ...(p.glossary?.length ? ['Chú giải:', ...p.glossary.map((g) => `- ${g.term}: ${g.meaning}`)] : []),
    ...(p.simpleBody?.trim() ? ['Bản dễ:', ...body(p.simpleBody)] : []),
    ...(p.midBody?.trim() ? ['Bản vừa:', ...body(p.midBody)] : []),
    ...(p.organizer ? organizerLines(p.organizer) : []),
    ...(p.fluency ? ['Luyện đọc to: có'] : []),
  ];
}

/** Dựng nội dung tệp. `note`: dòng ghi chú in nghiêng ở đầu (không bắt đầu bằng "Mẫu …"). */
export function buildItemsDocx(sections: WordSection[]): WordExport {
  const out: string[] = [];
  let count = 0;
  let media = 0;
  for (const s of sections) {
    if (s.pack) out.push(`Tên gói: ${norm(s.pack).filter(Boolean).join(' ')}`);
    if (s.topics?.length) out.push(`Mạch kiến thức: ${s.topics.join('; ')}`);
    if (s.subject) out.push(`Môn: ${SUBJECTS[s.subject]?.name ?? s.subject}`);
    if (s.grade) out.push(`Lớp: ${s.grade}`);
    const terms = new Set(s.items.map((it) => termTagOf(it) || 0));
    const only = terms.size === 1 ? [...terms][0] : 0;
    // Học kì ghi ở đầu phần được bộ đọc áp cho các phần sau, nên chỉ ghi khi tệp có một phần.
    const term = only && sections.length === 1 ? only : undefined;
    if (term) out.push(`Học kì: ${term}`);
    const by = new Map<string, Passage>();
    for (const p of s.passages ?? []) for (const id of p.itemIds) if (!by.has(id)) by.set(id, p);
    let open: Passage | undefined;
    let n = 0;
    const seen = new Set<string>();
    // Câu cùng bài đọc đi liền nhau (theo thứ tự gặp đầu tiên) để bài đọc chỉ in một lần.
    const order: Item[] = [];
    for (const it of s.items) {
      if (seen.has(it.id)) continue;
      const p = by.get(it.id);
      const group = p ? s.items.filter((x) => by.get(x.id)?.id === p.id) : [it];
      for (const x of group) if (!seen.has(x.id)) { seen.add(x.id); order.push(x); }
    }
    for (const it of order) {
      const p = by.get(it.id);
      if (p?.id !== open?.id) {
        if (open && !p) out.push('Hết bài đọc');
        if (p) { out.push('', ...passageLines(p)); if ((p.image && !/^https:/.test(p.image)) || p.modelAudio) media++; }
        open = p;
      }
      const ctx: ItemLinesContext = { subject: s.subject, grade: s.grade, ...(term ? { term } : {}), ...(p?.evidence?.[it.id] ? { evidence: p.evidence[it.id] } : {}) };
      out.push('', ...itemToLines(it, ++n, ctx));
      count++;
      if (hasMedia(it)) media++;
    }
    // Bài đọc chưa có câu hỏi vẫn in ra để dùng.
    for (const p of s.passages ?? []) if (![...by.values()].includes(p) || !order.some((it) => by.get(it.id)?.id === p.id)) { if (open) { out.push('Hết bài đọc'); open = undefined; } out.push('', ...passageLines(p), 'Hết bài đọc'); }
    if (open) out.push('Hết bài đọc');
    out.push('');
  }
  while (out.length && !out[out.length - 1]) out.pop();
  const kind = (t: string): DocxPara['kind'] => (/^(?:Tên gói|Bài đọc): /.test(t) ? 'h' : /^Câu \d+: /.test(t) ? 'q' : 'body');
  return { bytes: buildSimpleDocx(out.map((text) => ({ text, kind: kind(text) }))), lines: out, count, media };
}
