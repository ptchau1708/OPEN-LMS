-- pgTAP: SQL 64 — thống kê bài kiểm tra của lớp, của từng em: đủ đề, lần làm mới nhất, em đã chuyển lớp, đúng quyền, không lộ đáp án.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(33);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f641-0000-0000-0000-000000000001', 'kt-gv@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000f641-0000-0000-0000-000000000002', 'kt-gv2@test.local', '{"role":"teacher","name":"Thầy Minh"}'),
  ('0000f641-0000-0000-0000-000000000009', 'kt-admin@test.local', '{"role":"teacher","name":"Hiệu trưởng"}'),
  ('0000f642-0000-0000-0000-000000000001', 'ktan@openlms.edu', '{"role":"student","name":"An"}'),
  ('0000f642-0000-0000-0000-000000000002', 'ktbinh@openlms.edu', '{"role":"student","name":"Bình"}'),
  ('0000f642-0000-0000-0000-000000000003', 'ktchi@openlms.edu', '{"role":"student","name":"Chi"}');
update v2.profiles set role = 'admin' where id = '0000f641-0000-0000-0000-000000000009';
insert into v2.classes (id, name, grade, teacher_id) values
  ('kt-4a', '4A', 4, '0000f641-0000-0000-0000-000000000001'), ('kt-5a', '5A', 5, '0000f641-0000-0000-0000-000000000002');
-- An học 4A rồi lên 5A; Bình ở 4A; Chi mới vào 4A hôm qua.
update v2.profiles set grade = 5, class_id = 'kt-5a' where id = '0000f642-0000-0000-0000-000000000001';
update v2.profiles set grade = 4, class_id = 'kt-4a' where id in ('0000f642-0000-0000-0000-000000000002', '0000f642-0000-0000-0000-000000000003');
delete from v2.class_members where user_id::text like '0000f642%';
insert into v2.class_members (class_id, user_id, role, joined_at) values
  ('kt-5a', '0000f642-0000-0000-0000-000000000001', 'student', now() - interval '30 days'),
  ('kt-4a', '0000f642-0000-0000-0000-000000000002', 'student', now() - interval '400 days'),
  ('kt-4a', '0000f642-0000-0000-0000-000000000003', 'student', now() - interval '1 day');
insert into v2.skills (code, subject, grade, strand, topic, text, short) select 'KT4.PS.A', 'toan', 4, strand, 'Phân số', 'Rút gọn', 'Rút gọn' from v2.skills limit 1 on conflict do nothing;
insert into v2.items (id, type, grade, subject, prompt, payload) select 'kt-i' || g, 'MCQ', 4, 'toan', '{"text":"Câu bí mật"}', '{"options":[{"id":"a","text":"1"}]}' from generate_series(1, 3) g;
insert into v2.item_keys (item_id, key) values ('kt-i1', '{"correct":"a"}');
insert into v2.item_skills (item_id, skill_code) select 'kt-i1', code from v2.skills where code = 'KT4.PS.A';
insert into v2.exams (id, title, subject, grade, term_id, class_id, open_at, close_at, status, online_variants, rows, paper, essays) values
  ('kt-e1', 'Toán tháng 9', 'toan', 4, null, 'kt-4a', now() - interval '100 days', now() - interval '99 days', 'published', 'AB', '[{"id":"PS","label":"Phân số"}]',
   '{"A":[{"id":"s1","no":1,"rowId":"PS","level":1,"qtype":"tn","points":5,"itemId":"kt-i1"},{"id":"s2","no":2,"rowId":"PS","level":3,"qtype":"tl","points":5,"itemId":"kt-i2"},{"id":"s3","no":3,"rowId":"PS","level":3,"qtype":"tl","points":5,"itemId":null}],
     "B":[{"id":"s1","no":1,"rowId":"PS","level":1,"qtype":"tn","points":5,"itemId":"kt-i3"},{"id":"s2","no":2,"rowId":"PS","level":3,"qtype":"tl","points":5,"itemId":"kt-i2"}]}', '[]'),
  ('kt-e2', 'Toán cuối kì', 'toan', 4, 'CK1', 'kt-4a', now() - interval '2 hours', now() + interval '1 day', 'published', 'A', '[]',
   '{"A":[{"id":"s1","no":1,"rowId":"tn","level":2,"qtype":"tn","points":6,"itemId":"kt-i2"}],"B":[]}', '[{"id":"tl1","prompt":"Giải bài toán","points":4,"guide":"Đáp án: 32","allowText":true,"allowFiles":false}]'),
  ('kt-e3', 'Đề nháp', 'toan', 4, null, 'kt-4a', now() - interval '2 hours', now() + interval '1 day', 'draft', 'A', '[]', '{"A":[],"B":[]}', '[]'),
  ('kt-e4', 'Đề hẹn giờ', 'toan', 4, null, 'kt-4a', now() + interval '2 hours', now() + interval '1 day', 'published', 'A', '[]', '{"A":[],"B":[]}', '[]'),
  ('kt-e5', 'Khoa học 5', 'khoa-hoc', 5, null, 'kt-5a', now() - interval '3 days', now() - interval '2 days', 'published', 'A', '[]', '{"A":[],"B":[]}', '[]');
insert into v2.exam_attempts (id, exam_id, student_id, attempt_no, variant, seed, started_at, deadline_at, submitted_at, status, score, max_score, score10, results, essay_grades, essay_pending) values
  ('0000f643-0000-0000-0000-000000000001', 'kt-e1', '0000f642-0000-0000-0000-000000000001', 1, 'A', 1, now() - interval '100 days', now() - interval '99 days', now() - interval '100 days', 'submitted', 2, 10, 2, '[{"itemId":"kt-i1","slotId":"s1","score":0.4,"correct":false}]', '{}', false),
  ('0000f643-0000-0000-0000-000000000002', 'kt-e1', '0000f642-0000-0000-0000-000000000001', 2, 'A', 2, now() - interval '100 days', now() - interval '99 days', now() - interval '100 days', 'submitted', 9, 10, 9, '[{"itemId":"kt-i1","slotId":"s1","score":1,"correct":true},{"itemId":"kt-i2","slotId":"s2","score":0.8,"correct":false}]', '{}', false),
  ('0000f643-0000-0000-0000-000000000003', 'kt-e1', '0000f642-0000-0000-0000-000000000002', 1, 'B', 3, now() - interval '100 days', now() - interval '99 days', now() - interval '100 days', 'submitted', 5, 10, 5, '[{"itemId":"kt-i3","slotId":"s1","score":1,"correct":true}]', '{}', false),
  ('0000f643-0000-0000-0000-000000000004', 'kt-e2', '0000f642-0000-0000-0000-000000000002', 1, 'A', 4, now() - interval '1 hour', now() - interval '30 minutes', now() - interval '40 minutes', 'submitted', 9, 10, 9, '[{"itemId":"kt-i2","slotId":"s1","score":1,"correct":true}]', '{"tl1":{"points":3,"comment":"Khá"}}', false);
insert into v2.exam_answers (attempt_id, item_id, response) values
  ('0000f643-0000-0000-0000-000000000002', 'kt-i1', '{"choice":"a"}'), ('0000f643-0000-0000-0000-000000000002', 'kt-i2', 'null');

create or replace function pg_temp.la(p uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true); $$;
select ok(not has_function_privilege('anon', 'v2.exam_stats(text)', 'execute'), 'chưa đăng nhập thì không gọi được thống kê lớp');
select ok(not has_function_privilege('anon', 'v2.exam_stats_student(uuid)', 'execute'), 'chưa đăng nhập thì không gọi được thống kê một em');
select ok(not has_function_privilege('authenticated', 'v2._exam_stats_exam(v2.exams)', 'execute') and not has_function_privilege('authenticated', 'v2._exam_stats_attempt(v2.exam_attempts)', 'execute'), 'hàm nội bộ không gọi thẳng được');

-- ---------- Cả lớp ----------
set local role authenticated;
select pg_temp.la('0000f641-0000-0000-0000-000000000001');
create temporary table r on commit drop as select v2.exam_stats('kt-4a') as j;
select is((select jsonb_agg(e ->> 'id' order by n) from r, jsonb_array_elements(j -> 'exams') with ordinality x(e, n)), '["kt-e1","kt-e2"]', 'đề đã giao và đã tới giờ, cũ trước; không có đề nháp, đề hẹn giờ');
select is((select jsonb_array_length(j -> 'attempts') from r), 3, 'mỗi em một lần làm ở mỗi đề');
create temporary table a on commit drop as select x from r, jsonb_array_elements(j -> 'attempts') x;
create temporary table e1 on commit drop as select x from r, jsonb_array_elements(j -> 'exams') x where x ->> 'id' = 'kt-e1';
create temporary table e2 on commit drop as select x from r, jsonb_array_elements(j -> 'exams') x where x ->> 'id' = 'kt-e2';
select is((select x ->> 'score10' from a where x ->> 'examId' = 'kt-e1' and x ->> 'studentId' = '0000f642-0000-0000-0000-000000000001'), '9', 'lấy lần làm mới nhất');
select is((select x -> 'results' from a where x ->> 'examId' = 'kt-e1' and x ->> 'studentId' = '0000f642-0000-0000-0000-000000000001'), '{"s1":1,"s2":0.8}'::jsonb, 'điểm từng câu theo ô');
select is((select (x ->> 'answered')::int from a where x ->> 'examId' = 'kt-e1' and x ->> 'studentId' = '0000f642-0000-0000-0000-000000000001'), 1, 'câu bỏ trống không tính là đã trả lời');
select is((select x -> 'essays' from a where x ->> 'examId' = 'kt-e2'), '{"tl1":3}'::jsonb, 'điểm câu tự luận dài');
select is((select jsonb_array_length(x -> 'questions') from e1), 4, 'đề A và B, bỏ ô chưa có câu');
select is((select x -> 'questions' -> 0 -> 'skills' from e1), '["KT4.PS.A"]'::jsonb, 'câu có mã kĩ năng');
select ok((select not (x -> 'questions' -> 1 ? 'skills') from e1), 'câu chưa gắn kĩ năng thì không có mục này');
select is((select jsonb_array_length(x -> 'questions') from e2), 1, 'đề chỉ dùng bản A');
select is((select x ->> 'termId' from e2), 'CK1', 'kì đánh giá của đề');
select ok((select not (x ? 'termId') from e1), 'đề thường xuyên không có kì');
select is((select x ->> 'className' from e1), '4A', 'tên lớp');
select ok((select j::text not like '%bí mật%' and j::text not like '%Đáp án%' and j::text not like '%correct%' and j::text not like '%choice%' from r), 'không có đề bài, đáp án, hướng dẫn chấm, câu trả lời');
select is((select jsonb_object_agg(s ->> 'name', coalesce(s ->> 'left', '')) from r, jsonb_array_elements(j -> 'students') s), '{"An":"true","Bình":"","Chi":""}'::jsonb, 'em đã lên lớp vẫn có trong thống kê năm cũ');
select ok((select (s ->> 'joinedAt')::timestamptz > now() - interval '2 days' from r, jsonb_array_elements(j -> 'students') s where s ->> 'name' = 'Chi'), 'có ngày vào lớp');
select throws_ok($$ select v2.exam_stats('kt-5a') $$, '42501', null, 'lớp của thầy khác thì không xem được');
select throws_ok($$ select v2.exam_stats(null) $$, '42501', null, 'thiếu lớp thì từ chối');

-- ---------- Một em ----------
select pg_temp.la('0000f641-0000-0000-0000-000000000002');
create temporary table s on commit drop as select v2.exam_stats_student('0000f642-0000-0000-0000-000000000001') as j;
select is((select jsonb_agg(e ->> 'id' order by n) from s, jsonb_array_elements(j -> 'exams') with ordinality x(e, n)), '["kt-e1","kt-e5"]', 'thầy lớp mới xem được cả bài năm cũ và bài em chưa làm');
select is((select e ->> 'classMean' from s, jsonb_array_elements(j -> 'exams') e where e ->> 'id' = 'kt-e1'), '7.00', 'trung bình của lớp tính lần làm mới nhất');
select is((select (e ->> 'classDone')::int from s, jsonb_array_elements(j -> 'exams') e where e ->> 'id' = 'kt-e1'), 2, 'số em có điểm');
select ok((select not (e ? 'classMean') and (e ->> 'classDone')::int = 0 from s, jsonb_array_elements(j -> 'exams') e where e ->> 'id' = 'kt-e5'), 'đề chưa ai làm thì không có trung bình');
select is((select jsonb_array_length(j -> 'attempts') from s), 1, 'chỉ bài của em này');
select is((select j -> 'students' from s), '[{"id":"0000f642-0000-0000-0000-000000000001","name":"An"}]'::jsonb, 'chỉ tên em này');
select throws_ok($$ select v2.exam_stats_student('0000f642-0000-0000-0000-000000000002') $$, '42501', null, 'em không thuộc lớp thầy thì không xem được');
select pg_temp.la('0000f641-0000-0000-0000-000000000001');
select is((select jsonb_agg(e ->> 'id') from jsonb_array_elements(v2.exam_stats_student('0000f642-0000-0000-0000-000000000003') -> 'exams') e), '["kt-e2"]', 'em mới vào lớp không bị tính đề đã đóng trước đó');
select pg_temp.la('0000f641-0000-0000-0000-000000000009');
select is(jsonb_array_length(v2.exam_stats('kt-5a') -> 'exams'), 1, 'quản trị xem được mọi lớp');
select is(jsonb_array_length(v2.exam_stats_student('0000f642-0000-0000-0000-000000000002') -> 'exams'), 2, 'quản trị xem được mọi em');

-- ---------- Học sinh ----------
select pg_temp.la('0000f642-0000-0000-0000-000000000002');
select throws_ok($$ select v2.exam_stats('kt-4a') $$, '42501', null, 'học sinh không xem được thống kê lớp');
select throws_ok($$ select v2.exam_stats_student('0000f642-0000-0000-0000-000000000002') $$, '42501', null, 'học sinh không xem được phần thống kê dành cho thầy/cô');
reset role;
select * from finish();
rollback;
