-- pgTAP: SQL 33 — câu "Trả lời viết" (OPEN_RESPONSE) thầy/cô chấm; chấm tay / sửa kết quả máy chấm của gói câu hỏi
-- (tính lại điểm, câu chờ chấm, nhận xét); Hồ sơ học sinh › Bài làm & kết quả (gói câu hỏi, đề kiểm tra, ôn thi).
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000d301..01 · T2 GV 5B ..02 · S1 HS 5A 0000d302..01 · S2 HS 5B ..02
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(31);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000d301-0000-0000-0000-000000000001', 'ct-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000d301-0000-0000-0000-000000000002', 'ct-gv2@test.local', '{"role":"teacher","name":"Cô Mai"}'),
  ('0000d302-0000-0000-0000-000000000001', 'ctkhang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000d302-0000-0000-0000-000000000002', 'ctngan@openlms.edu', '{"role":"student","name":"Ngân"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('ct-5a', '5A', 5, '0000d301-0000-0000-0000-000000000001'),
  ('ct-5b', '5B', 5, '0000d301-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'ct-5a' where id = '0000d302-0000-0000-0000-000000000001';
update v2.profiles set grade = 5, class_id = 'ct-5b' where id = '0000d302-0000-0000-0000-000000000002';

-- ---------- 1. Dạng câu OPEN_RESPONSE ----------
select lives_ok($$ insert into v2.items (id, type, grade, subject, difficulty, prompt, payload) values
  ('ct-q1', 'OPEN_RESPONSE', 5, 'tieng-viet', 'van-dung', '{"text":"Vì sao bạn nhỏ yêu mùa gặt?"}', '{"minWords":10}') $$,
  'ngân hàng nhận dạng câu "Trả lời viết"');
insert into v2.item_keys (item_id, key) values ('ct-q1', '{"sample":"Vì mùa gặt vui, cả làng cùng ra đồng.","criteria":"Nêu được lí do (1 điểm)."}');
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload) values
  ('ct-q2', 'MCQ', 5, 'tieng-viet', 'nhan-biet', '{"text":"Bài đọc nói về mùa nào?"}', '{"options":[{"id":"a","text":"Mùa gặt"},{"id":"b","text":"Mùa đông"}]}');
insert into v2.item_keys (item_id, key) values ('ct-q2', '{"correct":"a"}');
select throws_ok($$ insert into v2.items (id, type, grade, subject, prompt, payload) values ('ct-zz', 'ESSAY_LONG', 5, 'tieng-viet', '{"text":"x"}', '{}') $$,
  '23514', null, 'dạng lạ vẫn bị chặn');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d301-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.save_item('{"id":"ct-q3","type":"OPEN_RESPONSE","grade":5,"subject":"tieng-viet","prompt":{"text":"Em thích hình ảnh nào? Vì sao?"},"payload":{},"key":{"sample":"Em thích cánh đồng vàng."}}') ->> 'type'),
  'OPEN_RESPONSE', 'GV lưu câu "Trả lời viết" qua save_item');
create temporary table ct (k text, j jsonb) on commit drop;
grant all on ct to authenticated, service_role;
insert into ct select 'p1', v2.qpack_save('{"title":"Đọc hiểu: Mùa gặt","subject":"tieng-viet","grade":5,"topics":["Đọc hiểu"],"itemIds":["ct-q2","ct-q1"]}');
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, created_by, settings)
select 'ct-a1', 'qpack', j ->> 'id', 'Đọc hiểu: Mùa gặt', 'ct-5a', now() - interval '1 hour', now() + interval '3 days',
       '0000d301-0000-0000-0000-000000000001', '{"maxAttempts":2,"reveal":"each"}' from ct where k = 'p1';
reset role;

-- ---------- 2. HS làm, máy chấm: câu viết chờ chấm ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d302-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into ct select 'r1', v2.qpack_start('ct-a1');
select lives_ok(format($$ select v2.qpack_save_answer(%L, 'ct-q1', '{"text":"Vì mùa gặt ai cũng vui, lúa vàng thơm khắp đồng."}', 9000) $$,
  (select j ->> 'attemptId' from ct where k = 'r1')), 'HS lưu câu trả lời viết');
select ok(not exists (select 1 from ct, jsonb_array_elements(j -> 'items') e where k = 'r1' and e ? 'key'), 'HS không nhận đáp án mẫu');
reset role;
set local role service_role;
insert into ct select 'x1', v2.qpack_record_results((select (j ->> 'attemptId')::uuid from ct where k = 'r1'),
  '[{"itemId":"ct-q2","type":"MCQ","answered":true,"correct":false,"fraction":0,"earned":0,"points":5},
    {"itemId":"ct-q1","type":"OPEN_RESPONSE","answered":true,"correct":false,"fraction":0,"earned":0,"points":5,"pending":true}]', 0, 0, 1, 0);
select is((select (j ->> 'pending')::int from ct where k = 'x1'), 1, 'kết quả có 1 câu chờ chấm');
reset role;

-- ---------- 3. GV chấm tay ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d302-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($$ select v2.qpack_grade_items(%L, '{"ct-q1":{"fraction":1}}') $$, (select j ->> 'attemptId' from ct where k = 'r1')),
  '42501', null, 'HS không tự chấm');
select set_config('request.jwt.claims', '{"sub":"0000d301-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$ select v2.qpack_grade_items(%L, '{"ct-q1":{"fraction":1}}') $$, (select j ->> 'attemptId' from ct where k = 'r1')),
  'P0002', null, 'GV lớp khác không chấm được');
select set_config('request.jwt.claims', '{"sub":"0000d301-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.qpack_report('ct-a1') -> 'students' -> 0 ->> 'pending')::int, 1, 'báo cáo bài giao: Khang có 1 câu chờ chấm');
select throws_ok(format($$ select v2.qpack_grade_items(%L, '{"ct-q9":{"fraction":1}}') $$, (select j ->> 'attemptId' from ct where k = 'r1')),
  '22023', null, 'câu ngoài bài bị từ chối');
select throws_ok(format($$ select v2.qpack_grade_items(%L, '{"ct-q1":{"fraction":2}}') $$, (select j ->> 'attemptId' from ct where k = 'r1')),
  '22023', null, 'điểm câu quá trọn điểm bị từ chối');
select throws_ok(format($$ select v2.qpack_grade_items(%L, '{"ct-q1":{"fraction":"cao"}}') $$, (select j ->> 'attemptId' from ct where k = 'r1')),
  '22023', null, 'điểm câu phải là số');
-- Chấm câu viết ¾ (lẻ → làm tròn bội ¼) + nhận xét; sửa câu máy chấm sai thành đúng.
insert into ct select 'g1', v2.qpack_grade_items((select (j ->> 'attemptId')::uuid from ct where k = 'r1'),
  '{"ct-q1":{"fraction":0.7,"comment":"Ý đúng, cần viết thêm một câu."},"ct-q2":{"fraction":1}}');
select is((select (j ->> 'score')::numeric from ct where k = 'g1'), 8.8, 'tính lại điểm: 5 + ¾ × 5 = 8,75 → 8,8');
select is((select array[(j ->> 'correct')::int, (j ->> 'wrong')::int, (j ->> 'skipped')::int] from ct where k = 'g1'), array[1, 1, 0],
  'câu sửa thành đúng tính đúng; câu viết ¾ tính chưa trọn');
select ok(not ((select j from ct where k = 'g1') ? 'pending'), 'hết câu chờ chấm');
select is((select e ->> 'comment' from ct, jsonb_array_elements(j -> 'items') e where k = 'g1' and e ->> 'itemId' = 'ct-q1'),
  'Ý đúng, cần viết thêm một câu.', 'lưu nhận xét từng câu');
select is((select array[(e ->> 'fraction')::numeric, (e ->> 'earned')::numeric] from ct, jsonb_array_elements(j -> 'items') e where k = 'g1' and e ->> 'itemId' = 'ct-q1'),
  array[0.75, 3.75], 'câu viết: ¾ = 3,75 điểm');
select is((select (e ->> 'manual')::boolean from ct, jsonb_array_elements(j -> 'items') e where k = 'g1' and e ->> 'itemId' = 'ct-q2'),
  true, 'đánh dấu câu thầy/cô chấm');
select is((v2.qpack_report('ct-a1') -> 'students' -> 0 ->> 'best')::numeric, 8.8::numeric, 'điểm lưu vào lần làm (báo cáo bài giao)');
-- Về máy chấm: câu MCQ về sai (0), câu viết về chờ chấm.
insert into ct select 'g2', v2.qpack_grade_items((select (j ->> 'attemptId')::uuid from ct where k = 'r1'), '{"ct-q2":{"fraction":null},"ct-q1":{"fraction":null}}');
select is((select array[(j ->> 'score')::numeric, (j ->> 'pending')::numeric, (j ->> 'wrong')::numeric] from ct where k = 'g2'), array[0, 1, 1]::numeric[],
  'về máy chấm: 0 điểm, câu viết lại chờ chấm');
select ok(not exists (select 1 from ct, jsonb_array_elements(j -> 'items') e where k = 'g2' and (e ? 'manual' or e ? 'comment')), 'bỏ dấu chấm tay + nhận xét');
select lives_ok(format($$ select v2.qpack_grade_items(%L, '{"ct-q1":{"fraction":1,"comment":"Rất tốt!"}}') $$, (select j ->> 'attemptId' from ct where k = 'r1')),
  'chấm lại: trọn điểm câu viết');
select is((select count(*)::int from jsonb_array_elements(v2.qpack_report('ct-a1') -> 'itemStats') x where (x ->> 'correct')::int > (x ->> 'done')::int), 0,
  'tỉ lệ đúng từng câu không vượt 100% (câu chấm tay tính là đã làm)');
reset role;

-- HS xem kết quả: thấy điểm mới + nhận xét.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d302-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.qpack_result((select (j ->> 'attemptId')::uuid from ct where k = 'r1')) ->> 'score')::numeric, 5::numeric, 'HS thấy điểm sau khi thầy/cô chấm');
select is((select e ->> 'comment' from jsonb_array_elements(v2.qpack_result((select (j ->> 'attemptId')::uuid from ct where k = 'r1')) -> 'items') e
  where e ->> 'itemId' = 'ct-q1'), 'Rất tốt!', 'HS thấy nhận xét của thầy/cô');
select throws_ok($$ select v2.student_results('0000d302-0000-0000-0000-000000000001') $$, '42501', null, 'HS không gọi kết quả hồ sơ');
reset role;

-- ---------- 4. Hồ sơ học sinh › Bài làm & kết quả ----------
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, results_policy, paper) values
  ('ct-ex', 'KT cuối kì I – Tiếng Việt 5', 'tieng-viet', 5, 'ct-5a', now() - interval '2 hour', now() + interval '1 day', 'published', 'immediate',
   '{"A":[{"id":"s1","no":1,"rowId":"r","level":1,"qtype":"tn","points":10,"itemId":"ct-q2"}],"B":[{"id":"s1","no":1,"rowId":"r","level":1,"qtype":"tn","points":10,"itemId":"ct-q2"}]}');
insert into v2.onthi_sets (id, style, title, grade, subject, item_ids, minutes, points, created_by) values
  ('0000d3aa-0000-0000-0000-000000000001', 'tn', 'Trạng nguyên vòng 1', 5, 'tieng-viet', '{ct-q2}', 10, 100, '0000d301-0000-0000-0000-000000000001');
insert into v2.onthi_attempts (set_id, student_id, deadline_at, submitted_at, status, score, max_score, correct, wrong, skipped) values
  ('0000d3aa-0000-0000-0000-000000000001', '0000d302-0000-0000-0000-000000000001', now(), now() - interval '1 day', 'submitted', 60, 100, 6, 4, 0),
  ('0000d3aa-0000-0000-0000-000000000001', '0000d302-0000-0000-0000-000000000001', now(), now(), 'submitted', 90, 100, 9, 1, 0);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d301-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into ct select 'h1', v2.student_results('0000d302-0000-0000-0000-000000000001');
select is((select j -> 'packs' -> 0 ->> 'assignmentId' from ct where k = 'h1'), 'ct-a1', 'hồ sơ: có bài giao gói câu hỏi');
select is((select array[(j -> 'packs' -> 0 ->> 'attempts')::numeric, (j -> 'packs' -> 0 ->> 'best')::numeric] from ct where k = 'h1'), array[1, 5]::numeric[],
  'hồ sơ: số lần nộp + điểm cao nhất');
select is((select array[j -> 'exams' -> 0 ->> 'examId', j -> 'exams' -> 0 ->> 'status'] from ct where k = 'h1'), array['ct-ex', 'chua-lam'],
  'hồ sơ: đề kiểm tra được giao, chưa làm');
select is((select array[(j -> 'onthi' -> 0 ->> 'attempts')::numeric, (j -> 'onthi' -> 0 ->> 'best')::numeric] from ct where k = 'h1'), array[2, 90]::numeric[],
  'hồ sơ: ôn thi — 2 lần, cao nhất 90');
select set_config('request.jwt.claims', '{"sub":"0000d301-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.student_results('0000d302-0000-0000-0000-000000000001') $$, '42501', null, 'GV lớp khác không xem hồ sơ em này');
reset role;

select * from finish();
rollback;
