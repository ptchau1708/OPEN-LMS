-- pgTAP: SQL 49 — chủ nhiệm xoá học sinh khỏi lớp, lấy lại được.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(32);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000049-0000-0000-0000-000000000001', 'x-ad@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00000049-0000-0000-0000-000000000002', 'x-cn@test.local', '{"role":"teacher","name":"Cô Chủ Nhiệm"}'),
  ('00000049-0000-0000-0000-000000000003', 'x-cd@test.local', '{"role":"teacher","name":"Thầy Cùng Dạy"}'),
  ('00000049-0000-0000-0000-000000000004', 'x-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000049-0000-0000-0000-000000000011', 'x-hs1@test.local', '{"role":"student","name":"Em Một"}'),
  ('00000049-0000-0000-0000-000000000012', 'x-hs2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000049-0000-0000-0000-000000000013', 'x-hs3@test.local', '{"role":"student","name":"Em Lớp Khác"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000049-0000-0000-0000-000000000001', 'admin', 'Quản trị', 'x.ad', null),
  ('00000049-0000-0000-0000-000000000002', 'teacher', 'Cô Chủ Nhiệm', 'x.cn', null),
  ('00000049-0000-0000-0000-000000000003', 'teacher', 'Thầy Cùng Dạy', 'x.cd', null),
  ('00000049-0000-0000-0000-000000000004', 'teacher', 'Cô Lớp Khác', 'x.lk', null),
  ('00000049-0000-0000-0000-000000000011', 'student', 'Em Một', 'x.hs1', 5),
  ('00000049-0000-0000-0000-000000000012', 'student', 'Em Hai', 'x.hs2', 5),
  ('00000049-0000-0000-0000-000000000013', 'student', 'Em Lớp Khác', 'x.hs3', 4)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('q49-a', 'Q49A', 5, '00000049-0000-0000-0000-000000000002'), ('q49-b', 'Q49B', 4, '00000049-0000-0000-0000-000000000004');
insert into v2.class_teams (id, class_id, name, color) values ('q49-t1', 'q49-a', 'Tổ 1', '#ff0000');
insert into v2.class_members (class_id, user_id, role, team_id) values
  ('q49-a', '00000049-0000-0000-0000-000000000002', 'teacher', null), ('q49-a', '00000049-0000-0000-0000-000000000003', 'teacher', null),
  ('q49-b', '00000049-0000-0000-0000-000000000004', 'teacher', null),
  ('q49-a', '00000049-0000-0000-0000-000000000011', 'student', 'q49-t1'), ('q49-a', '00000049-0000-0000-0000-000000000012', 'student', null),
  ('q49-b', '00000049-0000-0000-0000-000000000013', 'student', null);
update v2.profiles set class_id = 'q49-a' where id in ('00000049-0000-0000-0000-000000000011', '00000049-0000-0000-0000-000000000012');
update v2.profiles set class_id = 'q49-b' where id = '00000049-0000-0000-0000-000000000013';
insert into v2.reward_ledger (user_id, stars, coins, xp, reason, source_type) values ('00000049-0000-0000-0000-000000000011', 7, 7, 70, 'Thử', 'bonus');

select ok(not has_function_privilege('anon', 'v2.class_remove_students(text,uuid[])', 'execute') and not has_function_privilege('anon', 'v2.class_restore_students(text,uuid[])', 'execute')
  and not has_function_privilege('anon', 'v2.class_removed_students(text)', 'execute'), 'khách không gọi được');
select ok(not has_table_privilege('authenticated', 'v2.class_removals', 'select') and not has_table_privilege('authenticated', 'v2.class_removals', 'insert'), 'không đọc, ghi thẳng bảng được');
select ok((select relrowsecurity from pg_class where oid = 'v2.class_removals'::regclass), 'bảng có bật RLS');

set local role authenticated;
-- người không phải chủ nhiệm
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000011}') $$, '42501', null, 'giáo viên cùng dạy không xoá được');
select throws_ok($$ select v2.class_removed_students('q49-a') $$, '42501', null, 'giáo viên cùng dạy không xem danh sách đã xoá');
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000011}') $$, '42501', null, 'chủ nhiệm lớp khác không xoá được');
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000011}') $$, '42501', null, 'học sinh không xoá được bạn');
select throws_ok($$ select v2.class_restore_students('q49-a', '{00000049-0000-0000-0000-000000000011}') $$, '42501', null, 'học sinh không đưa bạn vào lớp được');

-- chủ nhiệm
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.class_remove_students('q49-a', '{}') $$, '22023', null, 'chưa chọn em nào');
select throws_ok($$ select v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000013}') $$, 'P0002', null, 'em lớp khác không bị đụng tới');
select throws_ok($$ select v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000003}') $$, 'P0002', null, 'không xoá giáo viên bằng đường này');
select throws_ok($$ select v2.class_remove_students('q49-khong-co', '{00000049-0000-0000-0000-000000000011}') $$, '42501', null, 'lớp không có');
select is(v2.class_removed_students('q49-a'), '[]'::jsonb, 'chưa xoá ai');
select is(v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000011,00000049-0000-0000-0000-000000000013,00000049-0000-0000-0000-000000000011}'), 1, 'xoá một em; em lớp khác lẫn vào thì bỏ qua');
select is((select count(*)::int from v2.class_members where class_id = 'q49-a' and role = 'student'), 1, 'lớp còn một em');
select is(v2.class_removed_students('q49-a') #>> '{0,name}', 'Em Một', 'có tên trong danh sách đã xoá');
select is(v2.class_removed_students('q49-a') #>> '{0,by_name}', 'Cô Chủ Nhiệm', 'ghi ai xoá');
select ok(not v2.is_teacher_of_student('00000049-0000-0000-0000-000000000011'), 'cô không còn xem được bài của em');
reset role;
select is((select coalesce(class_id, '-') || '|' || username || '|' || grade || '|' || locked from v2.profiles where id = '00000049-0000-0000-0000-000000000011'), '-|x.hs1|5|false', 'tài khoản còn nguyên, chưa xếp lớp');
select is((select stars from v2.reward_ledger where user_id = '00000049-0000-0000-0000-000000000011'), 7, 'sao của em giữ nguyên');
select is((select class_id from v2.profiles where id = '00000049-0000-0000-0000-000000000013'), 'q49-b', 'em lớp khác vẫn ở lớp mình');

-- đưa lại
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select v2.class_restore_students('q49-b', '{00000049-0000-0000-0000-000000000011}') $$, 'P0002', null, 'lớp khác không kéo em về lớp mình được');
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.class_restore_students('q49-a', '{00000049-0000-0000-0000-000000000013}') $$, 'P0002', null, 'chỉ đưa lại được em đã xoá từ lớp này');
select is(v2.class_restore_students('q49-a', '{00000049-0000-0000-0000-000000000011}'), '[{"id": "00000049-0000-0000-0000-000000000011", "team_id": "q49-t1"}]'::jsonb, 'đưa lại, về đúng tổ cũ');
select is((select class_id || '|' || grade from v2.profiles where id = '00000049-0000-0000-0000-000000000011'), 'q49-a|5', 'em có lớp trở lại');
select is(v2.class_removed_students('q49-a'), '[]'::jsonb, 'danh sách đã xoá trống lại');

-- đã vào lớp khác
select is(v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000011,00000049-0000-0000-0000-000000000012}'), 2, 'xoá nhiều em một lần');
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.admin_move_students('{00000049-0000-0000-0000-000000000012}', 'q49-b'), 1, 'quản trị xếp em vào lớp khác');
select is(jsonb_array_length(v2.class_removed_students('q49-a')), 1, 'em đã có lớp mới thì không còn trong danh sách đã xoá');
select throws_ok($$ select v2.class_restore_students('q49-a', '{00000049-0000-0000-0000-000000000012}') $$, '22023', null, 'không kéo em khỏi lớp mới');
select is(jsonb_array_length(v2.class_restore_students('q49-a', '{00000049-0000-0000-0000-000000000011}')), 1, 'quản trị cũng đưa lại được');
-- chủ nhiệm bị khoá
select v2.admin_set_lock('00000049-0000-0000-0000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"00000049-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.class_remove_students('q49-a', '{00000049-0000-0000-0000-000000000011}') $$, '42501', null, 'tài khoản bị khoá không xoá được');

select * from finish();
rollback;
