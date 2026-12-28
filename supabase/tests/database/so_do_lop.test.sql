-- pgTAP: SQL 50 — sơ đồ chỗ ngồi: quyền, khuôn dữ liệu, em ra khỏi lớp.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(29);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000050-0000-0000-0000-000000000001', 's-ad@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00000050-0000-0000-0000-000000000002', 's-cn@test.local', '{"role":"teacher","name":"Cô Chủ Nhiệm"}'),
  ('00000050-0000-0000-0000-000000000003', 's-cd@test.local', '{"role":"teacher","name":"Thầy Cùng Dạy"}'),
  ('00000050-0000-0000-0000-000000000004', 's-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000050-0000-0000-0000-000000000011', 's-hs1@test.local', '{"role":"student","name":"Em Một"}'),
  ('00000050-0000-0000-0000-000000000012', 's-hs2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000050-0000-0000-0000-000000000013', 's-hs3@test.local', '{"role":"student","name":"Em Lớp Khác"}'),
  ('00000050-0000-0000-0000-000000000021', 's-ph@test.local', '{"role":"parent","name":"Mẹ Em Một"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000050-0000-0000-0000-000000000001', 'admin', 'Quản trị', 's.ad', null),
  ('00000050-0000-0000-0000-000000000002', 'teacher', 'Cô Chủ Nhiệm', 's.cn', null),
  ('00000050-0000-0000-0000-000000000003', 'teacher', 'Thầy Cùng Dạy', 's.cd', null),
  ('00000050-0000-0000-0000-000000000004', 'teacher', 'Cô Lớp Khác', 's.lk', null),
  ('00000050-0000-0000-0000-000000000011', 'student', 'Em Một', 's.hs1', 5),
  ('00000050-0000-0000-0000-000000000012', 'student', 'Em Hai', 's.hs2', 5),
  ('00000050-0000-0000-0000-000000000013', 'student', 'Em Lớp Khác', 's.hs3', 4),
  ('00000050-0000-0000-0000-000000000021', 'parent', 'Mẹ Em Một', 's.ph', null)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('q50-a', 'Q50A', 5, '00000050-0000-0000-0000-000000000002'), ('q50-b', 'Q50B', 4, '00000050-0000-0000-0000-000000000004');
insert into v2.class_members (class_id, user_id, role) values
  ('q50-a', '00000050-0000-0000-0000-000000000002', 'teacher'), ('q50-a', '00000050-0000-0000-0000-000000000003', 'teacher'),
  ('q50-b', '00000050-0000-0000-0000-000000000004', 'teacher'),
  ('q50-a', '00000050-0000-0000-0000-000000000011', 'student'), ('q50-a', '00000050-0000-0000-0000-000000000012', 'student'),
  ('q50-b', '00000050-0000-0000-0000-000000000013', 'student');
update v2.profiles set class_id = 'q50-a' where id in ('00000050-0000-0000-0000-000000000011', '00000050-0000-0000-0000-000000000012');
update v2.profiles set class_id = 'q50-b' where id = '00000050-0000-0000-0000-000000000013';
insert into v2.guardian_links (parent_id, student_id) values ('00000050-0000-0000-0000-000000000021', '00000050-0000-0000-0000-000000000011');
create function pg_temp.sd(p jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('active', 'sd-1', 'plans', jsonb_build_array('{"id":"sd-1","name":" Ngày  thường ","rows":3,"cols":2,"per":2,"teacher":"phai","off":[],"seats":{},"pins":[]}'::jsonb || p)) $$;

select ok(not has_function_privilege('anon', 'v2.seat_plan_get(text)', 'execute') and not has_function_privilege('anon', 'v2.seat_plan_save(text,jsonb)', 'execute'), 'khách không gọi được');
select ok(not has_function_privilege('authenticated', 'v2_private.seat_plan_clean(text,jsonb)', 'execute'), 'hàm phụ không gọi thẳng được');
select ok(not has_table_privilege('authenticated', 'v2.seat_plans', 'select') and not has_table_privilege('authenticated', 'v2.seat_plans', 'update'), 'không đọc, ghi thẳng bảng được');
select ok((select relrowsecurity from pg_class where oid = 'v2.seat_plans'::regclass), 'bảng có bật RLS');

set local role authenticated;
-- chủ nhiệm
select set_config('request.jwt.claims', '{"sub":"00000050-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(v2.seat_plan_get('q50-a'), null, 'chưa có sơ đồ');
select is(v2.seat_plan_save('q50-a', pg_temp.sd('{"seats":{"0.0.0":"00000050-0000-0000-0000-000000000011","2.1.1":"00000050-0000-0000-0000-000000000012"},"pins":["00000050-0000-0000-0000-000000000011"]}')) #>> '{plans,0,name}', 'Ngày thường', 'lưu được, tên bỏ khoảng trắng thừa');
select is(v2.seat_plan_get('q50-a') #>> '{plans,0,seats,2.1.1}', '00000050-0000-0000-0000-000000000012', 'đọc lại đúng chỗ');
select is(v2.seat_plan_get('q50-a') #> '{plans,0,pins}', '["00000050-0000-0000-0000-000000000011"]'::jsonb, 'giữ chỗ ghim');
select is(v2.seat_plan_get('q50-a') ->> 'byName', 'Cô Chủ Nhiệm', 'ghi ai sửa');
select is(v2.seat_plan_get('q50-a') #>> '{plans,0,teacher}', 'phai', 'giữ bên đặt bàn giáo viên');
select is(v2.seat_plan_save('q50-a', pg_temp.sd('{"off":["1.0","9.9","x"],"seats":{"0.0.0":"00000050-0000-0000-0000-000000000011","0.1.0":"00000050-0000-0000-0000-000000000011","1.0.0":"00000050-0000-0000-0000-000000000012","0.0.1":"00000050-0000-0000-0000-000000000013","0.0.5":"00000050-0000-0000-0000-000000000012","la":"x"},"pins":["00000050-0000-0000-0000-000000000012"]}')) #> '{plans,0}',
  '{"id":"sd-1","name":"Ngày thường","rows":3,"cols":2,"per":2,"teacher":"phai","off":["1.0"],"seats":{"0.0.0":"00000050-0000-0000-0000-000000000011"},"pins":[]}'::jsonb, 'bỏ em trùng, em lớp khác, bàn đã bớt, chỗ ngoài khung');
select throws_ok($$ select v2.seat_plan_save('q50-a', pg_temp.sd('{"rows":11}')) $$, '22023', null, 'quá nhiều bàn');
select throws_ok($$ select v2.seat_plan_save('q50-a', pg_temp.sd('{"cols":0}')) $$, '22023', null, 'không có dãy nào');
select throws_ok($$ select v2.seat_plan_save('q50-a', pg_temp.sd('{"per":3}')) $$, '22023', null, 'số chỗ một bàn không hợp lệ');
select throws_ok($$ select v2.seat_plan_save('q50-a', pg_temp.sd('{"name":"  "}')) $$, '22023', null, 'tên trống');
select throws_ok($$ select v2.seat_plan_save('q50-a', pg_temp.sd('{"id":"<b>"}')) $$, '22023', null, 'mã lạ');
select throws_ok($$ select v2.seat_plan_save('q50-a', pg_temp.sd('{"seats":[1]}')) $$, '22023', null, 'chỗ ngồi sai kiểu');
select throws_ok($$ select v2.seat_plan_save('q50-a', '{"plans":[]}') $$, '22023', null, 'không có sơ đồ nào');
select throws_ok($$ select v2.seat_plan_save('q50-a', null) $$, '22023', null, 'không gửi gì');
select throws_ok($$ select v2.seat_plan_save('q50-a', jsonb_set(pg_temp.sd(), '{plans}', (pg_temp.sd() -> 'plans') || (pg_temp.sd() -> 'plans'))) $$, '22023', null, 'hai sơ đồ trùng mã');
select throws_ok($$ select v2.seat_plan_save('q50-b', pg_temp.sd()) $$, '42501', null, 'không sửa lớp khác');
-- cùng dạy: xem được, không sửa
select set_config('request.jwt.claims', '{"sub":"00000050-0000-0000-0000-000000000003","role":"authenticated"}', true);
select is(v2.seat_plan_get('q50-a') #>> '{plans,0,id}', 'sd-1', 'giáo viên cùng dạy xem được');
select throws_ok($$ select v2.seat_plan_save('q50-a', pg_temp.sd()) $$, '42501', null, 'giáo viên cùng dạy không sửa được');
-- người ngoài
select set_config('request.jwt.claims', '{"sub":"00000050-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select v2.seat_plan_get('q50-a') $$, '42501', null, 'giáo viên lớp khác không xem được');
select set_config('request.jwt.claims', '{"sub":"00000050-0000-0000-0000-000000000011","role":"authenticated"}', true);
select throws_ok($$ select v2.seat_plan_get('q50-a') $$, '42501', null, 'học sinh không xem được');
select set_config('request.jwt.claims', '{"sub":"00000050-0000-0000-0000-000000000021","role":"authenticated"}', true);
select throws_ok($$ select v2.seat_plan_get('q50-a') $$, '42501', null, 'phụ huynh không xem được');
-- quản trị
select set_config('request.jwt.claims', '{"sub":"00000050-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.seat_plan_save('q50-b', pg_temp.sd() || '{"active":"khong-co"}') ->> 'active', 'sd-1', 'quản trị sửa được mọi lớp; sơ đồ đang dùng lạ thì lấy cái đầu');
select throws_ok($$ select v2.seat_plan_save('q50-khong-co', pg_temp.sd()) $$, 'P0002', null, 'lớp không có');
reset role;
delete from v2.classes where id = 'q50-b';
select is((select count(*)::int from v2.seat_plans where class_id = 'q50-b'), 0, 'xoá lớp thì sơ đồ đi theo');

select * from finish();
rollback;
