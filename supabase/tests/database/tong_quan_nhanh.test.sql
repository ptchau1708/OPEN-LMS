-- pgTAP: số liệu Tổng quan (migration 20261223000001_v2_tong_quan_nhanh.sql).
--   T1 GV dạy tq-5a …e2-01 · T2 GV dạy tq-5b …e2-02 · S1, S2 HS tq-5a …e3-01, 02 · S3 HS tq-5b …e3-03
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(22);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('000000e1-0000-0000-0000-000000000001', 'tq-admin@test.local', '{"role":"admin"}', '{"role":"admin","name":"Quản trị"}'),
  ('000000e2-0000-0000-0000-000000000001', 'tq-gv1@test.local', '{"role":"teacher"}', '{"role":"teacher","name":"Cô Thu"}'),
  ('000000e2-0000-0000-0000-000000000002', 'tq-gv2@test.local', '{"role":"teacher"}', '{"role":"teacher","name":"Thầy Nam"}'),
  ('000000e3-0000-0000-0000-000000000001', 'tqan@openlms.edu', '{"role":"student"}', '{"role":"student","name":"An"}'),
  ('000000e3-0000-0000-0000-000000000002', 'tqbinh@openlms.edu', '{"role":"student"}', '{"role":"student","name":"Bình"}'),
  ('000000e3-0000-0000-0000-000000000003', 'tqchi@openlms.edu', '{"role":"student"}', '{"role":"student","name":"Chi"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('tq-5a', '5A', 5, '000000e2-0000-0000-0000-000000000001'),
  ('tq-5b', '5B', 5, '000000e2-0000-0000-0000-000000000002');
insert into v2.class_members (class_id, user_id, role) values
  ('tq-5a', '000000e3-0000-0000-0000-000000000001', 'student'),
  ('tq-5a', '000000e3-0000-0000-0000-000000000002', 'student'),
  ('tq-5b', '000000e3-0000-0000-0000-000000000003', 'student');
insert into v2.assignments (id, target_type, target_id, title, class_id, created_by, open_at, due_at) values
  ('tq-g1', 'lesson', 'tq-b1', 'Bài 1', 'tq-5a', '000000e2-0000-0000-0000-000000000001', now() - interval '20 days', now() + interval '20 hours'),
  ('tq-g2', 'lesson', 'tq-b2', 'Bài 2', 'tq-5a', '000000e2-0000-0000-0000-000000000001', now() - interval '1 day', now() + interval '5 days');
insert into v2.learning_events (user_id, verb, object_type, object_id, lesson_id, assignment_id, result, at) values
  ('000000e3-0000-0000-0000-000000000001', 'answered', 'item', 'tq-i1', null, null, '{"correct":true}', now()),
  ('000000e3-0000-0000-0000-000000000001', 'answered', 'item', 'tq-i2', null, null, '{"correct":false}', now()),
  ('000000e3-0000-0000-0000-000000000001', 'started', 'lesson', 'tq-b2', 'tq-b2', null, null, now()),
  -- Bình: học lần cuối 18 ngày trước, khi đó đã xong bài 1 (ngoài khung 14 ngày)
  ('000000e3-0000-0000-0000-000000000002', 'completed', 'lesson', 'tq-b1', 'tq-b1', 'tq-g1', null, now() - interval '18 days'),
  -- Chi ở lớp khác: không được tính vào 5A
  ('000000e3-0000-0000-0000-000000000003', 'answered', 'item', 'tq-i1', null, null, '{"correct":true}', now()),
  ('000000e3-0000-0000-0000-000000000003', 'completed', 'lesson', 'tq-b2', 'tq-b2', null, null, now());
insert into v2.attendance (class_id, date, student_id, status) values
  ('tq-5a', '2026-12-23', '000000e3-0000-0000-0000-000000000001', 'co-mat');
insert into v2.parent_messages (class_id, student_id, sender_id, from_teacher, body) values
  ('tq-5a', '000000e3-0000-0000-0000-000000000001', '000000e2-0000-0000-0000-000000000001', false, 'Chào thầy cô'),
  ('tq-5a', '000000e3-0000-0000-0000-000000000001', '000000e2-0000-0000-0000-000000000001', true, 'Chào anh chị');

create function pg_temp.la(p_uid text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true) $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.la('000000e2-0000-0000-0000-000000000001');
select is(jsonb_array_length(v2.class_activity('tq-5a') -> 'days'), 14, 'đủ 14 ngày');
select is(v2.class_activity('tq-5a') -> 'days' -> 13 ->> 'date', to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), 'ngày cuối là hôm nay (giờ Việt Nam)');
select is((v2.class_activity('tq-5a') -> 'days' -> 13 ->> 'correct')::int, 1, 'hôm nay 1 câu đúng, không tính lớp khác');
select is((v2.class_activity('tq-5a') -> 'days' -> 13 ->> 'wrong')::int, 1, 'hôm nay 1 câu chưa đúng');
select is((v2.class_activity('tq-5a') -> 'days' -> 13 ->> 'other')::int, 1, 'việc khác đếm riêng');
select is((v2.class_activity('tq-5a') -> 'days' -> 13 ->> 'users')::int, 1, 'một em học hôm nay');
select is(v2.class_activity('tq-5a') -> 'week' -> 'userIds', '["000000e3-0000-0000-0000-000000000001"]'::jsonb, 'tuần này chỉ An học');
select is((v2.class_activity('tq-5a') -> 'week' ->> 'correct')::int, 1, 'câu đúng trong tuần');
select ok(v2.class_activity('tq-5a') -> 'lastSeen' ? '000000e3-0000-0000-0000-000000000002', 'lần học cuối có cả khi đã lâu hơn 14 ngày');
select ok(not v2.class_activity('tq-5a') -> 'lastSeen' ? '000000e3-0000-0000-0000-000000000003', 'không lộ học sinh lớp khác');
select is(v2.class_activity('tq-5a') -> 'doneBy' -> 'tq-g1', '["000000e3-0000-0000-0000-000000000002"]'::jsonb, 'bài 1: Bình đã xong');
select is(v2.class_activity('tq-5a') -> 'doneBy' -> 'tq-g2', '[]'::jsonb, 'bài 2: chưa em nào của lớp xong');
select is(jsonb_array_length(v2.class_activity('tq-5a', 500) -> 'days'), 60, 'giới hạn 60 ngày');
select throws_ok($$ select v2.class_activity('tq-5b') $$, '42501', null, 'giáo viên không xem được lớp khác');

select is(jsonb_array_length(v2.today_work(array['tq-5a', 'tq-5b'])), 1, 'lớp không dạy thì bỏ qua');
select is((v2.today_work(array['tq-5a']) -> 0 ->> 'parentUnread')::int, 1, 'tin phụ huynh chưa đọc');
select is((v2.today_work(array['tq-5a']) -> 0 ->> 'dueSoon')::int, 1, 'bài hết hạn trong 48 giờ');
select ok((v2.today_work(array['tq-5a'], '2026-12-23') -> 0 ->> 'attendanceDone')::boolean, 'ngày đã điểm danh');
select ok(not (v2.today_work(array['tq-5a'], '2026-12-22') -> 0 ->> 'attendanceDone')::boolean, 'ngày chưa điểm danh');

select pg_temp.la('000000e1-0000-0000-0000-000000000001');
select is(jsonb_array_length(v2.today_work(array['tq-5a', 'tq-5b'])), 2, 'quản trị xem được mọi lớp');

select pg_temp.la('000000e3-0000-0000-0000-000000000001');
select throws_ok($$ select v2.class_activity('tq-5a') $$, '42501', null, 'học sinh không gọi được');
select is(v2.today_work(array['tq-5a']), '[]'::jsonb, 'học sinh không nhận số đếm nào');

select * from finish();
rollback;
