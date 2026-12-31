-- pgTAP: SQL 60 — chế độ phòng thi: chỉ hàm guard_* ghi được; em không xem, không xoá, không đổi loại, không rút ngắn lần rời bài của
-- mình; không ghi hộ bạn; thầy/cô chỉ xem bài mình dạy; đang làm bài thì máy chủ tắt AI; bài cũ không tự đổi.
--   T1 GV 4A 00006001 · T2 GV 4B 00006002 · S1, S2 HS 4A 00006003, 00006004 · S3 HS 4B 00006005
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(54);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00006001-0000-0000-0000-000000000001', 'pt-gv1@test.local', '{"role":"teacher","name":"Cô Thu"}'),
  ('00006001-0000-0000-0000-000000000002', 'pt-gv2@test.local', '{"role":"teacher","name":"Thầy Nam"}'),
  ('00006001-0000-0000-0000-000000000003', 'pt-an@test.local', '{"role":"student","name":"An"}'),
  ('00006001-0000-0000-0000-000000000004', 'pt-binh@test.local', '{"role":"student","name":"Bình"}'),
  ('00006001-0000-0000-0000-000000000005', 'pt-chi@test.local', '{"role":"student","name":"Chi"}');
update v2.profiles set role = 'teacher' where id in ('00006001-0000-0000-0000-000000000001', '00006001-0000-0000-0000-000000000002');
insert into v2.classes (id, name, grade, teacher_id) values
  ('pt-4a', '4A', 4, '00006001-0000-0000-0000-000000000001'), ('pt-4b', '4B', 4, '00006001-0000-0000-0000-000000000002');
update v2.profiles set grade = 4, class_id = 'pt-4a', role = 'student' where id in ('00006001-0000-0000-0000-000000000003', '00006001-0000-0000-0000-000000000004');
update v2.profiles set grade = 4, class_id = 'pt-4b', role = 'student' where id = '00006001-0000-0000-0000-000000000005';
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload, hint) values
  ('pt-i1', 'MCQ', 4, 'toan', 'nhan-biet', '{"text":"1 + 1 = ?"}', '{"options":[{"id":"a","text":"2"},{"id":"b","text":"3"}]}', 'Đếm ngón tay'),
  ('pt-i2', 'MCQ', 4, 'toan', 'nhan-biet', '{"text":"2 + 2 = ?"}', '{"options":[{"id":"a","text":"4"},{"id":"b","text":"3"}]}', 'Đếm tiếp');
insert into v2.item_keys (item_id, key) values ('pt-i1', '{"correct":"a"}'), ('pt-i2', '{"correct":"a"}');
insert into v2.qpacks (id, title, subject, grade, topics, item_ids, created_by)
  values ('00006002-0000-0000-0000-000000000001', 'Gói thử', 'toan', 4, '{Số học}', '{pt-i1,pt-i2}', '00006001-0000-0000-0000-000000000001');
insert into v2.lessons (id, title, subject, grade, status, owner_id) values ('pt-bg', 'Bài giảng thử', 'toan', 4, 'published', '00006001-0000-0000-0000-000000000001');
insert into v2.onthi_sets (id, style, title, grade, subject, item_ids, minutes, points, pass_score, position, status, created_by)
  values ('00006003-0000-0000-0000-000000000001', 'tn', 'Vòng thử', 4, 'toan', '{pt-i1,pt-i2}', 20, 10, 10, 1, 'published', '00006001-0000-0000-0000-000000000001');

create or replace function pg_temp.la(p_so int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00006001-0000-0000-0000-00000000000' || p_so, 'role', 'authenticated')::text, true)
$$;
grant execute on function pg_temp.la(int) to authenticated, service_role;

-- ===================== Thầy/cô bật khi giao =====================
set local role authenticated;
select pg_temp.la(1);
select lives_ok($$ insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, results_policy, max_attempts, paper, guard) values
  ('pt-ex', 'KT phòng thi', 'toan', 4, 'pt-4a', now() - interval '1 hour', now() + interval '1 day', 'published', 'immediate', 2,
   '{"A":[{"id":"s1","no":1,"rowId":"r","level":1,"qtype":"tn","points":1,"itemId":"pt-i1"}],"B":[]}', '{"on":true,"maxLeaves":"99","la":1}') $$, 'giao đề có bật phòng thi');
select is((select guard from v2.exams where id = 'pt-ex'), '{"on": true, "maxLeaves": 50, "listen": true}'::jsonb, 'cấu hình được chuẩn hoá, bỏ phần lạ');
select lives_ok($$ insert into v2.exams (id, title, subject, grade, class_id, open_at, close_at, status, results_policy, paper) values
  ('pt-cu', 'KT cũ', 'toan', 4, 'pt-4a', now() - interval '1 hour', now() + interval '1 day', 'published', 'immediate',
   '{"A":[{"id":"s1","no":1,"rowId":"r","level":1,"qtype":"tn","points":1,"itemId":"pt-i1"}],"B":[]}') $$, 'đề không bật vẫn giao như cũ');
select is((select guard from v2.exams where id = 'pt-cu'), null, 'đề không bật: cột để trống');
select lives_ok($$ insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, created_by, settings, guard) values
  ('pt-goi', 'qpack', '00006002-0000-0000-0000-000000000001', 'Gói phòng thi', 'pt-4a', now() - interval '1 hour', '00006001-0000-0000-0000-000000000001', '{"showHints":true,"timeLimitMin":0,"maxAttempts":2}', '{"on":true}'),
  ('pt-goi2', 'qpack', '00006002-0000-0000-0000-000000000001', 'Gói thường', 'pt-4a', now() - interval '1 hour', '00006001-0000-0000-0000-000000000001', '{"showHints":true}', null),
  ('pt-giang', 'lesson', 'pt-bg', 'Bài giảng phòng thi', 'pt-4a', now() - interval '1 hour', '00006001-0000-0000-0000-000000000001', '{}', '{"on":true,"listen":false}') $$, 'giao gói câu hỏi, bài giảng');
select is((select settings -> 'showHints' from v2.assignments where id = 'pt-goi'), 'false'::jsonb, 'gói bật phòng thi: tắt gợi ý');
select is((select settings -> 'showHints' from v2.assignments where id = 'pt-goi2'), 'true'::jsonb, 'gói thường: gợi ý giữ nguyên');
create temporary table pt_o on commit drop as select v2.onthi_assign_save('{"title":"Ôn thi phòng thi","style":"tn","grade":4,"setIds":["00006003-0000-0000-0000-000000000001"],"targets":[{"classId":"pt-4a","studentIds":[]}],"guard":{"on":true,"maxLeaves":3}}') as j;
select is((select j -> 'guard' from pt_o), '{"on": true, "maxLeaves": 3, "listen": true}'::jsonb, 'ôn thi: lưu và trả lại cấu hình');
select is(v2.onthi_assign_save((select (j - 'guard') || '{"title":"Đổi tên"}' from pt_o)) -> 'guard' -> 'on', 'true'::jsonb, 'app bản cũ sửa bài thì cấu hình không mất');
reset role;
grant select on pt_o to authenticated, service_role;

-- ===================== Em An làm bài =====================
create temporary table pt_a on commit drop as select 1 as x;
set local role authenticated;
select pg_temp.la(3);
select is(v2.exam_my_list() -> 0 -> 'exam' ? 'guard', true, 'thẻ đề của em có kèm cấu hình');
select is(v2.guard_state('exam', 'pt-ex') -> 'settings' ->> 'on', 'true', 'xem trang giới thiệu: biết bài có bật');
select is(v2.guard_state('exam', 'pt-cu') -> 'settings', 'null'::jsonb, 'đề cũ: không bật');
reset role;
select is((select count(*)::int from v2.guard_seen), 0, 'chỉ xem trang giới thiệu thì chưa tính là đang làm');
select ok(not v2.guard_ai_off('00006001-0000-0000-0000-000000000003'), 'chưa làm bài: AI vẫn dùng được');
set local role authenticated;
select pg_temp.la(3);
create temporary table pt_s on commit drop as select (v2.exam_start('pt-ex', 'phien-an-0001') ->> 'attemptId')::uuid as id;
reset role;
grant select on pt_s to authenticated, service_role;
update v2.exam_attempts set started_at = now() - interval '10 minutes' where id = (select id from pt_s);
select ok(v2.guard_ai_off('00006001-0000-0000-0000-000000000003'), 'đang làm đề: tắt AI');
select ok(not v2.guard_ai_off('00006001-0000-0000-0000-000000000003', null, 'speak'), 'giọng đọc vẫn dùng được khi thầy/cô cho nghe đọc đề');
select throws_ok($$ select v2.ai_quota_take('00006001-0000-0000-0000-000000000003', 'hint', 50) $$, '42501', null, 'lấy lượt gợi ý AI: bị chặn');
select ok(v2.ai_quota_take('00006001-0000-0000-0000-000000000004', 'hint', 50) is not null, 'bạn khác không làm bài: vẫn dùng được');
select ok(v2.ai_quota_take('00006001-0000-0000-0000-000000000003', 'grade', 50) is not null, 'chấm bài bằng AI không bị ảnh hưởng');

set local role authenticated;
select pg_temp.la(3);
select is(v2.guard_log('exam', 'pt-ex', (select id from pt_s), jsonb_build_array(
  jsonb_build_object('cid', 'lan-roi-1', 'kind', 'hidden', 'at', now() - interval '5 minutes'),
  jsonb_build_object('cid', 'chup-anh-1', 'kind', 'picker', 'at', now() - interval '4 minutes', 'awayMs', 60000),
  jsonb_build_object('cid', 'la-lam-1', 'kind', 'hack', 'at', now()),
  jsonb_build_object('cid', 'x', 'kind', 'hidden', 'at', now()),
  jsonb_build_object('cid', 'gio-sai-1', 'kind', 'hidden', 'at', 'hôm qua'))), 2, 'ghi 2 lần hợp lệ, bỏ kiểu lạ, mã ngắn, giờ sai');
select is(v2.guard_log('exam', 'pt-ex', (select id from pt_s), jsonb_build_array(jsonb_build_object('cid', 'lan-roi-1', 'kind', 'picker', 'at', now(), 'awayMs', 30000))), 1, 'em quay lại: ghi thêm thời gian');
select is(v2.guard_log('exam', 'pt-ex', (select id from pt_s), jsonb_build_array(jsonb_build_object('cid', 'lan-roi-1', 'kind', 'picker', 'at', now(), 'awayMs', 1000))), 0, 'gửi lại với thời gian ngắn hơn: không nhận');
select is(jsonb_array_length(v2.guard_state('exam', 'pt-ex', (select id from pt_s)) -> 'events'), 2, 'tải lại trang: máy chủ trả đủ các lần đã ghi');
select throws_ok($$ select count(*) from v2.guard_events $$, '42501', null, 'em không đọc thẳng bảng');
select throws_ok($$ delete from v2.guard_events $$, '42501', null, 'em không xoá được');
select throws_ok($$ update v2.guard_events set kind = 'picker', away_ms = 0 $$, '42501', null, 'em không sửa được');
select throws_ok($$ insert into v2.guard_events (work, given_id, student_id, cid, kind, at) values ('exam', 'pt-ex', '00006001-0000-0000-0000-000000000004', 'gia-mao-1', 'hidden', now()) $$, '42501', null, 'em không ghi thẳng, không ghi hộ bạn');
select throws_ok($$ delete from v2.guard_seen $$, '42501', null, 'em không xoá được dấu đang làm bài');
select throws_ok($$ select v2.guard_report('exam', 'pt-ex') $$, '42501', null, 'em không xem được bản ghi của lớp');
select throws_ok($$ select v2.guard_ai_off('00006001-0000-0000-0000-000000000003') $$, '42501', null, 'em không gọi được hàm nội bộ');
select throws_ok($$ select v2.guard_log('exam', 'pt-ex', '00006009-0000-0000-0000-000000000001', '[]') $$, 'P0002', null, 'lần làm không có: báo lỗi');
select pg_temp.la(4);
select throws_ok($$ select v2.guard_log('exam', 'pt-ex', (select id from pt_s), '[{"cid":"ghi-ho-ban","kind":"hidden","at":"2027-01-07T00:00:00Z"}]') $$, 'P0002', null, 'bạn khác không ghi vào bài của An');
select pg_temp.la(5);
select throws_ok($$ select v2.guard_state('exam', 'pt-ex') $$, 'P0002', null, 'em lớp khác không mở được');
reset role;
select ok((select kind = 'hidden' and away_ms = 30000 and at < now() - interval '4 minutes' from v2.guard_events where cid = 'lan-roi-1'), 'loại, giờ rời giữ nguyên; thời gian là số lớn nhất');

-- Giờ ghi không ra ngoài lần làm; thời gian rời không dài hơn thực tế
set local role authenticated;
select pg_temp.la(3);
select is(v2.guard_log('exam', 'pt-ex', (select id from pt_s), '[{"cid":"gio-xa-xua","kind":"left","at":"2020-01-01T00:00:00Z","awayMs":999999999},{"cid":"gio-tuong-lai","kind":"blur","at":"2090-01-01T00:00:00Z","awayMs":50000}]'), 2, 'giờ máy em lệch: vẫn ghi');
reset role;
select ok((select at >= now() - interval '10 minutes' and away_ms <= 605000 from v2.guard_events where cid = 'gio-xa-xua'), 'kéo về trong lần làm');
select ok((select at <= now() and away_ms <= 5000 from v2.guard_events where cid = 'gio-tuong-lai'), 'không có giờ ở tương lai');
-- Nhiều nhất 300 lần
set local role authenticated;
select pg_temp.la(3);
select lives_ok($$ select v2.guard_log('exam', 'pt-ex', (select id from pt_s), (select jsonb_agg(jsonb_build_object('cid', 'doi-bom-' || i, 'kind', 'copy', 'at', now())) from generate_series(1, 300) i)) $$, 'gửi dồn dập không lỗi');
reset role;
select is((select count(*)::int from v2.guard_events where attempt_id = (select id from pt_s)), 300, 'mỗi lần làm giữ tối đa 300');

-- Nộp bài: thôi tắt AI; còn nhận thêm 10 phút cho lần rời đang gửi dở
update v2.exam_attempts set status = 'submitted', submitted_at = now() - interval '11 minutes' where id = (select id from pt_s);
select ok(not v2.guard_ai_off('00006001-0000-0000-0000-000000000003'), 'nộp xong: AI dùng lại được');
set local role authenticated;
select pg_temp.la(3);
select is(v2.guard_log('exam', 'pt-ex', (select id from pt_s), '[{"cid":"gio-xa-xua","kind":"left","at":"2027-01-07T00:00:00Z","awayMs":604000}]'), 0, 'nộp quá 10 phút: không nhận nữa');

-- ===================== Gói câu hỏi, bài giảng, ôn thi =====================
create temporary table pt_q on commit drop as select v2.qpack_start('pt-goi') as j;
select ok((select not coalesce((j ->> 'showHints')::boolean, false) and not (j -> 'items' -> 0 ? 'hint') from pt_q), 'gói bật phòng thi: câu gửi xuống không có gợi ý');
select is(v2.guard_state('asg', 'pt-goi', (select (j ->> 'attemptId')::uuid from pt_q)) -> 'settings' ->> 'on', 'true', 'xem gói');
reset role;
select ok(v2.guard_ai_off('00006001-0000-0000-0000-000000000003'), 'vừa mở gói, máy em chưa báo gì: đã tắt AI');
update v2.qpack_attempts set started_at = now() - interval '1 hour' where assignment_id = 'pt-goi';
set local role authenticated;
select pg_temp.la(3);
select lives_ok($$ select v2.guard_state('asg', 'pt-goi', (select (j ->> 'attemptId')::uuid from pt_q), true) $$, 'vào làm gói');
reset role;
select ok(v2.guard_ai_off('00006001-0000-0000-0000-000000000003'), 'đang làm gói: tắt AI');
update v2.guard_seen set seen_at = now() - interval '11 minutes';
select ok(not v2.guard_ai_off('00006001-0000-0000-0000-000000000003') and v2.guard_ai_off('00006001-0000-0000-0000-000000000003', 'pt-i1'), 'bỏ dở gói quá 10 phút: chỉ khoá các câu của gói');
set local role authenticated;
select pg_temp.la(3);
select is(v2.guard_log('asg', 'pt-giang', null, '[{"cid":"bai-giang-1","kind":"blur","at":"2027-01-07T00:00:00Z"}]'), 1, 'bài giảng: ghi được khi không có lần làm');
reset role;
select ok(v2.guard_ai_off('00006001-0000-0000-0000-000000000003', null, 'speak'), 'bài không cho nghe đọc đề: tắt cả giọng đọc AI');
set local role authenticated;
select pg_temp.la(3);
select lives_ok($$ select v2.guard_log('asg', 'pt-giang', null, '[]', true) $$, 'học xong bài giảng');
select is(v2.guard_state('asg', 'pt-giang') ->> 'done', 'true', 'mở lại để xem: không theo dõi nữa');

-- ===================== Thầy/cô xem =====================
select pg_temp.la(1);
select is(jsonb_array_length(v2.guard_report('exam', 'pt-ex') -> '00006001-0000-0000-0000-000000000003'), 300, 'cô giáo thấy các lần rời của An');
select pg_temp.la(2);
select throws_ok($$ select v2.guard_report('exam', 'pt-ex') $$, 'P0002', null, 'thầy/cô lớp khác không xem được');
reset role;
delete from v2.exams where id = 'pt-ex';
select is((select count(*)::int from v2.guard_events where given_id = 'pt-ex'), 0, 'xoá đề thì xoá luôn phần ghi');

select * from finish();
rollback;
