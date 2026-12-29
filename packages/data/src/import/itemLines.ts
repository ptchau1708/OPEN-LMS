/**
 * Câu hỏi → các dòng chữ đúng cách viết của mẫu Word ("Câu N: …", "Dạng: …", các dòng theo dạng) — chiều ngược của typedBlock.ts.
 * Dùng khi xuất ngân hàng, gói, bài đọc, bài ôn thi ra Word và cho cột "Nội dung theo dạng" của mẫu Excel. Thuần, không ném lỗi.
 */
import { itemSkill, READING_SKILL_LABEL, SUBJECTS, type Choice, type Grade, type Item, type PassageEvidence, type SubjectId } from '@openedu/contracts';
import { termTagOf } from '../items/xep';
import { isBlockBreak } from './textParser';
import { scanTyped, TYPED_KIND_LABEL, type TypedKind } from './typedBlock';
import { DIFFICULTY_LABEL, isTrueFalse } from './types';

/** Lựa chọn chỉ có hình: ghi chữ này; khi cập nhật câu cũ từ Excel thì hình giữ nguyên. */
export const IMAGE_ONLY = '(hình)';

const clean = (s: string | undefined): string => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, ' ').replace(/[\u200b-\u200f\ufeff\u2060\u00ad]/g, '');
const one = (s: string | undefined): string => clean(s).replace(/\s*\n\s*/g, ' ').trim();
const card = (c: Choice | undefined): string => one(c?.text) || (c?.image ? IMAGE_ONLY : '');
const paras = (s: string | undefined): string[] => clean(s).split('\n').map((l) => l.trim()).filter(Boolean);
/** Danh sách thẻ trên một dòng; thẻ có dấu phẩy ("3,5") thì cần dấu ; để tách đúng. */
const cards = (list: string[]): string => { const v = list.map((x) => x.replace(/;/g, ',')); return v.length === 1 && v[0]!.includes(',') ? `${v[0]};` : v.join('; '); };
const LETTERS = 'ABCDEFGH';
const lettered = (list: string[], lower = false): string[] => (list.length <= LETTERS.length
  ? list.map((t, i) => (lower ? `${LETTERS[i]!.toLowerCase()}) ${t}` : `${LETTERS[i]}. ${t}`))
  : list.map((t) => `- ${t}`));

export const typedKindOf = (it: Item): TypedKind => (isTrueFalse(it) ? 'TRUE_FALSE' : it.type);

/** Thay {{b1}} bằng [nội dung]; dấu ngoặc vuông có sẵn trong đoạn đổi thành ngoặc tròn để không lẫn với chỗ trống. */
function fillBlanks(passage: string, inner: (id: string) => string): string {
  return clean(passage).replace(/\[/g, '(').replace(/\]/g, ')').replace(/\{\{\s*([A-Za-z0-9_-]+)\s*\}\}/g, (_m, id: string) => `[${inner(id).replace(/[[\]]/g, '')}]`);
}

/** Các dòng riêng của dạng câu (không gồm đề, hướng dẫn, lời giải…). `Đáp án: …` luôn là một dòng riêng nếu có. */
export function bodyLines(it: Item): string[] {
  const ans = (v: string): string[] => (v ? [`Đáp án: ${v}`] : []);
  const pick = (opts: Choice[], ids: string[]): string => opts.map((o, i) => (ids.includes(o.id) ? LETTERS[i] : '')).filter(Boolean).join(', ');
  switch (it.type) {
    case 'MCQ':
      if (isTrueFalse(it)) return ans(it.key?.correct === it.payload.options[0]!.id ? 'Đúng' : it.key?.correct === it.payload.options[1]!.id ? 'Sai' : '');
      return [...lettered(it.payload.options.map(card)), ...ans(pick(it.payload.options, it.key?.correct ? [it.key.correct] : []))];
    case 'MCQ_MULTIPLE':
      return [...lettered(it.payload.options.map(card)), ...ans(pick(it.payload.options, it.key?.correct ?? []))];
    case 'LISTEN_CHOOSE':
      return [
        ...(it.prompt.speak?.trim() ? [`Đọc cho HS nghe: ${one(it.prompt.speak)}`] : []),
        ...lettered(it.payload.options.map(card)), ...ans(pick(it.payload.options, it.key?.correct ? [it.key.correct] : [])),
      ];
    case 'POLL':
      return lettered(it.payload.options.map(card));
    case 'TRUE_FALSE_MULTI': {
      const t = it.key?.truth ?? {};
      const list = it.payload.statements;
      return [...lettered(list.map(card), true), ...(list.every((s) => s.id in t) ? ans(list.map((s) => (t[s.id] ? 'Đ' : 'S')).join(', ')) : [])];
    }
    case 'SHORT_ANSWER':
      return [...ans((it.key?.accepted ?? []).map(one).filter(Boolean).join('; ')), ...(it.payload.unit ? [`Đơn vị: ${one(it.payload.unit)}`] : [])];
    case 'ORDERING': {
      const by = new Map(it.payload.items.map((c) => [c.id, c]));
      const order = (it.key?.order ?? []).map((id) => by.get(id)).filter((c): c is Choice => !!c);
      return lettered((order.length === it.payload.items.length ? order : it.payload.items).map(card));
    }
    case 'MATCHING': {
      const right = new Map(it.payload.right.map((c) => [c.id, card(c)]));
      return lettered(it.payload.left.map((l) => `${card(l)} → ${right.get(it.key?.pairs?.[l.id] ?? '') ?? ''}`.trim()));
    }
    case 'SENTENCE_SCRAMBLE': {
      const by = new Map(it.payload.words.map((c) => [c.id, one(c.text)]));
      const order = (it.key?.order ?? []).map((id) => by.get(id) ?? '').filter(Boolean);
      return [`Câu đúng: ${(order.length ? order : [...by.values()]).join(' / ')}${order.length === 1 || by.size === 1 ? ' /' : ''}`];
    }
    case 'WORD_CLASSIFY':
    case 'DRAG_DROP': {
      const drag = it.type === 'DRAG_DROP';
      const list = it.type === 'DRAG_DROP' ? it.payload.tokens : it.payload.words;
      const groups = it.type === 'DRAG_DROP' ? it.payload.zones : it.payload.groups;
      const at = it.key?.placement ?? {};
      const loose = list.filter((c) => !groups.some((g) => g.id === at[c.id])).map(card);
      return [
        ...groups.map((g) => `${drag ? 'Ô' : 'Nhóm'} ${one(g.label).replace(/[:：]/g, ' -')}: ${cards(list.filter((c) => at[c.id] === g.id).map(card))}`.trim()),
        ...(loose.length && !drag ? [`Thẻ nhiễu: ${cards(loose)}`] : []),
      ];
    }
    case 'FILL_IN_PASSAGE': {
      const k = it.key?.blanks ?? {};
      const firsts = Object.values(k).map((a) => (a[0] ?? '').toLowerCase());
      const extra = (it.payload.bank ?? []).map(card).filter((w) => w && !firsts.includes(w.toLowerCase()));
      return [`Đoạn văn: ${fillBlanks(it.payload.passage, (id) => (k[id] ?? []).map((a) => one(a).replace(/\|/g, '/')).join('|') || '…')}`, ...(it.payload.bank ? [`Kho từ: ${cards(extra)}`.trim()] : [])];
    }
    case 'INLINE_DROPDOWN': {
      const k = it.key?.blanks ?? {};
      return [`Đoạn văn: ${fillBlanks(it.payload.passage, (id) => (it.payload.dropdowns[id] ?? []).map((c) => `${k[id] === c.id ? '*' : ''}${card(c).replace(/\|/g, '/')}`).join('|') || '…')}`];
    }
    case 'RECORD_READ':
      return [`Đoạn đọc: ${clean(it.payload.text).trim()}`, `Thời gian: ${it.payload.maxSeconds}`];
    case 'MATH_MANIPULATIVE': {
      if (it.payload.kind === 'clock') { const v = it.key?.value ?? 0; return [`Đồng hồ: ${Math.floor(v / 60)} giờ ${v % 60} phút`]; }
      const [a = 0, b = 0] = it.payload.operands;
      return [`Que tính: ${a} ${it.payload.op} ${b}`, ...(it.payload.choices?.length ? [`Lựa chọn: ${it.payload.choices.join(', ')}`] : [])];
    }
    case 'OPEN_RESPONSE':
      return [
        ...(it.key?.sample?.trim() ? [`Đáp án mẫu: ${clean(it.key.sample).trim()}`] : []),
        ...(it.key?.criteria?.trim() ? [`Ý cần có: ${clean(it.key.criteria).trim()}`] : []),
        ...(it.payload.minWords ? [`Số từ tối thiểu: ${it.payload.minWords}`] : []),
      ];
    case 'HOTSPOT': {
      const right = it.payload.regions.filter((r) => (it.key?.correct ?? []).includes(r.id)).map((r) => one(r.label)).filter(Boolean);
      return right.length ? [`Vùng đúng: ${right.join('; ')}`] : [];
    }
    default:
      return [];
  }
}

/** Câu có phần tệp chữ không chứa được: ảnh, ảnh trong lựa chọn, tệp âm thanh. */
export function hasMedia(it: Item): boolean {
  if (it.prompt.image || it.prompt.audio || it.type === 'HOTSPOT') return true;
  const p = it.payload as Record<string, unknown>;
  if (typeof p.background === 'string' && p.background) return true;
  return Object.values(p).some((v) => Array.isArray(v) && v.some((c) => !!c && typeof c === 'object' && !!(c as Choice).image));
}

export interface ItemLinesContext {
  /** Môn, lớp, học kì đã ghi ở đầu tệp / đầu gói: câu trùng thì không ghi lại. */
  subject?: SubjectId;
  grade?: Grade;
  term?: 1 | 2;
  evidence?: PassageEvidence;
}

/** Các dòng của một câu, bắt đầu bằng "Câu N: …". Đọc lại bằng parseQuestionText ra đúng câu đó (trừ ảnh, âm thanh). */
export function itemToLines(it: Item, n: number, ctx: ItemLinesContext = {}): string[] {
  const out: string[] = [];
  const kind = typedKindOf(it);
  /** Đoạn nhiều dòng: có dòng mà bộ đọc sẽ hiểu thành mục khác thì ghép về một dòng. */
  const put = (label: string, text: string, read: (s: ReturnType<typeof scanTyped>) => string): void => {
    const list = paras(text);
    if (!list.length) return;
    const rows = [`${label}${list[0]}`, ...list.slice(1)];
    const back = read(scanTyped([...out.map((l, i) => (i === 0 ? l.replace(/^Câu \d+: ?/, '') : l)), ...rows].map((l, i) => (i === 0 && !out.length ? l.replace(/^Câu \d+: ?/, '') : l))));
    if (list.length > 1 && (list.slice(1).some(isBlockBreak) || back !== list.join('\n'))) out.push(`${label}${list.join(' ')}`);
    else out.push(...rows);
  };
  put(`Câu ${n}: `, it.prompt.text || '…', (s) => s.prompt.join('\n'));
  out.push(`Dạng: ${TYPED_KIND_LABEL[kind]}`);
  for (const l of bodyLines(it)) {
    const m = l.includes('\n') ? l.match(/^([^:]+: )([\s\S]*)$/) : null;
    if (!m) { out.push(l); continue; }
    const f = m[1] === 'Đáp án mẫu: ' ? 'sample' : m[1] === 'Ý cần có: ' ? 'criteria' : 'passage';
    put(m[1]!, m[2]!, (s) => s.fields[f] ?? '');
  }
  if (it.prompt.lang === 'en-US') out.push('Giọng: Tiếng Anh');
  put('Hướng dẫn: ', it.hint ?? '', (s) => s.fields.hint ?? '');
  put('Lời giải: ', it.explanation ?? '', (s) => s.fields.expl ?? '');
  if (it.difficulty) out.push(`Mức độ: ${DIFFICULTY_LABEL[it.difficulty]}`);
  if (it.subject !== ctx.subject) out.push(`Môn: ${SUBJECTS[it.subject]?.name ?? it.subject}`);
  if (it.grade !== ctx.grade) out.push(`Lớp: ${it.grade}`);
  if (it.skills?.length) out.push(`Mã kĩ năng: ${it.skills.join('; ')}`);
  const term = termTagOf(it);
  if (term && term !== ctx.term) out.push(`Học kì: ${term}`);
  const rs = itemSkill(it);
  if (rs) out.push(`Kĩ năng đọc: ${READING_SKILL_LABEL[rs]}`);
  if (ctx.evidence) {
    const b = ctx.evidence.blocks;
    const q = one(ctx.evidence.quote).replace(/[“”"«»]/g, "'");
    out.push(`Bằng chứng: ${[b.length ? `đoạn ${b.join(', ')}` : '', q ? `“${q}”` : ''].filter(Boolean).join(' — ')}`);
  }
  return out;
}
