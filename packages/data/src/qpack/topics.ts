/** Mạch kiến thức cho gói câu hỏi = chủ đề trong Danh mục kĩ năng (theo môn + lớp). */
import { allSkills, type Grade, type Item, type SubjectId } from '@openedu/contracts';
import { foldVietnamese } from '../text';

/** Các mạch kiến thức của môn + lớp (theo thứ tự trong danh mục). */
export function qpackTopicsFor(subject: SubjectId, grade: Grade): string[] {
  const out: string[] = [];
  for (const s of allSkills()) {
    if (s.subject !== subject || s.grade !== grade || s.hidden || !s.topic) continue;
    if (!out.includes(s.topic)) out.push(s.topic);
  }
  return out;
}

/** Gợi ý mạch kiến thức từ mã kĩ năng của các câu (nhiều câu nhất lên trước), tối đa `max`. */
export function qpackSuggestTopics(items: Pick<Item, 'skills'>[], max = 3): string[] {
  const n = new Map<string, number>();
  const by = new Map(allSkills().map((s) => [s.code, s] as const));
  for (const it of items) {
    const seen = new Set<string>();
    for (const code of it.skills ?? []) {
      const t = by.get(code)?.topic;
      if (t && !seen.has(t)) { seen.add(t); n.set(t, (n.get(t) ?? 0) + 1); }
    }
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([t]) => t);
}

const foldTopic = (s: string): string => foldVietnamese(s).replace(/[.,;:–—-]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Mạch ghi trong tệp ("so thap phan", "Tỉ số, tỉ số phần trăm"…) → đúng tên mạch trong danh mục của môn + lớp.
 * Trả về mạch nhận ra (không lặp, tối đa 3) và mạch không có trong danh mục.
 */
export function qpackResolveTopics(raw: string[], subject: SubjectId, grade: Grade): { topics: string[]; unknown: string[] } {
  const avail = qpackTopicsFor(subject, grade);
  const byFold = new Map(avail.map((t) => [foldTopic(t), t] as const));
  const topics: string[] = [];
  const unknown: string[] = [];
  for (const r of raw) {
    const hit = byFold.get(foldTopic(r));
    if (hit) { if (!topics.includes(hit) && topics.length < 3) topics.push(hit); } else if (r.trim()) unknown.push(r.trim());
  }
  return { topics, unknown };
}

/** Mạch kiến thức của một câu (theo mã kĩ năng). */
export function itemTopics(it: Pick<Item, 'skills'>): string[] {
  const out: string[] = [];
  for (const code of it.skills ?? []) {
    const t = SKILL_TOPIC().get(code);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}
let topicMap: Map<string, string> | null = null;
let topicMapSize = -1;
function SKILL_TOPIC(): Map<string, string> {
  const all = allSkills();
  if (!topicMap || topicMapSize !== all.length) {
    topicMap = new Map(all.filter((s) => s.topic).map((s) => [s.code, s.topic as string] as const));
    topicMapSize = all.length;
  }
  return topicMap;
}
