// Sơ đồ app (docs/SO_DO_APP.md) phải kể đủ mọi trang, và mọi tệp ghi trong đó còn tồn tại.
import assert from 'node:assert/strict';
import test from 'node:test';
import { doc } from './doc-ma.mjs';
import { gom } from './tao.mjs';

const d = gom();

test('mọi trang đều có tên, thuộc một tính năng; mọi tệp ghi trong sơ đồ còn đó', () => {
  assert.deepEqual(d.loi, [], 'Sửa tools/so-do/du-lieu.mjs rồi chạy: node tools/so-do/tao.mjs');
});

test('đọc đúng đường dẫn và liên kết từ mã nguồn', () => {
  const p = (id) => d.trang.find((x) => x.id === id);
  assert.ok(d.trang.length > 100);
  assert.equal(p('teacher:/giao-bai').ten, 'Giao bài & kết quả');
  assert.ok(p('teacher:/bai-giang').ra.includes('teacher:/bai-giang/:id'));
  assert.ok(p('learner:/').ra.includes('learner:/bai/:lessonId'), 'địa chỉ ghép có ${…} lồng nhau');
  assert.ok(p('learner:/on-thi/:style').ra.includes('learner:/on-thi/:style/bai/:setId'), 'địa chỉ ghép từ biến base');
  assert.deepEqual(p('teacher:/quan-tri/giao-dien').ra, [], 'không tính nhầm liên kết của phần dùng chung');
});

test('hai bản sơ đồ đã tạo lại sau lần thêm trang gần nhất', () => {
  for (const f of ['docs/SO_DO_APP.md', 'docs/so-do-app.html']) {
    const t = doc(f);
    const thieu = d.trang.filter((p) => !t.includes(p.file) || !t.includes(p.ten)).map((p) => p.id);
    assert.deepEqual(thieu, [], `${f}: chạy node tools/so-do/tao.mjs`);
  }
});
