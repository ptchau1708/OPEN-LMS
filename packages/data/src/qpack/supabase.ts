/**
 * Gói câu hỏi trên Supabase: RPC qpack_* (migration 20261202000001_v2_qpack.sql); nộp bài qua Edge Function grade
 * (action 'qpack-finalize' — máy chủ chấm). Câu gửi xuống không có đáp án, không có lời giải.
 */
import {
  QPACK_DEFAULT_SETTINGS,
  type AnyResponse,
  type DataSource,
  type Item,
  type QPack,
  type QPackAttemptRow,
  type QPackInput,
  type QPackItemGrade,
  type QPackItemResult,
  type QPackReport,
  type QPackResult,
  type QPackService,
  type QPackSession,
  type QPackSettings,
  type QPackState,
  type QPackTaskInfo,
  type PassageEvidence,
  type ReadingSkillStat,
  type SpellingMode,
  SPELLING_MODES,
} from '@openedu/contracts';
import { fetchStudentResults, forgetStudentResults } from '../results/supabase';
import { getSupabaseClient, type V2Client } from '../supabase/client';
import { fromItem } from '../supabase/mapping';
import { fnError, SUBMIT_TEXT } from '../supabase/fnError';

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;
const GRACE_MS = 30_000;

function err(e: unknown, fallback: string): Error {
  const m = (e as { message?: string } | null)?.message;
  return Object.assign(new Error(m && /[à-ỹ]/i.test(m) ? m : fallback), { friendly: true });
}

export function fromPackJson(r: Row): QPack {
  return {
    id: String(r.id), title: String(r.title ?? ''), subject: r.subject as QPack['subject'], grade: num(r.grade) as QPack['grade'],
    topics: ((r.topics ?? []) as unknown[]).map(String), itemIds: ((r.itemIds ?? []) as unknown[]).map(String),
    ...(r.note ? { note: String(r.note) } : {}),
    ...(r.createdBy ? { createdBy: String(r.createdBy) } : {}), ...(r.createdByName ? { createdByName: String(r.createdByName) } : {}),
    ...(r.createdAt ? { createdAt: String(r.createdAt) } : {}), ...(r.updatedAt ? { updatedAt: String(r.updatedAt) } : {}),
    ...(r.assigned !== undefined ? { assigned: num(r.assigned) } : {}),
    ...(typeof r.shared === 'boolean' ? { shared: r.shared } : {}),
  };
}

export function fromSettings(r: unknown): QPackSettings {
  const x = (r ?? {}) as Row;
  return {
    timeLimitMin: x.timeLimitMin === undefined ? QPACK_DEFAULT_SETTINGS.timeLimitMin : num(x.timeLimitMin),
    maxAttempts: x.maxAttempts === undefined ? QPACK_DEFAULT_SETTINGS.maxAttempts : num(x.maxAttempts),
    showHints: x.showHints === undefined ? QPACK_DEFAULT_SETTINGS.showHints : !!x.showHints,
    reveal: (x.reveal as QPackSettings['reveal']) ?? QPACK_DEFAULT_SETTINGS.reveal,
    ...(SPELLING_MODES.includes(x.spelling as SpellingMode) ? { spelling: x.spelling as SpellingMode } : {}),
  };
}

const left = (v: unknown) => (v === null || v === undefined ? null : num(v));

function fromRow(r: Row): QPackAttemptRow {
  return {
    attemptId: String(r.attemptId), attemptNo: num(r.attemptNo), score: num(r.score), correct: num(r.correct), wrong: num(r.wrong),
    skipped: num(r.skipped), durationMs: num(r.durationMs), submittedAt: String(r.submittedAt ?? ''),
    ...(num(r.pending) ? { pending: num(r.pending) } : {}), ...(num(r.graded) ? { graded: num(r.graded) } : {}),
  };
}

/** Bằng chứng trong bài đọc { id câu: { blocks, quote? } } (SQL 34). */
function evidenceJson(v: Row): Record<string, PassageEvidence> {
  const out: Record<string, PassageEvidence> = {};
  for (const [k, e] of Object.entries(v)) {
    const x = (e ?? {}) as Row;
    const blocks = (Array.isArray(x.blocks) ? x.blocks : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const quote = typeof x.quote === 'string' ? x.quote.trim() : '';
    if (blocks.length || quote) out[k] = { blocks, ...(quote ? { quote } : {}) };
  }
  return out;
}

/** Kết quả từng câu (id → 0..1) của lần làm tốt nhất (SQL 34). */
function bestItemsJson(v: unknown): Record<string, number> | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: Record<string, number> = {};
  for (const [k, f] of Object.entries(v as Row)) out[k] = Math.max(0, Math.min(1, num(f)));
  return Object.keys(out).length ? out : undefined;
}

export function fromResultJson(r: Row): QPackResult {
  return {
    attemptId: String(r.attemptId), assignmentId: String(r.assignmentId), title: String(r.title ?? ''), attemptNo: num(r.attemptNo),
    score: num(r.score), correct: num(r.correct), wrong: num(r.wrong), skipped: num(r.skipped), durationMs: num(r.durationMs),
    submittedAt: String(r.submittedAt ?? ''),
    items: ((r.items ?? []) as Row[]).map((x) => ({
      itemId: String(x.itemId), type: x.type as QPackItemResult['type'], answered: !!x.answered, correct: !!x.correct,
      fraction: num(x.fraction), earned: num(x.earned), points: num(x.points),
      ...(x.pending ? { pending: true } : {}), ...(x.manual ? { manual: true } : {}),
      ...(x.autoFraction !== undefined && x.autoFraction !== null ? { autoFraction: num(x.autoFraction) } : {}),
      ...(x.comment ? { comment: String(x.comment) } : {}), ...(x.spelling ? { spelling: x.spelling as QPackItemResult['spelling'] } : {}),
    })),
    ...(num(r.pending) ? { pending: num(r.pending) } : {}), ...(num(r.gradedNo) ? { gradedNo: num(r.gradedNo) } : {}),
    responses: (r.responses ?? {}) as Record<string, AnyResponse>,
    ...(r.keys ? { keys: r.keys as Record<string, unknown> } : {}),
    ...(r.explanations ? { explanations: r.explanations as Record<string, string> } : {}),
    ...(r.evidence && typeof r.evidence === 'object' && Object.keys(r.evidence).length ? { evidence: evidenceJson(r.evidence as Row) } : {}),
    canReveal: !!r.canReveal, best: num(r.best),
  };
}

export class SupabaseQPackService implements QPackService {
  constructor(private ds: DataSource) {}
  async studentHistory(studentId: string) {
    return (await fetchStudentResults(studentId)).packs;
  }
  async readingSkills(studentId: string): Promise<ReadingSkillStat[]> {
    return (await fetchStudentResults(studentId)).skills ?? [];
  }
  private db(): Promise<V2Client> {
    return getSupabaseClient();
  }
  private async rpc<T>(fn: string, args: Row, fallback: string): Promise<T> {
    const sb = await this.db();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw err(error, fallback);
    return data as T;
  }
  private async finalize(attemptId: string): Promise<QPackResult> {
    const sb = await this.db();
    const { data, error } = await sb.functions.invoke('grade', { body: { action: 'qpack-finalize', attemptId } });
    if (error) throw await fnError(error, SUBMIT_TEXT);
    return fromResultJson(data as Row);
  }

  /* thầy/cô */
  async list(filter: { subject?: string; grade?: number } = {}): Promise<QPack[]> {
    const list = await this.rpc<Row[]>('qpack_list', { p_subject: filter.subject ?? null, p_grade: filter.grade ?? null }, 'Chưa tải được các gói câu hỏi.');
    return (list ?? []).map(fromPackJson);
  }
  async get(id: string): Promise<QPack> {
    return fromPackJson(await this.rpc<Row>('qpack_get', { p_id: id }, 'Chưa tải được gói câu hỏi.'));
  }
  async save(input: QPackInput): Promise<QPack> {
    return fromPackJson(await this.rpc<Row>('qpack_save', { p: input }, 'Chưa lưu được gói câu hỏi.'));
  }
  async remove(id: string): Promise<void> {
    await this.rpc('qpack_delete', { p_id: id }, 'Chưa xoá được gói câu hỏi.');
  }
  async report(assignmentId: string): Promise<QPackReport> {
    const j = await this.rpc<Row>('qpack_report', { p_assignment: assignmentId }, 'Chưa tải được kết quả.');
    const p = (j.pack ?? {}) as Row;
    return {
      assignmentId: String(j.assignmentId), title: String(j.title ?? ''),
      pack: { id: String(p.id), title: String(p.title ?? ''), subject: p.subject as QPack['subject'], grade: num(p.grade) as QPack['grade'], topics: ((p.topics ?? []) as unknown[]).map(String), itemIds: ((p.itemIds ?? []) as unknown[]).map(String) },
      settings: fromSettings(j.settings), dueAt: j.dueAt ? String(j.dueAt) : null, ...(j.withdrawnAt ? { withdrawnAt: String(j.withdrawnAt) } : {}),
      students: ((j.students ?? []) as Row[]).map((r) => ({
        studentId: String(r.studentId), name: String(r.name ?? ''), attempts: num(r.attempts), attemptsLeft: left(r.attemptsLeft), extra: num(r.extra),
        ...(r.best !== undefined && r.best !== null ? { best: num(r.best) } : {}), ...(r.last !== undefined && r.last !== null ? { last: num(r.last), lastAt: String(r.lastAt ?? '') } : {}),
        inProgress: !!r.inProgress, ...(num(r.pending) ? { pending: num(r.pending) } : {}), ...(num(r.gradedNo) ? { gradedNo: num(r.gradedNo) } : {}),
        ...(bestItemsJson(r.bestItems) ? { bestItems: bestItemsJson(r.bestItems) } : {}),
      })),
      itemStats: ((j.itemStats ?? []) as Row[]).map((x) => ({ itemId: String(x.itemId), type: x.type as QPackItemResult['type'], done: num(x.done), correct: num(x.correct) })),
    };
  }
  async studentAttempts(assignmentId: string, studentId: string): Promise<QPackAttemptRow[]> {
    const list = await this.rpc<Row[]>('qpack_student_attempts', { p_assignment: assignmentId, p_student: studentId }, 'Chưa tải được bài làm.');
    return (list ?? []).map(fromRow);
  }
  async grant(assignmentId: string, studentId: string, add = 1): Promise<void> {
    await this.rpc('qpack_grant', { p_assignment: assignmentId, p_student: studentId, p_add: add }, 'Chưa cho làm thêm được.');
  }
  async gradeItems(attemptId: string, grades: Record<string, QPackItemGrade>): Promise<QPackResult> {
    const sb = await this.db();
    const { data, error } = await sb.rpc('qpack_grade_items', { p_attempt: attemptId, p_grades: grades });
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === 'PGRST202' || code === '42883') throw Object.assign(new Error('Chấm tay cần chạy SQL 33 (33_doc-hieu-cham-tay.sql) trong Supabase. Thầy/cô nhờ quản trị chạy giúp nhé.'), { friendly: true });
      throw err(error, 'Chưa lưu được điểm.');
    }
    forgetStudentResults();
    return fromResultJson(data as Row);
  }

  /* học sinh */
  private async stateRaw(assignmentId: string): Promise<Row> {
    return this.rpc<Row>('qpack_state', { p_assignment: assignmentId }, 'Chưa tải được bài.');
  }
  async state(assignmentId: string): Promise<QPackState> {
    let j = await this.stateRaw(assignmentId);
    // Lần đang làm đã quá giờ → nộp hộ rồi tải lại.
    const ip = j.inProgress as Row | null | undefined;
    if (ip?.deadlineAt && Date.parse(String(ip.deadlineAt)) + GRACE_MS < Date.now()) {
      await this.finalize(String(ip.attemptId)).catch(() => undefined);
      j = await this.stateRaw(assignmentId);
    }
    const best = j.best as Row | null | undefined;
    const ip2 = j.inProgress as Row | null | undefined;
    return {
      assignmentId: String(j.assignmentId), title: String(j.title ?? ''), packTitle: String(j.packTitle ?? ''), subject: j.subject as QPackState['subject'],
      grade: num(j.grade) as QPackState['grade'], topics: ((j.topics ?? []) as unknown[]).map(String), questions: num(j.questions),
      settings: fromSettings(j.settings), openAt: String(j.openAt ?? ''), dueAt: j.dueAt ? String(j.dueAt) : null, overdue: !!j.overdue, locked: !!j.locked,
      attempts: ((j.attempts ?? []) as Row[]).map(fromRow), attemptsLeft: left(j.attemptsLeft),
      ...(best ? { best: { attemptId: String(best.attemptId), score: num(best.score) } } : {}),
      ...(ip2 ? { inProgress: { attemptId: String(ip2.attemptId), deadlineAt: ip2.deadlineAt ? String(ip2.deadlineAt) : null } } : {}),
      canReveal: !!j.canReveal, canStart: !!j.canStart,
    };
  }
  async start(assignmentId: string): Promise<QPackSession> {
    let j = await this.rpc<Row>('qpack_start', { p_assignment: assignmentId }, 'Chưa mở được bài.');
    if (j.overdueAttemptId) {
      await this.finalize(String(j.overdueAttemptId));
      j = await this.rpc<Row>('qpack_start', { p_assignment: assignmentId }, 'Chưa mở được bài.');
    }
    return {
      attemptId: String(j.attemptId), assignmentId: String(j.assignmentId), title: String(j.title ?? ''), attemptNo: num(j.attemptNo),
      startedAt: String(j.startedAt), deadlineAt: j.deadlineAt ? String(j.deadlineAt) : null, serverNow: String(j.serverNow ?? new Date().toISOString()),
      showHints: !!j.showHints,
      items: ((j.items ?? []) as Row[]).map((r) => fromItem(r) as Item),
      answers: (j.answers ?? {}) as QPackSession['answers'],
    };
  }
  async saveAnswer(attemptId: string, itemId: string, answer: { response: AnyResponse; ms: number }): Promise<void> {
    await this.rpc('qpack_save_answer', { p_attempt: attemptId, p_item: itemId, p_response: answer.response, p_ms: Math.round(answer.ms) }, 'Chưa lưu được câu trả lời.');
  }
  async submit(attemptId: string): Promise<QPackResult> {
    return this.finalize(attemptId);
  }
  async result(attemptId: string): Promise<QPackResult> {
    return fromResultJson(await this.rpc<Row>('qpack_result', { p_attempt: attemptId }, 'Chưa tải được kết quả.'));
  }
  async taskInfo(assignmentIds: string[]): Promise<Record<string, QPackTaskInfo>> {
    if (!assignmentIds.length) return {};
    const j = await this.rpc<Record<string, Row>>('qpack_task_info', { p_ids: assignmentIds }, 'Chưa tải được bài giao.');
    const out: Record<string, QPackTaskInfo> = {};
    for (const [k, v] of Object.entries(j ?? {})) {
      out[k] = { subject: v.subject as QPackTaskInfo['subject'], questions: num(v.questions), attempts: num(v.attempts), attemptsLeft: left(v.attemptsLeft), ...(v.best !== undefined && v.best !== null ? { best: num(v.best) } : {}) };
    }
    return out;
  }
}
