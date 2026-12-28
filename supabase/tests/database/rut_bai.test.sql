-- pgTAP: SQL 51 — rút bài đã giao lại rồi hiện lại: ai rút được, ai còn thấy, kết quả còn nguyên.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(41);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000051-0000-0000-0000-000000000001', 'r-ad@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00000051-0000-0000-0000-000000000002', 'r-cn@test.local', '{"role":"teacher","name":"Cô Chủ Nhiệm"}'),
  ('00000051-0000-0000-0000-000000000003', 'r-cd@test.local', '{"role":"teacher","name":"Thầy Cùng Dạy"}'),
  ('00000051-0000-0000-0000-000000000004', 'r-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000051-0000-0000-0000-000000000011', 'r-hs1@test.local', '{"role":"student","name":"Em Một"}'),
  ('00000051-0000-0000-0000-000000000012', 'r-hs2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000051-0000-0000-0000-000000000021', 'r-ph@test.local', '{"role":"parent","name":"Mẹ Em Một"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000051-0000-0000-0000-000000000001', 'admin', 'Quản trị', 'r.ad', null),
  ('00000051-0000-0000-0000-000000000002', 'teacher', 'Cô Chủ Nhiệm', 'r.cn', null),
  ('00000051-0000-0000-0000-000000000003', 'teacher', 'Thầy Cùng Dạy', 'r.cd', null),
  ('00000051-0000-0000-0000-000000000004', 'teacher', 'Cô Lớp Khác', 'r.lk', null),
  ('00000051-0000-0000-0000-000000000011', 'student', 'Em Một', 'r.hs1', 5),
  ('00000051-0000-0000-0000-000000000012', 'student', 'Em Hai', 'r.hs2', 5),
  ('00000051-0000-0000-0000-000000000021', 'parent', 'Mẹ Em Một', 'r.ph', null)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('r51-a', 'R51A', 5, '00000051-0000-0000-0000-000000000002'), ('r51-b', 'R51B', 4, '00000051-0000-0000-0000-000000000004');
insert into v2.class_members (class_id, user_id, role) values
  ('r51-a', '00000051-0000-0000-0000-000000000002', 'teacher'), ('r51-a', '00000051-0000-0000-0000-000000000003', 'teacher'),
  ('r51-b', '00000051-0000-0000-0000-000000000004', 'teacher'),
  ('r51-a', '00000051-0000-0000-0000-000000000011', 'student'), ('r51-a', '00000051-0000-0000-0000-000000000012', 'student');
update v2.profiles set class_id = 'r51-a' where id in ('00000051-0000-0000-0000-000000000011', '00000051-0000-0000-0000-000000000012');
insert into v2.guardian_links (parent_id, student_id) values ('00000051-0000-0000-0000-000000000021', '00000051-0000-0000-0000-000000000011');
insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('r51-q1', 'MCQ', 5, 'toan', '{"text":"1 + 1 = ?"}', '{"options":[{"id":"a","text":"2"},{"id":"b","text":"3"}]}');
insert into v2.item_keys (item_id, key) values ('r51-q1', '{"correct":"a"}');
insert into v2.lessons (id, title, grade, subject, status, owner_id) values ('r51-bai', 'Bài lớp 3', 3, 'toan', 'published', '00000051-0000-0000-0000-000000000002');
insert into v2.qpacks (id, title, subject, grade, topics, item_ids, created_by) values
  ('00000051-0000-0000-0000-0000000000a1', 'Gói thử', 'toan', 5, '{Số}', '{r51-q1}', '00000051-0000-0000-0000-000000000002');
-- a1: gói câu hỏi cả lớp · a2: bài giảng khối khác, chỉ em Một
insert into v2.assignments (id, target_type, target_id, title, class_id, student_ids, open_at, due_at, created_by) values
  ('r51-a1', 'qpack', '00000051-0000-0000-0000-0000000000a1', 'Gói tuần 1', 'r51-a', '{}', now() - interval '1 day', now() + interval '1 day', '00000051-0000-0000-0000-000000000002'),
  ('r51-a2', 'lesson', 'r51-bai', 'Bài ôn', 'r51-a', '{00000051-0000-0000-0000-000000000011}', now() - interval '1 day', now() + interval '1 day', '00000051-0000-0000-0000-000000000002');
insert into v2.qpack_attempts (assignment_id, pack_id, student_id, attempt_no, item_ids, status, submitted_at, score, correct, wrong, skipped, results) values
  ('r51-a1', '00000051-0000-0000-0000-0000000000a1', '00000051-0000-0000-0000-000000000011', 1, '{r51-q1}', 'submitted', now() - interval '2 hours', 8, 1, 0, 0, '[]');
-- em Hai đang làm dở lúc thầy/cô rút
insert into v2.qpack_attempts (id, assignment_id, pack_id, student_id, attempt_no, item_ids, status) values
  ('00000051-0000-0000-0000-0000000000b2', 'r51-a1', '00000051-0000-0000-0000-0000000000a1', '00000051-0000-0000-0000-000000000012', 1, '{r51-q1}', 'in-progress');
create function pg_temp.ai(p text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000051-0000-0000-0000-0000000000' || p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.thay() returns bigint language sql as $$ select count(*) from v2.assignments where class_id = 'r51-a' $$;

select ok(not has_function_privilege('anon', 'v2.assignment_withdraw(text,boolean)', 'execute'), 'khách không gọi được');
select ok(not has_function_privilege('authenticated', 'v2._qpack_applies(v2.assignments,uuid)', 'execute')
      and not has_function_privilege('authenticated', 'v2._qpack_student_asg(text)', 'execute')
      and not has_function_privilege('authenticated', 'v2._asg_students(v2.assignments)', 'execute'), 'hàm phụ không gọi thẳng được');

set local role authenticated;
select pg_temp.ai('11');
select is(pg_temp.thay(), 2::bigint, 'trước khi rút: em thấy 2 bài');
select ok(v2.can_read_lesson('r51-bai'), 'em đọc được bài khối khác vì được giao');
select throws_ok($$ select v2.assignment_withdraw('r51-a1') $$, '42501', null, 'học sinh không rút được');
select pg_temp.ai('21');
select is(pg_temp.thay(), 2::bigint, 'phụ huynh thấy 2 bài của con');
select throws_ok($$ select v2.assignment_withdraw('r51-a1') $$, '42501', null, 'phụ huynh không rút được');
select pg_temp.ai('04');
select throws_ok($$ select v2.assignment_withdraw('r51-a1') $$, '42501', null, 'giáo viên lớp khác không rút được');
select throws_ok($$ select v2.assignment_withdraw('khong-co') $$, '42501', null, 'bài không có');

-- chủ nhiệm rút cả hai
select pg_temp.ai('02');
select is((v2.today_work('{r51-a}') -> 0 ->> 'dueSoon')::int, 2, 'hai bài sắp hết hạn');
select is(v2.assignment_withdraw('r51-a1') #> '{withdrawn,studentIds}', '[]'::jsonb, 'rút bài giao cả lớp');
select is(v2.assignment_withdraw('r51-a2') #> '{withdrawn,studentIds}', '["00000051-0000-0000-0000-000000000011"]'::jsonb, 'rút bài giao riêng: nhớ em nào được giao');
select is((v2.assignment_withdraw('r51-a2') #>> '{withdrawn,by}'), '00000051-0000-0000-0000-000000000002', 'rút lần nữa không đổi gì, ghi người rút');
select is((v2.today_work('{r51-a}') -> 0 ->> 'dueSoon')::int, 0, 'bài đã rút không tính sắp hết hạn');
select is(pg_temp.thay(), 2::bigint, 'thầy/cô vẫn thấy bài đã rút');
select is(jsonb_array_length(v2.qpack_report('r51-a1') -> 'students'), 2, 'báo cáo vẫn đủ em');
select is((select (x ->> 'best')::numeric from jsonb_array_elements(v2.qpack_report('r51-a1') -> 'students') x where x ->> 'name' = 'Em Một'), 8::numeric, 'điểm còn nguyên');
select ok(v2.qpack_report('r51-a1') ? 'withdrawnAt', 'báo cáo cho biết bài đã rút');
select is((v2.student_results('00000051-0000-0000-0000-000000000011') #>> '{packs,0,best}')::numeric, 8::numeric, 'hồ sơ của em vẫn có điểm');
select is(jsonb_array_length(v2.qpack_student_attempts('r51-a1', '00000051-0000-0000-0000-000000000011')), 1, 'xem lại được bài làm');
-- sửa bài đang rút: vẫn ẩn, danh sách mới được nhớ
update v2.assignments set student_ids = '{00000051-0000-0000-0000-000000000012}', title = 'Gói tuần 1 (sửa)' where id = 'r51-a1';
select is((select withdrawn -> 'studentIds' from v2.assignments where id = 'r51-a1'), '["00000051-0000-0000-0000-000000000012"]'::jsonb, 'sửa khi đang rút: nhớ danh sách mới');
select is((select student_ids from v2.assignments where id = 'r51-a1'), '{da-rut}'::text[], 'sửa khi đang rút: vẫn ẩn');
update v2.assignments set student_ids = '{}' where id = 'r51-a1';
select throws_ok($$ update v2.assignments set withdrawn = '5' where id = 'r51-a1' $$, '23514', null, 'dữ liệu rút sai kiểu');

-- học sinh, phụ huynh
select pg_temp.ai('11');
select is(pg_temp.thay(), 0::bigint, 'em không còn thấy bài');
select throws_ok($$ select v2.start_assignment('r51-a2') $$, 'P0001', 'Thầy/cô đã rút bài này lại.', 'mở bài giảng bằng link cũ');
select throws_ok($$ select v2.qpack_start('r51-a1') $$, 'P0001', 'Thầy/cô đã rút bài này lại.', 'làm gói bằng link cũ');
select throws_ok($$ select v2.qpack_state('r51-a1') $$, 'P0001', 'Thầy/cô đã rút bài này lại.', 'xem gói bằng link cũ');
select is(v2.qpack_task_info('{r51-a1}'), '{}'::jsonb, 'không có trong nhiệm vụ hôm nay');
select ok(not v2.can_read_lesson('r51-bai'), 'bài khối khác cũng thôi hiện');
select pg_temp.ai('12');
select is(pg_temp.thay(), 0::bigint, 'em Hai cũng không thấy');
select lives_ok($$ select v2.qpack_save_answer('00000051-0000-0000-0000-0000000000b2', 'r51-q1', '"a"', 900) $$, 'em đang làm dở vẫn ghi được câu trả lời');
select pg_temp.ai('21');
select is(pg_temp.thay(), 0::bigint, 'phụ huynh cũng không thấy');

-- cùng dạy hiện lại
select pg_temp.ai('03');
select is(v2.assignment_withdraw('r51-a1', false) -> 'withdrawn', 'null'::jsonb, 'giáo viên cùng dạy hiện lại được');
select is(v2.assignment_withdraw('r51-a2', false) -> 'student_ids', '["00000051-0000-0000-0000-000000000011"]'::jsonb, 'bài giao riêng về đúng em cũ');
select is(v2.assignment_withdraw('r51-a2', false) -> 'withdrawn', 'null'::jsonb, 'hiện lại lần nữa không đổi gì');
select pg_temp.ai('11');
select is(pg_temp.thay(), 2::bigint, 'em thấy lại cả hai bài');
select is((v2.qpack_state('r51-a1') #>> '{best,score}')::numeric, 8::numeric, 'em thấy lại điểm cũ');
select is(v2.start_assignment('r51-a2') ->> 'ok', 'true', 'mở lại bài giảng được');
select pg_temp.ai('12');
select is(pg_temp.thay(), 1::bigint, 'em Hai chỉ thấy bài cả lớp');
-- quản trị
select pg_temp.ai('01');
select lives_ok($$ select v2.assignment_withdraw('r51-a1') $$, 'quản trị rút được');
select pg_temp.ai('02');
select lives_ok($$ delete from v2.assignments where id = 'r51-a1' $$, 'xoá bài đang rút được');

select * from finish();
rollback;
