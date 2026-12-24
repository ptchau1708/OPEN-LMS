/** Đếm hoạt động của một lớp từ nhật ký học tập. Cùng cách đếm với RPC v2.class_activity (SQL 41) — sửa một nơi thì sửa cả hai. */
import type { Assignment, ClassActivity, LearningEvent } from '@openedu/contracts';
import { vnDayKey } from './mastery';

const DAY = 86_400_000;
export const ACTIVITY_DAYS = 14;

export function classActivity(input: { events: LearningEvent[]; studentIds: string[]; assignments: Assignment[]; now?: Date }): ClassActivity {
  const now = input.now ?? new Date();
  const ids = new Set(input.studentIds);
  const days = Array.from({ length: ACTIVITY_DAYS }, (_, i) => ({ date: vnDayKey(new Date(now.getTime() - (ACTIVITY_DAYS - 1 - i) * DAY).toISOString()), correct: 0, wrong: 0, other: 0, users: 0 }));
  const at = new Map(days.map((d, i) => [d.date, i]));
  const usersOf = days.map(() => new Set<string>());
  const weekUsers = new Set<string>();
  const week = { correct: 0, wrong: 0, offline: 0 };
  const lastSeen: Record<string, string> = {};
  const finished = new Map<string, Set<string>>();
  for (const e of input.events) {
    if (!ids.has(e.userId)) continue;
    if (!lastSeen[e.userId] || new Date(e.at) > new Date(lastSeen[e.userId])) lastSeen[e.userId] = e.at;
    if (e.verb === 'completed') {
      for (const k of [e.assignmentId, e.lessonId, e.objectId]) {
        if (!k) continue;
        if (!finished.has(k)) finished.set(k, new Set());
        finished.get(k)!.add(e.userId);
      }
    }
    const i = at.get(vnDayKey(e.at));
    if (i === undefined) continue;
    const inWeek = i >= ACTIVITY_DAYS - 7;
    usersOf[i].add(e.userId);
    if (inWeek) { weekUsers.add(e.userId); if (e.offline) week.offline++; }
    if (e.verb === 'answered' && e.result?.correct === true) { days[i].correct++; if (inWeek) week.correct++; }
    else if (e.verb === 'answered' && e.result?.correct === false) { days[i].wrong++; if (inWeek) week.wrong++; }
    else days[i].other++;
  }
  days.forEach((d, i) => { d.users = usersOf[i].size; });
  const recent = [...input.assignments].sort((a, b) => b.openAt.localeCompare(a.openAt)).slice(0, 5);
  const doneBy = Object.fromEntries(recent.map((a) => [a.id, [...new Set([...(finished.get(a.id) ?? []), ...(finished.get(a.targetId) ?? [])])]]));
  return { days, week: { userIds: [...weekUsers], ...week }, lastSeen, doneBy };
}
