-- =============================================================================
-- OPEN-EDU · SQL 43 · Giáo viên chủ nhiệm sửa họ tên học sinh lớp mình — cần SQL 1–42.
--   Tài liệu: docs/QUAN_LI_TAI_KHOAN.md
--
--  Trước đây chỉ quản trị sửa được tên (Quản trị → Tài khoản). SQL này thêm một hàm chỉ đổi đúng cột họ tên:
--  giáo viên chủ nhiệm sửa cho em của lớp mình, quản trị sửa cho mọi em. Giáo viên cùng dạy không sửa được.
--  App bản mới chạy được khi chưa có SQL này; nút Sửa tên sẽ báo cần chạy SQL 43.
-- Chạy lại nhiều lần được.
-- =============================================================================

create or replace function v2.rename_student(p_student uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  p v2.profiles;
begin
  select * into p from v2.profiles where id = p_student and role = 'student';
  -- Không có em này hay em của lớp khác: trả lời như nhau. _can_issue_login: quản trị hoặc chủ nhiệm lớp của em.
  if p.id is null or not v2._can_issue_login(p.id) then
    raise exception 'Chỉ giáo viên chủ nhiệm và quản trị sửa được tên học sinh của lớp.' using errcode = '42501';
  end if;
  if v_name = '' then raise exception 'Nhập họ và tên.' using errcode = '22023'; end if;
  if length(v_name) > 80 then raise exception 'Họ tên dài tối đa 80 kí tự.' using errcode = '22023'; end if;
  update v2.profiles set name = v_name, updated_at = now() where id = p.id returning * into p;
  return v2._user_json(p);
end $$;

revoke execute on function v2.rename_student(uuid, text) from public, anon;
grant execute on function v2.rename_student(uuid, text) to authenticated, service_role;
