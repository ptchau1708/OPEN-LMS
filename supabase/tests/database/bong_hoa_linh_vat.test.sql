-- pgTAP: SQL 56 — bông hoa thay cho xu, ba linh vật mở sẵn, thầy/cô mở tặng linh vật.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(23);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f561-0000-0000-0000-000000000001', 'bh-gv@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000f561-0000-0000-0000-000000000002', 'bh-gv2@test.local', '{"role":"teacher","name":"Thầy Minh"}'),
  ('0000f561-0000-0000-0000-000000000009', 'bh-admin@test.local', '{"role":"teacher","name":"Hiệu trưởng"}'),
  ('0000f562-0000-0000-0000-000000000001', 'bhan@openlms.edu', '{"role":"student","name":"An"}');
update v2.profiles set role = 'admin' where id = '0000f561-0000-0000-0000-000000000009';
insert into v2.classes (id, name, grade, teacher_id) values ('bh-5a', '5A', 5, '0000f561-0000-0000-0000-000000000001'), ('bh-5b', '5B', 5, '0000f561-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'bh-5a' where id = '0000f562-0000-0000-0000-000000000001';
insert into v2.class_members (class_id, user_id, role) values ('bh-5a', '0000f562-0000-0000-0000-000000000001', 'student');

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('v2', 'v2_private') and p.prosrc ~* '(^|[ (])xu[ .,!:)]'), 0, 'không còn hàm nào nói "xu"');
select is((select unlocked from v2.passports where user_id = '0000f562-0000-0000-0000-000000000001'), array['nghe', 'shiba', 'panda'], 'em mới có sẵn ba linh vật');
select is((select array_agg(id order by position) from v2.mascots where unlock_stars = 0), array['nghe', 'shiba', 'panda'], 'đúng ba bạn mở sẵn');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000f562-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.set_companion('panda') ->> 'companion', 'panda', 'chưa có sao nào em vẫn đổi được linh vật');
select is(v2.set_companion('shiba') ->> 'companion', 'shiba', 'đổi qua lại được');
select throws_ok($$ select v2.set_companion('capybara') $$, '42501', null, 'bạn thứ tư cần 20 sao');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"companion":"lacda"}') $$, '42501', null, 'em không tự mở bạn chưa đủ sao');
select throws_ok($$ select v2.buy_item('hat-party') $$, 'P0001', 'Em cần thêm 15 bông hoa nữa nhé. Học thêm để nhận sao và hoa!', 'thiếu hoa thì báo số hoa còn thiếu');
select throws_ok($$ select v2.equip_item('hat', 'hat-party') $$, '42501', 'Em cần đổi hoa lấy món này trước nhé.', 'chưa đổi thì chưa mặc được');

reset role;
select is(v2._award('0000f562-0000-0000-0000-000000000001', 20, 0, 0, 'x', 'bonus', null, 'bh:1', null) -> 'newlyUnlocked', '["capybara"]'::jsonb, 'đủ 20 sao thì chỉ báo một bạn mới');
set local role authenticated;
select is((v2.buy_item('hat-party') ->> 'coins')::int, 5, '20 sao kèm 20 bông hoa, đổi mũ còn 5');
select is((v2.get_shop() -> 'pro' ->> 'stars')::int, 20, 'đổi đồ không mất sao');
reset role;
select is((select reason from v2.reward_ledger where user_id = '0000f562-0000-0000-0000-000000000001' and source_type = 'shop'), 'Đổi hoa lấy: Mũ sinh nhật', 'sổ thưởng ghi "đổi hoa"');

-- Thầy/cô mở tặng
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000f561-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select v2.mascot_save('0000f562-0000-0000-0000-000000000001', '{"companion":"lacda"}') $$, '42501', null, 'thầy/cô lớp khác không mở tặng được');
select set_config('request.jwt.claims', '{"sub":"0000f561-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.mascot_save('0000f562-0000-0000-0000-000000000001', '{"companion":"rong"}') $$, '42501', null, 'linh vật không có thì báo lỗi');
select throws_ok($$ select v2.mascot_save('0000f562-0000-0000-0000-000000000001', '{"companion":"lacda","name":"a@b"}') $$, '22023', null, 'tên sai thì không mở tặng nửa chừng');
select is(v2.mascot_save('0000f562-0000-0000-0000-000000000001', '{"companion":"lacda","name":"Sa Mạc"}') #>> '{pro,names,lacda}', 'Sa Mạc', 'thầy/cô mở tặng và đặt tên luôn');
select is(v2.mascot_of('0000f562-0000-0000-0000-000000000001') -> 'pro' -> 'unlocked', '["nghe", "shiba", "panda", "capybara", "lacda"]'::jsonb, 'bạn được tặng nằm trong danh sách đã mở');
select lives_ok($$ select v2.mascot_save('0000f562-0000-0000-0000-000000000001', '{"companion":"lacda"}') $$, 'lưu lại lần nữa không sao');
reset role;
select is((select count(*)::int from v2.notifications where user_id = '0000f562-0000-0000-0000-000000000001' and title = 'Em có linh vật mới!'), 1, 'em nhận đúng một thông báo');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000f562-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.set_companion('nghe') ->> 'companion', 'nghe', 'em đổi về bạn cũ được');
select is(v2.set_companion('lacda') ->> 'companion', 'lacda', 'rồi chọn lại bạn được tặng');
select set_config('request.jwt.claims', '{"sub":"0000f561-0000-0000-0000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select v2.admin_site_save('shop', '[{"id":"hat-party","name":"Mũ","price":0}]') $$, '22023', 'Mỗi món cần từ 1 đến 9999 bông hoa.', 'quản trị ghi số hoa sai thì báo rõ');
select * from finish();
rollback;
