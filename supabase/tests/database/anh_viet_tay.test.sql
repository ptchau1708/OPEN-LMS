-- pgTAP: SQL 54 — ảnh bài viết tay, bài vẽ, bản ghi trong kho doc-to: đếm dung lượng, chỉ dọn tệp không bài nào dùng.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f401-0000-0000-0000-000000000001', 'vt-gv@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000f401-0000-0000-0000-000000000002', 'vt-gv2@test.local', '{"role":"teacher","name":"Thầy Minh"}'),
  ('0000f401-0000-0000-0000-000000000009', 'vt-admin@test.local', '{"role":"teacher","name":"Hiệu trưởng"}'),
  ('0000f402-0000-0000-0000-000000000001', 'vtan@openlms.edu', '{"role":"student","name":"An"}'),
  ('0000f402-0000-0000-0000-000000000002', 'vtbinh@openlms.edu', '{"role":"student","name":"Bình"}');
update v2.profiles set role = 'admin' where id = '0000f401-0000-0000-0000-000000000009';
insert into v2.classes (id, name, grade, teacher_id) values ('vt-5a', '5A', 5, '0000f401-0000-0000-0000-000000000001'), ('vt-5b', '5B', 5, '0000f401-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'vt-5a' where id::text like '0000f402-%';
insert into v2.class_members (class_id, user_id, role) values ('vt-5a', '0000f402-0000-0000-0000-000000000001', 'student'), ('vt-5a', '0000f402-0000-0000-0000-000000000002', 'student');
insert into v2.items (id, type, subject, grade, prompt, payload) values ('vt-q1', 'OPEN_RESPONSE', 'tieng-viet', 5, '{"text":"Em viết một câu."}', '{}');
insert into v2.lessons (id, title, subject, grade) values ('vt-l1', 'Bài học', 'tieng-viet', 5);
insert into v2.assignments (id, class_id, target_type, target_id, title, created_by) values ('vt-a1', 'vt-5a', 'lesson', 'vt-l1', 'Bài học', '0000f401-0000-0000-0000-000000000001');
insert into v2.qpack_attempts (id, assignment_id, student_id, attempt_no, item_ids) values ('0000f4aa-0000-0000-0000-000000000001', 'vt-a1', '0000f402-0000-0000-0000-000000000001', 1, '{vt-q1}');
insert into v2.qpack_answers (attempt_id, item_id, response) values
  ('0000f4aa-0000-0000-0000-000000000001', 'vt-q1', '{"text":"","photos":["hs/0000f402-0000-0000-0000-000000000001/goi.jpg"]}'),
  ('0000f4aa-0000-0000-0000-000000000001', 'vt-q2', '{"text":"chỉ chữ"}'),
  ('0000f4aa-0000-0000-0000-000000000001', 'vt-q3', 'null');
insert into v2.lesson_works (user_id, lesson_id, item_id, kind, response, path) values
  ('0000f402-0000-0000-0000-000000000001', 'vt-l1', 'vt-q1', 'OPEN_RESPONSE', '{"text":"a","photos":["hs/0000f402-0000-0000-0000-000000000001/bai.jpg"]}', null),
  ('0000f402-0000-0000-0000-000000000002', 'vt-l1', 'vt-q1', 'DRAW', '{}', 'hs/0000f402-0000-0000-0000-000000000002/ve.webp');
insert into v2.fluency_reads (student_id, passage_id, version, seconds, syllables, audio_path)
  select '0000f402-0000-0000-0000-000000000002', p.id, 'full', 30, 60, 'hs/0000f402-0000-0000-0000-000000000002/doc.webm' from v2.passages p limit 1;
insert into storage.objects (bucket_id, name, metadata, created_at) values
  ('doc-to', 'hs/0000f402-0000-0000-0000-000000000001/goi.jpg', '{"size":1000}', now() - interval '5 days'),
  ('doc-to', 'hs/0000f402-0000-0000-0000-000000000001/bai.jpg', '{"size":1000}', now() - interval '5 days'),
  ('doc-to', 'hs/0000f402-0000-0000-0000-000000000002/ve.webp', '{"size":1000}', now() - interval '5 days'),
  ('doc-to', 'hs/0000f402-0000-0000-0000-000000000001/bo.jpg', '{"size":700}', now() - interval '5 days'),
  ('doc-to', 'hs/0000f402-0000-0000-0000-000000000001/moi.jpg', '{"size":300}', now() - interval '1 hour'),
  ('doc-to', 'mau/0000f401-0000-0000-0000-000000000001/giong.mp3', '{"size":9000}', now() - interval '50 days'),
  ('doc-to', 'anh/0000f401-0000-0000-0000-000000000001/tranh.jpg', '{"size":9000}', now() - interval '50 days');

create temporary table vt (k text, j jsonb) on commit drop;
grant all on vt to authenticated;
set local role authenticated;

select set_config('request.jwt.claims', '{"sub":"0000f401-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.admin_pupil_files() $$, '42501', null, 'giáo viên không xem thống kê của trường');
select throws_ok($$ select v2.admin_orphan_files() $$, '42501', null, 'giáo viên không lấy được danh sách dọn');
select throws_ok($$ select * from v2_private.doc_to_left() $$, '42501', null, 'hàm phụ không gọi thẳng được');
select is((select count(*)::int from storage.objects where bucket_id = 'doc-to' and name like 'hs/0000f402%jpg'), 4, 'thầy/cô của em mở được ảnh bài viết tay');
select set_config('request.jwt.claims', '{"sub":"0000f401-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where bucket_id = 'doc-to' and name like 'hs/0000f402%'), 0, 'thầy/cô lớp khác thì không');

select set_config('request.jwt.claims', '{"sub":"0000f402-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where bucket_id = 'doc-to' and name like 'hs/0000f402-0000-0000-0000-000000000001/%'), 0, 'bạn cùng lớp không mở được ảnh của em');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('doc-to', 'hs/0000f402-0000-0000-0000-000000000002/9f1c2d3e.jpg') $$, 'em gửi được ảnh jpg vào chỗ của mình');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('doc-to', 'hs/0000f402-0000-0000-0000-000000000001/x.jpg') $$, '42501', null, 'không gửi vào chỗ của bạn');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('doc-to', 'hs/0000f402-0000-0000-0000-000000000002/x.html') $$, '42501', null, 'không gửi tệp lạ');

select set_config('request.jwt.claims', '{"sub":"0000f401-0000-0000-0000-000000000009","role":"authenticated"}', true);
insert into vt select 'all', v2.admin_pupil_files();
select is((select j -> 'orphan' from vt where k = 'all'), '{"files": 1, "bytes": 700}'::jsonb, 'chỉ một tệp thừa: ảnh em đã bỏ từ lâu');
select ok((select (j ->> 'bytes')::int >= 4000 and (j ->> 'bytes')::int < 9000 from vt where k = 'all'), 'dung lượng chỉ tính tệp của học sinh, không tính giọng mẫu và tranh của thầy/cô');
select is((select jsonb_agg(x ->> 'path') from jsonb_array_elements(v2.admin_orphan_files()) x where x ->> 'bucket' = 'doc-to'), '["hs/0000f402-0000-0000-0000-000000000001/bo.jpg"]'::jsonb, 'danh sách dọn đúng tệp đó');

-- Xoá lần giao: ảnh của bài làm thành tệp thừa; còn trong thùng rác thì chưa đụng tới
reset role;
delete from v2.assignments where id = 'vt-a1';
select is((select count(*)::int from v2_private.doc_to_left() where name like '%/goi.jpg'), 1, 'xoá lần giao thì ảnh kèm thành tệp thừa');
insert into v2.admin_log (kind, action, pack) values ('giao-bai', 'xoa', '{"rows":[{"rows":[{"id":"x","r":"hs/0000f402-0000-0000-0000-000000000001/goi.jpg"}]}]}');
select is((select count(*)::int from v2_private.doc_to_left() where name like '%/goi.jpg'), 0, 'mục còn trong thùng rác thì giữ ảnh để lấy lại được');
delete from v2.lesson_works where user_id = '0000f402-0000-0000-0000-000000000002';
select is((select count(*)::int from v2_private.doc_to_left() where name like '%/ve.webp'), 1, 'bài vẽ đã xoá thì tệp vẽ cũng dọn được');
select is((select count(*)::int from v2_private.doc_to_left() where name like 'mau/%' or name like 'anh/%'), 0, 'không bao giờ đụng giọng mẫu và tranh của thầy/cô');
select * from finish();
rollback;
