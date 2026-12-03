-- pgTAP: SQL 30 — tiêu chí "không tính điểm", dung lượng / xoá ảnh bài nộp, thống kê lưu trữ cho quản trị.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(18);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000e301-0000-0000-0000-000000000001', 'lt-gv1@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000e301-0000-0000-0000-000000000002', 'lt-gv2@test.local', '{"role":"teacher","name":"Thầy Minh"}'),
  ('0000e301-0000-0000-0000-000000000009', 'lt-admin@test.local', '{"role":"teacher","name":"Hiệu trưởng"}'),
  ('0000e302-0000-0000-0000-000000000001', 'ltan@openlms.edu', '{"role":"student","name":"An"}'),
  ('0000e302-0000-0000-0000-000000000002', 'ltbinh@openlms.edu', '{"role":"student","name":"Bình"}');
update v2.profiles set role = 'admin' where id = '0000e301-0000-0000-0000-000000000009';
insert into v2.classes (id, name, grade, teacher_id) values
  ('lt-5a', '5A', 5, '0000e301-0000-0000-0000-000000000001'),
  ('lt-5b', '5B', 5, '0000e301-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'lt-5a' where id in ('0000e302-0000-0000-0000-000000000001', '0000e302-0000-0000-0000-000000000002');
insert into v2.class_members (class_id, user_id, role) values
  ('lt-5a', '0000e302-0000-0000-0000-000000000001', 'student'),
  ('lt-5a', '0000e302-0000-0000-0000-000000000002', 'student');
insert into v2.rubrics (id, title, subject, grade, owner_id) values ('lt-r1', 'Tả cảnh', 'tieng-viet', 5, '0000e301-0000-0000-0000-000000000001');
insert into v2.work_tasks (id, title, subject, grade, rubric_id, class_id, created_by) values
  ('lt-t1', 'Tả cảnh trường em', 'tieng-viet', 5, 'lt-r1', 'lt-5a', '0000e301-0000-0000-0000-000000000001');
insert into v2.submissions (id, task_id, student_id, class_id, kind, text, images, status) values
  ('0000e3aa-0000-0000-0000-000000000001', 'lt-t1', '0000e302-0000-0000-0000-000000000001', 'lt-5a', 'photo', null,
   '[{"path":"lt-t1/0000e302-0000-0000-0000-000000000001/a.jpg","width":800,"height":1000},{"path":"lt-t1/0000e302-0000-0000-0000-000000000001/b.jpg","width":800,"height":1000}]', 'approved'),
  ('0000e3aa-0000-0000-0000-000000000002', 'lt-t1', '0000e302-0000-0000-0000-000000000002', 'lt-5a', 'mixed', 'Bài đánh máy',
   '[{"path":"lt-t1/0000e302-0000-0000-0000-000000000002/c.jpg","width":800,"height":1000}]', 'submitted');
insert into storage.buckets (id, name) values ('discussion', 'discussion') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, metadata) values
  ('submissions', 'lt-t1/0000e302-0000-0000-0000-000000000001/a.jpg', '{"size":200000}'),
  ('submissions', 'lt-t1/0000e302-0000-0000-0000-000000000001/b.jpg', '{"size":100000}'),
  ('submissions', 'lt-t1/0000e302-0000-0000-0000-000000000002/c.jpg', '{"size":50000}'),
  ('submissions', 'bai-da-xoa/0000e302-0000-0000-0000-000000000002/x.jpg', '{"size":7000}');

-- Cột mới
select is((select scoring from v2.rubrics where id = 'lt-r1'), 'diem', 'bộ tiêu chí mặc định tính điểm');
select lives_ok($$ update v2.rubrics set scoring = 'muc' where id = 'lt-r1' $$, 'đổi sang không tính điểm');
select throws_ok($$ update v2.rubrics set scoring = 'abc' where id = 'lt-r1' $$, '23514', null, 'cách đánh giá hợp lệ');

create temporary table lt (k text, j jsonb) on commit drop;
grant all on lt to authenticated;
set local role authenticated;

-- GV lớp 5A
select set_config('request.jwt.claims', '{"sub":"0000e301-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into lt select 'info', v2.submission_files_info(array['0000e3aa-0000-0000-0000-000000000001', '0000e3aa-0000-0000-0000-000000000002']::uuid[]);
select is((select j -> '0000e3aa-0000-0000-0000-000000000001' from lt where k = 'info'), '{"files": 2, "bytes": 300000}'::jsonb, 'dung lượng ảnh từng bài');
select is((select (j -> '0000e3aa-0000-0000-0000-000000000002' ->> 'bytes')::int from lt where k = 'info'), 50000, '… bài thứ hai');
select throws_ok($$ select v2.admin_storage_usage() $$, '42501', null, 'GV không xem thống kê của trường');

-- GV lớp khác: không thấy, không xoá được
select set_config('request.jwt.claims', '{"sub":"0000e301-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(v2.submission_files_info(array['0000e3aa-0000-0000-0000-000000000001']::uuid[]), '{}'::jsonb, 'GV lớp khác không xem được');
select throws_ok($$ select v2.submissions_clear_files(array['0000e3aa-0000-0000-0000-000000000001']::uuid[]) $$, '42501', null, 'GV lớp khác không xoá được ảnh');

-- HS không dùng được
select set_config('request.jwt.claims', '{"sub":"0000e302-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.submissions_clear_files(array['0000e3aa-0000-0000-0000-000000000001']::uuid[]) $$, '42501', null, 'HS không xoá được');

-- Quản trị: thống kê
select set_config('request.jwt.claims', '{"sub":"0000e301-0000-0000-0000-000000000009","role":"authenticated"}', true);
insert into lt select 'use', v2.admin_storage_usage();
select is((select (r ->> 'submissionBytes')::int from lt, jsonb_array_elements(j -> 'rows') r where k = 'use' and r ->> 'name' = 'Cô Lan'), 350000, 'dung lượng ảnh bài nộp của GV lớp 5A');
select is((select (r ->> 'students')::int from lt, jsonb_array_elements(j -> 'rows') r where k = 'use' and r ->> 'name' = 'Cô Lan'), 2, 'số HS các lớp GV phụ trách');
select is((select (r ->> 'totalBytes')::int from lt, jsonb_array_elements(j -> 'rows') r where k = 'use' and r ->> 'name' = 'Thầy Minh'), 0, 'GV chưa có tệp');
select is((select (j -> 'orphan' ->> 'bytes')::int from lt where k = 'use'), 7000, 'tệp mồ côi (bài đã xoá)');
select is((select jsonb_array_length(v2.admin_orphan_files())), 1, 'danh sách tệp mồ côi để dọn');

-- GV lớp 5A xoá ảnh bài 1 (giữ kết quả); trả về đường dẫn để app xoá tệp
select set_config('request.jwt.claims', '{"sub":"0000e301-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into lt select 'clr', v2.submissions_clear_files(array['0000e3aa-0000-0000-0000-000000000001', '0000e3aa-0000-0000-0000-000000000002']::uuid[]);
select is((select (j ->> 'cleared')::int from lt where k = 'clr'), 2, 'xoá ảnh 2 bài');
select is((select jsonb_array_length(j -> 'paths') from lt where k = 'clr'), 3, '… trả về 3 đường dẫn tệp');
reset role;
select is((select status from v2.submissions where id = '0000e3aa-0000-0000-0000-000000000001'), 'approved', 'bài vẫn giữ trạng thái đã duyệt');
select is((select array[kind, (files_cleared_at is not null)::text, images::text] from v2.submissions where id = '0000e3aa-0000-0000-0000-000000000002'),
  array['text', 'true', '[]'], 'bài có chữ đánh máy chuyển thành bài đánh máy, ghi thời điểm xoá ảnh');

select * from finish();
rollback;
