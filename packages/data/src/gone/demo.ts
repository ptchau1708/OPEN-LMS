/** Bản demo: ghi bài đã rút, đã xóa ngay trong kho của trình duyệt (bản thật: SQL 63, v2_private.trg_given_gone). */
import type { DataSource, GoneHow, GoneItem, GoneKind } from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { readJson, writeJson, type KVStorage } from '../storage';

export interface GoneTarget { classId: string; studentIds: readonly string[] }
export interface GoneRecord extends GoneItem { targets: GoneTarget[] }
const KEY = 'gone';
const KEEP = 120 * 86_400_000;
export const readGone = (s: KVStorage) => readJson<GoneRecord[]>(s, KEY, []);

export interface GoneGiven {
  kind: GoneKind; id: string; targets: GoneTarget[]; target?: string;
  /** Bài đang rút sẵn. */
  was: boolean;
  /** Học sinh đã từng thấy bài (đề nháp, bài hẹn giờ chưa mở thì chưa). */
  seen?: boolean;
  /** Bài vốn không ở trang Hôm nay (hộp đã đóng, ôn thi đã khóa). */
  quiet?: boolean;
}
/** Gọi khi rút ('rut'), xóa ('xoa') hay hiện lại (null) một bài. */
export function noteGone(s: KVStorage, g: GoneGiven, how: GoneHow | null, now: Date): void {
  const all = readGone(s);
  const same = (x: GoneRecord) => x.kind === g.kind && x.id === g.id;
  const old = all.find(same);
  const rest = all.filter((x) => !same(x) && now.getTime() - Date.parse(x.at) < KEEP);
  let next = old;
  if (how === null) next = undefined;
  else if (old) next = { ...old, how };
  else if (!g.was && g.seen !== false) {
    next = {
      kind: g.kind, id: g.id, how, at: now.toISOString(), targets: g.targets.map((t) => ({ classId: t.classId, studentIds: [...t.studentIds] })),
      ...(g.target ? { target: g.target } : {}), ...(g.quiet ? { quiet: true } : {}),
    };
  }
  if (next || old) writeJson(s, KEY, next ? [...rest, next] : rest);
}

export async function demoGoneMine(ds: DataSource): Promise<GoneItem[]> {
  const { storage } = await (ds as DemoDataSource).schoolKv();
  const me = await ds.getCurrentUser();
  if (me?.role !== 'student') return [];
  return readGone(storage)
    .filter((g) => g.targets.some((t) => t.classId === me.classId && (!t.studentIds.length || t.studentIds.includes(me.id))))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ targets: _t, ...g }) => g);
}
