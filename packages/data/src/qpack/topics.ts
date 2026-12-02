/** Mạch kiến thức cho gói câu hỏi = chủ đề trong Danh mục kĩ năng (theo môn + lớp). */
import { allSkills, type Grade, type Item, type SubjectId } from '@openedu/contracts';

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
