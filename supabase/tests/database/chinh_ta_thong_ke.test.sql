-- pgTAP: SQL 53 — cách chấm chính tả của bài luyện và gói câu hỏi; lần làm gói, ôn thi vào nhật ký học tập;
-- nhắc sắp hết hạn cho gói; bài vẽ, ghi âm, viết trong bài giảng.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(47);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000053-0000-0000-0000-000000000002', 's-gv@test.local', '{"role":"teacher","name":"Cô Năm Ba"}'),
  ('00000053-0000-0000-0000-000000000004', 's-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000053-0000-0000-0000-000000000011', 's-hs1@test.local', '{"role":"student","name":"Em Một"}'),
  ('00000053-0000-0000-0000-000000000012', 's-hs2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000053-0000-0000-0000-000000000013', 's-hs3@test.local', '{"role":"student","name":"Em Lớp Khác"}'),
  ('00000053-0000-0000-0000-000000000021', 's-ph@test.local', '{"role":"parent","name":"Mẹ Em Một"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000053-0000-0000-0000-000000000002', 'teacher', 'Cô Năm Ba', 's.gv', null),
  ('00000053-0000-0000-0000-000000000004', 'teacher', 'Cô Lớp Khác', 's.lk', null),
  ('00000053-0000-0000-0000-000000000011', 'student', 'Em Một', 's.hs1', 5),
  ('00000053-0000-0000-0000-000000000012', 'student', 'Em Hai', 's.hs2', 5),
  ('00000053-0000-0000-0000-000000000013', 'student', 'Em Lớp Khác', 's.hs3', 5),
  ('00000053-0000-0000-0000-000000000021', 'parent', 'Mẹ Em Một', 's.ph', null)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('s53-a', 'S53A', 5, '00000053-0000-0000-0000-000000000002'), ('s53-b', 'S53B', 5, '00000053-0000-0000-0000-000000000004');
insert into v2.class_members (class_id, user_id, role) values
  ('s53-a', '00000053-0000-0000-0000-000000000002', 'teacher'), ('s53-b', '00000053-0000-0000-0000-000000000004', 'teacher'),
  ('s53-a', '00000053-0000-0000-0000-000000000011', 'student'), ('s53-a', '00000053-0000-0000-0000-000000000012', 'student'),
  ('s53-b', '00000053-0000-0000-0000-000000000013', 'student');
update v2.profiles set class_id = 's53-a' where id in ('00000053-0000-0000-0000-000000000011', '00000053-0000-0000-0000-000000000012');
update v2.profiles set class_id = 's53-b' where id = '00000053-0000-0000-0000-000000000013';
insert into v2.guardian_links (parent_id, student_id) values ('00000053-0000-0000-0000-000000000021', '00000053-0000-0000-0000-000000000011');
insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('s53-q1', 'SHORT_ANSWER', 5, 'tieng-viet', '{"text":"Điền từ"}', '{"inputMode":"text"}'),
  ('s53-q2', 'MCQ', 5, 'tieng-viet', '{"text":"Chọn"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}'),
  ('s53-q3', 'OPEN_RESPONSE', 5, 'tieng-viet', '{"text":"Viết"}', '{}'),
  ('s53-ve', 'DRAW', 5, 'tieng-viet', '{"text":"Vẽ"}', '{}');
insert into v2.skills (code, subject, grade, strand, topic, text, short) select 'TV5.THU.S53', 'tieng-viet', 5, 'TAM-THOI', 'Đọc', 'Kĩ năng thử', 'Thử'
  where not exists (select 1 from v2.skills where code = 'TV5.THU.S53');
insert into v2.item_skills (item_id, skill_code) values ('s53-q1', 'TV5.THU.S53');
insert into v2.lessons (id, title, grade, subject, status, owner_id) values ('s53-bai', 'Bài giảng', 5, 'tieng-viet', 'published', '00000053-0000-0000-0000-000000000002');
insert into v2.lesson_slides (lesson_id, id, position, layout) values ('s53-bai', 'sl1', 0, 'activity');
insert into v2.lesson_items (lesson_id, slide_id, item_id, kind) values ('s53-bai', 'sl1', 's53-ve', 'activity') on conflict do nothing;
insert into v2.qpacks (id, title, subject, grade, topics, item_ids, created_by) values
  ('00000053-0000-0000-0000-0000000000a1', 'Gói thử', 'tieng-viet', 5, '{Đọc}', '{s53-q1,s53-q2,s53-q3}', '00000053-0000-0000-0000-000000000002');
insert into v2.assignments (id, target_type, target_id, title, class_id, student_ids, open_at, due_at, created_by, settings) values
  ('s53-goi', 'qpack', '00000053-0000-0000-0000-0000000000a1', 'Gói tuần 1', 's53-a', '{}', now() - interval '1 day', now() + interval '1 day', '00000053-0000-0000-0000-000000000002', '{"spelling":"half"}'),
  ('s53-gl', 'lesson', 's53-bai', 'Bài giảng', 's53-a', '{}', now() - interval '1 day', now() + interval '1 day', '00000053-0000-0000-0000-000000000002', '{}');
create function pg_temp.ai(p text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000053-0000-0000-0000-0000000000' || p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.set(p text) returns jsonb language sql as $$
  select jsonb_build_object('style', 'tn', 'title', 'Vòng thử', 'grade', 5, 'subject', 'tieng-viet', 'itemIds', jsonb_build_array('s53-q1', 's53-q2'),
    'minutes', 10, 'points', 10, 'passScore', 10, 'spelling', p) $$;

-- 1. chính tả
select is((select settings ->> 'spelling' from v2.assignments where id = 's53-goi'), 'half', 'gói: giữ cách chấm chính tả');
select throws_ok($$ update v2.assignments set settings = '{"spelling":"abc"}' where id = 's53-goi' $$, '22023', null, 'gói: cách chấm lạ thì báo lỗi');
select ok(not (v2._qpack_norm_settings('{}') ? 'spelling'), 'gói: không chọn thì không ghi');
set local role authenticated;
select pg_temp.ai('02');
select is(v2.onthi_set_save(pg_temp.set('strict')) ->> 'spelling', 'strict', 'bài luyện: lưu cách chấm chính tả');
select ok(not (v2.onthi_set_save(pg_temp.set(null)) ? 'spelling'), 'bài luyện: bỏ trống là theo từng câu');
select throws_ok($$ select v2.onthi_set_save(pg_temp.set('sai')) $$, '22023', null, 'bài luyện: cách chấm lạ thì báo lỗi');
select is((v2.onthi_set_save(v2.onthi_set_save(pg_temp.set('half')) || '{"spelling":null}') ? 'spelling'), false, 'bài luyện: bỏ được cách chấm đã chọn');
reset role;
select is(v2._qpack_rescore('[{"itemId":"q","type":"SHORT_ANSWER","answered":true,"correct":false,"fraction":0.5,"earned":5,"points":10,"spelling":{"mode":"half","words":["sum"],"only":true}}]',
  '{"q":{"fraction":1}}') #>> '{items,0,spelling,words,0}', 'sum', 'chấm tay vẫn giữ phần soát chính tả');

-- 2. nhật ký học tập
insert into v2.qpack_attempts (id, assignment_id, pack_id, student_id, attempt_no, item_ids) values
  ('00000053-0000-0000-0000-0000000000b1', 's53-goi', '00000053-0000-0000-0000-0000000000a1', '00000053-0000-0000-0000-000000000011', 1, '{s53-q1,s53-q2,s53-q3}');
create function pg_temp.nk(p_verb text) returns bigint language sql as $$
  select count(*) from v2.learning_events where user_id = '00000053-0000-0000-0000-000000000011' and assignment_id = 's53-goi' and verb = p_verb $$;
select is(pg_temp.nk('answered') + pg_temp.nk('completed'), 0::bigint, 'đang làm dở: chưa ghi gì');
select lives_ok($$ select v2.qpack_record_results('00000053-0000-0000-0000-0000000000b1',
  '[{"itemId":"s53-q1","type":"SHORT_ANSWER","answered":true,"correct":false,"fraction":0.5,"earned":1.67,"points":3.33},
    {"itemId":"s53-q2","type":"MCQ","answered":false,"correct":false,"fraction":0,"earned":0,"points":3.33},
    {"itemId":"s53-q3","type":"OPEN_RESPONSE","answered":true,"correct":false,"fraction":0,"earned":0,"points":3.33,"pending":true}]', 1.7, 0, 1, 1) $$, 'nộp bài');
select is(pg_temp.nk('completed'), 1::bigint, 'nộp xong: một dòng hoàn thành');
select is(pg_temp.nk('answered'), 1::bigint, 'chỉ ghi câu đã làm và đã có điểm');
select is((select result -> 'skills' from v2.learning_events where object_id = 's53-q1' and assignment_id = 's53-goi'), '["TV5.THU.S53"]'::jsonb, 'kèm mã kĩ năng của câu');
select is((select (result ->> 'score')::numeric from v2.learning_events where object_id = 's53-q1' and assignment_id = 's53-goi'), 0.5, 'giữ điểm từng phần');
select is((select (result ->> 'score')::numeric from v2.learning_events where verb = 'completed' and assignment_id = 's53-goi'), 0.17, 'điểm cả bài theo thang 0–1');
select is((select last_day from v2.streaks where user_id = '00000053-0000-0000-0000-000000000011'), v2.today_vn(), 'làm gói câu hỏi tính là ngày có học');
set local role authenticated;
select pg_temp.ai('02');
select is((v2.class_activity('s53-a', 14) #> '{doneBy,s53-goi}'), '["00000053-0000-0000-0000-000000000011"]'::jsonb, 'Tổng quan đếm em đã làm gói');
select ok((v2.class_activity('s53-a', 14) #> '{week,userIds}') @> '["00000053-0000-0000-0000-000000000011"]'::jsonb, 'Tổng quan: em có học trong 7 ngày');
select lives_ok($$ select v2.qpack_grade_items('00000053-0000-0000-0000-0000000000b1', '{"s53-q3":{"fraction":1}}') $$, 'thầy/cô chấm câu viết');
select is((select (result ->> 'correct')::boolean from v2.learning_events where object_id = 's53-q3' and assignment_id = 's53-goi'), true, 'câu vừa chấm vào nhật ký');
select is((select count(*) from v2.learning_events where assignment_id = 's53-goi'), 3::bigint, 'chấm tay không ghi trùng');
select lives_ok($$ select v2.qpack_grade_items('00000053-0000-0000-0000-0000000000b1', '{"s53-q3":{"fraction":null}}') $$, 'bỏ điểm đã chấm');
select is((select count(*) from v2.learning_events where object_id = 's53-q3' and assignment_id = 's53-goi'), 0::bigint, 'câu trở lại chờ chấm thì bỏ dòng cũ');
select pg_temp.ai('21');
select is((select count(*) from v2.learning_events where assignment_id = 's53-goi' and verb = 'completed'), 1::bigint, 'phụ huynh thấy con đã làm xong');
select pg_temp.ai('04');
select is((select count(*) from v2.learning_events where assignment_id = 's53-goi'), 0::bigint, 'thầy/cô lớp khác không thấy');
reset role;
insert into v2.onthi_attempts (id, set_id, student_id, deadline_at) select '00000053-0000-0000-0000-0000000000c1', s.id, '00000053-0000-0000-0000-000000000012', now() + interval '10 minutes'
  from v2.onthi_sets s where s.title = 'Vòng thử' limit 1;
select lives_ok($$ select v2.onthi_record_results('00000053-0000-0000-0000-0000000000c1',
  '[{"itemId":"s53-q1","type":"SHORT_ANSWER","answered":true,"correct":true,"earned":10,"points":10,"ms":4000},
    {"itemId":"s53-q2","type":"MCQ","answered":true,"correct":false,"earned":0,"points":10,"ms":3000}]', 10, 20, 1, 1, 0) $$, 'nộp bài ôn thi');
select is((select count(*) from v2.learning_events where user_id = '00000053-0000-0000-0000-000000000012' and result ->> 'source' = 'onthi'), 2::bigint, 'ôn thi: ghi từng câu');
select is((select (result ->> 'score')::numeric from v2.learning_events where user_id = '00000053-0000-0000-0000-000000000012' and object_type = 'onthi'), 0.5, 'ôn thi: điểm cả bài');
select ok(not has_function_privilege('authenticated', 'v2._practice_log(text,uuid,uuid,text,text,jsonb,timestamptz,int,numeric)', 'execute'), 'không tự ghi nhật ký được');

-- 3. nhắc hạn, thông báo
select lives_ok($$ select v2._due_notify() $$, 'chạy nhắc hạn');
select is((select count(*) from v2.notifications where user_id = '00000053-0000-0000-0000-000000000012' and kind = 'hs-han-bai' and link = '/goi-cau-hoi/s53-goi'), 1::bigint, 'nhắc em chưa làm gói');
select is((select count(*) from v2.notifications where user_id = '00000053-0000-0000-0000-000000000011' and kind = 'hs-han-bai' and link = '/goi-cau-hoi/s53-goi'), 0::bigint, 'em đã nộp thì không nhắc');
select is((select count(*) from v2.notifications where kind = 'hs-han-bai' and link = '/bai/s53-bai?giao=s53-gl'), 2::bigint, 'nhắc bài giảng mở đúng lần giao');
select lives_ok($$ select v2._due_notify() $$, 'chạy lại');
select is((select count(*) from v2.notifications where kind = 'hs-han-bai' and link = '/goi-cau-hoi/s53-goi'), 1::bigint, 'chạy lại không nhắc trùng');
select is((select count(*) from v2.notifications where kind = 'hs-bai-moi' and link = '/bai/s53-bai?giao=s53-gl'), 2::bigint, 'thông báo bài mới mở đúng lần giao');

-- 4. bài vẽ, ghi âm trong bài giảng
set local role authenticated;
select pg_temp.ai('11');
select is(v2.lesson_work_save('s53-bai', 's53-ve', '{}', 's53-gl', 'hs/00000053-0000-0000-0000-000000000011/a.png'), null, 'lưu bài vẽ');
select is(v2.lesson_work_save('s53-bai', 's53-ve', '{}', 's53-gl', 'hs/00000053-0000-0000-0000-000000000011/b.png'), 'hs/00000053-0000-0000-0000-000000000011/a.png', 'vẽ lại: trả tệp cũ để xoá');
select is((select count(*) from v2.lesson_works), 1::bigint, 'mỗi câu giữ một bài');
select throws_ok($$ select v2.lesson_work_save('s53-bai', 's53-ve', '{}', null, 'hs/00000053-0000-0000-0000-000000000012/x.png') $$, '42501', null, 'không ghi tệp của bạn khác');
select throws_ok($$ select v2.lesson_work_save('s53-bai', 's53-q1', '{}') $$, 'P0002', null, 'câu không thuộc bài thì từ chối');
select throws_ok($$ insert into v2.lesson_works (user_id, lesson_id, item_id, kind) values ('00000053-0000-0000-0000-000000000011', 's53-bai', 's53-ve', 'DRAW') $$, '42501', null, 'không ghi thẳng vào bảng');
select pg_temp.ai('12');
select is((select count(*) from v2.lesson_works), 0::bigint, 'bạn cùng lớp không thấy');
select pg_temp.ai('02');
select is((select count(*) from v2.lesson_works), 1::bigint, 'thầy/cô của em thấy');
select pg_temp.ai('04');
select is((select count(*) from v2.lesson_works), 0::bigint, 'thầy/cô lớp khác không thấy');
select pg_temp.ai('13');
select v2.lesson_work_save('s53-bai', 's53-ve', '{}', 's53-gl', null);
reset role;
select is((select assignment_id from v2.lesson_works where user_id = '00000053-0000-0000-0000-000000000013'), '', 'không gắn vào lần giao của lớp khác');
select ok(not has_function_privilege('anon', 'v2.lesson_work_save(text,text,jsonb,text,text)', 'execute'), 'khách không gọi được');
select * from finish();
rollback;
