-- pgTAP: hộp nộp bài — mở theo đợt, ai nộp được, ai xem được, tìm kiếm, dọn tệp Drive (SQL 46).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(83);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000e501-0000-0000-0000-000000000001', 'nb-a@test.local', '{"role":"teacher","name":"Cô An"}'),
  ('0000e501-0000-0000-0000-000000000002', 'nb-b@test.local', '{"role":"teacher","name":"Thầy Bình"}'),
  ('0000e501-0000-0000-0000-000000000009', 'nb-qt@test.local', '{"role":"teacher","name":"Quản trị"}'),
  ('0000e502-0000-0000-0000-000000000001', 'nb-h1@test.local', '{"role":"student","name":"Nguyễn Ánh Đào"}'),
  ('0000e502-0000-0000-0000-000000000002', 'nb-h2@test.local', '{"role":"student","name":"Trần Bách"}'),
  ('0000e502-0000-0000-0000-000000000003', 'nb-h3@test.local', '{"role":"student","name":"Lê Cường"}'),
  ('0000e503-0000-0000-0000-000000000001', 'nb-ph@test.local', '{"role":"parent","name":"Mẹ Đào"}');
insert into v2.profiles (id, role, name, username) values
  ('0000e501-0000-0000-0000-000000000001', 'teacher', 'Cô An', 'nb.a'),
  ('0000e501-0000-0000-0000-000000000002', 'teacher', 'Thầy Bình', 'nb.b'),
  ('0000e501-0000-0000-0000-000000000009', 'admin', 'Quản trị', 'nb.qt'),
  ('0000e502-0000-0000-0000-000000000001', 'student', 'Nguyễn Ánh Đào', 'nb.h1'),
  ('0000e502-0000-0000-0000-000000000002', 'student', 'Trần Bách', 'nb.h2'),
  ('0000e502-0000-0000-0000-000000000003', 'student', 'Lê Cường', 'nb.h3'),
  ('0000e503-0000-0000-0000-000000000001', 'parent', 'Mẹ Đào', 'nb.ph')
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username;
insert into v2.classes (id, name, grade, teacher_id) values
  ('nb-5a', '5A', 5, '0000e501-0000-0000-0000-000000000001'), ('nb-5b', '5B', 5, '0000e501-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'nb-5a' where id in ('0000e502-0000-0000-0000-000000000001', '0000e502-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'nb-5b' where id = '0000e502-0000-0000-0000-000000000003';
insert into v2.guardian_links (parent_id, student_id) values ('0000e503-0000-0000-0000-000000000001', '0000e502-0000-0000-0000-000000000001');

create temporary table nb (k text primary key, v text) on commit drop;
grant all on nb to authenticated, service_role;
create function pg_temp.la(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', case p when 'an' then '0000e501-0000-0000-0000-000000000001' when 'binh' then '0000e501-0000-0000-0000-000000000002'
    when 'qt' then '0000e501-0000-0000-0000-000000000009' when 'dao' then '0000e502-0000-0000-0000-000000000001' when 'bach' then '0000e502-0000-0000-0000-000000000002'
    when 'cuong' then '0000e502-0000-0000-0000-000000000003' when 'me' then '0000e503-0000-0000-0000-000000000001' end, 'role', 'authenticated')::text, true) $$;
create function pg_temp.g(p text) returns text language sql as $$ select v from nb where k = p $$;
create function pg_temp.anh(n int default 1, sz int default 300000) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('kind', 'anh', 'mime', 'image/jpeg', 'size', sz, 'name', 'IMG_' || x || '.jpg')) from generate_series(1, n) x $$;
create function pg_temp.trang_thai(p_box text) returns text language sql as $$
  select x ->> 'state' from jsonb_array_elements(v2.drop_mine() -> 'boxes') x where x ->> 'id' = pg_temp.g(p_box) $$;
-- Máy chủ báo đã lên Drive đủ tệp.
create function pg_temp.xong(p_item text, p_drive text) returns void language plpgsql security definer as $$
begin
  update v2.drop_files f set drive_id = p_drive || '-' || f.pos where f.item_id = p_item::uuid;
  perform v2.drop_finish(p_item::uuid, (select jsonb_agg(jsonb_build_object('id', f.id, 'size', f.size, 'thumb', p_item || '/' || f.id || '.jpg')) from v2.drop_files f where f.item_id = p_item::uuid));
end $$;

-- ---------- Không đụng thẳng vào bảng ----------
set local role authenticated;
select pg_temp.la('qt');
select throws_ok('select * from v2.' || t, '42501', null, 'không đọc thẳng bảng ' || t)
from unnest(array['drive_link', 'drop_folders', 'drop_boxes', 'drop_rounds', 'drop_items', 'drop_files', 'drop_trash']) t;
select throws_ok($$select v2.drop_finish(gen_random_uuid(), '[]')$$, '42501', null, 'app không tự báo đã nộp xong được');
select ok(not exists (select 1 from jsonb_array_elements(v2.backup_tables()) t where t ->> 'name' in ('drive_link', 'drop_trash')), 'khoá Google không có trong bản sao lưu');
select ok(exists (select 1 from jsonb_array_elements(v2.backup_tables()) t where t ->> 'name' = 'drop_files'), 'danh sách tệp nộp có trong bản sao lưu');
select is(v2.drive_info() ->> 'connected', 'false', 'quản trị thấy kho chưa nối');
select pg_temp.la('an');
select throws_ok($$select v2.drive_info()$$, '42501', null, 'giáo viên không xem được tài khoản Google của kho');

-- ---------- Tạo hộp ----------
insert into nb select 'hop', v2.drop_box_save('{"classId":"nb-5a","title":"  Kể chuyện em thích ","note":"Chụp rõ nét","subject":"tieng-viet","tags":["Kể chuyện","ke chuyen","Tuần 18"],"kinds":["anh","am-thanh"],"maxFiles":3}') ->> 'id';
select is(v2.drop_box_get(pg_temp.g('hop')::uuid) ->> 'title', 'Kể chuyện em thích', 'tạo hộp, tên bỏ khoảng trắng thừa');
select is(jsonb_array_length(v2.drop_box_get(pg_temp.g('hop')::uuid) -> 'tags'), 2, 'nhãn trùng (khác dấu) chỉ giữ một');
select is(v2.drop_box_get(pg_temp.g('hop')::uuid) ->> 'students', '2', 'đếm đúng số em trong lớp');
select throws_ok($$select v2.drop_box_save('{"classId":"nb-5b","title":"X"}')$$, '42501', null, 'không tạo hộp cho lớp mình không dạy');
select throws_ok($$select v2.drop_box_save('{"classId":"nb-5a","title":"  "}')$$, '22023', null, 'tên hộp không được trống');
select throws_ok($$select v2.drop_box_save('{"classId":"nb-5a","title":"X","kinds":["video"]}')$$, '22023', null, 'không nhận loại tệp lạ');
select is(v2.drop_box_save('{"classId":"nb-5a","title":"Nháp","maxFiles":99}') ->> 'maxFiles', '10', 'số tệp mỗi lần nhiều nhất là 10');
select pg_temp.la('binh');
select is(jsonb_array_length(v2.drop_boxes_list() -> 'boxes'), 0, 'giáo viên lớp khác không thấy hộp');
select throws_ok(format('select v2.drop_box_open(%L)', pg_temp.g('hop')), '42501', null, 'giáo viên lớp khác không mở được');
select throws_ok(format('select v2.drop_box_delete(%L)', pg_temp.g('hop')), '42501', null, 'giáo viên lớp khác không xoá được');
select throws_ok(format($$select v2.drop_box_save('{"id":"%s","title":"Đổi"}')$$, pg_temp.g('hop')), '42501', null, 'giáo viên lớp khác không sửa được');
select pg_temp.la('dao');
select throws_ok($$select v2.drop_boxes_list()$$, '42501', null, 'học sinh không xem danh sách của thầy/cô');
select throws_ok($$select v2.drop_box_save('{"classId":"nb-5a","title":"X"}')$$, '42501', null, 'học sinh không tạo được hộp');
select is(jsonb_array_length(v2.drop_mine() -> 'boxes'), 0, 'hộp chưa mở lần nào thì học sinh chưa thấy');

-- ---------- Chưa nối Drive ----------
select pg_temp.la('an');
select lives_ok(format('select v2.drop_box_open(%L)', pg_temp.g('hop')), 'mở hộp');
select pg_temp.la('dao');
select is(v2.drop_mine() ->> 'ready', 'false', 'học sinh biết kho chưa sẵn sàng');
select throws_like(format('select v2.drop_begin(%L, pg_temp.anh())', pg_temp.g('hop')), '%chưa nối kho%', 'chưa nối Drive thì chưa nộp được');
reset role;
insert into v2.drive_link (email, refresh_token) values ('kho@test.local', 'v1.a.b');
set local role authenticated;

-- ---------- Nộp bài ----------
select pg_temp.la('dao');
select is(pg_temp.trang_thai('hop'), 'mo', 'em thấy hộp đang mở');
insert into nb select 'lan1', v2.drop_begin(pg_temp.g('hop')::uuid, pg_temp.anh(2), '  Em nộp bài kể chuyện ') ->> 'itemId';
select ok(pg_temp.g('lan1') is not null, 'bắt đầu nộp hai ảnh');
select is(jsonb_array_length(v2.drop_mine() -> 'boxes' -> 0 -> 'items'), 0, 'chưa gửi xong thì chưa tính là đã nộp');
select throws_like(format('select v2.drop_begin(%L, pg_temp.anh(4))', pg_temp.g('hop')), '%tối đa 3 tệp%', 'quá số tệp cho phép');
select throws_like(format('select v2.drop_begin(%L, pg_temp.anh(1, 9000000))', pg_temp.g('hop')), '%quá lớn%', 'ảnh quá 8 MB');
select throws_like(format($$select v2.drop_begin(%L, '[{"kind":"pdf","mime":"application/pdf","size":1000}]')$$, pg_temp.g('hop')), '%không nhận loại tệp%', 'hộp không nhận PDF');
select throws_like(format($$select v2.drop_begin(%L, '[{"kind":"anh","mime":"text/html","size":1000}]')$$, pg_temp.g('hop')), '%không đúng loại%', 'không trá hình tệp web thành ảnh');
select throws_ok(format($$select v2.drop_begin(%L, '[]')$$, pg_temp.g('hop')), '22023', null, 'phải có tệp');
select throws_ok(format($$select v2.drop_begin(%L, '[{"kind":"anh"}]')$$, pg_temp.g('hop')), '22023', null, 'thiếu thông tin tệp');
select pg_temp.la('cuong');
select throws_ok(format('select v2.drop_begin(%L, pg_temp.anh())', pg_temp.g('hop')), '42501', null, 'em lớp khác không nộp được');
select pg_temp.la('an');
select throws_ok(format('select v2.drop_begin(%L, pg_temp.anh())', pg_temp.g('hop')), '42501', null, 'chỉ học sinh nộp');
reset role;
select pg_temp.xong(pg_temp.g('lan1'), 'drv-1');
set local role authenticated;
select pg_temp.la('dao');
select is(v2.drop_mine() -> 'boxes' -> 0 -> 'items' -> 0 ->> 'note', 'Em nộp bài kể chuyện', 'gửi đủ tệp thì thành đã nộp');
insert into nb select 'lan2', v2.drop_begin(pg_temp.g('hop')::uuid, '[{"kind":"am-thanh","mime":"audio/mpeg","size":900000,"name":"giong doc.mp3"}]') ->> 'itemId';
reset role;
select pg_temp.xong(pg_temp.g('lan2'), 'drv-2');
set local role authenticated;
select pg_temp.la('dao');
select is(v2.drop_mine() -> 'boxes' -> 0 -> 'items' -> 0 ->> 'turn', '2', 'nộp nhiều lần, lần mới nhất ở đầu');

-- ---------- Ai xem được ----------
insert into nb select 'tep', f ->> 'id' from jsonb_array_elements(v2.drop_mine() -> 'boxes' -> 0 -> 'items' -> 1 -> 'files') f where f ->> 'pos' = '1';
insert into nb select 'nho', f ->> 'thumb' from jsonb_array_elements(v2.drop_mine() -> 'boxes' -> 0 -> 'items' -> 1 -> 'files') f where f ->> 'pos' = '1';
select is(v2.drop_file_open(pg_temp.g('tep')::uuid) ->> 'driveId', 'drv-1-1', 'em mở được bài của mình');
select ok(v2.drop_thumb_ok(pg_temp.g('nho')), 'em xem được ảnh nhỏ của mình');
select pg_temp.la('bach');
select ok(v2.drop_file_open(pg_temp.g('tep')::uuid) is null, 'bạn cùng lớp KHÔNG mở được');
select ok(not v2.drop_thumb_ok(pg_temp.g('nho')), 'bạn cùng lớp KHÔNG xem được ảnh nhỏ');
select pg_temp.la('binh');
select ok(v2.drop_file_open(pg_temp.g('tep')::uuid) is null, 'giáo viên lớp khác KHÔNG mở được');
select pg_temp.la('me');
select ok(v2.drop_file_open(pg_temp.g('tep')::uuid) is not null, 'phụ huynh mở được bài của con');
select pg_temp.la('an');
select ok(v2.drop_file_open(pg_temp.g('tep')::uuid) is not null, 'giáo viên của lớp mở được');
select pg_temp.la('qt');
select is(v2.drive_info() ->> 'files', '3', 'quản trị thấy số tệp trong kho');

-- ---------- Tìm kiếm ----------
select pg_temp.la('an');
select is(v2.drop_find() ->> 'total', '2', 'tìm: mọi bài đã nộp');
select is(v2.drop_find('{"q":"anh dao"}') ->> 'total', '2', 'tìm tên em không cần dấu');
select is(v2.drop_find('{"q":"dao tuan 18"}') ->> 'total', '2', 'tìm ghép tên em và nhãn');
select is(v2.drop_find('{"q":"giong doc"}') ->> 'total', '1', 'tìm theo tên tệp');
select is(v2.drop_find('{"kind":"am-thanh"}') -> 'rows' -> 0 ->> 'turn', '2', 'lọc theo loại tệp');
select is(v2.drop_find('{"tag":"ke chuyen","subject":"tieng-viet"}') ->> 'total', '2', 'lọc theo nhãn và môn');
select is(v2.drop_find('{"q":"bach"}') ->> 'total', '0', 'em chưa nộp thì không có bài');
select is(jsonb_array_length(v2.drop_find('{"limit":1,"offset":1}') -> 'rows'), 1, 'chia trang');
select is(v2.drop_find('{"limit":1,"offset":1}') ->> 'total', '2', 'chia trang vẫn biết tổng số');
select pg_temp.la('binh');
select is(v2.drop_find() ->> 'total', '0', 'giáo viên lớp khác tìm không ra');
select pg_temp.la('dao');
select throws_ok($$select v2.drop_find()$$, '42501', null, 'học sinh không tìm được bài của lớp');

-- ---------- Đóng, mở lại, mở cho vài em, hẹn giờ ----------
select pg_temp.la('an');
select lives_ok(format('select v2.drop_box_close(%L)', pg_temp.g('hop')), 'đóng hộp');
select throws_like(format($$select v2.drop_box_until(%L, now() + interval '10 minutes')$$, pg_temp.g('hop')), '%đang đóng%', 'hộp đóng thì không gia hạn được');
select pg_temp.la('dao');
select is(pg_temp.trang_thai('hop'), 'dong', 'em thấy hộp đã đóng');
select throws_like(format('select v2.drop_begin(%L, pg_temp.anh())', pg_temp.g('hop')), '%đang đóng%', 'đóng thì không nộp được');
select throws_like(format('select v2.drop_remove_mine(%L)', pg_temp.g('lan2')), '%đã đóng%', 'đóng thì không gỡ bài được');
select pg_temp.la('an');
select throws_ok(format($$select v2.drop_box_open(%L, null, null, array['0000e502-0000-0000-0000-000000000003']::uuid[])$$, pg_temp.g('hop')), '22023', null, 'không mở cho em lớp khác');
select is(v2.drop_box_open(pg_temp.g('hop')::uuid, null, now() + interval '15 minutes', array['0000e502-0000-0000-0000-000000000002']::uuid[], 'Nộp bù') -> 'rounds' -> 0 ->> 'no', '2', 'mở đợt 2 cho một em, 15 phút');
select lives_ok(format($$select v2.drop_box_until(%L, now() + interval '30 minutes')$$, pg_temp.g('hop')), 'gia hạn đợt đang mở');
select pg_temp.la('dao');
select is(pg_temp.trang_thai('hop'), 'dong', 'em không có tên vẫn thấy đóng');
select pg_temp.la('bach');
select is(pg_temp.trang_thai('hop'), 'mo', 'em có tên thấy mở');
select pg_temp.la('an');
select lives_ok(format($$select v2.drop_box_open(%L, now() + interval '1 day', now() + interval '2 days')$$, pg_temp.g('hop')), 'hẹn giờ mở ngày mai');
select pg_temp.la('bach');
select is(pg_temp.trang_thai('hop'), 'sap-mo', 'chưa tới giờ hẹn thì chưa nộp được');

-- ---------- Mỗi đợt một lần; lần gửi treo quá lâu ----------
select pg_temp.la('an');
insert into nb select 'mot', v2.drop_box_save('{"classId":"nb-5a","title":"Vẽ một lần","resend":false}') ->> 'id';
select lives_ok(format('select v2.drop_box_open(%L)', pg_temp.g('mot')), 'mở hộp chỉ nộp một lần');
select pg_temp.la('bach');
insert into nb select 'b1', v2.drop_begin(pg_temp.g('mot')::uuid, pg_temp.anh()) ->> 'itemId';
insert into nb select 'b2', v2.drop_begin(pg_temp.g('mot')::uuid, pg_temp.anh()) ->> 'itemId';
reset role;
select pg_temp.xong(pg_temp.g('b1'), 'drv-b1');
update v2.drop_items set created_at = now() - interval '3 hours' where id = pg_temp.g('b2')::uuid;
select throws_like(format('select v2.drop_finish(%L, null)', pg_temp.g('b2')), '%quá lâu%', 'lần gửi treo quá hai giờ thì không tính');
set local role authenticated;
select throws_like(format('select v2.drop_begin(%L, pg_temp.anh())', pg_temp.g('mot')), '%nộp rồi%', 'hộp một lần: không nộp lần hai trong cùng đợt');
select pg_temp.la('an');
select v2.drop_box_open(pg_temp.g('mot')::uuid);
select pg_temp.la('bach');
select lives_ok(format('select v2.drop_begin(%L, pg_temp.anh())', pg_temp.g('mot')), 'đợt mới thì nộp lại được');
select pg_temp.la('an');
select is(v2.drop_box_save(jsonb_build_object('id', pg_temp.g('mot'), 'title', 'Vẽ một lần', 'archived', true)) -> 'rounds' -> 0 ->> 'closesAt' is not null, true, 'cất hộp đi thì đóng luôn');

-- ---------- Tắt quyền, gỡ bài, xoá và dọn ----------
select pg_temp.la('an');
select v2.drop_box_open(pg_temp.g('hop')::uuid);
select v2.access_switch('lop', 'nb-5a', 'nop-bai', false);
select pg_temp.la('dao');
select throws_ok(format('select v2.drop_begin(%L, pg_temp.anh())', pg_temp.g('hop')), '42501', null, 'lớp bị tắt Nộp bài thì không nộp được');
select pg_temp.la('an');
select v2.access_switch('lop', 'nb-5a', 'nop-bai', true);
select pg_temp.la('dao');
select lives_ok(format('select v2.drop_remove_mine(%L)', pg_temp.g('lan2')), 'hộp mở thì em gỡ được bài của mình');
select pg_temp.la('binh');
select is(v2.drop_items_delete(array[pg_temp.g('lan1')]::uuid[]), 0, 'giáo viên lớp khác không xoá được bài');
select pg_temp.la('an');
select is(v2.drop_box_delete(pg_temp.g('hop')::uuid), 1, 'xoá hộp, báo số bài đã xoá');
reset role;
select is((select string_agg(drive_id, ',' order by drive_id) from v2.drop_trash), 'drv-1-1,drv-1-2,drv-2-1', 'mọi tệp của bài đã xoá nằm trong danh sách dọn');

select * from finish();
rollback;
