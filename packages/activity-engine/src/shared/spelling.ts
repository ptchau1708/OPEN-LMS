/**
 * Chính tả tiếng Việt cho câu trả lời gõ chữ. THUẦN: không React, không DOM — được chép sang Edge Function (Deno).
 *  - judgeText: so câu trả lời với đáp án theo cách chấm chính tả thầy/cô chọn (docs/CHINH_TA.md).
 *  - spellIssues: soát lỗi chính tả trong câu trả lời viết (gợi ý cho thầy/cô, không tự trừ điểm).
 */
import type { Item, SpellingMode } from '@openedu/contracts';
import { answersMatch, normalizeText, unifyToneMarks } from './text';

/* ---------- tách tiếng ---------- */

const EDGE = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** Các tiếng của câu trả lời, giữ chữ hoa/thường như em gõ; bỏ dấu câu hai đầu. */
export function syllables(s: string): string[] {
  return (s ?? '').normalize('NFC').split(/[\s\-–]+/u).map((w) => w.replace(EDGE, '')).filter(Boolean);
}

const low = (s: string) => unifyToneMarks(s.normalize('NFC')).toLowerCase();

/** Bỏ dấu thanh, giữ dấu mũ/móc: "đường" → "đương". */
function noTone(s: string): string {
  return s.normalize('NFD').replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '').normalize('NFC');
}
/** Bỏ mọi dấu: "đường" → "duong". */
function noMarks(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').normalize('NFC');
}
const TONES: Record<string, string> = { '\u0300': 'f', '\u0301': 's', '\u0309': 'r', '\u0303': 'x', '\u0323': 'j' };
function toneOf(s: string): string {
  for (const ch of s.normalize('NFD')) if (TONES[ch]) return TONES[ch];
  return '';
}
const HAS_VOWEL = /[aeiouy]/;

/** Đưa các cặp dễ lẫn khi viết về một dạng: s/x, ch/tr, d/gi/r, l/n, c/k/q, g/gh, ng/ngh, i/y, n/ng và c/t cuối, hỏi/ngã. */
function soundKey(syl: string): string {
  let s = noMarks(syl)
    .replace(/^ngh/, 'ng').replace(/^gh/, 'g').replace(/^qu/, 'cu').replace(/^[kq]/, 'c')
    .replace(/^tr/, 'ch').replace(/^x/, 's').replace(/^gi(?=[aeou])/, 'd').replace(/^(?:gi|r)/, (m) => (m === 'gi' ? 'di' : 'd')).replace(/^n(?=[aeiouy])/, 'l');
  s = s.replace(/ng$/, 'n').replace(/nh$/, 'n').replace(/ch$/, 't').replace(/c$/, 't').replace(/y/g, 'i');
  return s;
}

/** Khác nhau đúng một chữ cái (thêm, bớt, đổi hoặc đảo hai chữ liền nhau). */
function oneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const x = a.slice(i);
  const y = b.slice(i);
  if (a.length === b.length) return x.slice(1) === y.slice(1) || (x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
  return a.length > b.length ? x.slice(1) === y : x === y.slice(1);
}

type Near = 'same' | 'near' | 'far';

/** So một tiếng em viết với một tiếng của đáp án (đã về chữ thường). */
function compareSyllable(given: string, right: string): Near {
  if (given === right) return 'same';
  if (/\d/.test(given) || /\d/.test(right)) return 'far';
  const g = noMarks(given);
  const r = noMarks(right);
  // "s" hay "x", "ch" hay "tr": bản thân câu hỏi là câu chính tả, không coi là viết nhầm.
  if (!HAS_VOWEL.test(g) || !HAS_VOWEL.test(r)) return 'far';
  if (g === r) return 'near';
  if (soundKey(given) === soundKey(right)) return 'near';
  if (g.length >= 4 && r.length >= 4 && oneEdit(g, r)) return 'near';
  return 'far';
}

/** Các tiếng viết hoa sai so với đáp án. Chữ cái đầu câu trả lời viết hoa hay không đều được, trừ khi đáp án là tên riêng. */
function caseErrors(given: string[], right: string[]): string[] {
  const upper = (w: string) => w[0] !== w[0]!.toLowerCase();
  const letters = right.filter((w) => /^\p{L}/u.test(w));
  const proper = letters.length > 0 && letters.every(upper);
  const out: string[] = [];
  given.forEach((w, i) => {
    const r = right[i];
    if (!r || !/^\p{L}/u.test(w)) return;
    if (i === 0 && !proper) return;
    if (upper(w) !== upper(r)) out.push(w);
  });
  return out;
}

export interface TextVerdict {
  /** 'right' đúng cả chính tả · 'misspelt' đúng ý, sai chính tả · 'wrong' sai. */
  kind: 'right' | 'misspelt' | 'wrong';
  /** Các tiếng em viết sai chính tả, theo thứ tự trong câu trả lời. */
  words: string[];
}

function nearAnswer(given: string, right: string): string[] | null {
  const g = syllables(given);
  const r = syllables(right);
  if (!g.length || !r.length) return null;
  if (g.length !== r.length) {
    // Viết liền hoặc tách rời: "xanhbiếc" / "xanh biếc".
    const a = low(g.join(''));
    const b = low(r.join(''));
    return b.length >= 4 && !/\d/.test(a + b) && (a === b || noMarks(a) === noMarks(b)) ? g : null;
  }
  const bad: string[] = [];
  let typos = 0;
  for (let i = 0; i < g.length; i++) {
    const a = low(g[i]!);
    const b = low(r[i]!);
    const c = compareSyllable(a, b);
    if (c === 'far') return null;
    if (c === 'near') {
      bad.push(g[i]!);
      if (noMarks(a) !== noMarks(b) && soundKey(a) !== soundKey(b)) typos++;
    }
  }
  return typos > Math.max(1, Math.floor(r.length / 3)) ? null : bad;
}

/** So câu trả lời với các đáp án được chấp nhận, tách riêng "đúng ý nhưng sai chính tả". */
export function judgeText(given: string, accepted: readonly string[]): TextVerdict {
  let best: string[] | null = null;
  for (const a of accepted ?? []) {
    if (!normalizeText(a ?? '')) continue;
    let words: string[] | null;
    if (answersMatch(given, [a])) {
      const g = syllables(given);
      const r = syllables(a);
      words = g.length === r.length ? caseErrors(g, r) : [];
    } else {
      words = nearAnswer(given, a);
    }
    if (!words) continue;
    if (!words.length) return { kind: 'right', words: [] };
    if (!best || words.length < best.length) best = words;
  }
  return best ? { kind: 'misspelt', words: best } : { kind: 'wrong', words: [] };
}

/** Phần điểm của câu trả lời theo cách chấm chính tả. */
export function spellingScore(v: TextVerdict, mode: SpellingMode): number {
  if (v.kind === 'right') return 1;
  if (v.kind === 'wrong') return 0;
  return mode === 'ignore' ? 1 : mode === 'half' ? 0.5 : 0;
}

/* ---------- áp cách chấm của cả bài ---------- */

/** Câu trả lời gõ chữ (không phải số, không kéo từ có sẵn) — loại chấm được chính tả. */
export function canSpell(item: Pick<Item, 'type' | 'payload'>): boolean {
  if (item.type === 'SHORT_ANSWER') return (item.payload as { inputMode?: string }).inputMode !== 'numeric';
  if (item.type === 'FILL_IN_PASSAGE') return !(item.payload as { bank?: unknown[] }).bank?.length;
  return false;
}

/** Cách chấm chính tả chọn cho cả bài thay cách chấm của từng câu; bỏ trống = theo từng câu. */
export function withSpelling<T extends Item>(item: T, mode: SpellingMode | null | undefined): T {
  if (!mode || !item.key || !canSpell(item)) return item;
  return { ...item, key: { ...(item.key as object), spelling: mode } } as T;
}

/* ---------- soát chính tả câu viết ---------- */

export interface SpellIssue {
  /** Chữ em viết. */
  word: string;
  /** Vị trí trong bài (kí tự). */
  at: number;
  why: string;
  /** Chữ gợi ý (khi suy ra được). */
  fix?: string;
}

const ONSETS = ['ngh', 'ng', 'nh', 'ch', 'tr', 'th', 'ph', 'kh', 'gh', 'gi', 'qu', 'b', 'c', 'd', 'đ', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'x'];
/** Vần tiếng Việt (không dấu thanh). */
const RIMES = new Set((
  'a ac ach ai am an ang anh ao ap at au ay ă ăc ăm ăn ăng ăp ăt â âc âm ân âng âp ât âu ây '
  + 'e ec em en eng eo ep et ê êch êm ên ênh êp êt êu i ia ich iêc iêm iên iêng iêp iêt iêu im in inh ip it iu '
  + 'o oa oac oach oai oam oan oang oanh oao oap oat oay oăc oăm oăn oăng oăt oc oe oem oen oeo oet oi om on ong ooc oong op ot '
  + 'ô ôc ôi ôm ôn ông ôp ôt ơ ơi ơm ơn ơp ơt u ua uan uang uanh uân uâng uât uây uc ue uê uêch uên uênh uêt ui um un ung uô uôc uôi uôm uôn uông uôt uơ up ut uy uya uych uyên uyêt uynh uyp uyt uyu uyn '
  + 'ư ưa ưc ưi ưm ưn ưng ươ ươc ươi ươm ươn ương ươp ươt ươu ưt ưu y yêm yên yêng yêt yêu'
).split(' '));

/** Sau "qu": vần đọc có âm đệm. */
const QU_RIMES = new Set('a ac ach ai an ang anh ao at au ay ăc ăm ăn ăng ăp ăt ân âng ât ây e en eo et ê êch ên ênh êt it y ych yên yêt ynh yp yt ơ i in inh ăp ôc'.split(' '));

function onsetOf(w: string): string {
  for (const o of ONSETS) if (w.startsWith(o) && w.length > o.length) return o;
  return '';
}

/** Tiếng này sai chỗ nào? undefined = viết được trong tiếng Việt. */
function syllableProblem(raw: string): { why: string; fix?: string } | undefined {
  const w = low(raw);
  const plain = noTone(w);
  const tone = toneOf(w);
  let on = onsetOf(plain);
  let rime = plain.slice(on.length);
  // "gì", "giếng", "gin": "gi" vừa là phụ âm đầu vừa mang nguyên âm i.
  if (on === 'gi' && !RIMES.has(rime)) { on = 'g'; rime = plain.slice(1); if (/^i/.test(rime) && RIMES.has(rime)) on = 'gi*'; }
  const front = /^[ieêy]/.test(rime);
  const keepTone = (fixed: string) => fixed;
  if (on === 'k' && !front) return { why: 'Trước a, o, u… viết “c”', fix: keepTone(`c${w.slice(1)}`) };
  if (on === 'c' && front) return { why: 'Trước i, e, ê viết “k”', fix: `k${w.slice(1)}` };
  if (on === 'gh' && !front) return { why: 'Trước a, o, u… viết “g”', fix: `g${w.slice(2)}` };
  if (on === 'g' && /^[eê]/.test(rime)) return { why: 'Trước e, ê viết “gh”', fix: `gh${w.slice(1)}` };
  if (on === 'ngh' && !front) return { why: 'Trước a, o, u… viết “ng”', fix: `ng${w.slice(3)}` };
  if (on === 'ng' && front) return { why: 'Trước i, e, ê viết “ngh”', fix: `ngh${w.slice(2)}` };
  const ok = on === 'qu' ? QU_RIMES.has(rime) : RIMES.has(rime);
  if (!ok) return { why: 'Không có vần này trong tiếng Việt' };
  if (/(?:c|ch|p|t)$/.test(rime) && tone !== 's' && tone !== 'j') return { why: tone ? 'Tiếng này chỉ mang dấu sắc hoặc dấu nặng' : 'Thiếu dấu sắc hoặc dấu nặng' };
  return undefined;
}

/**
 * Soát chính tả một câu trả lời viết: tiếng không có trong cách viết tiếng Việt, tiếng gần giống tiếng của đáp án mẫu,
 * quên viết hoa đầu câu, thiếu dấu kết thúc. Chỉ là gợi ý: tên nước ngoài có thể bị báo nhầm, từ dùng sai nghĩa thì máy không biết.
 */
export function spellIssues(text: string, sample?: string): SpellIssue[] {
  const src = (text ?? '').normalize('NFC');
  const out: SpellIssue[] = [];
  const good = new Map<string, string>();
  const byFold = new Map<string, Set<string>>();
  const put = (k: string, v: string) => (byFold.get(k) ?? byFold.set(k, new Set()).get(k)!).add(v);
  const sampleWords = syllables(sample ?? '');
  for (const w of sampleWords) { good.set(low(w), w); if (HAS_VOWEL.test(noMarks(low(w)))) { put(noMarks(low(w)), w); put(`~${soundKey(low(w))}`, w); } }
  let start = true;
  const re = /[\p{L}\p{M}]+|[\p{N}]+|[.!?…]+|\n+/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const word = m[0];
    if (/^[.!?…\n]/.test(word)) { start = true; continue; }
    if (/^\p{N}/u.test(word)) { start = false; continue; }
    const lower = low(word);
    // Chữ viết hoa giữa câu thường là tên riêng, có thể là tên nước ngoài: không soát.
    const name = !start && /^\p{Lu}/u.test(word);
    // Không có nguyên âm là đơn vị đo hoặc chữ viết tắt (cm, kg, HS): cũng không soát.
    const skip = name || word.length > 7 || !HAS_VOWEL.test(noMarks(lower));
    const issue = skip || good.has(lower) ? undefined : syllableProblem(word);
    if (issue) out.push({ word, at: m.index, ...issue });
    else if (!skip && !good.has(lower) && lower.length >= 2) {
      const hit = byFold.get(noMarks(lower)) ?? byFold.get(`~${soundKey(lower)}`);
      if (hit?.size === 1) out.push({ word, at: m.index, why: 'Khác cách viết trong đáp án mẫu', fix: [...hit][0]!.toLowerCase() });
    }
    if (start && /^\p{Ll}/u.test(word)) out.push({ word, at: m.index, why: 'Chưa viết hoa đầu câu', fix: word[0]!.toUpperCase() + word.slice(1) });
    start = false;
  }
  const t = src.trim();
  if (syllables(t).length >= 4 && !/[.!?…:"”)]$/u.test(t)) out.push({ word: t.split(/\s+/).pop()!, at: src.lastIndexOf(t.split(/\s+/).pop()!), why: 'Thiếu dấu câu ở cuối' });
  return out.slice(0, 40);
}
