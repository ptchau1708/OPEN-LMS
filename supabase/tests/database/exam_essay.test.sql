-- pgTAP: SQL 31 — đề có câu tự luận dài (GV chấm): HS không thấy hướng dẫn chấm, lưu bài (chữ + tệp của mình),
-- nộp → chờ chấm (chưa có điểm thang 10), GV chấm → cộng điểm; điểm thấp nhất 0; kho tệp exam-files.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(20);

insert into auth.users (id, email, raw_user_meta_data) values
  ('000e7b00-0000-0000-0000-000000000001', 'e7-gv1@test.local', '{"role":"teacher","name":"Cô Thu"}'),
  ('000e7b00-0000-0000-0000-000000000002', 'e7-gv2@test.local', '{"role":"teacher","name":"Thầy Nam"}'),
  ('000e7c00-0000-0000-0000-000000000001', 'e7an@openlms.edu', '{"role":"student","name":"An"}'),
  ('000e7c00-0000-0000-0000-000000000002', 'e7binh@openlms.edu', '{"role":"student","name":"Bình"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('e7-4a', '4A', 4, '000e7b00-0000-0000-0000-000000000001'),
  ('e7-4b', '4B', 4, '000e7b00-0000-0000-0000-000000000002');
update v2.profiles set grade = 4, class_id = 'e7-4a' where id in ('000e7c00-0000-0000-0000-000000000001', '000e7c00-0000-0000-0000-000000000002');
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload) values
  ('e7-it1', 'MCQ', 4, 'toan', 'nhan-biet', '{"text":"1 + 1 = ?"}', '{"options":[{"id":"a","text":"2"},{"id":"b","text":"3"}]}');
insert into v2.item_keys (item_id, key) values ('e7-it1', '{"correct":"a"}');
insert into storage.buckets (id, name) values ('exam-files', 'exam-files') on conflict (id) do nothing;
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, results_policy, paper, essays) values
  ('e7-ex', 'KT Toán 4', 'toan', 4, 'e7-4a', now() - interval '1 hour', now() + interval '1 day', 'published', 'immediate',
   '{"A":[{"id":"s1","no":1,"rowId":"r","level":1,"qtype":"tn","points":6,"itemId":"e7-it1"}],"B":[{"id":"s1","no":1,"rowId":"r","level":1,"qtype":"tn","points":6,"itemId":"e7-it1"}]}',
   '[{"id":"tl1","prompt":"Giải bài toán: …","points":4,"guide":"Lời giải: 25 + 7 = 32","allowText":true,"allowFiles":true}]');

select throws_ok($$ update v2.exams set essays = '[1,2,3,4,5,6]' where id = 'e7-ex' $$, '23514', null, 'tối đa 5 câu tự luận');

-- HS An bắt đầu: có câu tự luận, KHÔNG có hướng dẫn chấm.
select set_config('request.jwt.claims', '{"sub":"000e7c00-0000-0000-0000-000000000001","role":"authenticated"}', true);
create temporary table e7 on commit drop as select v2.exam_start('e7-ex', 'session-e7-aaaa') as j;
grant select on e7 to authenticated, service_role;
set local role authenticated;
select is(jsonb_array_length((select j -> 'essays' from e7)), 1, 'phiên làm bài có câu tự luận');
select ok(not ((select j -> 'essays' -> 0 from e7) ? 'guide'), 'HS không nhận hướng dẫn chấm');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('exam-files', (select j ->> 'attemptId' from e7) || '/tl1/a.jpg') $$, 'HS tải tệp vào bài của mình');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('exam-files', gen_random_uuid()::text || '/tl1/x.jpg') $$, '42501', null, 'không tải tệp vào bài người khác');
select lives_ok($$ select v2.exam_save_essay((select (j ->> 'attemptId')::uuid from e7), 'tl1', 'Bài giải: 25 + 7 = 32 (cây)',
  jsonb_build_array(jsonb_build_object('path', (select j ->> 'attemptId' from e7) || '/tl1/a.jpg', 'name', 'trang1.jpg', 'kind', 'image', 'bytes', 120000))) $$, 'HS lưu bài tự luận');
select throws_ok($$ select v2.exam_save_essay((select (j ->> 'attemptId')::uuid from e7), 'tl1', '', '[{"path":"khac/tl1/a.jpg","kind":"image"}]') $$, '22023', null, 'tệp ngoài bài bị từ chối');
select throws_ok($$ select v2.exam_save_essay((select (j ->> 'attemptId')::uuid from e7), 'tl9', 'x', '[]') $$, '22023', null, 'câu ngoài đề bị từ chối');
select lives_ok($$ select v2.exam_save_answer((select (j ->> 'attemptId')::uuid from e7), 'e7-it1', '{"choice":"a"}', 5000, false) $$, 'trả lời câu máy chấm');

-- HS Bình không ghi được vào bài của An.
select set_config('request.jwt.claims', '{"sub":"000e7c00-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.exam_save_essay((select (j ->> 'attemptId')::uuid from e7), 'tl1', 'chép', '[]') $$, '42501', null, 'bạn khác không ghi vào bài của An');
reset role;

-- Máy chủ chấm phần trắc nghiệm (6/6) → chờ chấm tự luận.
select ok(v2.exam_record_results((select (j ->> 'attemptId')::uuid from e7),
  '[{"itemId":"e7-it1","slotId":"s1","correct":true,"score":1,"earned":6,"points":6}]', 6, 6, 10, false, '[]'), 'nộp bài, ghi điểm phần máy chấm');
select is((select array[score::text, max_score::text, coalesce(score10::text, 'null'), essay_pending::text] from v2.exam_attempts where id = (select (j ->> 'attemptId')::uuid from e7)),
  array['6.00', '10.00', 'null', 'true'], 'chưa chấm tự luận: tổng 6/10, chưa có điểm thang 10');
select set_config('request.jwt.claims', '{"sub":"000e7c00-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select (v2.exam_my_result('e7-ex') ->> 'essayPending')::boolean), true, 'HS thấy "chờ chấm phần tự luận"');

-- GV lớp khác không chấm được; GV lớp chấm 3,5/4 → 9,5/10 → 10 (0,5 làm tròn lên).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"000e7b00-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.exam_grade_essays((select (j ->> 'attemptId')::uuid from e7), '{"tl1":{"points":4}}') $$, '42501', null, 'GV lớp khác không chấm được');
select set_config('request.jwt.claims', '{"sub":"000e7b00-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.exam_grade_essays((select (j ->> 'attemptId')::uuid from e7), '{"tl1":{"points":5}}') $$, '22023', null, 'điểm quá điểm câu bị từ chối');
select is((select v2.exam_grade_essays((select (j ->> 'attemptId')::uuid from e7), '{"tl1":{"points":3.5,"comment":"Thiếu đơn vị ở đáp số."}}') ->> 'score10')::int, 10, 'GV chấm 3,5 → 9,5/10 → 10 điểm');
select ok(exists (select 1 from storage.objects where bucket_id = 'exam-files' and name like (select j ->> 'attemptId' from e7) || '/%'), 'GV xem được tệp bài tự luận của lớp');
reset role;

-- Điểm thấp nhất 0 (trước đây tối thiểu 1).
select is((select v2.exam_grade_essays((select (j ->> 'attemptId')::uuid from e7), '{"tl1":{"points":0}}') ->> 'score10')::int, 6, 'tự luận 0 điểm → 6/10');
update v2.exam_attempts set results = '[{"itemId":"e7-it1","correct":false,"earned":0,"points":6}]' where id = (select (j ->> 'attemptId')::uuid from e7);
select v2._exam_rescore((select (j ->> 'attemptId')::uuid from e7));
select is((select score10::int from v2.exam_attempts where id = (select (j ->> 'attemptId')::uuid from e7)), 0, 'không đúng câu nào → 0 điểm');
select throws_ok($$ update v2.exam_attempts set score10 = 11 where id = (select (j ->> 'attemptId')::uuid from e7) $$, '23514', null, 'điểm thang 10 không quá 10');

select * from finish();
rollback;
