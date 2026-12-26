-- pgTAP: câu hỏi, gói, bài đọc riêng của người tạo; chia sẻ thì cả trường dùng được, không sửa, không xoá (SQL 45).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(94);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000d501-0000-0000-0000-000000000001', 'cs-a@test.local', '{"role":"teacher","name":"Cô An"}'),
  ('0000d501-0000-0000-0000-000000000002', 'cs-b@test.local', '{"role":"teacher","name":"Thầy Bình"}'),
  ('0000d501-0000-0000-0000-000000000003', 'cs-c@test.local', '{"role":"teacher","name":"Cô Chi"}'),
  ('0000d501-0000-0000-0000-000000000009', 'cs-qt@test.local', '{"role":"teacher","name":"Quản trị"}'),
  ('0000d502-0000-0000-0000-000000000001', 'cs-ha@test.local', '{"role":"student","name":"Em Ánh"}'),
  ('0000d502-0000-0000-0000-000000000002', 'cs-hb@test.local', '{"role":"student","name":"Em Bách"}'),
  ('0000d503-0000-0000-0000-000000000001', 'cs-ph@test.local', '{"role":"parent","name":"Mẹ Ánh"}');
insert into v2.profiles (id, role, name, username) values
  ('0000d501-0000-0000-0000-000000000001', 'teacher', 'Cô An', 'cs.a'),
  ('0000d501-0000-0000-0000-000000000002', 'teacher', 'Thầy Bình', 'cs.b'),
  ('0000d501-0000-0000-0000-000000000003', 'teacher', 'Cô Chi', 'cs.c'),
  ('0000d501-0000-0000-0000-000000000009', 'admin', 'Quản trị', 'cs.qt'),
  ('0000d502-0000-0000-0000-000000000001', 'student', 'Em Ánh', 'cs.ha'),
  ('0000d502-0000-0000-0000-000000000002', 'student', 'Em Bách', 'cs.hb'),
  ('0000d503-0000-0000-0000-000000000001', 'parent', 'Mẹ Ánh', 'cs.ph')
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username;
insert into v2.classes (id, name, grade, teacher_id) values
  ('cs-5a', '5A', 5, '0000d501-0000-0000-0000-000000000001'), ('cs-5b', '5B', 5, '0000d501-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'cs-5a' where id = '0000d502-0000-0000-0000-000000000001';
update v2.profiles set grade = 5, class_id = 'cs-5b' where id = '0000d502-0000-0000-0000-000000000002';
insert into v2.guardian_links (parent_id, student_id) values ('0000d503-0000-0000-0000-000000000001', '0000d502-0000-0000-0000-000000000001');
-- Cô An 8 câu, thầy Bình 1 câu, 1 câu mẫu chung (không có chủ).
insert into v2.items (id, type, grade, subject, prompt, payload, owner_id)
select 'cs-a' || n, 'MCQ', 5, 'toan', jsonb_build_object('text', 'Câu A' || n), '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}', '0000d501-0000-0000-0000-000000000001'
from generate_series(1, 8) n;
insert into v2.items (id, type, grade, subject, prompt, payload, owner_id) values
  ('cs-b1', 'MCQ', 5, 'toan', '{"text":"Câu B1"}', '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}', '0000d501-0000-0000-0000-000000000002'),
  ('cs-mau', 'MCQ', 5, 'toan', '{"text":"Câu mẫu"}', '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}', null);
insert into v2.item_keys (item_id, key) select id, '{"correct":["a"]}' from v2.items where id like 'cs-%';
insert into v2.skills (code, subject, grade, strand, topic, text, short) values ('QA5.CS.1', 'toan', 5, 'TAM-THOI', 'Mạch', 'Kĩ năng', 'KN') on conflict (code) do nothing;
insert into v2.item_skills (item_id, skill_code, position) values ('cs-a1', 'QA5.CS.1', 0), ('cs-b1', 'QA5.CS.1', 0);

create temporary table cs (k text primary key, j jsonb) on commit drop;
grant all on cs to authenticated;
create function pg_temp.la(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', case p when 'an' then '0000d501-0000-0000-0000-000000000001' when 'binh' then '0000d501-0000-0000-0000-000000000002'
    when 'chi' then '0000d501-0000-0000-0000-000000000003' when 'qt' then '0000d501-0000-0000-0000-000000000009' when 'anh' then '0000d502-0000-0000-0000-000000000001'
    when 'bach' then '0000d502-0000-0000-0000-000000000002' when 'me' then '0000d503-0000-0000-0000-000000000001' end, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.thay() returns text language sql as $$ select coalesce(string_agg(replace(id, 'cs-', ''), ',' order by id), '') from v2.items where id like 'cs-%' $$;
create function pg_temp.lay(variadic p text[]) returns text language sql as $$
  select coalesce(string_agg(replace(x ->> 'id', 'cs-', ''), ',' order by x ->> 'id'), '') from jsonb_array_elements(v2.get_items(p)) x $$;
create function pg_temp.goi(p_title text, variadic p text[]) returns jsonb language sql as $$
  select jsonb_build_object('title', p_title, 'subject', 'toan', 'grade', 5, 'topics', '["Số thập phân"]'::jsonb, 'itemIds', to_jsonb(p)) $$;

-- ---------- mặc định cá nhân ----------
set local role authenticated;
select pg_temp.la('an');
select is(pg_temp.thay(), 'a1,a2,a3,a4,a5,a6,a7,a8,mau', 'cô An thấy câu của mình và câu mẫu chung');
select pg_temp.la('binh');
select is(pg_temp.thay(), 'b1,mau', 'thầy Bình KHÔNG thấy câu riêng của cô An');
select is((select count(*)::int from v2.item_keys where item_id like 'cs-a%'), 0, 'không thấy đáp án câu riêng của người khác');
select is((select string_agg(item_id, ',') from v2.item_skills where item_id like 'cs-%'), 'cs-b1', 'không thấy mã câu riêng của người khác qua bảng kĩ năng');
select is(pg_temp.lay('cs-a1', 'cs-b1', 'cs-mau'), 'b1,mau', 'lấy theo mã cũng không ra câu riêng của người khác');
select pg_temp.la('qt');
select is(pg_temp.thay(), 'a1,a2,a3,a4,a5,a6,a7,a8,b1,mau', 'quản trị thấy mọi câu');
select is(pg_temp.lay('cs-a1', 'cs-b1'), 'a1,b1', 'quản trị mở được mọi câu');
select pg_temp.la('an');
select is((v2.save_item('{"id":"cs-a9","type":"MCQ","grade":5,"subject":"toan","prompt":{"text":"Câu A9"},"payload":{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]},"key":{"correct":["a"]},"shared":true}'::jsonb)) ->> 'id', 'cs-a9', 'lưu câu mới');
select is((select shared from v2.items where id = 'cs-a9'), false, 'câu mới lưu mặc định là riêng');
select is(v2.get_items(array['cs-a1']) -> 0 -> 'ownerId', to_jsonb('0000d501-0000-0000-0000-000000000001'::text), 'giáo viên lấy câu kèm người soạn');
select is(v2.get_items(array['cs-a1']) -> 0 -> 'key', '{"correct":["a"]}'::jsonb, 'câu của mình có đáp án');

-- ---------- học sinh tự luyện: câu chung + câu của thầy cô dạy lớp em ----------
select pg_temp.la('anh');
select is(pg_temp.thay(), 'a1,a2,a3,a4,a5,a6,a7,a8,a9,mau', 'em lớp cô An tự luyện bằng câu của cô An và câu chung');
select is((select count(*)::int from v2.item_keys), 0, 'học sinh không đọc được đáp án');
select pg_temp.la('bach');
select is(pg_temp.thay(), 'b1,mau', 'em lớp khác không gặp câu riêng của cô An');
select pg_temp.la('me');
select is(pg_temp.thay(), 'a1,a2,a3,a4,a5,a6,a7,a8,a9,mau', 'phụ huynh thấy như con');
reset role;
select is((select array_agg(x order by x) <@ array['cs-b1', 'cs-mau'] from unnest(v2._duel_pick_items('0000d502-0000-0000-0000-000000000002', 5, 'toan')) x where x like 'cs-%'), true, 'đấu trường của lớp 5B không lấy câu riêng của cô An');
select ok((select count(*) from unnest(v2._duel_pick_items('0000d502-0000-0000-0000-000000000001', 5, 'toan')) x where x like 'cs-a%') > 0, 'đấu trường của lớp 5A lấy câu của cô An');

-- ---------- chia sẻ từng câu ----------
set local role authenticated;
select pg_temp.la('an');
insert into cs select 's1', v2.bank_share('cau', array['cs-a1', 'cs-a2', 'cs-b1', 'cs-ma'], true);
select is((select j -> 'done' from cs where k = 's1'), '["cs-a1","cs-a2"]'::jsonb, 'chia sẻ được câu của mình');
select is((select (select string_agg(x, ',' order by x) from jsonb_array_elements_text(j -> 'denied') x) from cs where k = 's1'), 'cs-b1,cs-ma', 'câu của người khác, câu không có thì báo lại');
select pg_temp.la('binh');
select is(pg_temp.thay(), 'a1,a2,b1,mau', 'thầy Bình thấy câu cô An vừa chia sẻ');
select is(v2.get_items(array['cs-a1']) -> 0 -> 'key', '{"correct":["a"]}'::jsonb, 'câu được chia sẻ có đáp án để dùng');
select is((select string_agg(x ->> 'name', ',' order by x ->> 'name') from jsonb_array_elements(v2.bank_authors()) x where x ->> 'name' in ('Cô An', 'Thầy Bình', 'Cô Chi')), 'Cô An,Thầy Bình', 'có tên người soạn');
-- chỉ dùng: không sửa, không xoá
with u as (update v2.items set tags = '{x}' where id in ('cs-a1', 'cs-a2') returning id) select is(count(*)::int, 0, 'người nhận không sửa được câu') from u;
with u as (update v2.items set shared = false where id = 'cs-a1' returning id) select is(count(*)::int, 0, 'người nhận không đổi được chia sẻ') from u;
with d as (delete from v2.items where id in ('cs-a1', 'cs-a2') returning id) select is(count(*)::int, 0, 'người nhận không xoá được câu') from d;
select throws_ok($$ select v2.save_item('{"id":"cs-a1","type":"MCQ","grade":5,"subject":"toan","prompt":{"text":"Sửa trộm"},"payload":{}}') $$, '42501', null, 'người nhận không lưu đè được câu');
with u as (update v2.item_keys set key = '{"correct":["b"]}' where item_id = 'cs-a1' returning item_id) select is(count(*)::int, 0, 'người nhận không sửa được đáp án') from u;
select throws_ok($$ insert into v2.item_skills (item_id, skill_code, position) values ('cs-a2', 'QA5.CS.1', 0) $$, '42501', null, 'người nhận không đổi được kĩ năng');
select is(v2.bank_share('cau', array['cs-a1'], false) -> 'done', '[]'::jsonb, 'người nhận không tắt chia sẻ được');
-- dùng: đưa vào gói của mình
insert into cs select 'pb', v2.qpack_save(pg_temp.goi('Gói của Bình', 'cs-b1', 'cs-a1'));
select is((select j -> 'itemIds' from cs where k = 'pb'), '["cs-b1","cs-a1"]'::jsonb, 'đưa câu được chia sẻ vào gói của mình');
select is((select j ->> 'shared' from cs where k = 'pb'), 'false', 'gói mới mặc định là riêng');
select throws_ok(format('select v2.qpack_save(%L::jsonb)', pg_temp.goi('Gói lén', 'cs-a3')), '42501', null, 'không đưa câu riêng của người khác vào gói');
select throws_ok(format('select v2.qpack_save(%L::jsonb)', (select j from cs where k = 'pb') || '{"itemIds":["cs-b1","cs-a1","cs-a4"]}'), '42501', null, 'sửa gói cũng không thêm được câu riêng của người khác');
select lives_ok($$ insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, created_by)
  select 'cs-gb', 'qpack', j ->> 'id', 'Ôn B', 'cs-5b', now() - interval '1 hour', '0000d501-0000-0000-0000-000000000002' from cs where k = 'pb' $$, 'giao gói có câu được chia sẻ');
select lives_ok($$ select v2.arena_pool_add('cs-5b', array['cs-a1']) $$, 'đưa câu được chia sẻ vào đấu trường');
select throws_ok($$ select v2.arena_pool_add('cs-5b', array['cs-a5']) $$, '42501', null, 'không đưa câu riêng của người khác vào đấu trường');
select lives_ok($$ select v2.onthi_set_save('{"style":"tn","title":"Luyện B","grade":5,"subject":"toan","itemIds":["cs-a2","cs-b1"],"minutes":10,"points":1}') $$, 'đưa câu được chia sẻ vào bài luyện');
select throws_ok($$ select v2.onthi_set_save('{"style":"tn","title":"Lén","grade":5,"subject":"toan","itemIds":["cs-a6"],"minutes":10,"points":1}') $$, '42501', null, 'không đưa câu riêng của người khác vào bài luyện');
select throws_ok($$ select v2.cup_create('{"classId":"cs-5b","title":"Giải","subject":"toan","source":"picked","questions":3,"itemIds":["cs-a5","cs-a6","cs-a7"]}') $$, '42501', null, 'không lấy câu riêng của người khác mở giải');
select pg_temp.la('an');
select is(v2.bank_usage('cau', array['cs-a1', 'cs-a2']), '{"uses":2,"teachers":["Thầy Bình"]}'::jsonb, 'cô An biết câu của mình đang được thầy Bình dùng ở 2 chỗ');
select pg_temp.la('binh');
select is(v2.bank_usage('cau', array['cs-a1']), '{"uses":0,"teachers":[]}'::jsonb, 'người khác không hỏi được câu không phải của mình');

-- ---------- thôi chia sẻ: không dùng mới, chỗ đã dùng vẫn chạy ----------
select pg_temp.la('an');
select is(v2.bank_share('cau', array['cs-a1', 'cs-a2'], false) -> 'done', '["cs-a1","cs-a2"]'::jsonb, 'thôi chia sẻ');
select pg_temp.la('binh');
select is(pg_temp.thay(), 'b1,mau', 'câu thôi chia sẻ biến mất khỏi ngân hàng của thầy Bình');
select is(pg_temp.lay('cs-a1', 'cs-a2', 'cs-a3'), 'a1,a2', 'câu đã dùng trong gói, bài luyện của thầy Bình vẫn mở được; câu chưa dùng thì không');
select lives_ok(format('select v2.qpack_save(%L::jsonb)', (select j from cs where k = 'pb') || '{"title":"Gói của Bình 2"}'), 'gói đã có câu đó vẫn lưu lại được');
select lives_ok($$ select v2.arena_pool_add('cs-5b', array['cs-b1']) $$, 'bộ câu đấu trường đã có câu đó vẫn thêm câu khác được');
select throws_ok(format('select v2.qpack_save(%L::jsonb)', pg_temp.goi('Gói mới', 'cs-a1')), '42501', null, 'không đưa vào gói mới nữa');
select pg_temp.la('bach');
select is((select string_agg(x ->> 'id', ',' order by x ->> 'id') from jsonb_array_elements(v2.qpack_start('cs-gb') -> 'items') x), 'cs-a1,cs-b1', 'học sinh vẫn làm được bài đã giao, đủ câu');
select is(pg_temp.lay('cs-a1'), 'a1', 'học sinh vẫn xem lại được câu trong bài đã làm');

-- ---------- chia sẻ gói ----------
select pg_temp.la('an');
insert into cs select 'pa', v2.qpack_save(pg_temp.goi('Gói của An', 'cs-a3', 'cs-a4'));
insert into cs select 'pa2', v2.qpack_save(pg_temp.goi('Gói 2 của An', 'cs-a4', 'cs-a5'));
select pg_temp.la('binh');
select is((select string_agg(x ->> 'title', ',' order by x ->> 'title') from jsonb_array_elements(v2.qpack_list('toan', 5)) x), 'Gói của Bình 2', 'không thấy gói riêng của cô An');
select throws_ok(format('select v2.qpack_get(%L)', (select j ->> 'id' from cs where k = 'pa')), 'P0002', null, 'không mở được gói riêng của cô An');
select throws_ok($$ insert into v2.assignments (target_type, target_id, title, class_id, created_by) select 'qpack', j ->> 'id', 'Lén', 'cs-5b', '0000d501-0000-0000-0000-000000000002' from cs where k = 'pa' $$, '42501', null, 'không giao được gói riêng của cô An');
select is(v2.bank_share('goi', array[(select j ->> 'id' from cs where k = 'pa')], true) -> 'done', '[]'::jsonb, 'không tự chia sẻ gói của người khác');
select pg_temp.la('an');
select is(v2.bank_share('goi', array[(select j ->> 'id' from cs where k = 'pa'), (select j ->> 'id' from cs where k = 'pa2')], true) -> 'denied', '[]'::jsonb, 'chia sẻ hai gói một lần');
select pg_temp.la('binh');
select is((select string_agg(x ->> 'title' || '/' || (x ->> 'createdByName') || '/' || (x ->> 'shared'), ',' order by x ->> 'title') from jsonb_array_elements(v2.qpack_list('toan', 5)) x),
  'Gói 2 của An/Cô An/true,Gói của An/Cô An/true,Gói của Bình 2/Thầy Bình/false', 'thấy gói cô An chia sẻ kèm tên cô');
select is(pg_temp.thay(), 'a3,a4,a5,b1,mau', 'câu trong gói đã chia sẻ dùng được trong ngân hàng');
select throws_ok(format('select v2.qpack_save(%L::jsonb)', (select j from cs where k = 'pa') || '{"title":"Sửa trộm"}'), '42501', null, 'người nhận không sửa được gói');
select throws_ok(format('select v2.qpack_delete(%L)', (select j ->> 'id' from cs where k = 'pa')), '42501', null, 'người nhận không xoá được gói');
select lives_ok($$ insert into v2.assignments (id, target_type, target_id, title, class_id, open_at, created_by)
  select 'cs-ga', 'qpack', j ->> 'id', 'Ôn A', 'cs-5b', now() - interval '1 hour', '0000d501-0000-0000-0000-000000000002' from cs where k = 'pa' $$, 'giao được gói cô An chia sẻ');
select pg_temp.la('an');
select throws_like(format('select v2.qpack_delete(%L)', (select j ->> 'id' from cs where k = 'pa')), '%Thầy Bình%', 'chủ gói xoá thì được báo ai đang giao');
select is(v2.bank_usage('goi', array[(select j ->> 'id' from cs where k = 'pa')]), '{"uses":1,"teachers":["Thầy Bình"]}'::jsonb, 'biết gói đang được ai giao');
select is(v2.bank_share('cau', array['cs-a4'], false) -> 'viaPack', '["cs-a4"]'::jsonb, 'thôi chia sẻ một câu còn nằm trong gói đang chia sẻ: báo lại');
-- thôi chia sẻ một gói: câu a4 còn ở gói kia
select is(v2.bank_share('goi', array[(select j ->> 'id' from cs where k = 'pa')], false) -> 'done' ->> 0, (select j ->> 'id' from cs where k = 'pa'), 'thôi chia sẻ một gói');
select pg_temp.la('binh');
select is(pg_temp.thay(), 'a4,a5,b1,mau', 'câu còn ở gói khác đang chia sẻ thì vẫn thấy');
select is((select jsonb_array_length(v2.qpack_list())), 2, 'gói thôi chia sẻ không còn trong danh sách');
select is(v2.qpack_get((select (j ->> 'id')::uuid from cs where k = 'pa')) ->> 'title', 'Gói của An', 'gói đã giao cho lớp mình vẫn mở được để theo dõi');
select is(pg_temp.lay('cs-a3'), 'a3', 'câu trong gói đã giao vẫn mở được');
select lives_ok($$ update v2.assignments set due_at = now() + interval '2 days' where id = 'cs-ga' $$, 'bài đã giao vẫn đổi hạn được');
select pg_temp.la('chi');
select is(pg_temp.lay('cs-a3'), '', 'người chưa dùng thì không mở được nữa');
select pg_temp.la('bach');
select is(jsonb_array_length(v2.qpack_start('cs-ga') -> 'items'), 2, 'học sinh vẫn làm được gói đã giao');
-- sửa danh sách câu của gói đang chia sẻ; xoá gói
select pg_temp.la('an');
select lives_ok(format('select v2.qpack_save(%L::jsonb)', (select j from cs where k = 'pa2') || '{"itemIds":["cs-a5","cs-a6"]}'), 'chủ gói đổi câu trong gói đang chia sẻ');
select pg_temp.la('chi');
select is(pg_temp.thay(), 'a5,a6,mau', 'câu bỏ khỏi gói thì thôi chia sẻ, câu thêm vào thì chia sẻ');
select pg_temp.la('an');
select lives_ok(format('select v2.qpack_delete(%L)', (select j ->> 'id' from cs where k = 'pa2')), 'chủ xoá gói đang chia sẻ mà chưa ai giao');
select pg_temp.la('chi');
select is(pg_temp.thay(), 'mau', 'xoá gói thì câu trở lại riêng');

-- ---------- bài giảng, đề kiểm tra ----------
create function pg_temp.bai(p_id text, p_ten text, variadic p text[]) returns jsonb language sql as $$
  select jsonb_build_object('id', p_id, 'title', p_ten, 'subject', 'toan', 'grade', 5, 'status', 'draft', 'slides',
    (select jsonb_agg(jsonb_build_object('id', 's' || n, 'layout', 'activity', 'itemId', x) order by n) from unnest(p) with ordinality u(x, n))) $$;
create function pg_temp.de(variadic p text[]) returns jsonb language sql as $$
  select jsonb_build_object('A', (select jsonb_agg(jsonb_build_object('itemId', x, 'points', 1)) from unnest(p) x), 'B', '[]'::jsonb) $$;
select pg_temp.la('an');
select v2.bank_share('cau', array['cs-a6'], true) is not null;
select v2.save_lesson(pg_temp.bai('cs-la', 'Bài của An', 'cs-a5') || '{"status":"published"}') is not null;
select pg_temp.la('binh');
select lives_ok($$ select v2.save_lesson(pg_temp.bai('cs-lb', 'Bài của Bình', 'cs-a6', 'cs-b1')) $$, 'đưa câu được chia sẻ vào bài giảng');
select throws_ok($$ select v2.save_lesson(pg_temp.bai('cs-lx', 'Bài lén', 'cs-a8')) $$, '42501', null, 'không đưa câu riêng của người khác vào bài giảng');
select throws_ok($$ select v2.save_lesson(pg_temp.bai('cs-lb', 'Bài của Bình', 'cs-a6', 'cs-a8')) $$, '42501', null, 'sửa bài giảng cũng không thêm được câu riêng của người khác');
select throws_ok($$ select v2.save_lesson(jsonb_set(pg_temp.bai('cs-lx', 'Bài lén', 'cs-b1'), '{slides,0,video}', '{"questions":[{"itemId":"cs-a8","at":3}]}')) $$, '42501', null, 'câu hỏi trong video cũng xét');
select is(pg_temp.lay('cs-a8'), '', 'câu riêng vẫn không mở được');
select lives_ok($$ insert into v2.exams (id, title, subject, grade, class_id, paper, open_at, close_at) values ('cs-e1', 'Đề B', 'toan', 5, 'cs-5b', pg_temp.de('cs-a6', 'cs-b1'), now(), now() + interval '1 day') $$, 'ra đề có câu được chia sẻ');
select throws_ok($$ insert into v2.exams (id, title, subject, grade, class_id, paper, open_at, close_at) values ('cs-e2', 'Đề lén', 'toan', 5, 'cs-5b', pg_temp.de('cs-a8'), now(), now() + interval '1 day') $$, '42501', null, 'không ra đề bằng câu riêng của người khác');
select throws_ok($$ update v2.exams set paper = pg_temp.de('cs-a6', 'cs-a8') where id = 'cs-e1' $$, '42501', null, 'sửa đề cũng không thêm được câu riêng của người khác');
select lives_ok($$ select v2.save_lesson(pg_temp.bai('cs-lb2', 'Nhân bản bài của An', 'cs-a5')) $$, 'nhân bản bài giảng của trường thì các câu đi theo');
select pg_temp.la('an');
select v2.bank_share('cau', array['cs-a6'], false) is not null;
select pg_temp.la('binh');
select lives_ok($$ select v2.save_lesson(pg_temp.bai('cs-lb', 'Bài của Bình, sửa', 'cs-b1', 'cs-a6')) $$, 'thôi chia sẻ rồi: bài giảng đang dùng vẫn sửa, lưu được');
select lives_ok($$ insert into v2.exams (id, title, subject, grade, class_id, paper, open_at, close_at) values ('cs-e1', 'Đề B2', 'toan', 5, 'cs-5b', pg_temp.de('cs-b1', 'cs-a6'), now(), now() + interval '1 day')
  on conflict (id) do update set title = excluded.title, paper = excluded.paper $$, 'đề đang dùng vẫn sửa, lưu được');
select is(pg_temp.lay('cs-a6', 'cs-a8'), 'a6', 'câu trong bài giảng, đề của mình vẫn mở được; câu khác thì không');
select pg_temp.la('chi');
select throws_ok($$ select v2.save_lesson(pg_temp.bai('cs-lc', 'Bài của Chi', 'cs-a6')) $$, '42501', null, 'người chưa dùng thì không dùng mới được nữa');

-- ---------- bài đọc ----------
select pg_temp.la('an');
insert into cs select 'ps', v2.passage_save('{"title":"Bài đọc của An","body":"Một đoạn văn.","subject":"tieng-viet","grade":5,"itemIds":["cs-a7"]}');
select pg_temp.la('binh');
select is(jsonb_array_length(v2.passage_list()), 0, 'bài đọc mặc định là riêng');
select pg_temp.la('an');
select is(jsonb_array_length(v2.bank_share('bai-doc', array[(select j ->> 'id' from cs where k = 'ps')], true) -> 'done'), 1, 'chia sẻ bài đọc');
select pg_temp.la('binh');
select is((select x ->> 'title' || '/' || (x ->> 'shared') from jsonb_array_elements(v2.passage_list()) x) || '/' || pg_temp.lay('cs-a7'), 'Bài đọc của An/true/a7', 'thấy bài đọc và câu của bài');
select throws_ok(format('select v2.passage_delete(%L)', (select j ->> 'id' from cs where k = 'ps')), '42501', null, 'người nhận không xoá được bài đọc');

-- chỉ chia sẻ gói có câu đọc hiểu: bài đọc đi theo
select pg_temp.la('an');
select v2.passage_save('{"title":"Bài đọc 2","body":"Đoạn hai.","subject":"tieng-viet","grade":5,"itemIds":["cs-a8"]}') is not null;
select v2.bank_share('goi', array[(v2.qpack_save(pg_temp.goi('Gói đọc hiểu', 'cs-a8'))) ->> 'id'], true) is not null;
select pg_temp.la('binh');
select is((select string_agg(x ->> 'title', ',' order by x ->> 'title') from jsonb_array_elements(v2.passage_list()) x), 'Bài đọc 2,Bài đọc của An', 'chia sẻ gói đọc hiểu thì bài đọc đi theo');

-- xoá tài khoản người soạn: câu riêng không thành câu chung, gói đã chia sẻ vẫn dùng được
select pg_temp.la('qt');
reset role;
select lives_ok($$ delete from v2.profiles where id = '0000d501-0000-0000-0000-000000000001' $$, 'xoá hồ sơ người soạn không vướng');
set local role authenticated;
select pg_temp.la('binh');
select is(pg_temp.thay() || '|' || jsonb_array_length(v2.qpack_list()), 'a7,a8,b1,mau|2', 'còn thấy đúng câu trong gói, bài đọc đã chia sẻ');

select * from finish();
rollback;
