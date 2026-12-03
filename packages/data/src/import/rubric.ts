/**
 * Tiêu chí chấm (rubric) từ tệp: mẫu Word (.docx / văn bản dán) và mẫu Excel (.xlsx). docs/CHAM_BAI.md
 *
 * Word / văn bản:
 *   Tên bộ tiêu chí: Giải bài toán có lời văn      ← mỗi bộ bắt đầu bằng dòng này (một tệp nhiều bộ được)
 *   Môn: Toán · Lớp: 5
 *   Thang điểm: 10                                  ← hoặc "Không tính điểm" (chỉ đánh giá mức T/H/C)
 *   Tiêu chí 1: Lời giải đúng (3 điểm)              ← điểm bỏ trống khi không tính điểm
 *   Mô tả: …                                        ← (hoặc các dòng thường ngay dưới)
 *   - Hoàn thành tốt: …  - Hoàn thành: …  - Chưa hoàn thành: …
 *   Kĩ năng: mã / tên ngắn kĩ năng (tuỳ chọn)
 *   Bài mẫu: … (nhiều dòng)   Dặn AI: …   Kĩ năng bài làm: …
 *
 * Excel: một dòng một tiêu chí; dòng có "Tên bộ tiêu chí" bắt đầu bộ mới, các dòng dưới để trống cột đó là cùng bộ.
 * Thuần (không gọi mạng), không ném lỗi với nội dung lạ — trả về cảnh báo để GV sửa.
 */
import { TT27_LEVEL_LABEL, type Grade, type Rubric, type RubricCriterion, type RubricLevel, type SubjectId, type Tt27Level } from '@openedu/contracts';
import { foldVietnamese } from '../text';
import { parseGrade, parseSkills, parseSubject } from './meta';
import { docxToText } from './docx';
import { readXlsx, writeXlsx, type XlsxCell } from './xlsx';
import { buildSimpleDocx, type DocxPara } from './wordTemplate';

export interface RubricImportDefaults {
  subject: SubjectId;
  grade: Grade;
  ownerId?: string;
}

/** Một bộ tiêu chí đọc được + các cảnh báo (vẫn lưu được, GV nên xem lại). */
export interface RubricDraft {
  rubric: Rubric;
  warnings: string[];
}

export interface RubricImportResult {
  drafts: RubricDraft[];
  /** Lỗi chung của tệp (không đọc được bộ nào…). */
  errors: string[];
}

const fold = (s: string): string => foldVietnamese(String(s ?? '')).replace(/\s+/g, ' ').trim();
let seq = 0;
const cid = (): string => `c-${Date.now().toString(36)}${(seq++).toString(36)}`;
const half = (n: number): number => Math.round(n * 2) / 2;
const num = (v: string): number | null => {
  const n = Number(String(v).replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
};

/** "Không tính điểm", "chỉ đánh giá mức", "mức", "T/H/C" → true. */
export function isNoScoreText(v: string): boolean {
  const f = fold(v);
  return /khong tinh diem|khong cham diem|chi danh gia muc|danh gia theo muc|^muc$|^t\s*\/\s*h\s*\/\s*c$|khong diem/.test(f);
}

/** Điểm từng mức khi chỉ có mô tả: T = tối đa, H ≈ 70 %, C ≈ 40 % (làm tròn 0,5). */
export function levelsFromTexts(points: number, texts: Partial<Record<Tt27Level, string>>): RubricLevel[] {
  const pts: Record<Tt27Level, number> = { T: points, H: Math.min(points, half(points * 0.7)), C: Math.floor(points * 0.4 * 2) / 2 };
  return (['T', 'H', 'C'] as Tt27Level[])
    .filter((l) => texts[l]?.trim())
    .map((l) => ({ label: TT27_LEVEL_LABEL[l], points: pts[l], descriptor: texts[l]!.trim() }));
}

/** Nhãn mức → T/H/C ("Hoàn thành tốt", "Tốt", "T", "Mức 3"…). */
function levelOf(label: string): Tt27Level | null {
  const f = fold(label).replace(/^muc\s*/, '');
  if (/^(hoan thanh tot|ht tot|htt|tot|t|3|gioi|xuat sac)$/.test(f)) return 'T';
  if (/^(chua hoan thanh|cht|chua ht|chua dat|can co gang|c|1|can co gang them)$/.test(f)) return 'C';
  if (/^(hoan thanh|ht|dat|kha|h|2)$/.test(f)) return 'H';
  return null;
}

interface Building {
  title: string;
  subject?: SubjectId;
  grade?: Grade;
  noScore: boolean;
  maxScore?: number;
  criteria: (RubricCriterion & { levelTexts: Partial<Record<Tt27Level, string>> })[];
  skillsRaw: string[];
  modelAnswer: string[];
  aiNotes: string[];
  warnings: string[];
}

function finish(b: Building, d: RubricImportDefaults): RubricDraft {
  const warnings = [...b.warnings];
  const subject = b.subject ?? d.subject;
  const grade = b.grade ?? d.grade;
  if (!b.subject) warnings.push('Không ghi môn — dùng môn đang chọn.');
  if (!b.grade) warnings.push('Không ghi lớp — dùng lớp đang chọn.');
  const crit = b.criteria.filter((c) => c.name.trim());
  if (!crit.length) warnings.push('Chưa có tiêu chí nào.');
  const criteria: RubricCriterion[] = crit.map((c) => {
    let points = c.points;
    if (!(points > 0)) {
      if (!b.noScore) warnings.push(`Tiêu chí “${c.name}” chưa có điểm — tạm tính 1 điểm.`);
      points = 1;
    }
    const levels = c.levels?.length ? c.levels : levelsFromTexts(points, c.levelTexts);
    const out: RubricCriterion = { id: c.id, name: c.name.trim(), description: c.description.trim(), points };
    if (levels.length) out.levels = levels;
    if (c.skills?.length) out.skills = c.skills;
    return out;
  });
  const sum = criteria.reduce((a, c) => a + c.points, 0);
  const maxScore = b.noScore ? 10 : b.maxScore && b.maxScore > 0 ? b.maxScore : sum > 0 ? sum : 10;
  if (!b.noScore && !b.maxScore) warnings.push(`Không ghi thang điểm — lấy tổng điểm các tiêu chí (${String(maxScore).replace('.', ',')}).`);
  else if (!b.noScore && sum > 0 && Math.abs(sum - maxScore) > 1e-9) warnings.push(`Tổng điểm tiêu chí (${String(sum).replace('.', ',')}) khác thang ${String(maxScore).replace('.', ',')} — máy quy đổi theo tỉ lệ.`);
  const sk = parseSkills(b.skillsRaw.join('; '), { subject, grade });
  if (sk.unknown.length) warnings.push(`Không nhận ra kĩ năng: ${sk.unknown.join(', ')}.`);
  const rubric: Rubric = {
    id: '',
    title: b.title.trim().slice(0, 150) || 'Tiêu chí chấm',
    subject,
    grade,
    maxScore,
    ...(b.noScore ? { scoring: 'muc' as const } : {}),
    criteria,
    skills: sk.codes,
    ...(b.modelAnswer.join('\n').trim() ? { modelAnswer: b.modelAnswer.join('\n').trim() } : {}),
    ...(b.aiNotes.join('\n').trim() ? { aiNotes: b.aiNotes.join('\n').trim() } : {}),
    ...(d.ownerId ? { ownerId: d.ownerId } : {}),
  };
  return { rubric, warnings };
}

const blank = (title: string): Building => ({ title, noScore: false, criteria: [], skillsRaw: [], modelAnswer: [], aiNotes: [], warnings: [] });

/* ------------------------------------------------------------------ */
/* Word / văn bản                                                      */
/* ------------------------------------------------------------------ */
const RE_TITLE = /^(?:tên\s+)?bộ\s+tiêu\s+chí(?:\s+chấm)?\s*[:：]\s*(.*)$/i;
const RE_TITLE2 = /^tên\s+tiêu\s+chí\s+chấm\s*[:：]\s*(.*)$/i;
const RE_SUBJ = /^môn(?:\s+học)?\s*[:：]\s*(.+)$/i;
const RE_GRADE = /^lớp\s*[:：]\s*(.+)$/i;
const RE_SCALE = /^(?:thang\s+điểm|cách\s+đánh\s+giá|đánh\s+giá)\s*[:：]\s*(.+)$/i;
const RE_CRIT = /^tiêu\s+chí\s*(\d{1,2})?\s*[:：.)-]\s*(.+)$/i;
const RE_DESC = /^(?:mô\s+tả|chấm\s+cái\s+gì|nội\s+dung\s+chấm|yêu\s+cầu)\s*[:：]\s*(.*)$/i;
const RE_LEVEL = /^[-–•*+]?\s*(?:mức\s+)?(hoàn\s+thành\s+tốt|chưa\s+hoàn\s+thành|hoàn\s+thành|tốt|đạt|chưa\s+đạt|cần\s+cố\s+gắng|[THC])\s*(?:\(\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)?\s*\))?\s*[:：]\s*(.*)$/i;
const RE_CSKILL = /^(?:mã\s+)?k[ĩỹ]\s+năng\s*[:：]\s*(.+)$/i;
const RE_RSKILL = /^(?:mã\s+)?k[ĩỹ]\s+năng\s+(?:bài\s+làm|chung|của\s+bộ)\s*[:：]\s*(.+)$/i;
const RE_MODEL = /^(?:bài\s+(?:giải|văn|làm)\s+mẫu|bài\s+mẫu|đáp\s+án\s+mẫu)\s*[:：]\s*(.*)$/i;
const RE_AI = /^(?:dặn\s+(?:riêng\s+)?(?:cho\s+)?ai(?:\s+chấm)?|lưu\s+ý\s+khi\s+chấm|ghi\s+chú\s+cho\s+ai)\s*[:：]\s*(.*)$/i;
/** "(3 điểm)", "– 3 điểm", "3đ" ở cuối tên tiêu chí. */
const RE_PTS = /\s*[([–—-]?\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)\s*[)\]]?\s*$/i;

/** Đọc văn bản (từ Word hoặc dán). */
export function parseRubricText(text: string, defaults: RubricImportDefaults): RubricImportResult {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n').map((l) => l.replace(/ /g, ' ').trim());
  const out: Building[] = [];
  let cur = null as Building | null;
  let mode = 'none' as 'none' | 'desc' | 'model' | 'ai';
  let lastCrit = null as Building['criteria'][number] | null;
  const start = (title: string) => {
    cur = blank(title);
    out.push(cur);
    mode = 'none';
    lastCrit = null;
  };
  const ensure = (): Building => {
    if (!cur) start('');
    return cur!;
  };
  // Nếu có dòng "Tên bộ tiêu chí", bỏ phần hướng dẫn phía trước.
  const firstTitle = lines.findIndex((l) => RE_TITLE.test(l) || RE_TITLE2.test(l));
  const body = firstTitle > 0 ? lines.slice(firstTitle) : lines;
  for (const line of body) {
    if (!line) {
      if (mode === 'model' || mode === 'ai') (mode === 'model' ? cur?.modelAnswer : cur?.aiNotes)?.push('');
      continue;
    }
    if (/^(?:-{3,}|={3,}|_{3,})$/.test(line)) { mode = 'none'; continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(RE_TITLE) ?? line.match(RE_TITLE2))) { start(m[1]!.trim()); continue; }
    if ((m = line.match(RE_SUBJ)) && mode !== 'model') {
      const b = ensure();
      const s = parseSubject(m[1]!.replace(/[·,;].*$/, ''));
      if (s) b.subject = s; else b.warnings.push(`Không nhận ra môn “${m[1]}”.`);
      const g = m[1]!.match(/lớp\s*[:：]?\s*(\d)/i);
      if (g) b.grade = parseGrade(g[1]!) ?? b.grade;
      mode = 'none';
      continue;
    }
    if ((m = line.match(RE_GRADE)) && mode !== 'model') {
      const b = ensure();
      const g = parseGrade(m[1]!);
      if (g) b.grade = g; else b.warnings.push(`Không nhận ra lớp “${m[1]}”.`);
      mode = 'none';
      continue;
    }
    if ((m = line.match(RE_SCALE)) && mode !== 'model') {
      const b = ensure();
      if (isNoScoreText(m[1]!)) b.noScore = true;
      else {
        const n = num(m[1]!.replace(/điểm|đ/gi, ''));
        if (n && n > 0 && n <= 100) b.maxScore = n; else b.warnings.push(`Thang điểm “${m[1]}” không hợp lệ — dùng tổng điểm tiêu chí.`);
      }
      mode = 'none';
      continue;
    }
    if ((m = line.match(RE_RSKILL))) { ensure().skillsRaw.push(m[1]!); mode = 'none'; continue; }
    if ((m = line.match(RE_MODEL))) { const b = ensure(); mode = 'model'; if (m[1]!.trim()) b.modelAnswer.push(m[1]!.trim()); continue; }
    if ((m = line.match(RE_AI))) { const b = ensure(); mode = 'ai'; if (m[1]!.trim()) b.aiNotes.push(m[1]!.trim()); continue; }
    if ((m = line.match(RE_CRIT))) {
      const b = ensure();
      let name = m[2]!.trim();
      let points = 0;
      const p = name.match(RE_PTS);
      if (p) { points = num(p[1]!) ?? 0; name = name.slice(0, p.index).trim().replace(/[–—:-]+$/, '').trim(); }
      lastCrit = { id: cid(), name, description: '', points, levelTexts: {} };
      b.criteria.push(lastCrit);
      mode = 'desc';
      continue;
    }
    if (lastCrit && mode !== 'model' && mode !== 'ai') {
      const c: Building['criteria'][number] = lastCrit;
      if ((m = line.match(RE_DESC))) { c.description = [c.description, m[1]!.trim()].filter(Boolean).join('\n'); mode = 'desc'; continue; }
      if ((m = line.match(RE_LEVEL))) {
        const lv = levelOf(m[1]!);
        if (lv) {
          c.levelTexts[lv] = m[3]!.trim();
          if (m[2]) {
            const pts = num(m[2]) ?? 0;
            c.levels = [...(c.levels ?? []).filter((x) => x.label !== TT27_LEVEL_LABEL[lv]), { label: TT27_LEVEL_LABEL[lv], points: pts, descriptor: m[3]!.trim() }];
          }
          continue;
        }
      }
      if ((m = line.match(RE_CSKILL))) {
        const b = cur as Building | null;
        const sk = parseSkills(m[1]!, { subject: b?.subject ?? defaults.subject, grade: b?.grade ?? defaults.grade });
        c.skills = [...(c.skills ?? []), ...sk.codes];
        if (sk.unknown.length) b?.warnings.push(`Không nhận ra kĩ năng: ${sk.unknown.join(', ')}.`);
        continue;
      }
      if (mode === 'desc') { c.description = [c.description, line.replace(/^[-–•*+]\s*/, '')].filter(Boolean).join('\n'); continue; }
    }
    if (mode === 'model' && cur) { (cur as Building).modelAnswer.push(line); continue; }
    if (mode === 'ai' && cur) { (cur as Building).aiNotes.push(line); continue; }
    // Dòng tiêu đề trước khi có gì: dùng làm tên bộ nếu chưa có tên.
    const b = cur as Building | null;
    if (!b) { start(line.replace(/^(?:tiêu chí chấm|bảng tiêu chí)\s*[:：-]?\s*/i, '').slice(0, 150) || line.slice(0, 150)); continue; }
    if (!b.criteria.length && !b.title) { b.title = line.slice(0, 150); continue; }
  }
  const drafts = out.filter((b) => b.criteria.length || b.title).map((b) => finish(b, defaults)).filter((d) => d.rubric.criteria.length);
  const errors = drafts.length ? [] : ['Không đọc được tiêu chí nào. Mỗi tiêu chí bắt đầu bằng dòng “Tiêu chí 1: …” (xem tệp mẫu).'];
  return { drafts, errors };
}

/* ------------------------------------------------------------------ */
/* Excel                                                               */
/* ------------------------------------------------------------------ */
type XCol = 'title' | 'subject' | 'grade' | 'scale' | 'crit' | 'desc' | 'points' | 'T' | 'H' | 'C' | 'skills' | 'model' | 'ai';
export const RUBRIC_XLSX_COLUMNS: { col: XCol; header: string; width: number; aliases: string[] }[] = [
  { col: 'title', header: 'Tên bộ tiêu chí', width: 30, aliases: ['ten bo tieu chi', 'bo tieu chi', 'ten bo', 'ten tieu chi cham'] },
  { col: 'subject', header: 'Môn', width: 14, aliases: ['mon', 'mon hoc'] },
  { col: 'grade', header: 'Lớp', width: 7, aliases: ['lop', 'khoi'] },
  { col: 'scale', header: 'Thang điểm', width: 18, aliases: ['thang diem', 'thang', 'cach danh gia'] },
  { col: 'crit', header: 'Tiêu chí', width: 26, aliases: ['tieu chi', 'ten tieu chi'] },
  { col: 'desc', header: 'Mô tả (chấm cái gì)', width: 40, aliases: ['mo ta (cham cai gi)', 'mo ta', 'cham cai gi', 'yeu cau'] },
  { col: 'points', header: 'Điểm tối đa', width: 11, aliases: ['diem toi da', 'diem', 'so diem'] },
  { col: 'T', header: 'Mức Hoàn thành tốt', width: 34, aliases: ['muc hoan thanh tot', 'hoan thanh tot', 't', 'muc t'] },
  { col: 'H', header: 'Mức Hoàn thành', width: 34, aliases: ['muc hoan thanh', 'hoan thanh', 'h', 'muc h'] },
  { col: 'C', header: 'Mức Chưa hoàn thành', width: 34, aliases: ['muc chua hoan thanh', 'chua hoan thanh', 'c', 'muc c'] },
  { col: 'skills', header: 'Mã kĩ năng', width: 22, aliases: ['ma ki nang', 'ma ky nang', 'ki nang', 'ky nang'] },
  { col: 'model', header: 'Bài mẫu (dòng đầu của bộ)', width: 36, aliases: ['bai mau (dong dau cua bo)', 'bai mau', 'bai giai mau', 'bai van mau'] },
  { col: 'ai', header: 'Dặn riêng cho AI chấm', width: 30, aliases: ['dan rieng cho ai cham', 'dan ai', 'dan rieng cho ai', 'luu y khi cham'] },
];

/** Đọc các dòng Excel (dòng tiêu đề tự tìm trong 15 dòng đầu). */
export function parseRubricRows(rows: XlsxCell[][], defaults: RubricImportDefaults): RubricImportResult {
  const cells = rows.map((r) => (r ?? []).map((v) => (v === null || v === undefined ? '' : String(v).trim())));
  let headIdx = -1;
  let map: Partial<Record<XCol, number>> = {};
  for (let i = 0; i < Math.min(15, cells.length); i++) {
    const m: Partial<Record<XCol, number>> = {};
    cells[i]!.forEach((v, j) => {
      const f = fold(v).replace(/\*/g, '').trim();
      const hit = RUBRIC_XLSX_COLUMNS.find((c) => c.aliases.includes(f));
      if (hit && m[hit.col] === undefined) m[hit.col] = j;
    });
    if (m.crit !== undefined && (m.title !== undefined || m.points !== undefined || m.desc !== undefined)) { headIdx = i; map = m; break; }
  }
  if (headIdx < 0) return { drafts: [], errors: ['Không thấy dòng tiêu đề cột (cần ít nhất cột “Tiêu chí”). Thầy/cô dùng mẫu Excel tiêu chí chấm nhé.'] };
  const get = (r: string[], c: XCol): string => (map[c] === undefined ? '' : r[map[c]!] ?? '');
  const out: Building[] = [];
  let cur = null as Building | null;
  for (let i = headIdx + 1; i < cells.length; i++) {
    const r = cells[i]!;
    if (!r.some(Boolean)) continue;
    const title = get(r, 'title');
    if (title || !cur) {
      cur = blank(title);
      out.push(cur);
      if (!title) cur.warnings.push(`Dòng ${i + 1}: chưa có tên bộ tiêu chí.`);
    }
    const b: Building = cur;
    const subj = get(r, 'subject');
    if (subj) { const s = parseSubject(subj); if (s) b.subject = s; else b.warnings.push(`Dòng ${i + 1}: không nhận ra môn “${subj}”.`); }
    const gr = get(r, 'grade');
    if (gr) { const g = parseGrade(gr); if (g) b.grade = g; else b.warnings.push(`Dòng ${i + 1}: không nhận ra lớp “${gr}”.`); }
    const sc = get(r, 'scale');
    if (sc) {
      if (isNoScoreText(sc)) b.noScore = true;
      else { const n = num(sc.replace(/điểm|đ/gi, '')); if (n && n > 0 && n <= 100) b.maxScore = n; else b.warnings.push(`Dòng ${i + 1}: thang điểm “${sc}” không hợp lệ.`); }
    }
    const model = get(r, 'model');
    if (model) b.modelAnswer.push(model);
    const ai = get(r, 'ai');
    if (ai) b.aiNotes.push(ai);
    const name = get(r, 'crit');
    if (!name) {
      if (get(r, 'desc') || get(r, 'points')) b.warnings.push(`Dòng ${i + 1}: chưa có tên tiêu chí — bỏ qua dòng này.`);
      continue;
    }
    const pts = num(get(r, 'points').replace(/điểm|đ/gi, '')) ?? 0;
    const skRaw = get(r, 'skills');
    const sk = skRaw ? parseSkills(skRaw, { subject: b.subject ?? defaults.subject, grade: b.grade ?? defaults.grade }) : { codes: [], unknown: [] };
    if (sk.unknown.length) b.warnings.push(`Dòng ${i + 1}: không nhận ra kĩ năng ${sk.unknown.join(', ')}.`);
    b.criteria.push({
      id: cid(), name, description: get(r, 'desc'), points: pts,
      levelTexts: { T: get(r, 'T'), H: get(r, 'H'), C: get(r, 'C') },
      ...(sk.codes.length ? { skills: sk.codes } : {}),
    });
  }
  const drafts = out.map((b) => finish(b, defaults)).filter((d) => d.rubric.criteria.length);
  return { drafts, errors: drafts.length ? [] : ['Không đọc được tiêu chí nào trong tệp Excel.'] };
}

/** Tệp người dùng chọn: .docx, .xlsx, .txt. */
export function importRubricFile(name: string, data: Uint8Array, defaults: RubricImportDefaults): RubricImportResult {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  try {
    if (ext === 'xlsx' || ext === 'xlsm') return parseRubricRows(readXlsx(data).rows, defaults);
    if (ext === 'docx') return parseRubricText(docxToText(data).text, defaults);
    if (ext === 'txt' || ext === 'md') return parseRubricText(new TextDecoder().decode(data), defaults);
    if (ext === 'doc' || ext === 'xls') return { drafts: [], errors: [`Tệp .${ext} đời cũ — thầy/cô mở bằng Word/Excel rồi "Lưu thành" .${ext}x nhé.`] };
    return { drafts: [], errors: ['Chỉ đọc được tệp Word (.docx), Excel (.xlsx) hoặc văn bản (.txt).'] };
  } catch (e) {
    return { drafts: [], errors: [e instanceof Error ? e.message : 'Không đọc được tệp này.'] };
  }
}

/* ------------------------------------------------------------------ */
/* Tệp mẫu                                                             */
/* ------------------------------------------------------------------ */
interface Example {
  title: string; subject: string; grade: number; scale: string;
  criteria: { name: string; desc: string; points?: number; T: string; H: string; C: string; skills?: string }[];
  model?: string; ai?: string;
}
export const RUBRIC_TEMPLATE_EXAMPLES: Example[] = [
  {
    title: 'Giải bài toán có lời văn (ví dụ)', subject: 'Toán', grade: 5, scale: '10',
    criteria: [
      { name: 'Câu lời giải', desc: 'Câu lời giải đúng, phù hợp với phép tính.', points: 3, T: 'Đủ các câu lời giải, rõ ràng, đúng ý.', H: 'Có câu lời giải nhưng còn thiếu hoặc chưa rõ một bước.', C: 'Thiếu câu lời giải hoặc lời giải không hợp với phép tính.' },
      { name: 'Phép tính', desc: 'Chọn đúng phép tính và tính đúng kết quả.', points: 5, T: 'Đúng hết các phép tính và kết quả.', H: 'Đúng cách làm, sai một kết quả tính.', C: 'Chọn sai phép tính.' },
      { name: 'Đáp số và trình bày', desc: 'Ghi đáp số có đơn vị; trình bày sạch, đúng thứ tự.', points: 2, T: 'Đáp số đúng, có đơn vị; bài sạch đẹp.', H: 'Đáp số thiếu đơn vị hoặc trình bày còn tẩy xoá.', C: 'Thiếu đáp số.' },
    ],
    model: 'Bài giải\nSố cây lớp 5B trồng được là: 25 + 7 = 32 (cây)\nCả hai lớp trồng được là: 25 + 32 = 57 (cây)\nĐáp số: 57 cây.',
    ai: 'Chấp nhận cách giải bằng sơ đồ đoạn thẳng.',
  },
  {
    title: 'Viết đoạn văn tả đồ vật (ví dụ — không tính điểm)', subject: 'Tiếng Việt', grade: 3, scale: 'Không tính điểm',
    criteria: [
      { name: 'Nội dung', desc: 'Tả được hình dáng, màu sắc, công dụng của đồ vật; có cảm nghĩ.', T: 'Tả đủ các ý, có chi tiết riêng, có cảm nghĩ.', H: 'Tả được các ý chính, còn ít chi tiết.', C: 'Chưa tả được đồ vật hoặc lạc đề.', skills: 'TV3.VIET.VIET-DOAN-TA' },
      { name: 'Dùng từ, đặt câu', desc: 'Câu đủ ý, dùng từ đúng, có từ ngữ gợi tả.', T: 'Câu hay, dùng từ ngữ gợi tả.', H: 'Câu đúng, dùng từ còn đơn giản.', C: 'Nhiều câu sai, thiếu ý.' },
      { name: 'Chữ viết, trình bày', desc: 'Viết đúng chính tả, chữ rõ ràng, trình bày đoạn văn đúng.', T: 'Không sai chính tả, chữ đẹp.', H: 'Sai 2–3 lỗi chính tả.', C: 'Sai nhiều lỗi, chữ khó đọc.' },
    ],
  },
];

const RUBRIC_GUIDE: DocxPara[] = [
  { kind: 'title', text: 'MẪU TIÊU CHÍ CHẤM — OPEN-EDU' },
  { kind: 'note', text: 'Cách dùng: sửa các ví dụ bên dưới thành tiêu chí của thầy/cô (xoá ví dụ không dùng), lưu .docx. Vào app giáo viên → Tiêu chí chấm → Tải lên từ tệp (hoặc trong cửa sổ tạo tiêu chí → Điền từ tệp). Máy đọc xong cho thầy/cô xem lại trước khi lưu.' },
  { kind: 'note', text: 'Mỗi bộ bắt đầu bằng dòng “Tên bộ tiêu chí: …”, sau đó “Môn:”, “Lớp:”, “Thang điểm: 10” (hoặc “Thang điểm: Không tính điểm” — chỉ đánh giá mức Hoàn thành tốt / Hoàn thành / Chưa hoàn thành, hợp với tiểu học). Một tệp nhiều bộ được.' },
  { kind: 'note', text: 'Mỗi tiêu chí: dòng “Tiêu chí 1: Tên tiêu chí (3 điểm)” (gõ số bằng tay; không tính điểm thì bỏ phần điểm), dòng “Mô tả: …”, rồi các mức “- Hoàn thành tốt: …”, “- Hoàn thành: …”, “- Chưa hoàn thành: …” (không bắt buộc). Có thể thêm “Kĩ năng: mã kĩ năng” (tra ở Danh mục kĩ năng).' },
  { kind: 'note', text: 'Cuối mỗi bộ (không bắt buộc): “Bài mẫu:” (bài giải / bài văn mẫu, viết ở các dòng dưới — học sinh không xem được) và “Dặn AI: …” (lưu ý riêng khi AI chấm).' },
];

/** Các dòng văn bản của mẫu Word (dùng cả cho nút “Dùng mẫu” khi dán). */
export function rubricTemplateLines(): string[] {
  const out: string[] = [];
  for (const ex of RUBRIC_TEMPLATE_EXAMPLES) {
    out.push(`Tên bộ tiêu chí: ${ex.title}`, `Môn: ${ex.subject}`, `Lớp: ${ex.grade}`, `Thang điểm: ${ex.scale}`, '');
    ex.criteria.forEach((c, i) => {
      out.push(`Tiêu chí ${i + 1}: ${c.name}${c.points ? ` (${c.points} điểm)` : ''}`, `Mô tả: ${c.desc}`, `- Hoàn thành tốt: ${c.T}`, `- Hoàn thành: ${c.H}`, `- Chưa hoàn thành: ${c.C}`);
      if (c.skills) out.push(`Kĩ năng: ${c.skills}`);
      out.push('');
    });
    if (ex.model) out.push('Bài mẫu:', ...ex.model.split('\n'), '');
    if (ex.ai) out.push(`Dặn AI: ${ex.ai}`, '');
    out.push('---', '');
  }
  return out;
}

export function buildRubricTemplateDocx(): Uint8Array {
  const out: DocxPara[] = [...RUBRIC_GUIDE, { kind: 'h', text: 'TIÊU CHÍ CHẤM (ví dụ — sửa thành tiêu chí của thầy/cô)' }];
  for (const t of rubricTemplateLines()) out.push({ kind: /^(Tên bộ tiêu chí:|Tiêu chí \d+:)/.test(t) ? 'q' : 'body', text: t });
  return buildSimpleDocx(out);
}

export function buildRubricTemplateXlsx(): Uint8Array {
  const head = RUBRIC_XLSX_COLUMNS.map((c) => c.header);
  const rows: XlsxCell[][] = [head];
  for (const ex of RUBRIC_TEMPLATE_EXAMPLES) {
    ex.criteria.forEach((c, i) => {
      rows.push([
        i === 0 ? ex.title : '', i === 0 ? ex.subject : '', i === 0 ? ex.grade : '', i === 0 ? ex.scale : '',
        c.name, c.desc, c.points ?? '', c.T, c.H, c.C, c.skills ?? '', i === 0 ? ex.model ?? '' : '', i === 0 ? ex.ai ?? '' : '',
      ]);
    });
  }
  const guide: XlsxCell[][] = [
    ['Hướng dẫn'],
    ['Mỗi dòng là MỘT tiêu chí. Dòng có “Tên bộ tiêu chí” bắt đầu một bộ mới; các dòng bên dưới để trống cột đó là tiêu chí của cùng bộ.'],
    ['Môn, Lớp, Thang điểm ghi ở dòng đầu của bộ. Thang điểm: số (vd 10) hoặc “Không tính điểm” (chỉ đánh giá mức Hoàn thành tốt / Hoàn thành / Chưa hoàn thành).'],
    ['Điểm tối đa: điểm của từng tiêu chí (bỏ trống khi không tính điểm). Tổng điểm các tiêu chí nên bằng thang điểm (khác thì máy quy đổi theo tỉ lệ).'],
    ['Ba cột Mức: mô tả bài làm ở từng mức (không bắt buộc) — giúp thầy/cô và AI chấm thống nhất.'],
    ['Mã kĩ năng: tra ở trang Danh mục kĩ năng (nút Xuất Excel); ghi tên ngắn của kĩ năng cũng được. Nhiều mã ngăn bằng dấu ;'],
    ['Bài mẫu và Dặn riêng cho AI chấm: ghi ở dòng đầu của bộ (học sinh không xem được). Trong ô, Alt + Enter để xuống dòng.'],
    ['Tải lên: app giáo viên → Tiêu chí chấm → Tải lên từ tệp.'],
  ];
  return writeXlsx([
    { name: 'Tiêu chí chấm', rows, widths: RUBRIC_XLSX_COLUMNS.map((c) => c.width), headerRows: 1, lists: [{ col: 3, values: ['10', 'Không tính điểm'] }] },
    { name: 'Hướng dẫn', rows: guide, widths: [120], headerRows: 1 },
  ]);
}
