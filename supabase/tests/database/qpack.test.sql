-- pgTAP: SQL 28 — Gói câu hỏi: tạo gói (1–3 mạch, 1–100 câu), giao gói với cài đặt (thời gian, số lần, gợi ý, xem đáp án),
-- HS làm hết rồi nộp, giới hạn lượt + cho làm thêm, xem đáp án trước lần cuối, hết giờ / chưa mở / khoá khi quá hạn,
-- HS không thấy đáp án + lời giải khi chưa được xem, ai xem được gì.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000c701..01 · T2 GV 5B ..02 · S1, S4 HS 5A 0000c702..01/04 · S2 HS 5B ..02
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(56);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000c701-0000-0000-0000-000000000001', 'qp-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000c701-0000-0000-0000-000000000002', 'qp-gv2@test.local', '{"role":"teacher","name":"Cô Mai"}'),
  ('0000c702-0000-0000-0000-000000000001', 'qpkhang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000c702-0000-0000-0000-000000000002', 'qpngan@openlms.edu', '{"role":"student","name":"Ngân"}'),
  ('0000c702-0000-0000-0000-000000000004', 'qptrang@openlms.edu', '{"role":"student","name":"Trang"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('qp-5a', '5A', 5, '0000c701-0000-0000-0000-000000000001'),
  ('qp-5b', '5B', 5, '0000c701-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'qp-5a' where id in ('0000c702-0000-0000-0000-000000000001', '0000c702-0000-0000-0000-000000000004');
update v2.profiles set grade = 5, class_id = 'qp-5b' where id = '0000c702-0000-0000-0000-000000000002';
insert into v2.items (id, type, grade, subject, prompt, payload, hint, explanation) values
  ('qp-q1', 'MCQ', 5, 'toan', '{"text":"0,5 = ?"}', '{"options":[{"id":"a","text":"1/2"},{"id":"b","text":"1/5"}]}', 'Đổi phân số thập phân.', '0,5 = 5/10 = 1/2.'),
  ('qp-q2', 'MCQ', 5, 'toan', '{"text":"25% của 80"}', '{"options":[{"id":"a","text":"20"},{"id":"b","text":"25"}]}', 'Lấy 80 chia 4.', '80 × 25 : 100 = 20.'),
  ('qp-q3', 'MCQ', 5, 'toan', '{"text":"1 m = ? cm"}', '{"options":[{"id":"a","text":"10"},{"id":"b","text":"100"}]}', null, null);
insert into v2.item_keys (item_id, key) values ('qp-q1', '{"correct":"a"}'), ('qp-q2', '{"correct":"a"}'), ('qp-q3', '{"correct":"b"}');

create temporary table qp (k text, j jsonb) on commit drop;
grant all on qp to authenticated, service_role;

-- ===================== GV T1: gói câu hỏi =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c701-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into qp select 'p1', v2.qpack_save('{"title":"Số thập phân — ôn tập","subject":"toan","grade":5,"topics":["Số thập phân","Tỉ số. Tỉ số phần trăm"],"itemIds":["qp-q1","qp-q2","qp-q3"]}');
select is((select j ->> 'title' from qp where k = 'p1'), 'Số thập phân — ôn tập', 'GV tạo gói câu hỏi');
select is((select jsonb_array_length(j -> 'topics') from qp where k = 'p1'), 2, 'gói có 2 mạch kiến thức');
select throws_ok($$ select v2.qpack_save('{"title":"Bốn mạch","subject":"toan","grade":5,"topics":["a","b","c","d"],"itemIds":["qp-q1"]}') $$,
  '22023', null, 'tối đa 3 mạch kiến thức');
select throws_ok($$ select v2.qpack_save('{"title":"Không mạch","subject":"toan","grade":5,"topics":[],"itemIds":["qp-q1"]}') $$,
  '22023', null, 'ít nhất 1 mạch kiến thức');
select throws_ok($$ select v2.qpack_save('{"title":"Câu lạ","subject":"toan","grade":5,"topics":["Số thập phân"],"itemIds":["qp-q1","khong-co"]}') $$,
  '22023', null, 'câu phải có trong ngân hàng');
select throws_ok($$ select v2.qpack_save('{"title":"Câu lặp","subject":"toan","grade":5,"topics":["Số thập phân"],"itemIds":["qp-q1","qp-q1"]}') $$,
  '22023', null, 'không lặp câu');
select is(jsonb_array_length(v2.qpack_list('toan', 5)), 1, 'GV thấy gói của môn/lớp');
-- Bài giao: cả lớp 5A, 10 phút, 3 lần, không gợi ý, xem đáp án trước lần cuối.
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, created_by, settings)
select 'qp-a1', 'qpack', j ->> 'id', 'Ôn tập số thập phân', 'qp-5a', now() - interval '1 hour', now() + interval '3 days',
       '0000c701-0000-0000-0000-000000000001', '{"timeLimitMin":10,"maxAttempts":3,"showHints":false,"reveal":"before-last"}'
from qp where k = 'p1';
select is((select settings ->> 'reveal' from v2.assignments where id = 'qp-a1'), 'before-last', 'giao gói kèm cài đặt');
reset role;
select is((select link from v2.notifications where user_id = '0000c702-0000-0000-0000-000000000001' and kind = 'hs-bai-moi'),
  '/goi-cau-hoi/qp-a1', 'HS nhận thông báo, bấm vào mở đúng gói câu hỏi');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c701-0000-0000-0000-000000000001","role":"authenticated"}', true);
-- Riêng Trang: không giới hạn lượt, có gợi ý, xem đáp án sau mỗi lần nộp; cài đặt trống → mặc định rồi ghi đè.
insert into v2.assignments (id, target_type, target_id, title, class_id, student_ids, open_at, created_by, settings)
select 'qp-a4', 'qpack', j ->> 'id', 'Riêng Trang', 'qp-5a', array['0000c702-0000-0000-0000-000000000004'], now() - interval '1 hour',
       '0000c701-0000-0000-0000-000000000001', '{"maxAttempts":0,"reveal":"each"}'
from qp where k = 'p1';
select is((select settings from v2.assignments where id = 'qp-a4'), '{"timeLimitMin":20,"maxAttempts":0,"showHints":true,"reveal":"each"}'::jsonb,
  'cài đặt thiếu → điền mặc định (20 phút, có gợi ý)');
-- Chưa mở / khoá khi quá hạn
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, created_by)
select 'qp-a5', 'qpack', j ->> 'id', 'Tuần sau', 'qp-5a', now() + interval '7 days', '0000c701-0000-0000-0000-000000000001' from qp where k = 'p1';
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, late_policy, created_by)
select 'qp-a6', 'qpack', j ->> 'id', 'Đã khoá', 'qp-5a', now() - interval '3 days', now() - interval '1 day', 'lock', '0000c701-0000-0000-0000-000000000001'
from qp where k = 'p1';
select throws_ok($$ insert into v2.assignments (target_type, target_id, title, class_id, created_by)
  values ('qpack', '00000000-0000-0000-0000-000000000000', 'Gói ma', 'qp-5a', '0000c701-0000-0000-0000-000000000001') $$,
  '23503', null, 'gói phải có thật');
select throws_ok(format($$ insert into v2.assignments (target_type, target_id, title, class_id, created_by, settings)
  values ('qpack', %L, 'Quá nhiều lần', 'qp-5a', '0000c701-0000-0000-0000-000000000001', '{"maxAttempts":99}') $$, (select j ->> 'id' from qp where k = 'p1')),
  '22023', null, 'số lần làm tối đa 50');
select throws_ok(format($$ insert into v2.assignments (target_type, target_id, title, class_id, created_by, settings)
  values ('qpack', %L, 'Cách xem lạ', 'qp-5a', '0000c701-0000-0000-0000-000000000001', '{"reveal":"luon-luon"}') $$, (select j ->> 'id' from qp where k = 'p1')),
  '22023', null, 'cách xem đáp án phải hợp lệ');
select throws_ok(format($$ select v2.qpack_delete(%L) $$, (select j ->> 'id' from qp where k = 'p1')), 'P0001', null, 'không xoá gói đang được giao');
select throws_ok($$ select count(*) from v2.qpack_attempts $$, '42501', null, 'không ai đọc thẳng bảng lần làm');
reset role;

-- ===================== HS S1: làm bài =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c702-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.qpack_list() $$, '42501', null, 'HS không xem danh sách gói');
insert into qp select 'st0', v2.qpack_state('qp-a1');
select is((select (j ->> 'questions')::int from qp where k = 'st0'), 3, 'HS thấy bài 3 câu');
select is((select (j ->> 'attemptsLeft')::int from qp where k = 'st0'), 3, 'còn 3 lượt');
select is((select (j ->> 'canStart')::boolean from qp where k = 'st0'), true, 'bắt đầu được');
select throws_ok($$ select v2.qpack_state('qp-a4') $$, 'P0002', null, 'không xem bài giao riêng bạn khác');
insert into qp select 'r1', v2.qpack_start('qp-a1');
select is((select jsonb_array_length(j -> 'items') from qp where k = 'r1'), 3, 'mở lần 1: đủ 3 câu');
select is((select count(*)::int from qp, jsonb_array_elements(j -> 'items') e where k = 'r1' and (e ? 'explanation' or e ? 'key' or e ? 'hint')),
  0, 'câu gửi HS: không đáp án, không lời giải, không gợi ý (bài không cho gợi ý)');
select is((select j ->> 'deadlineAt' is not null from qp where k = 'r1'), true, 'có giờ kết thúc (10 phút)');
select is((v2.qpack_start('qp-a1') ->> 'attemptId'), (select j ->> 'attemptId' from qp where k = 'r1'), 'mở lại → làm tiếp đúng lần đang dở');
select lives_ok(format($$ select v2.qpack_save_answer(%L, 'qp-q1', '{"choice":"a"}', 3000) $$, (select j ->> 'attemptId' from qp where k = 'r1')), 'tự lưu câu trả lời');
select throws_ok(format($$ select v2.qpack_save_answer(%L, 'qp-zz', '{"choice":"a"}', 0) $$, (select j ->> 'attemptId' from qp where k = 'r1')),
  '22023', null, 'câu không có trong bài');
select throws_ok(format($$ select v2.qpack_result(%L) $$, (select j ->> 'attemptId' from qp where k = 'r1')), 'P0001', null, 'chưa nộp thì chưa có kết quả');
select throws_ok(format($$ select v2.qpack_record_results(%L, '[]', 10, 3, 0, 0) $$, (select j ->> 'attemptId' from qp where k = 'r1')),
  '42501', null, 'HS không tự ghi điểm');
reset role;

-- Edge Function grade (service role) chấm + nộp lần 1: còn 2 lượt → chưa được xem đáp án.
set local role service_role;
insert into qp select 'x1', v2.qpack_record_results((select (j ->> 'attemptId')::uuid from qp where k = 'r1'),
  '[{"itemId":"qp-q1","type":"MCQ","answered":true,"correct":true,"fraction":1,"earned":3.3,"points":3.3}]', 3.3, 1, 0, 2);
select is((select (j ->> 'score')::numeric from qp where k = 'x1'), 3.3, 'nộp lần 1: 3,3 điểm');
select is((select j ? 'keys' from qp where k = 'x1'), false, 'lần 1 (còn 2 lượt): chưa thấy đáp án');
select is((v2.qpack_record_results((select (j ->> 'attemptId')::uuid from qp where k = 'r1'), '[]', 10, 3, 0, 0) ->> 'score')::numeric, 3.3,
  'nộp lại lần nữa không đổi điểm');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c702-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into qp select 'r2', v2.qpack_start('qp-a1');
select is((select (j ->> 'attemptNo')::int from qp where k = 'r2'), 2, 'lần làm thứ 2');
reset role;
set local role service_role;
insert into qp select 'x2', v2.qpack_record_results((select (j ->> 'attemptId')::uuid from qp where k = 'r2'), '[]', 6.7, 2, 1, 0);
select is((select j -> 'keys' ->> 'qp-q2' from qp where k = 'x2'), '{"correct": "a"}', 'trước lần cuối (còn 1 lượt): thấy đáp án');
select is((select j -> 'explanations' ->> 'qp-q2' from qp where k = 'x2'), '80 × 25 : 100 = 20.', '… và lời giải chi tiết');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c702-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.qpack_state('qp-a1') ->> 'canReveal')::boolean, true, 'trang bài: nút Xem đáp án hiện');
insert into qp select 'r3', v2.qpack_start('qp-a1');
reset role;
set local role service_role;
select lives_ok(format($$ select v2.qpack_record_results(%L, '[]', 10, 3, 0, 0) $$, (select j ->> 'attemptId' from qp where k = 'r3')), 'nộp lần 3: 10 điểm');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c702-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into qp select 'st3', v2.qpack_state('qp-a1');
select is((select (j ->> 'attemptsLeft')::int from qp where k = 'st3'), 0, 'hết lượt');
select is((select (j -> 'best' ->> 'score')::numeric from qp where k = 'st3'), 10.0, 'điểm cao nhất 10');
select throws_like($$ select v2.qpack_start('qp-a1') $$, '%hết số lượt%', 'hết lượt → không mở lần mới');
select throws_like($$ select v2.qpack_start('qp-a5') $$, '%chưa mở%', 'bài chưa mở');
select is((v2.qpack_state('qp-a6') ->> 'locked')::boolean, true, 'quá hạn + khoá');
select throws_like($$ select v2.qpack_start('qp-a6') $$, '%hết hạn%', 'quá hạn bị khoá → không làm được');
select is((v2.qpack_task_info(array['qp-a1', 'qp-a4']) -> 'qp-a1' ->> 'attempts')::int, 3, 'trang Hôm nay: đã làm 3 lần (không thấy bài riêng bạn khác)');
select throws_ok($$ select v2.qpack_student_attempts('qp-a1', '0000c702-0000-0000-0000-000000000004') $$, '42501', null, 'không xem bài của bạn khác');
reset role;

-- ===================== GV: theo dõi, cho làm thêm =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c701-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.qpack_report('qp-a1') $$, 'P0002', null, 'GV lớp khác không xem báo cáo');
select set_config('request.jwt.claims', '{"sub":"0000c701-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into qp select 'rep', v2.qpack_report('qp-a1');
select is((select jsonb_array_length(j -> 'students') from qp where k = 'rep'), 2, 'báo cáo: 2 em lớp 5A');
select is((select (e ->> 'attempts')::int from qp, jsonb_array_elements(j -> 'students') e where k = 'rep' and e ->> 'name' = 'Khang'), 3, 'Khang làm 3 lần');
select is((select jsonb_array_length(j -> 'itemStats') from qp where k = 'rep'), 3, 'thống kê từng câu');
select is((v2.qpack_result((select (j ->> 'attemptId')::uuid from qp where k = 'r1')) ? 'keys'), true, 'GV luôn xem được đáp án');
select is(v2.qpack_grant('qp-a1', '0000c702-0000-0000-0000-000000000001', 1), 1, 'cho Khang làm thêm 1 lần');
select throws_ok($$ select v2.qpack_grant('qp-a1', '0000c702-0000-0000-0000-000000000002', 1) $$, '22023', null, 'em không thuộc bài giao');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c702-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.qpack_state('qp-a1') ->> 'canStart')::boolean, true, 'được làm thêm → bắt đầu được');
reset role;

-- ===================== HS S4: gợi ý + hết giờ =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c702-0000-0000-0000-000000000004","role":"authenticated"}', true);
insert into qp select 't1', v2.qpack_start('qp-a4');
select is((select count(*)::int from qp, jsonb_array_elements(j -> 'items') e where k = 't1' and e ? 'hint'), 2, 'bài cho gợi ý: câu có gợi ý gửi kèm');
select is((select count(*)::int from qp, jsonb_array_elements(j -> 'items') e where k = 't1' and e ? 'explanation'), 0, '… nhưng không gửi lời giải');
reset role;
update v2.qpack_attempts set deadline_at = now() - interval '5 minutes' where id = (select (j ->> 'attemptId')::uuid from qp where k = 't1');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c702-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_like(format($$ select v2.qpack_save_answer(%L, 'qp-q1', '{"choice":"a"}', 0) $$, (select j ->> 'attemptId' from qp where k = 't1')),
  '%hết giờ%', 'hết giờ → không lưu thêm');
select is(v2.qpack_start('qp-a4') ->> 'overdueAttemptId', (select j ->> 'attemptId' from qp where k = 't1'), 'mở lại khi quá giờ → báo để nộp bài cũ');
reset role;

select * from finish();
rollback;
