-- =============================================================================
-- OPEN-EDU · SQL 42 · Quản lí tài khoản, nhiều giáo viên một lớp, thẻ QR, kho ảnh và âm thanh — cần SQL 1–41.
--   Tài liệu: docs/QUAN_LI_TAI_KHOAN.md, docs/KHO_ANH_AM_THANH.md
--
--  1. Khoá / mở khoá tài khoản (profiles.locked): tài khoản khoá đăng nhập được nhưng chỉ thấy màn "đã khoá".
--  2. Quản trị sửa họ tên, chuyển lớp (một em hoặc nhiều em), khoá tài khoản.
--  3. Một lớp có một giáo viên chủ nhiệm và nhiều giáo viên cùng dạy; đổi người thì danh sách theo đúng như đã chọn.
--  4. Thẻ QR đăng nhập cho học sinh (chỉ lưu mã băm; làm thẻ mới thì thẻ cũ hết dùng).
--  5. Kho "noi-dung" (ảnh, âm thanh của bài giảng và câu hỏi) và "goi-html5" (gói H5P / SCORM / HTML5).
--  App bản mới chạy được khi chưa có SQL này; các chức năng trên sẽ báo cần chạy SQL 42.
-- Chạy lại nhiều lần được.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Khoá tài khoản
-- -----------------------------------------------------------------------------
alter table v2.profiles add column if not exists locked boolean not null default false;

create table if not exists v2.account_locks (
  user_id uuid primary key references v2.profiles (id) on delete cascade,
  reason text not null default '' check (length(reason) <= 300),
  locked_by uuid references v2.profiles (id) on delete set null,
  locked_at timestamptz not null default now()
);
create index if not exists account_locks_by_idx on v2.account_locks (locked_by);
alter table v2.account_locks enable row level security;
revoke all on v2.account_locks from anon, authenticated;
grant select on v2.account_locks to authenticated;
grant all on v2.account_locks to service_role;

create or replace function v2.not_locked() returns boolean
language sql stable security definer set search_path = v2, public as $$
  select not exists (select 1 from v2.profiles p where p.id = auth.uid() and p.locked)
$$;
revoke execute on function v2.not_locked() from public, anon;
grant execute on function v2.not_locked() to authenticated, service_role;

-- Các hàm kiểm tra vai trò: tài khoản khoá coi như chưa có vai trò nào.
create or replace function v2.current_role() returns text
language sql stable security definer set search_path = v2, public as $$
  select p.role from v2.profiles p where p.id = auth.uid() and not p.locked
$$;

create or replace function v2.is_admin() returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.locked)
$$;

create or replace function v2.is_staff() returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.profiles p where p.id = auth.uid() and p.role in ('teacher', 'admin') and not p.locked)
$$;

create or replace function v2.has_profile() returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.profiles p where p.id = auth.uid() and not p.locked)
$$;

create or replace function v2.is_guardian_of(p_student uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (
    select 1 from v2.guardian_links g join v2.profiles p on p.id = g.parent_id
    where g.parent_id = auth.uid() and g.student_id = p_student and not p.locked)
$$;

create or replace function v2.my_class_ids() returns setof text
language sql stable security definer set search_path = v2, public as $$
  select x from v2.class_ids_of(auth.uid()) x where v2.not_locked()
$$;

create or replace function v2.is_member_of_class(p_class text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select p_class is not null and v2.not_locked() and exists (select 1 from v2.class_ids_of(auth.uid()) c where c = p_class)
$$;

create or replace function v2._require_user() returns text
language plpgsql stable security definer set search_path = v2, public as $$
declare v_role text; v_locked boolean;
begin
  if auth.uid() is null then
    raise exception 'Em cần đăng nhập trước nhé.' using errcode = '42501';
  end if;
  select p.role, p.locked into v_role, v_locked from v2.profiles p where p.id = auth.uid();
  if v_role is null then
    raise exception 'Tài khoản chưa có hồ sơ trên hệ thống mới. Hãy báo thầy/cô hoặc quản trị viên.' using errcode = '42501';
  end if;
  if v_locked then
    raise exception 'Tài khoản này đang bị khoá. Hãy liên hệ quản trị trường.' using errcode = '42501';
  end if;
  return v_role;
end $$;

-- Mọi bảng: thêm điều kiện "không bị khoá" lên trên các quy tắc sẵn có. Riêng profiles vẫn đọc được dòng của chính mình
-- (để app hiện màn "đã khoá"). Bảng tạo ở các SQL sau dùng những hàm trên nên không cần lặp lại đoạn này.
do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'v2' and c.relkind in ('r', 'p') and c.relrowsecurity and c.relname not in ('profiles', 'account_locks')
             and exists (select 1 from pg_policies x where x.schemaname = 'v2' and x.tablename = c.relname and x.permissive = 'PERMISSIVE') loop
    execute format('drop policy if exists khong_khoa on v2.%I', r.relname);
    execute format('create policy khong_khoa on v2.%I as restrictive for all to authenticated using ((select v2.not_locked())) with check ((select v2.not_locked()))', r.relname);
  end loop;
end $$;
drop policy if exists khong_khoa on v2.profiles;
create policy khong_khoa on v2.profiles as restrictive for all to authenticated
  using (id = (select auth.uid()) or (select v2.not_locked())) with check ((select v2.not_locked()));

drop policy if exists profiles_self_read on v2.profiles;
create policy profiles_self_read on v2.profiles for select to authenticated using (id = (select auth.uid()));

drop policy if exists account_locks_read on v2.account_locks;
create policy account_locks_read on v2.account_locks for select to authenticated
  using (user_id = (select auth.uid()) or (select v2.is_admin()));

-- Cột "locked" chỉ đổi qua hàm admin_set_lock.
create or replace function v2.protect_profile_columns() returns trigger
language plpgsql set search_path = v2, public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.locked := old.locked;
    if not v2.is_admin() then
      new.id := old.id;
      new.role := old.role;
      new.legacy := old.legacy;
      new.created_at := old.created_at;
      new.name := old.name;
      new.grade := old.grade;
      new.class_id := old.class_id;
      new.username := old.username;
      -- Thầy/cô sửa được mã ngoài (mã eNetViet…) của học sinh lớp mình; người khác thì không.
      if old.id = auth.uid() or not v2.is_teacher_of_student(old.id) then new.external_code := old.external_code; end if;
    end if;
  end if;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Quản trị: danh sách, sửa, chuyển lớp, khoá
-- -----------------------------------------------------------------------------
create or replace function v2._user_json(p v2.profiles) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object('id', p.id, 'role', p.role, 'name', p.name, 'username', p.username, 'grade', p.grade,
    'class_id', p.class_id, 'class_name', (select c.name from v2.classes c where c.id = p.class_id),
    'class_ids', case when p.role in ('teacher', 'admin') then
      (select jsonb_agg(x.id order by x.name) from v2.classes x where x.teacher_id = p.id) end,
    'co_class_ids', case when p.role in ('teacher', 'admin') then
      (select jsonb_agg(x.id order by x.name) from v2.class_members m join v2.classes x on x.id = m.class_id
        where m.user_id = p.id and m.role = 'teacher' and x.teacher_id is distinct from p.id) end,
    'locked', p.locked,
    'lock_reason', (select l.reason from v2.account_locks l where l.user_id = p.id),
    'locked_at', (select l.locked_at from v2.account_locks l where l.user_id = p.id))
$$;

-- Admin: mọi tài khoản. GV: HS lớp mình dạy (để in lại phiếu / đặt lại mật khẩu).
create or replace function v2.admin_list_users(p_role text default null, p_class text default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô và quản trị xem được danh sách này.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(v2._user_json(p) order by p.role, c.name nulls last, p.name)
    from v2.profiles p left join v2.classes c on c.id = p.class_id
    where (p_role is null or p.role = p_role)
      and (p_class is null or p.class_id = p_class)
      and (v2.is_admin() or (p.role = 'student' and v2.is_teacher_of_class(p.class_id)))
  ), '[]'::jsonb);
end $$;

-- Chuyển học sinh sang lớp khác (p_class null = đưa ra khỏi lớp). Kết quả học tập cũ giữ nguyên; tổ thi đua xếp lại ở lớp mới.
create or replace function v2.admin_move_students(p_students uuid[], p_class text default null) returns int
language plpgsql security definer set search_path = v2, public as $$
declare v_grade smallint; v_ids uuid[]; v_n int;
begin
  perform v2._require_admin();
  v_ids := array(select distinct x from unnest(coalesce(p_students, '{}')) x where x is not null);
  if cardinality(v_ids) = 0 then raise exception 'Chọn ít nhất một học sinh.' using errcode = '22023'; end if;
  if cardinality(v_ids) > 300 then raise exception 'Mỗi lần chuyển tối đa 300 em.' using errcode = '22023'; end if;
  if p_class is not null then
    select c.grade into v_grade from v2.classes c where c.id = p_class;
    if not found then raise exception 'Không tìm thấy lớp này.' using errcode = 'P0002'; end if;
  end if;
  if (select count(*) from v2.profiles p where p.id = any (v_ids) and p.role = 'student') <> cardinality(v_ids) then
    raise exception 'Chỉ chuyển lớp được cho học sinh.' using errcode = '22023';
  end if;
  delete from v2.class_members m where m.user_id = any (v_ids) and m.role = 'student' and m.class_id is distinct from p_class;
  if p_class is not null then
    insert into v2.class_members (class_id, user_id, role) select p_class, x, 'student' from unnest(v_ids) x on conflict do nothing;
  end if;
  update v2.profiles p set class_id = p_class, grade = coalesce(v_grade, p.grade), updated_at = now() where p.id = any (v_ids);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- p_user: { id, name?, class_id? } — có khoá class_id thì chuyển lớp (null = ra khỏi lớp).
create or replace function v2.admin_save_user(p_user jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_id uuid := v2.try_uuid(p_user ->> 'id');
  v_name text := regexp_replace(btrim(coalesce(p_user ->> 'name', '')), '\s+', ' ', 'g');
  p v2.profiles;
begin
  perform v2._require_admin();
  select * into p from v2.profiles where id = v_id;
  if not found then raise exception 'Không tìm thấy tài khoản này.' using errcode = 'P0002'; end if;
  if p_user ? 'name' then
    if v_name = '' then raise exception 'Nhập họ và tên.' using errcode = '22023'; end if;
    if length(v_name) > 80 then raise exception 'Họ tên dài tối đa 80 kí tự.' using errcode = '22023'; end if;
    update v2.profiles set name = v_name, updated_at = now() where id = v_id;
  end if;
  if p_user ? 'class_id' and p.role = 'student' and nullif(p_user ->> 'class_id', '') is distinct from p.class_id then
    perform v2.admin_move_students(array[v_id], nullif(p_user ->> 'class_id', ''));
  end if;
  select * into p from v2.profiles where id = v_id;
  return v2._user_json(p);
end $$;

-- Khoá / mở khoá. p_leave: đưa khỏi các lớp (học sinh chuyển trường, giáo viên nghỉ dạy). Dữ liệu giữ nguyên.
create or replace function v2.admin_set_lock(p_user uuid, p_locked boolean, p_reason text default '', p_leave boolean default false) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare p v2.profiles;
begin
  perform v2._require_admin();
  if p_user = auth.uid() then raise exception 'Thầy/cô không khoá được tài khoản của chính mình.' using errcode = '22023'; end if;
  select * into p from v2.profiles where id = p_user;
  if not found then raise exception 'Không tìm thấy tài khoản này.' using errcode = 'P0002'; end if;
  update v2.profiles set locked = coalesce(p_locked, false), updated_at = now() where id = p_user;
  if coalesce(p_locked, false) then
    insert into v2.account_locks (user_id, reason, locked_by) values (p_user, left(btrim(coalesce(p_reason, '')), 300), auth.uid())
    on conflict (user_id) do update set reason = excluded.reason, locked_by = excluded.locked_by, locked_at = now();
    delete from v2.push_subscriptions where user_id = p_user;
    delete from v2.login_cards where user_id = p_user;
    if coalesce(p_leave, false) then
      delete from v2.class_members where user_id = p_user;
      update v2.classes set teacher_id = null, updated_at = now() where teacher_id = p_user;
      update v2.profiles set class_id = null where id = p_user;
    end if;
  else
    delete from v2.account_locks where user_id = p_user;
  end if;
  select * into p from v2.profiles where id = p_user;
  return v2._user_json(p);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Lớp: giáo viên chủ nhiệm + giáo viên cùng dạy
-- -----------------------------------------------------------------------------
-- Giáo viên chủ nhiệm luôn có tên trong danh sách giáo viên của lớp.
insert into v2.class_members (class_id, user_id, role)
select c.id, c.teacher_id, 'teacher' from v2.classes c where c.teacher_id is not null on conflict do nothing;

-- p_class.co_teacher_ids (mảng) = danh sách giáo viên cùng dạy đầy đủ; không gửi thì giữ nguyên, chỉ bỏ người chủ nhiệm cũ.
create or replace function v2.admin_save_class(p_class jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_id text := nullif(p_class ->> 'id', '');
  v_name text := upper(btrim(coalesce(p_class ->> 'name', '')));
  v_grade smallint := v2.try_int(p_class ->> 'grade')::smallint;
  v_teacher uuid := v2.try_uuid(p_class ->> 'teacher_id');
  v_old uuid;
  v_co uuid[];
  v_gone uuid[];
  v_row v2.classes;
begin
  perform v2._require_admin();
  if v_name = '' then raise exception 'Nhập tên lớp (ví dụ 4B).' using errcode = '22023'; end if;
  if v_grade is null or v_grade not between 1 and 5 then raise exception 'Khối lớp từ 1 đến 5.' using errcode = '22023'; end if;
  if v_teacher is not null and not exists (select 1 from v2.profiles where id = v_teacher and role in ('teacher', 'admin')) then
    raise exception 'Giáo viên chủ nhiệm không hợp lệ.' using errcode = '22023';
  end if;
  if exists (select 1 from v2.classes where upper(name) = v_name and id is distinct from v_id) then
    raise exception 'Trường đã có lớp %.', v_name using errcode = '22023';
  end if;
  if jsonb_typeof(p_class -> 'co_teacher_ids') = 'array' then
    v_co := array(select distinct v2.try_uuid(x) from jsonb_array_elements_text(p_class -> 'co_teacher_ids') x);
    if exists (select 1 from unnest(v_co) t where t is null or not exists (select 1 from v2.profiles p where p.id = t and p.role in ('teacher', 'admin'))) then
      raise exception 'Danh sách giáo viên cùng dạy không hợp lệ.' using errcode = '22023';
    end if;
  end if;
  if v_id is null then
    insert into v2.classes (name, grade, teacher_id, academic_year)
    values (v_name, v_grade, v_teacher, (select data ->> 'schoolYear' from v2.school_settings where id))
    returning * into v_row;
  else
    select teacher_id into v_old from v2.classes where id = v_id for update;
    update v2.classes set name = v_name, grade = v_grade, teacher_id = v_teacher, updated_at = now() where id = v_id returning * into v_row;
    if not found then raise exception 'Không tìm thấy lớp này.' using errcode = 'P0002'; end if;
    update v2.profiles set grade = v_grade where class_id = v_id and role = 'student';
  end if;

  with bo as (
    delete from v2.class_members m
    where m.class_id = v_row.id and m.role = 'teacher' and m.user_id is distinct from v_teacher
      and case when v_co is null then m.user_id = v_old else m.user_id <> all (v_co) end
    returning m.user_id)
  select coalesce(array_agg(user_id), '{}') into v_gone from bo;
  insert into v2.class_members (class_id, user_id, role)
  select v_row.id, t, 'teacher' from unnest(coalesce(v_co, '{}') || v_teacher) t where t is not null
  on conflict (class_id, user_id) do update set role = 'teacher', team_id = null;

  -- Lớp ghi trong hồ sơ giáo viên: người thôi dạy lớp này thì chuyển sang lớp khác đang dạy (nếu có).
  update v2.profiles p set class_id = (
      select m.class_id from v2.class_members m where m.user_id = p.id and m.role = 'teacher' order by m.joined_at limit 1)
  where p.class_id = v_row.id and p.role in ('teacher', 'admin')
    and not exists (select 1 from v2.class_members m where m.class_id = v_row.id and m.user_id = p.id);
  update v2.profiles set class_id = v_row.id where id = v_teacher and class_id is null;
  return to_jsonb(v_row) || jsonb_build_object('removed_teachers', to_jsonb(v_gone));
end $$;

-- -----------------------------------------------------------------------------
-- 4. Thẻ QR đăng nhập của học sinh
-- -----------------------------------------------------------------------------
create table if not exists v2.login_cards (
  user_id uuid primary key references v2.profiles (id) on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  issued_by uuid references v2.profiles (id) on delete set null,
  issued_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists login_cards_by_idx on v2.login_cards (issued_by);
alter table v2.login_cards enable row level security;
revoke all on v2.login_cards from anon, authenticated;
grant all on v2.login_cards to service_role;

-- Người cấp phiếu đăng nhập của lớp: giáo viên chủ nhiệm hoặc quản trị (như cấp lại mật khẩu).
create or replace function v2._can_issue_login(p_student uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select v2.is_admin() or (v2.is_staff() and exists (
    select 1 from v2.profiles p join v2.classes c on c.id = p.class_id where p.id = p_student and c.teacher_id = auth.uid()))
$$;

-- Làm thẻ mới cho các em (thẻ cũ của các em đó hết dùng). Mã chỉ trả về một lần này.
create or replace function v2.login_cards_issue(p_students uuid[]) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v_out jsonb := '[]'::jsonb; r record; v_token text;
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô và quản trị làm được thẻ.' using errcode = '42501'; end if;
  if coalesce(cardinality(p_students), 0) = 0 then raise exception 'Chọn ít nhất một học sinh.' using errcode = '22023'; end if;
  if cardinality(p_students) > 100 then raise exception 'Mỗi lần làm tối đa 100 thẻ.' using errcode = '22023'; end if;
  for r in select p.id, p.name, p.username, p.role, p.locked, c.name as class_name
           from v2.profiles p left join v2.classes c on c.id = p.class_id
           where p.id = any (p_students) order by p.name loop
    if r.role <> 'student' then raise exception 'Thẻ QR chỉ dành cho học sinh.' using errcode = '22023'; end if;
    if r.locked then raise exception 'Tài khoản % đang bị khoá.', r.name using errcode = '22023'; end if;
    if not v2._can_issue_login(r.id) then
      raise exception 'Chỉ giáo viên chủ nhiệm và quản trị làm được thẻ của lớp.' using errcode = '42501';
    end if;
    v_token := encode(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()), 'hex');
    insert into v2.login_cards (user_id, token_hash, issued_by) values (r.id, encode(sha256(convert_to(v_token, 'utf8')), 'hex'), auth.uid())
    on conflict (user_id) do update set token_hash = excluded.token_hash, issued_by = excluded.issued_by, issued_at = now(), last_used_at = null;
    v_out := v_out || jsonb_build_object('user_id', r.id, 'name', r.name, 'username', r.username, 'class_name', r.class_name, 'token', v_token);
  end loop;
  return v_out;
end $$;

create or replace function v2.login_cards_revoke(p_students uuid[]) returns int
language plpgsql security definer set search_path = v2, public as $$
declare v_n int;
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô và quản trị huỷ được thẻ.' using errcode = '42501'; end if;
  if exists (select 1 from unnest(coalesce(p_students, '{}')) x where not v2._can_issue_login(x)) then
    raise exception 'Chỉ giáo viên chủ nhiệm và quản trị huỷ được thẻ của lớp.' using errcode = '42501';
  end if;
  delete from v2.login_cards where user_id = any (p_students);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Thẻ đang dùng của một lớp (không có mã).
create or replace function v2.login_cards_list(p_class text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_teacher_of_class(p_class) then raise exception 'Chỉ giáo viên của lớp xem được thẻ.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', l.user_id, 'issued_at', l.issued_at, 'last_used_at', l.last_used_at))
    from v2.login_cards l join v2.profiles p on p.id = l.user_id where p.class_id = p_class), '[]'::jsonb);
end $$;

-- Máy chủ (Edge Function school-admin) đổi mã trên thẻ lấy tài khoản. Người dùng không gọi được.
create or replace function v2.login_card_use(p_token text) returns uuid
language plpgsql security definer set search_path = v2, public as $$
declare v_id uuid;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' then return null; end if;
  update v2.login_cards l set last_used_at = now()
  from v2.profiles p
  where l.token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex') and p.id = l.user_id and p.role = 'student' and not p.locked
  returning l.user_id into v_id;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Kho ảnh, âm thanh, gói HTML5
-- -----------------------------------------------------------------------------
-- Kho công khai: ai có địa chỉ tệp thì xem được (tên tệp ngẫu nhiên, không liệt kê được) — không để ảnh, dữ liệu học sinh ở đây.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('noi-dung', 'noi-dung', true, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
              'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/m4a', 'audio/wav', 'audio/x-wav'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('goi-html5', 'goi-html5', true, 52428800, null)
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = null;

-- noi-dung/<id thầy cô>/<tệp>; noi-dung/giong-doc/<tệp> do máy chủ ghi. goi-html5/<id thầy cô>/<mã gói>/<đường dẫn trong gói>.
drop policy if exists noi_dung_ghi on storage.objects;
create policy noi_dung_ghi on storage.objects for insert to authenticated with check (
  bucket_id in ('noi-dung', 'goi-html5') and (select v2.is_staff()) and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists noi_dung_doc on storage.objects;
create policy noi_dung_doc on storage.objects for select to authenticated using (
  bucket_id in ('noi-dung', 'goi-html5') and (select v2.is_staff()) and ((storage.foldername(name))[1] = (select auth.uid())::text or (select v2.is_admin())));
drop policy if exists noi_dung_xoa on storage.objects;
create policy noi_dung_xoa on storage.objects for delete to authenticated using (
  bucket_id in ('noi-dung', 'goi-html5') and (select v2.is_staff()) and ((storage.foldername(name))[1] = (select auth.uid())::text or (select v2.is_admin())));

-- Hạn mức tạo giọng đọc (Edge Function ai-gateway, việc 'speak').
alter table v2.ai_usage drop constraint if exists ai_usage_bucket_check;
alter table v2.ai_usage add constraint ai_usage_bucket_check check (bucket in ('generate', 'encourage', 'grade', 'hint', 'speak'));

-- -----------------------------------------------------------------------------
-- 6. Quyền gọi hàm
-- -----------------------------------------------------------------------------
revoke execute on function
  v2._user_json(v2.profiles), v2._can_issue_login(uuid), v2.login_card_use(text),
  v2.admin_move_students(uuid[], text), v2.admin_save_user(jsonb), v2.admin_set_lock(uuid, boolean, text, boolean),
  v2.login_cards_issue(uuid[]), v2.login_cards_revoke(uuid[]), v2.login_cards_list(text)
  from public, anon;
grant execute on function
  v2.admin_move_students(uuid[], text), v2.admin_save_user(jsonb), v2.admin_set_lock(uuid, boolean, text, boolean),
  v2.login_cards_issue(uuid[]), v2.login_cards_revoke(uuid[]), v2.login_cards_list(text)
  to authenticated, service_role;
grant execute on function v2._user_json(v2.profiles), v2._can_issue_login(uuid), v2.login_card_use(text) to service_role;
