/**
 * Phase 5 — SchoolSource trên Supabase (migration 20261113000001_v2_school.sql + Edge Function `school-admin`).
 * ⚠ CHƯA KIỂM THỬ với project thật (môi trường dựng mã không có mạng tới Supabase).
 */
import {
  isExtraSubject,
  readClassSeats,
  SKILL_BY_CODE,
  type AccountSlip,
  type BackupTable,
  type ClassReportRow,
  type ClassSeats,
  type CreateTeacherInput,
  type DataSource,
  type Grade,
  type GradeHeatmap,
  type GradeHeatmapCell,
  type GuardianCode,
  type GuardianLinkInfo,
  type LockInput,
  type LoginCard,
  type LoginCardInfo,
  type MasteryLevel,
  type ParentDigest,
  type ParentRegisterInput,
  type Profile,
  type RedeemResult,
  type RemovedStudent,
  type ReportRange,
  type Role,
  type SaveClassInput,
  type SaveUserInput,
  type SchoolOverview,
  type SchoolSettings,
  type SchoolSource,
  type SchoolUser,
  type SignupDecision,
  type SignupInput,
  type SignupRequest,
  type SignupStatus,
  type SubjectId,
} from '@openedu/contracts';
import { vnWeekStart } from '../engagement';
import { readEnv } from '../env';
import { getSupabaseClient, type V2Client } from '../supabase/client';
import { NEED_SQL52 } from '../site/need';
import { fromProfile, type Row } from '../supabase/mapping';
import { normalizeCode } from './codes';
import { digestFromDataSource } from './generic';
import { normalizeParentLogin, parentLoginEmail } from './login';
import { buildSchoolOverview } from './reports';

interface PgError { message: string; code?: string }
function fail(e: PgError | Error | null | undefined, vi: string): never {
  const detail = e && 'message' in e ? e.message : '';
  // Lỗi do RPC raise (tiếng Việt) giữ nguyên.
  if (detail && /[À-ỹ]/.test(detail)) throw new Error(detail);
  throw new Error(detail ? `${vi} (${detail})` : vi);
}
const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v ?? 0)) || 0;
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

function fromCode(r: Row): GuardianCode {
  return {
    code: String(r.code),
    studentId: String(r.student_id),
    ...(r.student_name ? { studentName: String(r.student_name) } : {}),
    classId: String(r.class_id),
    createdBy: String(r.created_by ?? ''),
    createdAt: String(r.created_at),
    expiresAt: String(r.expires_at),
    ...(r.used_at ? { usedAt: String(r.used_at) } : {}),
    ...(r.used_by ? { usedBy: String(r.used_by) } : {}),
    ...(r.revoked_at ? { revokedAt: String(r.revoked_at) } : {}),
  };
}

function fromUser(r: Row): SchoolUser {
  return {
    id: String(r.id),
    role: String(r.role) as Role,
    name: String(r.name ?? ''),
    ...(r.username ? { username: String(r.username) } : {}),
    ...(r.class_id ? { classId: String(r.class_id) } : {}),
    ...(r.class_name ? { className: String(r.class_name) } : {}),
    ...(r.grade ? { grade: num(r.grade) as Grade } : {}),
    ...(Array.isArray(r.class_ids) ? { classIds: (r.class_ids as unknown[]).map(String) } : {}),
    ...(Array.isArray(r.co_class_ids) ? { coClassIds: (r.co_class_ids as unknown[]).map(String) } : {}),
    ...(r.locked === true ? { locked: true, lockReason: String(r.lock_reason ?? ''), lockedAt: String(r.locked_at ?? '') } : {}),
  };
}

const NEED_SQL50 = 'Phần này cần chạy tệp SQL 50 trên Supabase trước.';
const NEED_SQL49 = 'Phần này cần chạy tệp SQL 49 trên Supabase trước.';
const NEED_SQL43 = 'Phần này cần chạy tệp SQL 43 trên Supabase trước.';
const NEED_SQL42 = 'Phần này cần chạy tệp SQL 42 trên Supabase trước.';
const NEED_SQL39 = 'Phần này cần chạy tệp SQL 39 trên Supabase trước.';

function fromSignup(r: Row): SignupRequest {
  return {
    userId: String(r.userId),
    name: String(r.name ?? ''),
    login: String(r.login ?? '').replace(/@parent\..*$/, ''),
    wantRole: r.wantRole as SignupRequest['wantRole'],
    ...(r.note ? { note: String(r.note) } : {}),
    status: r.status as SignupStatus,
    ...(r.reason ? { reason: String(r.reason) } : {}),
    createdAt: String(r.createdAt ?? ''),
    ...(r.decidedAt ? { decidedAt: String(r.decidedAt) } : {}),
    ...(r.decidedBy ? { decidedBy: String(r.decidedBy) } : {}),
  };
}

export class SupabaseSchoolSource implements SchoolSource {
  private clientP: Promise<V2Client>;
  constructor(private ds: DataSource, client?: V2Client | Promise<V2Client>) {
    this.clientP = client ? Promise.resolve(client) : getSupabaseClient();
  }
  private db(): Promise<V2Client> {
    return this.clientP;
  }
  private async rpc<T>(fn: string, args: Record<string, unknown>, vi: string): Promise<T> {
    const sb = await this.db();
    const { data, error } = await sb.rpc(fn, args);
    if (error) fail(error, vi);
    return data as T;
  }
  /** RPC của một tệp SQL mới: CSDL chưa chạy tệp đó thì báo rõ. */
  private async rpcNew<T>(need: string, fn: string, args: Record<string, unknown>, vi: string): Promise<T> {
    const sb = await this.db();
    const { data, error } = await sb.rpc(fn, args);
    if (error && ['PGRST202', '42883'].includes(error.code ?? '')) throw new Error(need);
    if (error) fail(error, vi);
    return data as T;
  }
  private rpc39<T>(fn: string, args: Record<string, unknown>, vi: string): Promise<T> {
    return this.rpcNew<T>(NEED_SQL39, fn, args, vi);
  }
  private rpc42<T>(fn: string, args: Record<string, unknown>, vi: string): Promise<T> {
    return this.rpcNew<T>(NEED_SQL42, fn, args, vi);
  }
  private async admin<T>(body: Record<string, unknown>, vi: string): Promise<T> {
    const sb = await this.db();
    const { data, error } = await sb.functions.invoke('school-admin', { body });
    if (error) {
      // FunctionsHttpError: thông báo tiếng Việt nằm trong body { error }.
      const ctx = (error as { context?: Response }).context;
      let msg = '';
      try { msg = ctx ? String(((await ctx.json()) as { error?: string }).error ?? '') : ''; } catch { /* bỏ qua */ }
      throw new Error(msg || vi);
    }
    return data as T;
  }

  /* ---------- mã liên kết ---------- */
  async createGuardianCodes(classId: string, studentIds?: string[]): Promise<GuardianCode[]> {
    const rows = await this.rpc<Row[]>('create_guardian_codes', { p_class: classId, p_students: studentIds?.length ? studentIds : null }, 'Chưa tạo được mã liên kết');
    return (rows ?? []).map(fromCode);
  }
  async listGuardianCodes(classId: string): Promise<GuardianCode[]> {
    const rows = await this.rpc<Row[]>('list_guardian_codes', { p_class: classId }, 'Chưa tải được mã liên kết');
    return (rows ?? []).map(fromCode);
  }
  async revokeGuardianCode(code: string): Promise<void> {
    await this.rpc('revoke_guardian_code', { p_code: normalizeCode(code) }, 'Chưa thu hồi được mã');
  }
  async listGuardianLinks(classId: string): Promise<GuardianLinkInfo[]> {
    const rows = await this.rpc<Row[]>('list_guardian_links', { p_class: classId }, 'Chưa tải được danh sách phụ huynh');
    return (rows ?? []).map((r) => ({
      parentId: String(r.parent_id),
      parentName: String(r.parent_name ?? 'Phụ huynh'),
      ...(r.parent_login ? { parentLogin: String(r.parent_login) } : {}),
      studentId: String(r.student_id),
      studentName: String(r.student_name ?? ''),
      ...(r.relation ? { relation: String(r.relation) } : {}),
      createdAt: String(r.created_at),
    }));
  }
  async revokeGuardianLink(parentId: string, studentId: string): Promise<void> {
    await this.rpc('revoke_guardian_link', { p_parent: parentId, p_student: studentId }, 'Chưa gỡ được liên kết');
  }
  async registerParent(input: ParentRegisterInput): Promise<Profile> {
    const login = normalizeParentLogin(input.login);
    if (!login.ok) throw new Error(login.reason);
    await this.admin({ action: 'register-parent', login: login.username, password: input.password, name: input.name, code: normalizeCode(input.code), relation: input.relation }, 'Chưa tạo được tài khoản');
    const domain = readEnv('VITE_STUDENT_EMAIL_DOMAIN') ?? 'openlms.edu';
    return this.ds.signIn(parentLoginEmail(login.username, domain), input.password);
  }
  async redeemGuardianCode(code: string): Promise<RedeemResult> {
    const r = await this.rpc<Row>('redeem_guardian_code', { p_code: normalizeCode(code), p_relation: null }, 'Chưa liên kết được');
    return { child: fromProfile((r.child ?? {}) as Row), alreadyLinked: !!r.already_linked };
  }
  async getParentDigest(childId: string, weekStart?: string): Promise<ParentDigest> {
    return digestFromDataSource(this.ds, childId, weekStart, new Date());
  }

  /* ---------- báo cáo ---------- */
  async getSchoolOverview(range: ReportRange = {}): Promise<SchoolOverview> {
    const now = new Date();
    const from = range.from ?? vnWeekStart(now);
    const to = range.to ?? now.toISOString();
    const r = await this.rpc<Row>('school_report', { p_from: from, p_to: to }, 'Chưa tải được báo cáo');
    const settings = this.settingsOf(r.settings as Row | undefined);
    const rows: ClassReportRow[] = ((r.classes ?? []) as Row[]).map((c) => {
      const answered = num(c.answered);
      return {
        classId: String(c.id),
        name: String(c.name),
        grade: num(c.grade) as Grade,
        ...(c.teacher_id ? { teacherId: String(c.teacher_id) } : {}),
        ...(c.teacher_name ? { teacherName: String(c.teacher_name) } : {}),
        students: num(c.students),
        activeStudents: num(c.active),
        lessonsCompleted: num(c.lessons_completed),
        answered,
        correctRate: answered ? num(c.correct) / answered : null,
        avgMastery: numOrNull(c.avg_p),
        studentsWithGaps: num(c.gap_students),
        attendanceRate: num(c.att_total) ? num(c.att_present) / num(c.att_total) : null,
        tt27Final: num(c.tt27_final),
        worksApproved: num(c.works_approved),
      };
    });
    const overview = buildSchoolOverview({
      now,
      range: { from, to },
      schoolYear: settings.schoolYear,
      termId: settings.termId,
      rows,
      classes: [],
      masteries: {},
      teachers: num(r.teachers),
      ai: { gradedInRange: num((r.ai as Row | undefined)?.range), usedToday: num((r.ai as Row | undefined)?.today), dailyQuota: settings.aiDailyQuota },
      attendance: { present: num((r.attendance as Row | undefined)?.present), total: num((r.attendance as Row | undefined)?.total) },
    });
    overview.mastery = ((r.mastery ?? []) as Row[]).map((m) => ({
      grade: num(m.grade) as Grade,
      subject: String(m.subject) as SubjectId,
      students: num(m.students),
      avgMastery: numOrNull(m.avg_p),
      secureRate: num(m.cells) ? num(m.secure) / num(m.cells) : null,
    }));
    return overview;
  }

  async getGradeHeatmap(grade: Grade, subject: SubjectId = 'toan'): Promise<GradeHeatmap> {
    const r = await this.rpc<Row>('grade_skill_report', { p_grade: grade, p_subject: subject }, 'Chưa tải được bản đồ khối');
    const classes = ((r.classes ?? []) as Row[]).map((c) => ({ classId: String(c.id), name: String(c.name), students: num(c.students) }));
    const cells: GradeHeatmap['cells'] = Object.fromEntries(classes.map((c) => [c.classId, {}]));
    const total: GradeHeatmap['total'] = {};
    const codes = new Set<string>();
    const LV: MasteryLevel[] = ['chua-hoc', 'dang-hoc', 'can-on', 'vung'];
    for (const x of (r.cells ?? []) as Row[]) {
      const code = String(x.skill_code);
      const counts = Object.fromEntries(LV.map((l) => [l, num((x.counts as Row | undefined)?.[l])])) as Record<MasteryLevel, number>;
      const cell: GradeHeatmapCell = { n: num(x.n), avgP: num(x.avg_p), counts };
      (cells[String(x.class_id)] ??= {})[code] = cell;
      codes.add(code);
      const t = (total[code] ??= { n: 0, avgP: 0, counts: Object.fromEntries(LV.map((l) => [l, 0])) as Record<MasteryLevel, number> });
      t.avgP = (t.avgP * t.n + cell.avgP * cell.n) / Math.max(1, t.n + cell.n);
      t.n += cell.n;
      for (const l of LV) t.counts[l] += counts[l];
    }
    const skills = [...codes]
      .filter((c) => SKILL_BY_CODE[c])
      .sort((a, b) => SKILL_BY_CODE[a].grade - SKILL_BY_CODE[b].grade || a.localeCompare(b))
      .map((c) => ({ code: c, short: SKILL_BY_CODE[c].short, topic: SKILL_BY_CODE[c].topic }));
    return { grade, subject, classes, skills, cells, total };
  }

  /* ---------- quản trị ---------- */
  private settingsOf(r: Row | undefined | null): SchoolSettings {
    const d = (r ?? {}) as Row;
    const now = new Date();
    const y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
    return {
      schoolName: String(d.schoolName ?? ''),
      schoolYear: String(d.schoolYear ?? `${y}-${y + 1}`),
      termId: (d.termId ?? 'GK1') as SchoolSettings['termId'],
      aiDailyQuota: num(d.aiDailyQuota ?? 200),
      ...(['subjects', 'terms', 'aiLimits'] as const).reduce<Partial<SchoolSettings>>((o, k) => { const v = d[k]; return v && typeof v === 'object' && !Array.isArray(v) ? { ...o, [k]: v } : o; }, {}),
    };
  }
  async getSchoolSettings(): Promise<SchoolSettings> {
    const sb = await this.db();
    const { data, error } = await sb.from('school_settings').select('data').maybeSingle();
    if (error) fail(error, 'Chưa tải được cài đặt trường');
    return this.settingsOf((data as Row | null)?.data as Row | undefined);
  }
  async saveSchoolSettings(s: SchoolSettings): Promise<SchoolSettings> {
    const r = await this.rpc<Row>('admin_save_settings', { p_data: s }, 'Chưa lưu được cài đặt');
    const out = this.settingsOf(r);
    // CSDL chưa chạy SQL 19: hàm cũ bỏ qua phần môn học → báo rõ thay vì im lặng.
    if (s.subjects && Object.keys(s.subjects).some((k) => !isExtraSubject(k)) && !out.subjects) throw new Error('Đã lưu cài đặt chung, nhưng phần môn học cần chạy tệp SQL 19 trên Supabase trước.');
    // Chưa chạy SQL 52: hàm cũ bỏ qua học kì, hạn mức AI, môn mới.
    const lost = [s.terms && Object.keys(s.terms).length && !out.terms ? 'ngày học kì' : '', s.aiLimits && Object.keys(s.aiLimits).length && !out.aiLimits ? 'hạn mức AI' : '', Object.keys(s.subjects ?? {}).some((k) => isExtraSubject(k) && !out.subjects?.[k]) ? 'môn mới' : ''].filter(Boolean);
    if (lost.length) throw new Error(`Chưa lưu được ${lost.join(', ')}. ${NEED_SQL52}`);
    return out;
  }
  async listSchoolUsers(filter: { role?: Role; classId?: string } = {}): Promise<SchoolUser[]> {
    const rows = await this.rpc<Row[]>('admin_list_users', { p_role: filter.role ?? null, p_class: filter.classId ?? null }, 'Chưa tải được danh sách tài khoản');
    return (rows ?? []).map(fromUser);
  }
  async saveClass(input: SaveClassInput): Promise<{ id: string; name: string; grade: Grade; teacherId?: string }> {
    const r = await this.rpc<Row>('admin_save_class', { p_class: { id: input.id || null, name: input.name, grade: input.grade, teacher_id: input.teacherId || null, ...(input.coTeacherIds ? { co_teacher_ids: input.coTeacherIds } : {}) } }, 'Chưa lưu được lớp');
    // Hàm cũ (chưa chạy SQL 42) bỏ qua danh sách giáo viên cùng dạy.
    if (input.coTeacherIds && !('removed_teachers' in r)) throw new Error('Đã lưu tên lớp, khối và chủ nhiệm. Danh sách giáo viên cùng dạy cần chạy tệp SQL 42 trên Supabase trước.');
    return { id: String(r.id), name: String(r.name), grade: num(r.grade) as Grade, ...(r.teacher_id ? { teacherId: String(r.teacher_id) } : {}) };
  }
  async createTeacher(input: CreateTeacherInput): Promise<AccountSlip> {
    return this.admin<AccountSlip>({ action: 'create-teacher', ...input }, 'Chưa tạo được tài khoản giáo viên');
  }
  async bulkCreateStudents(classId: string, names: string[]): Promise<AccountSlip[]> {
    const r = await this.admin<{ slips: AccountSlip[] }>({ action: 'create-students', classId, names }, 'Chưa tạo được tài khoản học sinh');
    return r.slips ?? [];
  }
  async resetPassword(userId: string): Promise<AccountSlip> {
    return this.admin<AccountSlip>({ action: 'reset-password', userId }, 'Chưa cấp lại được mật khẩu');
  }

  /* ---------- sửa, chuyển lớp, khoá (SQL 42) ---------- */
  async saveUser(input: SaveUserInput): Promise<SchoolUser> {
    return fromUser(await this.rpc42<Row>('admin_save_user', {
      p_user: { id: input.id, ...(input.name !== undefined ? { name: input.name } : {}), ...(input.classId !== undefined ? { class_id: input.classId } : {}) },
    }, 'Chưa lưu được tài khoản'));
  }
  async renameStudent(studentId: string, name: string): Promise<SchoolUser> {
    return fromUser(await this.rpcNew<Row>(NEED_SQL43, 'rename_student', { p_student: studentId, p_name: name }, 'Chưa sửa được tên'));
  }
  async moveStudents(studentIds: string[], classId: string | null): Promise<number> {
    return num(await this.rpc42<number>('admin_move_students', { p_students: studentIds, p_class: classId }, 'Chưa chuyển được lớp'));
  }
  async setLock(i: LockInput): Promise<SchoolUser> {
    return fromUser(await this.rpc42<Row>('admin_set_lock', { p_user: i.userId, p_locked: i.locked, p_reason: i.reason ?? '', p_leave: !!i.leave }, i.locked ? 'Chưa khoá được tài khoản' : 'Chưa mở khoá được tài khoản'));
  }

  /* ---------- xoá khỏi lớp, đưa trở lại (SQL 49) ---------- */
  async removeFromClass(classId: string, studentIds: string[]): Promise<number> {
    return num(await this.rpcNew<number>(NEED_SQL49, 'class_remove_students', { p_class: classId, p_students: studentIds }, 'Chưa xoá được học sinh'));
  }
  async listRemovedStudents(classId: string): Promise<RemovedStudent[]> {
    return ((await this.rpcNew<Row[]>(NEED_SQL49, 'class_removed_students', { p_class: classId }, 'Chưa tải được danh sách đã xoá')) ?? []).map((r) => ({
      id: String(r.id), name: String(r.name ?? ''), removedAt: String(r.removed_at),
      ...(r.username ? { username: String(r.username) } : {}), ...(r.by_name ? { byName: String(r.by_name) } : {}),
    }));
  }
  async restoreToClass(classId: string, studentIds: string[]): Promise<{ id: string; teamId?: string }[]> {
    return ((await this.rpcNew<Row[]>(NEED_SQL49, 'class_restore_students', { p_class: classId, p_students: studentIds }, 'Chưa đưa em trở lại lớp được')) ?? []).map((r) => ({
      id: String(r.id), ...(r.team_id ? { teamId: String(r.team_id) } : {}),
    }));
  }

  /* ---------- sơ đồ chỗ ngồi (SQL 50) ---------- */
  async getClassSeats(classId: string): Promise<ClassSeats | null> {
    return readClassSeats(await this.rpcNew<unknown>(NEED_SQL50, 'seat_plan_get', { p_class: classId }, 'Chưa tải được sơ đồ lớp'));
  }
  async saveClassSeats(classId: string, doc: ClassSeats): Promise<ClassSeats> {
    const saved = readClassSeats(await this.rpcNew<unknown>(NEED_SQL50, 'seat_plan_save', { p_class: classId, p_doc: { plans: doc.plans, active: doc.active } }, 'Chưa lưu được sơ đồ lớp'));
    if (!saved) throw new Error('Chưa lưu được sơ đồ lớp.');
    return saved;
  }

  /* ---------- thẻ QR đăng nhập (SQL 42 + Edge Function school-admin) ---------- */
  async issueLoginCards(studentIds: string[]): Promise<LoginCard[]> {
    return ((await this.rpc42<Row[]>('login_cards_issue', { p_students: studentIds }, 'Chưa làm được thẻ')) ?? []).map((r) => ({
      userId: String(r.user_id), name: String(r.name ?? ''), token: String(r.token),
      ...(r.username ? { username: String(r.username) } : {}), ...(r.class_name ? { className: String(r.class_name) } : {}),
    }));
  }
  async revokeLoginCards(studentIds: string[]): Promise<void> {
    await this.rpc42('login_cards_revoke', { p_students: studentIds }, 'Chưa huỷ được thẻ');
  }
  async listLoginCards(classId: string): Promise<LoginCardInfo[]> {
    return ((await this.rpc42<Row[]>('login_cards_list', { p_class: classId }, 'Chưa tải được thẻ của lớp')) ?? []).map((r) => ({
      userId: String(r.user_id), issuedAt: String(r.issued_at), ...(r.last_used_at ? { lastUsedAt: String(r.last_used_at) } : {}),
    }));
  }
  async signInWithCard(token: string): Promise<Profile> {
    const r = await this.admin<{ tokenHash?: string }>({ action: 'card-login', token }, 'Chưa vào được bằng thẻ. Em thử lại nhé.');
    if (!r?.tokenHash) throw new Error('Chưa vào được bằng thẻ. Em thử lại nhé.');
    const sb = await this.db();
    const { error } = await sb.auth.verifyOtp({ token_hash: r.tokenHash, type: 'magiclink' });
    if (error) throw new Error(error.status === 429 ? 'Nhiều bạn đang vào cùng lúc. Em đợi một phút rồi quét lại nhé.' : 'Chưa vào được bằng thẻ. Em quét lại nhé.');
    const me = await this.ds.getCurrentUser();
    if (!me) throw new Error('Chưa vào được bằng thẻ. Em thử lại nhé.');
    return me;
  }

  /* ---------- tự đăng kí, chờ duyệt (SQL 39) ---------- */
  async signUp(input: SignupInput): Promise<Profile> {
    const login = normalizeParentLogin(input.login);
    if (!login.ok) throw new Error(login.reason.replace('Bố mẹ nhập', 'Nhập'));
    await this.admin({ action: 'sign-up', wantRole: input.wantRole, name: input.name, login: login.username, password: input.password, note: input.note ?? '' }, 'Chưa đăng kí được. Thử lại sau nhé.');
    const domain = readEnv('VITE_STUDENT_EMAIL_DOMAIN') ?? 'openlms.edu';
    return this.ds.signIn(parentLoginEmail(login.username, domain), input.password);
  }
  async listSignups(status: SignupStatus): Promise<SignupRequest[]> {
    return ((await this.rpc39<Row[]>('signup_list', { p_status: status }, 'Chưa tải được danh sách đăng kí')) ?? []).map(fromSignup);
  }
  async countSignups(): Promise<number> {
    return num(await this.rpc39<number>('signup_pending_count', {}, 'Chưa đếm được tài khoản chờ duyệt'));
  }
  async decideSignup(d: SignupDecision): Promise<SignupRequest> {
    return fromSignup(await this.rpc39<Row>('signup_decide', {
      p_user: d.userId, p_ok: d.ok, p_role: d.role ?? null, p_class: d.classId ?? null, p_student: d.studentId ?? null, p_name: d.name ?? null, p_reason: d.reason ?? null,
    }, d.ok ? 'Chưa duyệt được' : 'Chưa từ chối được'));
  }

  /* ---------- sao lưu (SQL 39) ---------- */
  async backupTables(): Promise<BackupTable[]> {
    return ((await this.rpc39<Row[]>('backup_tables', {}, 'Chưa đọc được danh sách bảng')) ?? []).map((r) => ({ name: String(r.name), rows: num(r.rows) }));
  }
  async backupRows(table: string, offset: number, limit: number): Promise<unknown[]> {
    return (await this.rpc39<unknown[]>('backup_rows', { p_table: table, p_offset: offset, p_limit: limit }, `Chưa đọc được bảng ${table}`)) ?? [];
  }
}
