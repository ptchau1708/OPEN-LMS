-- pgTAP: SQL 27 — Giao bài ôn thi: giao cả lớp / từng em; vòng ôn liên tục (đạt vòng trước mới mở vòng sau);
-- giới hạn lượt + cho làm thêm; quá hạn khóa / chưa mở; báo HS và phụ huynh; ai xem được gì.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000b601..01 · T2 GV 5B ..02 · S1, S4 HS 5A 0000b602..01/04 · S2 HS 5B ..02 · P1 phụ huynh S1 0000b603..01
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(37);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000b601-0000-0000-0000-000000000001', 'og-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000b601-0000-0000-0000-000000000002', 'og-gv2@test.local', '{"role":"teacher","name":"Cô Mai"}'),
  ('0000b602-0000-0000-0000-000000000001', 'ogkhang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000b602-0000-0000-0000-000000000002', 'ogngan@openlms.edu', '{"role":"student","name":"Ngân"}'),
  ('0000b602-0000-0000-0000-000000000004', 'ogtrang@openlms.edu', '{"role":"student","name":"Trang"}'),
  ('0000b603-0000-0000-0000-000000000001', 'og-ph1@test.local', '{"role":"parent","name":"Mẹ Khang"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('og-5a', '5A', 5, '0000b601-0000-0000-0000-000000000001'),
  ('og-5b', '5B', 5, '0000b601-0000-0000-0000-000000000002'),
  ('og-4a', '4A', 4, '0000b601-0000-0000-0000-000000000001');
update v2.profiles set grade = 5, class_id = 'og-5a' where id in ('0000b602-0000-0000-0000-000000000001', '0000b602-0000-0000-0000-000000000004');
update v2.profiles set grade = 5, class_id = 'og-5b' where id = '0000b602-0000-0000-0000-000000000002';
insert into v2.guardian_links (parent_id, student_id) values ('0000b603-0000-0000-0000-000000000001', '0000b602-0000-0000-0000-000000000001');
insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('og-q1', 'MCQ', 5, 'tieng-viet', '{"text":"Câu 1"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}'),
  ('og-q2', 'MCQ', 5, 'tieng-viet', '{"text":"Câu 2"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}'),
  ('og-q4', 'MCQ', 4, 'tieng-viet', '{"text":"Lớp 4"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}');
insert into v2.item_keys (item_id, key) values ('og-q1', '{"correct":"a"}'), ('og-q2', '{"correct":"b"}'), ('og-q4', '{"correct":"a"}');

create temporary table og (k text, j jsonb) on commit drop;
grant all on og to authenticated, service_role;

-- ===================== GV T1: bài luyện + bài giao =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b601-0000-0000-0000-000000000001","role":"authenticated"}', true);
-- Vòng 1, 2 lưu nháp (chỉ dùng để giao) — HS không thấy ở danh sách tự luyện.
insert into og select 'b1', v2.onthi_set_save('{"style":"tn","title":"Vòng 1","grade":5,"subject":"tieng-viet","itemIds":["og-q1","og-q2"],"minutes":5,"points":10,"passScore":20,"status":"draft"}');
insert into og select 'b2', v2.onthi_set_save('{"style":"tn","title":"Vòng 2","grade":5,"subject":"tieng-viet","itemIds":["og-q2"],"minutes":5,"points":10,"passScore":10,"status":"draft"}');
insert into og select 'b4', v2.onthi_set_save('{"style":"tn","title":"Lớp 4","grade":4,"subject":"tieng-viet","itemIds":["og-q4"],"minutes":5,"points":10,"passScore":10}');
insert into og select 'a1', v2.onthi_assign_save(jsonb_build_object('title', 'Ôn thi Tuần 1', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b1'), (select j ->> 'id' from og where k = 'b2')),
  'targets', '[{"classId":"og-5a","studentIds":[]}]'::jsonb, 'maxAttempts', 1, 'unlock', 'pass', 'notifyParents', true,
  'dueAt', now() + interval '3 days'));
select is((select (j ->> 'students')::int from og where k = 'a1'), 2, 'giao cả lớp 5A: 2 em');
insert into og select 'a2', v2.onthi_assign_save(jsonb_build_object('title', 'Riêng Trang', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b1')),
  'targets', '[{"classId":"og-5a","studentIds":["0000b602-0000-0000-0000-000000000004"]}]'::jsonb, 'unlock', 'submit'));
select is((select (j ->> 'students')::int from og where k = 'a2'), 1, 'giao riêng một em');
select throws_ok(format($$ select v2.onthi_assign_save(%L::jsonb) $$, jsonb_build_object('title', 'Lớp người khác', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b1')), 'targets', '[{"classId":"og-5b","studentIds":[]}]'::jsonb)),
  '42501', null, 'không giao cho lớp mình không dạy');
select throws_ok(format($$ select v2.onthi_assign_save(%L::jsonb) $$, jsonb_build_object('title', 'Lẫn khối', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b4')), 'targets', '[{"classId":"og-5a","studentIds":[]}]'::jsonb)),
  '22023', null, 'vòng phải cùng khối với bài giao');
select throws_ok(format($$ select v2.onthi_assign_save(%L::jsonb) $$, jsonb_build_object('title', 'Em lớp khác', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b1')),
  'targets', '[{"classId":"og-5a","studentIds":["0000b602-0000-0000-0000-000000000002"]}]'::jsonb)),
  '22023', null, 'học sinh phải thuộc lớp được chọn');
select throws_ok(format($$ select v2.onthi_assign_save(%L::jsonb) $$, jsonb_build_object('title', 'Hạn ngược', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b1')), 'targets', '[{"classId":"og-5a","studentIds":[]}]'::jsonb,
  'openAt', now(), 'dueAt', now() - interval '1 hour')),
  '22023', null, 'hạn nộp phải sau thời điểm mở');
select throws_ok(format($$ select v2.onthi_set_delete(%L) $$, (select j ->> 'id' from og where k = 'b1')), 'P0001', null, 'không xoá bài luyện đang là một vòng');
select is(jsonb_array_length(v2.onthi_assign_list('tn', 5)), 2, 'GV thấy 2 bài đã giao');
select throws_ok($$ select count(*) from v2.onthi_assignments $$, '42501', null, 'không ai đọc thẳng bảng bài giao');
reset role;

-- ===================== thông báo khi giao =====================
select is((select count(*)::int from v2.notifications where user_id = '0000b602-0000-0000-0000-000000000001' and kind = 'hs-bai-moi' and title like 'Bài ôn thi mới%'),
  1, 'HS 5A nhận thông báo bài ôn thi mới');
select is((select count(*)::int from v2.notifications where user_id = '0000b602-0000-0000-0000-000000000004' and kind = 'hs-bai-moi'),
  2, 'em được giao riêng nhận thêm thông báo');
select is((select count(*)::int from v2.notifications where user_id = '0000b603-0000-0000-0000-000000000001' and kind = 'ph-on-thi'),
  1, 'phụ huynh nhận thông báo con có bài ôn thi');

-- ===================== HS S1: vòng ôn liên tục =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b602-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(jsonb_array_length(v2.onthi_my_assignments()), 1, 'S1 thấy 1 bài được giao (không thấy bài giao riêng bạn khác)');
select is(jsonb_array_length(v2.onthi_my_cards('tn')), 0, 'bài lưu nháp không hiện ở danh sách tự luyện');
select is((v2.onthi_my_assignments() -> 0 -> 'rounds' -> 1 ->> 'open')::boolean, false, 'vòng 2 khóa khi chưa xong vòng 1');
select throws_like(format($$ select v2.onthi_start(%L, %L) $$, (select j ->> 'id' from og where k = 'b2'), (select j ->> 'id' from og where k = 'a1')),
  '%vòng 1%', 'mở vòng 2 → nhắc hoàn thành vòng 1');
select throws_ok(format($$ select v2.onthi_start(%L, %L) $$, (select j ->> 'id' from og where k = 'b1'), (select j ->> 'id' from og where k = 'a2')),
  'P0002', null, 'không làm bài giao riêng của bạn khác');
insert into og select 's1a', v2.onthi_start((select (j ->> 'id')::uuid from og where k = 'b1'), (select (j ->> 'id')::uuid from og where k = 'a1'));
select is((select j ->> 'assignmentId' from og where k = 's1a'), (select j ->> 'id' from og where k = 'a1'), 'lần làm gắn với bài giao');
reset role;

-- Nộp vòng 1 lần 1: 10/20 → chưa đạt.
set local role service_role;
select is((v2.onthi_record_results((select (j ->> 'attemptId')::uuid from og where k = 's1a'), '[]', 10, 20, 1, 1, 0, false) ->> 'assignmentId'),
  (select j ->> 'id' from og where k = 'a1'), 'kết quả có assignmentId');
reset role;
select is((select count(*)::int from v2.notifications where user_id = '0000b603-0000-0000-0000-000000000001' and kind = 'ph-on-thi' and title like 'Khang đã làm vòng 1%'),
  1, 'phụ huynh nhận kết quả vòng 1');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b602-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.onthi_my_assignments() -> 0 -> 'rounds' -> 0 ->> 'attemptsLeft')::int, 0, 'hết lượt vòng 1 (giới hạn 1 lần)');
select throws_like(format($$ select v2.onthi_start(%L, %L) $$, (select j ->> 'id' from og where k = 'b1'), (select j ->> 'id' from og where k = 'a1')),
  '%hết lượt%', 'hết lượt thì không mở lại được');
select throws_ok(format($$ select v2.onthi_assign_attempts(%L, %L) $$, (select j ->> 'id' from og where k = 'a1'), '0000b602-0000-0000-0000-000000000004'),
  '42501', null, 'HS không xem bài làm của bạn');
reset role;

-- ===================== GV: cho làm thêm, xem bài =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b601-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.onthi_assign_grant((select (j ->> 'id')::uuid from og where k = 'a1'), '0000b602-0000-0000-0000-000000000001', 1) -> 'rounds' -> 0 ->> 'attemptsLeft')::int,
  1, 'GV cho làm thêm 1 lượt');
select is(jsonb_array_length(v2.onthi_assign_attempts((select (j ->> 'id')::uuid from og where k = 'a1'), '0000b602-0000-0000-0000-000000000001')), 1,
  'GV xem các lần nộp của em');
select is((select count(*)::int from jsonb_array_elements(v2.onthi_assign_report((select (j ->> 'id')::uuid from og where k = 'a1')) -> 'students')), 2,
  'báo cáo bài giao: 2 em');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b601-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$ select v2.onthi_assign_report(%L) $$, (select j ->> 'id' from og where k = 'a1')), 'P0002', null, 'GV lớp khác không xem bài giao');
select throws_ok(format($$ select v2.onthi_assign_delete(%L) $$, (select j ->> 'id' from og where k = 'a1')), '42501', null, 'GV khác không xoá bài giao');
reset role;

-- S1 làm lại vòng 1 và đạt → mở vòng 2.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b602-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into og select 's1b', v2.onthi_start((select (j ->> 'id')::uuid from og where k = 'b1'), (select (j ->> 'id')::uuid from og where k = 'a1'));
reset role;
set local role service_role;
select lives_ok($$ select v2.onthi_record_results((select (j ->> 'attemptId')::uuid from og where k = 's1b'), '[]', 20, 20, 2, 0, 0, false) $$, 'nộp lần 2: 20/20');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b602-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.onthi_my_assignments() -> 0 -> 'rounds' -> 1 ->> 'open')::boolean, true, 'đạt vòng 1 → mở vòng 2');
select is((v2.onthi_my_assignments() -> 0 ->> 'done')::int, 1, 'xong 1/2 vòng');
reset role;

-- ===================== chưa mở / quá hạn khóa =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b601-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into og select 'a3', v2.onthi_assign_save(jsonb_build_object('title', 'Sắp mở', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b1')), 'targets', '[{"classId":"og-5a","studentIds":[]}]'::jsonb,
  'openAt', now() + interval '1 day'));
insert into og select 'a4', v2.onthi_assign_save(jsonb_build_object('title', 'Đã khóa', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from og where k = 'b2')), 'targets', '[{"classId":"og-5a","studentIds":[]}]'::jsonb,
  'openAt', now() - interval '2 days', 'dueAt', now() - interval '1 day', 'latePolicy', 'lock'));
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b602-0000-0000-0000-000000000004","role":"authenticated"}', true);
select is((select x ->> 'state' from jsonb_array_elements(v2.onthi_my_assignments()) x where x -> 'assignment' ->> 'title' = 'Sắp mở'), 'upcoming', 'bài chưa tới giờ mở: sắp mở');
select throws_like(format($$ select v2.onthi_start(%L, %L) $$, (select j ->> 'id' from og where k = 'b1'), (select j ->> 'id' from og where k = 'a3')),
  '%chưa mở%', 'chưa tới giờ thì không làm được');
select is((select x ->> 'state' from jsonb_array_elements(v2.onthi_my_assignments()) x where x -> 'assignment' ->> 'title' = 'Đã khóa'), 'closed', 'quá hạn + khóa: đã đóng');
select throws_like(format($$ select v2.onthi_start(%L, %L) $$, (select j ->> 'id' from og where k = 'b2'), (select j ->> 'id' from og where k = 'a4')),
  '%hết hạn%', 'quá hạn thì không làm được');
reset role;

-- ===================== xoá bài giao: bài làm vẫn giữ =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b601-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok(format($$ select v2.onthi_assign_delete(%L) $$, (select j ->> 'id' from og where k = 'a1')), 'người giao xoá được bài giao');
reset role;
select is((select count(*)::int from v2.onthi_attempts where student_id = '0000b602-0000-0000-0000-000000000001' and assignment_id is null and status = 'submitted'),
  2, 'xoá bài giao → bài làm vẫn còn, bỏ gắn');

select * from finish();
rollback;
