-- pgTAP: SQL 44 — phân quyền chức năng và ứng dụng cho học sinh, giáo viên (docs/PHAN_QUYEN.md).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(67);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000044-0000-0000-0000-000000000001', 'p-ad@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00000044-0000-0000-0000-000000000002', 'p-cn@test.local', '{"role":"teacher","name":"Cô Chủ Nhiệm"}'),
  ('00000044-0000-0000-0000-000000000003', 'p-cd@test.local', '{"role":"teacher","name":"Thầy Cùng Dạy"}'),
  ('00000044-0000-0000-0000-000000000004', 'p-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000044-0000-0000-0000-000000000011', 'p-hs1@test.local', '{"role":"student","name":"An"}'),
  ('00000044-0000-0000-0000-000000000012', 'p-hs2@test.local', '{"role":"student","name":"Bình"}'),
  ('00000044-0000-0000-0000-000000000013', 'p-hs3@test.local', '{"role":"student","name":"Chi"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000044-0000-0000-0000-000000000001', 'admin', 'Quản trị', 'p.ad', null),
  ('00000044-0000-0000-0000-000000000002', 'teacher', 'Cô Chủ Nhiệm', 'p.cn', null),
  ('00000044-0000-0000-0000-000000000003', 'teacher', 'Thầy Cùng Dạy', 'p.cd', null),
  ('00000044-0000-0000-0000-000000000004', 'teacher', 'Cô Lớp Khác', 'p.lk', null),
  ('00000044-0000-0000-0000-000000000011', 'student', 'An', 'p.hs1', 5),
  ('00000044-0000-0000-0000-000000000012', 'student', 'Bình', 'p.hs2', 5),
  ('00000044-0000-0000-0000-000000000013', 'student', 'Chi', 'p.hs3', 5)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('q44-a', 'Q44A', 5, '00000044-0000-0000-0000-000000000002'), ('q44-b', 'Q44B', 5, '00000044-0000-0000-0000-000000000004');
insert into v2.class_members (class_id, user_id, role) values
  ('q44-a', '00000044-0000-0000-0000-000000000002', 'teacher'), ('q44-a', '00000044-0000-0000-0000-000000000003', 'teacher'),
  ('q44-b', '00000044-0000-0000-0000-000000000004', 'teacher'),
  ('q44-a', '00000044-0000-0000-0000-000000000011', 'student'), ('q44-a', '00000044-0000-0000-0000-000000000012', 'student'), ('q44-a', '00000044-0000-0000-0000-000000000013', 'student');
update v2.profiles set class_id = 'q44-a' where id::text like '00000044-0000-0000-0000-00000000001_';
insert into v2.external_apps (id, name, allowed_origins, enabled, lti, scope, created_by) values
  ('q44-truong', 'App trường', '{https://a.test}', true, '{"clientId":"q44-client-1","jwksUrl":"https://k.test/jwks","deploymentId":"1","loginUrl":"https://a.test/l","launchUrl":"https://a.test/x"}', 'school', '00000044-0000-0000-0000-000000000001'),
  ('q44-rieng', 'App của thầy cùng dạy', '{}', true, '{"clientId":"q44-client-2","jwksUrl":"https://k.test/jwks","deploymentId":"1","loginUrl":"https://b.test/l","launchUrl":"https://b.test/x"}', 'teacher', '00000044-0000-0000-0000-000000000003');
insert into v2.class_pages (id, class_id, title, kind, url, parent_id, created_by) values
  ('00000044-0000-0000-0000-0000000000a1', 'q44-a', 'Trang cha', 'link', 'https://w.test/1', null, '00000044-0000-0000-0000-000000000002'),
  ('00000044-0000-0000-0000-0000000000a2', 'q44-a', 'Trang con', 'link', 'https://w.test/2', '00000044-0000-0000-0000-0000000000a1', '00000044-0000-0000-0000-000000000002');
insert into v2.discussions (id, class_id, title, created_by) values ('00000044-0000-0000-0000-0000000000d1', 'q44-a', 'Phòng 1', '00000044-0000-0000-0000-000000000002');

-- ---------- quyền gọi ----------
select ok(not has_table_privilege('authenticated', 'v2.access_rules', 'select') and not has_table_privilege('authenticated', 'v2.access_rules', 'insert'), 'không đụng thẳng được vào bảng quyền');
select ok(not has_function_privilege('anon', 'v2.access_switch(text,text,text,boolean)', 'execute'), 'khách không đặt được quyền');
select ok(not has_function_privilege('authenticated', 'v2._access_off(uuid,text)', 'execute'), 'không dò được quyền của người khác');
select ok(not has_function_privilege('authenticated', 'v2.lti_may_open(uuid,text,uuid)', 'execute'), 'chỉ máy chủ hỏi được lti_may_open');
select ok(not has_function_privilege('authenticated', 'v2.ai_quota_take(uuid,text,int)', 'execute'), 'lượt AI vẫn chỉ máy chủ lấy');

-- ---------- mặc định: mở hết ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000011","role":"authenticated"}', true);
select is(v2.my_access(), '{"off":[]}'::jsonb, 'chưa đặt gì thì mở hết');
select is(jsonb_array_length(v2.list_lti_tools()), 2, 'em thấy app của trường và app của thầy cùng dạy');
select is((select count(*)::int from v2.class_pages where class_id = 'q44-a'), 2, 'em thấy cả hai trang học');
select throws_ok($$ select v2.access_switch('lop', 'q44-a', 'dau-truong', true) $$, '42501', null, 'học sinh không đặt được quyền');
select throws_ok($$ select v2.access_board('q44-a') $$, '42501', null, 'học sinh không xem được bảng quyền');

-- ---------- chủ nhiệm: tắt cả lớp, chọn từng em ----------
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$ select v2.access_switch('lop', 'q44-a', 'dau-truong', false) $$, 'chủ nhiệm tắt Đấu trường của lớp');
select throws_ok($$ select v2.access_switch('lop', 'q44-b', 'dau-truong', false) $$, '42501', null, 'không đặt được cho lớp khác');
select throws_ok($$ select v2.access_switch('truong-hs', null, 'dau-truong', false) $$, '42501', null, 'không đặt được cho cả trường');
select throws_ok($$ select v2.access_switch('truong-gv', null, 'on-thi', false) $$, '42501', null, 'không phân quyền giáo viên được');
select throws_ok($$ select v2.access_pick('gv', null, 'on-thi', '{}') $$, '22023', null, 'phạm vi lạ bị chặn');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000011","role":"authenticated"}', true);
select is(v2.my_access(), '{"off":["dau-truong"]}'::jsonb, 'em thấy Đấu trường đã tắt');
select throws_ok($$ insert into v2.cup_players (cup_id, user_id) values (gen_random_uuid(), auth.uid()) $$, '42501', null, 'không ghi thẳng được vào giải đấu');
select throws_like($$ select v2.duel_create_bot('Toan') $$, '%chưa mở phần này%', 'máy chủ chặn tạo trận đấu');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$ select v2.access_pick('lop', 'q44-a', 'dau-truong', array['00000044-0000-0000-0000-000000000011']::uuid[]) $$, 'lớp tắt, riêng An được chơi');
select is((select jsonb_agg(x -> 'who' order by x ->> 'who') from jsonb_array_elements(v2.access_board('q44-a') -> 'rules') x), '["hs", "lop"]'::jsonb, 'ghi một mức lớp và một ngoại lệ');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000011","role":"authenticated"}', true);
select ok(v2.can_use('dau-truong'), 'An chơi được');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000012","role":"authenticated"}', true);
select ok(not v2.can_use('dau-truong'), 'Bình thì không');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$ select v2.access_pick('lop', 'q44-a', 'dau-truong', array['00000044-0000-0000-0000-000000000011', '00000044-0000-0000-0000-000000000012', '00000044-0000-0000-0000-000000000013']::uuid[]) $$, 'chọn hết các em');
select is(jsonb_array_length(v2.access_board('q44-a') -> 'rules'), 0, 'chọn hết = mở cho cả lớp, không còn dòng nào');
select lives_ok($$ select v2.access_pick('lop', 'q44-a', 'thao-luan', array['00000044-0000-0000-0000-000000000011', '00000044-0000-0000-0000-000000000012']::uuid[]) $$, 'lớp mở, riêng Chi không vào Thảo luận');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000013","role":"authenticated"}', true);
select is((select count(*)::int from v2.discussions where class_id = 'q44-a'), 0, 'Chi không đọc được phòng thảo luận');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000012","role":"authenticated"}', true);
select is((select count(*)::int from v2.discussions where class_id = 'q44-a'), 1, 'Bình vẫn vào được');

-- ---------- trang học ----------
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$ select v2.access_pick('lop', 'q44-a', 'trang:00000044-0000-0000-0000-0000000000a1', array['00000044-0000-0000-0000-000000000011']::uuid[]) $$, 'trang cha chỉ dành cho An');
select throws_ok($$ select v2.access_switch('lop', 'q44-a', 'trang:00000044-0000-0000-0000-0000000000ff', false) $$, 'P0002', null, 'trang không có trong lớp');
select is((select count(*)::int from v2.class_pages where class_id = 'q44-a'), 2, 'cô vẫn thấy đủ trang');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000012","role":"authenticated"}', true);
select is((select count(*)::int from v2.class_pages where class_id = 'q44-a'), 0, 'Bình không thấy trang cha lẫn trang con');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000011","role":"authenticated"}', true);
select is((select count(*)::int from v2.class_pages where class_id = 'q44-a'), 2, 'An thấy cả hai');

-- ---------- ứng dụng ngoài ----------
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000003","role":"authenticated"}', true);
select is((v2.access_board('q44-a') ->> 'full')::boolean, false, 'giáo viên cùng dạy không có toàn quyền');
select is(v2.access_board('q44-a') -> 'mine', '["app:q44-rieng"]'::jsonb, 'chỉ đặt được cho app của mình');
select throws_ok($$ select v2.access_switch('lop', 'q44-a', 'dau-truong', false) $$, '42501', null, 'giáo viên cùng dạy không tắt chức năng của lớp');
select throws_ok($$ select v2.access_switch('lop', 'q44-a', 'app:q44-truong', false) $$, '42501', null, 'cũng không tắt app của trường');
select lives_ok($$ select v2.access_pick('lop', 'q44-a', 'app:q44-rieng', array['00000044-0000-0000-0000-000000000012']::uuid[]) $$, 'chọn em được mở app của mình');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000011","role":"authenticated"}', true);
select is((select jsonb_agg(x ->> 'id') from jsonb_array_elements(v2.list_lti_tools()) x), '["q44-truong"]'::jsonb, 'An không thấy app riêng nữa');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$ select v2.access_switch('lop', 'q44-a', 'app:q44-rieng', false), v2.access_switch('lop', 'q44-a', 'app:q44-truong', false) $$, 'chủ nhiệm tắt cả hai app');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select v2.access_switch('lop', 'q44-a', 'app:q44-rieng', true) $$, '42501', null, 'chủ nhiệm đã tắt thì người thêm app không tự mở lại');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000012","role":"authenticated"}', true);
select is(jsonb_array_length(v2.list_lti_tools()), 0, 'em không thấy app nào');
select is(v2.get_external_app('q44-truong'), null, 'không đăng nhập được vào app của trường');
reset role;
select ok(not v2.lti_may_open('00000044-0000-0000-0000-000000000012', 'q44-truong'), 'máy chủ LTI cũng từ chối');
select ok(v2.lti_may_open('00000044-0000-0000-0000-000000000002', 'q44-truong'), 'cô giáo vẫn mở được');

-- ---------- quản trị: học sinh cả trường ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select v2.access_switch('truong-hs', null, 'cua-hang', false) $$, 'quản trị tắt Tủ đồ cho cả trường');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$ select v2.access_pick('lop', 'q44-a', 'cua-hang', array['00000044-0000-0000-0000-000000000011']::uuid[]) $$, 'lớp vẫn lưu được lựa chọn của mình');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000011","role":"authenticated"}', true);
select ok(not v2.can_use('cua-hang'), 'nhưng cả trường tắt thì không em nào được dùng');

-- ---------- quản trị: giáo viên ----------
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select v2.access_switch('truong-gv', null, 'thao-luan', false) $$, 'tắt Thảo luận với mọi giáo viên');
select lives_ok($$ select v2.access_pick('truong-gv', null, 'thao-luan', array['00000044-0000-0000-0000-000000000004']::uuid[]) $$, 'riêng cô lớp khác được dùng');
select lives_ok($$ select v2.access_switch('truong-gv', null, 'ung-dung-rieng', false), v2.access_switch('truong-gv', null, 'ai', false) $$, 'tắt tự thêm app và AI');
select ok(v2.can_use('thao-luan'), 'quản trị luôn dùng được');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_like($$ insert into v2.discussions (class_id, title, created_by) values ('q44-a', 'Phòng 2', auth.uid()) $$, '%Quản trị chưa mở%', 'cô không mở được phòng mới');
select is((select count(*)::int from v2.discussions where class_id = 'q44-a'), 1, 'nhưng vẫn xem được phòng cũ');
select throws_like($$ insert into v2.external_apps (id, name, enabled, lti, scope, created_by) values ('q44-moi', 'App mới', true, '{"clientId":"q44-client-3","jwksUrl":"https://k.test/jwks","deploymentId":"1","loginUrl":"https://c.test/l","launchUrl":"https://c.test/x"}', 'teacher', auth.uid()) $$, '%Quản trị chưa mở%', 'không tự thêm app được');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000004","role":"authenticated"}', true);
select lives_ok($$ insert into v2.discussions (class_id, title, created_by) values ('q44-b', 'Phòng B', auth.uid()) $$, 'cô được cho phép riêng thì mở được');
reset role;
select throws_like($$ select v2.ai_quota_take('00000044-0000-0000-0000-000000000002', 'generate', 10) $$, '%trợ giúp AI%', 'giáo viên bị tắt AI');
select is(v2.ai_quota_take('00000044-0000-0000-0000-000000000011', 'grade', 10), 1, 'bài của em vẫn được chấm');
select is((select count(*)::int from v2.access_rules where who = 'gv'), 1, 'chỉ ghi một ngoại lệ giáo viên');

-- ---------- bài giảng, nhận xét TT27 ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select v2.access_switch('truong-gv', null, 'bai-giang', false), v2.access_switch('truong-gv', null, 'tt27', false) $$, 'quản trị tắt Bài giảng và Nhận xét TT27');
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_like($$ insert into v2.lessons (title, subject, grade) values ('Bài mới', 'toan', 5) $$, '%Quản trị chưa mở%', 'cô không tạo được bài giảng');
select throws_like($$ insert into v2.tt27_evaluations (student_id, class_id, term_id, school_year, data) values ('00000044-0000-0000-0000-000000000011', 'q44-a', 'GK1', '2026-2027', '{}') $$, '%Quản trị chưa mở%', 'cô không ghi được nhận xét');
reset role;

-- ---------- thông báo ----------
select set_config('request.jwt.claims', '{"sub":"00000044-0000-0000-0000-000000000002","role":"authenticated"}', true);
delete from v2.access_rules where who in ('lop', 'hs') and key in ('thao-luan', 'dau-truong');
insert into v2.access_rules (who, who_id, key, allow) values ('hs', '00000044-0000-0000-0000-000000000011', 'thao-luan', false);
delete from v2.notifications where user_id in ('00000044-0000-0000-0000-000000000011', '00000044-0000-0000-0000-000000000012', '00000044-0000-0000-0000-000000000002');
insert into v2.notifications (user_id, kind, title, link) values
  ('00000044-0000-0000-0000-000000000011', 'thu', 'Phòng có bài mới', '/thao-luan/x'),
  ('00000044-0000-0000-0000-000000000011', 'thu', 'Bài giao mới', '/bai/x'),
  ('00000044-0000-0000-0000-000000000011', 'thu', 'Giải đấu mới', '/choi/giai/x'),
  ('00000044-0000-0000-0000-000000000012', 'thu', 'Phòng có bài mới', '/thao-luan/x'),
  ('00000044-0000-0000-0000-000000000002', 'thu', 'Phòng có bài mới', '/thao-luan/x');
select is((select count(*)::int from v2.notifications where user_id = '00000044-0000-0000-0000-000000000011' and link like '/thao-luan%'), 0, 'em bị tắt Thảo luận thì không nhận thông báo của phòng');
select is((select count(*)::int from v2.notifications where user_id = '00000044-0000-0000-0000-000000000011'), 2, 'các thông báo khác em vẫn nhận');
select is((select count(*)::int from v2.notifications where user_id = '00000044-0000-0000-0000-000000000012'), 1, 'bạn khác vẫn nhận');
select is((select count(*)::int from v2.notifications where user_id = '00000044-0000-0000-0000-000000000002'), 1, 'giáo viên vẫn nhận dù đang bị tắt tạo phòng');

-- ---------- dọn theo ----------
delete from v2.external_apps where id = 'q44-truong';
delete from v2.class_pages where id = '00000044-0000-0000-0000-0000000000a1';
select is((select count(*)::int from v2.access_rules where key in ('app:q44-truong', 'trang:00000044-0000-0000-0000-0000000000a1')), 0, 'xoá app, trang thì quyền xoá theo');
delete from auth.users where id = '00000044-0000-0000-0000-000000000011';
select is((select count(*)::int from v2.access_rules where who_id = '00000044-0000-0000-0000-000000000011'), 0, 'xoá tài khoản thì quyền xoá theo');

select * from finish();
rollback;
