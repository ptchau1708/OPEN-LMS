-- pgTAP: SQL 39 — quản trị duyệt tài khoản mới, khoá đề thi, khoá bảng lớp, bản sao lưu.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select * from no_plan();

-- Vai trò mà GoTrue dùng để ghi auth.users (Supabase thật đã có sẵn).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then create role supabase_auth_admin login noinherit; end if;
end $$;
grant usage on schema auth to supabase_auth_admin;
grant select, insert, update on auth.users to supabase_auth_admin;

-- Dữ liệu nền (chèn bằng SQL → có hồ sơ ngay).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00003900-0000-0000-0000-000000000001', 'qt39@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00003900-0000-0000-0000-000000000002', 'gv39@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('00003900-0000-0000-0000-000000000003', 'hs39a@openlms.edu', '{"role":"student","name":"Minh An"}'),
  ('00003900-0000-0000-0000-000000000004', 'hs39b@openlms.edu', '{"role":"student","name":"Bảo Ngọc"}');
insert into v2.classes (id, name, grade, teacher_id) values ('dk-4a', '4A', 4, '00003900-0000-0000-0000-000000000002');
update v2.profiles set class_id = 'dk-4a' where id in ('00003900-0000-0000-0000-000000000003', '00003900-0000-0000-0000-000000000004');
insert into v2.class_members (class_id, user_id, role) values
  ('dk-4a', '00003900-0000-0000-0000-000000000003', 'student'), ('dk-4a', '00003900-0000-0000-0000-000000000004', 'student');
insert into v2.items (id, type, grade, subject, prompt, payload, hint, explanation, owner_id) values
  ('dk-i1', 'MCQ', 4, 'toan', '{"text":"1+1"}', '{"options":[{"id":"a","text":"2"},{"id":"b","text":"3"}]}', 'Đếm ngón tay', 'Vì 1+1=2', '00003900-0000-0000-0000-000000000002'),
  ('dk-i2', 'MCQ', 4, 'toan', '{"text":"2+2"}', '{"options":[{"id":"a","text":"4"},{"id":"b","text":"5"}]}', 'Đếm tiếp', 'Vì 2+2=4', '00003900-0000-0000-0000-000000000002'),
  ('dk-i3', 'MCQ', 5, 'toan', '{"text":"3+3"}', '{"options":[{"id":"a","text":"6"},{"id":"b","text":"7"}]}', null, null, '00003900-0000-0000-0000-000000000002');

-- ---------- 1. Đăng kí qua GoTrue ----------
set local session authorization supabase_auth_admin;
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('00003901-0000-0000-0000-000000000001', 'la@test.local', '{"provider":"email"}', '{"name":"Người Lạ","role":"admin"}'),
  ('00003901-0000-0000-0000-000000000002', 'gvmoi@test.local', '{"provider":"email"}', '{"name":"Cô Mới","role":"teacher"}'),
  ('00003901-0000-0000-0000-000000000003', '0912345678@parent.openlms.edu', '{"provider":"email"}', '{"name":"Mẹ An","role":"parent"}'),
  ('00003901-0000-0000-0000-000000000004', 'hsmoi@test.local', '{"provider":"email"}', '{"name":"Em Mới","role":"student"}'),
  ('00003901-0000-0000-0000-000000000005', 'tao39@openlms.edu', '{"provider":"email"}', '{"name":"Do Quản Trị Tạo"}'),
  ('00003901-0000-0000-0000-000000000006', 'nang@test.local', '{"provider":"email"}', '{"name":"Nâng Quyền"}');
update auth.users set raw_app_meta_data = '{"provider":"email","role":"teacher","username":"tao39"}' where id = '00003901-0000-0000-0000-000000000005';
update auth.users set raw_app_meta_data = '{"provider":"email","role":"admin","username":"nang"}' where id = '00003901-0000-0000-0000-000000000006';
set local session authorization default;

select is((select count(*)::int from v2.profiles where id in ('00003901-0000-0000-0000-000000000001', '00003901-0000-0000-0000-000000000002',
  '00003901-0000-0000-0000-000000000003', '00003901-0000-0000-0000-000000000004', '00003901-0000-0000-0000-000000000006')), 0, 'tự đăng kí → chưa có hồ sơ');
select is((select count(*)::int from v2.signup_requests where user_id::text like '00003901-%' and status = 'pending'), 5, 'năm người vào danh sách chờ duyệt');
select is((select want_role from v2.signup_requests where user_id = '00003901-0000-0000-0000-000000000001'), 'student', 'khai role=admin không được ghi nhận');
select is((select role || '|' || username from v2.profiles where id = '00003901-0000-0000-0000-000000000005'), 'teacher|tao39', 'tài khoản do nhà trường tạo có hồ sơ ngay');
select is((select count(*)::int from v2.signup_requests where user_id = '00003901-0000-0000-0000-000000000005'), 0, '… và không nằm trong danh sách chờ');

-- Người chờ duyệt: xem được tình trạng của mình, không đọc được gì khác.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00003901-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.my_signup() ->> 'status', 'pending', 'người chờ thấy "đang chờ"');
select is((select count(*)::int from v2.items), 0, 'chờ duyệt: không đọc được câu hỏi');
select is((select count(*)::int from v2.profiles), 0, 'chờ duyệt: không đọc được hồ sơ ai');
select is((select count(*)::int from v2.mascots), 0, 'chờ duyệt: không đọc được danh mục');
select throws_ok($$select * from v2.signup_requests$$, '42501', null, 'không đọc thẳng được bảng đăng kí');
select throws_ok($$select v2.signup_list('pending')$$, '42501', null, 'không xem được danh sách đăng kí');
select throws_ok($$select v2.signup_decide('00003901-0000-0000-0000-000000000001', true, 'teacher')$$, '42501', null, 'không tự duyệt được mình');
select throws_ok($$select v2.signup_submit('00003901-0000-0000-0000-000000000001', 'X', 'x', 'teacher', '')$$, '42501', null, 'không gọi được hàm nội bộ');
select is(v2.signup_pending_count(), 0, 'người thường: số chờ duyệt luôn là 0');
-- Giáo viên cũng không duyệt được.
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$select v2.signup_decide('00003901-0000-0000-0000-000000000002', true, 'teacher')$$, '42501', null, 'GV không duyệt được tài khoản');

-- Quản trị duyệt.
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.signup_pending_count(), 5, 'quản trị thấy 5 tài khoản chờ');
select is(jsonb_array_length(v2.signup_list('pending')), 5, 'danh sách chờ có 5 dòng');
select throws_ok($$select v2.signup_decide('00003901-0000-0000-0000-000000000002', true, 'admin')$$, '22023', null, 'không duyệt thẳng thành quản trị');
select throws_ok($$select v2.signup_decide('00003901-0000-0000-0000-000000000004', true, 'student')$$, '22023', null, 'học sinh phải có lớp');
select is(v2.signup_decide('00003901-0000-0000-0000-000000000002', true, 'teacher') ->> 'status', 'approved', 'duyệt giáo viên');
select is(v2.signup_decide('00003901-0000-0000-0000-000000000004', true, 'student', 'dk-4a') ->> 'status', 'approved', 'duyệt học sinh vào lớp 4A');
select is(v2.signup_decide('00003901-0000-0000-0000-000000000003', true, 'parent', null, '00003900-0000-0000-0000-000000000003') ->> 'status', 'approved', 'duyệt phụ huynh, gắn với con');
select is(v2.signup_decide('00003901-0000-0000-0000-000000000001', false, null, null, null, null, 'Không phải người của trường') ->> 'status', 'rejected', 'từ chối người lạ');
select throws_ok($$select v2.signup_decide('00003901-0000-0000-0000-000000000002', false)$$, '22023', null, 'đã duyệt rồi thì không từ chối được nữa');
reset role;
select is((select role || '|' || grade || '|' || class_id from v2.profiles where id = '00003901-0000-0000-0000-000000000004'), 'student|4|dk-4a', 'học sinh có khối và lớp');
select is((select count(*)::int from v2.class_members where user_id = '00003901-0000-0000-0000-000000000004'), 1, '… và nằm trong danh sách lớp');
select is((select username from v2.profiles where id = '00003901-0000-0000-0000-000000000003'), '0912345678', 'phụ huynh đăng nhập bằng số điện thoại');
select is((select count(*)::int from v2.guardian_links where parent_id = '00003901-0000-0000-0000-000000000003'), 1, 'phụ huynh đã gắn với con');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00003901-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.my_signup() ->> 'reason', 'Không phải người của trường', 'người bị từ chối đọc được lí do');
reset role;

-- Chống gửi ồ ạt + báo quản trị.
select lives_ok($$select v2.signup_submit('00003901-0000-0000-0000-000000000006', 'Nâng Quyền', 'nang@test.local', 'teacher', 'Dạy Toán')$$, 'ghi thông tin đăng kí');
select is((select count(*)::int from v2.notifications where user_id = '00003900-0000-0000-0000-000000000001' and kind = 'gv-dang-ky'), 1, 'quản trị nhận thông báo');
select lives_ok($$select v2.signup_gate('mang-a') from generate_series(1, 20)$$, '20 lượt đầu trong một giờ được nhận');
select throws_ok($$select v2.signup_gate('mang-a')$$, 'P0001', null, 'lượt thứ 21 bị chặn');
select lives_ok($$select v2.signup_gate('mang-b')$$, 'mạng khác không bị ảnh hưởng');

-- ---------- 2 + 3. Khối lớp, đề thi ----------
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000002","role":"authenticated"}', true);
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, paper, created_by) values
  ('dk-de', 'Kiểm tra', 'toan', 4, 'dk-4a', now() - interval '1 hour', now() + interval '1 hour', 'published',
   '{"A":[{"id":"s1","itemId":"dk-i1","points":10}],"B":[]}', '00003900-0000-0000-0000-000000000002');
select ok(v2.exam_item_locked('00003900-0000-0000-0000-000000000003', 'dk-i1'), 'câu trong đề đang mở bị khoá');
select ok(not v2.exam_item_locked('00003900-0000-0000-0000-000000000003', 'dk-i2'), 'câu ngoài đề không bị khoá');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000003","role":"authenticated"}', true);
select is((select string_agg(id, ',' order by id) from v2.items where id like 'dk-i%'), 'dk-i2', 'HS chưa ghi khối: lấy khối theo lớp, không thấy khối khác và câu trong đề');
select is(jsonb_array_length(v2.get_items(array['dk-i1', 'dk-i2', 'dk-i3'])), 1, 'lấy theo mã cũng chỉ được câu ngoài đề');
select is((v2.exam_start('dk-de', 'phien-thu-39') -> 'items' -> 0) ?| array['hint', 'explanation', 'key'], false, 'đề gửi xuống không có gợi ý, lời giải, đáp án');
select is((v2.exam_start('dk-de', 'phien-thu-39') -> 'items' -> 0 ->> 'id'), 'dk-i1', '… nhưng vẫn có câu hỏi');
select throws_ok($$select v2.exam_item_locked('00003900-0000-0000-0000-000000000003', 'dk-i1')$$, '42501', null, 'HS không hỏi được câu nào nằm trong đề');
-- GV vẫn thấy đủ.
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from v2.items where id like 'dk-i%'), 3, 'GV thấy đủ câu');

-- ---------- 4. Lớp, liên kết, hồ sơ ----------
select throws_ok($$insert into v2.class_members (class_id, user_id, role) values ('dk-4a', '00003901-0000-0000-0000-000000000005', 'student')$$, '42501', null, 'GV không ghi thẳng danh sách lớp');
select throws_ok($$insert into v2.guardian_links (parent_id, student_id) values ('00003901-0000-0000-0000-000000000003', '00003900-0000-0000-0000-000000000004')$$, '42501', null, 'GV không ghi thẳng liên kết phụ huynh');
select throws_ok($$insert into v2.classes (id, name, grade, teacher_id) values ('dk-x', 'X', 4, '00003900-0000-0000-0000-000000000002')$$, '42501', null, 'GV không tự tạo lớp');
update v2.classes set name = 'Đổi' where id = 'dk-4a';
select is((select name from v2.classes where id = 'dk-4a'), '4A', 'GV không sửa thẳng được lớp');
update v2.profiles set external_code = 'ENV-39', name = 'Tên Khác' where id = '00003900-0000-0000-0000-000000000004';
select is((select name || '|' || external_code from v2.profiles where id = '00003900-0000-0000-0000-000000000004'), 'Bảo Ngọc|ENV-39', 'GV sửa được mã ngoài của HS lớp mình, không sửa được tên');
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000004","role":"authenticated"}', true);
update v2.profiles set external_code = 'TU-DOI' where id = '00003900-0000-0000-0000-000000000004';
select is((select external_code from v2.profiles where id = '00003900-0000-0000-0000-000000000004'), 'ENV-39', 'HS không tự đổi được mã của mình');
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000003","role":"authenticated"}', true);
update v2.profiles set name = 'Tên Khác', grade = 5, avatar_color = '#112233' where id = '00003900-0000-0000-0000-000000000003';
select is((select name || '|' || coalesce(grade::text, '-') || '|' || avatar_color from v2.profiles where id = '00003900-0000-0000-0000-000000000003'),
  'Minh An|-|#112233', 'HS đổi được màu, không đổi được tên và khối');

-- ---------- 5. Ảnh thảo luận, mã TV ----------
reset role;
insert into v2.discussions (id, class_id, title, created_by) values ('00003902-0000-0000-0000-000000000001', 'dk-4a', 'Phòng', '00003900-0000-0000-0000-000000000002');
insert into v2.discussion_posts (discussion_id, room_id, tab_id, author_id, body, images, status) values
  ('00003902-0000-0000-0000-000000000001', 'chung', 'y-kien', '00003900-0000-0000-0000-000000000004', 'Hiện', '["00003902-0000-0000-0000-000000000001/00003900-0000-0000-0000-000000000004/a.jpg"]', 'visible'),
  ('00003902-0000-0000-0000-000000000001', 'chung', 'y-kien', '00003900-0000-0000-0000-000000000004', 'Ẩn', '["00003902-0000-0000-0000-000000000001/00003900-0000-0000-0000-000000000004/b.jpg"]', 'hidden');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000003","role":"authenticated"}', true);
select ok(v2.can_read_discussion_image('00003902-0000-0000-0000-000000000001/00003900-0000-0000-0000-000000000004/a.jpg'), 'bạn cùng lớp mở được ảnh của bài đang hiện');
select ok(not v2.can_read_discussion_image('00003902-0000-0000-0000-000000000001/00003900-0000-0000-0000-000000000004/b.jpg'), '… không mở được ảnh của bài đã ẩn');
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000004","role":"authenticated"}', true);
select ok(v2.can_read_discussion_image('00003902-0000-0000-0000-000000000001/00003900-0000-0000-0000-000000000004/b.jpg'), 'người gửi vẫn xem được ảnh của mình');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9"}', true);
select is((select count(v2.find_live_screen('000000')) from generate_series(1, 30)), 0::bigint, '30 lần sai mã: trả về trống');
select throws_ok($$select v2.find_live_screen('000000')$$, 'P0001', null, 'lần thứ 31 phải chờ');
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.10"}', true);
select is(v2.find_live_screen('000000'), null, 'mạng khác vẫn nhập được');
reset role;

-- ---------- 6. Bản sao lưu ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$select v2.backup_tables()$$, '42501', null, 'GV không tải được bản sao lưu');
select throws_ok($$select v2.backup_rows('profiles')$$, '42501', null, 'GV không đọc được bảng qua hàm sao lưu');
select set_config('request.jwt.claims', '{"sub":"00003900-0000-0000-0000-000000000001","role":"authenticated"}', true);
select ok(exists (select 1 from jsonb_array_elements(v2.backup_tables()) t where t ->> 'name' = 'profiles' and (t ->> 'rows')::int >= 8), 'quản trị xem danh sách bảng');
select ok(not exists (select 1 from jsonb_array_elements(v2.backup_tables()) t where t ->> 'name' in ('google_task_links', 'lti_platform_keys', 'push_config', 'garden_tv_keys')), 'không gồm bảng chứa khoá bí mật');
select is(jsonb_array_length(v2.backup_rows('items', 0, 2)), 2, 'đọc theo từng phần');
select throws_ok($$select v2.backup_rows('push_config')$$, '22023', null, 'không đọc được bảng chứa khoá');
reset role;

select * from finish();
rollback;
