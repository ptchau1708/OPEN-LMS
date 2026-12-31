-- pgTAP: SQL 63 — học sinh thấy bài nào giáo viên đã thu hồi, đã xóa (không có tên bài); em không được giao, phụ huynh, thầy/cô thì không.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(38);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000063-0000-0000-0000-000000000001', 'th-gv@test.local', '{"role":"teacher","name":"Cô Giao"}'),
  ('00000063-0000-0000-0000-000000000011', 'th-h1@test.local', '{"role":"student","name":"Em Một"}'),
  ('00000063-0000-0000-0000-000000000012', 'th-h2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000063-0000-0000-0000-000000000013', 'th-h3@test.local', '{"role":"student","name":"Em Lớp Khác"}'),
  ('00000063-0000-0000-0000-000000000021', 'th-ph@test.local', '{"role":"parent","name":"Mẹ Em Một"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000063-0000-0000-0000-000000000001', 'teacher', 'Cô Giao', 'th.gv', null),
  ('00000063-0000-0000-0000-000000000011', 'student', 'Em Một', 'th.h1', 5),
  ('00000063-0000-0000-0000-000000000012', 'student', 'Em Hai', 'th.h2', 5),
  ('00000063-0000-0000-0000-000000000013', 'student', 'Em Lớp Khác', 'th.h3', 5),
  ('00000063-0000-0000-0000-000000000021', 'parent', 'Mẹ Em Một', 'th.ph', null)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('th-a', 'THA', 5, '00000063-0000-0000-0000-000000000001'), ('th-b', 'THB', 5, '00000063-0000-0000-0000-000000000001'), ('th-c', 'THC', 5, '00000063-0000-0000-0000-000000000001');
insert into v2.class_members (class_id, user_id, role) values
  ('th-a', '00000063-0000-0000-0000-000000000011', 'student'), ('th-a', '00000063-0000-0000-0000-000000000012', 'student'), ('th-b', '00000063-0000-0000-0000-000000000013', 'student');
update v2.profiles set class_id = 'th-a' where id in ('00000063-0000-0000-0000-000000000011', '00000063-0000-0000-0000-000000000012');
update v2.profiles set class_id = 'th-b' where id = '00000063-0000-0000-0000-000000000013';
insert into v2.guardian_links (parent_id, student_id) values ('00000063-0000-0000-0000-000000000021', '00000063-0000-0000-0000-000000000011');
create function pg_temp.ai(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000063-0000-0000-0000-0000000000' || p, 'role', 'authenticated')::text, true) $$;
-- Những gì một em thấy: "loại:mã:cách", xếp theo tên; bài im lặng có dấu *.
create function pg_temp.thay(p text) returns text language plpgsql as $$
begin
  perform pg_temp.ai(p);
  return (select string_agg((x ->> 'kind') || ':' || right(x ->> 'id', 6) || ':' || (x ->> 'how') || case when x ? 'quiet' then '*' else '' end, ' ' order by x ->> 'kind', x ->> 'id') from jsonb_array_elements(v2.given_gone_mine()) x);
end $$;

insert into v2.items (id, type, grade, subject, prompt, payload) values ('th-q1', 'MCQ', 5, 'toan', '{"text":"Một"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}');
insert into v2.item_keys (item_id, key) values ('th-q1', '{"correct":"a"}');
insert into v2.lessons (id, title, subject, grade, status, owner_id) values ('th-bg', 'Tên bài giảng', 'toan', 5, 'published', '00000063-0000-0000-0000-000000000001');
insert into v2.assignments (id, target_type, target_id, title, class_id, student_ids, open_at, due_at, created_by) values
  ('th-ca-lop', 'lesson', 'th-bg', 'Tên bí mật', 'th-a', '{}', now() - interval '1 day', now() + interval '1 day', '00000063-0000-0000-0000-000000000001'),
  ('th-riengg', 'lesson', 'th-bg', 'Tên bí mật', 'th-a', '{00000063-0000-0000-0000-000000000012}', now() - interval '1 day', null, '00000063-0000-0000-0000-000000000001'),
  ('th-hen-gio', 'lesson', 'th-bg', 'Hẹn giờ', 'th-a', '{}', now() + interval '1 day', null, '00000063-0000-0000-0000-000000000001'),
  ('th-het-han', 'lesson', 'th-bg', 'Hết hạn', 'th-a', '{}', now() - interval '9 day', now() - interval '2 day', '00000063-0000-0000-0000-000000000001'),
  ('th-lopxoa', 'lesson', 'th-bg', 'Lớp sắp xóa', 'th-c', '{}', now() - interval '1 day', null, '00000063-0000-0000-0000-000000000001');
insert into v2.onthi_sets (id, style, title, grade, subject, item_ids, minutes, points, pass_score, created_by) values
  ('00000063-0000-0000-0000-0000000000c1', 'tn', 'Vòng 1', 5, 'toan', '{th-q1}', 5, 10, 10, '00000063-0000-0000-0000-000000000001');
insert into v2.onthi_assignments (id, title, style, grade, set_ids, targets, open_at, due_at, created_by) values
  ('00000063-0000-0000-0000-0000000000d1', 'Ôn Trạng Nguyên', 'tn', 5, '{00000063-0000-0000-0000-0000000000c1}', '[{"classId":"th-b","studentIds":[]},{"classId":"th-a","studentIds":["00000063-0000-0000-0000-000000000011"]}]', now() - interval '1 day', now() + interval '5 hours', '00000063-0000-0000-0000-000000000001');
insert into v2.onthi_assignments (id, title, style, grade, set_ids, targets, open_at, due_at, late_policy, created_by) values
  ('00000063-0000-0000-0000-0000000000d2', 'Đã khóa', 'tn', 5, '{00000063-0000-0000-0000-0000000000c1}', '[{"classId":"th-b","studentIds":[]}]', now() - interval '5 day', now() - interval '1 day', 'lock', '00000063-0000-0000-0000-000000000001');
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, paper, results_policy, created_by) values
  ('th-de-01', 'Giữa kì', 'toan', 5, 'th-a', now() - interval '1 hour', now() + interval '1 hour', 'published', '{"A":[{"itemId":"th-q1","points":10}],"B":[]}', 'immediate', '00000063-0000-0000-0000-000000000001'),
  ('th-nhap1', 'Còn nháp', 'toan', 5, 'th-a', now() - interval '1 hour', now() + interval '1 hour', 'draft', '{"A":[{"itemId":"th-q1","points":10}],"B":[]}', 'immediate', '00000063-0000-0000-0000-000000000001');
insert into v2.rubrics (id, title, subject, grade, owner_id) values ('th-tc', 'Tiêu chí', 'tieng-viet', 5, '00000063-0000-0000-0000-000000000001');
insert into v2.work_tasks (id, title, prompt, subject, grade, rubric_id, class_id, due_at, created_by) values
  ('th-viet1', 'Viết đoạn văn', '{"text":"Kể chuyện"}', 'tieng-viet', 5, 'th-tc', 'th-a', now() + interval '1 day', '00000063-0000-0000-0000-000000000001');
insert into v2.drop_boxes (id, class_id, title, created_by) values
  ('00000063-0000-0000-0000-000000000e01', 'th-a', 'Hộp đang mở', '00000063-0000-0000-0000-000000000001'),
  ('00000063-0000-0000-0000-000000000e02', 'th-a', 'Hộp đã đóng', '00000063-0000-0000-0000-000000000001'),
  ('00000063-0000-0000-0000-000000000e03', 'th-a', 'Hộp chưa mở', '00000063-0000-0000-0000-000000000001');
insert into v2.drop_rounds (box_id, no, student_ids, opens_at, closes_at) values
  ('00000063-0000-0000-0000-000000000e01', 1, '{00000063-0000-0000-0000-000000000011}', now() - interval '3 day', now() - interval '2 day'),
  ('00000063-0000-0000-0000-000000000e01', 2, '{00000063-0000-0000-0000-000000000011}', now() - interval '1 hour', null),
  ('00000063-0000-0000-0000-000000000e02', 1, '{}', now() - interval '3 day', now() - interval '2 day');

select is(pg_temp.thay('11'), null, 'lúc đầu chưa có bài nào bị rút');

-- ---------- Rút ----------
select pg_temp.ai('01');
set local role authenticated;
select lives_ok($$select v2.assignment_withdraw('th-ca-lop')$$, 'cô rút bài giảng của cả lớp');
select lives_ok($$select v2.assignment_withdraw('th-riengg')$$, 'cô rút bài giao riêng em Hai');
select lives_ok($$select v2.assignment_withdraw('th-hen-gio')$$, 'cô rút bài hẹn giờ chưa mở');
select lives_ok($$select v2.assignment_withdraw('th-het-han')$$, 'cô rút bài đã hết hạn');
select lives_ok($$select v2.given_withdraw('onthi', '00000063-0000-0000-0000-0000000000d1')$$, 'cô rút bài ôn thi');
select lives_ok($$select v2.given_withdraw('onthi', '00000063-0000-0000-0000-0000000000d2')$$, 'cô rút bài ôn thi đã khóa');
select lives_ok($$select v2.given_withdraw('exam', 'th-de-01')$$, 'cô rút đề kiểm tra');
select lives_ok($$select v2.given_withdraw('work', 'th-viet1')$$, 'cô rút bài viết');
select is(pg_temp.thay('11'), 'exam:-de-01:rut lesson:ca-lop:rut lesson:et-han:rut onthi:0000d1:rut work:-viet1:rut', 'em Một thấy đúng bài của mình, cả bài đã hết hạn; bài hẹn giờ, bài của bạn thì không');
select is(pg_temp.thay('12'), 'exam:-de-01:rut lesson:ca-lop:rut lesson:et-han:rut lesson:riengg:rut work:-viet1:rut', 'em Hai thấy bài giao riêng mình, không thấy bài ôn thi của bạn');
select is(pg_temp.thay('13'), 'onthi:0000d1:rut onthi:0000d2:rut*', 'em lớp khác chỉ thấy bài ôn thi giao cho lớp mình; bài đã khóa vì hết hạn thì im lặng');
select is(pg_temp.thay('21'), null, 'phụ huynh: không có');
select is(pg_temp.thay('01'), null, 'thầy/cô: không có');
select pg_temp.ai('11');
select ok(v2.given_gone_mine()::text !~ 'bí mật|Giữa kì|Trạng Nguyên|Viết đoạn', 'không lộ tên bài');
select is((select x ->> 'target' from jsonb_array_elements(v2.given_gone_mine()) x where x ->> 'id' = 'th-ca-lop'), 'th-bg', 'có mã bài giảng để nhận ra link cũ');
select throws_ok($$select * from v2.given_gone$$, '42501', null, 'em không đọc thẳng bảng');
select throws_ok($$select v2_private.given_gone_put('lesson', 'x', 'xoa', '[]', null, false)$$, '42501', null, 'em không tự ghi được');

-- ---------- Hiện lại ----------
select pg_temp.ai('01');
select lives_ok($$select v2.assignment_withdraw('th-ca-lop', false)$$, 'cô hiện lại bài giảng');
select lives_ok($$select v2.given_withdraw('exam', 'th-de-01', false)$$, 'cô hiện lại đề');
select is(pg_temp.thay('11'), 'lesson:et-han:rut onthi:0000d1:rut work:-viet1:rut', 'bài hiện lại thì thôi báo');

-- ---------- Xóa ----------
select pg_temp.ai('01');
delete from v2.assignments where id in ('th-ca-lop', 'th-hen-gio');
delete from v2.exams where id in ('th-de-01', 'th-nhap1');
delete from v2.work_tasks where id = 'th-viet1';
select lives_ok($$select v2.onthi_assign_delete('00000063-0000-0000-0000-0000000000d1')$$, 'cô xóa bài ôn thi đang rút');
select is(pg_temp.thay('11'), 'exam:-de-01:xoa lesson:ca-lop:xoa lesson:et-han:rut onthi:0000d1:xoa work:-viet1:xoa', 'xóa: em thấy "đã xóa"; đề nháp, bài hẹn giờ thì không');
select is(pg_temp.thay('13'), 'onthi:0000d1:xoa onthi:0000d2:rut*', 'em lớp khác cũng thấy bài ôn thi đã xóa');
reset role;
update v2.given_gone set at = now() - interval '5 days' where ref = 'th-riengg';
delete from v2.assignments where id = 'th-riengg';
select is((select how || ' ' || (at < now() - interval '4 days') from v2.given_gone where ref = 'th-riengg'), 'xoa true', 'rút rồi mới xóa: đổi thành xóa, giữ lúc rút');

-- ---------- Hộp nộp bài ----------
update v2.drop_boxes set archived = true where class_id = 'th-a';
select is((select string_agg(right(ref, 3) || ':' || how || ':' || quiet, ' ' order by ref) from v2.given_gone where kind = 'drop'), 'e01:rut:false e02:rut:true', 'cất hộp: hộp đang mở thì báo, hộp đã đóng thì im lặng, hộp chưa mở đợt nào thì không');
select is(jsonb_path_query_first((select targets from v2.given_gone where ref like '%e01'), '$[0].studentIds'), '["00000063-0000-0000-0000-000000000011"]'::jsonb, 'hộp giao riêng: mỗi em ghi một lần');
update v2.drop_boxes set archived = false where id = '00000063-0000-0000-0000-000000000e01';
select ok(not exists (select 1 from v2.given_gone where ref like '%e01'), 'lấy lại hộp: thôi báo');
delete from v2.drop_boxes where id = '00000063-0000-0000-0000-000000000e01';
select is((select how from v2.given_gone where ref like '%e01'), 'xoa', 'xóa hộp: vẫn biết giao cho ai');
select ok(pg_temp.thay('12') !~ '000e01', 'em không có tên trong đợt nào thì không thấy');

-- ---------- Lấy lại từ thùng rác, xóa cả lớp, dọn dòng cũ ----------
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at) values ('th-ca-lop', 'lesson', 'th-bg', 'Lấy lại', 'th-a', now() - interval '1 day');
select ok(not exists (select 1 from v2.given_gone where ref = 'th-ca-lop'), 'lấy lại bài đã xóa: thôi báo');
select lives_ok($$delete from v2.classes where id = 'th-c'$$, 'xóa cả lớp vẫn được');
select ok(not exists (select 1 from v2.given_gone where ref = 'th-lopxoa'), 'xóa cả lớp thì không ghi gì');
update v2.given_gone set at = now() - interval '130 days' where ref = 'th-riengg';
select ok(coalesce(pg_temp.thay('12') !~ 'riengg', true), 'quá 120 ngày: không báo nữa');
delete from v2.assignments where id = 'th-ca-lop';
select ok(not exists (select 1 from v2.given_gone where ref = 'th-riengg'), 'dòng quá 120 ngày tự dọn');
select pg_temp.ai('11');
update v2.assignments set title = 'Đổi tên' where id = 'th-het-han';
select is((select count(*)::int from v2.given_gone where ref = 'th-het-han'), 1, 'sửa bài đang rút: dòng báo giữ nguyên');
select ok(has_function_privilege('authenticated', 'v2.given_gone_mine()', 'execute') and not has_function_privilege('anon', 'v2.given_gone_mine()', 'execute'), 'chỉ người đã đăng nhập gọi được');
select ok(has_table_privilege('service_role', 'v2.given_gone', 'select'), 'máy chủ đọc được bảng');
select * from finish();
rollback;
