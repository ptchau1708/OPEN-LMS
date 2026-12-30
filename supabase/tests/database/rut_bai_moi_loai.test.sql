-- pgTAP: SQL 54 — rút lại, hiện lại bài ôn thi, đề kiểm tra, bài viết: học sinh và phụ huynh không thấy, thầy/cô vẫn xem đủ kết quả.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(41);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000055-0000-0000-0000-000000000001', 'rl-gv@test.local', '{"role":"teacher","name":"Cô Giao"}'),
  ('00000055-0000-0000-0000-000000000002', 'rl-ta@test.local', '{"role":"teacher","name":"Thầy Cùng Lớp"}'),
  ('00000055-0000-0000-0000-000000000003', 'rl-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000055-0000-0000-0000-000000000011', 'rl-h1@test.local', '{"role":"student","name":"Em Một"}'),
  ('00000055-0000-0000-0000-000000000012', 'rl-h2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000055-0000-0000-0000-000000000021', 'rl-ph@test.local', '{"role":"parent","name":"Mẹ Em Một"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000055-0000-0000-0000-000000000001', 'teacher', 'Cô Giao', 'rl.gv', null),
  ('00000055-0000-0000-0000-000000000002', 'teacher', 'Thầy Cùng Lớp', 'rl.ta', null),
  ('00000055-0000-0000-0000-000000000003', 'teacher', 'Cô Lớp Khác', 'rl.lk', null),
  ('00000055-0000-0000-0000-000000000011', 'student', 'Em Một', 'rl.h1', 5),
  ('00000055-0000-0000-0000-000000000012', 'student', 'Em Hai', 'rl.h2', 5),
  ('00000055-0000-0000-0000-000000000021', 'parent', 'Mẹ Em Một', 'rl.ph', null)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('rl-a', 'RLA', 5, '00000055-0000-0000-0000-000000000001'), ('rl-b', 'RLB', 5, '00000055-0000-0000-0000-000000000003');
insert into v2.class_members (class_id, user_id, role) values ('rl-a', '00000055-0000-0000-0000-000000000002', 'teacher'),
  ('rl-a', '00000055-0000-0000-0000-000000000011', 'student'), ('rl-a', '00000055-0000-0000-0000-000000000012', 'student');
update v2.profiles set class_id = 'rl-a' where id in ('00000055-0000-0000-0000-000000000011', '00000055-0000-0000-0000-000000000012');
insert into v2.guardian_links (parent_id, student_id) values ('00000055-0000-0000-0000-000000000021', '00000055-0000-0000-0000-000000000011');
create function pg_temp.ai(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000055-0000-0000-0000-0000000000' || p, 'role', 'authenticated')::text, true) $$;

insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('rl-q1', 'MCQ', 5, 'toan', '{"text":"Một"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}');
insert into v2.item_keys (item_id, key) values ('rl-q1', '{"correct":"a"}');
insert into v2.onthi_sets (id, style, title, grade, subject, item_ids, minutes, points, pass_score, created_by) values
  ('00000055-0000-0000-0000-0000000000c1', 'tn', 'Vòng 1', 5, 'toan', '{rl-q1}', 5, 10, 10, '00000055-0000-0000-0000-000000000001');
insert into v2.onthi_assignments (id, title, style, grade, set_ids, targets, open_at, due_at, created_by) values
  ('00000055-0000-0000-0000-0000000000d1', 'Ôn Trạng Nguyên', 'tn', 5, '{00000055-0000-0000-0000-0000000000c1}', '[{"classId":"rl-a","studentIds":[]}]', now() - interval '1 day', now() + interval '5 hours', '00000055-0000-0000-0000-000000000001');
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, paper, results_policy, created_by) values
  ('rl-de', 'Giữa kì', 'toan', 5, 'rl-a', now() - interval '1 hour', now() + interval '1 hour', 'published', '{"A":[{"itemId":"rl-q1","points":10}],"B":[]}', 'immediate', '00000055-0000-0000-0000-000000000001');
insert into v2.exam_attempts (exam_id, student_id, attempt_no, seed, deadline_at, status, submitted_at, score, max_score, score10) values
  ('rl-de', '00000055-0000-0000-0000-000000000012', 1, 1, now(), 'submitted', now(), 10, 10, 10);
insert into v2.rubrics (id, title, subject, grade, owner_id) values ('rl-tc', 'Tiêu chí', 'tieng-viet', 5, '00000055-0000-0000-0000-000000000001');
insert into v2.work_tasks (id, title, prompt, subject, grade, rubric_id, class_id, due_at, created_by) values
  ('rl-viet', 'Viết đoạn văn', '{"text":"Kể chuyện"}', 'tieng-viet', 5, 'rl-tc', 'rl-a', now() + interval '1 day', '00000055-0000-0000-0000-000000000001');
insert into v2.submissions (task_id, student_id, class_id, kind, text) values ('rl-viet', '00000055-0000-0000-0000-000000000011', 'rl-a', 'text', 'Bài của em');

create temporary table bm_gio (v text) on commit drop;
grant all on bm_gio to authenticated;
create function pg_temp.thay(p_who text) returns text language plpgsql as $$
begin
  perform pg_temp.ai(p_who);
  return concat_ws(',',
    case when exists (select 1 from jsonb_array_elements(v2.onthi_my_assignments()) x where x ->> 'id' = '00000055-0000-0000-0000-0000000000d1' or x #>> '{assignment,id}' = '00000055-0000-0000-0000-0000000000d1') then 'onthi' end,
    case when exists (select 1 from jsonb_array_elements(v2.exam_my_list()) x where x #>> '{exam,id}' = 'rl-de') then 'exam' end,
    case when exists (select 1 from v2.work_tasks where id = 'rl-viet') then 'work' end);
end $$;

set local role authenticated;
select is(pg_temp.thay('11'), 'onthi,exam,work', 'lúc đầu em thấy cả ba loại bài');

-- ---------- quyền rút ----------
select throws_ok($$select v2.given_withdraw('exam', 'rl-de')$$, '42501', null, 'học sinh không rút được');
select pg_temp.ai('03');
select throws_ok($$select v2.given_withdraw('exam', 'rl-de')$$, '42501', null, 'cô lớp khác không rút được đề');
select throws_ok($$select v2.given_withdraw('work', 'rl-viet')$$, '42501', null, 'cô lớp khác không rút được bài viết');
select throws_ok($$select v2.given_withdraw('onthi', '00000055-0000-0000-0000-0000000000d1')$$, '42501', null, 'cô lớp khác không rút được bài ôn thi');
select pg_temp.ai('02');
select throws_ok($$select v2.given_withdraw('onthi', '00000055-0000-0000-0000-0000000000d1')$$, '42501', null, 'ôn thi: chỉ người giao rút được');
select throws_ok($$select v2.given_withdraw('khac', 'x')$$, '22023', null, 'loại lạ thì báo lỗi');
select throws_ok($$select v2.given_withdraw('onthi', 'khong-phai-ma')$$, '42501', null, 'mã sai thì báo không tìm thấy');

-- ---------- rút ----------
select pg_temp.ai('01');
select ok(v2.given_withdraw('onthi', '00000055-0000-0000-0000-0000000000d1') ? 'withdrawnAt', 'rút bài ôn thi');
select ok(v2.given_withdraw('exam', 'rl-de') ->> 'withdrawnAt' is not null, 'rút đề kiểm tra');
select ok(v2.given_withdraw('work', 'rl-viet') ->> 'withdrawnAt' is not null, 'rút bài viết');
select is(pg_temp.thay('11'), '', 'em không còn thấy bài nào');
select throws_ok($$select v2.onthi_start('00000055-0000-0000-0000-0000000000c1', '00000055-0000-0000-0000-0000000000d1')$$, 'P0002', null, 'em không mở được bài ôn thi đã rút');
select throws_ok($$select v2.exam_start('rl-de', 'phien-lam-bai-1')$$, 'P0002', null, 'em không mở được đề đã rút');
select throws_ok($$insert into v2.submissions (task_id, student_id, class_id, kind, text) values ('rl-viet', '00000055-0000-0000-0000-000000000011', 'rl-a', 'text', 'Nộp nữa')$$, '42501', null, 'em không nộp thêm vào bài viết đã rút');
select is((select count(*) from v2.submissions where task_id = 'rl-viet'), 1::bigint, 'em vẫn giữ bài đã nộp');
select pg_temp.ai('12');
select is(v2.exam_my_result('rl-de'), null, 'em không xem được điểm của đề đã rút');
select is(v2.exam_scores('00000055-0000-0000-0000-000000000012'), '[]'::jsonb, 'điểm của đề đã rút không hiện ở hồ sơ của em');
select pg_temp.ai('21');
select is((select count(*) from v2.work_tasks where id = 'rl-viet'), 0::bigint, 'phụ huynh không còn thấy đề bài viết');

-- ---------- thầy/cô vẫn xem đủ ----------
select pg_temp.ai('01');
select is(jsonb_array_length(v2.onthi_assign_report('00000055-0000-0000-0000-0000000000d1') -> 'students'), 2, 'ôn thi: thầy/cô vẫn thấy đủ hai em');
select ok(v2.onthi_assign_report('00000055-0000-0000-0000-0000000000d1') -> 'assignment' ? 'withdrawnAt', 'ôn thi: có giờ rút');
select ok(exists (select 1 from jsonb_array_elements(v2.onthi_assign_list()) x where x ->> 'id' = '00000055-0000-0000-0000-0000000000d1' and (x ->> 'students')::int = 2), 'ôn thi: vẫn nằm trong danh sách, đếm đủ em');
select is((select count(*) from v2.exam_attempts where exam_id = 'rl-de'), 1::bigint, 'đề: bài làm vẫn còn');
select is(jsonb_array_length(v2.exam_scores('00000055-0000-0000-0000-000000000012')), 1, 'đề: thầy/cô vẫn thấy điểm');
select is((select count(*) from v2.work_tasks where id = 'rl-viet'), 1::bigint, 'bài viết: thầy/cô vẫn thấy');
select is((select count(*) from v2.submissions where task_id = 'rl-viet'), 1::bigint, 'bài viết: bài em nộp vẫn còn');
insert into bm_gio select withdrawn ->> 'at' from v2.exams where id = 'rl-de';
select lives_ok($$select v2.given_withdraw('exam', 'rl-de')$$, 'bấm rút lần nữa không lỗi');
select is((select withdrawn ->> 'at' from v2.exams where id = 'rl-de'), (select v from bm_gio), 'giữ giờ rút đầu');
reset role;

-- ---------- nhắc hạn lúc 19:00 bỏ qua bài đã rút ----------
select set_config('request.jwt.claims', '', true);
delete from v2.notifications;
select lives_ok($$select v2._due_notify()$$, 'chạy nhắc hạn');
select is((select count(*) from v2.notifications n where n.user_id in ('00000055-0000-0000-0000-000000000011', '00000055-0000-0000-0000-000000000021')), 0::bigint, 'không nhắc hạn bài đã rút');

-- ---------- hiện lại ----------
set local role authenticated;
select pg_temp.ai('01');
select is(v2.given_withdraw('onthi', '00000055-0000-0000-0000-0000000000d1', false) ->> 'withdrawnAt', null, 'hiện lại bài ôn thi');
select is(v2.given_withdraw('exam', 'rl-de', false) ->> 'withdrawnAt', null, 'hiện lại đề');
select is(v2.given_withdraw('work', 'rl-viet', false) ->> 'withdrawnAt', null, 'hiện lại bài viết');
select is(pg_temp.thay('11'), 'onthi,exam,work', 'em thấy lại đủ ba bài');
select pg_temp.ai('12');
select ok(v2.exam_my_result('rl-de') is not null, 'em xem lại được điểm');
select pg_temp.ai('11');
insert into bm_gio select v2.onthi_start('00000055-0000-0000-0000-0000000000c1', '00000055-0000-0000-0000-0000000000d1') ->> 'attemptId';
select is((select count(*) from bm_gio), 2::bigint, 'em làm lại được bài ôn thi');
-- Sửa bài đang rút thì vẫn là đang rút.
select pg_temp.ai('01');
select lives_ok($$select v2.given_withdraw('onthi', '00000055-0000-0000-0000-0000000000d1')$$, 'rút lúc em đang làm dở');
select lives_ok($$select v2.onthi_assign_save('{"id":"00000055-0000-0000-0000-0000000000d1","title":"Đổi tên","style":"tn","grade":5,"setIds":["00000055-0000-0000-0000-0000000000c1"],"targets":[{"classId":"rl-a","studentIds":[]}]}')$$, 'sửa bài đang rút');
select ok(v2.onthi_assign_report('00000055-0000-0000-0000-0000000000d1') -> 'assignment' ? 'withdrawnAt', 'sửa xong vẫn đang rút');
select pg_temp.ai('11');
select lives_ok($$select v2.onthi_save_answer((select v from bm_gio where v like '%-%-%-%-%' and length(v) = 36)::uuid, 'rl-q1', '{"choice":"a"}', 100)$$, 'em đang làm dở vẫn làm tiếp được lần đó');
select pg_temp.ai('01');
select lives_ok($$select v2.onthi_assign_delete('00000055-0000-0000-0000-0000000000d1')$$, 'xoá được bài đang rút');

select * from finish();
rollback;
