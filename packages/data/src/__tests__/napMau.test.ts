/** Bản dùng thử: hai nơi cùng cần dữ liệu mẫu một lúc thì chỉ nạp một lần (nạp hai lần là đè mất việc vừa sửa và ghi trùng nhật ký). */
import { describe, expect, it } from 'vitest';
import { DemoDataSource } from '../demo/DemoDataSource';
import { getOnThiService } from '../onthi';
import { DemoOnThiService } from '../onthi/demo';
import { getQPackService } from '../qpack';
import { DemoQPackService } from '../qpack/demo';
import { MemoryStorage } from '../storage';

class Counted extends MemoryStorage {
  n: Record<string, number> = {};
  override set(k: string, v: string) { this.n[k] = (this.n[k] ?? 0) + 1; super.set(k, v); }
}

describe('nạp dữ liệu mẫu', () => {
  it('trang Ôn thi, gói câu hỏi và nhật ký học tập cùng mở: ghi đúng một lần', async () => {
    const s = new Counted();
    const ds = new DemoDataSource({ storage: s });
    await ds.signIn('thayquang', '123456');
    s.n = {};
    await Promise.all([getOnThiService(ds).listAssignments(), getQPackService(ds).list(), new DemoOnThiService(ds).prime(), new DemoQPackService(ds).prime(), ds.listEvents({})]);
    expect(Object.fromEntries(Object.entries(s.n).filter(([k]) => /^(onthi|qpack)\./.test(k) && s.n[k]! > 1))).toEqual({});
    expect(s.n['onthi.assignments']).toBe(1);
  });
});
