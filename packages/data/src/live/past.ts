/** Xem lại một buổi trực tiếp đã dạy (thuần): bảng học sinh × câu, tỉ lệ đúng từng câu. */
import type { Lesson, LiveGame, PastLiveDetail } from '@openedu/contracts';
import { slideItemIdOf } from './game';

export interface PastCell { correct?: boolean; score?: number; response?: unknown; letter?: string }
export interface PastQuestion { itemId: string; slideIndex: number; answered: number; correct: number; percent: number | null; /** Không câu trả lời nào được chấm. */ ungraded: boolean }
export interface PastStudent { id: string; name: string; cells: Record<string, PastCell>; answered: number; correct: number; stars: number; points?: number }
export interface PastBoard { students: PastStudent[]; questions: PastQuestion[] }

/** `letterOf`: chữ cái đúng của câu (chế độ thẻ giấy, máy thầy/cô có đáp án). Em trả lời một câu nhiều lần thì lấy lần cuối. */
export function buildPastLive(d: PastLiveDetail, lesson: Pick<Lesson, 'slides'> | null | undefined, letterOf?: (itemId: string) => string | null): PastBoard {
  const students = new Map<string, PastStudent>();
  const names = new Map(d.participants.map((p) => [p.userId, p.name] as const));
  const get = (id: string) => {
    let s = students.get(id);
    if (!s) students.set(id, s = { id, name: names.get(id) ?? 'Học sinh', cells: {}, answered: 0, correct: 0, stars: d.stars[id] ?? 0, ...(d.game?.points[id] !== undefined ? { points: d.game.points[id] } : {}) });
    return s;
  };
  for (const p of d.participants) get(p.userId);
  const slideOf = new Map<string, number>();
  for (const r of [...d.responses].sort((x, y) => x.at.localeCompare(y.at))) {
    get(r.userId).cells[r.itemId] = { ...(typeof r.correct === 'boolean' ? { correct: r.correct } : {}), ...(typeof r.score === 'number' ? { score: r.score } : {}), response: r.response };
    if (!slideOf.has(r.itemId)) slideOf.set(r.itemId, r.slideIndex);
  }
  for (const [slide, ans] of Object.entries((d.game as LiveGame | undefined)?.paper ?? {})) {
    const itemId = slideItemIdOf(lesson, Number(slide));
    if (!itemId) continue;
    slideOf.set(itemId, Number(slide));
    const right = letterOf?.(itemId) ?? null;
    for (const [uid, letter] of Object.entries(ans)) get(uid).cells[itemId] = { letter, ...(right ? { correct: letter === right } : {}) };
  }
  const questions = [...slideOf].sort((x, y) => x[1] - y[1]).map(([itemId, slideIndex]): PastQuestion => {
    const cells = [...students.values()].map((s) => s.cells[itemId]).filter((c): c is PastCell => !!c);
    const marked = cells.filter((c) => c.correct !== undefined);
    const correct = marked.filter((c) => c.correct).length;
    return { itemId, slideIndex, answered: cells.length, correct, percent: marked.length ? Math.round((correct / marked.length) * 100) : null, ungraded: cells.length > 0 && !marked.length };
  });
  for (const s of students.values()) {
    const cells = Object.values(s.cells);
    s.answered = cells.length;
    s.correct = cells.filter((c) => c.correct).length;
  }
  return { questions, students: [...students.values()].sort((x, y) => y.correct - x.correct || y.answered - x.answered || x.name.localeCompare(y.name, 'vi')) };
}
