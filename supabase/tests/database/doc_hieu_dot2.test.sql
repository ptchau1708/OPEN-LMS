-- pgTAP: SQL 35 — Đọc hiểu Đợt 2: bản dễ, hướng dẫn đọc, sơ đồ ý, luyện đọc to (đếm tiếng ở máy chủ, chấm lỗi /
-- ngắt nghỉ / diễn cảm, bỏ bản ghi), ghi chép đọc của em (ý chính chấm ở máy chủ), báo cáo cho thầy/cô, kho âm thanh doc-to.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000d351..01 · S1, S2 HS 5A 0000d352..01/02 · T2 GV lớp khác 0000d351..02
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(40);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000d351-0000-0000-0000-000000000001', 'd2-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000d351-0000-0000-0000-000000000002', 'd2-gv2@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000d352-0000-0000-0000-000000000001', 'd2khang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000d352-0000-0000-0000-000000000002', 'd2ngan@openlms.edu', '{"role":"student","name":"Ngân"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('d2-5a', '5A', 5, '0000d351-0000-0000-0000-000000000001'),
  ('d2-5b', '5B', 5, '0000d351-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'd2-5a' where id in ('0000d352-0000-0000-0000-000000000001', '0000d352-0000-0000-0000-000000000002');
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload, tags) values
  ('d2-q1', 'MCQ', 5, 'tieng-viet', 'nhan-biet', '{"text":"Lúa chín màu gì?"}', '{"options":[{"id":"a","text":"Vàng"},{"id":"b","text":"Xanh"}]}', '{kn:tim}'),
  ('d2-q2', 'MCQ', 5, 'tieng-viet', 'nhan-biet', '{"text":"Ai dậy sớm?"}', '{"options":[{"id":"a","text":"Bà"},{"id":"b","text":"Bố"}]}', '{kn:tim}');
insert into v2.item_keys (item_id, key) values ('d2-q1', '{"correct":"a"}'), ('d2-q2', '{"correct":"a"}');

-- ---------- 1. Hàm làm sạch, đếm tiếng ----------
select is(v2._syllables('Tháng mười, lúa chín rộ. – “Hết” …'), 6, 'đếm tiếng: bỏ dấu gạch, dấu ba chấm đứng riêng');
select is(v2._clean_guide('{"predict":true,"ownQuestion":false,"mainIdeas":{"1":{"right":" Ý  một ","wrong":["Sai","Ý một","","S2","S3","S4"]},"2":{},"9":{"right":"x"},"a":{}}}', 3),
  '{"predict":true,"mainIdeas":{"1":{"right":"Ý một","wrong":["Sai","S2","S3"]},"2":{}}}'::jsonb,
  'hướng dẫn: bỏ đoạn ngoài bài, ý sai trùng ý đúng, tối đa 3 ý sai; đoạn trống = em tự viết');
select is(v2._clean_guide('{"predict":false}', 3), null, 'hướng dẫn rỗng → null');
select is(v2._clean_organizer('{"kind":"trinh-tu","steps":["Gặt","  "]}'), null, 'trình tự 1 bước → chưa đủ');
select is(v2._clean_organizer('{"kind":"so-sanh","sides":["Mèo",""],"traits":[{"text":"Bốn chân","side":"ca-hai"},{"text":"Kêu meo","side":"a"}]}'), null, 'so sánh thiếu tên sự vật → chưa đủ');
select is(v2._clean_organizer('{"kind":"nguyen-nhan","pairs":[{"cause":"Trời mưa","effect":"Đất ướt"},{"cause":"Nắng","effect":"Lúa chín"},{"cause":"x"}]}'),
  '{"kind":"nguyen-nhan","pairs":[{"cause":"Trời mưa","effect":"Đất ướt"},{"cause":"Nắng","effect":"Lúa chín"}]}'::jsonb, 'nguyên nhân – kết quả: bỏ cặp thiếu');
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'doc_to_%'), 3, 'kho doc-to có 3 quy tắc (ghi / nghe / xoá)');

-- ---------- 2. GV lưu bài đọc Đợt 2 ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d351-0000-0000-0000-000000000001","role":"authenticated"}', true);
create temporary table d2 (k text, j jsonb) on commit drop;
grant all on d2 to authenticated, service_role;
insert into d2 select 'p', v2.passage_save(jsonb_build_object(
  'title', 'Mùa gặt', 'genre', 'van-xuoi', 'grade', 5,
  'body', E'Tháng mười, lúa chín vàng cả cánh đồng.\nBà em dậy từ lúc gà gáy để nấu cơm.\nCả nhà ra đồng gặt lúa.',
  'simpleBody', E'Lúa chín vàng.\nBà dậy sớm nấu cơm.\nCả nhà đi gặt lúa.',
  'itemIds', '["d2-q1","d2-q2"]'::jsonb, 'fluency', true,
  'modelAudio', 'mau/0000d351-0000-0000-0000-000000000001/giong-mau.webm',
  'guide', '{"predict":true,"ownQuestion":true,"mainIdeas":{"1":{"right":"Lúa chín","wrong":["Trời mưa"]},"3":{}}}'::jsonb,
  'organizer', '{"kind":"trinh-tu","steps":["Bà dậy nấu cơm","Cả nhà ra đồng","Gặt lúa"]}'::jsonb));
select is((select j ->> 'simpleBody' from d2 where k = 'p'), E'Lúa chín vàng.\nBà dậy sớm nấu cơm.\nCả nhà đi gặt lúa.', 'lưu bản dễ');
select ok((select (j ->> 'fluency')::boolean and j ->> 'modelAudio' like 'mau/%' from d2 where k = 'p'), 'lưu luyện đọc to + giọng mẫu');
select is((select j -> 'guide' -> 'mainIdeas' -> '1' ->> 'right' from d2 where k = 'p'), 'Lúa chín', 'lưu hướng dẫn đọc');
select is((select jsonb_array_length(j -> 'organizer' -> 'steps') from d2 where k = 'p'), 3, 'lưu sơ đồ trình tự');
select throws_ok($$ select v2.passage_save(jsonb_build_object('title', 'X', 'grade', 5, 'body', 'Một đoạn.', 'organizer', '{"kind":"trinh-tu","steps":["a"]}'::jsonb)) $$,
  '22023', null, 'sơ đồ ý chưa đủ bị từ chối');
select throws_ok($$ select v2.passage_save(jsonb_build_object('title', 'X', 'grade', 5, 'body', 'Một đoạn.', 'modelAudio', 'hs/abc/x.webm')) $$,
  '22023', null, 'giọng mẫu sai chỗ bị từ chối');
insert into d2 select 'p0', v2.passage_save(jsonb_build_object('title', 'Không đọc to', 'grade', 5, 'body', 'Một đoạn văn ngắn.'));
insert into d2 select 'pk', v2.qpack_save('{"title":"Đọc hiểu: Mùa gặt","subject":"tieng-viet","grade":5,"topics":["Đọc hiểu"],"itemIds":["d2-q1","d2-q2"]}');
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, created_by, settings)
select 'd2-a1', 'qpack', j ->> 'id', 'Mùa gặt', 'd2-5a', now() - interval '1 hour', now() + interval '3 days', '0000d351-0000-0000-0000-000000000001'::uuid, '{"maxAttempts":3}'::jsonb
from d2 where k = 'pk';

-- ---------- 3. HS đọc to ----------
select set_config('request.jwt.claims', '{"sub":"0000d352-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into d2 select 'hs', v2.passages_for_items(array['d2-q1']);
select ok((select j -> 0 ? 'simpleBody' and j -> 0 ? 'guide' and j -> 0 ? 'organizer' and (j -> 0 ->> 'fluency')::boolean from d2 where k = 'hs'),
  'HS nhận bản dễ, hướng dẫn, sơ đồ ý, luyện đọc to');
insert into d2 select 'r1', v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p'), 'assignmentId', 'd2-a1',
  'version', 'full', 'seconds', 15, 'self', 2, 'audioPath', 'hs/0000d352-0000-0000-0000-000000000001/lan1.webm'));
select is((select (j ->> 'syllables')::int from d2 where k = 'r1'), 24, 'máy chủ đếm 24 tiếng của bản đầy đủ');
select is((select (j ->> 'rate')::int from d2 where k = 'r1'), 96, '24 tiếng trong 15 giây = 96 tiếng/phút');
insert into d2 select 'r2', v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p'), 'assignmentId', 'd2-a1',
  'version', 'simple', 'seconds', 12.04));
select is((select (j ->> 'syllables')::int || '/' || (j ->> 'version') || '/' || (j ->> 'seconds') from d2 where k = 'r2'), '13/simple/12.0', 'bản dễ: 13 tiếng, thời gian làm tròn 0,1 giây');
select throws_ok($$ select v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p'), 'seconds', 2)) $$,
  '22023', null, 'đọc dưới 3 giây bị từ chối');
select throws_ok($$ select v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p'), 'seconds', 5)) $$,
  '22023', 'Em đọc nhanh quá — có thể em chưa đọc hết bài. Em đọc lại cả bài nhé.', '24 tiếng trong 5 giây (288 tiếng/phút) bị từ chối: em bấm dừng sớm');
select throws_ok($$ select v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p'), 'seconds', 30,
  'audioPath', 'hs/0000d352-0000-0000-0000-000000000002/cua-ban.webm')) $$, '22023', null, 'không gắn bản ghi của bạn khác');
select throws_ok($$ select v2.fluency_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p0'), 'seconds', 30)) $$,
  '22023', null, 'bài chưa bật luyện đọc to');
select is(jsonb_array_length(v2.fluency_mine((select (j ->> 'id')::uuid from d2 where k = 'p'))), 2, 'em xem được 2 lần đọc của mình');
select throws_ok($$ select v2.fluency_grade((select (j ->> 'id')::uuid from d2 where k = 'r1'), '{"errors":1}') $$, '42501', null, 'HS không tự chấm');

-- ---------- 4. Ghi chép đọc ----------
insert into d2 select 'n1', v2.reading_note_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p'), 'assignmentId', 'd2-a1',
  'prediction', '  Bài nói về   mùa gặt ', 'mainIdeas', '{"1":{"pick":"Trời mưa"},"3":{"text":"Cả nhà gặt lúa"},"2":{"text":"không có"}}'::jsonb));
select is((select j ->> 'prediction' from d2 where k = 'n1'), 'Bài nói về mùa gặt', 'lưu dự đoán');
select is((select j -> 'mainIdeas' from d2 where k = 'n1'), '{"1":{"pick":"Trời mưa","ok":false},"3":{"text":"Cả nhà gặt lúa"}}'::jsonb,
  'ý chính: máy chủ chấm ý chọn; bỏ đoạn không có trong hướng dẫn');
insert into d2 select 'n2', v2.reading_note_save(jsonb_build_object('passageId', (select j ->> 'id' from d2 where k = 'p'), 'assignmentId', 'd2-a1',
  'mainIdeas', '{"1":{"pick":"Lúa chín"}}'::jsonb, 'predictCheck', 'gan', 'ownQuestion', 'Vì sao bà dậy sớm?',
  'organizer', '{"correct":5,"total":3,"tries":2}'::jsonb));
select ok((select j ->> 'prediction' = 'Bài nói về mùa gặt' and (j -> 'mainIdeas' -> '1' ->> 'ok')::boolean and j -> 'mainIdeas' ? '3' from d2 where k = 'n2'),
  'lưu tiếp: giữ dự đoán, sửa ý chính đoạn 1, giữ đoạn 3');
select is((select j -> 'organizer' from d2 where k = 'n2'), '{"correct":3,"total":3,"tries":2}'::jsonb, 'kết quả sơ đồ ý (số đúng không quá tổng)');
select is(v2.reading_note_mine((select (j ->> 'id')::uuid from d2 where k = 'p'), 'd2-a1') ->> 'ownQuestion', 'Vì sao bà dậy sớm?', 'em xem lại ghi chép');
select is(v2.reading_note_mine((select (j ->> 'id')::uuid from d2 where k = 'p'), null), null, 'ghi chép theo từng bài giao');
select throws_ok($$ select v2.reading_report('d2-a1') $$, '42501', null, 'HS không xem báo cáo');

-- ---------- 5. Thầy/cô chấm, xem báo cáo, hồ sơ ----------
select set_config('request.jwt.claims', '{"sub":"0000d351-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into d2 select 'g1', v2.fluency_grade((select (j ->> 'id')::uuid from d2 where k = 'r1'), '{"errors":5,"rating":{"ngat":2,"cam":9},"comment":"  Đọc rõ ràng "}');
select is((select (j ->> 'correctRate')::int from d2 where k = 'g1'), 76, '5 tiếng sai: (24 − 5) × 4 = 76 tiếng đúng/phút');
select is((select j -> 'rating' from d2 where k = 'g1'), '{"ngat":2}'::jsonb, 'bỏ mức chấm sai (diễn cảm 9)');
select is((select j ->> 'comment' from d2 where k = 'g1'), 'Đọc rõ ràng', 'lưu nhận xét');
select throws_ok($$ select v2.fluency_grade((select (j ->> 'id')::uuid from d2 where k = 'r1'), '{"errors":99}') $$, '22023', null, 'số tiếng sai không quá số tiếng của bài');
insert into d2 select 'rp', v2.reading_report('d2-a1');
select is((select jsonb_array_length(j -> 'reads') || '/' || jsonb_array_length(j -> 'notes') from d2 where k = 'rp'), '2/1', 'báo cáo: 2 lần đọc, 1 ghi chép');
select is(jsonb_array_length(v2.fluency_of_student('0000d352-0000-0000-0000-000000000001')), 2, 'hồ sơ học sinh: 2 lần đọc to');
select is(v2.fluency_forget_audio((select (j ->> 'id')::uuid from d2 where k = 'r1')), 'hs/0000d352-0000-0000-0000-000000000001/lan1.webm', 'thầy/cô bỏ bản ghi → trả đường dẫn tệp');

-- GV lớp khác không chấm / không xem
select set_config('request.jwt.claims', '{"sub":"0000d351-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.fluency_grade((select (j ->> 'id')::uuid from d2 where k = 'r2'), '{"errors":1}') $$, 'P0002', null, 'GV lớp khác không chấm được');
select throws_ok($$ select v2.fluency_of_student('0000d352-0000-0000-0000-000000000001') $$, '42501', null, 'GV lớp khác không xem hồ sơ đọc to');
-- Bạn khác không bỏ được bản ghi của em
select set_config('request.jwt.claims', '{"sub":"0000d352-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.fluency_forget_audio((select (j ->> 'id')::uuid from d2 where k = 'r2')) $$, 'P0002', null, 'bạn khác không bỏ được bản ghi');
reset role;

select * from finish();
rollback;
