/** Phân quyền — bản dùng thử (localStorage, khóa `quyen`). Hai app dùng thử ở hai origin nên không chung dữ liệu. */
import { accessOffKeys, type AccessBoard, type AccessGroup, type AccessRule, type AccessSource, type AccessWho, type DataSource, type Profile } from '@openedu/contracts';
import { createDefaultStorage, readJson, writeJson, type KVStorage } from '../storage';

const KEY = 'quyen';
const HOMEROOM = 'Chỉ giáo viên chủ nhiệm và quản trị phân quyền được cho học sinh của lớp.';
interface Row extends AccessRule { by: string }
interface AppLite { id: string; name: string; description: string; scope: 'school' | 'teacher'; ownerId: string | null; enabled: boolean }
interface DemoKv { schoolKv(): Promise<{ storage: KVStorage }> }

export class DemoAccessSource implements AccessSource {
  constructor(private ds: DataSource) {}
  /** App học sinh bọc DataSource bằng lớp ngoại tuyến (không có schoolKv) → dùng thẳng localStorage. */
  private async kv(): Promise<KVStorage> {
    const d = this.ds as unknown as Partial<DemoKv>;
    return typeof d.schoolKv === 'function' ? (await d.schoolKv()).storage : createDefaultStorage();
  }
  private async me(): Promise<Profile> {
    const me = await this.ds.getCurrentUser();
    if (!me) throw new Error('Thầy/cô cần đăng nhập trước.');
    return me;
  }
  private async apps(kv: KVStorage): Promise<AppLite[]> {
    if (!readJson<unknown>(kv, 'connect', null)) await (await import('../connect')).getConnectSource(this.ds).then((c) => c.listLtiTools());
    return (readJson<{ apps?: AppLite[] } | null>(kv, 'connect', null)?.apps ?? []).filter((a) => a.enabled);
  }

  async myOff(): Promise<string[]> {
    const me = await this.ds.getCurrentUser();
    return me ? accessOffKeys(readJson<Row[]>(await this.kv(), KEY, []), me) : [];
  }

  async board(classId: string | null): Promise<AccessBoard> {
    const me = await this.me();
    const kv = await this.kv();
    const rows = readJson<Row[]>(kv, KEY, []);
    const plain = (l: Row[]): AccessRule[] => l.map(({ who, id, key, allow }) => ({ who, id, key, allow }));
    const apps = await this.apps(kv);
    const pub = (a: AppLite) => ({ id: a.id, name: a.name, description: a.description, scope: a.scope ?? 'school' });
    if (!classId) {
      if (me.role !== 'admin') throw new Error('Chỉ quản trị mới làm được việc này.');
      return { full: true, mine: [], rules: plain(rows.filter((r) => r.who !== 'lop' && r.who !== 'hs')), apps: apps.filter((a) => a.scope !== 'teacher').map(pub) };
    }
    const { full, pupils, teachers } = await this.classOf(classId, me);
    const pages = readJson<{ pages?: { id: string; classId: string }[] } | null>(kv, 'pages', null)?.pages ?? [];
    return {
      full,
      rules: plain(rows.filter((r) => r.who === 'truong-hs' || (r.who === 'lop' && r.id === classId) || (r.who === 'hs' && pupils.includes(r.id)))),
      apps: apps.filter((a) => a.scope !== 'teacher' || (!!a.ownerId && teachers.includes(a.ownerId))).map(pub),
      // Bản dùng thử không ghi người thêm trang học nên giáo viên cùng dạy đặt được cho mọi trang của lớp.
      mine: full ? [] : [...apps.filter((a) => a.scope === 'teacher' && a.ownerId === me.id).map((a) => `app:${a.id}`), ...pages.filter((p) => p.classId === classId).map((p) => `trang:${p.id}`)],
    };
  }

  private async classOf(classId: string, me: Profile): Promise<{ full: boolean; pupils: string[]; teachers: string[] }> {
    const c = await this.ds.getClass(classId);
    const teachers = [c?.teacherId, ...(c?.coTeacherIds ?? [])].filter((x): x is string => !!x);
    if (!c || (me.role !== 'admin' && !(me.role === 'teacher' && teachers.includes(me.id)))) throw new Error('Chỉ thầy/cô của lớp xem được phần phân quyền.');
    return { full: me.role === 'admin' || c.teacherId === me.id, pupils: (await this.ds.listStudents(classId)).map((s) => s.id), teachers };
  }

  /** Kiểm quyền, trả về các dòng đang có và những người trong nhóm. */
  private async open(g: AccessGroup, key: string) {
    const me = await this.me();
    const kv = await this.kv();
    const rows = readJson<Row[]>(kv, KEY, []);
    let people: string[] = [];
    if (g.who !== 'lop') {
      if (me.role !== 'admin') throw new Error('Chỉ quản trị mới làm được việc này.');
      if (g.who === 'truong-gv') people = readJson<Profile[]>(kv, 'users', []).filter((u) => u.role === 'teacher').map((u) => u.id);
    } else {
      const c = await this.classOf(g.classId, me);
      people = c.pupils;
      if (!c.full) {
        if (!(await this.board(g.classId)).mine.includes(key)) throw new Error(HOMEROOM);
        if (rows.some((r) => r.key === key && r.by !== me.id && ((r.who === 'lop' && r.id === g.classId) || (r.who === 'hs' && people.includes(r.id))))) {
          throw new Error('Giáo viên chủ nhiệm hoặc quản trị đã đặt quyền cho phần này. Thầy/cô liên hệ người đó để đổi.');
        }
      }
    }
    const one: AccessWho = g.who === 'truong-gv' ? 'gv' : 'hs';
    const id = g.who === 'lop' ? g.classId : '';
    const base = rows.find((r) => r.who === g.who && r.id === id && r.key === key)?.allow ?? true;
    // Bỏ các lựa chọn riêng của nhóm này cho phần này.
    const rest = rows.filter((r) => !(r.key === key && r.who === one && people.includes(r.id)));
    return { me, id, one, people, base, rest, save: (l: Row[]) => writeJson(kv, KEY, l) };
  }

  async switchAll(g: AccessGroup, key: string, allow: boolean): Promise<void> {
    const o = await this.open(g, key);
    const l = o.rest.filter((r) => !(r.who === g.who && r.id === o.id && r.key === key));
    o.save(allow ? l : [...l, { who: g.who, id: o.id, key, allow: false, by: o.me.id }]);
  }

  async pick(g: AccessGroup, key: string, allowed: string[]): Promise<void> {
    if (g.who === 'truong-hs') throw new Error('Muốn chọn từng em thì vào phần của lớp.');
    const o = await this.open(g, key);
    const yes = o.people.filter((id) => allowed.includes(id));
    if (!yes.length || yes.length === o.people.length) return this.switchAll(g, key, yes.length > 0);
    o.save([...o.rest, ...o.people.filter((id) => yes.includes(id) !== o.base).map((id) => ({ who: o.one, id, key, allow: !o.base, by: o.me.id }))]);
  }
}
