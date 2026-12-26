/** Chia sẻ ngân hàng ở bản dùng thử: ghi thẳng vào kho của DemoDataSource, cùng luật với SQL 45. */
import type { Assignment, BankAuthor, BankKind, BankShareResult, BankSource, BankUsage, DataSource, Item, Lesson, Profile } from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { readJson, writeJson, type KVStorage } from '../storage';

interface Box { id: string; itemIds: string[]; createdBy?: string; shared?: boolean }
const BOX = { goi: 'qpack.packs', 'bai-doc': 'dochieu.passages' } as const;
const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });

export class DemoBankSource implements BankSource {
  constructor(private ds: DataSource) {}

  private async open(): Promise<{ s: KVStorage; me: Profile; mine: (owner: string | null | undefined) => boolean }> {
    const me = await this.ds.getCurrentUser();
    if (!me || (me.role !== 'teacher' && me.role !== 'admin')) throw friendly('Chỉ thầy/cô dùng được chức năng này.');
    const { storage } = await (this.ds as DemoDataSource).schoolKv();
    return { s: storage, me, mine: (owner) => me.role === 'admin' || owner === me.id };
  }

  async share(kind: BankKind, ids: string[], on: boolean): Promise<BankShareResult> {
    const { s, mine } = await this.open();
    const want = new Set(ids);
    const done: string[] = [];
    if (kind === 'cau') {
      const map = readJson<Record<string, Item>>(s, 'items', {});
      for (const id of want) if (map[id] && mine(map[id].ownerId)) { map[id] = { ...map[id], shared: on }; done.push(id); }
      writeJson(s, 'items', map);
    } else {
      const list = readJson<Box[]>(s, BOX[kind], []);
      writeJson(s, BOX[kind], list.map((x) => {
        if (!want.has(x.id) || !mine(x.createdBy)) return x;
        done.push(x.id);
        return { ...x, shared: on };
      }));
    }
    const via = kind === 'cau' && !on ? new Set((await this.ds.getItems(done)).filter((i) => i.sharedByPack).map((i) => i.id)) : new Set<string>();
    return { done, denied: [...want].filter((id) => !done.includes(id)), viaPack: done.filter((id) => via.has(id)) };
  }

  private names(s: KVStorage): Map<string, string> {
    return new Map(readJson<Profile[]>(s, 'users', []).map((u) => [u.id, u.name]));
  }

  async authors(): Promise<BankAuthor[]> {
    const { s } = await this.open();
    const names = this.names(s);
    const own = new Set((await this.ds.listItems()).map((i) => i.ownerId).filter((x): x is string => !!x));
    return [...own].filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id)! })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }

  async usage(kind: BankKind, ids: string[]): Promise<BankUsage> {
    const { s, mine } = await this.open();
    const want = new Set(ids);
    const packs = readJson<Box[]>(s, BOX.goi, []);
    const boxes = kind === 'cau' ? [] : readJson<Box[]>(s, BOX[kind], []).filter((x) => want.has(x.id) && mine(x.createdBy));
    const map = readJson<Record<string, Item>>(s, 'items', {});
    const items = (kind === 'cau' ? ids : boxes.flatMap((x) => x.itemIds)).map((id) => map[id]).filter((i): i is Item => !!i && mine(i.ownerId));
    const owner = new Map(items.map((i) => [i.id, i.ownerId]));
    const other = (who: string | undefined, its: (string | undefined)[]) => its.some((id) => !!id && owner.has(id) && owner.get(id) !== who);
    const who: (string | undefined)[] = [];
    if (kind === 'goi') {
      for (const a of readJson<Assignment[]>(s, 'assignments', [])) {
        const p = a.targetType === 'qpack' ? boxes.find((x) => x.id === a.targetId) : undefined;
        if (p && a.createdBy !== p.createdBy) who.push(a.createdBy);
      }
    }
    for (const p of packs) if (other(p.createdBy, p.itemIds)) who.push(p.createdBy);
    for (const l of Object.values(readJson<Record<string, Lesson>>(s, 'lessons', {}))) if (other(l.ownerId, l.slides.map((x) => x.itemId))) who.push(l.ownerId);
    const names = this.names(s);
    return { uses: who.length, teachers: [...new Set(who.map((w) => (w ? names.get(w) : undefined)).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'vi')) };
  }
}
