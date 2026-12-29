/**
 * Câu hỏi có dòng "Dạng: …" (mẫu Word / dán văn bản) → câu nháp đủ 16 dạng. THUẦN, không ném lỗi.
 *
 * Mỗi câu: "Câu 1: <đề>" rồi "Dạng: <tên dạng>", sau đó các dòng theo dạng (xem buildWordTemplateDocx / docs):
 *   Chọn 1 đáp án, Chọn nhiều đáp án, Thăm dò ý kiến, Nghe và chọn : A. … B. … + "Đáp án: B" (nhiều: "A, C")
 *   Đúng – Sai                     : "Đáp án: Đúng" | "Sai"
 *   Điền ngắn                      : "Đáp án: 24; hai mươi tư" + "Đơn vị: cm"
 *   Sắp xếp thứ tự                 : A. B. C. ghi ĐÚNG thứ tự (hoặc thêm "Đáp án: B, A, C")
 *   Nối cặp                        : A. vế trái = vế phải (dấu = hoặc → hoặc |)
 *   Sắp xếp câu                    : "Câu đúng: Em / đi học / đúng giờ / ."
 *   Phân loại từ / Kéo thả vào ô   : "Nhóm Vần ang: cây bàng, cá vàng" / "Ô Dưới nước: con cá, con tôm"
 *                                    + "Thẻ nhiễu: và, nhưng" (Phân loại từ: thẻ không thuộc nhóm nào, tuỳ chọn)
 *   Đúng – Sai nhiều ý             : a) … b) … (mỗi nhận định một dòng) + "Đáp án: Đ, S, Đ, S"
 *                                    (hoặc ghi (Đ) / (S) ở cuối mỗi nhận định)
 *   Điền vào đoạn văn              : "Đoạn văn: Cây cối [đâm] chồi …" (nhiều cách đúng: [đâm|nảy]) + "Kho từ: …" (tuỳ chọn)
 *   Chọn trong câu                 : "Đoạn văn: My name [am|*is|are] Mai." (dấu * trước lựa chọn đúng)
 *   Nghe và chọn                   : + "Đọc cho HS nghe: con mèo"
 *   Ghi âm đọc to                  : "Đoạn đọc: …" (nhiều dòng) + "Thời gian: 30" (giây)
 *   Vẽ và tô                       : chỉ cần đề
 *   Đồ dùng toán                   : "Que tính: 26 + 7" (+ "Lựa chọn: 31, 33, 23") hoặc "Đồng hồ: 3 giờ 30 phút"
 *   Chạm vào hình                  : đề + "Vùng đúng: …" (ghi chú); ảnh và vùng chạm thêm ở bước soát (Sửa chi tiết)
 * Đề bằng tiếng Anh (mọi dạng): thêm "Giọng: Tiếng Anh" để máy đọc bằng giọng Anh.
 * Dòng chung (mọi dạng): Hướng dẫn: / Gợi ý: (cách làm), Lời giải: / Giải thích: (nhiều dòng được), Mức độ:, Môn:, Lớp:, Mã kĩ năng:
 */
import { ACTIVITY_TYPES, parseEvidence, parseReadingSkill, uid, withSkillTag, type Choice, type Item, type ItemType } from '@openedu/contracts';
import { parseTerm, withTermTag } from '../items/xep';
import { foldVietnamese } from '../text';
import { parseDifficulty, parseGrade, parseSkills, parseSubject } from './template';
import { resolveChoiceAnswer } from './textParser';
import { letterId, makeMcq, makeShort, makeTrueFalse, newRowId, type DraftItem, type DraftSource, type ImportDefaults } from './types';

export type TypedKind = ItemType | 'TRUE_FALSE';

const fold = (s: string): string => foldVietnamese(String(s ?? '')).replace(/[–—-]/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Tên dạng (đã bỏ dấu) → dạng. Gồm tên trên giao diện (ACTIVITY_TYPES) và cách gọi quen thuộc. */
const KIND_NAMES: [TypedKind, string[]][] = [
  ['MCQ', ['trac nghiem', 'trac nghiem 1 dap an', 'chon mot dap an', 'mot dap an', 'mcq']],
  ['MCQ_MULTIPLE', ['nhieu dap an', 'chon nhieu', 'trac nghiem nhieu dap an']],
  ['TRUE_FALSE', ['dung sai', 'dung hay sai', 'dung hoac sai', 'd s', 'true false']],
  ['TRUE_FALSE_MULTI', ['dung sai nhieu y', 'dung sai phuc hop', 'dung sai 4 y', 'dung sai nhieu nhan dinh', 'nhieu nhan dinh', 'dung sai tung y']],
  ['SHORT_ANSWER', ['dien dap an', 'dien so', 'tra loi ngan', 'dien']],
  ['ORDERING', ['sap xep', 'xep thu tu']],
  ['MATCHING', ['noi', 'noi cot', 'ghep cap', 'ghep doi']],
  ['DRAG_DROP', ['keo tha', 'keo vao o', 'keo tha vao o']],
  ['SENTENCE_SCRAMBLE', ['xep cau', 'sap xep tu thanh cau', 'xep tu thanh cau']],
  ['WORD_CLASSIFY', ['phan loai', 'xep nhom', 'phan nhom']],
  ['FILL_IN_PASSAGE', ['dien vao cho trong', 'dien khuyet', 'dien tu vao doan van']],
  ['INLINE_DROPDOWN', ['chon tu trong cau', 'chon trong doan', 'danh sach chon']],
  ['LISTEN_CHOOSE', ['nghe chon', 'nghe roi chon']],
  ['HOTSPOT', ['cham hinh', 'chon vung tren hinh']],
  ['DRAW', ['ve', 'to mau', 've hinh']],
  ['RECORD_READ', ['doc to', 'ghi am', 'luyen doc']],
  ['MATH_MANIPULATIVE', ['que tinh', 'dong ho', 'do dung hoc toan']],
  ['POLL', ['tham do', 'binh chon', 'khao sat']],
  ['OPEN_RESPONSE', ['tra loi viet', 'tu luan', 'tu luan ngan', 'viet cau tra loi', 'gv cham', 'giao vien cham', 'cau hoi mo', 'tra loi bang cau van']],
];
const KIND_INDEX = new Map<string, TypedKind>();
for (const a of ACTIVITY_TYPES) KIND_INDEX.set(fold(a.label.replace(/\(mới\)/, '')), a.type);
for (const [k, list] of KIND_NAMES) for (const n of list) KIND_INDEX.set(n, k);
KIND_INDEX.set(fold('Đúng – Sai'), 'TRUE_FALSE');

export function parseTypedKind(v: string): TypedKind | null {
  const f = fold(v);
  return KIND_INDEX.get(f) ?? null;
}

/** Tên chuẩn (để ghi lên mẫu). */
export const TYPED_KIND_LABEL: Record<TypedKind, string> = {
  ...(Object.fromEntries(ACTIVITY_TYPES.map((a) => [a.type, a.label])) as Record<ItemType, string>),
  TRUE_FALSE: 'Đúng – Sai',
};

export const TYPE_LINE = /^(?:dạng|loại)(?:\s+câu(?:\s+hỏi)?)?\s*[:：]\s*(\S.*)$/i;
export const isTypedBlock = (lines: string[]): boolean => lines.some((l) => TYPE_LINE.test(l.trim()));

type Field =
  | 'answer' | 'hint' | 'expl' | 'difficulty' | 'subject' | 'grade' | 'term' | 'skills' | 'unit' | 'passage' | 'bank' | 'listen' | 'lang'
  | 'sentence' | 'seconds' | 'sticks' | 'clock' | 'choices' | 'regions' | 'colors' | 'note' | 'extra'
  | 'sample' | 'criteria' | 'minWords' | 'readSkill' | 'evidence';
const FIELDS: [Field, string[]][] = [
  ['answer', ['dap an', 'dap an dung', 'd a', 'da', 'ket qua', 'dap so', 'thu tu dung']],
  ['hint', ['goi y', 'huong dan', 'goi y cach lam', 'huong dan cach lam', 'cach lam']],
  ['expl', ['giai thich', 'loi giai', 'bai giai', 'loi giai chi tiet', 'huong dan giai', 'dap an chi tiet']],
  ['difficulty', ['muc do', 'muc']],
  ['subject', ['mon', 'mon hoc']],
  ['grade', ['lop', 'khoi']],
  ['term', ['hoc ki', 'hoc ky', 'hk']],
  ['skills', ['ma ki nang', 'ma ky nang', 'ki nang', 'ky nang', 'yccd', 'ma yccd']],
  ['unit', ['don vi']],
  ['passage', ['doan van', 'doan doc', 'bai doc', 'van ban', 'noi dung doc']],
  ['bank', ['kho tu', 'tu cho san', 'cac tu']],
  ['listen', ['doc cho hs nghe', 'doc cho hoc sinh nghe', 'noi dung nghe', 'may doc', 'nghe']],
  ['lang', ['giong', 'giong doc', 'ngon ngu']],
  ['sentence', ['cau dung', 'cau hoan chinh', 'thu tu tu']],
  ['seconds', ['thoi gian', 'thoi gian ghi am', 'so giay']],
  ['sticks', ['que tinh', 'phep tinh']],
  ['clock', ['dong ho', 'gio']],
  ['choices', ['lua chon', 'cac lua chon']],
  ['regions', ['vung dung', 'vung cham']],
  ['colors', ['mau', 'mau to']],
  ['note', ['ghi chu', 'luu y', 'chu y']],
  ['sample', ['dap an mau', 'bai mau', 'cau tra loi mau', 'tra loi mau', 'goi y tra loi']],
  ['criteria', ['y can co', 'cac y can co', 'cach cho diem', 'tieu chi', 'tieu chi cham', 'huong dan cham', 'bieu diem']],
  ['minWords', ['so tu toi thieu', 'it nhat', 'toi thieu']],
  ['readSkill', ['ki nang doc', 'ky nang doc', 'qua trinh doc']],
  ['evidence', ['bang chung', 'can cu', 'dan chung']],
  ['extra', ['the nhieu', 'tu nhieu', 'the gay nhieu', 'khong thuoc nhom nao', 'the khong thuoc nhom nao']],
];
const FIELD_INDEX = new Map<string, Field>();
for (const [k, list] of FIELDS) for (const n of list) FIELD_INDEX.set(n, k);

const OPTION = /^[*✓✔☑]?\s*\(?([A-Ha-h])\s*[.)]\s*(.*)$/;
const GROUP = /^(?:nhóm|ô|cột|hộp)\s+(.+?)\s*[:：]\s*(.*)$/i;
const MARKS = /[✓✔☑]/g;
/** Dòng chữ dài: các dòng sau nối tiếp vào cùng mục. */
const LONG: ReadonlySet<string> = new Set<Field>(['passage', 'expl', 'hint', 'sample', 'criteria']);
/** Các dạng có lựa chọn / thẻ ghi "A. …" hoặc "- …". */
const LETTERED: ReadonlySet<TypedKind> = new Set<TypedKind>(['MCQ', 'MCQ_MULTIPLE', 'LISTEN_CHOOSE', 'POLL', 'ORDERING', 'MATCHING', 'TRUE_FALSE_MULTI']);

/** Danh sách thẻ: có dấu ; thì ngăn bằng ;. Không có thì bằng dấu phẩy ("3,5, 4,2": phẩy giữa hai chữ số là số thập phân). */
export function splitCards(v: string): string[] {
  const s = String(v ?? '');
  const parts = s.includes(';') ? s.split(';') : (/,\s/.test(s) ? s.replace(/(\d),(?=\d)/g, '$1\u0001') : s).split(',');
  return parts.map((x) => x.replace(/\u0001/g, ',').trim()).filter(Boolean);
}

export interface TypedScan {
  num: number | null;
  prompt: string[];
  kind: TypedKind | null;
  kindRaw: string;
  fields: Partial<Record<Field, string>>;
  options: { text: string; marked: boolean }[];
  groups: { label: string; items: string[] }[];
  bullets: string[];
}

/** Tách một khối câu thành đề, dạng, các mục, lựa chọn, nhóm (dùng cả ở chỗ xuất Word để soát tệp đọc lại được). */
export function scanTyped(lines: string[]): TypedScan {
  const p: TypedScan = { num: null, prompt: [], kind: null, kindRaw: '', fields: {}, options: [], groups: [], bullets: [] };
  let last: Field | 'prompt' | 'option' | null = 'prompt';
  for (const [li, raw] of lines.entries()) {
    const l = raw.trim();
    if (!l) {
      if (last === 'prompt' && p.prompt.length) last = null;
      continue;
    }
    const t = l.match(TYPE_LINE);
    if (t) {
      p.kindRaw = t[1].trim();
      p.kind = parseTypedKind(p.kindRaw);
      last = null;
      continue;
    }
    // "Hộp bánh dài 20 cm … khoảng:" ở ngay đầu câu là đề bài, không phải một nhóm để xếp thẻ
    const long = !!last && LONG.has(last);
    const g = p.prompt.length || p.kind ? l.match(GROUP) : null;
    if (g && !(long && p.kind && p.kind !== 'WORD_CLASSIFY' && p.kind !== 'DRAG_DROP')) {
      p.groups.push({ label: g[1].trim(), items: splitCards(g[2]) });
      last = null;
      continue;
    }
    const f = l.match(/^([^:：]{1,40})[:：]\s*(.*)$/);
    const field = f ? FIELD_INDEX.get(fold(f[1])) : undefined;
    // "Câu 3: Phép tính: 4 + 5 = ?" — ngay sau số câu là đề bài. "Đáp số: 25 cm" trong lời giải là một dòng của lời giải.
    const isText = (li === 0 && !!field && !LONG.has(field) && field !== 'sentence' && field !== 'listen')
      || (field === 'answer' && long && !!p.fields.answer && /^(?:đáp số|kết quả)/i.test(l));
    if (f && field && !isText) {
      p.fields[field] = f[2].trim();
      last = field;
      continue;
    }
    const o = l.match(OPTION);
    // "a) …" trong lời giải (sau khi đã đủ lựa chọn, hoặc dạng không có lựa chọn) là một dòng của lời giải.
    const inText = long && !!p.kind && (!LETTERED.has(p.kind) || (p.options.length >= 2 && o?.[1]?.toLowerCase() !== letterId(p.options.length)));
    if (o && !inText && (p.kind || p.prompt.length)) {
      const marked = /^[*✓✔☑]/.test(l) || MARKS.test(o[2]) || /\s*\*\s*$/.test(o[2]);
      MARKS.lastIndex = 0;
      p.options.push({ text: o[2].replace(MARKS, '').replace(/\s*\*\s*$/, '').trim(), marked });
      last = 'option';
      continue;
    }
    if (/^[-•+]\s+/.test(l) && p.kind && !long) {
      p.bullets.push(l.replace(/^[-•+]\s+/, '').trim());
      last = null;
      continue;
    }
    // dòng nối tiếp
    if (last === 'prompt' || (last === null && !p.kind && !p.options.length)) p.prompt.push(l.replace(MARKS, ''));
    else if (long) p.fields[last as Field] = `${p.fields[last as Field] ?? ''}\n${l}`.trim();
    else if (last === 'option' && p.options.length) p.options[p.options.length - 1].text += ` ${l}`;
    else p.prompt.push(l.replace(MARKS, ''));
  }
  return p;
}

/** Mũi tên trước, rồi "|", cuối cùng mới tới "=" ("0,25 × 4 = → 1"). */
function splitPair(cell: string): [string, string] | null {
  const m = cell.match(/\s*(?:→|->|=>)\s*/) ?? cell.match(/\s*\|\s*/) ?? cell.match(/\s*=\s*/);
  if (!m || m.index === undefined) return null;
  const left = cell.slice(0, m.index).trim();
  const right = cell.slice(m.index + m[0].length).trim();
  return left && right ? [left, right] : null;
}

function truth(v: string): boolean | null {
  const f = fold(v);
  if (['dung', 'd', 'true', 'a', '1', 'co'].includes(f)) return true;
  if (['sai', 's', 'false', 'b', '0', 'khong'].includes(f)) return false;
  return null;
}

/** "B, A, C" / "2,1,3" / "BAC" → hoán vị chỉ số. */
function orderIdx(answer: string, n: number): number[] | null {
  const tokens = answer.match(/[A-Ha-h](?![a-zà-ỹ])|\d+/g) ?? [];
  const idx = tokens.map((t) => (/\d/.test(t) ? Number(t) - 1 : t.toLowerCase().charCodeAt(0) - 97));
  return idx.length === n && new Set(idx).size === n && idx.every((i) => i >= 0 && i < n) ? idx : null;
}

/** [a|b] → {{b1}}; trả về đoạn đã thay + nội dung từng chỗ trống. */
function blanks(passage: string, prefix: 'b' | 'd'): { text: string; parts: string[][] } {
  const parts: string[][] = [];
  const text = passage.replace(/\[([^\]\n]+)\]/g, (_m, inner: string) => {
    parts.push(inner.split('|').map((x) => x.trim()).filter(Boolean));
    return `{{${prefix}${parts.length}}}`;
  });
  return { text, parts };
}

const PLACEHOLDER_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#eef2f7"/><text x="160" y="105" font-family="sans-serif" font-size="18" text-anchor="middle" fill="#64748b">Thêm ảnh ở bước soát</text></svg>')}`;

const num = (s: string): number | null => {
  const n = Number(String(s).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** Một khối câu có "Dạng:" → câu nháp. `fallbackAnswer`: đáp án lấy từ bảng đáp án cuối đề (nếu có). */
export function parseTypedBlock(lines: string[], d0: ImportDefaults, source: DraftSource, fallbackAnswer?: string): DraftItem {
  const raw = lines.join('\n').trim();
  const p = scanTyped(lines);
  const notes: string[] = [];
  let review: string | undefined;
  const F = p.fields;
  const subject = F.subject ? parseSubject(F.subject) : undefined;
  const grade = F.grade ? parseGrade(F.grade) : undefined;
  const difficulty = F.difficulty ? parseDifficulty(F.difficulty) : undefined;
  if (F.subject && !subject) notes.push(`Không hiểu môn «${F.subject}»`);
  if (F.grade && !grade) notes.push(`Không hiểu lớp «${F.grade}»`);
  const term = F.term ? parseTerm(F.term) : undefined;
  if (F.term && !term) notes.push(`Không hiểu học kì «${F.term}» (ghi 1 hoặc 2)`);
  if (F.difficulty && !difficulty) notes.push(`Không hiểu mức độ «${F.difficulty}»`);
  const d: ImportDefaults = { ...d0, subject: subject ?? d0.subject, grade: grade ?? d0.grade };
  const prompt = p.prompt.join('\n').trim();
  const answer = (F.answer ?? fallbackAnswer ?? '').trim();
  const opts = p.options.map((o) => o.text);
  const base = { id: uid('it'), grade: d.grade, subject: d.subject, prompt: { text: prompt }, stars: 1 };
  let kind = p.kind;
  if (!kind) {
    notes.push(`Không hiểu dạng «${p.kindRaw}» — đã đoán theo nội dung`);
    kind = opts.length >= 2 ? 'MCQ' : 'SHORT_ANSWER';
  }

  let item: Item;
  const markedIdx = p.options.map((o, i) => (o.marked ? i : -1)).filter((i) => i >= 0);
  const choiceAnswer = (): number[] => {
    if (answer) {
      const r = resolveChoiceAnswer(answer, opts);
      if (r) return r;
      notes.push(`Không hiểu đáp án «${answer}»`);
    }
    return markedIdx;
  };
  switch (kind) {
    case 'MCQ':
    case 'MCQ_MULTIPLE': {
      const c = choiceAnswer();
      item = makeMcq(prompt, opts, c, d, kind === 'MCQ_MULTIPLE');
      if (kind === 'MCQ' && c.length > 1) notes.push('Có nhiều đáp án đúng nên chuyển thành "Chọn nhiều đáp án"');
      break;
    }
    case 'TRUE_FALSE': {
      const v = answer ? truth(answer) : null;
      if (answer && v === null) notes.push(`Không hiểu đáp án «${answer}» (ghi Đúng hoặc Sai)`);
      item = makeTrueFalse(prompt, v, d);
      break;
    }
    case 'TRUE_FALSE_MULTI': {
      // Mỗi nhận định: "a) …" / "A. …", có thể ghi (Đ) / (S) ở cuối. Hoặc "Đáp án: Đ, S, Đ, S".
      const rows = (opts.length ? opts : p.bullets).map((t) => {
        const m = t.match(/\s*[([]\s*(đúng|sai|đ|s|d)\s*[)\]]\s*$/i);
        return { text: m ? t.slice(0, m.index).trim() : t.trim(), mark: m ? truth(m[1]) : null };
      });
      const statements: Choice[] = rows.map((r, i) => ({ id: letterId(i), text: r.text }));
      const truthMap: Record<string, boolean> = {};
      const tokens = answer ? answer.split(/[\s,;/|]+/).map((x) => x.trim()).filter(Boolean) : [];
      if (tokens.length) {
        const vals = tokens.map((x) => truth(x.replace(/^[a-h]\s*[).:=-]\s*/i, '')));
        if (vals.length === statements.length && vals.every((v) => v !== null)) vals.forEach((v, i) => { truthMap[statements[i].id] = v as boolean; });
        else notes.push(`Không hiểu đáp án «${answer}» — ghi Đ hoặc S cho từng nhận định, ví dụ "Đ, S, Đ, S"`);
      } else rows.forEach((r, i) => { if (r.mark !== null) truthMap[statements[i].id] = r.mark; });
      item = { ...base, type: 'TRUE_FALSE_MULTI', payload: { statements }, key: { truth: truthMap } };
      if (statements.length < 2) review = 'Cần ít nhất 2 nhận định (a) …, b) …), mỗi nhận định một dòng';
      else if (statements.length > 6) review = 'Tối đa 6 nhận định';
      break;
    }
    case 'SHORT_ANSWER':
      item = makeShort(prompt, answer.split(/\s*[;|]\s*|\s+hoặc\s+/i), d, F.unit);
      break;
    case 'POLL':
      item = { ...base, type: 'POLL', payload: { options: opts.map((text, i) => ({ id: letterId(i), text })) }, key: null };
      if (opts.length < 2) review = 'Thăm dò ý kiến cần ít nhất 2 lựa chọn (A., B., …)';
      break;
    case 'LISTEN_CHOOSE': {
      const c = choiceAnswer();
      const listen = (F.listen ?? '').trim();
      item = {
        ...base, type: 'LISTEN_CHOOSE',
        prompt: { text: prompt || 'Em nghe rồi chọn đáp án đúng.', ...(listen ? { speak: listen } : {}) },
        payload: { options: opts.map((text, i) => ({ id: letterId(i), text })), columns: 2 },
        key: { correct: c[0] !== undefined ? letterId(c[0]) : '' },
      };
      if (!listen) notes.push('Chưa có "Đọc cho HS nghe:" — máy sẽ đọc đề bài');
      break;
    }
    case 'ORDERING': {
      const cards = opts.length ? opts : p.bullets;
      const items: Choice[] = cards.map((text, i) => ({ id: `i${i + 1}`, text }));
      let order = items.map((c) => c.id);
      if (answer) {
        const idx = orderIdx(answer, cards.length);
        if (idx) order = idx.map((i) => items[i].id);
        else notes.push(`Không hiểu thứ tự «${answer}» — dùng thứ tự A, B, C… như đã ghi`);
      }
      item = { ...base, type: 'ORDERING', payload: { items }, key: { order } };
      break;
    }
    case 'MATCHING': {
      const cells = (opts.length ? opts : p.bullets).map(splitPair);
      const good = cells.filter((x): x is [string, string] => !!x);
      if (good.length !== cells.length) review = 'Mỗi cặp của câu Nối cặp cần ghi "vế trái = vế phải"';
      const left: Choice[] = good.map((x, i) => ({ id: `l${i + 1}`, text: x[0] }));
      const right: Choice[] = good.map((x, i) => ({ id: `r${i + 1}`, text: x[1] }));
      item = { ...base, type: 'MATCHING', payload: { left, right }, key: { pairs: Object.fromEntries(left.map((l, i) => [l.id, right[i].id])) } };
      break;
    }
    case 'SENTENCE_SCRAMBLE': {
      const s = (F.sentence ?? F.answer ?? '').trim();
      const parts = s.includes('/') ? s.split('/') : s.split(/\s+/);
      const words: Choice[] = parts.map((x) => x.trim()).filter(Boolean).map((text, i) => ({ id: `w${i + 1}`, text }));
      item = { ...base, type: 'SENTENCE_SCRAMBLE', payload: { words }, key: { order: words.map((w) => w.id) } };
      if (!words.length) review = 'Thiếu dòng "Câu đúng: Em / đi học / đúng giờ / ."';
      break;
    }
    case 'WORD_CLASSIFY':
    case 'DRAG_DROP': {
      const groups = p.groups.filter((g) => g.label);
      if (groups.length < 2) review = `Cần ít nhất 2 dòng "${kind === 'DRAG_DROP' ? 'Ô' : 'Nhóm'} <tên>: thẻ 1, thẻ 2"`;
      const tokens: Choice[] = [];
      const placement: Record<string, string> = {};
      const gid = kind === 'DRAG_DROP' ? 'z' : 'g';
      const tid = kind === 'DRAG_DROP' ? 't' : 'w';
      groups.forEach((g, gi) => g.items.forEach((text) => {
        const id = `${tid}${tokens.length + 1}`;
        tokens.push({ id, text });
        placement[id] = `${gid}${gi + 1}`;
      }));
      const extras = splitCards(F.extra ?? '');
      if (kind === 'DRAG_DROP') {
        item = { ...base, type: 'DRAG_DROP', payload: { tokens, zones: groups.map((g, i) => ({ id: `z${i + 1}`, label: g.label })) }, key: { placement } };
        if (extras.length) notes.push('Dạng Kéo thả vào ô không dùng thẻ nhiễu — đã bỏ dòng "Thẻ nhiễu"');
      } else {
        for (const text of extras) tokens.push({ id: `${tid}${tokens.length + 1}`, text });
        item = {
          ...base, type: 'WORD_CLASSIFY',
          payload: { words: tokens, groups: groups.map((g, i) => ({ id: `g${i + 1}`, label: g.label })), ...(extras.length ? { distractors: true } : {}) },
          key: { placement },
        };
      }
      break;
    }
    case 'FILL_IN_PASSAGE': {
      const src = (F.passage ?? '').trim() || prompt;
      const b = blanks(src, 'b');
      if (!b.parts.length) review = 'Đoạn văn cần có chỗ trống ghi trong ngoặc vuông, ví dụ: Cây cối [đâm] chồi';
      const keyBlanks = Object.fromEntries(b.parts.map((alts, i) => [`b${i + 1}`, alts]));
      let bank: Choice[] | undefined;
      if (F.bank !== undefined) {
        const listed = splitCards(F.bank);
        const all = [...b.parts.map((a) => a[0]).filter(Boolean)];
        for (const w of listed) if (!all.some((x) => x.toLowerCase() === w.toLowerCase())) all.push(w);
        bank = all.map((text, i) => ({ id: `w${i + 1}`, text }));
      }
      item = { ...base, prompt: { text: F.passage ? prompt || 'Điền từ thích hợp vào chỗ trống.' : 'Điền từ thích hợp vào chỗ trống.' }, type: 'FILL_IN_PASSAGE', payload: { passage: b.text, ...(bank ? { bank } : {}) }, key: { blanks: keyBlanks } };
      break;
    }
    case 'INLINE_DROPDOWN': {
      const src = (F.passage ?? '').trim() || prompt;
      const b = blanks(src, 'd');
      const dropdowns: Record<string, Choice[]> = {};
      const keyB: Record<string, string> = {};
      let missing = 0;
      b.parts.forEach((alts, i) => {
        const id = `d${i + 1}`;
        const list = alts.map((a, j) => ({ id: `o${j + 1}`, text: a.replace(/^\*\s*/, '') }));
        dropdowns[id] = list;
        const star = alts.findIndex((a) => a.startsWith('*'));
        if (star >= 0) keyB[id] = list[star].id;
        else missing++;
      });
      if (!b.parts.length) review = 'Đoạn văn cần có ô chọn trong ngoặc vuông, ví dụ: My name [am|*is|are] Mai.';
      if (missing) notes.push(`${missing} ô chọn chưa đánh dấu * trước lựa chọn đúng`);
      const ok = !missing && b.parts.length > 0;
      item = { ...base, prompt: { text: F.passage ? prompt || 'Chọn từ đúng.' : 'Chọn từ đúng.' }, type: 'INLINE_DROPDOWN', payload: { passage: b.text, dropdowns }, ...(ok ? { key: { blanks: keyB } } : {}) } as Item;
      break;
    }
    case 'RECORD_READ': {
      const text = (F.passage ?? '').trim();
      const sec = Math.round(num(F.seconds ?? '') ?? 60);
      item = { ...base, prompt: { text: prompt || 'Em đọc to đoạn văn rồi ghi âm gửi thầy/cô nhé.' }, type: 'RECORD_READ', payload: { text, maxSeconds: Math.min(180, Math.max(10, sec)) }, key: null };
      if (!text) review = 'Thiếu dòng "Đoạn đọc: …"';
      break;
    }
    case 'DRAW':
      item = { ...base, type: 'DRAW', payload: {}, key: null };
      break;
    case 'OPEN_RESPONSE': {
      const sample = (F.sample ?? answer).trim();
      const criteria = (F.criteria ?? '').trim();
      const mw = Math.round(num((F.minWords ?? '').replace(/[^\d.,]/g, '')) ?? 0);
      item = {
        ...base,
        prompt: { text: prompt },
        type: 'OPEN_RESPONSE',
        payload: { ...(mw > 0 ? { minWords: Math.min(300, mw) } : {}) },
        key: sample || criteria ? { ...(sample ? { sample } : {}), ...(criteria ? { criteria } : {}) } : null,
      } as Item;
      if (!sample && !criteria) notes.push('Nên có "Đáp án mẫu: …" hoặc "Ý cần có: …" để thầy/cô chấm cho thống nhất');
      break;
    }
    case 'MATH_MANIPULATIVE': {
      if (F.clock !== undefined) {
        const m = F.clock.match(/(\d{1,2})\s*(?:giờ|h|:|g)\s*(\d{1,2})?/i);
        const h = m ? Number(m[1]) % 12 : NaN;
        const mi = m?.[2] ? Number(m[2]) : 0;
        item = { ...base, type: 'MATH_MANIPULATIVE', payload: { kind: 'clock' }, ...(m && mi < 60 ? { key: { value: h * 60 + mi } } : {}) } as Item;
        if (!m || mi >= 60) review = `Không hiểu giờ «${F.clock}» (ví dụ: 3 giờ 30 phút)`;
      } else {
        const m = (F.sticks ?? '').match(/^\s*(\d{1,3})\s*([+\-–])\s*(\d{1,3})\s*$/);
        if (m) {
          const a = Number(m[1]);
          const b = Number(m[3]);
          const op = m[2] === '+' ? '+' : '-';
          const value = op === '+' ? a + b : a - b;
          let choices = (F.choices ?? '').split(/\s*[,;]\s*/).map(num).filter((x): x is number => x !== null);
          if (choices.length && !choices.includes(value)) choices = [value, ...choices];
          item = { ...base, type: 'MATH_MANIPULATIVE', payload: { kind: 'sticks', operands: [a, b], op, ...(choices.length ? { choices } : {}) }, key: { value } };
          if (value < 0) review = 'Phép trừ cho kết quả âm';
        } else {
          item = { ...base, type: 'MATH_MANIPULATIVE', payload: { kind: 'sticks', operands: [0, 0], op: '+' }, key: { value: 0 } };
          review = 'Cần dòng "Que tính: 26 + 7" hoặc "Đồng hồ: 3 giờ 30 phút"';
        }
      }
      break;
    }
    case 'HOTSPOT':
      item = { ...base, type: 'HOTSPOT', payload: { image: PLACEHOLDER_IMAGE, aspect: 1.6, regions: [] } } as Item;
      review = `Dạng Chạm vào hình: bấm "Sửa chi tiết" để thêm ảnh và vẽ vùng chạm${F.regions ? ` (vùng đúng: ${F.regions})` : ''}`;
      break;
    default:
      item = makeShort(prompt, [answer], d);
  }

  if (!item.prompt.text.trim() && kind !== 'FILL_IN_PASSAGE' && kind !== 'INLINE_DROPDOWN') review = review ?? 'Chưa có đề bài';
  if (/\b(anh|english|en)\b/.test(fold(F.lang ?? ''))) item.prompt = { ...item.prompt, lang: 'en-US' };
  if (difficulty) item.difficulty = difficulty;
  else if (d0.difficulty) item.difficulty = d0.difficulty;
  const sk = F.skills ? parseSkills(F.skills, { subject: d.subject, grade: d.grade }) : { codes: [], unknown: [] };
  if (sk.unknown.length) notes.push(`Kĩ năng không có trong danh mục: ${sk.unknown.join(', ')}`);
  if (sk.codes.length) item.skills = sk.codes;
  else if (d0.skills?.length) item.skills = [...d0.skills];
  if (term ?? d0.term) item.tags = withTermTag(item.tags, term ?? d0.term);
  if (F.hint) item.hint = F.hint;
  if (F.expl) item.explanation = F.expl;
  // đọc hiểu: kĩ năng đọc (tag kn:…) + bằng chứng trong bài đọc
  if (F.readSkill) {
    const k = parseReadingSkill(F.readSkill);
    if (k) item.tags = withSkillTag(item.tags, k);
    else notes.push(`Không hiểu kĩ năng đọc «${F.readSkill}» (Tìm thông tin | Suy luận | Hiểu ý, tổng hợp | Đánh giá, liên hệ)`);
  }
  const evidence = F.evidence ? parseEvidence(F.evidence) : null;
  if (F.evidence && !evidence) notes.push(`Không hiểu bằng chứng «${F.evidence}»`);

  return {
    rowId: newRowId(), item, source, notes, raw,
    ...(evidence ? { evidence } : {}),
    ...(review ? { review } : {}),
    given: { ...(subject ? { subject: true } : {}), ...(grade ? { grade: true } : {}), ...(difficulty ? { difficulty: true } : {}), ...(term ? { term: true } : {}) },
  };
}
