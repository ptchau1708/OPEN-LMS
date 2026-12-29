/**
 * Mẫu Excel của ngân hàng câu hỏi: tải mẫu → điền → tải lên; xuất ngân hàng ra đúng mẫu này (sửa trong Excel rồi nhập lại).
 * Thuần (không đụng DOM). Cột — xem TEMPLATE_COLUMNS và docs/PHASE7_QUESTION_BANK.md.
 */
import { parseEvidence, parseReadingSkill, SUBJECTS, SUBJECT_LIST, subjectGradeNote, uid, withSkillTag, type Choice, type Item } from '@openedu/contracts';
import { parseTerm, termTagOf, withTermTag } from '../items/xep';
import { foldVietnamese } from '../text';
import { resolveChoiceAnswer } from './textParser';
import { DIFFICULTY_LABEL, isTrueFalse, letterId, makeMcq, makeShort, makeTrueFalse, newRowId, splitTopics, type DraftItem, type DraftPack, type DraftPassage, type ImportDefaults } from './types';
import { passageCodeKey, PASSAGE_SHEET_GUIDE, PASSAGE_SHEET_NAME, passageSheet, readPassageRows, type PassageSheetResult } from './passageSheet';
import { readXlsx, writeXlsx, type XlsxCell, type XlsxSheet } from './xlsx';
import { bodyLines, hasMedia, IMAGE_ONLY } from './itemLines';
import { parseDifficulty, parseGrade, parseSkills, parseSubject } from './meta';
import { skillsSheet } from './skillsSheet';
import { parseTypedBlock, parseTypedKind, TYPED_KIND_LABEL, type TypedKind } from './typedBlock';

export type TemplateKind = 'MCQ' | 'MCQ_MULTIPLE' | 'SHORT_ANSWER' | 'ORDERING' | 'MATCHING' | 'TRUE_FALSE';

export const KIND_LABEL: Record<TemplateKind, string> = {
  MCQ: 'Trắc nghiệm',
  MCQ_MULTIPLE: 'Nhiều đáp án',
  SHORT_ANSWER: 'Điền đáp án',
  ORDERING: 'Sắp xếp',
  MATCHING: 'Nối cặp',
  TRUE_FALSE: 'Đúng – Sai',
};

type Col = 'kind' | 'prompt' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'answer' | 'hint' | 'explanation' | 'difficulty' | 'subject' | 'grade' | 'skills' | 'unit' | 'id' | 'pack' | 'topics' | 'term' | 'body'
  | 'passage' | 'readSkill' | 'evidence';
const OPT_COLS: Col[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export const TEMPLATE_COLUMNS: { col: Col; header: string; width: number; aliases: string[] }[] = [
  { col: 'kind', header: 'Loại', width: 14, aliases: ['loai', 'loai cau', 'loai cau hoi', 'dang', 'dang cau hoi', 'kieu', 'type'] },
  { col: 'prompt', header: 'Câu hỏi', width: 46, aliases: ['cau hoi', 'de bai', 'noi dung', 'noi dung cau hoi', 'de', 'question'] },
  { col: 'A', header: 'A', width: 18, aliases: ['a', 'dap an a', 'phuong an a', 'lua chon a', 'pa a', 'option a'] },
  { col: 'B', header: 'B', width: 18, aliases: ['b', 'dap an b', 'phuong an b', 'lua chon b', 'pa b', 'option b'] },
  { col: 'C', header: 'C', width: 18, aliases: ['c', 'dap an c', 'phuong an c', 'lua chon c', 'pa c', 'option c'] },
  { col: 'D', header: 'D', width: 18, aliases: ['d', 'dap an d', 'phuong an d', 'lua chon d', 'pa d', 'option d'] },
  { col: 'E', header: 'E', width: 14, aliases: ['e', 'dap an e', 'phuong an e', 'lua chon e', 'option e'] },
  { col: 'F', header: 'F', width: 14, aliases: ['f', 'dap an f', 'phuong an f', 'lua chon f', 'option f'] },
  { col: 'answer', header: 'Đáp án đúng', width: 16, aliases: ['dap an dung', 'dap an', 'da', 'd.a', 'd/a', 'ket qua', 'answer', 'key', 'dap so'] },
  { col: 'hint', header: 'Hướng dẫn / gợi ý cách làm', width: 32, aliases: ['goi y', 'huong dan', 'hint', 'goi y cach lam', 'huong dan cach lam', 'cach lam', 'huong dan / goi y', 'huong dan goi y'] },
  { col: 'explanation', header: 'Lời giải chi tiết', width: 40, aliases: ['giai thich', 'loi giai', 'giai', 'explanation', 'loi giai chi tiet', 'bai giai', 'huong dan giai', 'dap an chi tiet'] },
  { col: 'difficulty', header: 'Mức độ', width: 12, aliases: ['muc do', 'muc', 'do kho', 'level'] },
  { col: 'subject', header: 'Môn', width: 14, aliases: ['mon', 'mon hoc', 'subject'] },
  { col: 'grade', header: 'Lớp', width: 6, aliases: ['lop', 'khoi', 'khoi lop', 'grade'] },
  { col: 'skills', header: 'Mã kĩ năng', width: 22, aliases: ['ma ki nang', 'ma ky nang', 'ki nang', 'ky nang', 'yccd', 'ma yccd', 'skills', 'skill'] },
  { col: 'unit', header: 'Đơn vị', width: 9, aliases: ['don vi', 'unit'] },
  { col: 'id', header: 'Mã câu (không sửa)', width: 20, aliases: ['ma cau', 'ma cau khong sua', 'ma', 'id'] },
  { col: 'pack', header: 'Tên gói', width: 30, aliases: ['ten goi', 'goi', 'goi cau hoi', 'ten goi cau hoi', 'chu de', 'ten bai', 'bai hoc'] },
  { col: 'topics', header: 'Mạch kiến thức', width: 34, aliases: ['mach kien thuc', 'mach', 'mach noi dung'] },
  { col: 'term', header: 'Học kì', width: 8, aliases: ['hoc ki', 'hoc ky', 'hk', 'ki', 'ky'] },
  { col: 'body', header: 'Nội dung theo dạng', width: 46, aliases: ['noi dung theo dang', 'noi dung rieng', 'noi dung rieng cua dang'] },
];

/** Cột đọc hiểu (mẫu Excel đọc hiểu — trang "Câu hỏi"): đọc được ở mọi tệp có các cột này. */
export const READING_COLUMNS: { col: Col; header: string; width: number; aliases: string[] }[] = [
  { col: 'passage', header: 'Mã bài đọc', width: 12, aliases: ['ma bai doc', 'ma bd', 'bai doc'] },
  { col: 'readSkill', header: 'Kĩ năng đọc', width: 18, aliases: ['ki nang doc', 'ky nang doc'] },
  { col: 'evidence', header: 'Bằng chứng', width: 34, aliases: ['bang chung', 'doan chua cau tra loi'] },
];
const ALL_COLUMNS = [...TEMPLATE_COLUMNS, ...READING_COLUMNS];
const HEADERS = TEMPLATE_COLUMNS.map((c) => c.header);
const fold = (s: string): string => foldVietnamese(String(s ?? '')).replace(/[():*]/g, ' ').replace(/[–—-]/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------------- đọc giá trị ô ---------------- */
const KIND_ALIASES: [TemplateKind, string[]][] = [
  ['MCQ_MULTIPLE', ['nhieu dap an', 'chon nhieu', 'chon nhieu dap an', 'trac nghiem nhieu dap an', 'nhieu lua chon dung', 'mcq_multiple', 'multiple']],
  ['MCQ', ['trac nghiem', 'chon 1 dap an', 'chon mot dap an', 'mot dap an', '1 dap an', 'tn', 'mcq', 'trac nghiem 1 dap an']],
  ['SHORT_ANSWER', ['dien dap an', 'dien', 'dien ngan', 'dien so', 'tra loi ngan', 'tu luan ngan', 'tu luan', 'short_answer', 'short']],
  ['ORDERING', ['sap xep', 'sap xep thu tu', 'xep thu tu', 'ordering']],
  ['MATCHING', ['noi cap', 'noi', 'ghep cap', 'ghep doi', 'noi cot', 'matching']],
  ['TRUE_FALSE', ['dung sai', 'dung/sai', 'dung hay sai', 'd/s', 'ds', 'true/false', 'true false']],
];

export function parseKind(v: string): TemplateKind | null {
  const f = fold(v);
  if (!f) return null;
  for (const [k, list] of KIND_ALIASES) if (list.includes(f)) return k;
  return null;
}

export { parseSubject, parseGrade, parseSkills, resolveSkill, parseDifficulty } from './meta';

const PAIR_SEP = /\s*(?:→|->|=>|\|)\s*/;
function splitPair(cell: string): [string, string] | null {
  const m = cell.match(PAIR_SEP);
  const i = m?.index ?? cell.indexOf('=');
  if (i < 0) return null;
  const left = cell.slice(0, i).trim();
  const right = cell.slice(i + (m ? m[0].length : 1)).trim();
  return left && right ? [left, right] : null;
}

/* ---------------- dòng Excel → câu nháp ---------------- */
export interface RowsImportResult {
  drafts: DraftItem[];
  /** Số dòng dữ liệu trống đã bỏ qua. */
  skippedBlank: number;
  /** Dòng tiêu đề tìm thấy ở dòng mấy (từ 1); 0 = không có, dùng thứ tự cột của mẫu. */
  headerRow: number;
  warnings: string[];
}

function findHeader(rows: string[][]): { row: number; map: Partial<Record<Col, number>> } | null {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const map: Partial<Record<Col, number>> = {};
    (rows[r] ?? []).forEach((cell, c) => {
      const f = fold(cell);
      if (!f) return;
      const hit = ALL_COLUMNS.find((t) => fold(t.header) === f) ?? ALL_COLUMNS.find((t) => t.aliases.includes(f));
      if (hit && map[hit.col] === undefined) map[hit.col] = c;
    });
    if (map.prompt !== undefined && (map.answer !== undefined || map.A !== undefined || map.kind !== undefined)) return { row: r, map };
  }
  return null;
}

/**
 * `bank`: các câu đang có (để dòng có "Mã câu" trùng thì CẬP NHẬT câu đó, giữ ảnh / thẻ / sao thưởng).
 * `reading`: bài đọc ở trang "Bài đọc" (mẫu Excel đọc hiểu) — câu có cột Mã bài đọc thuộc bài đọc đó.
 */
export function rowsToDrafts(rowsIn: (string | number | null | undefined)[][], defaults: ImportDefaults, bank: Item[] = [], reading?: PassageSheetResult): RowsImportResult {
  const rows = rowsIn.map((r) => (r ?? []).map((c) => (c === null || c === undefined ? '' : String(c).replace(/\r\n?/g, '\n').trim())));
  const warnings: string[] = [];
  const header = findHeader(rows);
  let map: Partial<Record<Col, number>>;
  let start: number;
  if (header) {
    map = header.map;
    start = header.row + 1;
  } else {
    map = Object.fromEntries(TEMPLATE_COLUMNS.map((t, i) => [t.col, i])) as Record<Col, number>;
    start = 0;
    warnings.push('Không thấy dòng tiêu đề (Loại, Câu hỏi, A, B, C, D, Đáp án đúng…) nên đọc theo thứ tự cột của mẫu.');
  }
  const bankById = new Map(bank.map((b) => [b.id, b]));
  const drafts: DraftItem[] = [];
  let skippedBlank = 0;
  // Gói: ghi "Tên gói" ở dòng đầu của gói, các dòng dưới để trống là cùng gói. Mạch kiến thức gộp theo gói (tối đa 3).
  let curPack: DraftPack | undefined;
  const packs = new Map<string, DraftPack>();

  for (let r = start; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const get = (c: Col): string => (map[c] !== undefined ? row[map[c] as number] ?? '' : '');
    if (!row.some((c) => c)) {
      skippedBlank++;
      continue;
    }
    const notes: string[] = [];
    let review: string | undefined;
    const packName = get('pack').replace(/\s+/g, ' ').trim().slice(0, 150);
    if (packName) {
      const k = fold(packName);
      curPack = packs.get(k) ?? { title: packName, topics: [] };
      packs.set(k, curPack);
    }
    if (get('topics')) {
      const ts = splitTopics(get('topics'));
      if (curPack) curPack.topics = [...new Set([...curPack.topics, ...ts])];
      else {
        curPack = { title: '', topics: ts };
        packs.set('', curPack);
      }
    }
    const prompt = get('prompt');
    if (!prompt && !get('answer') && !get('body') && !OPT_COLS.some((c) => get(c))) {
      // dòng chỉ ghi tên gói / mạch (dòng tiêu đề của gói)
      skippedBlank++;
      continue;
    }
    const opts = OPT_COLS.map(get);
    while (opts.length && !opts[opts.length - 1]) opts.pop();
    const answer = get('answer');
    const subject = parseSubject(get('subject'));
    const grade = parseGrade(get('grade'));
    const difficulty = parseDifficulty(get('difficulty'));
    if (get('subject') && !subject) notes.push(`Không hiểu môn «${get('subject')}»`);
    if (get('grade') && !grade) notes.push(`Không hiểu lớp «${get('grade')}»`);
    const term = get('term') ? parseTerm(get('term')) : undefined;
    if (get('term') && !term) notes.push(`Không hiểu học kì «${get('term')}» (ghi 1 hoặc 2)`);
    if (get('difficulty') && !difficulty) notes.push(`Không hiểu mức độ «${get('difficulty')}»`);
    const d: ImportDefaults = { ...defaults, grade: grade ?? defaults.grade, subject: subject ?? defaults.subject };
    const sk = parseSkills(get('skills'), { subject: d.subject, grade: d.grade });
    if (sk.unknown.length) notes.push(`Kĩ năng không có trong danh mục: ${sk.unknown.join(', ')} — xem trang "Danh mục kĩ năng" của mẫu`);

    let kind = parseKind(get('kind'));
    // Các dạng còn lại (kéo thả, điền đoạn văn, phân loại…): phần riêng của dạng nằm ở cột "Nội dung theo dạng", viết như mẫu Word.
    const typed: TypedKind | null = !kind || get('body') ? parseTypedKind(get('kind')) ?? kind : null;
    if (get('kind') && !kind && !typed) notes.push(`Không hiểu loại «${get('kind')}» — đã tự đoán`);
    if (!kind && !typed) {
      const filled = opts.filter(Boolean).length;
      if (filled >= 2) kind = (resolveChoiceAnswer(answer, opts)?.length ?? 0) > 1 ? 'MCQ_MULTIPLE' : 'MCQ';
      else if (/^(đúng|sai|đ|s)$/i.test(answer)) kind = 'TRUE_FALSE';
      else kind = 'SHORT_ANSWER';
    }

    let item: Item;
    const gaps = opts.some((o) => !o);
    if (typed) {
      // Đoạn có chỗ trống ghi thẳng ở cột Câu hỏi: vẫn hiểu là đoạn văn.
      const inPrompt = (typed === 'FILL_IN_PASSAGE' || typed === 'INLINE_DROPDOWN') && /\[[^\]]+\]/.test(prompt) && !/\[[^\]]+\]/.test(get('body'));
      const t = parseTypedBlock([
        `Dạng: ${TYPED_KIND_LABEL[typed]}`, ...opts.filter(Boolean).map((o, i) => `${letterId(i).toUpperCase()}. ${o.replace(/\s*\n\s*/g, ' ')}`),
        ...(answer ? [`Đáp án: ${answer.replace(/\s*\n\s*/g, ' ')}`] : []), ...(inPrompt ? [`Đoạn văn: ${prompt.replace(/\n/g, ' ')}`] : []), ...get('body').split('\n'),
      ], d, 'xlsx');
      item = { ...t.item, prompt: { ...t.item.prompt, text: (!inPrompt && prompt) || t.item.prompt.text } } as Item;
      notes.push(...t.notes);
      if (t.review && !(t.review === 'Chưa có đề bài' && prompt)) review = t.review;
    } else switch (kind) {
      case 'MCQ':
      case 'MCQ_MULTIPLE': {
        const correct = answer ? resolveChoiceAnswer(answer, opts) : null;
        if (answer && !correct) notes.push(`Không hiểu đáp án «${answer}»`);
        if (kind === 'MCQ' && correct && correct.length > 1) notes.push('Có nhiều đáp án đúng nên chuyển thành dạng "Nhiều đáp án"');
        item = makeMcq(prompt, opts, correct ?? [], d, kind === 'MCQ_MULTIPLE');
        if (gaps) review = 'Có ô lựa chọn bỏ trống ở giữa (ví dụ có A, C mà thiếu B)';
        break;
      }
      case 'TRUE_FALSE': {
        const a = fold(answer);
        const val = ['dung', 'd', 'true', 'a', '1'].includes(a) ? true : ['sai', 's', 'false', 'b', '2', '0'].includes(a) ? false : null;
        if (answer && val === null) notes.push(`Không hiểu đáp án «${answer}» (ghi Đúng hoặc Sai)`);
        item = makeTrueFalse(prompt, val, d);
        break;
      }
      case 'ORDERING': {
        const cards = opts.filter(Boolean);
        const items: Choice[] = cards.map((text, i) => ({ id: `i${i + 1}`, text }));
        let order = items.map((c) => c.id);
        if (answer) {
          const idx = resolveChoiceAnswerOrder(answer, cards.length);
          if (idx) order = idx.map((i) => items[i].id);
          else notes.push(`Không hiểu thứ tự «${answer}» — dùng thứ tự A, B, C… như đã ghi`);
        }
        item = { id: uid('it'), type: 'ORDERING', grade: d.grade, subject: d.subject, prompt: { text: prompt }, stars: 1, payload: { items }, key: { order } };
        break;
      }
      case 'MATCHING': {
        const pairs = opts.filter(Boolean).map(splitPair);
        const good = pairs.filter((p): p is [string, string] => !!p);
        if (good.length !== pairs.length) review = 'Mỗi ô A–F của câu Nối cặp cần ghi "vế trái = vế phải"';
        const left: Choice[] = good.map((p, i) => ({ id: `l${i + 1}`, text: p[0] }));
        const right: Choice[] = good.map((p, i) => ({ id: `r${i + 1}`, text: p[1] }));
        item = { id: uid('it'), type: 'MATCHING', grade: d.grade, subject: d.subject, prompt: { text: prompt }, stars: 1, payload: { left, right }, key: { pairs: Object.fromEntries(left.map((l, i) => [l.id, right[i].id])) } };
        break;
      }
      default:
        item = makeShort(prompt, answer.split(/\s*[;|]\s*|\s+hoặc\s+/i), d, get('unit'));
    }
    if (difficulty) item.difficulty = difficulty;
    else if (defaults.difficulty) item.difficulty = defaults.difficulty;
    if (sk.codes.length) item.skills = sk.codes;
    else if (defaults.skills?.length) item.skills = [...defaults.skills];
    if (get('hint')) item.hint = get('hint');
    if (get('explanation')) item.explanation = get('explanation');

    let updatesExisting = false;
    const old = get('id') ? bankById.get(get('id')) : undefined;
    if (old?.type === 'HOTSPOT' && item.type === 'HOTSPOT') review = undefined; // ảnh và vùng chạm giữ như câu cũ
    else if (!old && opts.includes(IMAGE_ONLY)) review = 'Lựa chọn là hình: bấm "Sửa chi tiết" để thêm ảnh';
    if (old) {
      item = mergeExisting(old, item);
      updatesExisting = true;
    } else if (get('id')) notes.push('Mã câu không có trong ngân hàng — sẽ lưu thành câu mới');

    if (term ?? defaults.term) item.tags = withTermTag(item.tags, term ?? defaults.term);

    // Đọc hiểu: bài đọc của câu, kĩ năng đọc, bằng chứng
    let passage: DraftPassage | undefined;
    const pcode = get('passage');
    if (pcode) {
      passage = reading?.passages.get(passageCodeKey(pcode));
      if (!passage) notes.push(`Không thấy bài đọc mã "${pcode}" ở trang "Bài đọc" — câu lưu như câu thường`);
      else if (!grade && reading?.grades.has(passageCodeKey(pcode))) item.grade = reading.grades.get(passageCodeKey(pcode)) as Item['grade'];
    }
    const rs = get('readSkill');
    if (rs) {
      const k = parseReadingSkill(rs);
      if (k) item.tags = withSkillTag(item.tags, k);
      else notes.push(`Không hiểu kĩ năng đọc «${rs}» (Tìm thông tin | Suy luận | Hiểu ý, tổng hợp | Đánh giá, liên hệ)`);
    }
    const ev = get('evidence') ? parseEvidence(get('evidence')) : null;

    drafts.push({
      rowId: newRowId(), item, source: 'xlsx', notes, raw: `Dòng ${r + 1}`,
      ...(passage ? { passage } : {}), ...(passage && ev ? { evidence: ev } : {}),
      ...(review ? { review } : {}),
      ...(updatesExisting ? { updatesExisting } : {}),
      given: { ...(subject ? { subject: true } : {}), ...(grade ? { grade: true } : {}), ...(difficulty ? { difficulty: true } : {}), ...(term ? { term: true } : {}) },
      ...(curPack ? { pack: curPack } : {}),
    });
  }
  // Mỗi câu trỏ tới đúng đối tượng gói (mạch gộp đủ ở cuối) — chép ra bản riêng cho từng câu.
  for (const d of drafts) if (d.pack) d.pack = { title: d.pack.title, topics: [...d.pack.topics] };
  return { drafts, skippedBlank, headerRow: header ? header.row + 1 : 0, warnings };
}

/** "B, A, C" / "2,1,3" / "BAC" → hoán vị chỉ số; null nếu không phải hoán vị đủ. */
function resolveChoiceAnswerOrder(answer: string, n: number): number[] | null {
  const tokens = answer.match(/[A-Fa-f](?![a-zà-ỹ])|\d+/g) ?? [];
  const idx = tokens.map((t) => (/\d/.test(t) ? Number(t) - 1 : t.toLowerCase().charCodeAt(0) - 97));
  return idx.length === n && new Set(idx).size === n && idx.every((i) => i >= 0 && i < n) ? idx : null;
}

/** Cập nhật câu đã có từ dòng Excel: giữ id, ảnh, âm thanh, thẻ, sao; lựa chọn giữ ảnh/câu đọc theo vị trí. */
function mergeExisting(old: Item, next: Item): Item {
  const keepChoice = (o: Choice | undefined, n: Choice): Choice => (o ? { ...n, ...(o.image && n.text === IMAGE_ONLY ? { text: o.text } : {}), ...(o.image ? { image: o.image } : {}), ...(o.speak ? { speak: o.speak } : {}), ...(o.misconception && o.text === n.text ? { misconception: o.misconception } : {}) } : n);
  /** Thẻ cùng chữ với thẻ cũ thì giữ ảnh, câu đọc của thẻ cũ. */
  const carry = (from: Choice[], to: Choice[]): Choice[] => {
    const left = [...from];
    return to.map((n) => {
      const i = left.findIndex((o) => (o.text || (o.image ? IMAGE_ONLY : '')) === n.text);
      return i < 0 ? n : keepChoice(left.splice(i, 1)[0], n);
    });
  };
  // Phần trả lời không đổi: giữ nguyên thẻ, mã thẻ, ảnh, thiết lập của câu cũ (bài học sinh đã làm vẫn khớp).
  if (old.type === next.type && bodyLines(old).join('\n') === bodyLines(next).join('\n')) next = { ...next, payload: old.payload, key: old.key } as Item;
  const merged = {
    ...next,
    id: old.id,
    prompt: { ...old.prompt, text: next.prompt.text, ...(next.type === 'LISTEN_CHOOSE' && next.prompt.speak ? { speak: next.prompt.speak } : {}) },
    ...(old.stars !== undefined ? { stars: old.stars } : {}),
    ...(old.tags ? { tags: old.tags } : {}),
    ...(old.skill ? { skill: old.skill } : {}),
  } as Item;
  if ((merged.type === 'MCQ' || merged.type === 'MCQ_MULTIPLE') && (old.type === 'MCQ' || old.type === 'MCQ_MULTIPLE')) {
    merged.payload = { ...old.payload, options: merged.payload.options.map((c, i) => keepChoice(old.payload.options[i], c)) };
  } else if (merged.type === 'SHORT_ANSWER' && old.type === 'SHORT_ANSWER') {
    merged.payload = { ...old.payload, ...merged.payload };
    if (old.key && merged.key) merged.key = { ...merged.key, ...(old.key.caseSensitive ? { caseSensitive: true } : {}), ...(old.key.spelling ? { spelling: old.key.spelling } : {}) };
  } else if (merged.type === 'FILL_IN_PASSAGE' && old.type === 'FILL_IN_PASSAGE') {
    if (old.key?.spelling && merged.key) merged.key = { ...merged.key, spelling: old.key.spelling };
  } else if (merged.type === 'OPEN_RESPONSE' && old.type === 'OPEN_RESPONSE') {
    if (old.key?.spelling) merged.key = { ...merged.key, spelling: true };
  } else if (merged.type === 'ORDERING' && old.type === 'ORDERING') {
    merged.payload = { ...old.payload, items: carry(old.payload.items, merged.payload.items) };
  } else if (merged.type === 'MATCHING' && old.type === 'MATCHING') {
    merged.payload = { left: carry(old.payload.left, merged.payload.left), right: carry(old.payload.right, merged.payload.right) };
  } else if (merged.type === 'DRAG_DROP' && old.type === 'DRAG_DROP') {
    merged.payload = { ...merged.payload, tokens: carry(old.payload.tokens, merged.payload.tokens) };
  } else if (merged.type === 'WORD_CLASSIFY' && old.type === 'WORD_CLASSIFY') {
    merged.payload = { ...merged.payload, words: carry(old.payload.words, merged.payload.words) };
  } else if (merged.type === 'POLL' && old.type === 'POLL') {
    merged.payload = { options: carry(old.payload.options, merged.payload.options) };
  } else if (merged.type === 'LISTEN_CHOOSE' && old.type === 'LISTEN_CHOOSE') {
    merged.payload = { ...old.payload, options: merged.payload.options.map((c, i) => keepChoice(old.payload.options[i], c)) };
  } else if (merged.type === 'HOTSPOT' && old.type === 'HOTSPOT') {
    merged.payload = old.payload;
    merged.key = old.key;
  } else if (merged.type === 'DRAW' && old.type === 'DRAW') merged.payload = old.payload;
  return merged;
}

/* ---------------- câu hỏi → dòng Excel ---------------- */
export function templateKindOf(item: Item): TemplateKind | null {
  const plain = (list: Choice[]): boolean => list.every((c) => !!c.text && !c.image);
  switch (item.type) {
    case 'MCQ':
      if (isTrueFalse(item)) return 'TRUE_FALSE';
      return item.payload.options.length <= 6 && plain(item.payload.options) ? 'MCQ' : null;
    case 'MCQ_MULTIPLE':
      return item.payload.options.length <= 6 && plain(item.payload.options) ? 'MCQ_MULTIPLE' : null;
    case 'SHORT_ANSWER':
      return 'SHORT_ANSWER';
    case 'ORDERING':
      return item.payload.items.length <= 6 && plain(item.payload.items) ? 'ORDERING' : null;
    case 'MATCHING':
      return item.payload.left.length <= 6 && item.payload.left.length === item.payload.right.length && plain(item.payload.left) && plain(item.payload.right) ? 'MATCHING' : null;
    default:
      return null;
  }
}

const letters = (idx: number[]): string => idx.filter((i) => i >= 0).map((i) => letterId(i).toUpperCase()).join(', ');

export function itemToRow(item: Item, withId = true, pack?: DraftPack): XlsxCell[] {
  const kind = templateKindOf(item);
  const cell: Partial<Record<Col, XlsxCell>> = {
    kind: kind ? KIND_LABEL[kind] : TYPED_KIND_LABEL[item.type],
    prompt: item.prompt.text,
    hint: item.hint,
    explanation: item.explanation,
    difficulty: item.difficulty ? DIFFICULTY_LABEL[item.difficulty] : '',
    subject: SUBJECTS[item.subject]?.name ?? '',
    grade: item.grade,
    skills: (item.skills ?? []).join(', '),
    term: termTagOf(item) || '',
    ...(withId ? { id: item.id } : {}),
    ...(pack?.title ? { pack: pack.title, topics: pack.topics.join('; ') } : {}),
  };
  const setOpts = (texts: string[]): void => texts.forEach((t, i) => { cell[OPT_COLS[i]] = t; });
  if (!kind) {
    // Lựa chọn / thẻ A–F và đáp án vào đúng cột của mẫu, phần còn lại vào "Nội dung theo dạng".
    const lines = bodyLines(item);
    const opt = lines.map((l) => l.match(/^([A-Ha-h])[.)] ([\s\S]*)$/));
    const inCols = opt.filter(Boolean).length <= OPT_COLS.length;
    if (inCols) setOpts(opt.filter((m): m is RegExpMatchArray => !!m).map((m) => m[2]!));
    const rest = lines.filter((l, i) => !(inCols && opt[i]) && !l.startsWith('Đáp án: '));
    cell.answer = lines.find((l) => l.startsWith('Đáp án: '))?.slice(8) ?? '';
    if (item.prompt.lang === 'en-US') rest.push('Giọng: Tiếng Anh');
    cell.body = rest.join('\n');
  } else if (item.type === 'MCQ' && kind === 'TRUE_FALSE') cell.answer = item.key?.correct === item.payload.options[0].id ? 'Đúng' : item.key?.correct === item.payload.options[1].id ? 'Sai' : '';
  else if (item.type === 'MCQ') {
    setOpts(item.payload.options.map((o) => o.text ?? ''));
    cell.answer = letters([item.payload.options.findIndex((o) => o.id === item.key?.correct)]);
  } else if (item.type === 'MCQ_MULTIPLE') {
    setOpts(item.payload.options.map((o) => o.text ?? ''));
    cell.answer = letters(item.payload.options.map((o, i) => ((item.key?.correct ?? []).includes(o.id) ? i : -1)));
  } else if (item.type === 'SHORT_ANSWER') {
    cell.answer = (item.key?.accepted ?? []).join('; ');
    cell.unit = item.payload.unit;
  } else if (item.type === 'ORDERING') {
    // ghi các thẻ theo ĐÚNG thứ tự; cột đáp án để trống = "đúng như thứ tự A, B, C…"
    const byId = new Map(item.payload.items.map((c) => [c.id, c]));
    const ordered = (item.key?.order ?? []).map((id) => byId.get(id)).filter((c): c is Choice => !!c);
    setOpts((ordered.length === item.payload.items.length ? ordered : item.payload.items).map((c) => c.text ?? ''));
  } else if (item.type === 'MATCHING') {
    const right = new Map(item.payload.right.map((c) => [c.id, c.text ?? '']));
    setOpts(item.payload.left.map((l) => {
      const r = right.get(item.key?.pairs?.[l.id] ?? '') ?? '';
      const sep = `${l.text}${r}`.includes('=') ? ' → ' : ' = ';
      return `${l.text}${sep}${r}`;
    }));
  }
  return TEMPLATE_COLUMNS.map((t) => cell[t.col] ?? '');
}

const GUIDE: XlsxCell[][] = [
  ['HƯỚNG DẪN ĐIỀN MẪU NGÂN HÀNG CÂU HỎI'],
  [''],
  ['Mỗi dòng ở trang "Câu hỏi" là một câu. Giữ nguyên dòng tiêu đề. Xoá các dòng ví dụ trước khi tải lên (hoặc bỏ chọn chúng ở màn hình soát).'],
  ['Viết nhiều dòng trong MỘT ô (lời giải từng bước): bấm Alt + Enter để xuống dòng trong ô.'],
  [''],
  ['Cột', 'Cách điền'],
  ['Loại', 'Trắc nghiệm | Nhiều đáp án | Điền đáp án | Sắp xếp | Nối cặp | Đúng – Sai. Bỏ trống: có A, B… thì là Trắc nghiệm, không có thì là Điền đáp án. Các dạng khác (Phân loại từ, Kéo thả vào ô, Sắp xếp câu, Điền vào đoạn văn, Chọn trong câu, Đúng – Sai nhiều ý, Nghe và chọn, Trả lời viết…): xem dòng "Nội dung theo dạng" bên dưới.'],
  ['Câu hỏi', 'Đề bài. Bắt buộc.'],
  ['A … F', 'Trắc nghiệm / Nhiều đáp án: các lựa chọn (ít nhất 2). Sắp xếp: các thẻ, ghi theo ĐÚNG thứ tự. Nối cặp: mỗi ô một cặp "vế trái = vế phải". Điền đáp án, Đúng – Sai: bỏ trống.'],
  ['Đáp án đúng', 'Máy dùng cột này để CHẤM. Trắc nghiệm: B (hoặc b, 2, hoặc chép đúng nội dung lựa chọn). Nhiều đáp án: A, C. Điền đáp án: 25 (nhiều cách viết đúng ngăn bằng dấu ; ví dụ 0,5; 1/2). Đúng – Sai: Đúng hoặc Sai. Sắp xếp, Nối cặp: bỏ trống.'],
  ['Hướng dẫn / gợi ý cách làm', 'Chỉ nhắc CÁCH LÀM, KHÔNG ghi đáp án (ví dụ: "Chu vi hình chữ nhật = (dài + rộng) × 2"). Học sinh bấm nút Gợi ý khi làm bài (nếu bài giao cho xem gợi ý). Không bắt buộc.'],
  ['Lời giải chi tiết', 'Đáp án kèm lời giải từng bước, mỗi bước một dòng (Alt + Enter). Học sinh xem sau khi nộp, khi bài giao cho xem đáp án. Không bắt buộc nhưng nên có.'],
  ['Mức độ', 'Nhận biết | Kết nối | Vận dụng (hoặc 1, 2, 3). Không bắt buộc.'],
  ['Môn', `${SUBJECT_LIST.map((s) => (s.id === 'khac' ? s.name : `${s.name} (${subjectGradeNote(s.id)})`)).join(' | ')}. Bỏ trống: dùng môn chọn lúc tải lên.`],
  ['Lớp', '1 đến 5. Bỏ trống: dùng lớp chọn lúc tải lên.'],
  ['Mã kĩ năng', 'Kĩ năng (yêu cầu cần đạt) của câu: chép MÃ ở trang "Danh mục kĩ năng" trong tệp này (ví dụ T5.STP.DOC-VIET), hoặc chép đúng TÊN NGẮN của kĩ năng. Nhiều kĩ năng ngăn bằng dấu chấm phẩy (;). Có thể bỏ trống rồi gắn ở màn hình soát.'],
  ['Đơn vị', 'Chỉ cho Điền đáp án: cm, kg, giờ… (hiện cạnh ô trả lời). Không bắt buộc.'],
  ['Mã câu (không sửa)', 'Chỉ có khi xuất từ ngân hàng. Giữ nguyên để khi tải lên, câu đó được CẬP NHẬT thay vì tạo câu mới. Câu mới thì bỏ trống.'],
  ['Tên gói', 'Tải lên là tạo luôn GÓI CÂU HỎI để giao cho học sinh. Ghi tên gói (chủ đề / bài / nhóm bài) ở dòng ĐẦU của gói; các dòng dưới để trống là cùng gói. Một tệp có nhiều gói: ghi tên gói mới ở câu đầu của gói đó. Bỏ trống cả cột: chỉ lưu câu (vẫn tạo gói được ở màn hình soát).'],
  ['Mạch kiến thức', 'Mạch của gói, 1 đến 3 mạch, ngăn bằng dấu chấm phẩy (;). Ghi đúng tên mạch như trang "Danh mục kĩ năng" (cột Mạch / chủ đề), ví dụ: Số thập phân; Các phép tính với số thập phân. Ghi ở dòng có Tên gói.'],
  ['Học kì', '1 hoặc 2: học kì dạy nội dung của câu, để lọc và chuyển câu trong ngân hàng. Bỏ trống: chưa xếp học kì (hoặc theo tên gói có ghi "HK1", "HK2").'],
  ['Nội dung theo dạng', 'Chỉ dùng cho các dạng nhiều phần, mỗi ý một dòng (Alt + Enter), viết như mẫu Word.\nPhân loại từ: "Nhóm Danh từ: sông; núi" (mỗi nhóm một dòng), "Thẻ nhiễu: và".\nKéo thả vào ô: "Ô Nên làm: chào hỏi; xếp hàng".\nSắp xếp câu: "Câu đúng: Em / đi học / ."\nĐiền vào đoạn văn: "Đoạn văn: Cây [đâm|nảy] chồi.", muốn kéo từ thì thêm "Kho từ: ra; vào".\nChọn trong câu: "Đoạn văn: Trời [*nắng|nắn] to."\nNghe và chọn: "Đọc cho HS nghe: con mèo" (lựa chọn ở cột A–F).\nTrả lời viết: "Đáp án mẫu: …", "Ý cần có: …".\nĐúng – Sai nhiều ý: ghi nhận định ở cột A–F, đáp án "Đ, S, Đ".'],
];

const PACK_EX = 'Bài 12. Số thập phân — ôn tập (ví dụ)';
const TOPICS_EX = 'Số thập phân; Các phép tính với số thập phân; Hình học trực quan';
/** Ví dụ: MỘT gói Toán 5 đủ 6 loại, mỗi câu có hướng dẫn cách làm + lời giải chi tiết. Cột: theo TEMPLATE_COLUMNS. */
const EXAMPLES: XlsxCell[][] = [
  ['Trắc nghiệm', 'Số thập phân “Mười lăm phẩy không tám” viết là:', '15,8', '15,08', '15,80', '1,508', '', '', 'B',
    '“Không tám” nghĩa là hàng phần mười là 0, hàng phần trăm là 8.',
    'Phần nguyên: 15.\nPhần thập phân: 0 phần mười, 8 phần trăm → 08.\nVậy số đó là 15,08.',
    'Nhận biết', 'Toán', 5, 'T5.STP.DOC-VIET', '', '', PACK_EX, TOPICS_EX],
  ['Nhiều đáp án', 'Những số nào bằng 0,5?', '5/10', '1/2', '0,50', '5/100', '', '', 'A, B, C',
    'Viết các số dưới dạng số thập phân rồi so sánh với 0,5.',
    '5/10 = 0,5 và 1/2 = 0,5.\n0,50 = 0,5 (thêm chữ số 0 vào cuối phần thập phân, số không đổi).\n5/100 = 0,05 nên không bằng 0,5.',
    'Kết nối', 'Toán', 5, '', '', '', '', ''],
  ['Điền đáp án', 'Một hình chữ nhật dài 8,5 cm, rộng 4 cm. Chu vi hình chữ nhật đó là bao nhiêu xăng-ti-mét?', '', '', '', '', '', '', '25',
    'Chu vi hình chữ nhật = (chiều dài + chiều rộng) × 2.',
    'Nửa chu vi: 8,5 + 4 = 12,5 (cm)\nChu vi: 12,5 × 2 = 25 (cm)\nĐáp số: 25 cm.',
    'Vận dụng', 'Toán', 5, 'T5.STPPT.GIAI-TOAN', 'cm', '', '', ''],
  ['Đúng – Sai', '7,08 > 7,1. Đúng hay sai?', '', '', '', '', '', '', 'Sai',
    'So sánh phần nguyên trước, rồi so sánh từng hàng của phần thập phân.',
    'Phần nguyên bằng nhau: 7 = 7.\nHàng phần mười: 0 < 1 nên 7,08 < 7,1.\nVậy câu này Sai.',
    'Nhận biết', 'Toán', 5, 'T5.STP.SO-SANH', '', '', '', ''],
  ['Sắp xếp', 'Xếp các số sau theo thứ tự từ bé đến lớn (số thập phân và phân số):', '0,2', '1/4', '0,6', '3/4', '', '', '',
    'Viết các số dưới dạng số thập phân rồi so sánh.',
    '1/4 = 0,25 và 3/4 = 0,75.\n0,2 < 0,25 < 0,6 < 0,75.',
    'Kết nối', 'Toán', 5, '', '', '', '', ''],
  ['Nối cặp', 'Nối phép tính với kết quả đúng.', '2,5 × 4 = 10', '1,2 + 3,9 = 5,1', '7,5 − 2,8 = 4,7', '', '', '', '',
    'Đặt tính sao cho các dấu phẩy thẳng cột rồi tính như số tự nhiên.',
    '2,5 × 4 = 10\n1,2 + 3,9 = 5,1\n7,5 − 2,8 = 4,7',
    'Nhận biết', 'Toán', 5, '', '', '', '', ''],
];

function questionSheet(rows: XlsxCell[][]): XlsxSheet {
  const col = (c: Col): number => TEMPLATE_COLUMNS.findIndex((t) => t.col === c);
  return {
    name: 'Câu hỏi',
    rows: [HEADERS, ...rows],
    widths: TEMPLATE_COLUMNS.map((t) => t.width),
    lists: [
      { col: col('kind'), values: [...Object.values(KIND_LABEL), ...(['WORD_CLASSIFY', 'DRAG_DROP', 'SENTENCE_SCRAMBLE', 'FILL_IN_PASSAGE', 'INLINE_DROPDOWN', 'TRUE_FALSE_MULTI', 'LISTEN_CHOOSE'] as const).map((k) => TYPED_KIND_LABEL[k])] },
      { col: col('difficulty'), values: Object.values(DIFFICULTY_LABEL) },
      { col: col('subject'), values: SUBJECT_LIST.map((s) => s.name) },
      { col: col('grade'), values: ['1', '2', '3', '4', '5'] },
      { col: col('term'), values: ['1', '2'] },
    ],
  };
}

const guideSheet = (): XlsxSheet => ({ name: 'Hướng dẫn', rows: GUIDE, widths: [22, 120], headerRows: 0 });

/** Tệp mẫu để GV tải về (có 6 dòng ví dụ, mỗi loại một dòng) + trang "Danh mục kĩ năng" để tra mã. */
export function buildTemplateXlsx(): Uint8Array {
  return writeXlsx([questionSheet(EXAMPLES), guideSheet(), skillsSheet()]);
}

export interface ExportResult {
  bytes: Uint8Array;
  exported: number;
  /** Số câu có ảnh hoặc âm thanh: tệp chỉ ghi chữ; tải lên lại để cập nhật thì ảnh vẫn giữ. */
  media: number;
}

/** `packs`: gói để ghi cột Tên gói (câu nằm ở nhiều gói thì ghi gói gặp đầu tiên). Câu không thuộc gói nào đứng trước. */
export function exportItemsXlsx(items: Item[], packs: readonly (DraftPack & { itemIds: readonly string[] })[] = []): ExportResult {
  const by = new Map<string, number>();
  packs.forEach((p, i) => p.itemIds.forEach((id) => { if (!by.has(id)) by.set(id, i); }));
  const at = (it: Item): number => by.get(it.id) ?? -1;
  const pos = new Map(packs.flatMap((p) => p.itemIds.map((id, i) => [id, i] as const)).reverse());
  const list = [...items].sort((a, b) => at(a) - at(b) || (at(a) < 0 ? 0 : (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0)));
  const rows = list.map((it) => itemToRow(it, true, packs[at(it)]));
  return { bytes: writeXlsx([questionSheet(rows), guideSheet(), skillsSheet()]), exported: rows.length, media: items.filter(hasMedia).length };
}

/** Đọc tệp .xlsx (trang "Câu hỏi" nếu có, không thì trang đầu; trang "Bài đọc" nếu có) → câu nháp. */
export function importXlsx(data: Uint8Array, defaults: ImportDefaults, bank: Item[] = []): RowsImportResult {
  const first = readXlsx(data);
  const named = first.sheetNames.find((n) => fold(n) === 'cau hoi');
  const pName = first.sheetNames.find((n) => fold(n) === fold(PASSAGE_SHEET_NAME));
  const qName = named ?? first.sheetNames.find((n) => n !== pName) ?? first.sheetNames[0];
  const sheet = qName && qName !== first.sheetNames[0] ? readXlsx(data, { sheet: qName }) : first;
  const reading = pName ? readPassageRows((pName === first.sheetNames[0] ? first : readXlsx(data, { sheet: pName })).rows) : undefined;
  const res = rowsToDrafts(sheet.rows, defaults, bank, reading);
  if (reading) {
    res.warnings.push(...reading.warnings);
    const used = new Set(res.drafts.map((d) => d.passage?.key).filter(Boolean));
    const unused = [...reading.passages.values()].filter((p) => !used.has(p.key));
    if (unused.length) res.warnings.push(`Bài đọc chưa có câu hỏi nào trỏ tới (chưa lưu): ${unused.map((p) => p.title).join(', ')}.`);
  }
  if (sheet.truncated) res.warnings.push('Tệp có quá nhiều dòng — chỉ đọc 5000 dòng đầu.');
  return res;
}

/* ---------------- mẫu Excel đọc hiểu ---------------- */
const DH_PACK = 'Đọc hiểu tuần 12 (ví dụ)';
/** Câu ví dụ của bài BD1: ô theo TEMPLATE_COLUMNS (thiếu cột cuối thì để trống), ba ô cuối theo READING_COLUMNS. */
const DOCHIEU_EXAMPLES: XlsxCell[][] = [
  ['Trắc nghiệm', 'Chợ quê bắt đầu đông vui vào lúc nào?', 'Lúc trời vừa hửng sáng', 'Lúc giữa trưa', 'Lúc chiều tối', '', '', '', 'A',
    'Đọc câu đầu tiên của bài.', 'Đoạn 1 viết "Trời vừa hửng sáng, con đường … đã rộn ràng tiếng nói cười". Chọn A.',
    'Nhận biết', 'Tiếng Việt', 4, '', '', '', DH_PACK, 'Đọc', 'BD1', 'Tìm thông tin', 'đoạn 1 — “Trời vừa hửng sáng, con đường đất dẫn ra chợ quê đã rộn ràng tiếng nói cười.”'],
  ['Trắc nghiệm', 'Món ăn nào ở giữa chợ có mùi thơm lừng?', 'Bánh đa', 'Xôi đỗ', 'Bún riêu', '', '', '', 'B',
    'Tìm ở đoạn 3 món ăn "nghi ngút khói".', 'Đoạn 3: "Mùi xôi đỗ thơm lừng khiến ai đi qua cũng muốn dừng chân."',
    'Nhận biết', 'Tiếng Việt', 4, '', '', '', '', '', 'BD1', 'Tìm thông tin', 'đoạn 3'],
  ['Điền đáp án', 'Từ "vãn" trong câu "Mặt trời lên cao, chợ vãn dần." có nghĩa là gì?', '', '', '', '', '', '', 'thưa dần; ít người dần; vắng dần',
    'Đọc phần chú giải dưới bài đọc.', 'Chú giải: "vãn" là thưa dần, ít người dần.',
    'Kết nối', 'Tiếng Việt', 4, '', '', '', '', '', 'BD1', 'Suy luận', 'đoạn 4 — “Mặt trời lên cao, chợ vãn dần.”'],
  ['Trắc nghiệm', 'Câu cuối bài cho em biết người đi chợ mang về điều gì?', 'Rất nhiều tiền', 'Tình quê mộc mạc, ấm áp', 'Một gánh rau', '', '', '', 'B',
    'Đọc kĩ câu cuối, chú ý cụm từ sau chữ "mang theo".', 'Câu cuối: "Người về mang theo cả cái tình quê mộc mạc, ấm áp." Chọn B.',
    'Vận dụng', 'Tiếng Việt', 4, '', '', '', '', '', 'BD1', 'Hiểu ý, tổng hợp', 'đoạn 4'],
];

/** Chèn ô trống để ba cột đọc hiểu luôn thẳng tiêu đề, kể cả khi TEMPLATE_COLUMNS có thêm cột. */
const readingRow = (r: XlsxCell[]): XlsxCell[] => {
  const base = r.slice(0, -READING_COLUMNS.length);
  return [...HEADERS.map((_, i) => base[i] ?? ''), ...r.slice(-READING_COLUMNS.length)];
};

/** Mẫu Excel đọc hiểu: trang "Bài đọc" (1 bài ví dụ đủ ba mức + sơ đồ ý) + trang "Câu hỏi" (4 câu của bài) + trang "Hướng dẫn". */
export function buildDocHieuTemplateXlsx(): Uint8Array {
  const q = questionSheet(DOCHIEU_EXAMPLES);
  const col = (c: Col): number => ALL_COLUMNS.findIndex((t) => t.col === c);
  return writeXlsx([
    passageSheet(),
    {
      ...q, rows: [[...HEADERS, ...READING_COLUMNS.map((c) => c.header)], ...DOCHIEU_EXAMPLES.map(readingRow)], widths: ALL_COLUMNS.map((t) => t.width),
      lists: [...(q.lists ?? []), { col: col('readSkill'), values: ['Tìm thông tin', 'Suy luận', 'Hiểu ý, tổng hợp', 'Đánh giá, liên hệ'] }],
    },
    { name: 'Hướng dẫn', rows: PASSAGE_SHEET_GUIDE, widths: [26, 110], headerRows: 0 },
  ]);
}
