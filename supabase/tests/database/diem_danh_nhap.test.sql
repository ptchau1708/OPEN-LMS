-- pgTAP: nhập điểm danh nhiều buổi một lần (tệp Excel). App ghi bằng một lệnh upsert vào v2.attendance, đúng như saveAttendanceDays:
-- ai được ghi, buổi đã có thì đổi chứ không thêm dòng, phụ huynh chỉ nhận tin của hôm nay và hôm qua. docs/DIEM_DANH.md
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(12);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000dd01-0000-0000-0000-000000000001', 'dd-gv1@test.local', '{"role":"teacher","name":"Cô Một"}'),
  ('0000dd01-0000-0000-0000-000000000002', 'dd-gv2@test.local', '{"role":"teacher","name":"Thầy Hai"}'),
  ('0000dd01-0000-0000-0000-000000000009', 'dd-qt@test.local', '{"role":"teacher","name":"Quản trị"}'),
  ('0000dd02-0000-0000-0000-000000000001', 'dda@openlms.edu', '{"role":"student","name":"An"}'),
  ('0000dd02-0000-0000-0000-000000000002', 'ddb@openlms.edu', '{"role":"student","name":"Bình"}'),
  ('0000dd03-0000-0000-0000-000000000001', '0902000001@parent.test', '{"role":"parent","name":"Mẹ An"}');
update v2.profiles set role = 'admin' where id = '0000dd01-0000-0000-0000-000000000009';
insert into v2.classes (id, name, grade, teacher_id) values
  ('dd-4a', '4A', 4, '0000dd01-0000-0000-0000-000000000001'),
  ('dd-4b', '4B', 4, '0000dd01-0000-0000-0000-000000000002');
update v2.profiles set grade = 4, class_id = 'dd-4a' where id in ('0000dd02-0000-0000-0000-000000000001', '0000dd02-0000-0000-0000-000000000002');
insert into v2.guardian_links (parent_id, student_id, relation) values ('0000dd03-0000-0000-0000-000000000001', '0000dd02-0000-0000-0000-000000000001', 'Mẹ');

-- Đúng lệnh app gửi: 21 buổi, hôm nay lùi về trước; em An vắng cả 21 buổi, em Bình có mặt.
create function pg_temp.nhap(p_status text) returns void language sql as $$
  insert into v2.attendance (class_id, date, student_id, status, updated_at)
  select 'dd-4a', v2.today_vn() - n, s.id, case when s.id = '0000dd02-0000-0000-0000-000000000001' then p_status else 'co-mat' end, now()
  from generate_series(0, 20) n, (values ('0000dd02-0000-0000-0000-000000000001'::uuid), ('0000dd02-0000-0000-0000-000000000002'::uuid)) s(id)
  on conflict (class_id, date, student_id) do update set status = excluded.status, updated_at = excluded.updated_at
$$;
grant execute on function pg_temp.nhap(text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000dd01-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select pg_temp.nhap('vang-co-phep') $$, '42501', null, 'GV lớp khác không nhập được');
select set_config('request.jwt.claims', '{"sub":"0000dd02-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select pg_temp.nhap('co-mat') $$, '42501', null, 'HS không nhập được');
select set_config('request.jwt.claims', '{"sub":"0000dd03-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select pg_temp.nhap('co-mat') $$, '42501', null, 'PH không nhập được');

select set_config('request.jwt.claims', '{"sub":"0000dd01-0000-0000-0000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select pg_temp.nhap('vang-co-phep') $$, 'GV của lớp nhập 21 buổi một lần');
select is((select count(*)::int from v2.attendance where class_id = 'dd-4a'), 42, 'đủ 21 buổi × 2 em');
reset role;
select is((select count(*)::int from v2.notifications where user_id = '0000dd03-0000-0000-0000-000000000001' and kind = 'ph-chuyen-can'), 2, 'PH chỉ nhận tin của hôm nay và hôm qua, không nhận 21 tin');

set local role authenticated;
select lives_ok($$ select pg_temp.nhap('vang-co-phep') $$, 'nhập lại đúng tệp đó');
reset role;
select is((select count(*)::int from v2.attendance where class_id = 'dd-4a'), 42, 'nhập lại không thêm dòng');
select is((select count(*)::int from v2.notifications where user_id = '0000dd03-0000-0000-0000-000000000001' and kind = 'ph-chuyen-can'), 2, 'nhập lại không báo PH lần nữa');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000dd01-0000-0000-0000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select pg_temp.nhap('co-mat') $$, 'quản trị nhập được cho mọi lớp');
select is((select count(*)::int from v2.attendance where class_id = 'dd-4a' and status = 'co-mat'), 42, 'buổi đã có được đổi theo tệp');
select set_config('request.jwt.claims', '{"sub":"0000dd01-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from v2.attendance where class_id = 'dd-4a'), 0, 'GV lớp khác không xem được để thống kê hay xuất tệp');

select * from finish();
rollback;
