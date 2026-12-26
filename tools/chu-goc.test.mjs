import assert from 'node:assert/strict';
import test from 'node:test';
import { collect, stringsOf } from './chu-goc.mjs';

test('lấy chữ trong JSX và chuỗi tiếng Việt, bỏ mã và đường dẫn', () => {
  const s = [...stringsOf(`import x from './đường-dẫn'; const a = 'Nộp bài'; const b = 'tc-btn'; const c = 'https://a.vn/đường';
    export const V = () => <div className="tc-x" title="Mở ra"><b>  Vườn
      lớp&nbsp;em </b>{n} OK</div>;`)];
  assert.ok(s.includes('Nộp bài') && s.includes('Vườn lớp em') && s.includes('Mở ra') && s.includes('OK'));
  assert.ok(!s.includes('tc-btn') && !s.some((x) => x.startsWith('https')) && !s.includes('./đường-dẫn'));
});
test('có đủ chữ của hai app', () => {
  const r = collect();
  assert.ok(r.hs.length > 1000 && r.gv.length > 3000);
  for (const w of ['Ôn thi', 'Vườn lớp em', 'Nộp bài']) assert.ok(r.hs.includes(w), w);
  for (const w of ['Ngân hàng câu hỏi', 'Bảng quản trị']) assert.ok(r.gv.includes(w), w);
});
