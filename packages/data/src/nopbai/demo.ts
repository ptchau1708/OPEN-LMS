/** Hộp nộp bài — bản dùng thử (khóa `nopbai`). Mô phỏng đúng quyền và câu báo của SQL 46; "Google Drive" nằm ngay trên máy. */
import {
  dropBoxProblem, teachesClass,
  type ClassInfo, type DataSource, type DriveInfo, type DropBox, type DropBoxInput, type DropFile, type DropFind, type DropItem, type DropJob, type DropList, type DropSource, type MyDrops, type Profile,
} from '@openedu/contracts';
import { noteGone } from '../gone/demo';
import { demoNotify } from '../notify/demo';
import { tellDrop } from '../notify/tell';
import { DEMO_CLASSES, DEMO_GUARDIANS, DEMO_USERS } from '../seed/users';
import { createDefaultStorage, readJson, writeJson, type KVStorage } from '../storage';
import { blobToDataUrl } from '../workImage';
import { sendDrop } from './send';

interface SBox extends DropBoxInput { id: string; createdBy: string; createdAt: string }
interface SRound { id: string; boxId: string; no: number; name: string; studentIds: string[]; opensAt: string; closesAt: string | null }
interface SItem { id: string; boxId: string; roundId: string | null; classId: string; studentId: string; turn: number; note: string; sentAt: string | null; files: DropFile[] }
/** 22 giờ (giờ Việt Nam) ngày cuối tháng sắp tới, như v2_private.month_end_at ở máy chủ. */
const monthEnd = (now: number): string => {
  const vn = new Date(now + 7 * 3600_000);
  const at = (add: number) => Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth() + add + 1, 0, 15);
  return new Date(at(0) > now ? at(0) : at(1)).toISOString();
};
interface Store { v: 1; drive: { email: string; at: string; on: boolean }; boxes: SBox[]; rounds: SRound[]; items: SItem[] }
interface DemoKv { schoolKv(): Promise<{ storage: KVStorage; now: () => Date }> }

const KEY = 'nopbai';
const fileKey = (id: string) => `nopbai-tep:${id}`;
/** Tệp to không vừa bộ nhớ của trình duyệt: chỉ giữ tới khi tải lại trang. */
const big = new Map<string, Blob>();
const KEEP_BYTES = 200 * 1024;
const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}`;
const bare = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/đ/g, 'd');

const picture = (sky: string, sun: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" width="960" height="720"><rect width="320" height="240" fill="${sky}"/><circle cx="250" cy="55" r="28" fill="${sun}"/><path d="M0 180q80-50 160 0t160 0v60H0z" fill="#5bb974"/><path d="M70 180v-60l40-32 40 32v60z" fill="#f2efe6"/><path d="M62 124l48-40 48 40" fill="none" stroke="#c0563a" stroke-width="9"/><rect x="100" y="146" width="22" height="34" fill="#8a5a3b"/></svg>`)}`;

/** Một tiếng ngân nửa giây, để nghe thử được bài âm thanh mẫu. */
function sampleWav(): Blob {
  const rate = 8000;
  const n = rate / 2;
  const v = new DataView(new ArrayBuffer(44 + n));
  const put = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); put(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128 + Math.round(60 * (1 - i / n) * Math.sin((2 * Math.PI * 440 * i) / rate)));
  return new Blob([v.buffer], { type: 'audio/wav' });
}

function seed(now: Date): Store {
  const iso = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();
  const s: Store = { v: 1, drive: { email: 'kho.bainop@truong-demo.edu.vn', at: iso(-60 * 24 * 20), on: true }, boxes: [], rounds: [], items: [] };
  for (const c of DEMO_CLASSES.filter((x) => x.id === 'c-2a' || x.id === 'c-4a')) {
    const base = { classId: c.id, maxFiles: 5, resend: true, archived: false, createdBy: c.teacherId } as const;
    const tranh: SBox = { ...base, id: `hop-tranh-${c.id}`, title: 'Vẽ tranh ngôi nhà của em', note: 'Em vẽ xong thì chụp thẳng, đủ sáng, thấy hết trang giấy.', subject: 'mi-thuat', tags: ['Dự án'], kinds: ['anh', 'pdf'], createdAt: iso(-60 * 26) };
    const doc: SBox = { ...base, id: `hop-doc-${c.id}`, title: 'Đọc to bài tập đọc trong tuần', note: 'Em đọc to, rõ, rồi ghi âm nộp cho thầy/cô nhé.', subject: 'tieng-viet', tags: ['Tập đọc'], kinds: ['am-thanh'], createdAt: iso(-60 * 24 * 6) };
    s.boxes.push(tranh, doc);
    s.rounds.push(
      { id: `dot-tranh-${c.id}`, boxId: tranh.id, no: 1, name: '', studentIds: [], opensAt: iso(-60 * 26), closesAt: iso(60 * 24 * 3) },
      { id: `dot-doc-${c.id}`, boxId: doc.id, no: 1, name: 'Tuần 15', studentIds: [], opensAt: iso(-60 * 24 * 6), closesAt: iso(-60 * 24 * 2) },
    );
    c.studentIds.slice(1, 3).forEach((id, i) => {
      s.items.push({ id: `bai-tranh-${id}`, boxId: tranh.id, roundId: `dot-tranh-${c.id}`, classId: c.id, studentId: id, turn: 1, note: i ? '' : 'Em vẽ nhà của ông bà ạ.', sentAt: iso(-60 * (3 + i)),
        files: [{ id: `tep-tranh-${id}`, pos: 1, kind: 'anh', name: 'tranh.jpg', mime: 'image/svg+xml', size: 412_000, thumb: picture(i ? '#cfe8ff' : '#ffe6c7', i ? '#ffc93d' : '#ff8f5a') }] });
    });
    const d = c.studentIds[1];
    s.items.push({ id: `bai-doc-${d}`, boxId: doc.id, roundId: `dot-doc-${c.id}`, classId: c.id, studentId: d, turn: 1, note: '', sentAt: iso(-60 * 24 * 3),
      files: [{ id: `tep-doc-${d}`, pos: 1, kind: 'am-thanh', name: 'doc bai.wav', mime: 'audio/wav', size: 4044 }] });
  }
  return s;
}

export class DemoDropSource implements DropSource {
  /** `shared`: nhiều máy giả lập dùng chung một kho (kiểm thử). */
  constructor(private ds: DataSource, private shared?: { storage: KVStorage; now?: () => Date }) {}
  private async kv(): Promise<{ storage: KVStorage; now: () => Date }> {
    if (this.shared) return { storage: this.shared.storage, now: this.shared.now ?? (() => new Date()) };
    const d = this.ds as unknown as Partial<DemoKv>;
    return typeof d.schoolKv === 'function' ? d.schoolKv() : { storage: createDefaultStorage(), now: () => new Date() };
  }
  private async load() {
    const { storage, now } = await this.kv();
    let s = readJson<Store | null>(storage, KEY, null);
    if (!s || s.v !== 1) { s = seed(now()); writeJson(storage, KEY, s); }
    const st = s;
    return { s: st, storage, now: now().getTime(), save: () => writeJson(storage, KEY, st) };
  }
  private async me(): Promise<Profile> {
    const me = await this.ds.getCurrentUser();
    if (!me) throw new Error('Phiên đăng nhập đã hết. Đăng nhập lại nhé.');
    return me;
  }
  private async classes(): Promise<ClassInfo[]> {
    const live = await this.ds.listClasses().catch(() => [] as ClassInfo[]);
    return live.length ? live : DEMO_CLASSES;
  }
  private teaches(me: Profile, c: ClassInfo | undefined) { return me.role === 'admin' || (me.role === 'teacher' && !!c && teachesClass(c, me.id)); }
  private async needBox(id: string) {
    const [me, l, cls] = await Promise.all([this.me(), this.load(), this.classes()]);
    const box = l.s.boxes.find((b) => b.id === id);
    if (!box || !this.teaches(me, cls.find((c) => c.id === box.classId))) throw new Error('Không tìm thấy hộp nộp bài này, hoặc thầy/cô không dạy lớp đó.');
    return { ...l, me, box, cls: cls.find((c) => c.id === box.classId)! };
  }
  private name(id: string | null) { return DEMO_USERS.find((u) => u.id === id)?.name ?? null; }
  private view(s: Store, b: SBox, cls: ClassInfo[]): DropBox {
    const c = cls.find((x) => x.id === b.classId);
    const items = s.items.filter((i) => i.boxId === b.id && i.sentAt);
    const who = (l: SItem[]) => new Set(l.map((i) => i.studentId)).size;
    const last = new Map<string, SItem>();
    for (const i of [...items].sort((x, y) => y.sentAt!.localeCompare(x.sentAt!) || y.turn - x.turn)) if (!last.has(i.studentId)) last.set(i.studentId, i);
    return {
      ...b, className: c?.name ?? '', createdByName: this.name(b.createdBy), students: c?.studentIds.length ?? 0, sent: who(items), items: items.length,
      lastAt: items.map((i) => i.sentAt!).sort().at(-1) ?? null,
      who: [...last.values()].map((i) => ({ id: i.studentId, name: this.name(i.studentId) ?? '', roundId: i.roundId, at: i.sentAt! })),
      rounds: s.rounds.filter((r) => r.boxId === b.id).sort((x, y) => y.no - x.no).map(({ boxId: _b, ...r }) => ({ ...r, sent: who(items.filter((i) => i.roundId === r.id)) })),
    };
  }

  // ---------- Thầy/cô ----------
  async list(classId: string | null, archived: boolean): Promise<DropList> {
    const [me, { s }, cls] = await Promise.all([this.me(), this.load(), this.classes()]);
    return {
      ready: s.drive.on,
      boxes: s.boxes.filter((b) => b.archived === archived && (!classId || b.classId === classId) && this.teaches(me, cls.find((c) => c.id === b.classId)))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((b) => this.view(s, b, cls)),
    };
  }
  async get(id: string) { const { s, box, cls } = await this.needBox(id); return { ...this.view(s, box, [cls]), ready: s.drive.on }; }
  async save(i: DropBoxInput): Promise<DropBox> {
    const problem = dropBoxProblem(i);
    if (problem) throw new Error(problem);
    const tags = i.tags.map((t) => t.trim()).filter((t, n, all) => t && all.findIndex((x) => bare(x) === bare(t)) === n);
    if (i.id) {
      const { s, box, cls, now, storage, save } = await this.needBox(i.id);
      if (i.archived !== box.archived) noteGone(storage, this.gone(s, box, now), i.archived ? 'rut' : null, new Date(now));
      Object.assign(box, { title: i.title.trim(), note: i.note, subject: i.subject, tags, kinds: i.kinds, maxFiles: i.maxFiles, resend: i.resend, archived: i.archived });
      if (i.archived) { this.shut(s, box.id, now); demoNotify.forget('boxId', box.id); }
      save();
      return this.view(s, box, [cls]);
    }
    const [me, { s, now, save }, cls] = await Promise.all([this.me(), this.load(), this.classes()]);
    if (!this.teaches(me, cls.find((c) => c.id === i.classId))) throw new Error('Thầy/cô không dạy lớp này.');
    const b: SBox = { ...i, id: rid('hop'), title: i.title.trim(), tags, archived: false, createdBy: me.id, createdAt: new Date(now).toISOString() };
    s.boxes.push(b);
    save();
    return this.view(s, b, cls);
  }
  /** Hộp giao cho ai: mọi em từng có tên trong một đợt. Hộp chưa mở đợt nào: chưa em nào thấy. Hộp đã đóng: không báo ở Hôm nay. */
  private gone(s: Store, b: SBox, now: number) {
    const rounds = s.rounds.filter((r) => r.boxId === b.id);
    const all = rounds.some((r) => !r.studentIds.length);
    const live = rounds.some((r) => !r.closesAt || Date.parse(r.closesAt) > now);
    return { kind: 'drop' as const, id: b.id, targets: [{ classId: b.classId, studentIds: all ? [] : [...new Set(rounds.flatMap((r) => r.studentIds))] }], was: b.archived, seen: rounds.length > 0, quiet: !live };
  }
  private shut(s: Store, boxId: string, now: number) {
    s.rounds = s.rounds.filter((r) => r.boxId !== boxId || Date.parse(r.opensAt) <= now);
    for (const r of s.rounds) if (r.boxId === boxId && (!r.closesAt || Date.parse(r.closesAt) > now)) r.closesAt = new Date(now).toISOString();
  }
  async open(id: string, o: Parameters<DropSource['open']>[1]): Promise<DropBox> {
    const { s, box, cls, now, save } = await this.needBox(id);
    if (box.archived) throw new Error('Hộp này đã rút lại. Bấm Hiện lại cho HS trước khi mở.');
    const from = Math.max(now, o.opensAt ? Date.parse(o.opensAt) : now);
    if (o.closesAt && Date.parse(o.closesAt) <= from) throw new Error('Giờ đóng phải sau giờ mở.');
    this.shut(s, id, now);
    s.rounds.push({ id: rid('dot'), boxId: id, no: Math.max(0, ...s.rounds.filter((r) => r.boxId === id).map((r) => r.no)) + 1, name: (o.name ?? '').trim(), studentIds: o.studentIds ?? [], opensAt: new Date(from).toISOString(), closesAt: o.closesAt ?? null });
    save();
    return this.view(s, box, [cls]);
  }
  async close(id: string): Promise<DropBox> { const { s, box, cls, now, save } = await this.needBox(id); this.shut(s, id, now); save(); return this.view(s, box, [cls]); }
  async until(id: string, closesAt: string | null): Promise<DropBox> {
    const { s, box, cls, now, save } = await this.needBox(id);
    if (closesAt && Date.parse(closesAt) <= now) throw new Error('Giờ đóng phải sau lúc này.');
    const r = s.rounds.filter((x) => x.boxId === id && (!x.closesAt || Date.parse(x.closesAt) > now)).sort((a, b) => b.no - a.no)[0];
    if (!r) throw new Error('Hộp đang đóng. Bấm Mở để nhận bài tiếp.');
    r.closesAt = closesAt;
    save();
    return this.view(s, box, [cls]);
  }
  private drop(s: Store, storage: KVStorage, gone: (i: SItem) => boolean): number {
    const out = s.items.filter(gone);
    for (const f of out.flatMap((i) => i.files)) { storage.remove(fileKey(f.id)); big.delete(f.id); }
    s.items = s.items.filter((i) => !gone(i));
    return out.length;
  }
  async remove(id: string): Promise<number> {
    const { s, box, storage, now, save } = await this.needBox(id);
    noteGone(storage, this.gone(s, box, now), 'xoa', new Date(now));
    const n = this.drop(s, storage, (i) => i.boxId === id);
    s.boxes = s.boxes.filter((b) => b.id !== id);
    s.rounds = s.rounds.filter((r) => r.boxId !== id);
    save();
    demoNotify.forget('boxId', id);
    return n;
  }
  async removeItems(ids: string[]): Promise<number> {
    const [me, { s, storage, save }, cls] = await Promise.all([this.me(), this.load(), this.classes()]);
    const n = this.drop(s, storage, (i) => ids.includes(i.id) && this.teaches(me, cls.find((c) => c.id === i.classId)));
    save();
    return n;
  }
  async find(f: DropFind): Promise<{ total: number; rows: DropItem[] }> {
    const [me, { s }, cls] = await Promise.all([this.me(), this.load(), this.classes()]);
    if (me.role !== 'teacher' && me.role !== 'admin') throw new Error('Chỉ thầy/cô tìm được bài nộp.');
    const words = bare(f.q ?? '').split(/\s+/).filter(Boolean);
    const rows: DropItem[] = [];
    for (const i of s.items) {
      const b = s.boxes.find((x) => x.id === i.boxId);
      const c = cls.find((x) => x.id === i.classId);
      if (!b || !i.sentAt || !this.teaches(me, c)) continue;
      if ((f.classId && i.classId !== f.classId) || (f.boxId && i.boxId !== f.boxId) || (f.roundId && i.roundId !== f.roundId) || (f.studentId && i.studentId !== f.studentId)) continue;
      if ((f.subject && b.subject !== f.subject) || (f.tag && !b.tags.some((t) => bare(t) === bare(f.tag!))) || (f.kind && !i.files.some((x) => x.kind === f.kind))) continue;
      if ((f.from && Date.parse(i.sentAt) < Date.parse(f.from)) || (f.to && Date.parse(i.sentAt) >= Date.parse(f.to))) continue;
      const studentName = this.name(i.studentId) ?? '';
      const text = bare([studentName, b.title, ...b.tags, i.note, ...i.files.map((x) => x.name)].join(' '));
      if (!words.every((w) => text.includes(w))) continue;
      rows.push({ id: i.id, boxId: b.id, boxTitle: b.title, subject: b.subject, roundId: i.roundId, classId: i.classId, className: c?.name ?? '', studentId: i.studentId, studentName, turn: i.turn, note: i.note, sentAt: i.sentAt, files: i.files });
    }
    rows.sort((a, b) => b.sentAt.localeCompare(a.sentAt) || a.id.localeCompare(b.id));
    const at = f.offset ?? 0;
    return { total: rows.length, rows: rows.slice(at, at + (f.limit ?? 30)) };
  }

  // ---------- Học sinh ----------
  private live(s: Store, boxId: string, me: string, now: number): SRound | undefined {
    return s.rounds.filter((r) => r.boxId === boxId && Date.parse(r.opensAt) <= now && (!r.closesAt || Date.parse(r.closesAt) > now) && (!r.studentIds.length || r.studentIds.includes(me))).sort((a, b) => b.no - a.no)[0];
  }
  async mine(): Promise<MyDrops> {
    const [me, { s, now }] = await Promise.all([this.me(), this.load()]);
    if (me.role !== 'student') throw new Error('Trang này dành cho học sinh.');
    const boxes = s.boxes.filter((b) => !b.archived && b.classId === me.classId).map((b) => {
      const mine = s.rounds.filter((r) => r.boxId === b.id && (!r.studentIds.length || r.studentIds.includes(me.id)));
      const items = s.items.filter((i) => i.boxId === b.id && i.studentId === me.id && i.sentAt).sort((x, y) => y.turn - x.turn);
      const l = this.live(s, b.id, me.id, now);
      const n = l ?? mine.filter((r) => Date.parse(r.opensAt) > now)[0];
      return { show: mine.length > 0 || items.length > 0, at: b.createdAt, box: {
        id: b.id, title: b.title, note: b.note, subject: b.subject, kinds: b.kinds, maxFiles: b.maxFiles, resend: b.resend, teacherName: this.name(b.createdBy),
        state: l ? 'mo' as const : n ? 'sap-mo' as const : 'dong' as const, roundId: l?.id ?? null, roundName: n?.name ?? '', opensAt: n?.opensAt ?? null, closesAt: n?.closesAt ?? null,
        items: items.map((i) => ({ id: i.id, turn: i.turn, roundId: i.roundId, note: i.note, sentAt: i.sentAt!, files: i.files })),
      } };
    }).filter((x) => x.show);
    const late = (c: string | null) => (c ? Date.parse(c) : Infinity);
    boxes.sort((a, b) => Number(!a.box.roundId) - Number(!b.box.roundId) || (a.box.roundId ? late(a.box.closesAt) - late(b.box.closesAt) || 0 : 0) || b.at.localeCompare(a.at));
    return { ready: s.drive.on, boxes: boxes.map((x) => x.box) };
  }
  async send(job: DropJob, onProgress?: (part: number) => void): Promise<void> {
    const me = await this.me();
    const keep = async (id: string, f: DropJob['files'][number]) => {
      const { storage } = await this.load();
      if (f.blob.size <= KEEP_BYTES) storage.set(fileKey(id), await blobToDataUrl(f.blob)); else big.set(id, f.blob);
    };
    await sendDrop({
      begin: async (j) => {
        const { s, now, save } = await this.load();
        const b = s.boxes.find((x) => x.id === j.boxId && !x.archived && x.classId === me.classId);
        if (me.role !== 'student') throw new Error('Chỉ học sinh nộp được bài.');
        if (!b) throw new Error('Không tìm thấy hộp nộp bài này.');
        if (!s.drive.on) throw new Error('Trường chưa nối kho lưu bài. Em báo thầy/cô nhé.');
        const r = this.live(s, b.id, me.id, now);
        if (!r) throw new Error('Hộp nộp bài đang đóng. Em chờ thầy/cô mở nhé.');
        if (!j.files.length) throw new Error('Em chưa chọn tệp nào.');
        if (j.files.length > b.maxFiles) throw new Error(`Mỗi lần nộp tối đa ${b.maxFiles} tệp.`);
        if (j.files.some((f) => !b.kinds.includes(f.kind))) throw new Error('Hộp này không nhận loại tệp em chọn.');
        const mine = s.items.filter((i) => i.boxId === b.id && i.studentId === me.id);
        if (!b.resend && mine.some((i) => i.roundId === r.id && i.sentAt)) throw new Error('Đợt này em nộp rồi. Muốn nộp lại, em nhờ thầy/cô mở thêm nhé.');
        s.items = s.items.filter((i) => !(i.boxId === b.id && i.studentId === me.id && !i.sentAt));
        const item: SItem = {
          id: rid('bai'), boxId: b.id, roundId: r.id, classId: b.classId, studentId: me.id, turn: Math.max(0, ...mine.filter((i) => i.sentAt).map((i) => i.turn)) + 1, note: j.note.trim(), sentAt: null,
          files: j.files.map((f, n) => ({ id: rid('tep'), pos: n + 1, kind: f.kind, name: f.name, mime: f.mime, size: f.blob.size, ...(f.thumb ? { thumb: `data:image/jpeg;base64,${f.thumb}` } : {}) })),
        };
        s.items.push(item);
        save();
        return { itemId: item.id, uploads: item.files.map((f) => ({ id: f.id, url: f.id })) };
      },
      direct: async (id, f, onBytes) => { await keep(id, f); onBytes(f.blob.size); },
      relay: keep,
      finish: async (itemId) => {
        const { s, storage, now, save } = await this.load();
        const item = s.items.find((i) => i.id === itemId && i.studentId === me.id);
        if (!item) throw new Error('Không tìm thấy lần nộp này. Em nộp lại từ đầu nhé.');
        const left = item.files.filter((f) => !big.has(f.id) && !storage.get(fileKey(f.id))).map((f) => f.id);
        if (!left.length && !item.sentAt) {
          item.sentAt = new Date(now).toISOString();
          save();
          const b = s.boxes.find((x) => x.id === item.boxId);
          if (b) tellDrop({ cls: (await this.classes()).find((c) => c.id === b.classId), by: b.createdBy, student: me, box: b });
        }
        return left;
      },
      directOk: () => true,
      setDirectOk: () => undefined,
    }, job, onProgress);
  }
  async removeMine(itemId: string): Promise<void> {
    const [me, { s, storage, now, save }] = await Promise.all([this.me(), this.load()]);
    const i = s.items.find((x) => x.id === itemId && x.studentId === me.id);
    if (!i) throw new Error('Không tìm thấy bài này.');
    if (i.sentAt && !this.live(s, i.boxId, me.id, now)) throw new Error('Hộp nộp bài đã đóng nên em không gỡ bài được nữa. Em báo thầy/cô nhé.');
    this.drop(s, storage, (x) => x.id === itemId);
    save();
  }

  async file(f: Pick<DropFile, 'id' | 'mime'>): Promise<Blob> {
    const [me, { s, storage }, cls] = await Promise.all([this.me(), this.load(), this.classes()]);
    const item = s.items.find((i) => i.files.some((x) => x.id === f.id));
    const may = item && (item.studentId === me.id || (DEMO_GUARDIANS[me.id] ?? []).includes(item.studentId) || this.teaches(me, cls.find((c) => c.id === item.classId)));
    if (!item || !may) throw new Error('Không tìm thấy tệp này, hoặc bạn không được xem.');
    if (f.id.startsWith('tep-doc-')) return sampleWav();
    const kept = big.get(f.id) ?? storage.get(fileKey(f.id)) ?? (f.id.startsWith('tep-tranh-') ? item.files.find((x) => x.id === f.id)?.thumb : null);
    if (!kept) throw new Error('Bản dùng thử chỉ giữ tệp lớn tới khi tải lại trang.');
    return typeof kept === 'string' ? (await fetch(kept)).blob() : kept;
  }

  // ---------- Quản trị ----------
  private async admin() {
    if ((await this.me()).role !== 'admin') throw new Error('Chỉ quản trị trường nối được kho Google Drive.');
    return this.load();
  }
  async drive(): Promise<DriveInfo> {
    const { s } = await this.admin();
    const files = s.items.filter((i) => i.sentAt).flatMap((i) => i.files);
    const bytes = files.reduce((n, f) => n + f.size, 0);
    return { configured: true, connected: s.drive.on, email: s.drive.email, connectedAt: s.drive.at, files: files.length, bytes, trash: 0, ...(s.drive.on ? { usage: 3.2 * 1024 ** 3 + bytes, limit: 15 * 1024 ** 3 } : {}),
      work: { files: 129, bytes: 129 * 320 * 1024, waiting: 0, failed: 0, kept: 34, keptBytes: 34 * 320 * 1024, clearAt: monthEnd(Date.now()), storeUsed: 212 * 1024 ** 2, storeRoom: 1024 ** 3 } };
  }
  async connectDrive(): Promise<DriveInfo> { const { s, now, save } = await this.admin(); s.drive = { ...s.drive, on: true, at: new Date(now).toISOString() }; save(); return this.drive(); }
  async disconnectDrive(): Promise<DriveInfo> { const { s, save } = await this.admin(); s.drive.on = false; save(); return this.drive(); }
  async testDrive(): Promise<boolean> { await this.admin(); return true; }
}
