-- pgTAP: SQL 29 — Đọc hiểu: bài đọc (thầy/cô soạn, sửa, xoá), mỗi câu thuộc một bài đọc, HS lấy bài đọc của câu.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000c801-0000-0000-0000-000000000001', 'dh-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000c801-0000-0000-0000-000000000002', 'dh-gv2@test.local', '{"role":"teacher","name":"Cô Mai"}'),
  ('0000c802-0000-0000-0000-000000000001', 'dhkhang@openlms.edu', '{"role":"student","name":"Khang"}');
insert into v2.items (id, type, grade, subject, prompt, payload) values
  ('dh-q1', 'MCQ', 5, 'tieng-viet', '{"text":"Ai dậy sớm nhất?"}', '{"options":[{"id":"a","text":"Bà"},{"id":"b","text":"Bố"}]}'),
  ('dh-q2', 'MCQ', 5, 'tieng-viet', '{"text":"Cánh đồng như gì?"}', '{"options":[{"id":"a","text":"Tấm thảm"},{"id":"b","text":"Dòng sông"}]}'),
  ('dh-q3', 'MCQ', 5, 'tieng-viet', '{"text":"Bài muốn nói gì?"}', '{"options":[{"id":"a","text":"Quý hạt gạo"},{"id":"b","text":"Không gì"}]}');
insert into v2.item_keys (item_id, key) values ('dh-q1', '{"correct":"a"}'), ('dh-q2', '{"correct":"a"}'), ('dh-q3', '{"correct":"a"}');

create temporary table dh (k text, j jsonb) on commit drop;
grant all on dh to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000c801-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into dh select 'p1', v2.passage_save('{"title":"Mùa gặt","author":"Theo OPEN-EDU","genre":"van-xuoi","body":"Đoạn một.\nĐoạn hai.","grade":5,"topics":["Đọc"],"itemIds":["dh-q2","dh-q1"],"glossary":[{"term":"liềm","meaning":"dụng cụ cắt lúa"},{"term":"","meaning":"bỏ"}]}');
select is((select j ->> 'title' from dh where k = 'p1'), 'Mùa gặt', 'GV soạn bài đọc');
select is((select j -> 'itemIds' from dh where k = 'p1'), '["dh-q2", "dh-q1"]'::jsonb, 'giữ thứ tự câu hỏi');
select is((select jsonb_array_length(j -> 'glossary') from dh where k = 'p1'), 1, 'chú giải bỏ dòng trống');
select is((select j ->> 'subject' from dh where k = 'p1'), 'tieng-viet', 'mặc định môn Tiếng Việt');
select throws_ok($$ select v2.passage_save('{"title":"Bài khác","body":"x","grade":5,"itemIds":["dh-q1"]}') $$, '22023', null, 'mỗi câu chỉ thuộc một bài đọc');
select throws_ok($$ select v2.passage_save('{"title":"Câu lạ","body":"x","grade":5,"itemIds":["khong-co"]}') $$, '22023', null, 'câu phải có trong ngân hàng');
select throws_ok($$ select v2.passage_save('{"title":"Thể loại lạ","body":"x","grade":5,"genre":"kich"}') $$, '22023', null, 'thể loại hợp lệ');
select throws_ok($$ select v2.passage_save('{"title":"","body":"x","grade":5}') $$, '22023', null, 'cần tên bài');
select is(jsonb_array_length(v2.passage_list(5)), 1, 'danh sách bài đọc lớp 5');
select is((v2.passage_list(5) -> 0 ->> 'packs')::int, 0, 'chưa có gói dùng bài đọc');
select lives_ok(format($$ select v2.passage_save(jsonb_build_object('id', %L, 'title', 'Mùa gặt ở quê', 'body', 'Đoạn một.', 'grade', 5, 'itemIds', jsonb_build_array('dh-q2', 'dh-q1', 'dh-q3'))) $$,
  (select j ->> 'id' from dh where k = 'p1')), 'sửa bài đọc, thêm câu');
select throws_ok($$ select count(*) from v2.passages $$, '42501', null, 'không ai đọc thẳng bảng');
-- GV khác không sửa / xoá được
select set_config('request.jwt.claims', '{"sub":"0000c801-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$ select v2.passage_delete(%L) $$, (select j ->> 'id' from dh where k = 'p1')), '42501', null, 'chỉ người soạn mới xoá được');
-- HS: lấy bài đọc của câu đang làm (không có người tạo), không xem danh sách
select set_config('request.jwt.claims', '{"sub":"0000c802-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((v2.passages_for_items(array['dh-q3']) -> 0 ->> 'title'), 'Mùa gặt ở quê', 'HS lấy được bài đọc của câu');
select is((v2.passages_for_items(array['dh-q3']) -> 0) ? 'createdBy', false, '… không kèm người tạo');
select throws_ok($$ select v2.passage_list() $$, '42501', null, 'HS không xem danh sách bài đọc');
reset role;

select * from finish();
rollback;
