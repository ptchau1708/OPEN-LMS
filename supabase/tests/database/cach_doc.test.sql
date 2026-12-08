-- pgTAP: SQL 36 — Cách cho em đọc: làm sạch, nhóm riêng (mỗi em một nhóm, chỉ em của bài giao), hồ sơ em,
-- giữ / bỏ cách đọc riêng, em chỉ nhận cách đọc của mình (không có tên nhóm), quyền thầy/cô.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   T1 GV 5A 0000d361..01 · T2 GV 5B 0000d361..02 · S1, S2, S3 HS 5A 0000d362..01/02/03 · S4 HS 5B 0000d362..04
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(23);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000d361-0000-0000-0000-000000000001', 'cd-gv1@test.local', '{"role":"teacher","name":"Thầy Quang"}'),
  ('0000d361-0000-0000-0000-000000000002', 'cd-gv2@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000d362-0000-0000-0000-000000000001', 'cdkhang@openlms.edu', '{"role":"student","name":"Khang"}'),
  ('0000d362-0000-0000-0000-000000000002', 'cdngan@openlms.edu', '{"role":"student","name":"Ngân"}'),
  ('0000d362-0000-0000-0000-000000000003', 'cdphuc@openlms.edu', '{"role":"student","name":"Phúc"}'),
  ('0000d362-0000-0000-0000-000000000004', 'cdtrang@openlms.edu', '{"role":"student","name":"Trang"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('cd-5a', '5A', 5, '0000d361-0000-0000-0000-000000000001'),
  ('cd-5b', '5B', 5, '0000d361-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'cd-5a' where id::text like '0000d362-%' and id <> '0000d362-0000-0000-0000-000000000004';
update v2.profiles set grade = 5, class_id = 'cd-5b' where id = '0000d362-0000-0000-0000-000000000004';
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload, tags) values
  ('cd-q1', 'MCQ', 5, 'tieng-viet', 'nhan-biet', '{"text":"Ếch con nở ra từ đâu?"}', '{"options":[{"id":"a","text":"Trứng"},{"id":"b","text":"Hạt"}]}', '{kn:tim}');
insert into v2.item_keys (item_id, key) values ('cd-q1', '{"correct":"a"}');

-- ---------- 1. Làm sạch ----------
select is(v2._reading_plan_clean('{"paged":true,"simple":"first","listen":"sai","hints":"x"}'),
  '{"warmup":true,"predict":true,"stops":true,"organizer":true,"ownQuestion":true,"paged":true,"simple":"first","listen":"offer","easy":false,"hints":true,"fluency":true}'::jsonb,
  'tùy chỉnh: giữ giá trị hợp lệ, phần còn lại như "đọc có hướng dẫn"');
select is(v2._reading_choice_clean('{"mode":"ho-tro","plan":{"paged":false}}'), '{"mode":"ho-tro"}'::jsonb, 'cách đọc có sẵn không mang phần tùy chỉnh');
select is(v2._reading_choice_clean('{"mode":"bay-bong"}'), null, 'cách đọc lạ → null');
select is(v2._reading_choice_clean('{"mode":"tuy-chinh","plan":{"listen":"off"}}') -> 'plan' ->> 'listen', 'off', 'tùy chỉnh: lưu từng phần');

-- ---------- 2. Thầy/cô đặt cách đọc ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d361-0000-0000-0000-000000000001","role":"authenticated"}', true);
create temporary table cd (k text, j jsonb) on commit drop;
grant all on cd to authenticated, service_role;
insert into cd select 'pk', v2.qpack_save('{"title":"Đọc hiểu: Vòng đời của ếch","subject":"tieng-viet","grade":5,"topics":["Đọc hiểu"],"itemIds":["cd-q1"]}');
insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, due_at, created_by, settings)
select 'cd-a1', 'qpack', j ->> 'id', 'Vòng đời của ếch', 'cd-5a', now() - interval '1 hour', now() + interval '3 days', '0000d361-0000-0000-0000-000000000001'::uuid, '{}'::jsonb
from cd where k = 'pk';
select is(v2.assignment_reading_get('cd-a1'), null, 'chưa đặt → null (theo bài đọc + hồ sơ em)');
insert into cd select 'cfg', v2.assignment_reading_save('cd-a1', '{
  "all": {"mode":"huong-dan"},
  "groups": [
    {"id":"g1","name":"  Nhóm   đọc chậm ","studentIds":["0000d362-0000-0000-0000-000000000002","0000d362-0000-0000-0000-000000000002","0000d362-0000-0000-0000-000000000004","x"],"choice":{"mode":"ho-tro"}},
    {"id":"g2","name":"","studentIds":["0000d362-0000-0000-0000-000000000002","0000d362-0000-0000-0000-000000000003"],"choice":{"mode":"doc-lap"}},
    {"id":"g3","name":"Trống","studentIds":[],"choice":{"mode":"doc-lap"}},
    {"id":"g4","name":"Lạ","studentIds":["0000d362-0000-0000-0000-000000000001"],"choice":{"mode":"bay"}}
  ]}'::jsonb);
select is((select jsonb_array_length(j -> 'groups') from cd where k = 'cfg'), 2, 'bỏ nhóm trống và nhóm có cách đọc lạ');
select is((select j -> 'groups' -> 0 -> 'studentIds' from cd where k = 'cfg'), '["0000d362-0000-0000-0000-000000000002"]'::jsonb,
  'nhóm 1: bỏ em trùng, em lớp khác, mã sai');
select is((select j -> 'groups' -> 1 -> 'studentIds' from cd where k = 'cfg'), '["0000d362-0000-0000-0000-000000000003"]'::jsonb,
  'mỗi em một nhóm: em đã ở nhóm trước thì không vào nhóm sau');
select is((select (j -> 'groups' -> 0 ->> 'name') || ' / ' || (j -> 'groups' -> 1 ->> 'name') from cd where k = 'cfg'), 'Nhóm đọc chậm / Nhóm 2', 'tên nhóm gọn, để trống → Nhóm N');
select ok((select (j ->> 'keepProfile')::boolean from cd where k = 'cfg'), 'mặc định giữ cách đọc riêng trong hồ sơ em');
select is(v2.assignment_reading_get('cd-a1') -> 'all', '{"mode":"huong-dan"}'::jsonb, 'đọc lại cách đọc đã lưu');

-- ---------- 3. Em nhận cách đọc của mình ----------
select set_config('request.jwt.claims', '{"sub":"0000d362-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.reading_plan_mine('cd-a1'), '{"choice":{"mode":"huong-dan"},"source":"ca-lop"}'::jsonb, 'em không ở nhóm nào → cách đọc cả lớp');
select throws_ok($$ select v2.assignment_reading_get('cd-a1') $$, '42501', null, 'em không xem được cách đọc của cả bài giao');
select throws_ok($$ select * from v2.assignment_reading $$, '42501', null, 'em không đọc thẳng bảng cách đọc');
select set_config('request.jwt.claims', '{"sub":"0000d362-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(v2.reading_plan_mine('cd-a1'), '{"choice":{"mode":"ho-tro"},"source":"nhom"}'::jsonb, 'em trong nhóm riêng → cách đọc của nhóm, không có tên nhóm');
select set_config('request.jwt.claims', '{"sub":"0000d362-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select v2.reading_plan_mine('cd-a1') $$, 'P0002', null, 'em lớp khác không thấy bài giao');

-- ---------- 4. Cách đọc riêng trong hồ sơ em ----------
reset role;
update v2.profiles set settings = settings || '{"readingMode":{"mode":"tuy-chinh","plan":{"listen":"auto","predict":false}}}'::jsonb
where id = '0000d362-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d362-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.reading_plan_mine('cd-a1') ->> 'source', 'ho-so', 'em có cách đọc riêng → giữ cách của em');
select is(v2.reading_plan_mine('cd-a1') -> 'choice' -> 'plan' ->> 'listen', 'auto', 'cách đọc riêng đã làm sạch');
select set_config('request.jwt.claims', '{"sub":"0000d361-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.assignment_reading_save('cd-a1', '{"all":{"mode":"doc-lap"},"keepProfile":false}') -> 'groups', '[]'::jsonb, 'đổi: cả lớp đọc độc lập, bỏ nhóm');
select set_config('request.jwt.claims', '{"sub":"0000d362-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.reading_plan_mine('cd-a1'), '{"choice":{"mode":"doc-lap"},"source":"ca-lop"}'::jsonb, 'bỏ "giữ cách đọc riêng" → em đọc như cả lớp');

-- ---------- 5. Quyền thầy/cô, về mặc định ----------
select set_config('request.jwt.claims', '{"sub":"0000d361-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.assignment_reading_save('cd-a1', '{"all":{"mode":"ho-tro"}}') $$, 'P0002', null, 'thầy/cô lớp khác không đổi được');
select set_config('request.jwt.claims', '{"sub":"0000d361-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.assignment_reading_save('cd-a1', '{}') -> 'all', '{"mode":"theo-bai"}'::jsonb, 'về mặc định');
reset role;
select is((select count(*)::int from v2.assignment_reading where assignment_id = 'cd-a1'), 0, 'mặc định thì không giữ dòng nào');

select * from finish();
rollback;
