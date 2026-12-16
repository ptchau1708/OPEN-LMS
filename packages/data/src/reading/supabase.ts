import {
  cleanAssignmentReading, cleanReadingChoice, THEO_BAI, type AssignmentReading, type FluencyGrade, type FluencyInput, type FluencyRead, type ReadingNote,
  type MyReading, type ReadingNoteInput, type ReadingPartner, type ReadingPracticeService, type ReadingReport,
} from '@openedu/contracts';
import { getSupabaseClient } from '../supabase/client';
import { AUDIO_MAX_BYTES, audioKind, FLUENCY_KEEP_AUDIO, fluencyOf, noteOf } from './shared';

type Row = Record<string, unknown>;
const BUCKET = 'doc-to';

type SqlNo = 35 | 36 | 37;
const NEED: Record<SqlNo, string> = { 35: '35_doc-hieu-dot-2.sql', 36: '36_cach-doc.sql', 37: '37_doc-hieu-dot-3.sql' };
function err(e: unknown, fallback: string, sql: SqlNo = 35): Error {
  const m = (e as { message?: string } | null)?.message;
  const code = (e as { code?: string } | null)?.code;
  if (code === 'PGRST202' || /could not find the function|bucket not found/i.test(m ?? '')) {
    return Object.assign(new Error(`Chức năng này cần chạy SQL ${sql} (${NEED[sql]}) trong Supabase.`), { friendly: true, needSql: sql });
  }
  return Object.assign(new Error(m && /[à-ỹ]/i.test(m) ? m : fallback), { friendly: true });
}
const rand = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export class SupabaseReadingService implements ReadingPracticeService {
  private async rpc<T>(fn: string, args: Row, fallback: string, sql: SqlNo = 35): Promise<T> {
    const sb = await getSupabaseClient();
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw err(error, fallback, sql);
    return data as T;
  }
  private async uid(): Promise<string> {
    const sb = await getSupabaseClient();
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw Object.assign(new Error('Em đăng nhập lại nhé.'), { friendly: true });
    return id;
  }
  private async upload(prefix: 'hs' | 'mau', audio: Blob): Promise<string> {
    if (audio.size > AUDIO_MAX_BYTES) throw Object.assign(new Error('Bản ghi dài quá (tối đa 10 MB).'), { friendly: true });
    const { ext, contentType } = audioKind(audio.type);
    const path = `${prefix}/${await this.uid()}/${rand()}.${ext}`;
    const sb = await getSupabaseClient();
    const { error } = await sb.storage.from(BUCKET).upload(path, audio, { contentType, upsert: false });
    if (error) throw err(error, 'Chưa tải được bản ghi lên. Em thử lại nhé.');
    return path;
  }
  /** Link nghe có hạn cho bản ghi (1 giờ). Lỗi → không có link. */
  private async sign(list: FluencyRead[]): Promise<FluencyRead[]> {
    const paths = [...new Set(list.map((r) => r.audioPath).filter((x): x is string => !!x))];
    if (!paths.length) return list;
    try {
      const sb = await getSupabaseClient();
      const { data } = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
      const url = new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path as string, d.signedUrl as string]));
      return list.map((r) => (r.audioPath && url.get(r.audioPath) ? { ...r, audioUrl: url.get(r.audioPath) } : r));
    } catch {
      return list;
    }
  }
  private async removeFiles(paths: string[]): Promise<void> {
    if (!paths.length) return;
    try {
      const sb = await getSupabaseClient();
      await sb.storage.from(BUCKET).remove(paths);
    } catch { /* tệp còn sót thì thôi — số liệu đã bỏ đường dẫn */ }
  }

  async saveRead(input: FluencyInput): Promise<FluencyRead> {
    const audioPath = input.audio && input.audio.size ? await this.upload('hs', input.audio) : undefined;
    let j: Row;
    try {
      j = await this.rpc<Row>('fluency_save', {
        p: {
          passageId: input.passageId, assignmentId: input.assignmentId ?? null, version: input.version, seconds: Math.round(input.seconds * 10) / 10, self: input.self ?? null, audioPath: audioPath ?? null,
          ...(input.peer ? { peer: input.peer } : {}),
        },
      }, 'Chưa lưu được lần đọc. Em thử lại nhé.');
    } catch (e) {
      if (audioPath) await this.removeFiles([audioPath]);
      throw e;
    }
    // Giữ 3 bản ghi mới nhất của bài này (bảo vệ dữ liệu giọng nói của em).
    try {
      const old = (await this.rpc<Row[]>('fluency_mine', { p_passage: input.passageId }, '')).map(fluencyOf).filter((r) => r.audioPath).slice(FLUENCY_KEEP_AUDIO);
      const gone: string[] = [];
      for (const r of old) gone.push(await this.rpc<string>('fluency_forget_audio', { p_id: r.id }, ''));
      await this.removeFiles(gone.filter(Boolean));
    } catch { /* không dọn được lần này thì lần sau */ }
    return (await this.sign([fluencyOf(j)]))[0]!;
  }
  async myReads(passageId: string): Promise<FluencyRead[]> {
    return this.sign((await this.rpc<Row[]>('fluency_mine', { p_passage: passageId }, 'Chưa tải được các lần đọc.') ?? []).map(fluencyOf));
  }
  async saveNote(note: ReadingNoteInput): Promise<ReadingNote> {
    const r = noteOf(await this.rpc<Row>('reading_note_save', { p: note }, 'Chưa lưu được ghi chép.'));
    if (!r) throw Object.assign(new Error('Chưa lưu được ghi chép.'), { friendly: true });
    return r;
  }
  async myNote(passageId: string, assignmentId?: string): Promise<ReadingNote | null> {
    return noteOf(await this.rpc<Row | null>('reading_note_mine', { p_passage: passageId, p_assignment: assignmentId ?? null }, 'Chưa tải được ghi chép.'));
  }
  async report(assignmentId: string): Promise<ReadingReport> {
    const j = await this.rpc<Row>('reading_report', { p_assignment: assignmentId }, 'Chưa tải được phần đọc to.');
    const reads = await this.sign(((j?.reads ?? []) as Row[]).map(fluencyOf));
    const notes = ((j?.notes ?? []) as Row[]).map(noteOf).filter((x): x is ReadingNote => !!x);
    return { reads, notes };
  }
  async gradeRead(id: string, g: FluencyGrade): Promise<FluencyRead> {
    return (await this.sign([fluencyOf(await this.rpc<Row>('fluency_grade', { p_id: id, p: g }, 'Chưa lưu được phần chấm.'))]))[0]!;
  }
  async forgetAudio(id: string): Promise<void> {
    const path = await this.rpc<string | null>('fluency_forget_audio', { p_id: id }, 'Chưa xoá được bản ghi.');
    if (path) await this.removeFiles([path]);
  }
  async studentReads(studentId: string): Promise<FluencyRead[]> {
    return this.sign((await this.rpc<Row[]>('fluency_of_student', { p_student: studentId }, 'Chưa tải được phần đọc to.') ?? []).map(fluencyOf));
  }
  async uploadModelAudio(audio: Blob): Promise<{ path: string; url: string }> {
    const path = await this.upload('mau', audio);
    const sb = await getSupabaseClient();
    const { data } = await sb.storage.from(BUCKET).createSignedUrl(path, 6 * 3600);
    return { path, url: data?.signedUrl ?? '' };
  }

  /* ---------- cách đọc (SQL 36) ---------- */
  async planGet(assignmentId: string): Promise<AssignmentReading | null> {
    const d = await this.rpc<unknown>('assignment_reading_get', { p_assignment: assignmentId }, 'Chưa tải được cách đọc của bài giao.', 36);
    return d ? cleanAssignmentReading(d) : null;
  }
  async planSave(assignmentId: string, cfg: AssignmentReading): Promise<AssignmentReading> {
    const saved = cleanAssignmentReading(await this.rpc<unknown>('assignment_reading_save', { p_assignment: assignmentId, p: cfg }, 'Chưa lưu được cách đọc.', 36));
    // Máy chủ chưa chạy SQL 37 thì bỏ mất nhóm đọc (đọc theo cặp) — báo cho thầy/cô thay vì lặng lẽ mất.
    if (cfg.partners?.length && !saved.partners?.length) throw err({ code: 'PGRST202' }, '', 37);
    return saved;
  }
  async planMine(assignmentId: string): Promise<MyReading> {
    const d = await this.rpc<{ choice?: unknown; source?: string; partners?: unknown } | null>('reading_plan_mine', { p_assignment: assignmentId }, 'Chưa tải được cách đọc.', 36);
    const source = d?.source === 'nhom' || d?.source === 'ho-so' ? d.source : 'ca-lop';
    const partners = (Array.isArray(d?.partners) ? d.partners as Row[] : [])
      .filter((p) => p && typeof p.id === 'string' && p.id)
      .map((p): ReadingPartner => ({ id: String(p.id), name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Bạn' }));
    return { choice: cleanReadingChoice(d?.choice) ?? THEO_BAI, source, ...(partners.length ? { partners } : {}) };
  }
}
