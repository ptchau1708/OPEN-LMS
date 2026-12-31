import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../../..');

function tables(dir: string, out = new Set<string>()): Set<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) tables(p, out);
    else if (p.endsWith('.ts')) for (const m of readFileSync(p, 'utf8').matchAll(/(?<!storage\s*)\.from\(\s*['"]([a-z_]+)['"]\s*\)/g)) out.add(m[1]);
  }
  return out;
}

describe('quyền của Edge Function trên CSDL', () => {
  it('mọi bảng hàm đọc thẳng đều có trong bài thử quyền (quyen_ham.test.sql)', () => {
    const sql = readFileSync(join(ROOT, 'supabase/tests/database/quyen_ham.test.sql'), 'utf8');
    const used = [...tables(join(ROOT, 'supabase/functions'))].sort();
    expect(used).toContain('google_task_links');
    expect(used.filter((t) => !sql.includes(`'${t}'`))).toEqual([]);
  });
});
