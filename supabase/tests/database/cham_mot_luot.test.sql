-- pgTAP: SQL 65 — em làm nhiều lượt: chấm câu viết ở một lượt là bài đã chấm (gói câu hỏi, đề kiểm tra, bài viết).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(32);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f651-0000-0000-0000-000000000001', 'ml-gv@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000f652-0000-0000-0000-000000000001', 'mlan@openlms.edu', '{"role":"student","name":"An"}'),
  ('0000f652-0000-0000-0000-000000000002', 'mlbinh@openlms.edu', '{"role":"student","name":"Bình"}'),
  ('0000f652-0000-0000-0000-000000000003', 'mlchi@openlms.edu', '{"role":"student","name":"Chi"}');
insert into v2.classes (id, name, grade, teacher_id) values ('ml-5a', '5A', 5, '0000f651-0000-0000-0000-000000000001');
update v2.profiles set grade = 5, class_id = 'ml-5a' where id::text like '0000f652%';
insert into v2.class_members (class_id, user_id, role) select 'ml-5a', id, 'student' from v2.profiles where id::text like '0000f652%' on conflict do nothing;
create or replace function pg_temp.la(p uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true); $$;

-- ---------- 1. Gói câu hỏi ----------
insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('ml-v1', 'OPEN_RESPONSE', 5, 'tieng-viet', '{"text":"Viết 1"}', '{}'), ('ml-v2', 'OPEN_RESPONSE', 5, 'tieng-viet', '{"text":"Viết 2"}', '{}');
insert into v2.qpacks (id, title, subject, grade, item_ids, created_by) values ('0000f653-0000-0000-0000-000000000001', 'Gói viết', 'tieng-viet', 5, '{ml-v1,ml-v2}', '0000f651-0000-0000-0000-000000000001');
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, created_by, settings) values
  ('ml-a1', 'qpack', '0000f653-0000-0000-0000-000000000001', 'Gói viết', 'ml-5a', now() - interval '1 hour', now() + interval '3 days', '0000f651-0000-0000-0000-000000000001', '{"maxAttempts":3,"reveal":"each"}');
create or replace function pg_temp.kq(a text, b text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('itemId', i, 'type', 'OPEN_RESPONSE', 'answered', true, 'correct', s = 'cham', 'fraction', case when s = 'cham' then 1 else 0 end, 'earned', case when s = 'cham' then 5 else 0 end, 'points', 5)
    || case when s = 'cho' then '{"pending":true}'::jsonb else '{"manual":true}'::jsonb end) from (values ('ml-v1', a), ('ml-v2', b)) x(i, s)
$$;
insert into v2.qpack_attempts (id, assignment_id, pack_id, student_id, attempt_no, item_ids, submitted_at, status, score, correct, wrong, skipped, results) values
  ('0000f654-0000-0000-0000-000000000001', 'ml-a1', '0000f653-0000-0000-0000-000000000001', '0000f652-0000-0000-0000-000000000001', 1, '{ml-v1,ml-v2}', now() - interval '50 minutes', 'submitted', 0, 0, 0, 0, pg_temp.kq('cho', 'cho')),
  ('0000f654-0000-0000-0000-000000000002', 'ml-a1', '0000f653-0000-0000-0000-000000000001', '0000f652-0000-0000-0000-000000000001', 2, '{ml-v1,ml-v2}', now() - interval '40 minutes', 'submitted', 0, 0, 0, 0, pg_temp.kq('cho', 'cham')),
  ('0000f654-0000-0000-0000-000000000003', 'ml-a1', '0000f653-0000-0000-0000-000000000001', '0000f652-0000-0000-0000-000000000001', 3, '{ml-v1,ml-v2}', now() - interval '30 minutes', 'submitted', 0, 0, 0, 0, pg_temp.kq('cho', 'cho'));
create or replace function pg_temp.em(p uuid) returns jsonb language sql as $$ select s from jsonb_array_elements(v2.qpack_report('ml-a1') -> 'students') s where s ->> 'studentId' = p::text $$;

set local role authenticated;
select pg_temp.la('0000f651-0000-0000-0000-000000000001');
select is((pg_temp.em('0000f652-0000-0000-0000-000000000001') ->> 'pending')::int, 1, 'chờ chấm = số câu của lượt ít câu chờ nhất, không cộng dồn 5 câu của ba lượt');
select ok(not (pg_temp.em('0000f652-0000-0000-0000-000000000001') ? 'gradedNo'), 'chưa lượt nào chấm đủ');
select ok(not (pg_temp.em('0000f652-0000-0000-0000-000000000002') ? 'pending'), 'em chưa làm thì không báo chờ chấm');
select lives_ok($$ select v2.qpack_grade_items('0000f654-0000-0000-0000-000000000002', '{"ml-v1":{"fraction":0.5}}') $$, 'GV chấm nốt câu còn lại của lượt 2');
select ok(not (pg_temp.em('0000f652-0000-0000-0000-000000000001') ? 'pending'), 'chấm đủ một lượt: cả bài hết chờ chấm');
select is((pg_temp.em('0000f652-0000-0000-0000-000000000001') ->> 'gradedNo')::int, 2, 'báo lượt đã chấm');
select is((select jsonb_object_agg(r ->> 'attemptNo', coalesce(r ->> 'graded', '0') || '/' || coalesce(r ->> 'pending', '0')) from jsonb_array_elements(v2.qpack_student_attempts('ml-a1', '0000f652-0000-0000-0000-000000000001')) r),
  '{"1":"0/2","2":"2/0","3":"0/2"}', 'từng lượt vẫn ghi rõ mấy câu đã chấm, mấy câu chưa');
select is((select (p ->> 'gradedNo')::int from jsonb_array_elements(v2.student_results('0000f652-0000-0000-0000-000000000001') -> 'packs') p where p ->> 'assignmentId' = 'ml-a1'), 2, 'hồ sơ học sinh cũng báo lượt đã chấm');
select ok((select not (p ? 'pending') from jsonb_array_elements(v2.student_results('0000f652-0000-0000-0000-000000000001') -> 'packs') p where p ->> 'assignmentId' = 'ml-a1'), 'hồ sơ học sinh hết báo chờ chấm');
select is((v2.qpack_result('0000f654-0000-0000-0000-000000000003') ->> 'gradedNo')::int, 2, 'mở lượt 3 (chưa chấm) vẫn biết bài đã chấm ở lượt 2');
select is((v2.qpack_result('0000f654-0000-0000-0000-000000000003') ->> 'pending')::int, 2, 'lượt 3 còn nguyên 2 câu, GV muốn chấm thêm vẫn được');
select pg_temp.la('0000f652-0000-0000-0000-000000000001');
select is((v2.qpack_result('0000f654-0000-0000-0000-000000000003') ->> 'gradedNo')::int, 2, 'học sinh cũng biết phần viết đã chấm ở lượt 2');
reset role;
select is(v2._qpack_written_graded('[{"itemId":"x","type":"MCQ","manual":true},{"itemId":"y","type":"OPEN_RESPONSE"}]'), 0, 'GV sửa điểm câu máy chấm không tính là đã chấm câu viết');
select is(v2._qpack_written_graded(null), 0, 'chưa có kết quả thì là 0');
select ok(not has_function_privilege('authenticated', 'v2._qpack_mark(text, uuid)', 'execute') and not has_function_privilege('authenticated', 'v2._exam_skip(v2.exam_attempts)', 'execute')
  and not has_function_privilege('authenticated', 'v2._exam_counted(text, uuid)', 'execute'), 'hàm nội bộ không gọi thẳng được');

-- ---------- 2. Đề kiểm tra ----------
insert into v2.exams (id, title, subject, grade, term_id, class_id, open_at, close_at, status, online_variants, rows, paper, essays, max_attempts, results_policy) values
  ('ml-e1', 'Tiếng Việt', 'tieng-viet', 5, 'CK1', 'ml-5a', now() - interval '2 days', now() + interval '1 day', 'published', 'A', '[]', '{"A":[],"B":[]}',
   '[{"id":"tl1","prompt":"Tả cơn mưa","points":10,"allowText":true,"allowFiles":false}]', 2, 'immediate');
insert into v2.exam_attempts (id, exam_id, student_id, attempt_no, variant, seed, started_at, deadline_at, submitted_at, status, score, max_score, score10, results, essay_grades, essay_pending) values
  ('0000f655-0000-0000-0000-000000000011', 'ml-e1', '0000f652-0000-0000-0000-000000000001', 1, 'A', 1, now() - interval '5 hours', now() + interval '1 hour', now() - interval '5 hours', 'submitted', 0, 10, null, '[]', '{}', true),
  ('0000f655-0000-0000-0000-000000000012', 'ml-e1', '0000f652-0000-0000-0000-000000000001', 2, 'A', 2, now() - interval '4 hours', now() + interval '1 hour', now() - interval '4 hours', 'submitted', 0, 10, null, '[]', '{}', true),
  -- Bình: lượt 2 đã chấm, thầy/cô cho làm lại, lượt 3 mới nộp
  ('0000f655-0000-0000-0000-000000000022', 'ml-e1', '0000f652-0000-0000-0000-000000000002', 2, 'A', 3, now() - interval '4 hours', now() + interval '1 hour', now() - interval '4 hours', 'submitted', 6, 10, 6, '[]',
   jsonb_build_object('tl1', jsonb_build_object('points', 6, 'gradedAt', now() - interval '3 hours')), false),
  ('0000f655-0000-0000-0000-000000000023', 'ml-e1', '0000f652-0000-0000-0000-000000000002', 3, 'A', 4, now() - interval '2 hours', now() + interval '1 hour', now() - interval '2 hours', 'submitted', 0, 10, null, '[]', '{}', true);
set local role authenticated;
select pg_temp.la('0000f651-0000-0000-0000-000000000001');
create or replace function pg_temp.diem(p uuid) returns jsonb language sql as $$ select a from jsonb_array_elements(v2.exam_stats('ml-5a') -> 'attempts') a where a ->> 'examId' = 'ml-e1' and a ->> 'studentId' = p::text $$;
create or replace function pg_temp.hoso(p uuid) returns jsonb language sql as $$ select e from jsonb_array_elements(v2.student_results(p) -> 'exams') e where e ->> 'examId' = 'ml-e1' $$;
select is((pg_temp.hoso('0000f652-0000-0000-0000-000000000001') ->> 'attemptNo')::int, 2, 'chưa chấm lượt nào: lấy lượt mới nhất');
select is(pg_temp.hoso('0000f652-0000-0000-0000-000000000001') ->> 'essayPending', 'true', 'và báo chờ chấm');
select lives_ok($$ select v2.exam_grade_essays('0000f655-0000-0000-0000-000000000011', '{"tl1":{"points":8}}') $$, 'GV chọn chấm lượt 1');
select is((pg_temp.hoso('0000f652-0000-0000-0000-000000000001') ->> 'attemptNo')::int, 1, 'điểm lấy theo lượt đã chấm');
select is((pg_temp.hoso('0000f652-0000-0000-0000-000000000001') ->> 'score10')::int, 8, 'điểm của lượt 1');
select ok(coalesce(pg_temp.hoso('0000f652-0000-0000-0000-000000000001') ->> 'essayPending', 'false') = 'false', 'hết báo chờ chấm dù lượt 2 chưa chấm');
select is((pg_temp.diem('0000f652-0000-0000-0000-000000000001') ->> 'score10')::int, 8, 'thống kê lớp lấy lượt đã chấm');
select is((select (a ->> 'score10')::int from jsonb_array_elements(v2.exam_stats_student('0000f652-0000-0000-0000-000000000001') -> 'attempts') a where a ->> 'examId' = 'ml-e1'), 8, 'thống kê một em lấy lượt đã chấm');
select is((select (s ->> 'score10')::int from jsonb_array_elements(v2.exam_scores('0000f652-0000-0000-0000-000000000001')) s where s ->> 'examId' = 'ml-e1'), 8, 'điểm đưa sang sổ điểm');
select is((pg_temp.hoso('0000f652-0000-0000-0000-000000000002') ->> 'attemptNo')::int, 3, 'lượt thầy/cô cho làm lại sau khi đã chấm thì vẫn là lượt đang tính');
select is(pg_temp.hoso('0000f652-0000-0000-0000-000000000002') ->> 'essayPending', 'true', 'và vẫn chờ chấm');
select lives_ok($$ select v2.exam_grade_essays('0000f655-0000-0000-0000-000000000022', '{"tl1":{"points":7}}') $$, 'GV xem lại và chấm lại lượt 2 sau khi em nộp lượt 3');
select is((pg_temp.hoso('0000f652-0000-0000-0000-000000000002') ->> 'score10')::int, 7, 'chấm lượt cũ sau lúc em nộp lượt làm lại: lấy lượt vừa chấm');
select lives_ok($$ select v2.exam_grade_essays('0000f655-0000-0000-0000-000000000012', '{"tl1":{"points":5}}') $$, 'GV chấm thêm lượt 2 của An');
select is((pg_temp.hoso('0000f652-0000-0000-0000-000000000001') ->> 'score10')::int, 5, 'chấm nhiều lượt thì lấy lượt mới nhất');
select pg_temp.la('0000f652-0000-0000-0000-000000000002');
select is((select (r ->> 'score10') || '|' || (r ->> 'attemptNo') || '|' || (r ->> 'attempts') from v2.exam_my_result('ml-e1') r), '7|2|2', 'học sinh xem đúng điểm của lượt được tính, biết là lượt nào');
reset role;

-- ---------- 3. Bài viết ----------
insert into v2.rubrics (id, title, subject, grade, criteria, max_score, owner_id) values
  ('ml-r1', 'Tiêu chí', 'tieng-viet', 5, '[{"id":"c1","label":"Nội dung","points":10}]', 10, '0000f651-0000-0000-0000-000000000001');
insert into v2.work_tasks (id, title, prompt, subject, grade, rubric_id, class_id, created_by) values
  ('ml-w1', 'Tả mẹ', '{"text":"Tả mẹ"}', 'tieng-viet', 5, 'ml-r1', 'ml-5a', '0000f651-0000-0000-0000-000000000001');
insert into v2.submissions (id, task_id, student_id, class_id, kind, text, submitted_by, status) values
  ('0000f656-0000-0000-0000-000000000001', 'ml-w1', '0000f652-0000-0000-0000-000000000001', 'ml-5a', 'text', 'a', 'student', 'approved'),
  ('0000f656-0000-0000-0000-000000000002', 'ml-w1', '0000f652-0000-0000-0000-000000000001', 'ml-5a', 'text', 'b', 'student', 'graded'),
  ('0000f656-0000-0000-0000-000000000003', 'ml-w1', '0000f652-0000-0000-0000-000000000002', 'ml-5a', 'text', 'c', 'student', 'needs-review'),
  ('0000f656-0000-0000-0000-000000000004', 'ml-w1', '0000f652-0000-0000-0000-000000000003', 'ml-5a', 'text', 'd', 'student', 'returned');
set local role authenticated;
select pg_temp.la('0000f651-0000-0000-0000-000000000001');
select is((select (x ->> 'review')::int from jsonb_array_elements(v2.today_work(array['ml-5a'])) x), 1, 'bài viết: đã duyệt một bản thì bản khác của em thôi báo chờ');
reset role;
select * from finish();
rollback;
