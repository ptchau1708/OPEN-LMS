-- pgTAP: Ứng dụng riêng của giáo viên (migration 20261222000002_v2_ung_dung_rieng.sql).
--   AD admin …f1-01 · T1 GV dạy ur-5a …f2-01 · T2 GV dạy ur-5b …f2-02 · S1 HS ur-5a …f3-01 · S2 HS ur-5b …f3-02 · P1 phụ huynh S1 …f4-01
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(38);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values
  ('000000f1-0000-0000-0000-000000000001', 'ur-admin@test.local', '{"role":"admin"}', '{"role":"admin","name":"Quản trị"}'),
  ('000000f2-0000-0000-0000-000000000001', 'ur-gv1@test.local', '{"role":"teacher"}', '{"role":"teacher","name":"Cô Thu"}'),
  ('000000f2-0000-0000-0000-000000000002', 'ur-gv2@test.local', '{"role":"teacher"}', '{"role":"teacher","name":"Thầy Nam"}'),
  ('000000f3-0000-0000-0000-000000000001', 'uran@openlms.edu', '{"role":"student"}', '{"role":"student","name":"An"}'),
  ('000000f3-0000-0000-0000-000000000002', 'urbinh@openlms.edu', '{"role":"student"}', '{"role":"student","name":"Bình"}'),
  ('000000f4-0000-0000-0000-000000000001', 'ur-ph@test.local', '{"role":"parent"}', '{"role":"parent","name":"Mẹ An"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('ur-5a', '5A', 5, '000000f2-0000-0000-0000-000000000001'),
  ('ur-5b', '5B', 5, '000000f2-0000-0000-0000-000000000002');
insert into v2.class_members (class_id, user_id, role) values
  ('ur-5a', '000000f3-0000-0000-0000-000000000001', 'student'),
  ('ur-5b', '000000f3-0000-0000-0000-000000000002', 'student');

create function pg_temp.lti(p_cid text) returns jsonb language sql as $$
  select jsonb_build_object('clientId', p_cid, 'deploymentId', '1', 'loginUrl', 'https://app.vn/login', 'launchUrl', 'https://app.vn/launch', 'jwksUrl', 'https://app.vn/jwks') $$;
create function pg_temp.la(p_uid text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true) $$;
create function pg_temp.thay() returns text language sql as $$
  select coalesce(string_agg(x ->> 'id', ',' order by x ->> 'id'), '') from jsonb_array_elements(v2.list_lti_tools()) x $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
-- ===================== Quản trị: app chung =====================
select pg_temp.la('000000f1-0000-0000-0000-000000000001');
select lives_ok($$ insert into v2.external_apps (id, name, lti, created_by) values ('chung', 'App chung', pg_temp.lti('cid-chung-001'), auth.uid()) $$, 'quản trị thêm app chung');
select is((select scope from v2.external_apps where id = 'chung'), 'school', 'mặc định là app chung của trường');

-- ===================== GV 1: app riêng =====================
select pg_temp.la('000000f2-0000-0000-0000-000000000001');
select lives_ok($$ insert into v2.external_apps (id, name, lti, scope, created_by) values ('cua-thu', 'App cô Thu', pg_temp.lti('cid-thu-0001'), 'teacher', auth.uid()) $$, 'giáo viên thêm app của mình');
select throws_ok($$ insert into v2.external_apps (id, name, lti, created_by) values ('thu-chung', 'X', pg_temp.lti('cid-thu-0002'), auth.uid()) $$, '42501', null, 'giáo viên không thêm được app chung');
select throws_ok($$ insert into v2.external_apps (id, name, lti, scope, created_by) values ('thu-ho', 'X', pg_temp.lti('cid-thu-0003'), 'teacher', '000000f2-0000-0000-0000-000000000002') $$, '42501', null, 'không thêm app đứng tên người khác');
select throws_ok($$ insert into v2.external_apps (id, name, lti, scope, created_by) values ('thu-vo', 'X', pg_temp.lti('cid-thu-0004'), 'teacher', null) $$, '42501', null, 'app riêng phải có người thêm');
select throws_ok($$ insert into v2.external_apps (id, name, lti, scope, created_by, allowed_origins) values ('thu-origin', 'X', pg_temp.lti('cid-thu-0005'), 'teacher', auth.uid(), array['https://app.vn']) $$, '23514', null, 'app riêng không dùng được mã nhúng (nhận phiên đăng nhập)');
select throws_ok($$ insert into v2.external_apps (id, name, scope, created_by) values ('thu-khong-lti', 'X', 'teacher', auth.uid()) $$, '23514', null, 'app riêng phải có cấu hình LTI');
select is((select string_agg(id, ',') from v2.external_apps), 'cua-thu', 'giáo viên chỉ đọc cấu hình app của mình');
select lives_ok($$ update v2.external_apps set name = 'App cô Thu (sửa)' where id = 'cua-thu' $$, 'giáo viên sửa app của mình');
select is((select name from v2.external_apps where id = 'cua-thu'), 'App cô Thu (sửa)', 'đã lưu tên mới');
select throws_ok($$ update v2.external_apps set scope = 'school' where id = 'cua-thu' $$, '42501', null, 'không tự đổi thành app chung');
select throws_ok($$ update v2.external_apps set created_by = '000000f2-0000-0000-0000-000000000002' where id = 'cua-thu' $$, '42501', null, 'không chuyển app sang người khác');
with u as (update v2.external_apps set name = 'Hỏng' where id = 'chung' returning 1) select is((select count(*)::int from u), 0, 'không sửa được app chung');
with d as (delete from v2.external_apps where id = 'chung' returning 1) select is((select count(*)::int from d), 0, 'không xóa được app chung');
select is(pg_temp.thay(), 'chung,cua-thu', 'người thêm thấy app chung và app của mình');
select is((select x ->> 'scope' from jsonb_array_elements(v2.list_lti_tools()) x where x ->> 'id' = 'cua-thu'), 'teacher', 'danh sách ghi rõ app riêng');

-- ===================== GV 2 =====================
select pg_temp.la('000000f2-0000-0000-0000-000000000002');
select is(pg_temp.thay(), 'chung', 'giáo viên khác không thấy app riêng');
select is((select count(*)::int from v2.external_apps), 0, 'giáo viên khác không đọc được cấu hình');
with u as (update v2.external_apps set name = 'Hỏng' where id = 'cua-thu' returning 1) select is((select count(*)::int from u), 0, 'giáo viên khác không sửa được');
with d as (delete from v2.external_apps where id = 'cua-thu' returning 1) select is((select count(*)::int from d), 0, 'giáo viên khác không xóa được');

-- ===================== HS, phụ huynh =====================
select pg_temp.la('000000f3-0000-0000-0000-000000000001');
select is(pg_temp.thay(), 'chung,cua-thu', 'học sinh lớp người thêm dạy thấy app');
select is((select count(*)::int from v2.external_apps), 0, 'học sinh không đọc thẳng bảng');
select throws_ok($$ insert into v2.external_apps (id, name, lti, scope, created_by) values ('hs-app', 'X', pg_temp.lti('cid-hs-00001'), 'teacher', auth.uid()) $$, '42501', null, 'học sinh không thêm được app');
select ok(v2.get_external_app('cua-thu') is null, 'trang “Đăng nhập bằng OPEN-EDU” không nhận app riêng');
select pg_temp.la('000000f3-0000-0000-0000-000000000002');
select is(pg_temp.thay(), 'chung', 'học sinh lớp khác không thấy');
select pg_temp.la('000000f4-0000-0000-0000-000000000001');
select throws_ok($$ insert into v2.external_apps (id, name, lti, scope, created_by) values ('ph-app', 'X', pg_temp.lti('cid-ph-00001'), 'teacher', auth.uid()) $$, '42501', null, 'phụ huynh không thêm được app');

-- Dạy cùng lớp 5B → học sinh 5B thấy; thôi dạy → hết thấy.
reset role;
insert into v2.class_members (class_id, user_id, role) values ('ur-5b', '000000f2-0000-0000-0000-000000000001', 'teacher');
set local role authenticated;
select pg_temp.la('000000f3-0000-0000-0000-000000000002');
select is(pg_temp.thay(), 'chung,cua-thu', 'giáo viên dạy cùng lớp: học sinh lớp đó thấy');
reset role;
delete from v2.class_members where class_id = 'ur-5b' and user_id = '000000f2-0000-0000-0000-000000000001';

-- ===================== Quản trị tắt app riêng =====================
set local role authenticated;
select pg_temp.la('000000f1-0000-0000-0000-000000000001');
select is((select count(*)::int from v2.external_apps), 2, 'quản trị thấy mọi app');
select throws_ok($$ update v2.external_apps set admin_off = true where id = 'cua-thu' $$, '23514', null, 'quản trị khóa thì app phải tắt');
select lives_ok($$ update v2.external_apps set admin_off = true, enabled = false where id = 'cua-thu' $$, 'quản trị tắt app riêng');
select pg_temp.la('000000f2-0000-0000-0000-000000000001');
with u as (update v2.external_apps set enabled = true, admin_off = false where id = 'cua-thu' returning 1) select is((select count(*)::int from u), 0, 'giáo viên không tự bật lại');
with d as (delete from v2.external_apps where id = 'cua-thu' returning 1) select is((select count(*)::int from d), 0, 'giáo viên không xóa app đang bị khóa');
select is((select admin_off from v2.external_apps where id = 'cua-thu'), true, 'giáo viên vẫn thấy app của mình bị quản trị tắt');
select is(pg_temp.thay(), 'chung', 'app bị tắt không còn trong danh sách mở');
select pg_temp.la('000000f1-0000-0000-0000-000000000001');
select lives_ok($$ update v2.external_apps set admin_off = false, enabled = true, scope = 'school' where id = 'cua-thu' $$, 'quản trị chuyển app riêng thành app chung');
select pg_temp.la('000000f3-0000-0000-0000-000000000002');
select is(pg_temp.thay(), 'chung,cua-thu', 'thành app chung thì cả trường thấy');
select pg_temp.la('000000f2-0000-0000-0000-000000000001');
select is((select count(*)::int from v2.external_apps), 0, 'thành app chung thì người thêm không sửa được nữa');

select * from finish();
rollback;
