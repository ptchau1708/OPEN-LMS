-- pgTAP: SQL 34 — hỗ trợ đọc: "Em cần biết", khởi động từ ngữ, bằng chứng của từng câu (HS đang làm chỉ thấy số đoạn,
-- câu trích chỉ có khi được xem đáp án), báo cáo bài giao có kết quả từng câu (bestItems), hồ sơ HS có kĩ năng đọc (skills).
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000d341..01 · S1 HS 5A 0000d342..01 · S2 HS 5A ..02
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(25);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000d341-0000-0000-0000-000000000001', 'ht-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000d342-0000-0000-0000-000000000001', 'htkhang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000d342-0000-0000-0000-000000000002', 'htngan@openlms.edu', '{"role":"student","name":"Ngân"}');
insert into v2.classes (id, name, grade, teacher_id) values ('ht-5a', '5A', 5, '0000d341-0000-0000-0000-000000000001');
update v2.profiles set grade = 5, class_id = 'ht-5a' where id in ('0000d342-0000-0000-0000-000000000001', '0000d342-0000-0000-0000-000000000002');
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload, tags) values
  ('ht-q1', 'MCQ', 5, 'tieng-viet', 'nhan-biet', '{"text":"Lúa chín màu gì?"}', '{"options":[{"id":"a","text":"Vàng"},{"id":"b","text":"Xanh"}]}', '{kn:tim,muc:1}'),
  ('ht-q2', 'MCQ', 5, 'tieng-viet', 'ket-noi', '{"text":"Vì sao cả làng vui?"}', '{"options":[{"id":"a","text":"Được mùa"},{"id":"b","text":"Mưa to"}]}', '{kn:suy}'),
  ('ht-q3', 'MCQ', 5, 'tieng-viet', 'van-dung', '{"text":"Em thích hình ảnh nào?"}', '{"options":[{"id":"a","text":"Cánh đồng"},{"id":"b","text":"Con trâu"}]}', '{kn:danh}');
insert into v2.item_keys (item_id, key) values ('ht-q1', '{"correct":"a"}'), ('ht-q2', '{"correct":"a"}'), ('ht-q3', '{"correct":"a"}');

-- ---------- 1. Đếm đoạn / khổ (giống passageBlocks) ----------
select is(v2._passage_block_count(E'Khổ một dòng 1\nKhổ một dòng 2\n\nKhổ hai\n\n\n  \nKhổ ba', 'tho'), 3, 'thơ: 3 khổ (nhiều dòng trống vẫn là một chỗ ngắt)');
select is(v2._passage_block_count(E'Đoạn 1.\n\n  Đoạn 2.  \n', 'van-xuoi'), 2, 'văn xuôi: bỏ dòng trống');
select is(v2._evidence_clean('{"blocks":[]}', 3), null, 'bằng chứng rỗng → bỏ');

-- ---------- 2. GV lưu bài đọc có Em cần biết, khởi động, bằng chứng ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d341-0000-0000-0000-000000000001","role":"authenticated"}', true);
create temporary table ht (k text, j jsonb) on commit drop;
grant all on ht to authenticated, service_role;
insert into ht select 'p', v2.passage_save(jsonb_build_object(
  'title', 'Mùa gặt', 'genre', 'van-xuoi', 'grade', 5, 'body', E'Sáng sớm, cả làng ra đồng.\nLúa chín vàng, thơm khắp cánh đồng.\nAi cũng vui vì được mùa.',
  'glossary', '[{"term":"được mùa","meaning":"thu hoạch nhiều"},{"term":"gặt","meaning":"cắt lúa chín"}]'::jsonb,
  'background', '  Gặt lúa là cắt lúa chín đem về nhà.  ', 'warmup', true,
  'itemIds', '["ht-q1","ht-q2","ht-q3"]'::jsonb,
  'evidence', '{"ht-q1":{"blocks":[2,2,9,"x"],"quote":"  Lúa   chín vàng  "},"ht-q2":{"blocks":[]},"ht-q3":{"blocks":[3,1]},"ht-zz":{"blocks":[1]}}'::jsonb));
select is((select j ->> 'background' from ht where k = 'p'), 'Gặt lúa là cắt lúa chín đem về nhà.', 'lưu "Em cần biết" (bỏ khoảng trắng thừa)');
select is((select (j ->> 'warmup')::boolean from ht where k = 'p'), true, 'lưu khởi động từ ngữ');
select is((select j -> 'evidence' -> 'ht-q1' from ht where k = 'p'), '{"blocks":[2],"quote":"Lúa chín vàng"}'::jsonb,
  'bằng chứng: bỏ đoạn trùng / ngoài bài / không phải số; câu trích gộp khoảng trắng');
select is((select j -> 'evidence' -> 'ht-q3' -> 'blocks' from ht where k = 'p'), '[1,3]'::jsonb, 'đoạn sắp tăng dần');
select ok((select not (j -> 'evidence' ? 'ht-q2') and not (j -> 'evidence' ? 'ht-zz') from ht where k = 'p'),
  'bỏ bằng chứng rỗng và câu không thuộc bài đọc');
select throws_ok($$ select v2.passage_save(jsonb_build_object('title', 'X', 'grade', 5, 'body', 'Một đoạn.', 'background', repeat('a', 601))) $$,
  '22023', null, '"Em cần biết" quá 600 kí tự bị từ chối');
select throws_ok($$ select v2.passage_save(jsonb_build_object('title', 'X', 'grade', 5, 'body', 'Một đoạn.', 'evidence', '[1]'::jsonb)) $$,
  '22023', null, 'bằng chứng phải là object');
-- Sửa bài: bỏ khởi động, xoá Em cần biết
insert into ht select 'p2', v2.passage_save((select j from ht where k = 'p') || '{"warmup":false,"background":""}');
select ok((select not (j ? 'warmup') and not (j ? 'background') from ht where k = 'p2'), 'tắt khởi động, xoá Em cần biết');
select is((select j -> 'evidence' -> 'ht-q1' ->> 'quote' from ht where k = 'p2'), 'Lúa chín vàng', 'sửa bài vẫn giữ bằng chứng');
insert into ht select 'p3', v2.passage_save((select j from ht where k = 'p') || '{"warmup":true,"background":"Gặt lúa là cắt lúa chín."}');
select is((select j -> 'evidence' -> 'ht-q1' ->> 'quote' from v2.passage_list(5, null) l, jsonb_array_elements(l) e(j) where j ->> 'title' = 'Mùa gặt'),
  'Lúa chín vàng', 'thầy/cô xem danh sách: có câu trích');

-- Gói + bài giao (cho xem đáp án sau mỗi lần) và bài giao không cho xem đáp án
insert into ht select 'pk', v2.qpack_save('{"title":"Đọc hiểu: Mùa gặt","subject":"tieng-viet","grade":5,"topics":["Đọc hiểu"],"itemIds":["ht-q1","ht-q2","ht-q3"]}');
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, created_by, settings)
select 'ht-a1', 'qpack', j ->> 'id', 'Mùa gặt', 'ht-5a', now() - interval '1 hour', now() + interval '3 days', '0000d341-0000-0000-0000-000000000001'::uuid, '{"maxAttempts":3,"reveal":"each"}'::jsonb
from ht where k = 'pk'
union all
select 'ht-a2', 'qpack', j ->> 'id', 'Mùa gặt (kiểm tra)', 'ht-5a', now() - interval '1 hour', now() + interval '3 days', '0000d341-0000-0000-0000-000000000001'::uuid, '{"maxAttempts":3,"reveal":"never"}'::jsonb
from ht where k = 'pk';
reset role;

-- ---------- 3. HS đang làm: chỉ số đoạn, không có câu trích ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d342-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into ht select 'hs', v2.passages_for_items(array['ht-q1']);
select is((select j -> 0 -> 'evidence' from ht where k = 'hs'), '{"ht-q1":{"blocks":[2]},"ht-q3":{"blocks":[1,3]}}'::jsonb,
  'HS nhận số đoạn của bằng chứng, không có câu trích');
select is((select j -> 0 ->> 'background' from ht where k = 'hs'), 'Gặt lúa là cắt lúa chín.', 'HS thấy "Em cần biết"');
select is((select (j -> 0 ->> 'warmup')::boolean from ht where k = 'hs'), true, 'HS nhận khởi động từ ngữ');
select ok((select not (j -> 0 ? 'note') from ht where k = 'hs'), 'HS không nhận ghi chú của thầy/cô');
insert into ht select 'r1', v2.qpack_start('ht-a1');
insert into ht select 'r2', v2.qpack_start('ht-a2');
reset role;
set local role service_role;
insert into ht select 'rec', v2.qpack_record_results((select (j ->> 'attemptId')::uuid from ht where k = r),
  '[{"itemId":"ht-q1","type":"MCQ","answered":true,"correct":true,"fraction":1,"earned":3.33,"points":3.33},
    {"itemId":"ht-q2","type":"MCQ","answered":true,"correct":false,"fraction":0,"earned":0,"points":3.33},
    {"itemId":"ht-q3","type":"MCQ","answered":true,"correct":false,"fraction":0.5,"earned":1.67,"points":3.34}]', 5, 1, 2, 0)
from unnest(array['r1', 'r2']) r;
reset role;

-- ---------- 4. Kết quả: câu trích chỉ khi được xem đáp án ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d342-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.qpack_result((select (j ->> 'attemptId')::uuid from ht where k = 'r1')) -> 'evidence' -> 'ht-q1',
  '{"blocks":[2],"quote":"Lúa chín vàng"}'::jsonb, 'được xem đáp án: có đoạn và câu trích');
select ok(not (v2.qpack_result((select (j ->> 'attemptId')::uuid from ht where k = 'r1')) -> 'evidence' ? 'ht-zz'), 'chỉ bằng chứng của câu trong bài');
select ok(not (v2.qpack_result((select (j ->> 'attemptId')::uuid from ht where k = 'r2')) ? 'evidence'), 'không cho xem đáp án: không có bằng chứng');

-- ---------- 5. Báo cáo bài giao: kết quả từng câu của lần làm tốt nhất ----------
select set_config('request.jwt.claims', '{"sub":"0000d341-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into ht select 'rp', v2.qpack_report('ht-a1');
select is((select s -> 'bestItems' from ht, jsonb_array_elements(j -> 'students') s where k = 'rp' and s ->> 'name' = 'Khang'),
  '{"ht-q1":1,"ht-q2":0,"ht-q3":0.5}'::jsonb, 'báo cáo: kết quả từng câu của Khang');
select ok((select not (s ? 'bestItems') from ht, jsonb_array_elements(j -> 'students') s where k = 'rp' and s ->> 'name' = 'Ngân'),
  'em chưa làm: không có bestItems');
select is((select jsonb_array_length(j -> 'students') from ht where k = 'rp'), 2, 'báo cáo vẫn đủ 2 em');

-- ---------- 6. Hồ sơ học sinh: kĩ năng đọc ----------
insert into ht select 'sr', v2.student_results('0000d342-0000-0000-0000-000000000001');
select is((select j -> 'skills' from ht where k = 'sr'),
  '[{"skill":"tim","total":2,"score":2},{"skill":"suy","total":2,"score":0},{"skill":"danh","total":2,"score":1}]'::jsonb,
  'kĩ năng đọc gộp lần tốt nhất của mỗi bài giao (2 bài giao)');
select is((select j -> 'skills' from (select v2.student_results('0000d342-0000-0000-0000-000000000002') j) x), '[]'::jsonb, 'em chưa làm: chưa có kĩ năng');
reset role;

select * from finish();
rollback;
