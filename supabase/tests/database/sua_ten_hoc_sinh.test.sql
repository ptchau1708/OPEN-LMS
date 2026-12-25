-- pgTAP: SQL 43 — giáo viên chủ nhiệm sửa họ tên học sinh lớp mình.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(15);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000043-0000-0000-0000-000000000001', 't-ad@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00000043-0000-0000-0000-000000000002', 't-cn@test.local', '{"role":"teacher","name":"Cô Chủ Nhiệm"}'),
  ('00000043-0000-0000-0000-000000000003', 't-cd@test.local', '{"role":"teacher","name":"Thầy Cùng Dạy"}'),
  ('00000043-0000-0000-0000-000000000004', 't-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000043-0000-0000-0000-000000000011', 't-hs1@test.local', '{"role":"student","name":"Nguyễn Văn Ân"}'),
  ('00000043-0000-0000-0000-000000000012', 't-hs2@test.local', '{"role":"student","name":"Trần Thị Bé"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000043-0000-0000-0000-000000000001', 'admin', 'Quản trị', 't.ad', null),
  ('00000043-0000-0000-0000-000000000002', 'teacher', 'Cô Chủ Nhiệm', 't.cn', null),
  ('00000043-0000-0000-0000-000000000003', 'teacher', 'Thầy Cùng Dạy', 't.cd', null),
  ('00000043-0000-0000-0000-000000000004', 'teacher', 'Cô Lớp Khác', 't.lk', null),
  ('00000043-0000-0000-0000-000000000011', 'student', 'Nguyễn Văn Ân', 't.hs1', 5),
  ('00000043-0000-0000-0000-000000000012', 'student', 'Trần Thị Bé', 't.hs2', 5)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('q43-a', 'Q43A', 5, '00000043-0000-0000-0000-000000000002'), ('q43-b', 'Q43B', 5, '00000043-0000-0000-0000-000000000004');
insert into v2.class_members (class_id, user_id, role) values
  ('q43-a', '00000043-0000-0000-0000-000000000002', 'teacher'), ('q43-a', '00000043-0000-0000-0000-000000000003', 'teacher'),
  ('q43-b', '00000043-0000-0000-0000-000000000004', 'teacher'),
  ('q43-a', '00000043-0000-0000-0000-000000000011', 'student'), ('q43-a', '00000043-0000-0000-0000-000000000012', 'student');
update v2.profiles set class_id = 'q43-a' where id in ('00000043-0000-0000-0000-000000000011', '00000043-0000-0000-0000-000000000012');

select ok(not has_function_privilege('anon', 'v2.rename_student(uuid,text)', 'execute'), 'khách không gọi được');

set local role authenticated;
-- chủ nhiệm
select set_config('request.jwt.claims', '{"sub":"00000043-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(v2.rename_student('00000043-0000-0000-0000-000000000011', E'  Nguyễn \t Văn   An ') ->> 'name', 'Nguyễn Văn An', 'chủ nhiệm sửa tên, bỏ khoảng trắng thừa');
select is((select name || '|' || username || '|' || class_id || '|' || grade from v2.profiles where id = '00000043-0000-0000-0000-000000000011'), 'Nguyễn Văn An|t.hs1|q43-a|5', 'tên đăng nhập, lớp, khối giữ nguyên');
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000011', '   ') $$, '22023', null, 'tên trống bị chặn');
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000011', repeat('a', 81)) $$, '22023', null, 'tên quá dài bị chặn');
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000003', 'X') $$, '42501', null, 'không sửa được tên giáo viên');
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-0000000000ff', 'X') $$, '42501', null, 'mã không có: trả lời như em lớp khác');
-- cùng dạy, lớp khác, học sinh
select set_config('request.jwt.claims', '{"sub":"00000043-0000-0000-0000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000011', 'X') $$, '42501', null, 'giáo viên cùng dạy không sửa được');
select set_config('request.jwt.claims', '{"sub":"00000043-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000011', 'X') $$, '42501', null, 'chủ nhiệm lớp khác không sửa được');
select set_config('request.jwt.claims', '{"sub":"00000043-0000-0000-0000-000000000011","role":"authenticated"}', true);
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000011', 'X') $$, '42501', null, 'học sinh không tự sửa tên');
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000012', 'X') $$, '42501', null, 'học sinh không sửa tên bạn');
-- quản trị
select set_config('request.jwt.claims', '{"sub":"00000043-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.rename_student('00000043-0000-0000-0000-000000000012', 'Trần Thị Bé Ba') ->> 'class_name', 'Q43A', 'quản trị sửa được mọi em');
-- chủ nhiệm bị khoá, em ra khỏi lớp
select lives_ok($$ select v2.admin_set_lock('00000043-0000-0000-0000-000000000002', true) $$, 'khoá tài khoản chủ nhiệm');
select set_config('request.jwt.claims', '{"sub":"00000043-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.rename_student('00000043-0000-0000-0000-000000000011', 'X') $$, '42501', null, 'tài khoản bị khoá không sửa được');
reset role;
select is((select name from v2.profiles where id = '00000043-0000-0000-0000-000000000011'), 'Nguyễn Văn An', 'các lần bị chặn không đổi gì');

select * from finish();
rollback;
