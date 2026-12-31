-- pgTAP: SQL 55, 57, 58 — ảnh bài làm sang Google Drive: nộp xong là đi ngay, cuối tháng hoặc kho đầy mới xoá bản ở Supabase, ghi sổ đủ năm loại bài, chép rồi mới xoá, ai mở được tệp nào, dọn tệp thừa.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(81);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f501-0000-0000-0000-000000000001', 'dr-a@test.local', '{"role":"teacher","name":"Cô An"}'),
  ('0000f501-0000-0000-0000-000000000002', 'dr-b@test.local', '{"role":"teacher","name":"Thầy Bình"}'),
  ('0000f501-0000-0000-0000-000000000009', 'dr-qt@test.local', '{"role":"teacher","name":"Quản trị"}'),
  ('0000f502-0000-0000-0000-000000000001', 'drdao@openlms.edu', '{"role":"student","name":"Nguyễn Ánh Đào"}'),
  ('0000f502-0000-0000-0000-000000000002', 'drbach@openlms.edu', '{"role":"student","name":"Trần Bách"}'),
  ('0000f503-0000-0000-0000-000000000001', 'dr-ph@test.local', '{"role":"parent","name":"Mẹ Đào"}');
insert into v2.profiles (id, role, name, username) values
  ('0000f501-0000-0000-0000-000000000009', 'admin', 'Quản trị', 'dr.qt'), ('0000f503-0000-0000-0000-000000000001', 'parent', 'Mẹ Đào', 'dr.ph')
on conflict (id) do update set role = excluded.role, name = excluded.name;
insert into v2.classes (id, name, grade, teacher_id) values
  ('dr-5a', '5A', 5, '0000f501-0000-0000-0000-000000000001'), ('dr-5b', '5B', 5, '0000f501-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'dr-5a' where id::text like '0000f502-%';
insert into v2.class_members (class_id, user_id, role) values ('dr-5a', '0000f502-0000-0000-0000-000000000001', 'student'), ('dr-5a', '0000f502-0000-0000-0000-000000000002', 'student');
insert into v2.guardian_links (parent_id, student_id) values ('0000f503-0000-0000-0000-000000000001', '0000f502-0000-0000-0000-000000000001');
insert into storage.buckets (id, name) values ('exam-files', 'exam-files'), ('submissions', 'submissions') on conflict (id) do nothing;

create function pg_temp.la(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', case p when 'an' then '0000f501-0000-0000-0000-000000000001' when 'binh' then '0000f501-0000-0000-0000-000000000002'
    when 'qt' then '0000f501-0000-0000-0000-000000000009' when 'dao' then '0000f502-0000-0000-0000-000000000001' when 'bach' then '0000f502-0000-0000-0000-000000000002'
    when 'me' then '0000f503-0000-0000-0000-000000000001' end, 'role', 'authenticated')::text, true) $$;
-- Mở được mấy tệp trong các tệp này.
create function pg_temp.mo(variadic p text[]) returns int language sql as $$
  select jsonb_array_length(v2.work_files_open((select jsonb_agg(jsonb_build_object('bucket', split_part(x, ':', 1), 'path', split_part(x, ':', 2))) from unnest(p) x))) $$;
create function pg_temp.dem(p_src text) returns int language sql as $$ select count(*)::int from v2.work_files where src = p_src and left_at is null and student_id::text like '0000f502-%' $$;

-- Dữ liệu có sẵn từ bài khác (nếu có) không được lẫn vào số đếm ở đây.
delete from v2.work_files;

-- ---------- 1. Ghi sổ ----------
insert into v2.rubrics (id, title, subject, grade, owner_id) values ('dr-r1', 'Tả cảnh', 'tieng-viet', 5, '0000f501-0000-0000-0000-000000000001');
insert into v2.work_tasks (id, title, subject, grade, rubric_id, class_id, created_by) values ('dr-t1', 'Tả cảnh trường em', 'tieng-viet', 5, 'dr-r1', 'dr-5a', '0000f501-0000-0000-0000-000000000001');
insert into v2.submissions (id, task_id, student_id, class_id, kind, images, status) values
  ('0000f5aa-0000-0000-0000-000000000001', 'dr-t1', '0000f502-0000-0000-0000-000000000001', 'dr-5a', 'photo',
   '[{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/a.jpg"},{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/b.jpg"},{"path":"dr-t1/0000f502-0000-0000-0000-000000000002/cua-ban.jpg"},{"path":"khac/0000f502-0000-0000-0000-000000000001/x.jpg"},{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/../y.jpg"}]', 'submitted');
select is(pg_temp.dem('bai-viet'), 2, 'Bài viết: ghi hai ảnh của em; ảnh của bạn, của bài khác và đường dẫn lạ thì không');
select is((select array[folder, title, class_id, pos::text] from v2.work_files where path like '%/b.jpg'), array['viet:dr-t1', 'Bài viết - Tả cảnh trường em', 'dr-5a', '2'], 'biết ảnh thuộc bài nào, lớp nào, ảnh thứ mấy');

insert into v2.items (id, type, subject, grade, prompt, payload) values ('dr-q1', 'MCQ', 'tieng-viet', 5, '{"text":"1"}', '{}'), ('dr-q2', 'OPEN_RESPONSE', 'tieng-viet', 5, '{"text":"Em viết một câu."}', '{}');
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, paper, essays) values
  ('dr-e1', 'Kiểm tra giữa kì', 'tieng-viet', 5, 'dr-5a', now() - interval '1 hour', now() + interval '1 day', 'published', '{"A":[],"B":[]}',
   '[{"id":"tl1","prompt":"Câu một","points":4,"allowText":true,"allowFiles":true},{"id":"tl2","prompt":"Câu hai","points":4,"allowText":true,"allowFiles":true}]');
insert into v2.exam_attempts (id, exam_id, student_id, seed, deadline_at, essay_answers) values
  ('0000f5ab-0000-0000-0000-000000000001', 'dr-e1', '0000f502-0000-0000-0000-000000000001', 1, now() + interval '40 minutes',
   '{"tl2":{"text":"","files":[{"path":"0000f5ab-0000-0000-0000-000000000001/tl2/a.jpg","kind":"image"},{"path":"0000f5ab-0000-0000-0000-000000000001/tl2/b.pdf","kind":"pdf"},{"path":"0000f5ab-0000-0000-0000-000000000009/tl2/ban.jpg","kind":"image"}]}}');
select is(pg_temp.dem('de-kiem-tra'), 0, 'đề kiểm tra: em còn đang làm thì chưa ghi');
update v2.exam_attempts set status = 'submitted', submitted_at = now() where id = '0000f5ab-0000-0000-0000-000000000001';
select is(pg_temp.dem('de-kiem-tra'), 2, 'đề kiểm tra: nộp xong thì ghi ảnh và PDF của lượt làm này, không ghi tệp của lượt khác');
select is((select part from v2.work_files where path like '%/tl2/a.jpg'), 'tự luận 2', 'biết tệp thuộc câu tự luận thứ mấy');

insert into v2.lessons (id, title, subject, grade) values ('dr-l1', 'Từ đồng nghĩa', 'tieng-viet', 5);
insert into v2.assignments (id, class_id, target_type, target_id, title, created_by) values ('dr-a1', 'dr-5a', 'lesson', 'dr-l1', 'Ôn tập tuần 18', '0000f501-0000-0000-0000-000000000001');
insert into v2.qpack_attempts (id, assignment_id, student_id, attempt_no, item_ids) values ('0000f5ac-0000-0000-0000-000000000001', 'dr-a1', '0000f502-0000-0000-0000-000000000001', 1, '{dr-q1,dr-q2}');
insert into v2.qpack_answers (attempt_id, item_id, response) values
  ('0000f5ac-0000-0000-0000-000000000001', 'dr-q1', '{"choice":"a"}'),
  ('0000f5ac-0000-0000-0000-000000000001', 'dr-q2', '{"text":"","photos":["hs/0000f502-0000-0000-0000-000000000001/goi.jpg","hs/0000f502-0000-0000-0000-000000000002/ban.jpg"]}');
select is(pg_temp.dem('goi-cau-hoi'), 0, 'gói câu hỏi: chưa nộp thì chưa ghi');
update v2.qpack_attempts set status = 'submitted', submitted_at = now() where id = '0000f5ac-0000-0000-0000-000000000001';
select is((select array[part, folder, count(*) over ()::text] from v2.work_files where src = 'goi-cau-hoi'), array['câu 2', 'goi:dr-a1', '1'], 'gói câu hỏi: nộp xong thì ghi ảnh của em, đúng số câu');

insert into v2.lesson_works (id, user_id, lesson_id, item_id, kind, response, path) values
  ('0000f5ad-0000-0000-0000-000000000001', '0000f502-0000-0000-0000-000000000002', 'dr-l1', 'dr-q2', 'DRAW', '{}', 'hs/0000f502-0000-0000-0000-000000000002/ve.webp');
insert into v2.lesson_works (user_id, lesson_id, item_id, kind, response) values
  ('0000f502-0000-0000-0000-000000000001', 'dr-l1', 'dr-q2', 'OPEN_RESPONSE', '{"text":"a","photos":["hs/0000f502-0000-0000-0000-000000000001/bai.jpg"]}');
select is(pg_temp.dem('bai-giang'), 2, 'bài giảng: ghi bài vẽ và ảnh câu tự luận');
update v2.lesson_works set path = 'hs/0000f502-0000-0000-0000-000000000002/ve2.webp' where id = '0000f5ad-0000-0000-0000-000000000001';
select is((select array_agg(path order by path) from v2.work_files where src = 'bai-giang' and left_at is not null), array['hs/0000f502-0000-0000-0000-000000000002/ve.webp'], 'em vẽ lại thì bài vẽ cũ chờ dọn');

insert into v2.passages (id, title, body, grade, created_by) values ('0000f5ae-0000-0000-0000-000000000001', 'Hạt gạo làng ta', 'Hạt gạo làng ta có vị phù sa.', 5, '0000f501-0000-0000-0000-000000000001');
insert into v2.fluency_reads (id, student_id, passage_id, seconds, syllables, audio_path) values
  ('0000f5af-0000-0000-0000-000000000001', '0000f502-0000-0000-0000-000000000002', '0000f5ae-0000-0000-0000-000000000001', 30, 60, 'hs/0000f502-0000-0000-0000-000000000002/doc.webm');
select is((select title from v2.work_files where src = 'doc-to'), 'Đọc to - Hạt gạo làng ta', 'đọc to: ghi bản ghi âm');

-- Sổ hỏng cũng không được chặn em nộp bài.
alter table v2.work_files add constraint thu_hong check (title <> 'Bài viết - Hỏng sổ');
insert into v2.work_tasks (id, title, subject, grade, rubric_id, class_id) values ('dr-t2', 'Hỏng sổ', 'tieng-viet', 5, 'dr-r1', 'dr-5a');
select lives_ok($$ insert into v2.submissions (task_id, student_id, class_id, kind, images) values ('dr-t2', '0000f502-0000-0000-0000-000000000001', 'dr-5a', 'photo', '[{"path":"dr-t2/0000f502-0000-0000-0000-000000000001/a.jpg"}]') $$, 'ghi sổ lỗi thì em vẫn nộp được bài');
alter table v2.work_files drop constraint thu_hong;

-- ---------- 2. Quyền gọi hàm ----------
set local role authenticated;
select pg_temp.la('qt');
select throws_ok('select * from v2.work_files', '42501', null, 'không đọc thẳng được sổ tệp');
select throws_ok('select v2.work_files_take(5)', '42501', null, 'app không nhận việc chép được');
select throws_ok('select v2.work_files_sweep(5)', '42501', null, 'app không dọn sổ được');
select throws_ok('select v2_private.drive_kick()', '42501', null, 'app không gọi thẳng việc nền');
select throws_ok($$ select v2_private.work_file_ok('doc-to', 'hs/x/y.jpg') $$, '42501', null, 'hàm phụ không gọi thẳng được');
reset role;
set local role anon;
select throws_ok($$ select v2.work_files_open('[]') $$, '42501', null, 'chưa đăng nhập thì không mở tệp');
reset role;

-- ---------- 3. Chép và xoá bản trong kho ----------
create temporary table dr (k text, j jsonb) on commit drop;
grant all on dr to authenticated, service_role;
insert into dr select 'me1', v2.work_files_take(50);
select is((select jsonb_array_length(j) from dr where k = 'me1'), 8, 'nhận đủ tệp chưa chép, bỏ qua tệp chờ dọn');
select is((select x - 'at' from dr, jsonb_array_elements(j) x where k = 'me1' and x ->> 'path' like '%/goi.jpg'),
  '{"bucket":"doc-to","path":"hs/0000f502-0000-0000-0000-000000000001/goi.jpg","state":"cho","tries":1,"driveId":null,"size":null,"student":"Nguyễn Ánh Đào","classId":"dr-5a","className":"5A","folder":"goi:dr-a1","title":"Câu tự luận - Ôn tập tuần 18","part":"câu 2","pos":1}'::jsonb,
  'đủ thông tin để đặt tên và chọn thư mục trên Drive');
select is(v2.work_files_take(50), '[]'::jsonb, 'lượt chạy khác không nhận trùng tệp đang chép');
update v2.work_files set busy_until = now() - interval '1 hour', tries = 6 where path like '%/goi.jpg';
update v2.work_files set busy_until = null, state = 'da-chep', drive_id = 'drv-a', size = 300000, mime = 'image/jpeg', copied_at = v2_private.work_clear_mark() + interval '1 minute' where path like '%/a.jpg' and bucket = 'submissions';
update v2.work_files set busy_until = null, state = 'da-chep', drive_id = 'drv-b', size = 200000, mime = 'image/jpeg', copied_at = v2_private.work_clear_mark() - interval '1 minute' where path like '%/b.jpg' and bucket = 'submissions';
insert into dr select 'me2', v2.work_files_take(50);
select is((select jsonb_agg(x ->> 'driveId') from dr, jsonb_array_elements(j) x where k = 'me2'), '["drv-b"]'::jsonb, 'chỉ xoá bản chép trước mốc cuối tháng; tệp hỏng sáu lần thì hôm sau mới thử lại');
select is((select tries from v2.work_files where drive_id = 'drv-b'), 1::smallint, 'lượt xoá không tính vào số lần chép hỏng');

-- ---------- 4. Ai mở được tệp nào ----------
update v2.work_files set busy_until = null, state = 'xong', drive_id = 'drv-' || right(path, 9), size = 100000 where state = 'cho' and left_at is null;
create function pg_temp.viet() returns int language sql as $$ select pg_temp.mo('submissions:dr-t1/0000f502-0000-0000-0000-000000000001/a.jpg') $$;
create function pg_temp.de() returns int language sql as $$ select pg_temp.mo('exam-files:0000f5ab-0000-0000-0000-000000000001/tl2/a.jpg', 'exam-files:0000f5ab-0000-0000-0000-000000000001/tl2/b.pdf') $$;
create function pg_temp.hs() returns int language sql as $$ select pg_temp.mo('doc-to:hs/0000f502-0000-0000-0000-000000000001/goi.jpg', 'doc-to:hs/0000f502-0000-0000-0000-000000000001/bai.jpg', 'doc-to:hs/0000f502-0000-0000-0000-000000000001/khong-co.jpg') $$;
set local role authenticated;
select pg_temp.la('dao');
select is(array[pg_temp.viet(), pg_temp.de(), pg_temp.hs()], array[1, 2, 2], 'em mở được bài của mình');
select is(v2.work_files_open('[{"bucket":"doc-to","path":"hs/0000f502-0000-0000-0000-000000000001/goi.jpg"}]') -> 0 ->> 'driveId', 'drv-1/goi.jpg', 'trả mã tệp trên Drive cho máy chủ');
select pg_temp.la('bach');
select is(array[pg_temp.viet(), pg_temp.de(), pg_temp.hs()], array[0, 0, 0], 'bạn cùng lớp không mở được');
select pg_temp.la('an');
select is(array[pg_temp.viet(), pg_temp.de(), pg_temp.hs()], array[1, 2, 2], 'thầy cô của lớp mở được');
select pg_temp.la('binh');
select is(array[pg_temp.viet(), pg_temp.de(), pg_temp.hs()], array[0, 0, 0], 'thầy cô lớp khác không mở được');
select pg_temp.la('me');
select is(array[pg_temp.viet(), pg_temp.de()], array[0, 0], 'bài viết chưa duyệt thì phụ huynh chưa xem được');
reset role;
update v2.submissions set status = 'approved' where id = '0000f5aa-0000-0000-0000-000000000001';
set local role authenticated;
select is(pg_temp.viet(), 1, 'duyệt rồi thì phụ huynh xem được');
select pg_temp.la('dao');
reset role;
update v2.profiles set locked = true where id = '0000f502-0000-0000-0000-000000000001';
set local role authenticated;
select is(array[pg_temp.viet(), pg_temp.de(), pg_temp.hs()], array[0, 0, 0], 'tài khoản bị khoá không mở được tệp nào');
reset role;
update v2.profiles set locked = false where id = '0000f502-0000-0000-0000-000000000001';
set local role authenticated;
select throws_ok($$ select v2.work_files_open('{}') $$, '22023', null, 'yêu cầu sai dạng bị từ chối');
select throws_ok($$ select v2.work_files_open((select jsonb_agg('{}'::jsonb) from generate_series(1, 201))) $$, '22023', null, 'mỗi lần tối đa 200 tệp');

-- ---------- 5. Đếm ----------
select pg_temp.la('an');
insert into dr select 'dem', v2.submission_files_info(array['0000f5aa-0000-0000-0000-000000000001']::uuid[]);
select throws_ok('select v2.drive_info()', '42501', null, 'giáo viên không xem được kho Drive của trường');
reset role;
insert into storage.objects (bucket_id, name, metadata, created_at) values
  ('exam-files', '0000f5ab-0000-0000-0000-000000000001/tl2/a.jpg', '{"size":1000}', now() - interval '5 days'),
  ('exam-files', '0000f5ab-0000-0000-0000-000000000001/tl2/bo.jpg', '{"size":700}', now() - interval '5 days'),
  ('exam-files', '0000f5ab-0000-0000-0000-000000000001/tl2/moi.jpg', '{"size":300}', now() - interval '1 hour'),
  ('submissions', 'dr-t1/0000f502-0000-0000-0000-000000000001/a.jpg', '{"size":300000}', now());
update v2.work_files set state = 'xong' where drive_id = 'drv-b';
set local role authenticated;
select pg_temp.la('an');
select is(v2.submission_files_info(array['0000f5aa-0000-0000-0000-000000000001']::uuid[]) -> '0000f5aa-0000-0000-0000-000000000001', '{"files":2,"bytes":500000}'::jsonb, 'dung lượng bài tính cả ảnh đã sang Drive');
select pg_temp.la('qt');
select is((select jsonb_agg(x ->> 'path') from jsonb_array_elements(v2.admin_orphan_files()) x where x ->> 'bucket' = 'exam-files'), '["0000f5ab-0000-0000-0000-000000000001/tl2/bo.jpg"]'::jsonb, 'dọn đề kiểm tra: chỉ tệp em đã bỏ từ lâu');
select ok((v2.admin_pupil_files() ->> 'bytes')::int >= 2000, 'thống kê có tính tệp đề kiểm tra');
select lives_ok($$ delete from storage.objects where bucket_id = 'exam-files' and name like '%/bo.jpg' $$, 'quản trị xoá được tệp đề kiểm tra bị thừa');
select is((select count(*)::int from storage.objects where name like '%/tl2/bo.jpg'), 0, '… và đã xoá thật');
reset role;
update v2.work_files set state = 'cho', drive_id = null, tries = 6, error = 'Tệp quá lớn', busy_until = now() where path like '%/goi.jpg';
update v2.work_files set state = 'cho', drive_id = null, tries = 1 where path like '%/bai.jpg';
set local role authenticated;
select is((v2.drive_info() -> 'work') - 'clearAt' - 'storeUsed', '{"files":6,"bytes":900000,"waiting":1,"failed":1,"error":"Tệp quá lớn","kept":1,"keptBytes":300000,"storeRoom":1073741824}'::jsonb, 'quản trị thấy số ảnh đã chuyển, đang chờ, chưa chuyển được, còn giữ ở Supabase');
select ok((v2.drive_info() -> 'work' ->> 'clearAt')::timestamptz > now() and (v2.drive_info() -> 'work' ->> 'clearAt')::timestamptz <= now() + interval '32 days', '… thấy ngày dọn sắp tới');
select is((v2.drive_info() -> 'work' ->> 'storeUsed')::bigint, (select sum((metadata ->> 'size')::bigint)::bigint from storage.objects), '… thấy cả kho Supabase đang dùng bao nhiêu');
select ok(exists (select 1 from jsonb_array_elements(v2.backup_tables()) t where t ->> 'name' = 'work_files'), 'sổ tệp có trong bản sao lưu');
reset role;

-- ---------- 6. Bài bị xoá ----------
insert into v2.admin_log (kind, action, pack) values ('de-kiem-tra', 'xoa', '{"rows":[{"id":"x","r":"0000f5ab-0000-0000-0000-000000000001/tl2/a.jpg"}]}');
delete from v2.exams where id = 'dr-e1';
select is((select count(*)::int from v2.work_files where src = 'de-kiem-tra' and left_at is not null), 2, 'xoá đề thì tệp chờ dọn');
select is((select count(*)::int from v2_private.exam_files_left() where name like '%/tl2/a.jpg'), 0, 'mục còn trong thùng rác quản trị thì giữ tệp');
select is(v2.work_files_sweep(), '[]'::jsonb, 'chưa đủ hai ngày thì chưa dọn');
-- Ảnh này còn một bài khác dùng.
insert into v2.lesson_works (user_id, lesson_id, item_id, kind, response) values ('0000f502-0000-0000-0000-000000000001', 'dr-l1', 'dr-q1', 'OPEN_RESPONSE', '{"photos":["hs/0000f502-0000-0000-0000-000000000001/goi.jpg"]}');
delete from v2.assignments where id = 'dr-a1';
update v2.work_files set left_at = now() - interval '3 days', busy_until = null where left_at is not null or path like '%/goi.jpg';
delete from v2.drop_trash;
insert into dr select 'don', v2.work_files_sweep();
select is((select array_agg(drive_id order by drive_id) from v2.drop_trash), array['drv-tl2/b.pdf'], 'tệp đã sang Drive của bài đã xoá: vào thùng rác Drive');
select is((select j from dr where k = 'don'), '[{"bucket":"doc-to","path":"hs/0000f502-0000-0000-0000-000000000002/ve.webp"}]'::jsonb, 'tệp chưa sang Drive: trả về để xoá trong kho');
select ok((select left_at > now() - interval '1 day' from v2.work_files where path like '%/tl2/a.jpg'), 'tệp còn trong thùng rác quản trị được giữ thêm');
select ok((select left_at is null from v2.work_files where path like '%/goi.jpg'), 'tệp còn bài khác dùng thì giữ luôn');
insert into v2.submissions (id, task_id, student_id, class_id, kind, images) values ('0000f5aa-0000-0000-0000-000000000002', 'dr-t1', '0000f502-0000-0000-0000-000000000002', 'dr-5a', 'photo', '[{"path":"dr-t1/0000f502-0000-0000-0000-000000000002/c.jpg"}]');
delete from v2.profiles where id = '0000f502-0000-0000-0000-000000000002';
select is((select count(*)::int from v2.work_files where path like '%/c.jpg' and left_at is not null and student_id is null), 1, 'xoá tài khoản học sinh thì tệp của em cũng chờ dọn');

-- ---------- 7. Nộp xong là đi ngay, không ai phải bấm (SQL 57) ----------
create schema net;
create temporary table goi_mang (url text, headers jsonb) on commit drop;
create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into goi_mang values (url, headers); select 1::bigint $$;
grant usage on schema net to public;
grant all on goi_mang to public;
insert into v2.push_config (id, url, hook_token) values (1, 'https://truong.example/functions/v1/push', 'khoa-thu') on conflict (id) do update set url = excluded.url, hook_token = excluded.hook_token;
insert into v2.drive_link (email, refresh_token) values ('kho@truong.example', 'x') on conflict (id) do update set broken = false;
delete from v2.drop_trash;
update v2.work_files set state = 'xong', left_at = null, busy_until = null;
create function pg_temp.goi() returns int language plpgsql as $$ declare n int; begin select count(*) into n from goi_mang; delete from goi_mang; perform set_config('openedu.drive_kick', '', true); return n; end $$;
select v2_private.drive_kick();
select is(pg_temp.goi(), 0, 'không có việc thì không gọi máy chủ');
insert into v2.submissions (id, task_id, student_id, class_id, kind, images) values ('0000f5aa-0000-0000-0000-000000000003', 'dr-t1', '0000f502-0000-0000-0000-000000000001', 'dr-5a', 'photo',
  '[{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/x.jpg"},{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/y.jpg"}]');
select is((select array_agg(url || ' ' || (headers ->> 'x-openedu-push')) from goi_mang), array['https://truong.example/functions/v1/kho-anh khoa-thu'], 'nộp hai ảnh: gọi hàm kho-anh đúng một lần, ngay lúc nộp');
select pg_temp.goi();
select is(jsonb_array_length(v2.work_files_take(50)), 2, 'máy chủ nhận đủ hai ảnh');
update v2.submissions set images = images || '[{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/z.jpg"}]' where id = '0000f5aa-0000-0000-0000-000000000003';
select is(pg_temp.goi(), 0, 'đang có lượt chép thì không gọi chồng');
select is(jsonb_array_length(v2.work_files_take(50)), 1, '… lượt đang chép nhận luôn ảnh mới');
update v2.work_files set error = 'Google từ chối', tries = 6, busy_until = now() + interval '90 minutes' where path like '%/x.jpg' or path like '%/y.jpg' or path like '%/z.jpg';
update v2.submissions set images = images || '[{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/t.jpg"}]' where id = '0000f5aa-0000-0000-0000-000000000003';
select is(pg_temp.goi(), 1, 'tệp hỏng đang nghỉ không cản ảnh mới');
update v2.work_files set state = 'xong' where path like '%/t.jpg';
update v2.work_files set busy_until = now() - interval '23 hours' where path like '%/x.jpg';
select v2_private.drive_kick();
select is(pg_temp.goi(), 0, 'tệp hỏng sáu lần: chưa đủ một ngày thì chưa thử lại');
update v2.work_files set busy_until = now() - interval '25 hours' where path like '%/x.jpg';
select v2_private.drive_kick();
select is(pg_temp.goi(), 1, 'đủ một ngày thì tự thử lại');
select is((select jsonb_agg(x ->> 'path') from jsonb_array_elements(v2.work_files_take(50)) x), '["dr-t1/0000f502-0000-0000-0000-000000000001/x.jpg"]'::jsonb, '… đúng tệp đã nghỉ đủ một ngày');
create or replace function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language plpgsql as $$ begin raise exception 'mạng hỏng'; end $$;
update v2.work_files set state = 'xong', busy_until = null;
select lives_ok($$ update v2.submissions set images = images || '[{"path":"dr-t1/0000f502-0000-0000-0000-000000000001/u.jpg"}]' where id = '0000f5aa-0000-0000-0000-000000000003' $$, 'gọi máy chủ không được thì em vẫn nộp được');
select is((select state from v2.work_files where path like '%/u.jpg'), 'cho', '… ảnh vẫn vào sổ, lịch 5 phút sẽ làm');

-- ---------- 8. Cuối tháng hoặc kho đầy 90% mới xoá bản ở Supabase (SQL 58) ----------
create function pg_temp.vn(p text) returns timestamptz language sql as $$ select p::timestamp at time zone 'Asia/Ho_Chi_Minh' $$;
select is(v2_private.month_end_at(pg_temp.vn('2026-12-31 08:00')), pg_temp.vn('2026-12-31 22:00'), 'dọn lúc 22 giờ ngày cuối tháng');
select is(v2_private.month_end_at(pg_temp.vn('2027-02-01 00:10')), pg_temp.vn('2027-02-28 22:00'), '… tháng Hai có 28 ngày');
select is(v2_private.month_end_at(pg_temp.vn('2028-02-10 12:00')), pg_temp.vn('2028-02-29 22:00'), '… năm nhuận có 29 ngày');
select is(v2_private.month_end_at(pg_temp.vn('2027-01-31 23:30'), 1), pg_temp.vn('2027-02-28 22:00'), '… lần sau của ngày 31 là cuối tháng sau');
select is(v2_private.work_clear_mark(pg_temp.vn('2027-01-31 21:59')), pg_temp.vn('2026-12-31 22:00'), 'trước 22 giờ ngày cuối tháng: chưa dọn ảnh trong tháng');
select is(v2_private.work_clear_mark(pg_temp.vn('2027-01-31 22:00')), pg_temp.vn('2027-01-31 22:00'), 'đúng 22 giờ: dọn mọi ảnh đã chép trước đó');
select is(v2_private.work_clear_mark(pg_temp.vn('2027-02-03 09:00')), pg_temp.vn('2027-01-31 22:00'), 'hôm đó dọn chưa xong thì các hôm sau dọn tiếp');

create or replace function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into goi_mang values (url, headers); select 1::bigint $$;
update v2.work_files set state = 'xong', left_at = null, busy_until = null;
update v2.work_files set state = 'da-chep', copied_at = v2_private.work_clear_mark() + interval '1 second' where path like '%/x.jpg' or path like '%/y.jpg';
update v2.work_files set state = 'cho', tries = 0, error = null, copied_at = null, busy_until = now() + interval '20 minutes' where path like '%/z.jpg';
insert into storage.objects (bucket_id, name, metadata) values ('goi-html5', 'thu/lon.zip', '{"size":900000000}');
select pg_temp.goi();
select v2_private.drive_tick();
select is(pg_temp.goi(), 0, 'kho mới đầy 84%, chưa cuối tháng: để yên');
select is(v2.work_files_take(50), '[]'::jsonb, '… không tệp nào bị xoá');
update storage.objects set metadata = '{"size":970000000}' where name = 'thu/lon.zip';
update v2.drive_link set broken = true;
select v2_private.drive_tick();
select ok((select clear_mark is null from v2.drive_link), 'Drive đang ngắt thì kho đầy cũng không xoá');
update v2.drive_link set broken = false;
update v2.work_files set copied_at = now() - interval '1 minute' where state = 'da-chep' and now() - interval '1 minute' > v2_private.work_clear_mark();
create temporary table moc on commit drop as select v2_private.work_clear_mark() as truoc;
select v2_private.drive_tick();
select is((select clear_mark from v2.drive_link), now(), 'kho đầy 90%: dời mốc dọn tới bây giờ');
select ok((select truoc < now() from moc) and v2_private.work_clear_mark() = now(), '… mốc mới có tác dụng ngay');
select is(pg_temp.goi(), 1, '… gọi kho-anh ngay, không chờ cuối tháng');
select is((select jsonb_agg(right(x ->> 'path', 5) order by x ->> 'path') from jsonb_array_elements(v2.work_files_take(50)) x), '["x.jpg", "y.jpg"]'::jsonb, '… xoá các bản đã có trên Drive, không đụng ảnh chưa chuyển xong');
update v2.work_files set state = 'xong', busy_until = null where state = 'da-chep';
update v2.drive_link set clear_mark = now() - interval '1 hour';
select v2_private.drive_tick();
select is((select clear_mark from v2.drive_link), now() - interval '1 hour', 'kho vẫn đầy vì tệp khác: không có gì để dọn thì thôi');
update v2.work_files set state = 'da-chep', copied_at = now() where path like '%/x.jpg';
update v2.drive_link set room_gb = 100;
select v2_private.drive_tick();
select is((select clear_mark from v2.drive_link), now() - interval '1 hour', 'đổi sang gói 100 GB: không còn tính là đầy');
set local role authenticated;
select pg_temp.la('qt');
select throws_ok('select v2_private.drive_tick()', '42501', null, 'app không gọi thẳng việc dọn');
select throws_ok('select v2_private.store_used()', '42501', null, 'app không đếm thẳng cả kho');
select throws_ok($$ update v2.drive_link set clear_mark = now() $$, '42501', null, 'app không tự dời được mốc dọn');
reset role;
delete from storage.objects where name = 'thu/lon.zip';

-- ---------- 9. Chưa nối Drive ----------
delete from v2.drive_link;
select lives_ok('select v2_private.drive_kick()', 'chưa nối Drive thì việc nền đứng yên, không báo lỗi');

select * from finish();
rollback;
