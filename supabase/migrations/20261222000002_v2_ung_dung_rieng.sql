-- =============================================================================
-- OPEN-EDU · SQL 40 · Ứng dụng riêng của giáo viên (docs/UNG_DUNG_RIENG.md) — cần SQL 1–38 (không cần SQL 39).
--
--  * scope = 'school'  : app chung của trường, chỉ quản trị thêm / sửa (như trước; mọi app đã có đều là loại này).
--  * scope = 'teacher' : app của một giáo viên (created_by). Người đó tự thêm, sửa, tắt, xóa.
--      Thấy và mở được: chính giáo viên đó, học sinh các lớp người đó dạy. Giáo viên khác không thấy.
--      Chỉ dùng chuẩn LTI 1.3 (app nhận tên, lớp của học sinh). KHÔNG được dùng "Đăng nhập bằng OPEN-EDU" (mã nhúng),
--      vì cách đó trao cả phiên đăng nhập của học sinh cho app → vẫn phải do quản trị xét.
--  * admin_off = true  : quản trị đã tắt app của giáo viên; giáo viên không tự bật lại, không sửa, không xóa được.
--  Edge Function `lti` kiểm tra cùng quy tắc theo từng lớp (mở app, cột điểm, chọn bài, xAPI).
-- Chạy lại nhiều lần được.
-- =============================================================================

alter table v2.external_apps add column if not exists scope text not null default 'school';
alter table v2.external_apps add column if not exists admin_off boolean not null default false;

alter table v2.external_apps drop constraint if exists external_apps_scope_ok;
alter table v2.external_apps add constraint external_apps_scope_ok check (scope in ('school', 'teacher'));
alter table v2.external_apps drop constraint if exists external_apps_teacher_lti_only;
alter table v2.external_apps add constraint external_apps_teacher_lti_only
  check (scope <> 'teacher' or (lti is not null and coalesce(array_length(allowed_origins, 1), 0) = 0));
alter table v2.external_apps drop constraint if exists external_apps_admin_off_ok;
alter table v2.external_apps add constraint external_apps_admin_off_ok check (not (admin_off and enabled));
create index if not exists external_apps_owner_idx on v2.external_apps (created_by) where scope = 'teacher';

-- -----------------------------------------------------------------------------
-- RLS: thêm phần của giáo viên (phần của quản trị ở 20261117000002_v2_connect.sql giữ nguyên)
-- -----------------------------------------------------------------------------
drop policy if exists external_apps_own_read on v2.external_apps;
create policy external_apps_own_read on v2.external_apps for select to authenticated
  using ((select v2.is_staff()) and scope = 'teacher' and created_by = (select auth.uid()));
drop policy if exists external_apps_own_insert on v2.external_apps;
create policy external_apps_own_insert on v2.external_apps for insert to authenticated
  with check ((select v2.is_staff()) and scope = 'teacher' and created_by = (select auth.uid()) and not admin_off);
drop policy if exists external_apps_own_update on v2.external_apps;
create policy external_apps_own_update on v2.external_apps for update to authenticated
  using ((select v2.is_staff()) and scope = 'teacher' and created_by = (select auth.uid()) and not admin_off)
  with check ((select v2.is_staff()) and scope = 'teacher' and created_by = (select auth.uid()) and not admin_off);
drop policy if exists external_apps_own_delete on v2.external_apps;
create policy external_apps_own_delete on v2.external_apps for delete to authenticated
  using ((select v2.is_staff()) and scope = 'teacher' and created_by = (select auth.uid()) and not admin_off);

-- -----------------------------------------------------------------------------
-- Danh sách app để mở ("Ứng dụng học" của học sinh, "Trang học" của giáo viên)
-- -----------------------------------------------------------------------------
create or replace function v2.list_lti_tools() returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.name, 'description', a.description,
      'clientId', a.lti ->> 'clientId', 'deploymentId', a.lti ->> 'deploymentId',
      'loginUrl', a.lti ->> 'loginUrl', 'launchUrl', a.lti ->> 'launchUrl',
      'deepLinkUrl', nullif(a.lti ->> 'deepLinkUrl', ''),
      'scope', a.scope) order by a.name), '[]'::jsonb)
  from v2.external_apps a
  where a.enabled and a.lti is not null and auth.uid() is not null
    and exists (select 1 from v2.profiles p where p.id = auth.uid() and p.role in ('student', 'teacher', 'admin')
      and (a.scope = 'school'
        or (a.created_by = p.id and p.role in ('teacher', 'admin'))
        or (p.role = 'student' and exists (
          -- lớp của em mà chủ app đang dạy (chủ app phải còn là giáo viên / quản trị)
          select 1
          from (select m.class_id from v2.class_members m where m.user_id = p.id and m.role = 'student'
                union select p.class_id where p.class_id is not null) s
          join v2.profiles o on o.id = a.created_by and o.role in ('teacher', 'admin')
          where exists (select 1 from v2.classes c where c.id = s.class_id and c.teacher_id = o.id)
             or exists (select 1 from v2.class_members t where t.class_id = s.class_id and t.user_id = o.id and t.role = 'teacher')))))
$$;
revoke execute on function v2.list_lti_tools() from public, anon;
grant execute on function v2.list_lti_tools() to authenticated, service_role;

-- Trang /ket-noi ("Đăng nhập bằng OPEN-EDU"): chỉ app chung của trường.
create or replace function v2.get_external_app(p_id text) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object('id', a.id, 'name', a.name, 'allowedOrigins', to_jsonb(a.allowed_origins))
  from v2.external_apps a
  where a.id = p_id and a.enabled and a.scope = 'school' and auth.uid() is not null
$$;
revoke execute on function v2.get_external_app(text) from public, anon;
grant execute on function v2.get_external_app(text) to authenticated, service_role;
