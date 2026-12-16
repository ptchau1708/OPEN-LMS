/**
 * Cách cho em đọc (docs/DOC_HIEU.md › Cách đọc): thầy/cô chọn tùy mục đích, tùy em —
 *   • khi giao bài: một cách cho cả lớp + nhóm riêng (từng em) trong cùng bài giao;
 *   • trong hồ sơ em: cách đọc mặc định của em (dùng cho mọi bài, trừ khi bài giao xếp em vào nhóm riêng
 *     hoặc thầy/cô bỏ chọn "giữ cách đọc riêng của em").
 * Bộ có sẵn: Đọc có hướng dẫn · Đọc có hỗ trợ · Đọc độc lập (như kiểm tra); "Tùy chỉnh" bật / tắt từng phần;
 * "Theo bài đọc" = như trước (các bước bài đọc đã soạn + hỗ trợ trong hồ sơ em).
 * Máy chủ (SQL 36 › v2._reading_resolve) chọn cách đọc cho em giống `resolveReading`.
 * Đọc theo cặp / nhóm (SQL 37): `partners` — các nhóm 2–4 em đọc cho nhau nghe và chấm cho nhau.
 */

export type ReadingModeKey = 'theo-bai' | 'huong-dan' | 'ho-tro' | 'doc-lap' | 'tuy-chinh';
export const READING_MODES: ReadingModeKey[] = ['theo-bai', 'huong-dan', 'ho-tro', 'doc-lap', 'tuy-chinh'];
export type ReadingPresetKey = 'huong-dan' | 'ho-tro' | 'doc-lap';

export const READING_MODE_LABEL: Record<ReadingModeKey, string> = {
  'theo-bai': 'Theo bài đọc',
  'huong-dan': 'Đọc có hướng dẫn',
  'ho-tro': 'Đọc có hỗ trợ',
  'doc-lap': 'Đọc độc lập (như kiểm tra)',
  'tuy-chinh': 'Tùy chỉnh',
};
export const READING_MODE_SHORT: Record<ReadingModeKey, string> = {
  'theo-bai': 'Theo bài', 'huong-dan': 'Hướng dẫn', 'ho-tro': 'Hỗ trợ', 'doc-lap': 'Độc lập', 'tuy-chinh': 'Tùy chỉnh',
};
export const READING_MODE_HINT: Record<ReadingModeKey, string> = {
  'theo-bai': 'Các bước đọc như bài đọc đã soạn; hỗ trợ (nghe, dễ đọc, bản dễ) theo hồ sơ từng em.',
  'huong-dan': 'Dạy chiến lược đọc: khởi động từ ngữ, đoán trước khi đọc, dừng nêu ý chính, sơ đồ ý, tự đặt câu hỏi.',
  'ho-tro': 'Cho em đọc chậm: bản dễ trước, nghe và dò theo, đọc từng đoạn, dễ đọc, khởi động từ ngữ, ý chính có lựa chọn, sơ đồ ý.',
  'doc-lap': 'Để đánh giá: em tự đọc bài rồi làm câu hỏi — không gợi ý, không nghe máy đọc, không bản dễ, không các bước dẫn dắt.',
  'tuy-chinh': 'Thầy/cô bật / tắt từng phần cho phù hợp.',
};

/** Bài đọc nhiều mức: chỉ bản đầy đủ · em tự chọn · mở bản dễ trước · mở bản vừa trước (SQL 37). */
export type PlanSimple = 'off' | 'offer' | 'first' | 'mid';
/** Nghe máy đọc: tắt · có nút nghe · mở sẵn "Nghe và dò theo" (đọc chậm hơn). */
export type PlanListen = 'off' | 'offer' | 'auto';

/** Từng phần của một cách đọc. Phần cần nội dung (chỗ dừng, sơ đồ ý, bản dễ, đọc to) chỉ có khi bài đọc đã soạn phần đó. */
export interface ReadingPlan {
  /** Khởi động từ ngữ trước khi đọc (bài có ≥ 2 từ chú giải). */
  warmup: boolean;
  /** Đoán nội dung qua tên bài trước khi đọc. */
  predict: boolean;
  /** Dừng nêu ý chính sau các đoạn thầy/cô đã chọn khi soạn bài. */
  stops: boolean;
  /** Sơ đồ ý sau khi đọc (bài đã soạn sơ đồ). */
  organizer: boolean;
  /** Đọc xong em tự đặt một câu hỏi về bài. */
  ownQuestion: boolean;
  /** Mở sẵn "Đọc từng đoạn". */
  paged: boolean;
  simple: PlanSimple;
  listen: PlanListen;
  /** Mở sẵn "Dễ đọc" (chữ thưa, nền dịu). */
  easy: boolean;
  /** Gợi ý cách làm + "Câu trả lời ở đoạn N" (khi bài giao cho xem gợi ý). */
  hints: boolean;
  /** Nút luyện đọc to (bài đã bật). */
  fluency: boolean;
}
export type PlanFlag = { [K in keyof ReadingPlan]: ReadingPlan[K] extends boolean ? K : never }[keyof ReadingPlan];

export const READING_PRESETS: Record<ReadingPresetKey, ReadingPlan> = {
  'huong-dan': { warmup: true, predict: true, stops: true, organizer: true, ownQuestion: true, paged: false, simple: 'offer', listen: 'offer', easy: false, hints: true, fluency: true },
  'ho-tro': { warmup: true, predict: false, stops: true, organizer: true, ownQuestion: false, paged: true, simple: 'first', listen: 'auto', easy: true, hints: true, fluency: true },
  'doc-lap': { warmup: false, predict: false, stops: false, organizer: false, ownQuestion: false, paged: false, simple: 'off', listen: 'off', easy: false, hints: false, fluency: false },
};

/** Thứ tự và tên các phần (hộp "Tùy chỉnh", bảng tóm tắt). */
export const PLAN_FLAGS: { key: PlanFlag; label: string; hint: string }[] = [
  { key: 'warmup', label: 'Khởi động từ ngữ', hint: 'Nối từ khó với nghĩa trước khi đọc (bài có từ chú giải).' },
  { key: 'predict', label: 'Đoán trước khi đọc', hint: 'Đọc tên bài, đoán nội dung; đọc xong tự kiểm tra.' },
  { key: 'stops', label: 'Dừng nêu ý chính', hint: 'Dừng sau các đoạn đã chọn khi soạn bài.' },
  { key: 'organizer', label: 'Sơ đồ ý', hint: 'Đọc xong điền sơ đồ (bài đã soạn sơ đồ ý).' },
  { key: 'ownQuestion', label: 'Tự đặt câu hỏi', hint: 'Đọc xong em đặt một câu hỏi về bài.' },
  { key: 'paged', label: 'Đọc từng đoạn', hint: 'Mỗi lần hiện một đoạn, đọc xong bấm đọc tiếp.' },
  { key: 'easy', label: 'Dễ đọc', hint: 'Chữ thưa, dòng ngắn, nền dịu mắt (em tự tắt được).' },
  { key: 'hints', label: 'Gợi ý + chỉ đoạn có câu trả lời', hint: 'Khi bài giao cho xem gợi ý.' },
  { key: 'fluency', label: 'Luyện đọc to', hint: 'Nút 🎙 Đọc to (bài đã bật luyện đọc to).' },
];
export const PLAN_SIMPLE_LABEL: Record<PlanSimple, string> = { off: 'Không dùng', offer: 'Em tự chọn', first: 'Mở bản dễ trước', mid: 'Mở bản vừa trước' };
export const PLAN_LISTEN_LABEL: Record<PlanListen, string> = { off: 'Tắt', offer: 'Có nút nghe', auto: 'Mở sẵn nghe và dò theo' };

export interface ReadingChoice {
  mode: ReadingModeKey;
  /** Chỉ với 'tuy-chinh'. */
  plan?: ReadingPlan;
}
export const THEO_BAI: ReadingChoice = { mode: 'theo-bai' };

export interface ReadingGroup {
  id: string;
  /** Tên nhóm — chỉ thầy/cô thấy. */
  name: string;
  studentIds: string[];
  choice: ReadingChoice;
}
/** Cách đọc của một bài giao (gói câu hỏi có bài đọc). */
export interface AssignmentReading {
  /** Cả lớp. */
  all: ReadingChoice;
  /** Em có cách đọc riêng trong hồ sơ thì giữ cách của em (trừ em trong nhóm riêng). */
  keepProfile: boolean;
  groups: ReadingGroup[];
  /** Đọc theo cặp / nhóm (SQL 37): mỗi nhóm 2–4 em đọc to cho nhau nghe, bạn nghe chấm. Mỗi em ở một nhóm. */
  partners?: string[][];
}
export const READING_GROUP_LIMIT = 8;
export const PARTNER_MIN = 2;
export const PARTNER_MAX = 4;
export const PARTNER_GROUP_LIMIT = 30;
export const DEFAULT_ASSIGNMENT_READING: AssignmentReading = { all: THEO_BAI, keepProfile: true, groups: [] };

export type ReadingSource = 'nhom' | 'ho-so' | 'ca-lop';
export const READING_SOURCE_LABEL: Record<ReadingSource, string> = { nhom: 'nhóm riêng', 'ho-so': 'hồ sơ em', 'ca-lop': 'cả lớp' };
/** Cách đọc của một em trong một bài giao. Em chỉ nhận `choice` + `source` (không có tên nhóm). */
export interface ResolvedReading {
  choice: ReadingChoice;
  source: ReadingSource;
  group?: string;
  /** Các bạn cùng nhóm đọc (id), khi bài giao có đọc theo cặp / nhóm. */
  partners?: string[];
}
/** Bạn cùng nhóm đọc (em nhận từ máy chủ: id + tên). */
export interface ReadingPartner { id: string; name: string }
/** Em nhận (reading_plan_mine): cách đọc + các bạn cùng nhóm đọc — không có tên nhóm riêng. */
export interface MyReading {
  choice: ReadingChoice;
  source: ReadingSource;
  partners?: ReadingPartner[];
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

export function cleanPlan(x: unknown, base: ReadingPlan = READING_PRESETS['huong-dan']): ReadingPlan {
  const o = isObj(x) ? x : {};
  const out = { ...base };
  for (const f of PLAN_FLAGS) if (typeof o[f.key] === 'boolean') out[f.key] = o[f.key] as boolean;
  if (o.simple === 'off' || o.simple === 'offer' || o.simple === 'first' || o.simple === 'mid') out.simple = o.simple;
  if (o.listen === 'off' || o.listen === 'offer' || o.listen === 'auto') out.listen = o.listen;
  return out;
}

/** Làm sạch một cách đọc (khớp SQL v2._reading_choice_clean). Không hợp lệ → null. */
export function cleanReadingChoice(x: unknown): ReadingChoice | null {
  if (!isObj(x) || typeof x.mode !== 'string' || !READING_MODES.includes(x.mode as ReadingModeKey)) return null;
  const mode = x.mode as ReadingModeKey;
  return mode === 'tuy-chinh' ? { mode, plan: cleanPlan(x.plan) } : { mode };
}

/** Làm sạch cách đọc của bài giao: tối đa 8 nhóm, mỗi em chỉ ở một nhóm (nhóm trước giữ em), bỏ nhóm trống. */
export function cleanAssignmentReading(x: unknown, allowed?: Set<string>): AssignmentReading {
  const o = isObj(x) ? x : {};
  const seen = new Set<string>();
  const groups: ReadingGroup[] = [];
  for (const [i, g] of (Array.isArray(o.groups) ? o.groups : []).entries()) {
    if (groups.length >= READING_GROUP_LIMIT || !isObj(g)) continue;
    const choice = cleanReadingChoice(g.choice);
    if (!choice) continue;
    const ids = (Array.isArray(g.studentIds) ? g.studentIds : [])
      .filter((s): s is string => typeof s === 'string' && !!s && !seen.has(s) && (!allowed || allowed.has(s)));
    ids.forEach((s) => seen.add(s));
    if (!ids.length) continue;
    const name = (typeof g.name === 'string' ? g.name : '').replace(/\s+/g, ' ').trim().slice(0, 40) || `Nhóm ${i + 1}`;
    groups.push({ id: typeof g.id === 'string' && g.id ? g.id.slice(0, 40) : `g${i + 1}`, name, studentIds: [...new Set(ids)], choice });
  }
  const partners = cleanPartners(o.partners, allowed);
  return { all: cleanReadingChoice(o.all) ?? THEO_BAI, keepProfile: o.keepProfile !== false, groups, ...(partners.length ? { partners } : {}) };
}

/** Làm sạch nhóm đọc (khớp SQL 37 › v2._reading_partners_clean): mỗi nhóm 2–4 em khác nhau, mỗi em một nhóm (nhóm trước giữ em), tối đa 30 nhóm. */
export function cleanPartners(x: unknown, allowed?: Set<string>): string[][] {
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const g of Array.isArray(x) ? x : []) {
    if (out.length >= PARTNER_GROUP_LIMIT || !Array.isArray(g)) continue;
    const ids: string[] = [];
    for (const s of g) {
      if (typeof s !== 'string' || !s || seen.has(s) || ids.includes(s) || (allowed && !allowed.has(s)) || ids.length >= PARTNER_MAX) continue;
      ids.push(s);
    }
    if (ids.length < PARTNER_MIN) continue;
    ids.forEach((s) => seen.add(s));
    out.push(ids);
  }
  return out;
}

/** Các bạn cùng nhóm đọc của một em (không có → []). */
export const partnersOf = (cfg: Pick<AssignmentReading, 'partners'> | null | undefined, studentId: string): string[] =>
  (cfg?.partners?.find((g) => g.includes(studentId)) ?? []).filter((x) => x !== studentId);

/**
 * Ghép cặp đọc. 'rate' (kiểu PALS): xếp theo tốc độ đọc từ nhanh tới chậm, chia đôi, em thứ i nửa trên đọc cùng em thứ i nửa dưới
 * — mỗi cặp có một em đọc vững hơn, chênh lệch không quá xa. 'order': theo thứ tự danh sách. Lẻ một em → nhóm cuối có 3 em.
 * 'random' dùng `rand` (0 ≤ x < 1) để xáo.
 */
export function pairStudents(list: { id: string; rate?: number }[], how: 'rate' | 'order' | 'random' = 'rate', rand: () => number = Math.random): string[][] {
  let xs = [...new Map(list.map((s) => [s.id, s])).values()];
  if (xs.length < 2) return [];
  if (how === 'random') {
    for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [xs[i], xs[j]] = [xs[j]!, xs[i]!]; }
  }
  if (how === 'rate') xs = xs.map((s, i) => ({ s, i })).sort((a, b) => (b.s.rate ?? -1) - (a.s.rate ?? -1) || a.i - b.i).map((x) => x.s);
  const odd = xs.length % 2 === 1 ? xs.pop()! : null;
  const half = xs.length / 2;
  const out: string[][] = [];
  for (let i = 0; i < half; i++) out.push(how === 'rate' ? [xs[i]!.id, xs[i + half]!.id] : [xs[2 * i]!.id, xs[2 * i + 1]!.id]);
  if (odd) out[out.length - 1]!.push(odd.id);
  return out;
}

/** Nhóm riêng của bài giao > cách đọc riêng trong hồ sơ em (khi giữ) > cách đọc cả lớp. */
export function resolveReading(cfg: AssignmentReading | null | undefined, studentId: string, profile?: ReadingChoice | null): ResolvedReading {
  const mates = partnersOf(cfg, studentId);
  const extra = mates.length ? { partners: mates } : {};
  const g = cfg?.groups.find((x) => x.studentIds.includes(studentId));
  if (g) return { choice: g.choice, source: 'nhom', group: g.name, ...extra };
  const p = profile ? cleanReadingChoice(profile) : null;
  if ((cfg?.keepProfile ?? true) && p && p.mode !== 'theo-bai') return { choice: p, source: 'ho-so', ...extra };
  return { choice: cfg?.all ?? THEO_BAI, source: 'ca-lop', ...extra };
}

/** Các phần của một cách đọc; 'theo-bai' → null (theo bài đọc + hồ sơ em). */
export function planOf(choice: ReadingChoice | null | undefined): ReadingPlan | null {
  if (!choice || choice.mode === 'theo-bai') return null;
  if (choice.mode === 'tuy-chinh') return cleanPlan(choice.plan);
  return READING_PRESETS[choice.mode];
}

/** Cài đặt hỗ trợ đọc của em (hồ sơ). */
export interface ReadingPrefs { listenAlong?: boolean; easyRead?: boolean; simpleText?: boolean }

/**
 * Cách đọc em thực sự nhận: các bước (`steps` — undefined = theo bài đọc đã soạn) + hỗ trợ.
 * Lựa chọn "em tự chọn" / "có nút nghe" vẫn theo hồ sơ em (Đọc bản dễ trước, Hỗ trợ nghe); "Dễ đọc" của em luôn được giữ.
 */
export interface ReadingSetup {
  steps?: { warmup: boolean; predict: boolean; stops: boolean; organizer: boolean; ownQuestion: boolean; paged: boolean };
  simple: PlanSimple;
  listen: PlanListen;
  easy: boolean;
  hints: boolean;
  fluency: boolean;
}
export function readingSetup(choice: ReadingChoice | null | undefined, prefs: ReadingPrefs = {}): ReadingSetup {
  const plan = planOf(choice);
  if (!plan) {
    return { simple: prefs.simpleText ? 'first' : 'offer', listen: prefs.listenAlong ? 'auto' : 'offer', easy: !!prefs.easyRead, hints: true, fluency: true };
  }
  return {
    steps: { warmup: plan.warmup, predict: plan.predict, stops: plan.stops, organizer: plan.organizer, ownQuestion: plan.ownQuestion, paged: plan.paged },
    simple: plan.simple === 'offer' && prefs.simpleText ? 'first' : plan.simple,
    listen: plan.listen === 'offer' && prefs.listenAlong ? 'auto' : plan.listen,
    easy: plan.easy || !!prefs.easyRead,
    hints: plan.hints,
    fluency: plan.fluency,
  };
}

/** "Đọc có hỗ trợ" / "Tùy chỉnh: …" (tóm tắt cho thầy/cô). */
export function readingChoiceText(c: ReadingChoice | null | undefined): string {
  if (!c) return READING_MODE_LABEL['theo-bai'];
  if (c.mode !== 'tuy-chinh') return READING_MODE_LABEL[c.mode];
  const p = cleanPlan(c.plan);
  const on = PLAN_FLAGS.filter((f) => p[f.key]).map((f) => f.label.toLowerCase());
  if (p.simple !== 'off') on.push(p.simple === 'first' ? 'bản dễ trước' : p.simple === 'mid' ? 'bản vừa trước' : 'bản dễ / bản vừa (em chọn)');
  if (p.listen !== 'off') on.push(p.listen === 'auto' ? 'nghe và dò theo' : 'có nút nghe');
  return `Tùy chỉnh: ${on.length ? on.join(', ') : 'chỉ đọc bài rồi làm câu hỏi'}`;
}
