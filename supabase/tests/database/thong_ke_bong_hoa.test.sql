-- pgTAP: SQL 62 — thống kê bông hoa của lớp, từng em; mỗi lượt hoa có nguồn rõ ràng.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(38);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f621-0000-0000-0000-000000000001', 'tk-gv@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000f621-0000-0000-0000-000000000002', 'tk-gv2@test.local', '{"role":"teacher","name":"Thầy Minh"}'),
  ('0000f621-0000-0000-0000-000000000009', 'tk-admin@test.local', '{"role":"teacher","name":"Hiệu trưởng"}'),
  ('0000f622-0000-0000-0000-000000000001', 'tkan@openlms.edu', '{"role":"student","name":"An"}'),
  ('0000f622-0000-0000-0000-000000000002', 'tkbinh@openlms.edu', '{"role":"student","name":"Bình"}'),
  ('0000f622-0000-0000-0000-000000000003', 'tkchi@openlms.edu', '{"role":"student","name":"Chi"}');
update v2.profiles set role = 'admin' where id = '0000f621-0000-0000-0000-000000000009';
insert into v2.classes (id, name, grade, teacher_id) values ('tk-5a', '5A', 5, '0000f621-0000-0000-0000-000000000001'), ('tk-5b', '5B', 5, '0000f621-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'tk-5a' where id in ('0000f622-0000-0000-0000-000000000001', '0000f622-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'tk-5b' where id = '0000f622-0000-0000-0000-000000000003';
insert into v2.class_members (class_id, user_id, role) values ('tk-5a', '0000f622-0000-0000-0000-000000000001', 'student'), ('tk-5b', '0000f622-0000-0000-0000-000000000003', 'student');
insert into v2.items (id, type, grade, subject, prompt, payload, stars) select 'tk-i' || g, 'MCQ', 5, case when g < 8 then 'toan' else 'khoa-hoc' end, '{"text":"Câu"}', '{}', 1 from generate_series(1, 9) g;
insert into v2.lessons (id, title, grade, subject, status, owner_id) values ('tk-l1', 'Phân số', 5, 'toan', 'published', '0000f621-0000-0000-0000-000000000001');
insert into v2.lesson_slides (id, lesson_id, position, layout, data) select 'tk-s' || g, 'tk-l1', g, 'activity', jsonb_build_object('itemId', 'tk-i' || g) from generate_series(3, 5) g;
insert into v2.live_sessions (id, pin, lesson_id, class_id, teacher_id) values ('0000f623-0000-0000-0000-000000000001', '620001', 'tk-l1', 'tk-5a', '0000f621-0000-0000-0000-000000000001');
insert into v2.assignments (id, target_type, target_id, title, class_id, created_by) values ('tk-a1', 'practice', 'tk-p', 'Luyện cuối tuần', 'tk-5a', '0000f621-0000-0000-0000-000000000001');

-- ---------- Nguồn của một dòng sổ ----------
select is(v2._flower_src('item', 'tk-i1', 'item:tk-i1:lesson:tk-l1', null), 'bai-giang', 'câu trong bài giảng');
select is(v2._flower_src('item', 'tk-i1', 'item:tk-i1:live:0000f623-0000-0000-0000-000000000001', null), 'truc-tiep', 'câu trong giờ trực tiếp');
select is(v2._flower_src('item', 'tk-i1', 'item:tk-i1:assignment:tk-a1', null), 'bai-giang', 'câu trong bài được giao');
select is(v2._flower_src('item', 'tk-i1', 'item:tk-i1:free', null), 'tu-luyen', 'lượt tự luyện cũ, chưa rõ mục');
select is(v2._flower_src('item', 'tk-i1', 'item:tk-i1:free', 'leo-thap'), 'leo-thap', 'có ghi mục thì theo mục');
select is(v2._flower_src('item', 'tk-i1', 'item:tk-i1:lesson:tk-l1', 'leo-thap'), 'bai-giang', 'ngữ cảnh bài giảng vẫn là bài giảng');
select is(v2._flower_src('item', null, 'la', null), 'tu-luyen', 'dòng lạ không làm hỏng thống kê');
select is(array(select v2._flower_src(t, null, 'x', null) from unnest(array['lesson', 'live', 'arena', 'work', 'behavior', 'bonus', 'shop']) with ordinality u(t, n) order by n),
  array['bai-giang', 'truc-tiep', 'dau', 'bai-viet', 'khen', 'khen', 'doi-do'], 'các loại còn lại');

-- ---------- Ghi sổ qua đúng đường app dùng ----------
create or replace function pg_temp.lam(p_origin text, p_user uuid, p_item text, p_ok boolean, p_lesson text default null, p_live uuid default null, p_asg text default null, p_key text default null, p_at timestamptz default null) returns jsonb
language sql as $$ select v2.record_grade_from(p_origin => p_origin, p_user => p_user, p_item_id => p_item, p_response => '{"choice":"a"}', p_graded => true, p_correct => p_ok, p_score => (case when p_ok then 1 else 0 end)::real,
  p_lesson_id => p_lesson, p_assignment_id => p_asg, p_live_session_id => p_live, p_client_event_id => p_key, p_answered_at => p_at) $$;
select is((pg_temp.lam('leo-thap', '0000f622-0000-0000-0000-000000000001', 'tk-i1', true) ->> 'starsAwarded')::int, 1, 'Leo tháp: câu đúng được 1 hoa');
select is((select origin from v2.reward_ledger where user_id = '0000f622-0000-0000-0000-000000000001' and source_id = 'tk-i1'), 'leo-thap', 'sổ ghi rõ mục Leo tháp');
select is((pg_temp.lam('on-lai', '0000f622-0000-0000-0000-000000000001', 'tk-i1', true) ->> 'starsAwarded')::int, 0, 'câu đã có hoa làm lại ở mục khác thì không thêm hoa');
select is((select origin from v2.reward_ledger where user_id = '0000f622-0000-0000-0000-000000000001' and source_id = 'tk-i1'), 'leo-thap', 'và không đổi nguồn đã ghi');
select is((pg_temp.lam('on-lai', '0000f622-0000-0000-0000-000000000001', 'tk-i2', false) ->> 'starsAwarded')::int, 0, 'làm sai thì chưa có hoa');
select pg_temp.lam('on-lai', '0000f622-0000-0000-0000-000000000001', 'tk-i2', true);
select pg_temp.lam('luyen-dang', '0000f622-0000-0000-0000-000000000001', 'tk-i8', true);
select pg_temp.lam('bay-ba', '0000f622-0000-0000-0000-000000000001', 'tk-i9', true);
select is((select origin from v2.reward_ledger where user_id = '0000f622-0000-0000-0000-000000000001' and source_id = 'tk-i9'), null, 'mục lạ thì để trống, vẫn có hoa');
select pg_temp.lam('leo-thap', '0000f622-0000-0000-0000-000000000001', 'tk-i3', true, 'tk-l1');
select pg_temp.lam(null, '0000f622-0000-0000-0000-000000000001', 'tk-i4', true, 'tk-l1');
select is((select count(*)::int from v2.reward_ledger where user_id = '0000f622-0000-0000-0000-000000000001' and origin is not null and dedupe_key like '%lesson%'), 0, 'câu trong bài giảng không mang nhãn tự luyện');
select pg_temp.lam(null, '0000f622-0000-0000-0000-000000000001', 'tk-i5', true, null, '0000f623-0000-0000-0000-000000000001');
select pg_temp.lam(null, '0000f622-0000-0000-0000-000000000001', 'tk-i6', true, null, null, 'tk-a1');
select pg_temp.lam('luyen-dang', '0000f622-0000-0000-0000-000000000001', 'tk-i9', true, 'tk-l1', null, 'tk-a1');
select is((select origin from v2.reward_ledger where user_id = '0000f622-0000-0000-0000-000000000001' and dedupe_key = 'item:tk-i9:free'), null, 'làm ở bài khác không sửa nguồn của lượt tự luyện cũ');
select v2._award('0000f622-0000-0000-0000-000000000001', 3, 3, 30, 'Hoàn thành bài: Phân số', 'lesson', 'tk-l1', 'lesson:tk-l1', null);
select v2._award('0000f622-0000-0000-0000-000000000001', 2, 2, 20, 'Thầy/cô khen: Giúp bạn', 'behavior', 'b1', 'behavior:b1', '0000f621-0000-0000-0000-000000000001');
select v2._award('0000f622-0000-0000-0000-000000000001', 5, 5, 50, 'Thắng trận Đấu 1–1', 'arena', 'd1', 'duel:d1', null);
select v2._award('0000f622-0000-0000-0000-000000000001', 0, -4, 0, 'Đổi hoa lấy: Mũ', 'shop', 'hat', 'shop:hat', null);
select v2._award('0000f622-0000-0000-0000-000000000002', 1, 1, 10, 'Trả lời đúng', 'item', 'tk-i1', 'item:tk-i1:free', null);
update v2.reward_ledger set at = '2026-10-05T16:59:00Z' where user_id = '0000f622-0000-0000-0000-000000000002';
select v2._award('0000f622-0000-0000-0000-000000000003', 9, 9, 90, 'Thầy/cô khen thưởng', 'bonus', null, 'bonus:x', null);

-- ---------- Quyền ----------
select is(has_function_privilege('authenticated', 'v2.record_grade_from(text, uuid, text, jsonb, boolean, boolean, real, text, text, uuid, int, int, text, timestamptz)', 'execute'), false, 'người dùng không tự gọi được hàm cộng hoa');
select is(has_function_privilege('anon', 'v2.flower_stats(text, timestamptz, timestamptz)', 'execute'), false, 'chưa đăng nhập thì không xem được');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000f622-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.flower_stats('tk-5a') $$, '42501', 'Chỉ thầy/cô của lớp mới xem được thống kê bông hoa.', 'học sinh không xem được cả lớp');
select throws_ok($$ select v2.flower_log('tk-5a', auth.uid()) $$, '42501', null, 'học sinh không xem được nhật ký');
select set_config('request.jwt.claims', '{"sub":"0000f621-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.flower_stats('tk-5a') $$, '42501', null, 'thầy/cô lớp khác không xem được');
select throws_ok($$ select v2.flower_log('tk-5b', '0000f622-0000-0000-0000-000000000001') $$, 'P0002', 'Em này không có trong lớp.', 'không mượn lớp mình để xem em lớp khác');
select set_config('request.jwt.claims', '{"sub":"0000f621-0000-0000-0000-000000000009","role":"authenticated"}', true);
select is(jsonb_array_length(v2.flower_stats('tk-5a')), 2, 'quản trị xem được mọi lớp');

-- ---------- Cả lớp ----------
select set_config('request.jwt.claims', '{"sub":"0000f621-0000-0000-0000-000000000001","role":"authenticated"}', true);
create temp table tk as select x ->> 'userId' as id, x from jsonb_array_elements(v2.flower_stats('tk-5a')) x;
select is((select count(*)::int from tk), 2, 'mỗi em một dòng, chỉ em trong lớp');
select is((select x -> 'sources' from tk where id = '0000f622-0000-0000-0000-000000000001'),
  '{"leo-thap":1,"on-lai":1,"luyen-dang":1,"tu-luyen":1,"bai-giang":7,"truc-tiep":1,"khen":2,"dau":5}'::jsonb, 'hoa chia đúng từng nguồn');
select is((select (x ->> 'spent')::int from tk where id = '0000f622-0000-0000-0000-000000000001'), 4, 'đã đổi đồ hết 4');
select is((select (x ->> 'balance')::int from tk where id = '0000f622-0000-0000-0000-000000000001'), 15, 'đang có = nhận 19 trừ 4');
select is((select x from tk where id = '0000f622-0000-0000-0000-000000000002'), jsonb_build_object('userId', '0000f622-0000-0000-0000-000000000002', 'balance', 1, 'spent', 0, 'sources', '{"tu-luyen":1}'::jsonb), 'em chỉ có một lượt cũ');
select is((select x -> 'sources' from jsonb_array_elements(v2.flower_stats('tk-5a', '2026-10-05T17:00:00Z')) x where x ->> 'userId' = '0000f622-0000-0000-0000-000000000002'), '{}'::jsonb, 'ngoài đợt thì không đếm');
select is((select (x ->> 'balance')::int from jsonb_array_elements(v2.flower_stats('tk-5a', '2026-10-05T17:00:00Z')) x where x ->> 'userId' = '0000f622-0000-0000-0000-000000000002'), 1, 'nhưng số đang có vẫn đủ');

-- ---------- Từng việc ----------
create temp table nk as select x from jsonb_array_elements(v2.flower_log('tk-5a', '0000f622-0000-0000-0000-000000000001') -> 'rows') x;
select is((select sum((x ->> 'coins')::int)::int from nk), 15, 'cộng nhật ký bằng số đang có');
select is((select x - 'at' - 'day' from nk where x ->> 'source' = 'bai-giang' and x ->> 'title' = 'Phân số'),
  '{"userId":"0000f622-0000-0000-0000-000000000001","source":"bai-giang","title":"Phân số","subject":"toan","coins":5,"answers":2,"done":true}'::jsonb, 'một bài giảng gộp một dòng: 2 câu đúng và hoàn thành bài');
select is((select x ->> 'title' from nk where x ->> 'source' = 'bai-giang' and x ->> 'title' <> 'Phân số' and x ->> 'subject' = 'toan'), 'Luyện cuối tuần', 'bài được giao hiện tên bài');
select is((select x ->> 'title' from nk where x ->> 'source' = 'truc-tiep'), 'Phân số', 'giờ trực tiếp hiện tên bài giảng');
select is((select x ->> 'by' from nk where x ->> 'source' = 'khen'), 'Cô Lan', 'lời khen có tên người khen');
select is((select x ->> 'title' from nk where x ->> 'source' = 'doi-do'), 'Đổi hoa lấy: Mũ', 'đổi đồ cũng nằm trong nhật ký');
select is((v2.flower_log('tk-5a', null, null, null, 1) ->> 'more')::boolean, true, 'quá nhiều dòng thì báo còn nữa');
select is((select x ->> 'day' from jsonb_array_elements(v2.flower_log('tk-5a', '0000f622-0000-0000-0000-000000000002') -> 'rows') x), '2026-10-05', 'ngày tính theo giờ Việt Nam');
select * from finish();
rollback;
