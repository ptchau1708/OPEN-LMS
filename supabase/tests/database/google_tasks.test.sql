-- pgTAP: SQL 38 — Google Tasks trên Tổng quan GV: email Google quản trị đăng kí, kết nối (token) chỉ máy chủ đọc.
-- Chạy: supabase test db  |  tools/run-db-tests.sh [--plain]
--   A quản trị 0000d381..01 · T1 GV 0000d381..02 · T2 GV 0000d381..03 · S HS 0000d382..01
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(20);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000d381-0000-0000-0000-000000000001', 'gt-admin@gmail.com', '{"role":"admin","name":"Quản trị"}'),
  ('0000d381-0000-0000-0000-000000000002', 'gt-thu@openlms.edu', '{"role":"teacher","name":"Cô Thu"}'),
  ('0000d381-0000-0000-0000-000000000003', 'Gt.Lan@Truong.edu.vn', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000d382-0000-0000-0000-000000000001', 'gt-khang@openlms.edu', '{"role":"student","name":"Khang"}');
update v2.profiles set role = 'admin' where id = '0000d381-0000-0000-0000-000000000001';

-- Kết nối có sẵn của T1 (Edge Function ghi bằng service role).
insert into v2.google_task_links (user_id, google_email, refresh_token) values
  ('0000d381-0000-0000-0000-000000000002', 'co.thu@gmail.com', 'v1.aaaaaaaaaaaa.bbbbbbbbbbbb'),
  ('0000d381-0000-0000-0000-000000000003', 'gt.lan@truong.edu.vn', 'v1.cccccccccccc.dddddddddddd');

-- ---------- 1. Bảng ----------
select ok((select relrowsecurity from pg_class where oid = 'v2.google_task_links'::regclass), 'google_task_links bật RLS');
select ok((select relrowsecurity from pg_class where oid = 'v2.google_emails'::regclass), 'google_emails bật RLS');
select is((select count(*)::int from pg_policies where schemaname = 'v2' and tablename in ('google_task_links', 'google_emails')), 0,
  'không có policy nào: chỉ máy chủ (service role) đọc / ghi');

-- ---------- 2. GV không thấy token, không tự đăng kí email ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0000d381-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select refresh_token from v2.google_task_links $$, '42501', null, 'GV không đọc được bảng kết nối (kể cả của mình)');
select throws_ok($$ select email from v2.google_emails $$, '42501', null, 'GV không đọc thẳng bảng email Google');
select throws_ok($$ select v2.google_email_set('0000d381-0000-0000-0000-000000000002', 'tu.dat@gmail.com') $$, '42501', null,
  'GV không tự đăng kí email Google');
select throws_ok($$ select v2.google_email_list() $$, '42501', null, 'GV không xem danh sách email Google');

-- HS cũng vậy
select set_config('request.jwt.claims', '{"sub":"0000d382-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select v2.google_email_list() $$, '42501', null, 'HS không xem danh sách email Google');

-- ---------- 3. Quản trị ----------
select set_config('request.jwt.claims', '{"sub":"0000d381-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from jsonb_array_elements(v2.google_email_list()) e where e ->> 'userId' like '0000d381-%'), 3,
  'danh sách có quản trị + 2 GV, không có HS');
select is((select e ->> 'loginEmail' from jsonb_array_elements(v2.google_email_list()) e where e ->> 'userId' = '0000d381-0000-0000-0000-000000000003'),
  'gt.lan@truong.edu.vn', 'email đăng nhập được viết thường');
select throws_ok($$ select v2.google_email_set('0000d382-0000-0000-0000-000000000001', 'khang@gmail.com') $$, '22023', null,
  'không đăng kí email Google cho HS');
select throws_ok($$ select v2.google_email_set('0000d381-0000-0000-0000-000000000002', 'co thu@gmail') $$, '22023', null,
  'email sai dạng bị từ chối');

-- Đăng kí đúng email đang kết nối → giữ kết nối
select is(v2.google_email_set('0000d381-0000-0000-0000-000000000002', '  Co.Thu@Gmail.com ') ->> 'registeredEmail', 'co.thu@gmail.com',
  'email được làm sạch (bỏ khoảng trắng, viết thường)');
reset role;
select is((select count(*)::int from v2.google_task_links where user_id = '0000d381-0000-0000-0000-000000000002'), 1,
  'đăng kí trùng email đang kết nối → kết nối vẫn giữ');

-- Đổi sang email khác → kết nối cũ bị gỡ
set local role authenticated;
select lives_ok($$ select v2.google_email_set('0000d381-0000-0000-0000-000000000002', 'thu.gv@truong.edu.vn') $$, 'quản trị đổi email Google của cô Thu');
select is((select e ->> 'registeredEmail' from jsonb_array_elements(v2.google_email_list()) e where e ->> 'userId' = '0000d381-0000-0000-0000-000000000002'),
  'thu.gv@truong.edu.vn', 'quản trị thấy email mới');
reset role;
select is((select count(*)::int from v2.google_task_links where user_id = '0000d381-0000-0000-0000-000000000002'), 0,
  'đổi email Google → kết nối bằng tài khoản cũ bị gỡ');

-- Xoá đăng kí → không còn dòng; kết nối của GV khác không bị đụng
set local role authenticated;
select lives_ok($$ select v2.google_email_set('0000d381-0000-0000-0000-000000000002', '') $$, 'quản trị xoá đăng kí (để trống)');
reset role;
select is((select count(*)::int from v2.google_emails where user_id = '0000d381-0000-0000-0000-000000000002'), 0, 'xoá đăng kí → bỏ email');
select is((select count(*)::int from v2.google_task_links where user_id = '0000d381-0000-0000-0000-000000000003'), 1,
  'kết nối của cô Lan còn nguyên');

select * from finish();
rollback;
