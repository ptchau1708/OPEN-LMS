-- pgTAP: SQL 48 — tên, màu lông, hạng và đồ cao cấp của linh vật (migration 20261228000001_v2_linh_vat_cua_em.sql).
--   G1 GV 3A · G2 GV 3B · A, B HS 3A · C HS 3B · Q quản trị
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(68);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000048-0000-0000-0000-000000000001', 'lv-gv1@test.local', '{"role":"teacher","name":"Cô Hoa"}'),
  ('00000048-0000-0000-0000-000000000002', 'lv-gv2@test.local', '{"role":"teacher","name":"Thầy Tú"}'),
  ('00000048-0000-0000-0000-000000000009', 'lv-qt@test.local', '{"role":"admin","name":"Quản trị"}'),
  ('00000048-0000-0000-0000-00000000000a', 'lvan@openlms.edu', '{"role":"student","name":"Nguyễn An"}'),
  ('00000048-0000-0000-0000-00000000000b', 'lvbinh@openlms.edu', '{"role":"student","name":"Trần Bình"}'),
  ('00000048-0000-0000-0000-00000000000c', 'lvchi@openlms.edu', '{"role":"student","name":"Lê Chi"}');
update v2.profiles set role = 'admin' where id = '00000048-0000-0000-0000-000000000009';
insert into v2.classes (id, name, grade, teacher_id) values
  ('lv-3a', '3A', 3, '00000048-0000-0000-0000-000000000001'), ('lv-3b', '3B', 3, '00000048-0000-0000-0000-000000000002');
update v2.profiles set grade = 3, class_id = 'lv-3a' where id in ('00000048-0000-0000-0000-00000000000a', '00000048-0000-0000-0000-00000000000b');
update v2.profiles set grade = 3, class_id = 'lv-3b' where id = '00000048-0000-0000-0000-00000000000c';

-- Bảng khớp với app (packages/contracts/src/badges.ts, linhvat.ts; đối chiếu chéo ở packages/data/src/__tests__/linhVat.test.ts).
select is((select string_agg(id || min_stars, ' ' order by position) from v2.mascot_ranks), 'dong50 bac150 vang350 kim-cuong700 huyen-thoai1200', '5 hạng, mốc sao tăng dần');
select is((select count(*)::int from v2.shop_items where rank_id is not null and price = 0), 15, '15 món cao cấp, giá 0');
select is((select count(*)::int from (select 1 from v2.shop_items where rank_id is not null group by rank_id having count(distinct slot) = 3) z), 5, 'Mỗi hạng đủ: lưng, tay, hào quang');
select throws_ok($$ insert into v2.shop_items (id, slot, name, price) values ('x', 'back', 'x', 0) $$, '23514', null, 'Món thường không được giá 0');

-- An 60 sao (hạng Đồng), Bình 5 sao, Chi 0 sao.
select v2._award('00000048-0000-0000-0000-00000000000a', 60, 60, 0, 'x', 'bonus', null, 'lv:a', null);
select v2._award('00000048-0000-0000-0000-00000000000b', 5, 5, 0, 'x', 'bonus', null, 'lv:b', null);

-- ===================== An =====================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000048-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select is((v2.get_shop() -> 'pro' ->> 'stars')::int, 60, 'Tủ đồ có tổng sao');
select is((v2.get_shop() -> 'pro' -> 'ranks' ->> 'vang')::int, 350, 'Tủ đồ có mốc của các hạng');
select is(v2.get_shop() -> 'pro' -> 'unlocked', '["nghe", "shiba", "panda", "capybara", "koala"]'::jsonb, 'Tủ đồ có các bạn đã mở');
select is(v2.mascot_save(auth.uid(), '{"name":"  Tí   Nâu "}') -> 'pro' -> 'names', '{"nghe":"Tí Nâu"}'::jsonb, 'Em đặt tên, bỏ khoảng trắng thừa');
select is(v2.mascot_save(auth.uid(), '{"companion":"shiba","name":"Mochi Đỏ","skin":"dao"}') -> 'pro' -> 'names', '{"nghe":"Tí Nâu","shiba":"Mochi Đỏ"}'::jsonb, 'Mỗi bạn một tên');
select is((select companion || (skins ->> 'shiba') from v2.passports where user_id = auth.uid()), 'shibadao', 'Đổi bạn và màu lông cùng lúc');
select is(v2.set_companion('nghe') -> 'names' ->> 'nghe', 'Tí Nâu', 'Đổi bạn ở Hộ chiếu trả về cả tên');
select is(v2.mascot_save(auth.uid(), '{"name":""}') -> 'pro' -> 'names', '{"shiba":"Mochi Đỏ"}'::jsonb, 'Để trống thì lấy lại tên gốc');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"Tên này dài hơn hai mươi chữ cái"}') $$, '22023', null, 'Tên quá dài');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"<b>Tí</b>"}') $$, '22023', null, 'Tên có kí hiệu lạ');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"a]b"}') $$, '22023', null, 'Tên có ngoặc vuông');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"1 2 3"}') $$, '22023', null, 'Tên chỉ có số');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"Tí 0912345"}') $$, '22023', null, 'Tên chứa số điện thoại');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"Đồ Ngu"}') $$, '22023', 'Tên này chưa phù hợp. Chọn tên khác nhé!', 'Chặn từ xấu');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"n g.u"}') $$, '22023', null, 'Chặn cả khi viết rời');
select lives_ok($$ select v2.mascot_save(auth.uid(), '{"name":"Nguyệt Ngủ-Nướng 2"}') $$, 'Không chặn nhầm chữ gần giống');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"companion":"lacda"}') $$, '42501', null, 'Chưa mở bạn này');
select is((select v2.mascot_save(auth.uid(), '{"mascot":"panda","name":"Mập"}') #>> '{pro,names,panda}') || (select companion from v2.passports where user_id = auth.uid()), 'Mậpnghe', 'Đặt tên cho bạn khác mà không đổi bạn đồng hành');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"mascot":"lacda","name":"Sa"}') $$, '42501', null, 'Không đặt tên cho bạn chưa mở');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"companion":"khunglong"}') $$, '42501', null, 'Bạn không có thật');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"nameLocked":false}') $$, '42501', null, 'Em không tự mở khoá tên');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"skin":"vang"}') $$, '42501', 'Màu này mở ở hạng Vàng.', 'Màu hạng Vàng chưa mở');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"skin":"xxx"}') $$, '22023', null, 'Màu không có thật');
select is(v2.mascot_save(auth.uid(), '{"skin":"dong"}') -> 'pro' -> 'skins' ->> 'nghe', 'dong', 'Màu hạng Đồng đã mở');
select is(v2.mascot_save(auth.uid(), '{"skin":"goc"}') -> 'pro' -> 'skins', '{"shiba":"dao"}'::jsonb, 'Về màu gốc');
select throws_ok($$ select v2.mascot_save(auth.uid(), '[]') $$, '22023', null, 'Dữ liệu sai dạng');
-- đồ cao cấp
select is(v2.equip_item('back', 'back-cape') -> 'outfit' ->> 'back', 'back-cape', 'Đủ hạng Đồng: mặc áo choàng');
select ok(v2.get_shop() -> 'owned' ? 'back-cape', 'Món đã mặc thành của em');
select throws_ok($$ select v2.equip_item('back', 'back-angel') $$, '42501', 'Món này mở ở hạng Vàng. Học thêm để nhận sao nhé!', 'Chưa đủ hạng thì không mặc được');
select throws_ok($$ select v2.equip_item('hand', 'back-cape') $$, '22023', null, 'Sai chỗ mặc');
select throws_ok($$ select v2.buy_item('back-angel') $$, '22023', null, 'Không đổi đồ cao cấp bằng hoa');
select is((v2.buy_item('hat-crown') ->> 'coins')::int, 20, 'Đồ thường đổi bằng hoa');
select is((v2.get_shop() -> 'pro' ->> 'stars')::int, 60, 'Đổi hoa lấy đồ không làm tụt hạng');
select is(v2.mascot_save(auth.uid(), '{"outfit":{"hat":"hat-crown","hand":"hand-flag","back":null}}') -> 'outfit', '{"hat":"hat-crown","hand":"hand-flag"}'::jsonb, 'Lưu nhiều món một lần');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"Mới","outfit":{"back":"back-dragon"}}') $$, '42501', null, 'Một món sai thì không lưu gì');
select ok(not (v2.get_shop() -> 'pro' -> 'names' @> '{"nghe":"Mới"}'), '… tên vẫn như cũ');
select throws_ok($$ select v2.mascot_gift(auth.uid(), 'back-dragon') $$, '42501', null, 'Em không tự tặng mình');
select throws_ok($$ select v2.mascot_of('00000048-0000-0000-0000-00000000000b') $$, '42501', null, 'Không xem tủ đồ của bạn');
select throws_ok($$ select v2.mascot_save('00000048-0000-0000-0000-00000000000b', '{"name":"Tí"}') $$, '42501', null, 'Không đổi linh vật của bạn');
select throws_ok($$ select v2.class_mascots('lv-3a') $$, '42501', null, 'Học sinh không xem cả lớp');
select throws_ok($$ update v2.passports set names = '{"nghe":"Hack"}' $$, '42501', null, 'Không ghi thẳng vào bảng');
select throws_ok($$ update v2.mascot_ranks set min_stars = 1 $$, '42501', null, 'Không sửa mốc hạng');
select throws_ok($$ select v2_private.mascot_wear(auth.uid(), 'back', 'back-dragon') $$, '42501', null, 'Không gọi được hàm bên trong');

-- ===================== Cô Hoa (3A) =====================
select set_config('request.jwt.claims', '{"sub":"00000048-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(jsonb_array_length(v2.class_mascots('lv-3a')), 2, 'Cô thấy linh vật cả lớp');
select is((select x ->> 'name' from jsonb_array_elements(v2.class_mascots('lv-3a')) x where x ->> 'userId' like '%00a'), 'Nguyệt Ngủ-Nướng 2', 'Có tên em đặt');
select throws_ok($$ select v2.class_mascots('lv-3b') $$, '42501', null, 'Lớp khác thì không');
select throws_ok($$ select v2.mascot_save('00000048-0000-0000-0000-00000000000c', '{"name":"Tí"}') $$, '42501', null, 'Không đổi của em lớp khác');
select is(v2.mascot_save('00000048-0000-0000-0000-00000000000b', '{"name":"Bông","nameLocked":true}') -> 'pro' ->> 'nameLocked', 'true', 'Cô đặt tên hộ và khoá tên');
select throws_ok($$ select v2.mascot_save('00000048-0000-0000-0000-00000000000b', '{"outfit":{"back":"back-cape"}}') $$, '42501', null, 'Em chưa đủ hạng: cô phải tặng, không mặc thẳng');
select ok(v2.mascot_gift('00000048-0000-0000-0000-00000000000b', 'back-dragon') -> 'pro' -> 'gifts' ? 'back-dragon', 'Cô tặng món hạng cao');
select throws_ok($$ select v2.mascot_gift('00000048-0000-0000-0000-00000000000b', 'back-dragon') $$, '23505', null, 'Không tặng trùng');
select throws_ok($$ select v2.mascot_gift('00000048-0000-0000-0000-00000000000a', 'aura-star') $$, '23505', null, 'Món em đã mở thì không cần tặng');
select throws_ok($$ select v2.mascot_gift('00000048-0000-0000-0000-00000000000a', 'hat-crown', true) $$, '22023', null, 'Không lấy lại đồ em tự đổi');
select is(v2.mascot_save('00000048-0000-0000-0000-00000000000b', '{"outfit":{"back":"back-dragon"}}') -> 'outfit' ->> 'back', 'back-dragon', 'Tặng rồi thì mặc được');

-- ===================== Bình =====================
select set_config('request.jwt.claims', '{"sub":"00000048-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from v2.notifications where user_id = auth.uid() and title = 'Quà cho bạn đồng hành: Cánh rồng lửa'), 1, 'Em nhận được thông báo có quà');
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"Khác"}') $$, '42501', null, 'Tên đang khoá');
select lives_ok($$ select v2.mascot_save(auth.uid(), '{"skin":"tim"}') $$, 'Khoá tên vẫn đổi màu lông được');

-- ===================== lấy lại quà, tắt Tủ đồ, quản trị đổi mốc =====================
select set_config('request.jwt.claims', '{"sub":"00000048-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(v2.mascot_gift('00000048-0000-0000-0000-00000000000b', 'back-dragon', true) -> 'outfit', '{}'::jsonb, 'Lấy lại quà: món đang mặc cũng tháo ra');
reset role;
insert into v2.access_rules (who, who_id, key, allow) values ('lop', 'lv-3a', 'cua-hang', false);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000048-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select v2.mascot_save(auth.uid(), '{"name":"Tí"}') $$, '42501', 'Thầy/cô chưa mở phần này cho em.', 'Tủ đồ đang tắt thì em không đổi được');
select set_config('request.jwt.claims', '{"sub":"00000048-0000-0000-0000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select v2.admin_site_save('ranks', '[{"id":"dong","stars":200}]') $$, '22023', 'Hạng sau phải cần nhiều sao hơn hạng trước.', 'Mốc hạng phải tăng dần');
select lives_ok($$ select v2.admin_site_save('ranks', '[{"id":"dong","stars":100}]') $$, 'Quản trị nâng mốc hạng Đồng');
select lives_ok($$ select v2.admin_site_save('shop', '[{"id":"back-cape","name":"Áo choàng đỏ","price":0,"active":false}]') $$, 'Quản trị đổi tên, ẩn món cao cấp');
select is((select name || price || active from v2.shop_items where id = 'back-cape'), 'Áo choàng đỏ0false', 'Bảng món đổi theo');
select is(v2.mascot_save('00000048-0000-0000-0000-00000000000a', '{"outfit":{"back":"back-cape"}}') -> 'outfit' ->> 'back', 'back-cape', 'Nâng mốc, ẩn món: em đã có thì vẫn mặc được');
select * from finish();
rollback;
