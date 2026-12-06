-- pgTAP: SQL 32 — Giao bài ôn thi: gia hạn riêng từng em, nhắc nhở các em chưa xong, nhắc hạn tự động lúc 19:00.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000b701..01 · T2 GV 5B ..02 · S1, S4 HS 5A 0000b702..01/04 · S2 HS 5B ..02 · P1 phụ huynh S1 0000b703..01
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(23);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000b701-0000-0000-0000-000000000001', 'on-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000b701-0000-0000-0000-000000000002', 'on-gv2@test.local', '{"role":"teacher","name":"Cô Mai"}'),
  ('0000b702-0000-0000-0000-000000000001', 'onkhang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000b702-0000-0000-0000-000000000002', 'onngan@openlms.edu', '{"role":"student","name":"Ngân"}'),
  ('0000b702-0000-0000-0000-000000000004', 'ontrang@openlms.edu', '{"role":"student","name":"Trang"}'),
  ('0000b703-0000-0000-0000-000000000001', 'on-ph1@test.local', '{"role":"parent","name":"Mẹ Khang"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('on-5a', '5A', 5, '0000b701-0000-0000-0000-000000000001'),
  ('on-5b', '5B', 5, '0000b701-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'on-5a' where id in ('0000b702-0000-0000-0000-000000000001', '0000b702-0000-0000-0000-000000000004');
update v2.profiles set grade = 5, class_id = 'on-5b' where id = '0000b702-0000-0000-0000-000000000002';
insert into v2.guardian_links (parent_id, student_id) values ('0000b703-0000-0000-0000-000000000001', '0000b702-0000-0000-0000-000000000001');
insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('on-q1', 'MCQ', 5, 'tieng-viet', '{"text":"Câu 1"}', '{"options":[{"id":"a","text":"x"},{"id":"b","text":"y"}]}');
insert into v2.item_keys (item_id, key) values ('on-q1', '{"correct":"a"}');

create temporary table onx (k text, j jsonb) on commit drop;
grant all on onx to authenticated, service_role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b701-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into onx select 'b1', v2.onthi_set_save('{"style":"tn","title":"Vòng 1","grade":5,"subject":"tieng-viet","itemIds":["on-q1"],"minutes":5,"points":10,"passScore":10,"status":"draft"}');
-- Bài đã quá hạn, khóa sau hạn.
insert into onx select 'late', v2.onthi_assign_save(jsonb_build_object('title', 'Quá hạn khóa', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from onx where k = 'b1')), 'targets', '[{"classId":"on-5a","studentIds":[]}]'::jsonb,
  'openAt', now() - interval '3 days', 'dueAt', now() - interval '1 day', 'latePolicy', 'lock', 'notifyParents', true));
-- Bài đang mở, hạn trong ngày mai.
insert into onx select 'soon', v2.onthi_assign_save(jsonb_build_object('title', 'Sắp hết hạn', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from onx where k = 'b1')), 'targets', '[{"classId":"on-5a","studentIds":[]}]'::jsonb,
  'openAt', now() - interval '1 hour', 'dueAt', now() + interval '5 hours', 'notifyParents', true));
-- Bài không hạn, chưa mở.
insert into onx select 'nodue', v2.onthi_assign_save(jsonb_build_object('title', 'Không hạn', 'style', 'tn', 'grade', 5,
  'setIds', jsonb_build_array((select j ->> 'id' from onx where k = 'b1')), 'targets', '[{"classId":"on-5a","studentIds":[]}]'::jsonb,
  'openAt', now() + interval '2 days'));

-- ===================== gia hạn riêng =====================
select is((select s ->> 'state' from jsonb_array_elements(v2.onthi_assign_report((select (j ->> 'id')::uuid from onx where k = 'late')) -> 'students') s
           where s ->> 'studentId' = '0000b702-0000-0000-0000-000000000001'), 'closed', 'quá hạn + khóa: S1 bị khóa');
select is(v2.onthi_assign_extend((select (j ->> 'id')::uuid from onx where k = 'late'), array['0000b702-0000-0000-0000-000000000001']::uuid[], now() + interval '2 days'),
  1, 'gia hạn riêng cho S1');
select is((select s ->> 'state' from jsonb_array_elements(v2.onthi_assign_report((select (j ->> 'id')::uuid from onx where k = 'late')) -> 'students') s
           where s ->> 'studentId' = '0000b702-0000-0000-0000-000000000001'), 'open', 'S1 có hạn riêng → mở lại');
select ok((select s ? 'dueExt' from jsonb_array_elements(v2.onthi_assign_report((select (j ->> 'id')::uuid from onx where k = 'late')) -> 'students') s
           where s ->> 'studentId' = '0000b702-0000-0000-0000-000000000001'), 'tiến độ có hạn riêng (dueExt) của S1');
select is((select s ->> 'state' from jsonb_array_elements(v2.onthi_assign_report((select (j ->> 'id')::uuid from onx where k = 'late')) -> 'students') s
           where s ->> 'studentId' = '0000b702-0000-0000-0000-000000000004'), 'closed', 'S4 không gia hạn vẫn khóa');
select throws_ok(format($$ select v2.onthi_assign_extend(%L, array['0000b702-0000-0000-0000-000000000002']::uuid[], now() + interval '1 day') $$,
  (select j ->> 'id' from onx where k = 'late')), '42501', null, 'không gia hạn cho em ngoài bài giao');
select throws_ok(format($$ select v2.onthi_assign_extend(%L, array['0000b702-0000-0000-0000-000000000001']::uuid[], now() + interval '1 day') $$,
  (select j ->> 'id' from onx where k = 'nodue')), '22023', null, 'bài không hạn thì không gia hạn');
select throws_ok(format($$ select v2.onthi_assign_extend(%L, array['0000b702-0000-0000-0000-000000000001']::uuid[], now() - interval '10 days') $$,
  (select j ->> 'id' from onx where k = 'late')), '22023', null, 'hạn riêng phải sau lúc mở bài');
reset role;

-- HS S1: thấy hạn riêng và vào làm được.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b702-0000-0000-0000-000000000001","role":"authenticated"}', true);
select ok((select (a -> 'assignment' ->> 'dueAt')::timestamptz > now() from jsonb_array_elements(v2.onthi_my_assignments()) a
           where a -> 'assignment' ->> 'title' = 'Quá hạn khóa'), 'HS thấy hạn của mình là hạn riêng');
select lives_ok(format($$ select v2.onthi_start(%L, %L) $$, (select j ->> 'id' from onx where k = 'b1'), (select j ->> 'id' from onx where k = 'late')),
  'S1 làm được bài đã gia hạn');
select throws_ok(format($$ select v2.onthi_assign_remind(%L) $$, (select j ->> 'id' from onx where k = 'soon')), '42501', null, 'HS không nhắc được');
select throws_ok(format($$ select v2.onthi_assign_extend(%L, array['0000b702-0000-0000-0000-000000000001']::uuid[], now() + interval '9 days') $$,
  (select j ->> 'id' from onx where k = 'soon')), '42501', null, 'HS không tự gia hạn');
reset role;

-- Bỏ hạn riêng → về hạn chung.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b701-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.onthi_assign_extend((select (j ->> 'id')::uuid from onx where k = 'late'), array['0000b702-0000-0000-0000-000000000004']::uuid[], null),
  1, 'bỏ hạn riêng (null)');

-- ===================== nhắc nhở =====================
select is(v2.onthi_assign_remind((select (j ->> 'id')::uuid from onx where k = 'soon')), '{"sent":2,"skipped":0}'::jsonb, 'nhắc 2 em chưa xong');
select is(v2.onthi_assign_remind((select (j ->> 'id')::uuid from onx where k = 'soon')), '{"sent":0,"skipped":2}'::jsonb, 'vừa nhắc → không nhắc lại trong 30 phút');
select ok((select s ? 'remindedAt' from jsonb_array_elements(v2.onthi_assign_report((select (j ->> 'id')::uuid from onx where k = 'soon')) -> 'students') s
           where s ->> 'studentId' = '0000b702-0000-0000-0000-000000000004'), 'tiến độ ghi lúc nhắc');
select is(v2.onthi_assign_remind((select (j ->> 'id')::uuid from onx where k = 'late'), array['0000b702-0000-0000-0000-000000000004']::uuid[]),
  '{"sent":0,"skipped":1}'::jsonb, 'em đã bị khóa (quá hạn) thì không nhắc');
select throws_ok(format($$ select v2.onthi_assign_remind(%L) $$, (select j ->> 'id' from onx where k = 'nodue')), 'P0001', null, 'bài chưa mở thì chưa nhắc');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000b701-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$ select v2.onthi_assign_remind(%L) $$, (select j ->> 'id' from onx where k = 'soon')), 'P0002', null, 'GV lớp khác không nhắc được');
reset role;

select is((select count(*)::int from v2.notifications where user_id = '0000b702-0000-0000-0000-000000000001' and kind = 'hs-han-bai' and title = 'Thầy/cô nhắc: Sắp hết hạn'),
  1, 'HS nhận lời nhắc của thầy/cô');
select is((select count(*)::int from v2.notifications where user_id = '0000b703-0000-0000-0000-000000000001' and kind = 'ph-han-bai' and title like 'Khang chưa xong bài ôn thi%'),
  1, 'phụ huynh nhận lời nhắc');

-- ===================== nhắc hạn tự động (19:00) =====================
select lives_ok($$ select v2._due_notify() $$, 'chạy nhắc hạn');
select is((select count(*)::int from v2.notifications where user_id = '0000b702-0000-0000-0000-000000000004' and kind = 'hs-han-bai' and title = 'Sắp hết hạn: Sắp hết hạn'),
  1, 'bài ôn thi hết hạn trong ngày mai → HS chưa xong được nhắc (một lần)');

select * from finish();
rollback;
