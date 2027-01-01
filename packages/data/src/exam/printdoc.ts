/**
 * Mô hình trang đề in (thuần) — dùng chung cho bản xem trước trên màn hình và tệp Word,
 * để "thấy gì xuất nấy". docs/PHASE6_EXAM.md §9
 */
import {
  EXAM_LEVEL_LABEL,
  orderByPassage,
  passageBlocks,
  schoolYearOf,
  subjectName,
  type Choice,
  type Exam,
  type ExamEssay,
  type ExamLevel,
  type ExamPrintSetup,
  type ExamQType,
  type ExamSlot,
  type Item,
  type Passage,
  type PassageGenre,
  type SchoolSettings,
  type Tt27TermId,
} from '@openedu/contracts';
import { essayMax } from './scoring';

export const PRINT_LETTERS = 'ABCDEFGH';

/** Đoạn chữ trong một dòng: chữ thường, chữ đậm, chỗ chấm để điền, thẻ (khung). */
export type PrintSeg = { t: string } | { b: string } | { dots: 'short' | 'long' } | { chip: string };
export type PrintBlock =
  | { k: 'options'; grid: boolean; opts: { label: string; text: string; image?: string }[] }
  | { k: 'line'; segs: PrintSeg[] }
  | { k: 'match'; left: string[]; right: string[] }
  | { k: 'list'; marker: 'a' | '1'; lines: PrintSeg[][] }
  | { k: 'note'; text: string };

const isUrl = (s?: string) => !!s && !s.startsWith('emoji:');
const ct = (c?: Choice) => c?.text ?? (c?.image?.startsWith('emoji:') ? c.image.slice(6) : '(hình)');

/** Đề bài có chỗ trống {{x}} → chữ. */
function fillBlanks(passage: string, fn: (id: string) => string): string {
  return passage.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_m, id: string) => fn(id));
}

/** Nội dung một câu cho bản in giấy (sau đề bài). */
export function itemBlocks(item: Item): PrintBlock[] {
  switch (item.type) {
    case 'MCQ':
    case 'MCQ_MULTIPLE':
    case 'LISTEN_CHOOSE': {
      const o = item.payload.options;
      const grid = o.length > 2 && o.every((x) => (x.text ?? '').length < 18 && !isUrl(x.image));
      const out: PrintBlock[] = [{ k: 'options', grid, opts: o.map((x, i) => ({ label: PRINT_LETTERS[i]!, text: x.text ?? (x.image?.startsWith('emoji:') ? x.image.slice(6) : ''), ...(isUrl(x.image) ? { image: x.image } : {}) })) }];
      if (item.type === 'MCQ_MULTIPLE') out.push({ k: 'note', text: '(Có thể chọn nhiều đáp án)' });
      return out;
    }
    case 'SHORT_ANSWER':
      return [{ k: 'line', segs: [{ t: 'Trả lời: ' }, { dots: 'short' }, ...(item.payload.unit ? [{ t: ` ${item.payload.unit}` }] : [])] }];
    case 'ORDERING':
    case 'SENTENCE_SCRAMBLE': {
      const list = item.type === 'ORDERING' ? item.payload.items : item.payload.words;
      return [{ k: 'line', segs: [{ t: 'Các thẻ: ' }, ...list.map((c) => ({ chip: ct(c) }))] }, { k: 'line', segs: [{ t: 'Thứ tự: ' }, { dots: 'long' }] }];
    }
    case 'DRAG_DROP':
      return [
        { k: 'line', segs: [{ t: 'Thẻ: ' }, ...item.payload.tokens.map((c) => ({ chip: ct(c) }))] },
        { k: 'line', segs: [{ t: 'Xếp vào: ' }, ...item.payload.zones.flatMap((z): PrintSeg[] => [{ t: `${z.label}: ` }, { dots: 'short' }, { t: '   ' }])] },
      ];
    case 'WORD_CLASSIFY':
      return [
        { k: 'line', segs: [{ t: 'Từ: ' }, ...item.payload.words.map((c) => ({ chip: ct(c) }))] },
        ...item.payload.groups.map((g): PrintBlock => ({ k: 'line', segs: [{ t: `${g.label}: ` }, { dots: 'long' }] })),
      ];
    case 'MATCHING':
      return [{ k: 'match', left: item.payload.left.map((c, i) => `${i + 1}. ${ct(c)}`), right: item.payload.right.map((c, i) => `${PRINT_LETTERS[i]!.toLowerCase()}. ${ct(c)}`) }];
    case 'FILL_IN_PASSAGE':
      return [
        { k: 'line', segs: [{ t: fillBlanks(item.payload.passage, () => '……………') }] },
        ...(item.payload.bank?.length ? [{ k: 'line', segs: [{ t: 'Từ gợi ý: ' }, ...item.payload.bank.map((c) => ({ chip: ct(c) }))] } as PrintBlock] : []),
      ];
    case 'INLINE_DROPDOWN':
      return [{ k: 'line', segs: [{ t: fillBlanks(item.payload.passage, (id) => `(${(item.payload.dropdowns[id] ?? []).map(ct).join(' / ')})`) }] }];
    case 'HOTSPOT':
      return [{ k: 'note', text: 'Em khoanh vào phần đúng trên hình.' }];
    case 'MATH_MANIPULATIVE':
      return item.payload.kind === 'sticks'
        ? [{ k: 'line', segs: [{ t: `${item.payload.operands.join(` ${item.payload.op} `)} = ` }, { dots: 'short' }] }]
        : [{ k: 'line', segs: [{ t: 'Vẽ kim đồng hồ. Giờ: ' }, { dots: 'short' }] }];
    case 'TRUE_FALSE_MULTI':
      return [{ k: 'list', marker: 'a', lines: item.payload.statements.map((c): PrintSeg[] => [{ t: `${ct(c)} ` }, { t: '(Đ / S) ' }, { dots: 'short' }]) }];
    case 'OPEN_RESPONSE': {
      const n = Math.max(2, Math.min(10, item.payload.lines ?? 3));
      return Array.from({ length: n }, (): PrintBlock => ({ k: 'line', segs: [{ dots: 'long' }] }));
    }
    default:
      return [];
  }
}

/** Đáp án dạng chữ cho phiếu đáp án. */
/** Đáp án các chỗ trống theo thứ tự trong câu: một chỗ thì ghi thẳng, nhiều chỗ thì "chỗ 1: …; chỗ 2: …" (mã "b1" là của máy, không in ra). */
export function blankKeys(text: string, keys: [string, string][]): string {
  const at = (id: string) => { const i = text.indexOf(`{{${id}}}`); return i < 0 ? text.length : i; };
  const list = [...keys].sort((a, b) => at(a[0]) - at(b[0]));
  return list.length === 1 ? list[0]![1] : list.map(([, v], i) => `chỗ ${i + 1}: ${v}`).join('; ');
}
export function itemKeyText(item: Item): string {
  const k = item.key as unknown;
  if (!k) return '(chưa có đáp án)';
  switch (item.type) {
    case 'MCQ':
    case 'LISTEN_CHOOSE': {
      const i = item.payload.options.findIndex((o) => o.id === item.key?.correct);
      return i >= 0 ? `${PRINT_LETTERS[i]}. ${ct(item.payload.options[i])}` : '';
    }
    case 'MCQ_MULTIPLE':
      return item.payload.options.map((o, i) => (item.key?.correct.includes(o.id) ? PRINT_LETTERS[i] : '')).filter(Boolean).join(', ');
    case 'SHORT_ANSWER':
      return `${item.key?.accepted.join(' hoặc ')}${item.payload.unit ? ` ${item.payload.unit}` : ''}`;
    case 'ORDERING':
      return (item.key?.order ?? []).map((id) => ct(item.payload.items.find((c) => c.id === id))).join(' → ');
    case 'SENTENCE_SCRAMBLE':
      return (item.key?.order ?? []).map((id) => ct(item.payload.words.find((c) => c.id === id))).join(' ');
    case 'DRAG_DROP':
      return Object.entries(item.key?.placement ?? {}).map(([tk, z]) => `${ct(item.payload.tokens.find((c) => c.id === tk))} → ${item.payload.zones.find((x) => x.id === z)?.label ?? z}`).join('; ');
    case 'WORD_CLASSIFY': {
      const pl = item.key?.placement ?? {};
      const main = Object.entries(pl).map(([w, g]) => `${ct(item.payload.words.find((c) => c.id === w))} → ${item.payload.groups.find((x) => x.id === g)?.label ?? g}`).join('; ');
      const extra = item.payload.distractors ? item.payload.words.filter((c) => !pl[c.id]).map(ct) : [];
      return extra.length ? `${main}; thẻ nhiễu: ${extra.join(', ')}` : main;
    }
    case 'MATCHING':
      return Object.entries(item.key?.pairs ?? {}).map(([l, r]) => `${item.payload.left.findIndex((c) => c.id === l) + 1}–${PRINT_LETTERS[item.payload.right.findIndex((c) => c.id === r)]?.toLowerCase()}`).join(', ');
    case 'FILL_IN_PASSAGE':
      return blankKeys(item.payload.passage, Object.entries(item.key?.blanks ?? {}).map(([b, v]) => [b, v.join(' hoặc ')]));
    case 'INLINE_DROPDOWN':
      return blankKeys(item.payload.passage, Object.entries(item.key?.blanks ?? {}).map(([b, v]) => [b, ct((item.payload.dropdowns[b] ?? []).find((c) => c.id === v)) || v]));
    case 'HOTSPOT':
      return (item.key?.correct ?? []).map((id) => item.payload.regions.find((r) => r.id === id)?.label ?? id).join(', ');
    case 'MATH_MANIPULATIVE':
      return String(item.key?.value ?? '');
    case 'TRUE_FALSE_MULTI':
      return item.payload.statements.map((c, i) => `${PRINT_LETTERS[i]?.toLowerCase() ?? i + 1}) ${item.key?.truth[c.id] === true ? 'Đ' : item.key?.truth[c.id] === false ? 'S' : '?'}`).join(', ');
    case 'OPEN_RESPONSE':
      return [item.key?.sample ? `Đáp án mẫu: ${item.key.sample}` : '', item.key?.criteria ? `Ý cần có: ${item.key.criteria}` : ''].filter(Boolean).join('\n') || '(GV chấm)';
    default:
      return '';
  }
}

/** Đáp án ngắn cho bảng tổng hợp các mã đề (chữ cái với câu chọn đáp án). */
export function itemKeyShort(item: Item): string {
  switch (item.type) {
    case 'MCQ':
    case 'LISTEN_CHOOSE': {
      const i = item.payload.options.findIndex((o) => o.id === item.key?.correct);
      return i >= 0 ? PRINT_LETTERS[i]! : '?';
    }
    case 'MCQ_MULTIPLE':
      return item.payload.options.map((o, i) => (item.key?.correct.includes(o.id) ? PRINT_LETTERS[i] : '')).filter(Boolean).join('');
    case 'TRUE_FALSE_MULTI':
      return item.payload.statements.map((c) => (item.key?.truth[c.id] === true ? 'Đ' : item.key?.truth[c.id] === false ? 'S' : '?')).join('');
    default: {
      const t = itemKeyText(item);
      return t.length > 22 ? `${t.slice(0, 21)}…` : t;
    }
  }
}

/* ================= cài đặt trang ================= */

export const MARGIN_MM: Record<ExamPrintSetup['margins'], { top: number; bottom: number; left: number; right: number }> = {
  hep: { top: 12, bottom: 12, left: 15, right: 12 },
  vua: { top: 15, bottom: 15, left: 20, right: 15 },
  rong: { top: 20, bottom: 20, left: 25, right: 20 },
};
export const MARGIN_LABEL: Record<ExamPrintSetup['margins'], string> = { hep: 'Hẹp (1,2–1,5 cm)', vua: 'Vừa (1,5–2 cm)', rong: 'Rộng (2–2,5 cm)' };

const EXAM_NAME: Record<Tt27TermId, string> = {
  GK1: 'BÀI KIỂM TRA GIỮA HỌC KÌ I',
  CK1: 'BÀI KIỂM TRA CUỐI HỌC KÌ I',
  GK2: 'BÀI KIỂM TRA GIỮA HỌC KÌ II',
  CN: 'BÀI KIỂM TRA CUỐI NĂM HỌC',
};

/** Bài không gắn kì (15 phút, đề tự chọn câu) thì in tên thầy/cô đã đặt. */
export function examNameFor(termId?: Tt27TermId, title?: string): string {
  return termId ? EXAM_NAME[termId] : title?.trim().toLocaleUpperCase('vi') || 'BÀI KIỂM TRA';
}

/** Cài đặt trang mặc định từ thông tin trường + đề. */
export function defaultPrintSetup(exam: Pick<Exam, 'termId' | 'openAt'> & { title?: string }, school?: Partial<SchoolSettings> | null): ExamPrintSetup {
  const y = schoolYearOf(new Date(exam.openAt)).replace('-', ' – ');
  return {
    authority: '',
    school: (school?.schoolName?.trim() || 'Trường Tiểu học ……………').toUpperCase(),
    examName: examNameFor(exam.termId, exam.title),
    schoolYear: `Năm học ${y}`,
    fontFamily: 'Times New Roman',
    fontSize: 13,
    margins: 'vua',
    studentInfo: true,
    scoreBox: true,
    signatures: true,
    showPoints: true,
    essayLines: 8,
    pageNumbers: true,
    keyGuide: true,
  };
}

export function cleanPrintSetup(p: Partial<ExamPrintSetup> | undefined, exam: Pick<Exam, 'termId' | 'openAt'> & { title?: string }, school?: Partial<SchoolSettings> | null): ExamPrintSetup {
  const d = defaultPrintSetup(exam, school);
  const s = (v: unknown, n: number, def: string) => (typeof v === 'string' ? v.slice(0, n) : def);
  const b = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
  return {
    authority: s(p?.authority, 120, d.authority),
    school: s(p?.school, 120, d.school),
    examName: s(p?.examName, 160, d.examName),
    schoolYear: s(p?.schoolYear, 60, d.schoolYear),
    fontFamily: p?.fontFamily === 'Arial' ? 'Arial' : 'Times New Roman',
    fontSize: p?.fontSize === 12 || p?.fontSize === 14 ? p.fontSize : 13,
    margins: p?.margins === 'hep' || p?.margins === 'rong' ? p.margins : 'vua',
    studentInfo: b(p?.studentInfo, d.studentInfo),
    scoreBox: b(p?.scoreBox, d.scoreBox),
    signatures: b(p?.signatures, d.signatures),
    showPoints: b(p?.showPoints, d.showPoints),
    essayLines: Number.isFinite(p?.essayLines) ? Math.max(0, Math.min(40, Math.round(p!.essayLines as number))) : d.essayLines,
    pageNumbers: b(p?.pageNumbers, d.pageNumbers),
    keyGuide: b(p?.keyGuide, d.keyGuide),
  };
}

/* ================= tài liệu đề / đáp án ================= */

export interface PrintHead {
  authority: string;
  school: string;
  examName: string;
  schoolYear: string;
  /** "Môn: Toán – Lớp 4". */
  subjectLine: string;
  /** "Thời gian làm bài: 40 phút". */
  timeLine: string;
  /** "Mã đề 101" / "Đề A". */
  codeLabel: string;
}

/** Bài đọc in trước câu đầu tiên của bài trong mỗi phần (đề đọc hiểu). */
export interface PrintPassage {
  id: string;
  title: string;
  author?: string;
  genre: PassageGenre;
  /** Đoạn văn / khổ thơ (mỗi phần tử là các dòng). */
  blocks: string[][];
  glossary: { term: string; meaning: string }[];
  /** "Đọc bài sau và trả lời câu hỏi từ câu {from} đến câu {to}". */
  from: number;
  to: number;
  /** Bài đọc đã in ở phần trước → chỉ in dòng nhắc, không in lại nội dung. */
  repeat?: boolean;
}

export type PrintQuestion =
  | { kind: 'item'; no: number; points: number; level: ExamLevel; qtype: ExamQType; itemId: string; stem: string; image?: string; blocks: PrintBlock[]; baseNo?: number; passage?: PrintPassage }
  | { kind: 'essay'; no: number; points: number; essayId: string; stem: string; image?: string; lines: number };

export interface PrintPart {
  title: string;
  points: number;
  questions: PrintQuestion[];
}

export interface PaperDoc {
  code: string;
  head: PrintHead;
  parts: PrintPart[];
  total: number;
}

export interface KeyRow {
  no: number;
  level?: ExamLevel;
  answer: string;
  points: number;
  guide: string;
  baseNo?: number;
}

export interface KeyDoc {
  code: string;
  head: PrintHead;
  rows: KeyRow[];
  total: number;
}

const ROMAN = ['I', 'II', 'III', 'IV'];
const r2 = (n: number) => Math.round(n * 100) / 100;

export function printHead(exam: Pick<Exam, 'subject' | 'grade' | 'durationMin'>, setup: ExamPrintSetup, codeLabel: string): PrintHead {
  return {
    authority: setup.authority.trim(),
    school: setup.school.trim(),
    examName: setup.examName.trim(),
    schoolYear: setup.schoolYear.trim(),
    subjectLine: `Môn: ${subjectName(exam.subject)} – Lớp ${exam.grade}`,
    timeLine: `Thời gian làm bài: ${exam.durationMin} phút`,
    codeLabel,
  };
}

/**
 * Câu cùng bài đọc đứng liền nhau trong từng phần (TN / TL), ở chỗ câu đầu tiên của bài; phần nào giữ chỗ phần đó.
 * Dùng cho đề in, mã đề và số câu gốc để mọi nơi đánh số giống nhau.
 */
export function groupSlotsByPassage(slots: ExamSlot[], passages: Passage[] | undefined): ExamSlot[] {
  if (!passages?.length) return slots;
  const out = slots.slice();
  for (const qt of ['tn', 'tl'] as const) {
    const pos = slots.map((s, i) => (s.itemId && s.qtype === qt ? i : -1)).filter((i) => i >= 0);
    const bySlot = new Map(pos.map((i) => [slots[i]!.itemId!, slots[i]!]));
    const order = orderByPassage(pos.map((i) => slots[i]!.itemId!), passages);
    order.forEach((id, k) => { out[pos[k]!] = bySlot.get(id)!; });
  }
  return out;
}

/**
 * Đề in: Phần I trắc nghiệm, Phần II tự luận (câu tự luận ngắn rồi câu tự luận dài GV chấm).
 * `slots` theo thứ tự in (đề gốc hoặc mã đề); `items` đã đảo đáp án nếu là mã đề.
 * `passages` (đọc hiểu): câu cùng bài đọc đứng liền nhau; bài đọc in ngay trước câu đầu tiên của bài.
 */
export function buildPaperDoc(
  exam: Pick<Exam, 'subject' | 'grade' | 'durationMin' | 'essays'>,
  slots: ExamSlot[],
  items: Record<string, Item | undefined>,
  setup: ExamPrintSetup,
  code: string,
  codeLabel: string,
  baseNo?: Record<string, number>,
  passages?: Passage[],
): PaperDoc {
  const used = groupSlotsByPassage(slots, passages).filter((s) => s.itemId);
  let no = 0;
  const q = (s: ExamSlot): PrintQuestion => {
    const it = items[s.itemId!];
    return {
      kind: 'item', no: ++no, points: s.points, level: s.level, qtype: s.qtype, itemId: s.itemId!,
      stem: it?.prompt.text ?? '…', ...(isUrl(it?.prompt.image) ? { image: it!.prompt.image } : {}),
      blocks: it ? itemBlocks(it) : [], ...(baseNo?.[s.id] ? { baseNo: baseNo[s.id] } : {}),
    };
  };
  const tn = used.filter((s) => s.qtype === 'tn').map(q);
  const tl: PrintQuestion[] = used.filter((s) => s.qtype === 'tl').map(q);
  attachPassages([tn, tl], passages);
  const essays = exam.essays ?? [];
  for (const e of essays) tl.push({ kind: 'essay', no: ++no, points: e.points, essayId: e.id, stem: e.prompt, ...(isUrl(e.image) ? { image: e.image } : {}), lines: e.lines ?? setup.essayLines });
  const parts: PrintPart[] = [];
  const pts = (list: PrintQuestion[]) => r2(list.reduce((a, x) => a + x.points, 0));
  if (tn.length) parts.push({ title: `PHẦN ${ROMAN[parts.length]}. TRẮC NGHIỆM`, points: pts(tn), questions: tn });
  if (tl.length) parts.push({ title: `PHẦN ${ROMAN[parts.length]}. TỰ LUẬN`, points: pts(tl), questions: tl });
  return { code, head: printHead(exam, setup, codeLabel), parts, total: r2(used.reduce((a, s) => a + s.points, 0) + essayMax(essays)) };
}

/** Gắn bài đọc vào câu đầu tiên của mỗi bài trong từng phần (phần sau chỉ nhắc lại tên bài). */
function attachPassages(parts: PrintQuestion[][], passages: Passage[] | undefined): void {
  if (!passages?.length) return;
  const of = new Map<string, Passage>();
  for (const p of passages) for (const id of p.itemIds) if (!of.has(id)) of.set(id, p);
  const printed = new Set<string>();
  for (const list of parts) {
    list.forEach((x, i) => {
      if (x.kind !== 'item') return;
      const p = of.get(x.itemId);
      if (!p) return;
      const prev = list[i - 1];
      if (prev?.kind === 'item' && of.get(prev.itemId)?.id === p.id) return;
      let to = x.no;
      for (let j = i + 1; j < list.length; j++) {
        const y = list[j]!;
        if (y.kind !== 'item' || of.get(y.itemId)?.id !== p.id) break;
        to = y.no;
      }
      x.passage = {
        id: p.id, title: p.title, ...(p.author ? { author: p.author } : {}), genre: p.genre,
        blocks: passageBlocks(p).map((b) => b.lines), glossary: p.glossary ?? [], from: x.no, to,
        ...(printed.has(p.id) ? { repeat: true } : {}),
      };
      printed.add(p.id);
    });
  }
}

/** Dòng dẫn trước bài đọc trên đề in. */
export function passageLead(p: PrintPassage): string {
  const range = p.from === p.to ? `câu ${p.from}` : `các câu từ ${p.from} đến ${p.to}`;
  return p.repeat ? `Dựa vào bài đọc “${p.title}” ở trên, em trả lời ${range}.` : `Đọc bài sau và trả lời ${range}:`;
}

/** Phiếu đáp án + hướng dẫn chấm cho một đề / mã đề (cùng cách đánh số với buildPaperDoc). */
export function buildKeyDoc(paper: PaperDoc, items: Record<string, Item | undefined>, essays: ExamEssay[] | undefined, withGuide: boolean): KeyDoc {
  const rows: KeyRow[] = [];
  for (const part of paper.parts) {
    for (const q of part.questions) {
      if (q.kind === 'item') {
        const it = items[q.itemId];
        rows.push({ no: q.no, level: q.level, answer: it ? itemKeyText(it) : '', points: q.points, guide: withGuide && it?.explanation ? it.explanation : '', ...(q.baseNo ? { baseNo: q.baseNo } : {}) });
      } else {
        const e = essays?.find((x) => x.id === q.essayId);
        rows.push({ no: q.no, answer: 'Tự luận — thầy/cô chấm', points: q.points, guide: e?.guide?.trim() || '(chưa nhập hướng dẫn chấm)' });
      }
    }
  }
  return { code: paper.code, head: paper.head, rows, total: paper.total };
}

/** Ghi chú cách tính điểm ở cuối phiếu đáp án. */
export function scoringNote(total: number): string {
  const t = String(total).replace('.', ',');
  return `Tổng ${t} điểm${total !== 10 ? ` (quy về thang 10: điểm đạt × 10 : ${t})` : ''}. Điểm bài kiểm tra là số nguyên thang 10, làm tròn 0,5 lên (TT27), thấp nhất 0 điểm.`;
}

/** Bảng đáp án tổng hợp các mã đề: hàng = số câu, cột = mã đề (chỉ phần máy chấm). */
export function codesAnswerTable(papers: { code: string; slots: ExamSlot[]; items: Record<string, Item | undefined> }[]): { codes: string[]; rows: { no: number; cells: string[] }[] } {
  const n = Math.max(0, ...papers.map((p) => p.slots.filter((s) => s.itemId).length));
  const rows = Array.from({ length: n }, (_, i) => ({
    no: i + 1,
    cells: papers.map((p) => {
      const s = p.slots.filter((x) => x.itemId)[i];
      const it = s ? p.items[s.itemId!] : undefined;
      return it ? itemKeyShort(it) : '';
    }),
  }));
  return { codes: papers.map((p) => p.code), rows };
}

export const LEVEL_SHORT: Record<ExamLevel, string> = Object.fromEntries(Object.entries(EXAM_LEVEL_LABEL).map(([k, v]) => [k, v.replace('Mức ', 'M')])) as Record<ExamLevel, string>;
