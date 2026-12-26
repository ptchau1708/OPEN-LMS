-- pgTAP: chuyển nhiều câu sang kĩ năng, học kì, môn khác — đúng các lệnh app gửi (SupabaseDataSource.setItemPlaces), đúng quyền.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(17);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000045-0000-0000-0000-000000000001', 'c-a@test.local', '{"role":"teacher","name":"Cô A"}'),
  ('00000045-0000-0000-0000-000000000002', 'c-b@test.local', '{"role":"teacher","name":"Thầy B"}'),
  ('00000045-0000-0000-0000-000000000011', 'c-hs@test.local', '{"role":"student","name":"Em C"}');
insert into v2.profiles (id, role, name, username, grade) values
  ('00000045-0000-0000-0000-000000000001', 'teacher', 'Cô A', 'c.a', null),
  ('00000045-0000-0000-0000-000000000002', 'teacher', 'Thầy B', 'c.b', null),
  ('00000045-0000-0000-0000-000000000011', 'student', 'Em C', 'c.hs', 5)
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username, grade = excluded.grade;
insert into v2.skills (code, subject, grade, strand, topic, text, short) values
  ('QA5.THU.CU', 'toan', 5, 'TAM-THOI', 'Mạch cũ', 'Kĩ năng cũ', 'Cũ'), ('QA5.THU.MOI', 'khoa-hoc', 5, 'TAM-THOI', 'Mạch mới', 'Kĩ năng mới', 'Mới')
on conflict (code) do nothing;
insert into v2.items (id, type, grade, subject, difficulty, prompt, payload, tags, owner_id) values
  ('q45-1', 'MCQ', 5, 'toan', 'nhan-biet', '{"text":"Câu 1"}', '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}', '{hk:1,onthi:tn}', '00000045-0000-0000-0000-000000000001'),
  ('q45-2', 'MCQ', 5, 'toan', null, '{"text":"Câu 2"}', '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}', '{}', '00000045-0000-0000-0000-000000000001'),
  ('q45-b', 'MCQ', 5, 'toan', null, '{"text":"Câu của B"}', '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}', '{hk:1}', '00000045-0000-0000-0000-000000000002'),
  ('q45-mau', 'MCQ', 5, 'toan', null, '{"text":"Câu mẫu chung"}', '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}', '{}', null);
insert into v2.item_keys (item_id, key) values ('q45-1', '{"correct":["a"]}'), ('q45-2', '{"correct":["b"]}');
insert into v2.item_skills (item_id, skill_code, position) values ('q45-1', 'QA5.THU.CU', 0), ('q45-2', 'QA5.THU.CU', 0), ('q45-b', 'QA5.THU.CU', 0);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000045-0000-0000-0000-000000000001","role":"authenticated"}', true);
-- Chuyển cả bốn câu: chỉ hai câu của mình được đổi, hai câu kia không báo lỗi mà bị bỏ qua (app đọc danh sách trả về để báo lại).
with u as (update v2.items set subject = 'khoa-hoc', grade = 5, difficulty = 'van-dung', skill = null, tags = '{hk:2}'
  where id in ('q45-1', 'q45-2', 'q45-b', 'q45-mau') returning id) select is(string_agg(id, ',' order by id), 'q45-1,q45-2', 'chỉ đổi được câu của mình') from u;
select lives_ok($$ insert into v2.item_skills (item_id, skill_code, position) values ('q45-1', 'QA5.THU.MOI', 0), ('q45-2', 'QA5.THU.MOI', 0)
  on conflict (item_id, skill_code) do update set position = excluded.position $$, 'gắn kĩ năng mới');
select lives_ok($$ insert into v2.item_skills (item_id, skill_code, position) values ('q45-1', 'QA5.THU.MOI', 0)
  on conflict (item_id, skill_code) do update set position = excluded.position $$, 'gắn lại lần nữa không lỗi trùng');
select lives_ok($$ delete from v2.item_skills where item_id in ('q45-1', 'q45-2') and skill_code not in ('QA5.THU.MOI') $$, 'bỏ kĩ năng cũ');
select is((select string_agg(item_id || '=' || skill_code, ',' order by item_id) from v2.item_skills where item_id like 'q45-%'), 'q45-1=QA5.THU.MOI,q45-2=QA5.THU.MOI', 'kĩ năng đúng (câu riêng của người khác thì không thấy)');
select is((select string_agg(subject || '|' || grade || '|' || difficulty || '|' || array_to_string(tags, ' '), ',' order by id) from v2.items where id in ('q45-1', 'q45-2')), 'khoa-hoc|5|van-dung|hk:2,khoa-hoc|5|van-dung|hk:2', 'môn, lớp, mức độ, học kì mới');
select is((select string_agg(key ->> 'correct', ',' order by item_id) from v2.item_keys where item_id in ('q45-1', 'q45-2')), '["a"],["b"]', 'đáp án còn nguyên');
select is((select prompt ->> 'text' from v2.items where id = 'q45-1'), 'Câu 1', 'đề bài còn nguyên');
-- Hoàn tác: ghi lại chỗ cũ.
with u as (update v2.items set subject = 'toan', grade = 5, difficulty = 'nhan-biet', skill = null, tags = '{hk:1,onthi:tn}' where id in ('q45-1') returning id) select is(count(*)::int, 1, 'hoàn tác ghi lại chỗ cũ') from u;
-- Không gắn, không gỡ được kĩ năng cho câu của người khác, câu mẫu chung.
select throws_ok($$ insert into v2.item_skills (item_id, skill_code, position) values ('q45-b', 'QA5.THU.MOI', 0) $$, '42501', null, 'không gắn kĩ năng vào câu người khác');
select throws_ok($$ insert into v2.item_skills (item_id, skill_code, position) values ('q45-mau', 'QA5.THU.MOI', 0) $$, '42501', null, 'không gắn kĩ năng vào câu mẫu chung');
with d as (delete from v2.item_skills where item_id = 'q45-b' returning 1) select is(count(*)::int, 0, 'không gỡ kĩ năng câu người khác') from d;
select throws_ok($$ update v2.items set grade = 6 where id = 'q45-1' $$, '23514', null, 'lớp ngoài 1–5 bị chặn');
select throws_ok($$ update v2.items set owner_id = '00000045-0000-0000-0000-000000000002' where id = 'q45-1' $$, '42501', null, 'không đẩy câu sang tên người khác');
-- Học sinh không chuyển được câu nào.
select set_config('request.jwt.claims', '{"sub":"00000045-0000-0000-0000-000000000011","role":"authenticated"}', true);
with u as (update v2.items set tags = '{hk:2}' where id like 'q45-%' returning id) select is(count(*)::int, 0, 'học sinh không đổi được câu') from u;
select throws_ok($$ insert into v2.item_skills (item_id, skill_code, position) values ('q45-1', 'QA5.THU.CU', 0) $$, '42501', null, 'học sinh không gắn được kĩ năng');
reset role;
select is((select array_to_string(i.tags, ' ') || '|' || s.skill_code from v2.items i join v2.item_skills s on s.item_id = i.id where i.id = 'q45-b'), 'hk:1|QA5.THU.CU', 'câu của thầy B không đổi');

select * from finish();
rollback;
