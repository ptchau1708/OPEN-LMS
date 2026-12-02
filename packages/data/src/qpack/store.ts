/** Kho demo của gói câu hỏi (khóa `qpack.*` trong kho localStorage của DemoDataSource) — phần nhẹ, dùng cả ở trang Hôm nay. */
import { qpackAllowed, type AnyResponse, type Assignment, type QPack, type QPackItemResult, type QPackTaskInfo } from '@openedu/contracts';
import { readJson, type KVStorage } from '../storage';

export const QK = { meta: 'qpack.meta', packs: 'qpack.packs', attempts: 'qpack.attempts', grants: 'qpack.grants' } as const;

export interface QAttempt {
  id: string;
  assignmentId: string;
  packId: string;
  studentId: string;
  attemptNo: number;
  /** Câu của gói lúc bắt đầu (gói sửa sau không đổi bài đang làm). */
  itemIds: string[];
  startedAt: string;
  deadlineAt: string | null;
  submittedAt: string | null;
  status: 'in-progress' | 'submitted';
  answers: Record<string, { response: AnyResponse; ms: number }>;
  score?: number;
  correct?: number;
  wrong?: number;
  skipped?: number;
  durationMs?: number;
  items?: QPackItemResult[];
}

/** Thông tin nhiệm vụ "Hôm nay" cho các bài giao gói câu hỏi của một em. */
export function qpackTaskInfoFrom(s: KVStorage, userId: string, assignmentIds: string[]): Record<string, QPackTaskInfo> {
  const asgs = readJson<Assignment[]>(s, 'assignments', []);
  const packs = readJson<QPack[]>(s, QK.packs, []);
  const attempts = readJson<QAttempt[]>(s, QK.attempts, []);
  const grants = readJson<Record<string, Record<string, number>>>(s, QK.grants, {});
  const out: Record<string, QPackTaskInfo> = {};
  for (const id of assignmentIds) {
    const a = asgs.find((x) => x.id === id && x.targetType === 'qpack');
    const p = a && packs.find((x) => x.id === a.targetId);
    if (!a || !p) continue;
    const done = attempts.filter((x) => x.assignmentId === id && x.studentId === userId && x.status === 'submitted');
    const allowed = qpackAllowed({ maxAttempts: a.qpack?.maxAttempts ?? 0 }, grants[id]?.[userId] ?? 0);
    out[id] = {
      subject: p.subject, questions: p.itemIds.length, attempts: done.length,
      attemptsLeft: allowed === null ? null : Math.max(0, allowed - done.length),
      ...(done.length ? { best: Math.max(...done.map((x) => x.score ?? 0)) } : {}),
    };
  }
  return out;
}
