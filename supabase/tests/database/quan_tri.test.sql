-- pgTAP: trang quản trị — cài đặt giao diện, kho nội dung toàn trường, thùng rác, nhật ký, vai trò (SQL 47).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(119);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f701-0000-0000-0000-000000000001', 'qt-a@test.local', '{"role":"teacher","name":"Cô An"}'),
  ('0000f701-0000-0000-0000-000000000002', 'qt-b@test.local', '{"role":"teacher","name":"Thầy Bình"}'),
  ('0000f701-0000-0000-0000-000000000009', 'qt-qt@test.local', '{"role":"teacher","name":"Quản trị"}'),
  ('0000f702-0000-0000-0000-000000000001', 'qt-h1@test.local', '{"role":"student","name":"Ánh Đào"}'),
  ('0000f702-0000-0000-0000-000000000002', 'qt-h2@test.local', '{"role":"student","name":"Bách"}'),
  ('0000f703-0000-0000-0000-000000000001', 'qt-ph@test.local', '{"role":"parent","name":"Mẹ Đào"}');
insert into v2.profiles (id, role, name, username) values
  ('0000f701-0000-0000-0000-000000000001', 'teacher', 'Cô An', 'qt.a'),
  ('0000f701-0000-0000-0000-000000000002', 'teacher', 'Thầy Bình', 'qt.b'),
  ('0000f701-0000-0000-0000-000000000009', 'admin', 'Quản trị', 'qt.qt'),
  ('0000f702-0000-0000-0000-000000000001', 'student', 'Ánh Đào', 'qt.h1'),
  ('0000f702-0000-0000-0000-000000000002', 'student', 'Bách', 'qt.h2'),
  ('0000f703-0000-0000-0000-000000000001', 'parent', 'Mẹ Đào', 'qt.ph')
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username;
insert into v2.classes (id, name, grade, teacher_id) values ('qt-5a', '5A', 5, '0000f701-0000-0000-0000-000000000001'), ('qt-5b', '5B', 5, null);
update v2.profiles set grade = 5, class_id = 'qt-5a' where id in ('0000f702-0000-0000-0000-000000000001', '0000f702-0000-0000-0000-000000000002');

insert into v2.lessons (id, title, subject, grade, owner_id, status) values ('qt-l1', 'Phân số thập phân', 'toan', 5, '0000f701-0000-0000-0000-000000000001', 'published'), ('qt-l2', 'Từ đồng nghĩa', 'tieng-viet', 5, '0000f701-0000-0000-0000-000000000002', 'draft');
insert into v2.lesson_slides (lesson_id, id, position, layout, data)
  select 'qt-l1', 's' || x, x, 'title', '{}'::jsonb from generate_series(1, 3) x;
insert into v2.lesson_progress (user_id, lesson_id) values ('0000f702-0000-0000-0000-000000000001', 'qt-l1');
insert into v2.items (id, type, grade, subject, prompt, payload, owner_id) values
  ('qt-c1', 'MCQ', 5, 'toan', '{"text":"Hai phần ba của mười hai"}', '{"options":[{"id":"a","text":"8"},{"id":"b","text":"6"}]}', '0000f701-0000-0000-0000-000000000001'),
  ('qt-c2', 'MCQ', 5, 'khoa-hoc', '{"text":"Đất gồm những gì?"}', '{"options":[{"id":"a","text":"Mùn"},{"id":"b","text":"Kính"}]}', '0000f701-0000-0000-0000-000000000002');
insert into v2.item_keys (item_id, key) values ('qt-c1', '{"optionId":"a"}');
insert into v2.qpacks (id, title, subject, grade, item_ids, created_by, shared) values ('0000f711-0000-0000-0000-000000000001', 'Gói phân số', 'toan', 5, '{qt-c1}', '0000f701-0000-0000-0000-000000000001', true);
insert into v2.assignments (id, target_type, target_id, title, class_id, created_by, open_at) values
  ('qt-g1', 'lesson', 'qt-l1', 'Học phân số', 'qt-5a', '0000f701-0000-0000-0000-000000000001', now() - interval '1 day'),
  ('qt-g2', 'lesson', 'qt-l1', 'Học lại phân số', 'qt-5a', '0000f701-0000-0000-0000-000000000001', now() - interval '1 day');
update v2.assignments set parent_id = 'qt-g1', round = 2 where id = 'qt-g2';
insert into v2.discussions (id, class_id, title, created_by) values ('0000f712-0000-0000-0000-000000000001', 'qt-5a', 'Em thích đọc sách gì?', '0000f701-0000-0000-0000-000000000001');
insert into v2.discussion_posts (id, discussion_id, author_id, body) values ('0000f713-0000-0000-0000-000000000001', '0000f712-0000-0000-0000-000000000001', '0000f702-0000-0000-0000-000000000001', 'Em thích truyện cổ tích');
insert into v2.discussion_posts (id, discussion_id, author_id, body, parent_id) values ('0000f713-0000-0000-0000-000000000002', '0000f712-0000-0000-0000-000000000001', '0000f702-0000-0000-0000-000000000002', 'Tớ cũng vậy', '0000f713-0000-0000-0000-000000000001');
insert into v2.rubrics (id, title, subject, grade, owner_id) values ('qt-r1', 'Tả cảnh', 'tieng-viet', 5, '0000f701-0000-0000-0000-000000000001');
insert into v2.work_tasks (id, title, subject, grade, rubric_id, class_id, created_by) values ('qt-v1', 'Tả dòng sông', 'tieng-viet', 5, 'qt-r1', 'qt-5a', '0000f701-0000-0000-0000-000000000001');
insert into v2.drop_boxes (id, class_id, title, created_by) values ('0000f714-0000-0000-0000-000000000001', 'qt-5a', 'Vở bài tập tuần 1', '0000f701-0000-0000-0000-000000000001'), ('0000f714-0000-0000-0000-000000000002', 'qt-5a', 'Hộp trống', '0000f701-0000-0000-0000-000000000001');
insert into v2.drop_items (box_id, class_id, student_id, turn, status, sent_at) values ('0000f714-0000-0000-0000-000000000001', 'qt-5a', '0000f702-0000-0000-0000-000000000001', 1, 'da-nop', now());
insert into v2.client_errors (user_id, app, message) values ('0000f702-0000-0000-0000-000000000001', 'learner', 'Lỗi thử');

create temporary table qt (k text primary key, v text) on commit drop;
grant all on qt to authenticated, anon;
create function pg_temp.la(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', case p when 'an' then '0000f701-0000-0000-0000-000000000001' when 'binh' then '0000f701-0000-0000-0000-000000000002'
    when 'qt' then '0000f701-0000-0000-0000-000000000009' when 'dao' then '0000f702-0000-0000-0000-000000000001' when 'me' then '0000f703-0000-0000-0000-000000000001' end, 'role', 'authenticated')::text, true) $$;
create function pg_temp.log1() returns bigint language sql as $$ select (v2.admin_log_list(false, null, 1) -> 0 ->> 'id')::bigint $$;
create function pg_temp.dem(p text) returns int language sql as $$ select jsonb_array_length(v2.admin_content(p) -> 'rows') $$;

-- 1. Chưa đặt gì: ai cũng nhận {} ----------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(v2.site_info(), '{}'::jsonb, 'Chưa đặt gì: trang đăng nhập nhận {}');
select throws_ok($$ select v2.admin_site_save('brand', '{"name":"X"}') $$, '42501', null, 'Chưa đăng nhập: không gọi được hàm quản trị');
select throws_ok($$ select v2.admin_content('bai-giang') $$, '42501', null, 'Chưa đăng nhập: không xem được kho nội dung');
set local role authenticated;

-- 2. Giáo viên, học sinh, phụ huynh không làm được việc quản trị ------------------------------
select pg_temp.la('an');
select throws_ok($$ select v2.admin_site_save('brand', '{"name":"X"}') $$, '42501', null, 'GV không đổi được giao diện');
select throws_ok($$ select v2.admin_content('bai-giang') $$, '42501', null, 'GV không mở được kho nội dung toàn trường');
select throws_ok($$ select v2.admin_content_save('bai-giang', '{qt-l2}', '{"title":"X"}') $$, '42501', null, 'GV không sửa qua kho');
select throws_ok($$ select v2.admin_content_delete('bai-giang', '{qt-l2}') $$, '42501', null, 'GV không xoá qua kho');
select throws_ok($$ select v2.admin_content_impact('bai-giang', '{qt-l2}') $$, '42501', null, 'GV không hỏi được phần mất theo');
select throws_ok($$ select v2.admin_log_list() $$, '42501', null, 'GV không xem được nhật ký');
select throws_ok($$ select v2.admin_undo(1) $$, '42501', null, 'GV không hoàn tác được');
select throws_ok($$ select v2.admin_trash_purge('{1}') $$, '42501', null, 'GV không dọn được thùng rác');
select throws_ok($$ select v2.admin_overview() $$, '42501', null, 'GV không xem được tổng quan quản trị');
select throws_ok($$ select v2.admin_errors() $$, '42501', null, 'GV không xem được lỗi app');
select throws_ok($$ select v2.admin_errors_clear() $$, '42501', null, 'GV không xoá được lỗi app');
select throws_ok($$ select v2.admin_set_role('0000f701-0000-0000-0000-000000000001', 'admin') $$, '42501', null, 'GV không tự lên quản trị được');
select throws_ok($$ select * from v2.site_settings $$, '42501', null, 'Không đọc thẳng được bảng cài đặt');
select throws_ok($$ select * from v2.admin_log $$, '42501', null, 'Không đọc thẳng được bảng nhật ký');
select throws_ok($$ select v2_private.trash_pack('lessons', '{qt-l1}') $$, '42501', null, 'Không gọi được hàm gói thùng rác');
select throws_ok($$ select v2_private.site_write('brand', '{}') $$, '42501', null, 'Không gọi được hàm ghi cài đặt');
select pg_temp.la('dao');
select throws_ok($$ select v2.admin_set_role('0000f702-0000-0000-0000-000000000001', 'admin') $$, '42501', null, 'HS không tự lên quản trị được');
select throws_ok($$ select v2.admin_site_save('words', '{}') $$, '42501', null, 'HS không sửa được chữ');

-- 3. Cài đặt giao diện -----------------------------------------------------------------------
select pg_temp.la('qt');
select lives_ok($$ select v2.admin_site_save('brand', '{"name":"Trường em","tagHs":"Góc học vui","colorHs":"la","logo":"data:image/png;base64,iVBORw0KGgo="}') $$, 'Quản trị đặt tên, logo, màu');
select is(v2.site_info() -> 'brand' ->> 'name', 'Trường em', 'Đọc lại đúng tên');
select throws_ok($$ select v2.admin_site_save('brand', '{"logo":"data:image/svg+xml;base64,PHN2Zz4="}') $$, '22023', null, 'Logo SVG không nhận (có thể chứa mã)');
select throws_ok($$ select v2.admin_site_save('brand', '{"logo":"https://x.vn/a.png"}') $$, '22023', null, 'Logo phải là ảnh nhúng');
select throws_ok($$ select v2.admin_site_save('brand', '[]') $$, '22023', null, 'Sai dạng dữ liệu bị chặn');
select throws_ok($$ select v2.admin_site_save('la', '{}') $$, '22023', null, 'Phần lạ bị chặn');
select throws_ok($$ select v2.admin_site_save(null, '{}') $$, '22023', null, 'Không nói phần nào thì chặn');
select throws_ok($$ select v2.admin_site_save('menuHs', '{"links":[{"id":"a","label":"X","url":"javascript:alert(1)"}]}') $$, '22023', null, 'Địa chỉ javascript: bị chặn');
select throws_ok($$ select v2.admin_site_save('menuHs', '{"links":[{"id":"a","label":"X","url":"//xau.vn"}]}') $$, '22023', null, 'Địa chỉ // bị chặn');
select throws_ok($$ select v2.admin_site_save('menuGv', '{"links":[{"id":"a","label":"X","url":{"a":1}}]}') $$, '22023', null, 'Địa chỉ không phải chữ bị chặn');
select lives_ok($$ select v2.admin_site_save('menuHs', '{"links":[{"id":"a","label":"Thư viện","url":"https://thuvien.edu.vn/a?b=1"},{"id":"b","label":"Ôn thi","url":"/on-thi"}]}') $$, 'Địa chỉ https và trang trong app được nhận');
select lives_ok($$ select v2.admin_site_save('banners', '[{"id":"1","text":"Nghỉ Tết từ thứ Hai","tone":"tin","to":["hs","ph"]},{"id":"2","text":"Họp tổ chiều nay","tone":"nhac","to":["gv"]},{"id":"3","text":"Đã tắt","tone":"tin","to":["hs"],"off":true},{"id":"4","text":"Hết hạn","tone":"tin","to":["hs"],"until":"2020-01-01T00:00:00Z"},{"id":"5","text":"Bảo trì tối nay","tone":"tin","to":["dang-nhap"]}]') $$, 'Đặt bảng tin');
select throws_ok($$ select v2.admin_site_save('banners', '[{"id":"1","text":"","to":["hs"]}]') $$, '22023', null, 'Bảng tin trống bị chặn');
select throws_ok($$ select v2.admin_site_save('banners', '[{"id":"1","text":"A"}]') $$, '22023', null, 'Bảng tin không chọn người xem bị chặn');
select throws_ok($$ select v2.admin_site_save('banners', '[{"id":"1","text":"A","to":["hs"],"until":"hôm sau"}]') $$, '22023', null, 'Ngày sai bị chặn');
select is(jsonb_array_length(v2.site_info() -> 'banners'), 5, 'Quản trị thấy đủ để sửa');
select lives_ok($$ select v2.admin_site_save('words', '{"hs":[{"from":"Nhiệm vụ hôm nay","to":"Việc hôm nay"}]}') $$, 'Đặt chữ thay');
select throws_ok($$ select v2.admin_site_save('words', '{"hs":[{"from":"","to":"A"}]}') $$, '22023', null, 'Chữ gốc trống bị chặn');
select throws_ok($$ select v2.admin_site_save('words', jsonb_build_object('hs', jsonb_build_array(jsonb_build_object('from', 'A', 'to', repeat('x', 301))))) $$, '22023', null, 'Chữ thay dài quá bị chặn');
select pg_temp.la('dao');
select is((select string_agg(b ->> 'id', ',') from jsonb_array_elements(v2.site_info() -> 'banners') b), '1', 'HS chỉ nhận bảng tin của HS, còn hạn, đang bật');
select is(v2.site_info() -> 'words' -> 'hs' -> 0 ->> 'to', 'Việc hôm nay', 'HS nhận chữ thay');
select pg_temp.la('an');
select is((select string_agg(b ->> 'id', ',') from jsonb_array_elements(v2.site_info() -> 'banners') b), '2', 'GV chỉ nhận bảng tin của GV');
select pg_temp.la('me');
select is((select string_agg(b ->> 'id', ',') from jsonb_array_elements(v2.site_info() -> 'banners') b), '1', 'Phụ huynh nhận bảng tin của phụ huynh');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select string_agg(b ->> 'id', ',') from jsonb_array_elements(v2.site_info() -> 'banners') b), '5', 'Trang đăng nhập chỉ nhận bảng tin của mình');
select ok(not (v2.site_info() ? 'menuHs') and v2.site_info() ? 'brand', 'Trang đăng nhập có tên, logo; không có thực đơn');
set local role authenticated;

-- 4. Cửa hàng, huy hiệu ------------------------------------------------------------------------
select pg_temp.la('qt');
select lives_ok($$ select v2.admin_site_save('shop', '[{"id":"hat-party","name":"Mũ tiệc","price":5,"active":true},{"id":"hat-cap","name":"Mũ lưỡi trai","price":20,"active":false}]') $$, 'Đổi giá, ẩn món');
select throws_ok($$ select v2.admin_site_save('shop', '[{"id":"hat-party","name":"Mũ","price":0}]') $$, '22023', null, 'Giá 0 bị chặn');
select throws_ok($$ select v2.admin_site_save('badges', '[{"id":"streak-3","title":"","hint":"a","min":3}]') $$, '22023', null, 'Tên huy hiệu trống bị chặn');
select lives_ok($$ select v2.admin_site_save('badges', '[{"id":"streak-3","title":"Ba ngày siêng","hint":"Học 3 ngày liền","min":4,"active":false}]') $$, 'Đổi tên, mốc, tắt huy hiệu');
reset role;
select is((select name || price || active from v2.shop_items where id = 'hat-party'), 'Mũ tiệc5true', 'Bảng cửa hàng đổi theo');
select is((select active from v2.shop_items where id = 'hat-cap'), false, 'Món ẩn không bán nữa');
select is((select title || min_value || hidden from v2.badges where id = 'streak-3'), 'Ba ngày siêng4true', 'Bảng huy hiệu đổi theo');
set local role authenticated;
select pg_temp.la('qt');
select is(v2.admin_undo(pg_temp.log1()), 'Đã trả phần này về như trước.', 'Hoàn tác đổi huy hiệu');
reset role;
select is((select title || min_value || hidden from v2.badges where id = 'streak-3'), 'Ba ngày chăm chỉ3false', 'Huy hiệu về như cũ');
set local role authenticated;

-- 5. Kho nội dung: xem, tìm, lọc ------------------------------------------------------------------
select ok((select bool_and((v2.admin_content(k) ->> 'total') is not null) from unnest(array['bai-giang','cau-hoi','goi','bai-doc','on-thi','tieu-chi','nhan-xet','bai-giao','de','bai-viet','trang-hoc','thao-luan','thong-bao','hop-nop','giai-dau']) k), 'Mở được cả 15 loại nội dung');
select throws_ok($$ select v2.admin_content('profiles') $$, '22023', null, 'Loại lạ bị chặn');
select is(v2.admin_content('bai-giang', 'phan so') -> 'rows' -> 0 ->> 'title', 'Phân số thập phân', 'Tìm không cần dấu');
select is(v2.admin_content('bai-giang', 'binh') -> 'rows' -> 0 ->> 'id', 'qt-l2', 'Tìm theo tên người soạn');
select is((v2.admin_content('cau-hoi', '', '0000f701-0000-0000-0000-000000000002') ->> 'total')::int, 1, 'Lọc theo người phụ trách');
select is(v2.admin_content('bai-giao', '5a') -> 'rows' -> 0 ->> 'className', '5A', 'Bài giao kèm tên lớp');
select is((v2.admin_content('bai-giao', '', null, 'qt-5b') ->> 'total')::int, 0, 'Lọc theo lớp');
select is(v2.admin_content('cau-hoi', '%'' or 1=1 --') -> 'rows', '[]'::jsonb, 'Chữ tìm có dấu nháy, dấu % không phá câu lệnh');
select is(v2.admin_content('bai-giang', 'qt-l1') -> 'rows' -> 0 -> 'fields' ->> 'status', 'published', 'Có giá trị để sửa nhanh; tìm theo mã được');

-- 6. Sửa nhanh ----------------------------------------------------------------------------------
select is(v2.admin_content_save('bai-giang', '{qt-l1}', '{"title":"  Phân số  ","minutes":20}'), 1, 'Sửa tên, số phút');
select is(v2.admin_content('bai-giang', 'qt-l1') -> 'rows' -> 0 ->> 'title', 'Phân số', 'Tên đổi, bỏ khoảng trắng thừa');
select throws_ok($$ select v2.admin_content_save('bai-giang', '{qt-l1}', '{"title":""}') $$, '22023', null, 'Tên trống bị chặn');
select throws_ok($$ select v2.admin_content_save('bai-giang', '{qt-l1}', '{"grade":9}') $$, '22023', null, 'Lớp 9 bị chặn');
select throws_ok($$ select v2.admin_content_save('bai-giang', '{qt-l1}', '{"owner_id":"0000f702-0000-0000-0000-000000000001"}') $$, '22023', null, 'Cột ngoài danh sách bị chặn');
select throws_ok($$ select v2.admin_content_save('bai-giang', '{qt-l1}', '{"owner":"0000f702-0000-0000-0000-000000000001"}') $$, '22023', null, 'Không giao cho học sinh phụ trách');
select throws_ok($$ select v2.admin_content_save('bai-giao', '{qt-g1}', '{"open_at":"hôm nay"}') $$, '22023', null, 'Ngày sai bị chặn');
select is(v2.admin_content_save('cau-hoi', '{qt-c1,qt-c2}', '{"owner":"0000f701-0000-0000-0000-000000000002","shared":true}'), 2, 'Giao hai câu cho thầy Bình, chia sẻ');
select is((v2.admin_content('cau-hoi', '', '0000f701-0000-0000-0000-000000000002') ->> 'total')::int, 2, 'Cả hai câu về thầy Bình');
select is(v2.admin_undo(pg_temp.log1()), 'Đã trả 2 mục về như trước.', 'Hoàn tác');
select is((v2.admin_content('cau-hoi', '', '0000f701-0000-0000-0000-000000000002') ->> 'total')::int, 1, 'Câu về đúng người cũ');
-- Sửa tiếp rồi thì không hoàn tác đè lên.
select v2.admin_content_save('bai-giang', '{qt-l1}', '{"title":"Tên 1"}');
insert into qt select 'cu', pg_temp.log1()::text;
select v2.admin_content_save('bai-giang', '{qt-l1}', '{"title":"Tên 2"}');
select throws_ok($$ select v2.admin_undo((select v::bigint from qt where k = 'cu')) $$, '55000', null, 'Đã sửa tiếp sau đó: không hoàn tác đè lên');

-- 7. Xoá, thùng rác, khôi phục --------------------------------------------------------------------
select is((v2.admin_content_impact('bai-giang', '{qt-l1}') ->> 'total')::int, 5, 'Báo trước: bài giảng, 3 trang, 1 lượt học');
select is(v2.admin_content_delete('bai-giang', '{qt-l1}'), 1, 'Xoá bài giảng');
select is((v2.admin_content('bai-giang', 'qt-l1') ->> 'total')::int, 0, 'Không còn trong kho');
select is(v2.admin_log_list(true) -> 0 ->> 'title', 'Tên 2', 'Nằm trong thùng rác');
select is(v2.admin_undo((v2.admin_log_list(true) -> 0 ->> 'id')::bigint), 'Đã khôi phục 1 mục.', 'Khôi phục');
reset role;
select is((select count(*)::int from v2.lesson_slides where lesson_id = 'qt-l1') || '-' || (select count(*) from v2.lesson_progress where lesson_id = 'qt-l1'), '3-1', 'Trang và lượt học về đủ');
select is((select count(*)::int from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'v2'::regnamespace and not t.tgisinternal and t.tgenabled = 'D'), 0, 'Trigger đều bật lại');
select is((select count(*)::int from v2.notifications where user_id = '0000f702-0000-0000-0000-000000000001' and kind like '%assign%' and created_at < now()), 0, 'Khôi phục không báo tin lại');
set local role authenticated;
select pg_temp.la('qt');
-- Bài giao có lượt giao lại: xoá bài gốc thì bài sau mất chỗ trỏ; khôi phục thì trỏ lại.
select is(v2.admin_content_delete('bai-giao', '{qt-g1}'), 1, 'Xoá bài giao gốc');
reset role;
select is((select parent_id from v2.assignments where id = 'qt-g2'), null, 'Bài giao lại tạm mất chỗ trỏ');
set local role authenticated;
select pg_temp.la('qt');
select v2.admin_undo((v2.admin_log_list(true) -> 0 ->> 'id')::bigint);
reset role;
select is((select parent_id from v2.assignments where id = 'qt-g2'), 'qt-g1', 'Khôi phục thì trỏ lại');
set local role authenticated;
select pg_temp.la('qt');
-- Thảo luận: ý kiến và trả lời (bảng tự trỏ về mình) về đủ.
select is(v2.admin_content_delete('thao-luan', '{0000f712-0000-0000-0000-000000000001}'), 1, 'Xoá phòng thảo luận');
select v2.admin_undo((v2.admin_log_list(true) -> 0 ->> 'id')::bigint);
reset role;
select is((select count(*)::int from v2.discussion_posts where discussion_id = '0000f712-0000-0000-0000-000000000001'), 2, 'Ý kiến và câu trả lời về đủ');
set local role authenticated;
select pg_temp.la('qt');
select throws_ok($$ select v2.admin_content_delete('tieu-chi', '{qt-r1}') $$, '55000', null, 'Tiêu chí đang dùng thì không xoá');
select throws_ok($$ select v2.admin_content_delete('hop-nop', '{0000f714-0000-0000-0000-000000000001}') $$, '55000', null, 'Hộp còn bài nộp trên Drive thì không xoá');
select is(v2.admin_content_delete('hop-nop', '{0000f714-0000-0000-0000-000000000002}'), 1, 'Hộp trống xoá được');
select is(v2.admin_trash_purge(array[(v2.admin_log_list(true) -> 0 ->> 'id')::bigint]), 1, 'Xoá hẳn khỏi thùng rác');
select throws_ok($$ select v2.admin_undo((select (x ->> 'id')::bigint from jsonb_array_elements(v2.admin_log_list()) x where x ->> 'title' = 'Hộp trống' limit 1)) $$, '55000', null, 'Đã xoá hẳn thì không khôi phục được');

-- Mọi loại nội dung: xoá rồi khôi phục thì dữ liệu y như cũ, kể cả những dòng đi kèm.
reset role;
insert into v2.passages (id, title, body, subject, grade, item_ids, created_by) values ('0000f715-0000-0000-0000-000000000001', 'Con sông quê', 'Sông chảy qua làng.', 'tieng-viet', 5, '{qt-c1}', '0000f701-0000-0000-0000-000000000001');
insert into v2.onthi_sets (id, style, title, grade, subject, item_ids, minutes, points, created_by) values ('0000f716-0000-0000-0000-000000000001', 'vio', 'Ôn tuần 1', 5, 'toan', '{qt-c1}', 20, 10, '0000f701-0000-0000-0000-000000000001');
insert into v2.comment_bank (id, owner_id, scope, level, text) values ('0000f717-0000-0000-0000-000000000001', '0000f701-0000-0000-0000-000000000001', 'toan', 'T', 'Em tính nhanh, đúng.');
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, paper, created_by) values ('qt-d1', 'Kiểm tra giữa kì', 'toan', 5, 'qt-5a', now(), now() + interval '1 day', '{"A":[],"B":[]}', '0000f701-0000-0000-0000-000000000001');
insert into v2.class_pages (id, class_id, title, kind, url, created_by) values ('0000f718-0000-0000-0000-000000000001', 'qt-5a', 'Thư viện', 'link', 'https://thuvien.edu.vn', '0000f701-0000-0000-0000-000000000001');
insert into v2.class_pages (id, class_id, title, kind, url, created_by, parent_id) values ('0000f718-0000-0000-0000-000000000002', 'qt-5a', 'Truyện', 'link', 'https://thuvien.edu.vn/truyen', '0000f701-0000-0000-0000-000000000001', null);
insert into v2.parent_posts (id, class_id, author_id, title, body) values ('0000f719-0000-0000-0000-000000000001', 'qt-5a', '0000f701-0000-0000-0000-000000000001', 'Họp phụ huynh', '8 giờ Chủ nhật');
insert into v2.cups (id, title, scope, class_id, grade, subject, created_by) values ('0000f71a-0000-0000-0000-000000000001', 'Cúp Toán', 'class', 'qt-5a', 5, 'toan', '0000f701-0000-0000-0000-000000000001');
insert into v2.submissions (task_id, student_id, class_id, kind, text, status) values ('qt-v1', '0000f702-0000-0000-0000-000000000001', 'qt-5a', 'text', 'Dòng sông quê em', 'submitted');
create function pg_temp.goi(p_tbl text, p_id text) returns text language sql security definer as $$
  select string_agg(d, E'\n' order by d) from (select distinct (e ->> 't') || (r - 'updated_at')::text d from jsonb_array_elements(v2_private.trash_pack(p_tbl, array[p_id]) -> 'rows') e cross join lateral jsonb_array_elements(e -> 'rows') r) z $$;
create function pg_temp.vong(p_kind text, p_tbl text, p_id text) returns boolean language plpgsql as $$
declare a text := pg_temp.goi(p_tbl, p_id); b text; g text;
begin
  if a is null then raise exception 'không có dữ liệu mẫu %', p_kind; end if;
  perform v2.admin_content_delete(p_kind, array[p_id]);
  g := pg_temp.goi(p_tbl, p_id);
  perform v2.admin_undo((v2.admin_log_list(true) -> 0 ->> 'id')::bigint);
  b := pg_temp.goi(p_tbl, p_id);
  return g is null and a = b;
end $$;
set local role authenticated;
select pg_temp.la('qt');
select ok(pg_temp.vong(k, t, i), 'Xoá rồi khôi phục: ' || k) from (values ('bai-giang', 'lessons', 'qt-l1'), ('cau-hoi', 'items', 'qt-c1'), ('goi', 'qpacks', '0000f711-0000-0000-0000-000000000001'), ('bai-doc', 'passages', '0000f715-0000-0000-0000-000000000001'),
  ('on-thi', 'onthi_sets', '0000f716-0000-0000-0000-000000000001'), ('nhan-xet', 'comment_bank', '0000f717-0000-0000-0000-000000000001'), ('bai-giao', 'assignments', 'qt-g1'), ('de', 'exams', 'qt-d1'), ('bai-viet', 'work_tasks', 'qt-v1'),
  ('trang-hoc', 'class_pages', '0000f718-0000-0000-0000-000000000001'), ('thao-luan', 'discussions', '0000f712-0000-0000-0000-000000000001'), ('thong-bao', 'parent_posts', '0000f719-0000-0000-0000-000000000001'), ('giai-dau', 'cups', '0000f71a-0000-0000-0000-000000000001')) x(k, t, i);
select is(v2.admin_content_impact('cau-hoi', '{qt-c1}') ->> 'use', '3', 'Báo câu đang nằm trong gói, bài đọc, đề ôn');
select is(v2.admin_content('trang-hoc', '', null, null, 5) ->> 'total', '2', 'Lọc theo khối với loại chỉ có lớp');
reset role;
select is((select shared_by_pack from v2.items where id = 'qt-c1'), true, 'Gói đã chia sẻ khôi phục thì câu trong gói vẫn chia sẻ');
set local role authenticated;
select pg_temp.la('qt');

-- 8. Vai trò, nhật ký các trang có sẵn, tổng quan ----------------------------------------------------
select lives_ok($$ select v2.admin_set_role('0000f701-0000-0000-0000-000000000002', 'admin') $$, 'Cho thầy Bình làm quản trị');
select throws_ok($$ select v2.admin_set_role('0000f701-0000-0000-0000-000000000009', 'teacher') $$, '22023', null, 'Không tự hạ vai trò của mình');
select throws_ok($$ select v2.admin_set_role('0000f702-0000-0000-0000-000000000001', 'admin') $$, '22023', null, 'Không cho học sinh làm quản trị');
select is(v2.admin_undo(pg_temp.log1()), 'Đã trả lại vai trò cũ.', 'Hoàn tác vai trò');
select v2.admin_save_user('{"id":"0000f702-0000-0000-0000-000000000001","name":"Ánh Đào Mới"}');
select is(v2.admin_log_list(false, null, 1) -> 0 -> 'changes' -> 0 ->> 'to', 'Ánh Đào Mới', 'Sửa tên ở trang Tài khoản cũng vào nhật ký');
select is(v2.admin_undo(pg_temp.log1()), 'Đã trả 1 mục về như trước.', 'Hoàn tác sửa tên');
select is((v2.admin_overview() -> 'todo' ->> 'noTeacher')::int >= 1 and (v2.admin_overview() -> 'counts' ->> 'bai-giang')::int >= 2 and (v2.admin_overview() -> 'todo' ->> 'errors')::int >= 1, true, 'Tổng quan đếm đúng');
select is(v2.admin_errors() -> 0 ->> 'who', 'Ánh Đào', 'Danh sách lỗi có tên người gặp');
select v2.admin_errors_clear();
select is(v2.admin_errors(), '[]'::jsonb, 'Dọn danh sách lỗi');

select * from finish();
rollback;
