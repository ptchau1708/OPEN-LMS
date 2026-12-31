/** Thống kê bông hoa ở bản demo: tính từ sổ thưởng của DemoDataSource. */
import type { DataSource, FlowerLog, FlowerRange, FlowerService, FlowerStudent, RewardEntry } from '@openedu/contracts';
import type { DemoDataSource } from '../demo/DemoDataSource';
import { readJson } from '../storage';
import { flowerLog, flowerStats } from './stats';

const friendly = (m: string) => Object.assign(new Error(m), { friendly: true });

export class DemoFlowerService implements FlowerService {
  constructor(private ds: DataSource) {}
  private async open(classId: string): Promise<{ ids: string[]; rewards: RewardEntry[] }> {
    const { storage } = await (this.ds as DemoDataSource).schoolKv();
    const [me, cls] = await Promise.all([this.ds.getCurrentUser(), this.ds.getClass(classId)]);
    const mine = !!me && !!cls && (me.role === 'admin' || (me.role === 'teacher' && (cls.teacherId === me.id || !!cls.coTeacherIds?.includes(me.id))));
    if (!cls || !mine) throw friendly('Chỉ thầy/cô của lớp mới xem được thống kê bông hoa.');
    return { ids: cls.studentIds, rewards: readJson<RewardEntry[]>(storage, 'rewards', []) };
  }
  async stats(classId: string, range: FlowerRange): Promise<FlowerStudent[]> {
    const { ids, rewards } = await this.open(classId);
    return flowerStats(rewards, ids, range);
  }
  async log(classId: string, o: FlowerRange & { userId?: string }): Promise<FlowerLog> {
    const { ids, rewards } = await this.open(classId);
    if (o.userId && !ids.includes(o.userId)) throw friendly('Em này không có trong lớp.');
    const [lessons, items] = await Promise.all([this.ds.listLessons(), this.ds.listItems()]);
    const byLesson = new Map(lessons.map((l) => [l.id, { title: l.title, subject: l.subject }]));
    const byItem = new Map(items.map((i) => [i.id, i.subject]));
    return flowerLog(rewards, o.userId ? [o.userId] : ids, o, { lesson: (id) => byLesson.get(id), itemSubject: (id) => byItem.get(id) });
  }
}
