-- pgTAP: SQL 54 — thầy/cô biết ngay em nào vừa nộp hộp, vừa làm xong bài giao; số bài mới của từng hộp, từng bài.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(60);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000054-0000-0000-0000-000000000001', 'bm-gv@test.local', '{"role":"teacher","name":"Cô Chủ Nhiệm"}'),
  ('00000054-0000-0000-0000-000000000002', 'bm-ta@test.local', '{"role":"teacher","name":"Thầy Tiếng Anh"}'),
  ('00000054-0000-0000-0000-000000000003', 'bm-lk@test.local', '{"role":"teacher","name":"Cô Lớp Khác"}'),
  ('00000054-0000-0000-0000-000000000009', 'bm-qt@test.local', '{"role":"teacher","name":"Quản trị"}'),
  ('00000054-0000-0000-0000-000000000011', 'bm-h1@test.local', '{"role":"student","name":"Em Một"}'),
  ('00000054-0000-0000-0000-000000000012', 'bm-h2@test.local', '{"role":"student","name":"Em Hai"}'),
  ('00000054-0000-0000-0000-000000000013', 'bm-h3@test.local', '{"role":"student","name":"Em Lớp Khác"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000054-0000-0000-0000-000000000001', 'teacher', 'Cô Chủ Nhiệm', 'bm.gv', null),
  ('00000054-0000-0000-0000-000000000002', 'teacher', 'Thầy Tiếng Anh', 'bm.ta', null),
  ('00000054-0000-0000-0000-000000000003', 'teacher', 'Cô Lớp Khác', 'bm.lk', null),
  ('00000054-0000-0000-0000-000000000009', 'admin', 'Quản trị', 'bm.qt', null),
  ('00000054-0000-0000-0000-000000000011', 'student', 'Em Một', 'bm.h1', 5),
  ('00000054-0000-0000-0000-000000000012', 'student', 'Em Hai', 'bm.h2', 5),
  ('00000054-0000-0000-0000-000000000013', 'student', 'Em Lớp Khác', 'bm.h3', 5)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.classes (id, name, grade, teacher_id) values
  ('bm-a', 'BMA', 5, '00000054-0000-0000-0000-000000000001'), ('bm-b', 'BMB', 5, '00000054-0000-0000-0000-000000000003');
insert into v2.class_members (class_id, user_id, role) values
  ('bm-a', '00000054-0000-0000-0000-000000000002', 'teacher'),
  ('bm-a', '00000054-0000-0000-0000-000000000011', 'student'), ('bm-a', '00000054-0000-0000-0000-000000000012', 'student'),
  ('bm-b', '00000054-0000-0000-0000-000000000013', 'student');
update v2.profiles set class_id = 'bm-a' where id in ('00000054-0000-0000-0000-000000000011', '00000054-0000-0000-0000-000000000012');
update v2.profiles set class_id = 'bm-b' where id = '00000054-0000-0000-0000-000000000013';

create function pg_temp.ai(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000054-0000-0000-0000-0000000000' || p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.u(p text) returns uuid language sql immutable as $$ select ('00000054-0000-0000-0000-0000000000' || p)::uuid $$;
-- Số bài mới của một hộp / bài mà người này đang thấy; 0 = không có dòng nào.
create function pg_temp.moi(p_who text, p_ref text) returns int language plpgsql security definer as $$
declare v_old text := current_setting('request.jwt.claims', true); n int;
begin
  perform pg_temp.ai(p_who);
  select coalesce(sum((x ->> 'n')::int), 0) into n from jsonb_array_elements(v2.notify_list() -> 'news') x where x ->> 'ref' = p_ref;
  perform set_config('request.jwt.claims', coalesce(v_old, ''), true);
  return n;
end $$;
create function pg_temp.tin(p_who text) returns text language sql security definer as $$
  select n.title from v2.notifications n where n.user_id = pg_temp.u(p_who) order by n.id desc limit 1 $$;
create temporary table bm (k text primary key, v text) on commit drop;
grant all on bm to authenticated, service_role;
create function pg_temp.g(p text) returns text language sql as $$ select v from bm where k = p $$;
create function pg_temp.nop(p_who text, p_box text, p_key text) returns void language plpgsql as $$
begin
  perform pg_temp.ai(p_who);
  insert into bm select p_key, v2.drop_begin(pg_temp.g(p_box)::uuid, '[{"kind":"anh","mime":"image/jpeg","size":3000,"name":"a.jpg"}]') ->> 'itemId';
  perform v2.drop_finish(pg_temp.g(p_key)::uuid, (select jsonb_agg(jsonb_build_object('id', f.id)) from v2.drop_files f where f.item_id = pg_temp.g(p_key)::uuid));
end $$;
insert into v2.drive_link (email, refresh_token) values ('kho-bm@test.local', 'v1.a.b');

-- ===================== 1. Hộp nộp bài =====================
select pg_temp.ai('01');
insert into bm select 'hop', v2.drop_box_save('{"classId":"bm-a","title":"Tập làm văn"}') ->> 'id';
select lives_ok(format('select v2.drop_box_open(%L)', pg_temp.g('hop')), 'mở hộp');
select is(v2.drop_boxes_list('bm-a') -> 'boxes' -> 0 -> 'who', '[]'::jsonb, 'chưa ai nộp: danh sách rỗng');
select is(v2.notify_list() -> 'news', '[]'::jsonb, 'chưa có gì mới');
select pg_temp.ai('11');
insert into bm select 'do', v2.drop_begin(pg_temp.g('hop')::uuid, '[{"kind":"anh","mime":"image/jpeg","size":3000}]') ->> 'itemId';
select is(pg_temp.moi('01', pg_temp.g('hop')), 0, 'đang gửi dở thì chưa báo');
select pg_temp.nop('11', 'hop', 'n1');
select is(pg_temp.moi('01', pg_temp.g('hop')), 1, 'em nộp xong: người mở hộp thấy 1 bài mới');
select is(pg_temp.tin('01'), '1 bài mới trong hộp: Tập làm văn', 'chuông nói rõ hộp nào');
select is((select link from v2.notifications where user_id = pg_temp.u('01')), '/nop-bai/' || pg_temp.g('hop'), 'bấm vào mở đúng hộp');
select is((select count(*) from v2.notifications where user_id in (pg_temp.u('02'), pg_temp.u('03'), pg_temp.u('09'))), 0::bigint, 'thầy cô khác không bị báo');
select pg_temp.nop('12', 'hop', 'n2');
select pg_temp.nop('11', 'hop', 'n3');
select is(pg_temp.moi('01', pg_temp.g('hop')), 3, 'cộng dồn: 3 bài mới');
select is((select count(*) from v2.notifications where user_id = pg_temp.u('01')), 1::bigint, 'vẫn chỉ một thông báo, không làm đầy chuông');
select is(pg_temp.tin('01'), '3 bài mới trong hộp: Tập làm văn', 'thông báo gộp đúng số');
select pg_temp.ai('01');
select is((select x ->> 'classId' from jsonb_array_elements(v2.notify_list() -> 'news') x), 'bm-a', 'biết của lớp nào');
select is(jsonb_array_length(v2.drop_boxes_list('bm-a') -> 'boxes' -> 0 -> 'who'), 2, 'thẻ hộp: mỗi em một dòng dù nộp hai lần');
select is((select string_agg(x ->> 'name', ',' order by x ->> 'name') from jsonb_array_elements(v2.drop_boxes_list('bm-a') -> 'boxes' -> 0 -> 'who') x), 'Em Hai,Em Một', 'có tên em đã nộp');
select ok((select bool_and(x ? 'at' and x ? 'roundId') from jsonb_array_elements(v2.drop_box_get(pg_temp.g('hop')::uuid) -> 'who') x), 'có giờ nộp và đợt');
select lives_ok(format('select v2.drop_items_delete(array[%L]::uuid[])', pg_temp.g('n3')), 'xoá một bài');
select is(pg_temp.moi('01', pg_temp.g('hop')), 2, 'bài bị xoá thì không đếm nữa');
select lives_ok(format($$select v2.drop_box_save('{"id":"%s","title":"Tập làm văn","archived":true}')$$, pg_temp.g('hop')), 'cất hộp');
select is(pg_temp.moi('01', pg_temp.g('hop')), 0, 'hộp đã cất thì thôi báo số');
select lives_ok(format($$select v2.drop_box_save('{"id":"%s","title":"Tập làm văn","archived":false}')$$, pg_temp.g('hop')), 'lấy lại hộp');
select is(v2.notify_read(array(select (jsonb_array_elements_text(x -> 'ids'))::bigint from jsonb_array_elements(v2.notify_list() -> 'news') x)), 1, 'đánh dấu đã xem');
select is(pg_temp.moi('01', pg_temp.g('hop')), 0, 'xem rồi thì hết số');
select lives_ok(format('select v2.drop_box_open(%L)', pg_temp.g('hop')), 'mở đợt hai');
select pg_temp.nop('12', 'hop', 'n4');
select is(pg_temp.moi('01', pg_temp.g('hop')) > 0, true, 'nộp tiếp thì báo lại');
select pg_temp.ai('01');
select is((select x ->> 'roundId' from jsonb_array_elements(v2.drop_box_get(pg_temp.g('hop')::uuid) -> 'who') x where x ->> 'name' = 'Em Hai'),
  (select id::text from v2.drop_rounds where box_id = pg_temp.g('hop')::uuid and no = 2), 'nộp lại ở đợt sau: tính cho đợt mới nhất');
select pg_temp.ai('11');
select is(v2.notify_list() -> 'news', '[]'::jsonb, 'học sinh không có phần này');
-- Quản trị mở hộp hộ: báo cả thầy cô của lớp lẫn quản trị.
select pg_temp.ai('09');
insert into bm select 'hop2', v2.drop_box_save('{"classId":"bm-a","title":"Hộp của trường"}') ->> 'id';
select lives_ok(format('select v2.drop_box_open(%L)', pg_temp.g('hop2')), 'quản trị mở hộp');
select pg_temp.nop('11', 'hop2', 'm1');
select is(array[pg_temp.moi('01', pg_temp.g('hop2')), pg_temp.moi('02', pg_temp.g('hop2')), pg_temp.moi('03', pg_temp.g('hop2')), pg_temp.moi('09', pg_temp.g('hop2'))], '{1,1,0,1}', 'báo thầy cô của lớp và người mở, không báo lớp khác');
update v2.drop_rounds set opens_at = now() - interval '20 days', closes_at = now() - interval '9 days' where box_id = pg_temp.g('hop2')::uuid;
select pg_temp.ai('01');
select ok(not exists (select 1 from jsonb_array_elements(v2.drop_boxes_list('bm-a') -> 'boxes') b where b ->> 'id' = pg_temp.g('hop2') and b ? 'who'), 'hộp đóng đã lâu: danh sách không kèm tên');
select is(jsonb_array_length(v2.drop_box_get(pg_temp.g('hop2')::uuid) -> 'who'), 1, 'hỏi riêng hộp đó thì có tên');

-- ===================== 2. Bài giao =====================
select set_config('request.jwt.claims', '', true);
insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('bm-q1', 'MCQ', 5, 'toan', '{"text":"Một"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}'),
  ('bm-q2', 'MCQ', 5, 'toan', '{"text":"Hai"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}');
insert into v2.item_keys (item_id, key) values ('bm-q1', '{"correct":"a"}'), ('bm-q2', '{"correct":"a"}');
insert into v2.lessons (id, title, grade, subject, status, owner_id) values ('bm-bai', 'Phân số', 5, 'toan', 'published', pg_temp.u('01'));
insert into v2.lesson_slides (lesson_id, id, position, layout, data) values ('bm-bai', 's1', 0, 'activity', '{"itemId":"bm-q1"}'), ('bm-bai', 's2', 1, 'activity', '{"itemId":"bm-q2"}');
insert into v2.qpacks (id, title, subject, grade, topics, item_ids, created_by) values ('00000054-0000-0000-0000-0000000000a1', 'Gói', 'toan', 5, '{}', '{bm-q1,bm-q2}', pg_temp.u('01'));
insert into v2.assignments (id, target_type, target_id, title, class_id, student_ids, open_at, due_at, created_by) values
  ('bm-gl', 'lesson', 'bm-bai', 'Phân số', 'bm-a', '{}', now() - interval '1 day', now() + interval '1 day', pg_temp.u('01')),
  ('bm-goi', 'qpack', '00000054-0000-0000-0000-0000000000a1', 'Gói tuần 1', 'bm-a', '{}', now() - interval '1 day', now() + interval '1 day', pg_temp.u('02')),
  ('bm-h5', 'package', 'goi-h5', 'Trò chơi', 'bm-a', array[pg_temp.u('11')::text], now() - interval '1 day', null, null);

-- Bài giảng: đủ mọi câu mới tính là xong (giống báo cáo).
create function pg_temp.tra_loi(p_who text, p_item text, p_asg text, p_at timestamptz default now()) returns void language sql as $$
  insert into v2.learning_events (user_id, verb, object_type, object_id, lesson_id, assignment_id, result, at) values (pg_temp.u(p_who), 'answered', 'item', p_item, 'bm-bai', p_asg, '{"graded":true,"correct":true,"score":1}', p_at) $$;
select pg_temp.tra_loi('11', 'bm-q1', 'bm-gl');
select pg_temp.tra_loi('11', 'bm-q1', 'bm-gl');
select is(pg_temp.moi('01', 'bm-gl'), 0, 'mới trả lời một câu: chưa báo');
select pg_temp.tra_loi('11', 'bm-q2', 'bm-gl');
select is(pg_temp.moi('01', 'bm-gl'), 1, 'trả lời đủ câu: báo một em xong');
select is(pg_temp.tin('01'), '1 em làm xong: Phân số', 'chuông nói rõ bài nào');
select pg_temp.tra_loi('11', 'bm-q2', 'bm-gl');
select is(pg_temp.moi('01', 'bm-gl'), 1, 'em làm lại câu cũ: không báo thêm');
select pg_temp.tra_loi('13', 'bm-q1', 'bm-gl');
select pg_temp.tra_loi('13', 'bm-q2', 'bm-gl');
select is(pg_temp.moi('01', 'bm-gl'), 1, 'em lớp khác không làm tăng số');
select is(pg_temp.moi('02', 'bm-gl'), 0, 'giáo viên khác của lớp không bị báo bài mình không giao');
-- Hai câu cuối lên cùng lúc, lần nào cũng thiếu câu của lần kia: báo lúc em học xong bài.
alter table v2.learning_events disable trigger learning_events_tell;
select pg_temp.tra_loi('12', 'bm-q1', 'bm-gl');
select pg_temp.tra_loi('12', 'bm-q2', 'bm-gl');
alter table v2.learning_events enable trigger learning_events_tell;
select is(pg_temp.moi('01', 'bm-gl'), 1, 'chưa bắt được lúc trả lời');
select pg_temp.ai('12');
select lives_ok($$select v2.complete_lesson('bm-bai')$$, 'em bấm xong bài');
select is(pg_temp.moi('01', 'bm-gl'), 2, 'lúc xong bài thì báo bù');
select is((select body from v2.notifications where user_id = pg_temp.u('01') order by id desc limit 1), 'Em Hai vừa làm xong.', 'nói tên em làm xong sau cùng');

-- Giao lại bài cũ: xong là xong, không nhắc hạn nữa.
update v2.lesson_progress set completed_at = null, updated_at = now() - interval '3 days' where user_id = pg_temp.u('12');
select lives_ok($$select v2.complete_lesson('bm-bai')$$, 'học lại bài đã được thưởng sao');
select ok((select completed_at is not null from v2.lesson_progress where user_id = pg_temp.u('12') and lesson_id = 'bm-bai'), 'học lại vẫn ghi giờ xong');
select is((select count(*) from v2.learning_events where user_id = pg_temp.u('12') and verb = 'completed' and object_id = 'bm-bai'), 1::bigint, 'không cộng thêm lần hoàn thành');

-- Gói câu hỏi: báo người giao (thầy tiếng Anh), không báo chủ nhiệm. Làm lại thì thôi.
insert into v2.qpack_attempts (id, assignment_id, pack_id, student_id, attempt_no, item_ids) values
  ('00000054-0000-0000-0000-0000000000b1', 'bm-goi', '00000054-0000-0000-0000-0000000000a1', pg_temp.u('11'), 1, '{bm-q1,bm-q2}'),
  ('00000054-0000-0000-0000-0000000000b2', 'bm-goi', '00000054-0000-0000-0000-0000000000a1', pg_temp.u('12'), 1, '{bm-q1,bm-q2}');
create function pg_temp.nop_goi(p text) returns void language sql as $$
  update v2.qpack_attempts set status = 'submitted', submitted_at = now(), score = 10, results = '[{"itemId":"bm-q1","answered":true,"correct":true,"earned":5,"points":5},{"itemId":"bm-q2","answered":true,"correct":true,"earned":5,"points":5}]' where id = ('00000054-0000-0000-0000-0000000000' || p)::uuid $$;
select pg_temp.nop_goi('b1');
select is(array[pg_temp.moi('01', 'bm-goi'), pg_temp.moi('02', 'bm-goi')], '{0,1}', 'gói câu hỏi: báo đúng người giao');
update v2.qpack_attempts set results = '[]' where id = '00000054-0000-0000-0000-0000000000b1';
insert into v2.qpack_attempts (id, assignment_id, pack_id, student_id, attempt_no, item_ids) values
  ('00000054-0000-0000-0000-0000000000b3', 'bm-goi', '00000054-0000-0000-0000-0000000000a1', pg_temp.u('11'), 2, '{bm-q1,bm-q2}');
select pg_temp.nop_goi('b3');
select is(pg_temp.moi('02', 'bm-goi'), 1, 'chấm lại, làm lần hai: không báo thêm');
select pg_temp.nop_goi('b2');
select is(pg_temp.moi('02', 'bm-goi'), 2, 'em thứ hai xong: 2 em');

-- Gói HTML5: em tự báo xong nên phải đúng em, đúng gói.
set local role authenticated;
select pg_temp.ai('12');
select lives_ok($$select v2.record_event('{"verb":"completed","objectType":"package","objectId":"goi-h5","assignmentId":"bm-h5"}')$$, 'em không được giao gửi "đã xong"');
select pg_temp.ai('11');
select lives_ok($$select v2.record_event('{"verb":"completed","objectType":"package","objectId":"goi-khac","assignmentId":"bm-h5"}')$$, 'gói khác');
select is(pg_temp.moi('01', 'bm-h5'), 0, 'không đúng em, không đúng gói thì không báo');
select lives_ok($$select v2.record_event('{"verb":"completed","objectType":"package","objectId":"goi-h5","assignmentId":"bm-h5"}')$$, 'đúng em, đúng gói');
reset role;
select is(array[pg_temp.moi('01', 'bm-h5'), pg_temp.moi('02', 'bm-h5')], '{1,1}', 'không rõ người giao thì báo mọi thầy cô của lớp');

-- Đề kiểm tra: mỗi lần nộp báo một lần.
insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, max_attempts, status, paper, created_by) values
  ('bm-de', 'Giữa kì', 'toan', 5, 'bm-a', now() - interval '1 hour', now() + interval '1 hour', 2, 'published', '{"A":[],"B":[]}', pg_temp.u('01'));
insert into v2.exam_attempts (exam_id, student_id, attempt_no, seed, deadline_at) values ('bm-de', pg_temp.u('11'), 1, 1, now() + interval '1 hour'), ('bm-de', pg_temp.u('11'), 2, 2, now() + interval '1 hour');
update v2.exam_attempts set status = 'submitted', submitted_at = now() where exam_id = 'bm-de' and attempt_no = 1;
select is(pg_temp.tin('01'), '1 em nộp bài kiểm tra: Giữa kì', 'đề kiểm tra: báo khi em nộp');
update v2.exam_attempts set score = 5 where exam_id = 'bm-de' and attempt_no = 1;
select is(pg_temp.moi('01', 'bm-de'), 1, 'chấm điểm sau đó không báo thêm');
update v2.exam_attempts set status = 'submitted', submitted_at = now() where exam_id = 'bm-de' and attempt_no = 2;
select is(pg_temp.moi('01', 'bm-de'), 2, 'làm lần hai thì báo tiếp');

-- Ôn thi hai vòng: xong cả hai vòng mới báo.
insert into v2.onthi_sets (id, style, title, grade, subject, item_ids, minutes, points, pass_score, created_by) values
  ('00000054-0000-0000-0000-0000000000c1', 'tn', 'Vòng 1', 5, 'toan', '{bm-q1}', 5, 10, 10, pg_temp.u('01')), ('00000054-0000-0000-0000-0000000000c2', 'tn', 'Vòng 2', 5, 'toan', '{bm-q2}', 5, 10, 10, pg_temp.u('01'));
insert into v2.onthi_assignments (id, title, style, grade, set_ids, targets, created_by) values
  ('00000054-0000-0000-0000-0000000000d1', 'Ôn Trạng Nguyên', 'tn', 5, '{00000054-0000-0000-0000-0000000000c1,00000054-0000-0000-0000-0000000000c2}', '[{"classId":"bm-a","studentIds":[]}]', pg_temp.u('01'));
insert into v2.onthi_attempts (set_id, student_id, assignment_id, status, submitted_at, score, max_score, results, deadline_at)
  values ('00000054-0000-0000-0000-0000000000c1', pg_temp.u('11'), '00000054-0000-0000-0000-0000000000d1', 'submitted', now(), 10, 10, '[]', now());
select is(pg_temp.moi('01', '00000054-0000-0000-0000-0000000000d1'), 0, 'ôn thi: xong vòng 1 chưa báo');
insert into v2.onthi_attempts (set_id, student_id, assignment_id, status, submitted_at, score, max_score, results, deadline_at)
  values ('00000054-0000-0000-0000-0000000000c2', pg_temp.u('11'), '00000054-0000-0000-0000-0000000000d1', 'submitted', now(), 10, 10, '[]', now());
select is(pg_temp.moi('01', '00000054-0000-0000-0000-0000000000d1'), 1, 'xong mọi vòng thì báo');

-- Rút bài, dữ liệu cũ nạp bù, gọi thẳng.
update v2.assignments set withdrawn = jsonb_build_object('at', now()) where id = 'bm-gl';
select is(pg_temp.moi('01', 'bm-gl'), 0, 'bài đã rút: hết số');
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, created_by) values ('bm-cu', 'lesson', 'bm-bai', 'Bài cũ', 'bm-a', now() - interval '30 days', pg_temp.u('01'));
select pg_temp.tra_loi('11', 'bm-q1', 'bm-cu', now() - interval '20 days');
select pg_temp.tra_loi('11', 'bm-q2', 'bm-cu', now() - interval '20 days');
select is(pg_temp.moi('01', 'bm-cu'), 0, 'nạp bù dữ liệu cũ không làm nổ thông báo');
set local role authenticated;
select pg_temp.ai('01');
select throws_ok($$select v2_private.notify_news('00000054-0000-0000-0000-000000000002')$$, '42501', null, 'không xem được số của người khác');
select throws_ok($$select v2_private.tell_done('lesson', 'x', 'Giả', 'bm-a', null, '00000054-0000-0000-0000-000000000011', '/')$$, '42501', null, 'không tự tạo thông báo giả được');

select * from finish();
rollback;
