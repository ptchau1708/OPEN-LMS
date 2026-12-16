-- pgTAP: SQL 37 — Đọc hiểu Đợt 3: bản vừa (bài đọc ba mức), ảnh minh hoạ (kho doc-to, thư mục anh/), đọc cùng bạn
-- (nhóm đọc trong cách đọc của bài giao; bạn cùng nhóm nghe và chấm).
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000d371..01 · T2 GV 5B 0000d371..02 · S1–S4 HS 5A 0000d372..01–04 · S5 HS 5B 0000d372..05
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(31);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000d371-0000-0000-0000-000000000001', 'd3-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000d371-0000-0000-0000-000000000002', 'd3-gv2@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000d372-0000-0000-0000-000000000001', 'd3khang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000d372-0000-0000-0000-000000000002', 'd3ngan@openlms.edu', '{"role":"student","name":"Ngân"}'),
  ('0000d372-0000-0000-0000-000000000003', 'd3phuc@openlms.edu', '{"role":"student","name":"Phúc"}'),
  ('0000d372-0000-0000-0000-000000000004', 'd3trang@openlms.edu', '{"role":"student","name":"Trang"}'),
  ('0000d372-0000-0000-0000-000000000005', 'd3an@openlms.edu', '{"role":"student","name":"An"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('d3-5a', '5A', 5, '0000d371-0000-0000-0000-000000000001'),
  ('d3-5b', '5B', 5, '0000d371-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'd3-5a' where id::text like '0000d372-%' and id <> '0000d372-0000-0000-0000-000000000005';
update v2.profiles set grade = 5, class_id = 'd3-5b' where id = '0000d372-0000-0000-0000-000000000005';
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload, tags) values
  ('d3-q1', 'MCQ', 5, 'tieng-viet', 'nhan-biet', '{"text":"Lúa chín màu gì?"}', '{"options":[{"id":"a","text":"Vàng"},{"id":"b","text":"Xanh"}]}', '{kn:tim}');
insert into v2.item_keys (item_id, key) values ('d3-q1', '{"correct":"a"}');

-- ---------- 1. Hàm làm sạch, kho doc-to ----------
select ok(v2._passage_image_ok('anh/0000d371-0000-0000-0000-000000000001/tranh-1.jpg'), 'ảnh đã tải lên (anh/<id>/<tệp ảnh>) hợp lệ');
select ok(v2._passage_image_ok('https://example.com/a.png') and v2._passage_image_ok('emoji:🌾') and v2._passage_image_ok(null),
  'link https, emoji, không có ảnh: hợp lệ');
select ok(not v2._passage_image_ok('http://example.com/a.png') and not v2._passage_image_ok('anh/abc/a.jpg')
  and not v2._passage_image_ok('anh/0000d371-0000-0000-0000-000000000001/a.exe') and not v2._passage_image_ok('javascript:alert(1)'),
  'link http, đường dẫn sai, tệp không phải ảnh: bị từ chối');
select is(v2._peer_rating_clean('{"to":3,"dung":9,"ngat":"2","x":1}'), '{"to":3,"ngat":2}'::jsonb, 'bạn chấm: giữ mức 1–3, bỏ điều lạ');
select is(v2._peer_rating_clean('{"to":0}'), null, 'bạn chưa chấm điều nào → null');
select is(v2._reading_plan_clean('{"simple":"mid"}') ->> 'simple', 'mid', 'tùy chỉnh cách đọc: mở bản vừa trước');
select ok((select 'image/jpeg' = any (allowed_mime_types) and 'audio/webm' = any (allowed_mime_types) from storage.buckets where id = 'doc-to'),
  'kho doc-to nhận thêm ảnh, vẫn nhận âm thanh');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'doc_to_%'), 3,
  'kho doc-to vẫn 3 quy tắc (ghi / xem / xoá)');

-- ---------- 2. Thầy/cô lưu bài đọc ba mức + ảnh ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d371-0000-0000-0000-000000000001","role":"authenticated"}', true);
create temporary table d3 (k text, j jsonb) on commit drop;
grant all on d3 to authenticated, service_role;
insert into d3 select 'p', v2.passage_save(jsonb_build_object(
  'title', 'Mùa gặt', 'genre', 'van-xuoi', 'grade', 5,
  'body', E'Tháng mười, lúa chín vàng cả cánh đồng.\nBà em dậy từ lúc gà gáy để nấu cơm.\nCả nhà ra đồng gặt lúa.',
  'simpleBody', E'Lúa chín vàng.\nBà dậy sớm nấu cơm.\nCả nhà đi gặt lúa.',
  'midBody', E'Tháng mười, lúa chín vàng.\nBà dậy từ sáng sớm nấu cơm.\nCả nhà ra đồng gặt lúa.',
  'image', 'anh/0000d371-0000-0000-0000-000000000001/mua-gat.jpg',
  'itemIds', '["d3-q1"]'::jsonb, 'fluency', true));
select is((select j ->> 'midBody' from d3 where k = 'p'), E'Tháng mười, lúa chín vàng.\nBà dậy từ sáng sớm nấu cơm.\nCả nhà ra đồng gặt lúa.', 'lưu bản vừa');
select is((select j ->> 'image' from d3 where k = 'p'), 'anh/0000d371-0000-0000-0000-000000000001/mua-gat.jpg', 'lưu ảnh đã tải lên');
select throws_ok($$ select v2.passage_save(jsonb_build_object('title', 'X', 'grade', 5, 'body', 'Một đoạn.', 'image', 'http://example.com/a.png')) $$,
  '22023', null, 'link ảnh không phải https bị từ chối');
insert into d3 select 'p0', v2.passage_save(jsonb_build_object('title', 'Một mức', 'grade', 5, 'body', 'Một đoạn văn ngắn để đọc to.',
  'fluency', true, 'image', 'https://example.com/tranh.png'));
select is((select j ->> 'image' from d3 where k = 'p0'), 'https://example.com/tranh.png', 'ảnh là link https');

-- Kho ảnh: thầy/cô tải vào thư mục của mình; HS không tải được nhưng xem được
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('doc-to', 'anh/0000d371-0000-0000-0000-000000000001/mua-gat.jpg') $$,
  'thầy/cô tải ảnh minh hoạ vào thư mục của mình');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('doc-to', 'anh/0000d371-0000-0000-0000-000000000001/a.webm') $$,
  '42501', null, 'thư mục ảnh không nhận tệp âm thanh');
select set_config('request.jwt.claims', '{"sub":"0000d372-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('doc-to', 'anh/0000d372-0000-0000-0000-000000000001/x.jpg') $$,
  '42501', null, 'học sinh không tải ảnh minh hoạ');
select is((select count(*)::int from storage.objects where bucket_id = 'doc-to' and name like 'anh/%'), 1, 'học sinh xem được ảnh minh hoạ của bài đọc');

-- ---------- 3. Thầy/cô chia nhóm đọc cùng bạn ----------
select set_config('request.jwt.claims', '{"sub":"0000d371-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into d3 select 'pk', v2.qpack_save('{"title":"Đọc hiểu: Mùa gặt","subject":"tieng-viet","grade":5,"topics":["Đọc hiểu"],"itemIds":["d3-q1"]}');
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, created_by, settings)
select 'd3-a1', 'qpack', j ->> 'id', 'Mùa gặt', 'd3-5a', now() - interval '1 hour', now() + interval '3 days', '0000d371-0000-0000-0000-000000000001'::uuid, '{}'::jsonb
from d3 where k = 'pk';
insert into d3 select 'cfg', v2.assignment_reading_save('d3-a1', '{
  "all": {"mode":"theo-bai"}, "keepProfile": true, "groups": [],
  "partners": [
    ["0000d372-0000-0000-0000-000000000001","0000d372-0000-0000-0000-000000000002","0000d372-0000-0000-0000-000000000002"],
    ["0000d372-0000-0000-0000-000000000003","0000d372-0000-0000-0000-000000000005","x"],
    ["0000d372-0000-0000-0000-000000000003","0000d372-0000-0000-0000-000000000004"],
    ["0000d372-0000-0000-0000-000000000001","0000d372-0000-0000-0000-000000000004"],
    "lạ"
  ]}'::jsonb);
select is((select j -> 'partners' from d3 where k = 'cfg'),
  '[["0000d372-0000-0000-0000-000000000001","0000d372-0000-0000-0000-000000000002"],["0000d372-0000-0000-0000-000000000003","0000d372-0000-0000-0000-000000000004"]]'::jsonb,
  'nhóm đọc: bỏ em trùng, em lớp khác, mã sai; mỗi em một nhóm; nhóm dưới 2 em bị bỏ');
select is(v2.assignment_reading_get('d3-a1') -> 'partners', (select j -> 'partners' from d3 where k = 'cfg'),
  'nhóm đọc được lưu cả khi cách đọc còn lại là mặc định');

-- ---------- 4. Em đọc to, bạn cùng nhóm chấm ----------
select set_config('request.jwt.claims', '{"sub":"0000d372-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.reading_plan_mine('d3-a1'), '{"choice":{"mode":"theo-bai"},"source":"ca-lop","partners":[{"id":"0000d372-0000-0000-0000-000000000002","name":"Ngân"}]}'::jsonb,
  'em biết bạn cùng nhóm đọc (mã + tên)');
insert into d3 select 'r1', v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d3 where k = 'p'), 'assignmentId', 'd3-a1',
  'version', 'mid', 'seconds', 15,
  'peer', jsonb_build_object('id', '0000d372-0000-0000-0000-000000000002', 'rating', '{"to":3,"dung":9,"ngat":2}'::jsonb, 'note', '  Bạn đọc   to, rõ ')));
select is((select (j ->> 'syllables') || '/' || (j ->> 'version') from d3 where k = 'r1'), '18/mid', 'bản vừa: máy chủ đếm 18 tiếng của bản vừa');
select is((select jsonb_build_object('id', j -> 'peerId', 'name', j -> 'peerName', 'rating', j -> 'peerRating', 'note', j -> 'peerNote') from d3 where k = 'r1'),
  '{"id":"0000d372-0000-0000-0000-000000000002","name":"Ngân","rating":{"to":3,"ngat":2},"note":"Bạn đọc to, rõ"}'::jsonb,
  'bạn cùng nhóm chấm: lưu tên bạn, mức chấm hợp lệ, lời nhận xét gọn');
select throws_ok($$ select v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d3 where k = 'p'), 'assignmentId', 'd3-a1', 'seconds', 15,
  'peer', '{"id":"0000d372-0000-0000-0000-000000000003","rating":{"to":3}}'::jsonb)) $$,
  '22023', 'Bạn này không cùng nhóm đọc với em trong bài này.', 'bạn khác nhóm không chấm được');
select throws_ok($$ select v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d3 where k = 'p'), 'seconds', 15,
  'peer', '{"id":"0000d372-0000-0000-0000-000000000002","rating":{"to":3}}'::jsonb)) $$,
  '22023', null, 'luyện ngoài bài giao thì không có bạn chấm');
insert into d3 select 'r2', v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d3 where k = 'p0'), 'version', 'mid', 'seconds', 10,
  'peer', '{"id":"0000d372-0000-0000-0000-000000000003","rating":{}}'::jsonb));
select is((select (j ->> 'version') || '/' || coalesce(j ->> 'peerId', '-') from d3 where k = 'r2'), 'full/-',
  'bài không có bản vừa → bản đầy đủ; bạn chưa chấm điều nào → không lưu bạn chấm');
insert into d3 select 'n1', v2.reading_note_save(jsonb_build_object('passageId', (select j ->> 'id' from d3 where k = 'p'), 'assignmentId', 'd3-a1',
  'version', 'mid', 'prediction', 'Bài nói về mùa gặt'));
select is((select j ->> 'version' from d3 where k = 'n1'), 'mid', 'ghi chép đọc theo bản vừa');
select set_config('request.jwt.claims', '{"sub":"0000d372-0000-0000-0000-000000000003","role":"authenticated"}', true);
select is(v2.reading_plan_mine('d3-a1') -> 'partners', '[{"id":"0000d372-0000-0000-0000-000000000004","name":"Trang"}]'::jsonb, 'nhóm 2: em chỉ thấy bạn của nhóm mình');

-- ---------- 5. Thầy/cô xem, bỏ nhóm đọc ----------
select set_config('request.jwt.claims', '{"sub":"0000d371-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into d3 select 'rp', v2.reading_report('d3-a1');
select is((select (select count(*)::int from jsonb_array_elements(d3.j -> 'reads') r where r.value ->> 'peerName' = 'Ngân') from d3 where k = 'rp'), 1,
  'báo cáo: thầy/cô thấy bạn nào đã nghe và chấm');
insert into d3 select 'cfg2', v2.assignment_reading_save('d3-a1', '{"all":{"mode":"theo-bai"},"keepProfile":true,"groups":[],"partners":[]}'::jsonb);
select is(v2.assignment_reading_get('d3-a1'), null, 'bỏ hết nhóm đọc → về cách đọc mặc định');
select set_config('request.jwt.claims', '{"sub":"0000d372-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d3 where k = 'p'), 'assignmentId', 'd3-a1', 'seconds', 15,
  'peer', '{"id":"0000d372-0000-0000-0000-000000000002","rating":{"to":3}}'::jsonb)) $$,
  '22023', null, 'bỏ nhóm đọc → bạn cũ không chấm được nữa');
select ok(not (v2.reading_plan_mine('d3-a1') ? 'partners'), 'bỏ nhóm đọc → em không còn bạn cùng nhóm');
reset role;

select is((select v2._passage_version(p, 'mid') || '/' || v2._passage_version(p, 'simple') || '/' || v2._passage_version(p, 'bay')
  from v2.passages p where p.id = (select (j ->> 'id')::uuid from d3 where k = 'p')), 'mid/simple/full', 'bản em đọc: bản lạ → bản đầy đủ');

select * from finish();
rollback;
