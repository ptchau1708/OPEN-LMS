-- pgTAP: SQL 42 — khoá tài khoản, sửa / chuyển lớp, nhiều giáo viên một lớp, thẻ QR, kho ảnh.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(64);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000042-0000-0000-0000-000000000001', 'q-ad@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00000042-0000-0000-0000-000000000002', 'q-gv1@test.local', '{"role":"teacher","name":"Cô Một"}'),
  ('00000042-0000-0000-0000-000000000003', 'q-gv2@test.local', '{"role":"teacher","name":"Thầy Hai"}'),
  ('00000042-0000-0000-0000-000000000004', 'q-gv3@test.local', '{"role":"teacher","name":"Cô Ba"}'),
  ('00000042-0000-0000-0000-000000000011', 'q-hs1@test.local', '{"role":"student","name":"Em Môt"}'),
  ('00000042-0000-0000-0000-000000000012', 'q-hs2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000042-0000-0000-0000-000000000021', 'q-ph@test.local', '{"role":"parent","name":"Mẹ Em Một"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000042-0000-0000-0000-000000000001', 'admin', 'Quản trị', 'q.ad', null),
  ('00000042-0000-0000-0000-000000000002', 'teacher', 'Cô Một', 'q.gv1', null),
  ('00000042-0000-0000-0000-000000000003', 'teacher', 'Thầy Hai', 'q.gv2', null),
  ('00000042-0000-0000-0000-000000000004', 'teacher', 'Cô Ba', 'q.gv3', null),
  ('00000042-0000-0000-0000-000000000011', 'student', 'Em Môt', 'q.hs1', 4),
  ('00000042-0000-0000-0000-000000000012', 'student', 'Em Hai', 'q.hs2', 4),
  ('00000042-0000-0000-0000-000000000021', 'parent', 'Mẹ Em Một', 'q.ph', null)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values ('q42-a', 'Q42A', 4, '00000042-0000-0000-0000-000000000002'), ('q42-b', 'Q42B', 5, null);
insert into v2.class_members (class_id, user_id, role) values
  ('q42-a', '00000042-0000-0000-0000-000000000002', 'teacher'),
  ('q42-a', '00000042-0000-0000-0000-000000000011', 'student'), ('q42-a', '00000042-0000-0000-0000-000000000012', 'student');
update v2.profiles set class_id = 'q42-a' where id in ('00000042-0000-0000-0000-000000000002', '00000042-0000-0000-0000-000000000011', '00000042-0000-0000-0000-000000000012');
insert into v2.guardian_links (parent_id, student_id) values ('00000042-0000-0000-0000-000000000021', '00000042-0000-0000-0000-000000000011');

-- ---------- quyền gọi ----------
select ok(not has_function_privilege('anon', 'v2.admin_save_user(jsonb)', 'execute'), 'khách không gọi được admin_save_user');
select ok(not has_function_privilege('anon', 'v2.admin_set_lock(uuid,boolean,text,boolean)', 'execute'), 'khách không gọi được admin_set_lock');
select ok(not has_function_privilege('authenticated', 'v2.login_card_use(text)', 'execute'), 'người dùng không gọi được login_card_use');
select ok(not has_function_privilege('authenticated', 'v2._user_json(v2.profiles)', 'execute'), 'người dùng không gọi được _user_json');
select ok(not has_table_privilege('authenticated', 'v2.login_cards', 'select'), 'không đọc thẳng được bảng thẻ');
select ok(not has_table_privilege('authenticated', 'v2.account_locks', 'insert'), 'không ghi thẳng được bảng khoá');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.admin_save_user('{"id":"00000042-0000-0000-0000-000000000011","name":"X"}') $$, '42501', null, 'GV không sửa được tên qua hàm quản trị');
select throws_ok($$ select v2.admin_move_students(array['00000042-0000-0000-0000-000000000011']::uuid[], 'q42-b') $$, '42501', null, 'GV không chuyển lớp được');
select throws_ok($$ select v2.admin_set_lock('00000042-0000-0000-0000-000000000003', true) $$, '42501', null, 'GV không khoá được tài khoản');
update v2.profiles set locked = true where id = '00000042-0000-0000-0000-000000000011';
select is((select locked from v2.profiles where id = '00000042-0000-0000-0000-000000000011'), false, 'GV không tự đổi được cột khoá');

-- ---------- sửa tên, chuyển lớp ----------
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.admin_save_user('{"id":"00000042-0000-0000-0000-000000000011","name":"  Em   Một "}') ->> 'name', 'Em Một', 'sửa tên, bỏ khoảng trắng thừa');
select throws_ok($$ select v2.admin_save_user('{"id":"00000042-0000-0000-0000-000000000011","name":"  "}') $$, '22023', null, 'tên trống bị chặn');
select throws_ok($$ select v2.admin_save_user('{"id":"00000042-0000-0000-0000-0000000000ff","name":"A"}') $$, 'P0002', null, 'không có tài khoản');
select is(v2.admin_save_user('{"id":"00000042-0000-0000-0000-000000000011","class_id":"q42-b"}') ->> 'class_name', 'Q42B', 'chuyển sang lớp mới');
select is((select grade::int from v2.profiles where id = '00000042-0000-0000-0000-000000000011'), 5, 'khối theo lớp mới');
select is((select array_agg(class_id) from v2.class_members where user_id = '00000042-0000-0000-0000-000000000011'), array['q42-b'], 'chỉ còn ở lớp mới');
select is(v2.admin_move_students(array['00000042-0000-0000-0000-000000000011', '00000042-0000-0000-0000-000000000012']::uuid[], 'q42-a'), 2, 'chuyển nhiều em một lần');
select throws_ok($$ select v2.admin_move_students(array['00000042-0000-0000-0000-000000000002']::uuid[], 'q42-b') $$, '22023', null, 'không chuyển lớp cho giáo viên');
select throws_ok($$ select v2.admin_move_students(array['00000042-0000-0000-0000-000000000011']::uuid[], 'khong-co') $$, 'P0002', null, 'lớp không có');
select is(v2.admin_save_user('{"id":"00000042-0000-0000-0000-000000000012","class_id":null}') ->> 'class_id', null, 'đưa ra khỏi lớp');
select is((select count(*)::int from v2.class_members where user_id = '00000042-0000-0000-0000-000000000012'), 0, 'không còn trong danh sách lớp');
select is(v2.admin_move_students(array['00000042-0000-0000-0000-000000000012']::uuid[], 'q42-a'), 1, 'xếp lại vào lớp');

-- ---------- giáo viên chủ nhiệm và giáo viên cùng dạy ----------
select lives_ok($$ select v2.admin_save_class('{"id":"q42-a","name":"Q42A","grade":4,"teacher_id":"00000042-0000-0000-0000-000000000002","co_teacher_ids":["00000042-0000-0000-0000-000000000003"]}') $$, 'thêm giáo viên cùng dạy');
select is((select count(*)::int from v2.class_members where class_id = 'q42-a' and role = 'teacher'), 2, 'lớp có hai giáo viên');
select is((select x -> 'co_class_ids' from jsonb_array_elements(v2.admin_list_users('teacher')) x where x ->> 'id' = '00000042-0000-0000-0000-000000000003'), '["q42-a"]'::jsonb, 'danh sách ghi lớp cùng dạy');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000003","role":"authenticated"}', true);
select ok(v2.is_teacher_of_class('q42-a'), 'giáo viên cùng dạy có quyền ở lớp');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000001","role":"authenticated"}', true);
-- app bản cũ: không gửi co_teacher_ids → chỉ người chủ nhiệm cũ thôi dạy
select is(v2.admin_save_class('{"id":"q42-a","name":"Q42A","grade":4,"teacher_id":"00000042-0000-0000-0000-000000000004"}') -> 'removed_teachers', '["00000042-0000-0000-0000-000000000002"]'::jsonb, 'đổi chủ nhiệm: người cũ rời lớp');
select is((select count(*)::int from v2.class_members where class_id = 'q42-a' and role = 'teacher'), 2, 'người cùng dạy vẫn còn, có chủ nhiệm mới');
select is((select class_id from v2.profiles where id = '00000042-0000-0000-0000-000000000002'), null, 'hồ sơ người cũ không còn ghi lớp này');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000002","role":"authenticated"}', true);
select ok(not v2.is_teacher_of_class('q42-a'), 'chủ nhiệm cũ hết quyền ở lớp');
select ok(not v2.is_teacher_of_student('00000042-0000-0000-0000-000000000011'), 'chủ nhiệm cũ hết quyền với học sinh của lớp');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select v2.admin_save_class('{"id":"q42-a","name":"Q42A","grade":4,"teacher_id":"00000042-0000-0000-0000-000000000002","co_teacher_ids":["00000042-0000-0000-0000-000000000004"]}') $$, 'lưu đúng danh sách đã chọn');
select is((select array_agg(user_id order by user_id) from v2.class_members where class_id = 'q42-a' and role = 'teacher'),
  array['00000042-0000-0000-0000-000000000002', '00000042-0000-0000-0000-000000000004']::uuid[], 'đúng hai người đã chọn, người khác được gỡ');
select throws_ok($$ select v2.admin_save_class('{"id":"q42-a","name":"Q42A","grade":4,"co_teacher_ids":["00000042-0000-0000-0000-000000000011"]}') $$, '22023', null, 'không đưa học sinh làm giáo viên cùng dạy');

-- ---------- thẻ QR ----------
select throws_ok($$ select v2.login_cards_issue(array['00000042-0000-0000-0000-000000000002']::uuid[]) $$, '22023', null, 'thẻ chỉ dành cho học sinh');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select v2.login_cards_issue(array['00000042-0000-0000-0000-000000000011']::uuid[]) $$, '42501', null, 'giáo viên cùng dạy không làm thẻ (chỉ chủ nhiệm)');
select throws_ok($$ select v2.login_cards_revoke(array['00000042-0000-0000-0000-000000000011']::uuid[]) $$, '42501', null, 'giáo viên cùng dạy không huỷ thẻ');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000011","role":"authenticated"}', true);
select throws_ok($$ select v2.login_cards_issue(array['00000042-0000-0000-0000-000000000011']::uuid[]) $$, '42501', null, 'học sinh không tự làm thẻ');
select throws_ok($$ select v2.login_cards_list('q42-a') $$, '42501', null, 'học sinh không xem danh sách thẻ');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000002","role":"authenticated"}', true);
create temp table the_qr as select x ->> 'token' as t, (x ->> 'user_id')::uuid as u from jsonb_array_elements(v2.login_cards_issue(array['00000042-0000-0000-0000-000000000011', '00000042-0000-0000-0000-000000000012']::uuid[])) x;
grant select, insert on the_qr to public;
select is((select count(*)::int from the_qr where length(t) = 64), 2, 'chủ nhiệm làm thẻ cho hai em');
select is(jsonb_array_length(v2.login_cards_list('q42-a')), 2, 'xem được thẻ của lớp');
set local role service_role;
select is(v2.login_card_use((select t from the_qr where u = '00000042-0000-0000-0000-000000000011')), '00000042-0000-0000-0000-000000000011'::uuid, 'mã trên thẻ ra đúng em');
select is(v2.login_card_use(repeat('0', 64)), null, 'mã lạ không dùng được');
select is(v2.login_card_use('x'), null, 'mã sai dạng không dùng được');
select is((select count(*)::int from v2.login_cards where token_hash in (select t from the_qr)), 0, 'không lưu mã gốc');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(jsonb_array_length(v2.login_cards_issue(array['00000042-0000-0000-0000-000000000011']::uuid[])), 1, 'làm lại thẻ');
select is(v2.login_cards_revoke(array['00000042-0000-0000-0000-000000000012']::uuid[]), 1, 'huỷ thẻ');
set local role service_role;
select is((select count(*)::int from the_qr where v2.login_card_use(t) is not null), 0, 'thẻ cũ và thẻ đã huỷ đều hết dùng');

-- ---------- khoá ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.admin_set_lock('00000042-0000-0000-0000-000000000001', true) $$, '22023', null, 'không tự khoá mình');
select is(v2.admin_set_lock('00000042-0000-0000-0000-000000000004', true, 'Nghỉ dạy') ->> 'locked', 'true', 'khoá giáo viên');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000004","role":"authenticated"}', true);
select is((select locked from v2.profiles where id = auth.uid()), true, 'người bị khoá đọc được hồ sơ của mình');
select is((select reason from v2.account_locks), 'Nghỉ dạy', 'và lí do khoá');
select is((select count(*)::int from v2.profiles), 1, 'không thấy hồ sơ của ai khác');
select is((select count(*)::int from v2.classes) + (select count(*)::int from v2.class_members) + (select count(*)::int from v2.skills), 0, 'không đọc được bảng nào khác');
select ok(not v2.is_teacher_of_class('q42-a') and not v2.is_staff(), 'hết quyền giáo viên');
select throws_ok($$ select v2.admin_list_users() $$, '42501', null, 'không gọi được danh sách tài khoản');
select throws_ok($$ select v2.exam_start('x', 'phien-lam-bai') $$, '42501', null, 'hàm dành cho người đang học cũng từ chối');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.admin_set_lock('00000042-0000-0000-0000-000000000004', false) ->> 'locked', 'false', 'mở khoá');
select lives_ok($$ select v2.admin_set_lock('00000042-0000-0000-0000-000000000021', true), v2.admin_set_lock('00000042-0000-0000-0000-000000000011', true, 'Chuyển trường', true) $$, 'khoá phụ huynh và học sinh (đưa khỏi lớp)');
select is((select count(*)::int from v2.class_members where user_id = '00000042-0000-0000-0000-000000000011'), 0, 'em chuyển trường không còn trong lớp');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000021","role":"authenticated"}', true);
select ok(not v2.is_guardian_of('00000042-0000-0000-0000-000000000011'), 'phụ huynh bị khoá không xem được dữ liệu của con');

-- ---------- kho ảnh ----------
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('noi-dung', '00000042-0000-0000-0000-000000000002/a.jpg'), ('goi-html5', '00000042-0000-0000-0000-000000000002/g1/index.html') $$, 'GV tải tệp lên thư mục của mình');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('noi-dung', 'giong-doc/a.wav') $$, '42501', null, 'không ghi vào thư mục khác');
select set_config('request.jwt.claims', '{"sub":"00000042-0000-0000-0000-000000000012","role":"authenticated"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('noi-dung', '00000042-0000-0000-0000-000000000012/a.jpg') $$, '42501', null, 'học sinh không tải lên được');

select * from finish();
rollback;
