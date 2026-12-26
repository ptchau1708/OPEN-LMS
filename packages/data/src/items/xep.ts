/**
 * Chỗ xếp của một câu trong ngân hàng: môn, lớp, học kì, kĩ năng, mức độ — đổi được cho nhiều câu một lần
 * mà không đụng tới đề bài, lựa chọn, đáp án.
 *
 * Học kì lưu bằng thẻ `hk:1` / `hk:2` (`hk:0` = thầy/cô chủ động không xếp học kì), nên không cần thêm cột ở máy chủ.
 * Câu chưa có thẻ thì đọc tạm theo tên gói chứa nó ("… HK2 – Bài 36 …", "Ôn tập học kì 1").
 */
import { SKILL_BY_CODE, type Grade, type Item, type ItemPlace, type SubjectId } from '@openedu/contracts';
import { foldVietnamese } from '../text';

export type Term = 1 | 2;
export const TERM_TAG = 'hk:';
export const TERM_LABEL: Record<Term, string> = { 1: 'Học kì 1', 2: 'Học kì 2' };

const isTermTag = (t: string): boolean => t.startsWith(TERM_TAG);
const isLevelTag = (t: string): boolean => /^m[uứ]c:/i.test(t.trim());

/** Học kì ghi bằng thẻ của câu: 1, 2; 0 = đã chọn "Không xếp"; undefined = chưa ghi. */
export function termTagOf(it: Pick<Item, 'tags'>): Term | 0 | undefined {
  for (const t of it.tags ?? []) if (/^hk:[012]$/.test(t)) return Number(t.slice(3)) as Term | 0;
  return undefined;
}

/** Thay thẻ học kì (undefined = bỏ thẻ). */
export function withTermTag(tags: string[] | undefined, term: Term | 0 | undefined): string[] {
  const rest = (tags ?? []).filter((t) => !isTermTag(t));
  return term === undefined ? rest : [...rest, `${TERM_TAG}${term}`];
}

/** Chữ thầy/cô ghi ("2", "HK2", "Học kì II", "kì 1") → học kì. */
export function parseTerm(v: string): Term | undefined {
  const m = foldVietnamese(String(v ?? '')).trim().match(/^(?:hoc\s*k[iy]|hk|k[iy])?\s*(1|2|ii|i)$/);
  return m ? (m[1] === '1' || m[1] === 'i' ? 1 : 2) : undefined;
}

/** Học kì nêu trong tên gói. Tên nhắc cả hai học kì (vd "Ôn HK1, HK2") thì không tính. */
export function termInTitle(title: string): Term | undefined {
  const out = new Set<Term>();
  for (const m of foldVietnamese(title).matchAll(/(?:^|[^a-z0-9])(?:hoc\s*k[iy]|hk)\s*(1|2|ii|i)(?![a-z0-9])/g)) out.add(m[1] === '1' || m[1] === 'i' ? 1 : 2);
  return out.size === 1 ? [...out][0] : undefined;
}

/** Mã câu → học kì đọc từ tên các gói chứa câu (các gói nói khác nhau thì không tính). */
export function termsFromPacks(packs: readonly { title: string; itemIds: readonly string[] }[]): Map<string, Term> {
  const out = new Map<string, Term>();
  const clash = new Set<string>();
  for (const p of packs) {
    const t = termInTitle(p.title);
    if (!t) continue;
    for (const id of p.itemIds) {
      const had = out.get(id);
      if (had && had !== t) clash.add(id);
      out.set(id, t);
    }
  }
  clash.forEach((id) => out.delete(id));
  return out;
}

/** Học kì của câu: thẻ riêng của câu trước, chưa có thì theo tên gói. */
export function itemTerm(it: Pick<Item, 'id' | 'tags'>, fromPacks?: ReadonlyMap<string, Term>): Term | undefined {
  const own = termTagOf(it);
  return own !== undefined ? own || undefined : fromPacks?.get(it.id);
}

export function placeOf(it: Item): ItemPlace {
  return {
    id: it.id, subject: it.subject, grade: it.grade, tags: [...(it.tags ?? [])], skills: [...(it.skills ?? [])],
    ...(it.difficulty ? { difficulty: it.difficulty } : {}), ...(it.skill ? { skill: it.skill } : {}),
  };
}

/** Ghi chỗ xếp vào câu đang mở, giữ nguyên đề bài đang sửa dở. */
export function withPlace(it: Item, p: ItemPlace): Item {
  return { ...it, subject: p.subject, grade: p.grade, difficulty: p.difficulty, skill: p.skill, tags: [...p.tags], skills: [...p.skills] } as Item;
}

export interface MovePatch {
  /** 0 = không xếp học kì. Bỏ trống = giữ nguyên (như mọi trường dưới đây). */
  term?: Term | 0;
  subject?: SubjectId;
  grade?: Grade;
  difficulty?: ItemPlace['difficulty'];
  /** Kĩ năng mới (mã). Môn, lớp của câu theo kĩ năng này. */
  skill?: string;
  /** Giữ cả kĩ năng cũ (gắn thêm) thay vì thay hẳn. */
  keepSkills?: boolean;
}

/** Bỏ kĩ năng không thuộc môn + lớp (mã lạ thì giữ — không tự ý xoá thứ không hiểu). */
export function skillsFitting(codes: readonly string[], subject: SubjectId, grade: Grade): string[] {
  return codes.filter((c) => { const s = SKILL_BY_CODE[c]; return !s || (s.subject === subject && s.grade === grade); });
}

export function movePlace(old: ItemPlace, patch: MovePatch): ItemPlace {
  const to = patch.skill ? SKILL_BY_CODE[patch.skill] : undefined;
  const subject = to?.subject ?? patch.subject ?? old.subject;
  const grade = to?.grade ?? patch.grade ?? old.grade;
  const kept = subject === old.subject && grade === old.grade ? old.skills : skillsFitting(old.skills, subject, grade);
  const skills = to ? (patch.keepSkills ? [to.code, ...kept.filter((c) => c !== to.code)] : [to.code]) : [...kept];
  let tags = patch.term === undefined ? [...old.tags] : withTermTag(old.tags, patch.term);
  // Thẻ muc:… (gắn khi soạn đề) được ưu tiên hơn mức độ: đổi mức thì bỏ thẻ cũ.
  if (patch.difficulty) tags = tags.filter((t) => !isLevelTag(t));
  const next: ItemPlace = { ...old, subject, grade, tags, skills, ...(patch.difficulty ? { difficulty: patch.difficulty } : {}) };
  if (to && !patch.keepSkills) delete next.skill;
  return next;
}

const same = (a: ItemPlace, b: ItemPlace): boolean =>
  a.subject === b.subject && a.grade === b.grade && a.difficulty === b.difficulty && a.skill === b.skill
  && a.tags.join('\n') === b.tags.join('\n') && a.skills.join('\n') === b.skills.join('\n');

/** Các câu thật sự phải đổi: chỗ xếp mới và chỗ xếp cũ (để hoàn tác), cùng thứ tự. */
export function planMove(items: readonly Item[], patch: MovePatch): { next: ItemPlace[]; before: ItemPlace[] } {
  const next: ItemPlace[] = [];
  const before: ItemPlace[] = [];
  for (const it of items) {
    const old = placeOf(it);
    const to = movePlace(old, patch);
    if (!same(old, to)) { next.push(to); before.push(old); }
  }
  return { next, before };
}
