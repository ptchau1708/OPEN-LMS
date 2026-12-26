/** Trang quản trị — bản dùng thử (khóa `site`). Kho nội dung đọc, ghi thẳng vào kho của từng phần; hai app ở hai origin nên không chung dữ liệu. */
import {
  CONTENT_KIND_BY_ID, siteUrlOk,
  type AdminAction, type AdminErrorRow, type AdminLogRow, type AdminOverview, type ClassInfo, type ContentImpact, type ContentKind, type ContentPage, type ContentPatch, type ContentQuery,
  type ContentRow, type DataSource, type Profile, type Site, type SiteKey, type SiteSource,
} from '@openedu/contracts';
import { createDefaultStorage, readJson, writeJson, type KVStorage } from '../storage';
import { foldVietnamese } from '../text';

type Row = Record<string, unknown> & { id: string };
interface Log { id: number; at: string; byName: string; action: AdminAction; kind: string; target: string; title: string; before?: unknown; after?: unknown; gone?: Row[]; undoneAt?: string }
interface Store { site: Site; log: Log[]; next: number }
interface DemoKv { schoolKv(): Promise<{ storage: KVStorage; now: () => Date; changed: () => void }> }
type Need = 'pack' | 'doc' | 'exam' | 'onthi' | 'pages' | 'discuss' | 'drop';

const KEY = 'site';
/** Loại nào nằm ở khóa nào; `map` = lưu theo { mã: mục }, `in` = nằm trong một mảng của đối tượng. */
const WHERE: Partial<Record<ContentKind, { key: string; map?: boolean; in?: string; owner: string; at: string; need?: Need }>> = {
  'bai-giang': { key: 'lessons', map: true, owner: 'ownerId', at: 'updatedAt' },
  'cau-hoi': { key: 'items', map: true, owner: 'ownerId', at: 'updatedAt' },
  goi: { key: 'qpack.packs', owner: 'createdBy', at: 'updatedAt', need: 'pack' },
  'bai-doc': { key: 'dochieu.passages', owner: 'createdBy', at: 'updatedAt', need: 'doc' },
  'on-thi': { key: 'onthi.sets', owner: 'createdBy', at: 'updatedAt', need: 'onthi' },
  de: { key: 'exam.exams', owner: 'createdBy', at: 'createdAt', need: 'exam' },
  'tieu-chi': { key: 'rubrics', owner: 'ownerId', at: 'updatedAt' },
  'bai-giao': { key: 'assignments', owner: 'createdBy', at: 'createdAt' },
  'bai-viet': { key: 'workTasks', owner: 'createdBy', at: 'createdAt' },
  'trang-hoc': { key: 'pages', in: 'pages', owner: 'createdBy', at: 'createdAt', need: 'pages' },
  'thao-luan': { key: 'discuss', in: 'discussions', owner: 'createdBy', at: 'updatedAt', need: 'discuss' },
  'hop-nop': { key: 'nopbai', in: 'boxes', owner: 'createdBy', at: 'createdAt', need: 'drop' },
};
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const short = (v: unknown): unknown => (typeof v === 'string' ? (v.length > 160 ? `${v.slice(0, 160)}…` : v) : Array.isArray(v) ? `${v.length} mục` : v && typeof v === 'object' ? '…' : v ?? null);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class DemoSiteSource implements SiteSource {
  constructor(private ds: DataSource) {}

  /** App học sinh bọc DataSource bằng lớp ngoại tuyến (không có schoolKv) → dùng thẳng localStorage. */
  private async kv(): Promise<{ s: KVStorage; now: string; changed: () => void }> {
    const d = this.ds as unknown as Partial<DemoKv>;
    if (typeof d.schoolKv !== 'function') return { s: createDefaultStorage(), now: new Date().toISOString(), changed: () => undefined };
    const k = await d.schoolKv();
    return { s: k.storage, now: k.now().toISOString(), changed: k.changed };
  }
  private load(s: KVStorage): Store { return readJson<Store>(s, KEY, { site: {}, log: [], next: 1 }); }
  private async admin(): Promise<{ s: KVStorage; now: string; me: Profile; st: Store; changed: () => void }> {
    const me = await this.ds.getCurrentUser();
    if (me?.role !== 'admin') throw new Error('Chỉ quản trị trường mới làm được việc này.');
    const k = await this.kv();
    return { ...k, me, st: this.load(k.s) };
  }
  private note(st: Store, me: Profile, now: string, l: Pick<Log, 'action' | 'kind' | 'target' | 'title'> & Partial<Log>): void {
    st.log.unshift({ ...l, id: st.next++, at: now, byName: me.name });
    st.log = st.log.slice(0, 300);
  }

  async get(): Promise<Site> { return this.load((await this.kv()).s).site; }

  async save<K extends SiteKey>(key: K, value: Site[K] | null): Promise<void> {
    const { s, now, me, st } = await this.admin();
    const urls = JSON.stringify(value ?? {}).matchAll(/"url":"((?:[^"\\]|\\.)*)"/g);
    for (const [, u] of urls) if (!siteUrlOk(JSON.parse(`"${u}"`) as string)) throw new Error('Địa chỉ phải bắt đầu bằng https:// (hoặc / nếu là trang trong app).');
    const before = st.site[key] ?? null;
    if (same(before, value)) return;
    if (value === null) delete st.site[key]; else st.site[key] = value;
    this.note(st, me, now, { action: 'cai-dat', kind: key, target: key, title: '', before, after: value });
    writeJson(s, KEY, st);
  }

  /* ---- kho nội dung ---- */
  private async rows(s: KVStorage, kind: ContentKind): Promise<Row[]> {
    const w = WHERE[kind];
    if (!w) return [];
    // Phần nào chưa mở lần nào thì chưa có dữ liệu mẫu: mở nhẹ một lần.
    const wake: Record<Need, () => Promise<unknown>> = {
      pack: async () => (await import('../qpack')).getQPackService(this.ds).list(), doc: async () => (await import('../dochieu')).getDocHieuService(this.ds).list(),
      exam: async () => (await import('../exam')).getExamService(this.ds).listExams(), onthi: async () => (await import('../onthi')).getOnThiService(this.ds).listSets(),
      pages: async () => (await (await import('../pages/source')).getPagesSource(this.ds)).listClassPages(''), discuss: async () => (await (await import('../discuss/source')).getDiscussSource(this.ds)).listDiscussions(''),
      drop: async () => (await (await import('../nopbai/source')).getDropSource(this.ds)).list(null, false),
    };
    if (w.need && s.get(w.key) === null) await wake[w.need]().catch(() => undefined);
    if (w.map) return Object.values(readJson<Record<string, Row>>(s, w.key, {}));
    if (w.in) return (readJson<Record<string, unknown>>(s, w.key, {})[w.in] as Row[] | undefined) ?? [];
    return readJson<Row[]>(s, w.key, []);
  }
  private put(s: KVStorage, kind: ContentKind, rows: Row[]): void {
    const w = WHERE[kind]!;
    if (w.map) writeJson(s, w.key, Object.fromEntries(rows.map((r) => [r.id, r])));
    else if (w.in) writeJson(s, w.key, { ...readJson<Record<string, unknown>>(s, w.key, {}), [w.in]: rows });
    else writeJson(s, w.key, rows);
  }
  private title(kind: ContentKind, r: Row): string { return String((kind === 'cau-hoi' ? (r.prompt as { text?: string } | undefined)?.text : r.title) ?? ''); }

  async content(q: ContentQuery): Promise<ContentPage> {
    const { s } = await this.admin();
    const w = WHERE[q.kind];
    if (!w) return { total: 0, rows: [] };
    const people = new Map(readJson<Profile[]>(s, 'users', []).map((u) => [u.id, u.name]));
    const classes = new Map(readJson<ClassInfo[]>(s, 'classes', []).map((c) => [c.id, c]));
    const words = foldVietnamese(q.q ?? '').split(/\s+/).filter(Boolean);
    const all = (await this.rows(s, q.kind)).map((r): ContentRow => {
      const cls = classes.get(String(r.classId ?? ''));
      const owner = (r[w.owner] as string | undefined) ?? null;
      return {
        id: r.id, title: this.title(q.kind, r), owner, ownerName: (owner && people.get(owner)) || null, classId: cls?.id ?? null, className: cls?.name ?? null,
        grade: Number(r.grade ?? cls?.grade ?? 0) || null, subject: (r.subject as string | undefined) ?? null, at: String(r[w.at] ?? r.createdAt ?? '') || null,
        fields: Object.fromEntries(CONTENT_KIND_BY_ID[q.kind].fields.map((f) => [f.id, r[camel(f.id)] ?? null])),
      };
    }).filter((r) => (!q.owner || (q.owner === '-' ? !r.owner : r.owner === q.owner)) && (!q.classId || r.classId === q.classId) && (!q.grade || r.grade === q.grade)
      && (r.id === q.q?.trim() || words.every((x) => foldVietnamese(`${r.title} ${r.ownerName ?? ''} ${r.className ?? ''}`).includes(x))))
      .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '') || a.id.localeCompare(b.id));
    const from = q.offset ?? 0;
    return { total: all.length, rows: all.slice(from, from + (q.limit ?? 30)) };
  }

  async saveContent(kind: ContentKind, ids: string[], patch: ContentPatch): Promise<number> {
    const { s, now, me, st, changed } = await this.admin();
    const w = WHERE[kind];
    if (typeof patch.title === 'string' && !patch.title.trim()) throw new Error('Có ô chưa đúng: để trống, dài quá, số ngoài khoảng cho phép, hoặc hạn trước giờ mở.');
    const set = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k === 'owner' ? w!.owner : camel(k), typeof v === 'string' && k === 'title' ? v.trim() : v === null ? undefined : v]));
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    const rows = (await this.rows(s, kind)).map((r) => {
      if (!ids.includes(r.id)) return r;
      before[r.id] = Object.fromEntries(Object.keys(set).map((k) => [k, r[k] ?? null]));
      const next = { ...r, ...set };
      after[r.id] = Object.fromEntries(Object.keys(set).map((k) => [k, next[k] ?? null]));
      return next;
    });
    const n = Object.keys(before).length;
    if (!n) throw new Error('Không tìm thấy mục này. Có thể ai đó vừa xoá.');
    this.put(s, kind, rows);
    if (!same(before, after)) {
      const first = this.title(kind, rows.find((r) => ids.includes(r.id))!);
      this.note(st, me, now, { action: 'sua', kind, target: ids[0]!, title: first + (n > 1 ? ` và ${n - 1} mục khác` : ''), before, after });
      writeJson(s, KEY, st);
    }
    changed();
    return n;
  }

  async impact(kind: ContentKind, ids: string[]): Promise<ContentImpact> {
    const { s } = await this.admin();
    const parts: ContentImpact['parts'] = [];
    const count = (table: string, n: number) => { if (n) parts.push({ table, rows: n }); };
    let blocked: string | undefined;
    if (kind === 'bai-giang') count('lesson_progress', Object.values(readJson<Record<string, { lessonId?: string }>>(s, 'progress', {})).filter((p) => ids.includes(p.lessonId ?? '')).length);
    if (kind === 'thao-luan') count('discussion_posts', (readJson<{ posts?: { discussionId: string }[] }>(s, 'discuss', {}).posts ?? []).filter((p) => ids.includes(p.discussionId)).length);
    if (kind === 'hop-nop') {
      const n = (readJson<{ items?: { boxId: string }[] }>(s, 'nopbai', {}).items ?? []).filter((i) => ids.includes(i.boxId)).length;
      if (n) blocked = `Hộp còn ${n} bài học sinh đã nộp trên Google Drive. Thầy/cô cất hộp đi, hoặc mở hộp và xoá bài trước.`;
    }
    if (kind === 'tieu-chi') {
      const n = readJson<{ rubricId?: string }[]>(s, 'workTasks', []).filter((t) => ids.includes(t.rubricId ?? '')).length;
      if (n) blocked = `Đang dùng để chấm ${n} bài viết nên không xoá được.`;
    }
    return { total: ids.length + parts.reduce((t, p) => t + p.rows, 0), parts, ...(blocked ? { blocked } : {}) };
  }

  async removeContent(kind: ContentKind, ids: string[]): Promise<number> {
    const { s, now, me, st, changed } = await this.admin();
    const { blocked, total } = await this.impact(kind, ids);
    if (blocked) throw new Error(blocked);
    const rows = await this.rows(s, kind);
    const gone = rows.filter((r) => ids.includes(r.id));
    if (!gone.length) throw new Error('Không tìm thấy mục này. Có thể ai đó vừa xoá.');
    this.put(s, kind, rows.filter((r) => !ids.includes(r.id)));
    this.note(st, me, now, { action: 'xoa', kind, target: gone[0]!.id, title: this.title(kind, gone[0]!) + (gone.length > 1 ? ` và ${gone.length - 1} mục khác` : ''), gone, after: total });
    writeJson(s, KEY, st);
    changed();
    return gone.length;
  }

  /* ---- nhật ký ---- */
  private canUndo(l: Log): boolean { return !l.undoneAt && (l.action === 'cai-dat' || l.action === 'vai-tro' || l.action === 'sua' || (l.action === 'xoa' && !!l.gone)); }
  async log(f: { trash?: boolean; before?: number; limit?: number }): Promise<AdminLogRow[]> {
    const { st } = await this.admin();
    return st.log.filter((l) => (!f.before || l.id < f.before) && (!f.trash || (l.gone && !l.undoneAt))).slice(0, f.limit ?? 40).map((l) => {
      let b = l.before as Record<string, unknown> | null | undefined;
      let a = l.after as Record<string, unknown> | null | undefined;
      if (l.action === 'sua' || l.action === 'vai-tro') { const k = Object.keys(b ?? {})[0] ?? ''; b = b?.[k] as typeof b; a = a?.[k] as typeof a; }
      const flat = [b, a].some((x) => x && typeof x === 'object' && !Array.isArray(x)) && ![b, a].some(Array.isArray);
      const keys = l.action === 'xoa' || l.action === 'hoan-tac' ? [] : flat ? [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])] : [''];
      return {
        id: l.id, at: l.at, byName: l.byName, action: l.action, kind: l.kind, target: l.target, title: l.title, canUndo: this.canUndo(l), undoneAt: l.undoneAt ?? null,
        changes: keys.map((k) => ({ field: k, from: short(k ? b?.[k] : b), to: short(k ? a?.[k] : a) })).filter((c) => !same(c.from, c.to)),
        ...(l.gone ? { rows: Number(l.after) || l.gone.length } : {}),
      };
    });
  }

  async undo(id: number): Promise<string> {
    const { s, now, me, st, changed } = await this.admin();
    const l = st.log.find((x) => x.id === id);
    if (!l || !this.canUndo(l)) throw new Error('Việc này không hoàn tác được nữa.');
    let said = 'Đã trả phần này về như trước.';
    if (l.action === 'cai-dat') {
      if (l.before == null) delete st.site[l.kind as SiteKey]; else (st.site as Record<string, unknown>)[l.kind] = l.before;
    } else if (l.action === 'vai-tro') {
      this.role(s, l.target, (l.before as Record<string, { role: 'teacher' | 'admin' }>)[l.target]!.role);
      said = 'Đã trả lại vai trò cũ.';
    } else {
      const kind = l.kind as ContentKind;
      const rows = await this.rows(s, kind);
      if (l.action === 'xoa') {
        this.put(s, kind, [...rows, ...l.gone!]);
        said = `Đã khôi phục ${l.gone!.length} mục.`;
      } else {
        const b = l.before as Record<string, Record<string, unknown>>;
        const a = l.after as typeof b;
        for (const r of rows) if (b[r.id] && Object.keys(b[r.id]!).some((k) => !same(r[k], a[r.id]![k]))) throw new Error('Mục này đã được sửa tiếp sau đó nên không hoàn tác được. Thầy/cô mở mục để sửa tay.');
        this.put(s, kind, rows.map((r) => (b[r.id] ? { ...r, ...Object.fromEntries(Object.entries(b[r.id]!).map(([k, v]) => [k, v ?? undefined])) } : r)));
        said = `Đã trả ${Object.keys(b).length} mục về như trước.`;
      }
    }
    l.undoneAt = now;
    delete l.gone;
    this.note(st, me, now, { action: 'hoan-tac', kind: l.kind, target: l.target, title: l.title });
    writeJson(s, KEY, st);
    changed();
    return said;
  }

  async purge(ids: number[]): Promise<number> {
    const { s, st } = await this.admin();
    let n = 0;
    for (const l of st.log) if (ids.includes(l.id) && l.gone) { delete l.gone; n++; }
    writeJson(s, KEY, st);
    return n;
  }

  async overview(): Promise<AdminOverview> {
    const { s, st } = await this.admin();
    const users = readJson<Profile[]>(s, 'users', []);
    const classes = readJson<ClassInfo[]>(s, 'classes', []);
    const counts: AdminOverview['counts'] = { 'hoc-sinh': 0, 'giao-vien': 0, 'phu-huynh': 0, lop: classes.length };
    for (const u of users) counts[u.role === 'student' ? 'hoc-sinh' : u.role === 'parent' ? 'phu-huynh' : 'giao-vien']! += 1;
    for (const k of Object.keys(CONTENT_KIND_BY_ID) as ContentKind[]) counts[k] = (await this.rows(s, k)).length;
    const posts = readJson<{ posts?: { reports?: unknown[] }[] }>(s, 'discuss', {}).posts ?? [];
    return {
      counts, trash: st.log.filter((l) => l.gone).length,
      todo: {
        signups: readJson<{ status?: string }[]>(s, 'signups', []).filter((x) => x.status === 'pending').length, reports: posts.filter((p) => p.reports?.length).length,
        errors: (await this.errors()).length, noTeacher: classes.filter((c) => !c.teacherId).length, noClass: users.filter((u) => u.role === 'student' && !u.classId).length,
      },
    };
  }

  async errors(): Promise<AdminErrorRow[]> {
    await this.admin();
    const { readClientErrors } = await import('../clientErrors');
    return readClientErrors().map((e, i) => ({ id: i + 1, at: e.at, app: e.app, message: e.message, url: e.url ?? null, who: null, version: null })).reverse();
  }
  async clearErrors(): Promise<void> {
    await this.admin();
    try { window.localStorage.removeItem('openedu:client-errors'); } catch { /* bỏ qua */ }
  }

  private role(s: KVStorage, id: string, role: 'teacher' | 'admin'): Profile {
    const users = readJson<Profile[]>(s, 'users', []);
    const u = users.find((x) => x.id === id);
    if (!u || (u.role !== 'teacher' && u.role !== 'admin')) throw new Error('Chỉ đổi được vai trò của tài khoản giáo viên.');
    writeJson(s, 'users', users.map((x) => (x.id === id ? { ...x, role } : x)));
    return u;
  }
  async setRole(userId: string, role: 'teacher' | 'admin'): Promise<void> {
    const { s, now, me, st, changed } = await this.admin();
    if (userId === me.id) throw new Error('Thầy/cô không tự đổi vai trò của mình. Nhờ một quản trị khác.');
    const u = this.role(s, userId, role);
    if (u.role === role) return;
    this.note(st, me, now, { action: 'vai-tro', kind: 'tai-khoan', target: userId, title: u.name, before: { [userId]: { role: u.role } }, after: { [userId]: { role } } });
    writeJson(s, KEY, st);
    changed();
  }
}
