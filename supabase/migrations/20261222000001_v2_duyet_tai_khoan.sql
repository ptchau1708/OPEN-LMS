-- =============================================================================
-- OPEN-EDU · SQL 39 · Quản trị duyệt tài khoản mới (docs/DUYET_TAI_KHOAN.md) — cần SQL 1–38.
--
--  1. Người tự đăng kí vào danh sách CHỜ DUYỆT (v2.signup_requests), chưa có hồ sơ v2.profiles. Quản trị chọn vai trò
--     và duyệt thì mới có hồ sơ và dùng được.
--  2. Kho nội dung: mỗi em đọc theo khối của mình (hồ sơ chưa ghi khối thì lấy theo lớp).
--  3. Bài kiểm tra: gợi ý, lời giải gửi sau khi nộp; câu nằm trong đề chưa đóng để riêng khỏi ngân hàng câu hỏi của HS.
--  4. Danh sách lớp, lớp, liên kết phụ huynh: ghi qua hàm và Edge Function sẵn có; ghi thẳng chỉ dành cho quản trị.
--  5. Ảnh thảo luận theo trạng thái bài đăng; mã TV có giới hạn số lần nhập.
--  6. Quản trị tải bản sao lưu dữ liệu.
-- Chạy lại nhiều lần được.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Duyệt tài khoản
-- -----------------------------------------------------------------------------
create or replace function v2.has_profile() returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.profiles p where p.id = auth.uid())
$$;
revoke execute on function v2.has_profile() from public, anon;
grant execute on function v2.has_profile() to authenticated, service_role;

create table if not exists v2.signup_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (length(name) <= 80),
  login text not null default '' check (length(login) <= 254),
  want_role text not null default 'student' check (want_role in ('student', 'teacher', 'parent')),
  note text not null default '' check (length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text not null default '' check (length(reason) <= 300),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references v2.profiles (id) on delete set null
);
create index if not exists signup_requests_status_idx on v2.signup_requests (status, created_at desc);

-- Chống đăng kí ồ ạt: mỗi lần gửi ghi một dòng (địa chỉ mạng đã băm, không lưu địa chỉ thật).
create table if not exists v2.signup_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (length(ip_hash) between 1 and 64),
  at timestamptz not null default now()
);
create index if not exists signup_attempts_idx on v2.signup_attempts (ip_hash, at desc);

-- Không policy nào: chỉ đọc / ghi qua các hàm bên dưới.
alter table v2.signup_requests enable row level security;
alter table v2.signup_attempts enable row level security;
revoke all on table v2.signup_requests, v2.signup_attempts from public, anon, authenticated;
grant all on table v2.signup_requests, v2.signup_attempts to service_role;

-- Người kết nối là quản trị CSDL (SQL Editor, ETL, kiểm thử) — không phải GoTrue / PostgREST.
create or replace function v2._by_sql_admin() returns boolean
language sql stable set search_path = v2, public as $$
  select session_user in ('postgres', 'supabase_admin')
$$;

create or replace function v2.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare
  v_sql boolean := v2._by_sql_admin();
  v_app_role text := lower(coalesce(new.raw_app_meta_data ->> 'role', ''));
  v_meta_role text := lower(coalesce(new.raw_user_meta_data ->> 'role', ''));
  v_role text := '';
  v_name text;
  v_old_role text;
  v_old_name text;
  v_username text;
begin
  begin
    v_username := nullif(lower(coalesce(new.raw_app_meta_data ->> 'username', '')), '');
    -- Vai trò tin cậy: app_metadata (chỉ máy chủ ghi được). Qua GoTrue phải kèm username (Edge Function school-admin luôn
    -- gửi cả hai) và không bao giờ là 'admin'. user_metadata do người dùng tự khai: chỉ dùng khi chèn thẳng bằng SQL.
    if v_app_role in ('student', 'teacher', 'parent', 'admin') and (v_sql or (v_app_role <> 'admin' and v_username is not null)) then
      v_role := v_app_role;
    elsif v_sql and v_meta_role in ('student', 'teacher', 'parent', 'admin') then
      v_role := v_meta_role;
    end if;
    v_name := btrim(coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', ''));
    -- Bảng của app cũ: chỉ xét khi chuyển dữ liệu bằng SQL.
    if v_sql and to_regclass('public.profiles') is not null then
      begin
        execute 'select lower(role::text), name::text from public.profiles where id::text = $1 limit 1'
          into v_old_role, v_old_name using new.id::text;
      exception when others then null;
      end;
    end if;
    if v_sql and v_old_role is null and to_regclass('public.parents') is not null then
      begin
        -- Chỉ đọc tên; KHÔNG đọc cột password.
        execute 'select ''parent'', name::text from public.parents where id::text = $1 limit 1'
          into v_old_role, v_old_name using new.id::text;
      exception when others then null;
      end;
    end if;
    if v_old_role in ('student', 'teacher', 'admin', 'parent') then v_role := v_old_role; end if;
    v_name := coalesce(nullif(v_old_name, ''), nullif(v_name, ''), split_part(coalesce(new.email, ''), '@', 1));

    if v_role = '' then
      -- Không có vai trò tin cậy → chờ quản trị duyệt. (Admin API gắn app_metadata ngay sau đó → sync_auth_app_meta tạo hồ sơ.)
      insert into v2.signup_requests (user_id, name, login, want_role, note)
      values (new.id, left(v_name, 80), left(lower(coalesce(new.email, '')), 254),
              case when v_meta_role in ('teacher', 'parent') then v_meta_role else 'student' end,
              left(coalesce(new.raw_user_meta_data ->> 'note', ''), 500))
      on conflict (user_id) do nothing;
      return new;
    end if;

    if v_username is null and new.email ilike '%@openlms.edu' then
      v_username := lower(split_part(new.email, '@', 1));
    end if;
    if v_username is null and v_role = 'parent' then
      -- Phụ huynh: số điện thoại (<số>@parent.<miền>) hoặc email đầy đủ.
      v_username := case when new.email ilike '%@parent.%' then lower(split_part(new.email, '@', 1)) else lower(new.email) end;
    end if;
    if v_username is not null and exists (select 1 from v2.profiles where username = v_username) then v_username := null; end if;
    insert into v2.profiles (id, role, name, username, grade, class_id)
    values (new.id, v_role, v_name, v_username,
            v2.try_int(new.raw_app_meta_data ->> 'grade')::smallint,
            nullif(new.raw_app_meta_data ->> 'class_id', ''))
    on conflict (id) do nothing;
  exception when others then
    raise warning 'v2.handle_new_auth_user: %', sqlerrm;
  end;
  return new;
end $$;

-- Admin API gắn app_metadata sau khi tạo người dùng: tạo hồ sơ (nếu chưa có) hoặc cập nhật vai trò.
create or replace function v2.sync_auth_app_meta() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare
  v_sql boolean := v2._by_sql_admin();
  v_role text := lower(coalesce(new.raw_app_meta_data ->> 'role', ''));
  v_username text := nullif(lower(coalesce(new.raw_app_meta_data ->> 'username', '')), '');
  v_named boolean := v_username is not null;
  v_grade smallint := v2.try_int(new.raw_app_meta_data ->> 'grade')::smallint;
  v_class text := nullif(new.raw_app_meta_data ->> 'class_id', '');
  v_old text;
begin
  if v_role not in ('student', 'teacher', 'admin', 'parent') then return new; end if;
  select role into v_old from v2.profiles where id = new.id;
  -- Quyền quản trị chỉ cấp bằng SQL, không cấp qua đường đăng kí / Admin API (dự án Supabase dùng chung với app khác).
  if v_role = 'admin' and v_old is distinct from 'admin' and not v_sql then
    raise warning 'v2.sync_auth_app_meta: bỏ qua yêu cầu nâng % thành quản trị', new.id;
    return new;
  end if;
  if v_username is not null and exists (select 1 from v2.profiles where username = v_username and id <> new.id) then v_username := null; end if;
  if v_old is null then
    if not v_sql and not v_named then return new; end if;
    insert into v2.profiles (id, role, name, username, grade, class_id)
    values (new.id, v_role,
            coalesce(nullif(btrim(coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', '')), ''), split_part(coalesce(new.email, ''), '@', 1)),
            v_username, v_grade, v_class)
    on conflict (id) do nothing;
    delete from v2.signup_requests where user_id = new.id;
    return new;
  end if;
  update v2.profiles p
     set role = v_role,
         username = coalesce(v_username, p.username),
         grade = coalesce(p.grade, v_grade),
         class_id = coalesce(p.class_id, v_class)
   where p.id = new.id
     and (p.role is distinct from v_role
          or (v_username is not null and p.username is distinct from v_username)
          or (p.grade is null and v_grade is not null)
          or (p.class_id is null and v_class is not null));
  return new;
exception when others then
  raise warning 'v2.sync_auth_app_meta: %', sqlerrm;
  return new;
end $$;
revoke execute on function v2.handle_new_auth_user(), v2.sync_auth_app_meta(), v2._by_sql_admin() from public, anon, authenticated;

create or replace function v2._signup_json(r v2.signup_requests) returns jsonb
language sql stable set search_path = v2, public as $$
  select jsonb_build_object('userId', r.user_id, 'name', r.name, 'login', r.login, 'wantRole', r.want_role, 'note', r.note,
    'status', r.status, 'reason', r.reason, 'createdAt', r.created_at, 'decidedAt', r.decided_at,
    'decidedBy', (select p.name from v2.profiles p where p.id = r.decided_by))
$$;

-- Người đăng kí xem tình trạng của chính mình (màn hình "Đang chờ quản trị duyệt").
create or replace function v2.my_signup() returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2._signup_json(r) - 'decidedBy' from v2.signup_requests r where r.user_id = auth.uid()
$$;

create or replace function v2.signup_list(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_admin();
  return coalesce((select jsonb_agg(v2._signup_json(r) order by r.created_at desc)
                   from (select * from v2.signup_requests where status = coalesce(p_status, 'pending') order by created_at desc limit 500) r), '[]'::jsonb);
end $$;

create or replace function v2.signup_pending_count() returns int
language sql stable security definer set search_path = v2, public as $$
  select case when v2.is_admin() then (select count(*)::int from v2.signup_requests where status = 'pending') else 0 end
$$;

-- Edge Function school-admin gọi TRƯỚC khi tạo tài khoản: chặn gửi ồ ạt.
create or replace function v2.signup_gate(p_ip_hash text) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
begin
  delete from v2.signup_attempts where at < now() - interval '1 day';
  if (select count(*) from v2.signup_attempts where ip_hash = p_ip_hash and at > now() - interval '1 hour') >= 20
     or (select count(*) from v2.signup_requests where status = 'pending') >= 300 then
    raise exception 'Đang có quá nhiều lượt đăng kí. Xin thử lại sau một giờ hoặc báo quản trị trường.' using errcode = 'P0001';
  end if;
  insert into v2.signup_attempts (ip_hash) values (p_ip_hash);
end $$;

-- … và gọi SAU khi tạo tài khoản: ghi đủ thông tin, báo cho quản trị.
create or replace function v2.signup_submit(p_user uuid, p_name text, p_login text, p_role text, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare r v2.signup_requests;
begin
  if exists (select 1 from v2.profiles where id = p_user) then
    raise exception 'Tài khoản này đã được duyệt.' using errcode = '22023';
  end if;
  insert into v2.signup_requests as s (user_id, name, login, want_role, note)
  values (p_user, left(btrim(coalesce(p_name, '')), 80), left(lower(btrim(coalesce(p_login, ''))), 254),
          case when p_role in ('teacher', 'parent') then p_role else 'student' end, left(btrim(coalesce(p_note, '')), 500))
  on conflict (user_id) do update set name = excluded.name, login = excluded.login, want_role = excluded.want_role, note = excluded.note
  returning * into r;
  begin
    perform v2._notify((select array_agg(id) from v2.profiles where role = 'admin'), 'gv-dang-ky', '%s tài khoản mới chờ duyệt',
                       r.name || ' vừa đăng kí. Thầy/cô xem rồi duyệt nhé.', '/quan-tri/duyet-tai-khoan', '{}'::jsonb, false, 'dang-ky');
  exception when others then
    raise warning 'v2.signup_submit notify: %', sqlerrm;
  end;
  return v2._signup_json(r);
end $$;

-- Quản trị duyệt / từ chối. Duyệt: tạo hồ sơ với vai trò quản trị chọn (không bao giờ là 'admin').
--   HS cần lớp. Phụ huynh: gắn luôn với con (p_student) hoặc để phụ huynh tự nhập mã liên kết sau.
create or replace function v2.signup_decide(p_user uuid, p_ok boolean, p_role text default null, p_class text default null,
                                            p_student uuid default null, p_name text default null, p_reason text default null) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  r v2.signup_requests;
  c v2.classes;
  v_role text;
  v_name text;
  v_username text;
begin
  perform v2._require_admin();
  select * into r from v2.signup_requests where user_id = p_user for update;
  if not found then raise exception 'Không tìm thấy yêu cầu đăng kí này.' using errcode = 'P0002'; end if;
  if r.status = 'approved' then raise exception 'Tài khoản này đã được duyệt rồi.' using errcode = '22023'; end if;

  if not coalesce(p_ok, false) then
    update v2.signup_requests set status = 'rejected', reason = left(btrim(coalesce(p_reason, '')), 300), decided_at = now(), decided_by = auth.uid()
     where user_id = p_user returning * into r;
    return v2._signup_json(r);
  end if;

  v_role := coalesce(nullif(p_role, ''), r.want_role);
  if v_role not in ('student', 'teacher', 'parent') then
    raise exception 'Chỉ duyệt được thành học sinh, giáo viên hoặc phụ huynh.' using errcode = '22023';
  end if;
  v_name := left(coalesce(nullif(btrim(coalesce(p_name, '')), ''), nullif(r.name, ''), split_part(r.login, '@', 1)), 80);
  if v_name = '' then raise exception 'Nhập họ tên người dùng.' using errcode = '22023'; end if;
  if v_role = 'student' then
    select * into c from v2.classes where id = p_class;
    if not found then raise exception 'Chọn lớp cho học sinh này nhé.' using errcode = '22023'; end if;
  end if;
  if v_role = 'parent' and p_student is not null and not exists (select 1 from v2.profiles where id = p_student and role = 'student') then
    raise exception 'Không tìm thấy học sinh để liên kết.' using errcode = 'P0002';
  end if;
  -- Tên đăng nhập = thứ người đó dùng để đăng nhập (số điện thoại hoặc email).
  v_username := nullif(case when r.login like '%@parent.%' then split_part(r.login, '@', 1) else r.login end, '');
  if length(v_username) > 64 or exists (select 1 from v2.profiles where username = v_username) then v_username := null; end if;

  insert into v2.profiles (id, role, name, username, grade, class_id) values (r.user_id, v_role, v_name, v_username, c.grade, c.id);
  if v_role = 'student' then
    insert into v2.class_members (class_id, user_id, role) values (c.id, r.user_id, 'student') on conflict do nothing;
  elsif v_role = 'parent' and p_student is not null then
    insert into v2.guardian_links (parent_id, student_id) values (r.user_id, p_student) on conflict do nothing;
  end if;
  update v2.signup_requests set status = 'approved', name = v_name, reason = '', decided_at = now(), decided_by = auth.uid()
   where user_id = p_user returning * into r;
  return v2._signup_json(r);
end $$;

revoke execute on function v2._signup_json(v2.signup_requests), v2.my_signup(), v2.signup_list(text), v2.signup_pending_count(),
  v2.signup_gate(text), v2.signup_submit(uuid, text, text, text, text),
  v2.signup_decide(uuid, boolean, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function v2.my_signup(), v2.signup_list(text), v2.signup_pending_count(),
  v2.signup_decide(uuid, boolean, text, text, uuid, text, text) to authenticated;
grant execute on function v2.signup_gate(text), v2.signup_submit(uuid, text, text, text, text) to service_role;

-- -----------------------------------------------------------------------------
-- 2. Chưa có hồ sơ → không đọc được gì. Chưa rõ khối → không thấy nội dung của mọi khối.
-- -----------------------------------------------------------------------------
-- HS → khối của mình (hồ sơ chưa ghi khối thì lấy theo lớp); phụ huynh → khối của các con. Rỗng = không có khối nào.
create or replace function v2.my_grades() returns smallint[]
language sql stable security definer set search_path = v2, public as $$
  select coalesce(array_agg(distinct s.g) filter (where s.g is not null), '{}'::smallint[])
  from (
    select p.grade as g from v2.profiles p where p.id = auth.uid()
    union all
    select k.grade from v2.classes k
     where k.id in (select v2.class_ids_of(auth.uid())) and exists (select 1 from v2.profiles p where p.id = auth.uid() and p.role = 'student' and p.grade is null)
    union all
    select c.grade from v2.guardian_links gl join v2.profiles c on c.id = gl.student_id where gl.parent_id = auth.uid()
  ) s
$$;

create or replace function v2.grade_visible(p_grade smallint) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select p_grade = any (v2.my_grades())
$$;

create or replace function v2.can_see_profile(p_id uuid, p_role text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select v2.has_profile() and (
         p_id = auth.uid()
      or p_role in ('teacher', 'admin')     -- tên thầy/cô hiển thị cho mọi người đã được duyệt
      or v2.is_staff()                      -- thầy/cô thấy danh sách học sinh toàn trường
      or v2.is_guardian_of(p_id)
      or v2.shares_class_with(p_id))        -- bạn cùng lớp (tên, linh vật)
$$;

drop policy if exists lessons_read on v2.lessons;
create policy lessons_read on v2.lessons for select to authenticated
  using (
    owner_id = (select auth.uid())
    or (select v2.is_admin())
    or (status = 'published' and (
          (select v2.current_role()) in ('teacher', 'parent')
          or grade = any ((select v2.my_grades())::smallint[])))
    or v2.lesson_visible(id, owner_id, status, grade)
  );

drop policy if exists courses_read on v2.courses;
create policy courses_read on v2.courses for select to authenticated
  using ((select v2.has_profile()) and (status = 'published' or owner_id = (select auth.uid()) or (select v2.is_admin())));

-- Danh mục chung: đọc được khi đã có hồ sơ.
do $$
declare r record;
begin
  for r in select tablename, policyname from pg_policies
            where schemaname = 'v2' and cmd = 'SELECT' and policyname in ('mascots_read', 'packages_read', 'skills_read', 'misconceptions_read',
              'item_skills_read', 'school_settings_read', 'badges_read', 'shop_items_read', 'embed_sites_read') loop
    execute format('alter policy %I on v2.%I using ((select v2.has_profile()))', r.policyname, r.tablename);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Bài kiểm tra
-- -----------------------------------------------------------------------------
-- Hàm nội bộ dùng trong policy: để ở lược đồ riêng, KHÔNG khai trong Exposed schemas nên không gọi được từ app.
create schema if not exists v2_private;
revoke all on schema v2_private from public, anon;
grant usage on schema v2_private to authenticated, service_role;

-- Câu nằm trong đề (kể cả đề nháp) chưa tới giờ đóng.
create or replace function v2_private.locked_item_ids() returns text[]
language sql stable security definer set search_path = v2, public as $$
  select coalesce(array_agg(distinct s ->> 'itemId'), '{}'::text[])
  from v2.exams e
  cross join lateral jsonb_array_elements(coalesce(e.paper -> 'A', '[]'::jsonb) || coalesce(e.paper -> 'B', '[]'::jsonb)) s
  where e.close_at > now() and coalesce(s ->> 'itemId', '') <> ''
$$;
revoke execute on function v2_private.locked_item_ids() from public, anon;
grant execute on function v2_private.locked_item_ids() to authenticated, service_role;

-- Đề đang mở, em có tên trong đề, câu có trong đề → Edge Function grade / ai-gateway không chấm thử, không gợi ý.
create or replace function v2.exam_item_locked(p_user uuid, p_item text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (
    select 1 from v2.exams e
    where now() >= e.open_at and now() < e.close_at and v2._exam_applies(e, p_user)
      and (exists (select 1 from v2._exam_slots(e.paper, 'A') s where s.item_id = p_item)
           or exists (select 1 from v2._exam_slots(e.paper, 'B') s where s.item_id = p_item)))
$$;
revoke execute on function v2.exam_item_locked(uuid, text) from public, anon, authenticated;
grant execute on function v2.exam_item_locked(uuid, text) to service_role;

drop policy if exists items_read on v2.items;
create policy items_read on v2.items for select to authenticated
  using ((select v2.is_staff())
         or (grade = any ((select v2.my_grades())::smallint[]) and not (id = any ((select v2_private.locked_item_ids())::text[]))));

-- Lấy câu theo mã: câu đang khoá chỉ trả về khi nằm trong bài giảng em mở được, và bỏ gợi ý + lời giải.
create or replace function v2.get_items(p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_role text := v2._require_user();
  v_staff boolean := v_role in ('teacher', 'admin');
  v_locked text[] := '{}';
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return '[]'::jsonb;
  end if;
  if cardinality(p_ids) > 300 then
    raise exception 'Mỗi lần chỉ lấy tối đa 300 câu hỏi.' using errcode = '22023';
  end if;
  if not v_staff then
    v_locked := array(select x from unnest(v2_private.locked_item_ids()) x where x = any (p_ids));
  end if;
  return coalesce((
    select jsonb_agg(case when i.id = any (v_locked) then v2.item_to_json(i, null, false) - 'explanation' - 'hint'
                          else v2.item_to_json(i, k.key, v_staff and k.item_id is not null) end order by x.ord)
    from (select u.id, min(u.ord) as ord from unnest(p_ids) with ordinality as u(id, ord) group by u.id) x
    join v2.items i on i.id = x.id
    left join v2.item_keys k on v_staff and k.item_id = i.id
    where v_staff
       or (not (i.id = any (v_locked)) and v2.student_can_read_item(i.id, i.grade))
       or (i.id = any (v_locked) and exists (
             select 1 from v2.lesson_items li join v2.lessons l on l.id = li.lesson_id
             where li.item_id = i.id and v2.lesson_visible(l.id, l.owner_id, l.status, l.grade)))
  ), '[]'::jsonb);
end $$;

-- Các hàm dưới đây giữ nguyên bản đang dùng, chỉ thêm: bỏ gợi ý + lời giải khi gửi câu xuống lúc đang làm / đang thi
-- đấu / đang chiếu, và không bốc câu đang nằm trong đề chưa đóng.

create or replace function v2.exam_start(p_exam text, p_session text) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  e v2.exams; a v2.exam_attempts; v_count int; v_seed bigint; v_other boolean := false; v_variant text;
begin
  perform v2._require_user();
  select * into e from v2.exams where id = p_exam;
  if e.id is null or not v2._exam_applies(e, auth.uid()) then
    raise exception 'Không tìm thấy bài kiểm tra này.' using errcode = 'P0002';
  end if;
  if length(coalesce(p_session, '')) not between 8 and 64 then raise exception 'Phiên làm bài không hợp lệ.' using errcode = '22023'; end if;
  a := v2._exam_latest(e.id, auth.uid());
  select count(*) into v_count from v2.exam_attempts where exam_id = e.id and student_id = auth.uid();
  if a.id is null or (a.status = 'submitted' and (a.retake_allowed or v_count < e.max_attempts)) then
    if now() < e.open_at then raise exception 'Bài kiểm tra chưa mở. Em quay lại sau nhé.' using errcode = 'P0001'; end if;
    if now() >= e.close_at then raise exception 'Bài kiểm tra đã đóng.' using errcode = 'P0001'; end if;
    if a.id is not null then update v2.exam_attempts set retake_allowed = false where id = a.id; end if;
    v_seed := floor(random() * 2147483647)::bigint;
    v_variant := case when e.online_variants = 'AB' and v_seed % 2 = 1 then 'B' else 'A' end;
    insert into v2.exam_attempts (exam_id, student_id, attempt_no, variant, seed, deadline_at, session_id, session_seen_at)
    values (e.id, auth.uid(), coalesce(a.attempt_no, 0) + 1, v_variant, v_seed,
            least(now() + make_interval(mins => e.duration_min), e.close_at), p_session, now())
    returning * into a;
  elsif a.status = 'in-progress' then
    if a.session_id is distinct from p_session then
      if a.session_seen_at > now() - interval '45 seconds' then
        v_other := true;
        insert into v2.integrity_events (attempt_id, kind) values (a.id, 'duplicate-session');
      else
        insert into v2.integrity_events (attempt_id, kind) values (a.id, 'resume');
      end if;
    end if;
    update v2.exam_attempts set session_id = p_session, session_seen_at = now() where id = a.id returning * into a;
  end if;
  return jsonb_build_object(
    'exam', v2._exam_public(e), 'attemptId', a.id, 'attemptNo', a.attempt_no, 'variant', a.variant, 'seed', a.seed,
    'startedAt', a.started_at, 'deadlineAt', a.deadline_at, 'serverNow', now(), 'status', a.status, 'otherSession', v_other,
    'items', case when a.status = 'in-progress' then coalesce((
        select jsonb_agg(v2.item_to_json(i, null, false) - 'explanation' - 'hint') from v2._exam_slots(e.paper, a.variant) s join v2.items i on i.id = s.item_id), '[]'::jsonb)
      else '[]'::jsonb end,
    'points', coalesce((select jsonb_object_agg(s.item_id, s.points) from v2._exam_slots(e.paper, a.variant) s), '{}'::jsonb),
    'answers', coalesce((select jsonb_object_agg(x.item_id, jsonb_build_object('response', x.response, 'ms', x.ms, 'flagged', x.flagged, 'savedAt', x.saved_at))
                         from v2.exam_answers x where x.attempt_id = a.id), '{}'::jsonb),
    'essays', case when a.status = 'in-progress' then coalesce((select jsonb_agg(x - 'guide') from jsonb_array_elements(e.essays) x), '[]'::jsonb)
                   else '[]'::jsonb end,
    'essayAnswers', a.essay_answers);
end $$;

create or replace function v2.onthi_start(p_set uuid, p_assignment uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_grade smallint := v2._onthi_require_student();
  v_uid uuid := auth.uid();
  s v2.onthi_sets;
  a v2.onthi_attempts;
  g v2.onthi_assignments;
  v_lock text;
  v_st jsonb;
  v_round jsonb;
  v_need int;
begin
  if p_assignment is null then
    select * into s from v2.onthi_sets where id = p_set and status = 'published' and grade = v_grade;
    if s.id is null then
      -- Lần đang làm dở (vd bài giao) của bài chưa mở cho cả khối vẫn làm tiếp được.
      select st.* into s from v2.onthi_sets st
      where st.id = p_set and exists (select 1 from v2.onthi_attempts x where x.set_id = st.id and x.student_id = v_uid and x.status = 'in-progress');
    end if;
  else
    select * into g from v2.onthi_assignments where id = p_assignment;
    if g.id is null or g.grade <> v_grade or not (p_set = any (g.set_ids)) or not v2._onthi_asg_targeted(g, v_uid) then
      raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
    end if;
    select * into s from v2.onthi_sets where id = p_set;
  end if;
  if s.id is null then raise exception 'Không tìm thấy bài luyện này.' using errcode = 'P0002'; end if;

  select * into a from v2.onthi_attempts where set_id = s.id and student_id = v_uid and status = 'in-progress';
  if a.id is not null and now() > a.deadline_at + interval '30 seconds' then
    return jsonb_build_object('overdueAttemptId', a.id);
  end if;

  if g.id is not null and (a.id is null or a.assignment_id is distinct from g.id) then
    v_st := v2._onthi_asg_state(g, v_uid);
    select r into v_round from jsonb_array_elements(v_st -> 'rounds') r where r ->> 'setId' = s.id::text;
    if not coalesce((v_round ->> 'open')::boolean, false) then
      if v_st ->> 'state' = 'upcoming' then raise exception 'Bài này chưa mở.' using errcode = 'P0001'; end if;
      if v_st ->> 'state' = 'closed' then raise exception 'Đã hết hạn làm bài này.' using errcode = 'P0001'; end if;
      select min(o) into v_need from jsonb_array_elements(v_st -> 'rounds') with ordinality as r(x, o)
      where o < array_position(g.set_ids, s.id) and not (x ->> 'done')::boolean;
      if v_need is not null then raise exception 'Em cần hoàn thành vòng % trước nhé.', v_need using errcode = 'P0001'; end if;
      raise exception 'Em đã hết lượt làm vòng này. Em nhờ thầy/cô cho làm thêm nhé.' using errcode = 'P0001';
    end if;
    if a.id is not null and a.assignment_id is null then
      update v2.onthi_attempts set assignment_id = g.id where id = a.id returning * into a;
    end if;
  end if;

  if a.id is null then
    if g.id is null then
      v_lock := v2._onthi_locked_by(s, v_uid);
      if v_lock is not null then raise exception 'Em cần đạt bài "%" trước nhé.', v_lock using errcode = 'P0001'; end if;
    end if;
    insert into v2.onthi_attempts (set_id, student_id, started_at, deadline_at, assignment_id)
    values (s.id, v_uid, now(), now() + make_interval(mins => s.minutes), g.id)
    on conflict (set_id, student_id) where status = 'in-progress' do nothing
    returning * into a;
    if a.id is null then select * into a from v2.onthi_attempts where set_id = s.id and student_id = v_uid and status = 'in-progress'; end if;
  end if;
  return v2.jsonb_compact(jsonb_build_object(
    'attemptId', a.id, 'setId', s.id, 'assignmentId', a.assignment_id, 'style', s.style, 'title', s.title, 'minutes', s.minutes,
    'points', s.points, 'maxScore', cardinality(s.item_ids) * s.points, 'passScore', s.pass_score,
    'startedAt', a.started_at, 'deadlineAt', a.deadline_at, 'serverNow', now(),
    'items', coalesce((select jsonb_agg(v2.item_to_json(i, null, false) - 'explanation' - 'hint' order by u.o)
                       from unnest(s.item_ids) with ordinality as u(iid, o) join v2.items i on i.id = u.iid), '[]'::jsonb),
    'answers', coalesce((select jsonb_object_agg(x.item_id, jsonb_build_object('response', x.response, 'ms', x.ms))
                         from v2.onthi_answers x where x.attempt_id = a.id), '{}'::jsonb)));
end $$;

create or replace function v2.cup_play(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  c v2.cups;
  m v2.cup_matches;
  v_uid uuid := auth.uid();
  v_items text[];
  v_code text;
  v_d v2.duels;
  i int := 0;
begin
  c := v2._cup_load(p_id, false);
  perform v2._cup_tick(c.id);
  select * into c from v2.cups where id = p_id;
  if c.status <> 'running' then raise exception 'Giải đấu không còn diễn ra.' using errcode = '22023'; end if;
  select * into m from v2.cup_matches where cup_id = c.id and round = c.round and v_uid in (p1, p2) for update;
  if not found then raise exception 'Em không có trận ở vòng này.' using errcode = 'P0002'; end if;
  if m.status <> 'open' then raise exception 'Trận của em ở vòng này đã có kết quả.' using errcode = '22023'; end if;
  if now() < m.opens_at then raise exception 'Vòng % chưa mở. Em quay lại lúc % nhé!', m.round,
       to_char(m.opens_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') using errcode = '22023'; end if;
  if m.duel_id is null then
    v_items := v2._cup_items(c, m.p1, m.p2);
    if cardinality(v_items) < 3 then raise exception 'Giải chưa đủ câu hỏi. Em báo thầy/cô nhé.' using errcode = 'P0002'; end if;
    loop
      v_code := (1000 + floor(random() * 9000))::int::text;
      exit when not exists (select 1 from v2.duels where code = v_code and status in ('waiting', 'playing'));
      i := i + 1;
      if i > 50 then raise exception 'Máy chủ đang bận, em thử lại sau ít giây nhé.' using errcode = '54000'; end if;
    end loop;
    insert into v2.duels (code, mode, class_id, subject, grade, players, item_ids, seed, status, created_by, started_at, scope)
    values (v_code, 'cup', c.class_id, c.subject, c.grade, array[m.p1, m.p2], v_items, floor(random() * 2147483647)::int,
            'playing', c.created_by, now(), c.scope)
    returning * into v_d;
    update v2.cup_matches set duel_id = v_d.id where cup_id = m.cup_id and round = m.round and slot = m.slot;
  else
    select * into v_d from v2.duels where id = m.duel_id;
  end if;
  return jsonb_build_object(
    'cupId', c.id, 'round', m.round, 'slot', m.slot, 'closesAt', m.closes_at,
    'opponent', v2._cup_player_json(case when m.p1 = v_uid then m.p2 else m.p1 end),
    'duel', v2.duel_json(v_d),
    'items', coalesce((select jsonb_agg(v2.item_to_json(it, null, false) - 'explanation' - 'hint' order by x.o)
                       from unnest(v_d.item_ids) with ordinality as x(id, o) join v2.items it on it.id = x.id), '[]'::jsonb),
    'answered', coalesce((select jsonb_agg(jsonb_build_object('q', a.q, 'correct', a.correct, 'points', a.points, 'ms', a.ms) order by a.q)
                          from v2.duel_answers a where a.duel_id = v_d.id and a.user_id = v_uid), '[]'::jsonb));
end $$;

create or replace function v2.live_screen(p_session uuid, p_pin text, p_since timestamptz default null, p_full boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_pin text := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');
  v_s v2.live_sessions;
  v_l v2.lessons;
  v_phase text;
  v_idx int;
  v_reveal boolean;
  v_open_keys boolean;
  v_slide v2.lesson_slides;
  v_show text[] := '{}';
  v_items jsonb;
  v_keys jsonb := '{}'::jsonb;
  v_resp jsonb;
begin
  if p_session is null or length(v_pin) <> 6 then
    return null;
  end if;
  select s.* into v_s from v2.live_sessions s
  where s.id = p_session and s.pin = v_pin and s.created_at > now() - interval '12 hours';
  if not found then
    return null;
  end if;

  v_phase := coalesce(v_s.state ->> 'phase', '');
  v_idx := v2.try_int(v_s.state ->> 'slideIndex');
  v_open_keys := v_phase = 'reveal';
  v_reveal := v_phase in ('reveal', 'ended');

  -- Đáp án chỉ của câu đang chiếu, chỉ khi đã hiện đáp án.
  if v_open_keys and v_idx is not null then
    select * into v_slide from v2.lesson_slides where lesson_id = v_s.lesson_id and position = v_idx;
    if found then
      select coalesce(array_agg(li.item_id), '{}') into v_show from v2.lesson_items li
      where li.lesson_id = v_s.lesson_id and li.slide_id = v_slide.id;
    end if;
    if nullif(v_s.state ->> 'activeItemId', '') is not null
       and exists (select 1 from v2.lesson_items li where li.lesson_id = v_s.lesson_id and li.item_id = v_s.state ->> 'activeItemId') then
      v_show := v_show || (v_s.state ->> 'activeItemId');
    end if;
    select coalesce(jsonb_object_agg(k.item_id, k.key), '{}'::jsonb) into v_keys
    from v2.item_keys k where k.item_id = any (v_show);
  end if;

  if p_full then
    select * into v_l from v2.lessons where id = v_s.lesson_id;
    select coalesce(jsonb_agg(v2.item_to_json(i, null, false) - 'explanation' - 'hint'), '[]'::jsonb) into v_items
    from (select distinct li.item_id from v2.lesson_items li where li.lesson_id = v_s.lesson_id limit 300) x
    join v2.items i on i.id = x.item_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'sessionId', r.session_id, 'userId', r.user_id, 'itemId', r.item_id, 'slideIndex', r.slide_index,
           'response', r.response, 'at', r.at)
         || case when v_reveal then v2.jsonb_compact(jsonb_build_object('correct', r.correct, 'score', r.score)) else '{}'::jsonb end
         order by r.at), '[]'::jsonb)
    into v_resp
  from v2.live_responses r
  where r.session_id = v_s.id
    and (p_since is null or r.at > p_since or (v_reveal and r.slide_index = v_idx));

  return v2.jsonb_compact(jsonb_build_object(
    'sessionId', v_s.id, 'pin', v_s.pin, 'lessonId', v_s.lesson_id,
    'state', v_s.state,
    'ended', v_s.ended_at is not null,
    'lesson', case when p_full and v_l.id is not null then v2.lesson_to_json(v_l, false) end,
    'items', case when p_full then v_items end,
    'keys', v_keys,
    'responses', v_resp,
    'now', now()));
end $$;

create or replace function v2._duel_pick_items(p_user uuid, p_grade int, p_subject text) returns text[]
language sql volatile security definer set search_path = v2, public as $$
  with st as (select v2._arena_settings((select class_id from v2.profiles where id = p_user)) as s),
  c as (
    select i.id, random() as r,
      exists (select 1 from v2.item_skills s join v2.skill_mastery m on m.skill_code = s.skill_code and m.user_id = p_user
              where s.item_id = i.id and m.level in ('dang-hoc', 'can-on')) as pref
    from st cross join v2.items i join v2.item_keys k on k.item_id = i.id and k.key is not null
    where i.grade = p_grade and i.subject = p_subject and not (i.id = any ((select v2_private.locked_item_ids())::text[]))
      and i.type in ('MCQ', 'LISTEN_CHOOSE', 'SHORT_ANSWER', 'MATH_MANIPULATIVE', 'MCQ_MULTIPLE', 'ORDERING')
      and ((st.s).source is distinct from 'picked' or i.id = any ((st.s).item_ids))
  ), p as (select id from c where pref order by r limit 4),
  o as (select id from c where id not in (select id from p) order by r limit 7),
  z as (select id from (select id, 0 as g from p union all select id, 1 from o) u order by g limit 7)
  select coalesce(array_agg(id order by random()), '{}') from z
$$;

create or replace function v2._cup_items(c v2.cups, p_a uuid, p_b uuid) returns text[]
language sql volatile security definer set search_path = v2, public as $$
  with seen as (
    select distinct unnest(d.item_ids) as id from v2.cup_matches m join v2.duels d on d.id = m.duel_id
    where m.cup_id = c.id and (m.p1 in (p_a, p_b) or m.p2 in (p_a, p_b))
  ), pool as (
    select i.id, (i.id in (select id from seen)) as old, random() as r
    from v2.items i join v2.item_keys k on k.item_id = i.id and k.key is not null
    where not (i.id = any ((select v2_private.locked_item_ids())::text[])) and i.type in ('MCQ', 'LISTEN_CHOOSE', 'SHORT_ANSWER', 'MATH_MANIPULATIVE', 'MCQ_MULTIPLE', 'ORDERING')
      and case when c.source = 'picked' then i.id = any (c.item_ids) else i.grade = c.grade and i.subject = c.subject end
  ), z as (select id from pool order by old, r limit c.questions)
  select coalesce(array_agg(id order by random()), '{}') from z
$$;

create or replace function v2.onthi_practice_items(p_style text, p_type text, p_limit int default 10) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare v_grade smallint := v2._onthi_require_student();
begin
  return coalesce((
    with pool as (
      select distinct i.id
      from v2.onthi_sets s cross join lateral unnest(s.item_ids) x join v2.items i on i.id = x
      where s.status = 'published' and s.grade = v_grade and s.style = p_style and i.type = p_type and not (i.id = any ((select v2_private.locked_item_ids())::text[]))
    ),
    pick as (select id from pool order by random() limit greatest(1, least(coalesce(p_limit, 10), 30)))
    select jsonb_agg(v2.item_to_json(i, null, false)) from v2.items i join pick on pick.id = i.id), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Lớp, thành viên lớp, liên kết phụ huynh, hồ sơ
-- -----------------------------------------------------------------------------
-- App không ghi thẳng các bảng này (dùng admin_save_class, mã liên kết, Edge Function school-admin) → chỉ quản trị được ghi thẳng.
drop policy if exists classes_insert on v2.classes;
create policy classes_insert on v2.classes for insert to authenticated with check ((select v2.is_admin()));
drop policy if exists classes_update on v2.classes;
create policy classes_update on v2.classes for update to authenticated using ((select v2.is_admin())) with check ((select v2.is_admin()));
drop policy if exists classes_delete on v2.classes;
create policy classes_delete on v2.classes for delete to authenticated using ((select v2.is_admin()));
drop policy if exists class_members_write on v2.class_members;
create policy class_members_write on v2.class_members for all to authenticated using ((select v2.is_admin())) with check ((select v2.is_admin()));
drop policy if exists guardian_links_write on v2.guardian_links;
create policy guardian_links_write on v2.guardian_links for all to authenticated using ((select v2.is_admin())) with check ((select v2.is_admin()));

-- Tên, tên đăng nhập, khối, lớp: chỉ quản trị sửa thẳng. Mọi người vẫn đổi được cài đặt, linh vật, màu của mình.
create or replace function v2.protect_profile_columns() returns trigger
language plpgsql set search_path = v2, public as $$
begin
  if current_user in ('authenticated', 'anon') and not v2.is_admin() then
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
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Kho ảnh, tệp đọc to, mã TV
-- -----------------------------------------------------------------------------
-- Ảnh thảo luận: thầy/cô của lớp; người gửi; hoặc ai đọc được bài có ảnh đó.
create or replace function v2.can_read_discussion_image(p_name text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (
    select 1 from v2.discussions d
    where d.id::text = split_part(p_name, '/', 1) and (
      v2.is_teacher_of_class(d.class_id)
      or (split_part(p_name, '/', 2) = auth.uid()::text and v2.has_profile())
      or exists (select 1 from v2.discussion_posts p
                 where p.discussion_id = d.id and p.images ? p_name
                   and v2.can_read_discussion_post(p.discussion_id, p.room_id, p.author_id, p.status))))
$$;
revoke execute on function v2.can_read_discussion_image(text) from public, anon;
grant execute on function v2.can_read_discussion_image(text) to authenticated, service_role;

drop policy if exists discussion_obj_read on storage.objects;
create policy discussion_obj_read on storage.objects for select to authenticated using (
  bucket_id = 'discussion' and v2.can_read_discussion_image(name)
);

drop policy if exists doc_to_insert on storage.objects;
create policy doc_to_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'doc-to' and (select v2.has_profile()) and v2._doc_to_owner(name) = auth.uid()
  and ((split_part(name, '/', 1) = 'mau' and v2.is_staff() and name ~* '\.(webm|ogg|m4a|mp3|wav)$')
    or (split_part(name, '/', 1) = 'hs' and name ~* '\.(webm|ogg|m4a|mp3|wav)$')
    or (split_part(name, '/', 1) = 'anh' and v2.is_staff() and name ~* '\.(jpg|jpeg|png|webp)$'))
);
drop policy if exists doc_to_read on storage.objects;
create policy doc_to_read on storage.objects for select to authenticated using (
  bucket_id = 'doc-to' and (select v2.has_profile())
  and (split_part(name, '/', 1) in ('mau', 'anh') or v2._doc_to_owner(name) = auth.uid()
    or v2.is_teacher_of_student(v2._doc_to_owner(name)) or v2.is_admin())
);

-- TV nhập mã lớp: mỗi địa chỉ mạng sai tối đa 30 lần trong 10 phút (địa chỉ được băm, tự xoá sau một giờ).
create table if not exists v2.pin_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (length(ip_hash) between 1 and 64),
  at timestamptz not null default now()
);
create index if not exists pin_attempts_idx on v2.pin_attempts (ip_hash, at desc);
alter table v2.pin_attempts enable row level security;
revoke all on table v2.pin_attempts from public, anon, authenticated;
grant all on table v2.pin_attempts to service_role;

create or replace function v2._client_ip_hash() returns text
language plpgsql stable set search_path = v2, public as $$
declare h jsonb; v text;
begin
  h := nullif(current_setting('request.headers', true), '')::jsonb;
  v := coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(btrim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''), 'khong-ro');
  return encode(sha256(convert_to('openedu:' || v, 'UTF8')), 'hex');
exception when others then
  return 'khong-ro';
end $$;
revoke execute on function v2._client_ip_hash() from public, anon, authenticated;

create or replace function v2.find_live_screen(p_pin text) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_pin text := regexp_replace(coalesce(p_pin, ''), '\D', '', 'g');
  v_ip text := v2._client_ip_hash();
  v_s v2.live_sessions;
  v_title text;
begin
  if length(v_pin) <> 6 then
    return null;
  end if;
  if (select count(*) from v2.pin_attempts where ip_hash = v_ip and at > now() - interval '10 minutes') >= 30 then
    raise exception 'Nhập sai mã quá nhiều lần. Thầy/cô chờ 10 phút rồi thử lại nhé.' using errcode = 'P0001';
  end if;
  select s.* into v_s from v2.live_sessions s
  where s.pin = v_pin and s.ended_at is null and s.created_at > now() - interval '12 hours'
  order by s.created_at desc limit 1;
  if not found then
    delete from v2.pin_attempts where at < now() - interval '1 hour';
    insert into v2.pin_attempts (ip_hash) values (v_ip);
    return null;
  end if;
  select l.title into v_title from v2.lessons l where l.id = v_s.lesson_id;
  return jsonb_build_object('sessionId', v_s.id, 'pin', v_s.pin, 'lessonId', v_s.lesson_id, 'lessonTitle', coalesce(v_title, ''));
end $$;
revoke execute on function v2.find_live_screen(text) from public;
grant execute on function v2.find_live_screen(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. Bản sao lưu (quản trị tải về máy: Quản trị → Lưu trữ)
-- -----------------------------------------------------------------------------
-- Bỏ các bảng chứa khoá bí mật, mã dùng một lần và nhật kí chống dò mã. Không gồm mật khẩu và ảnh / tệp trong kho.
create or replace function v2._backup_tables() returns setof text
language sql stable security definer set search_path = v2, public as $$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'v2' and c.relkind = 'r'
    and c.relname not in ('google_task_links', 'garden_tv_keys', 'lti_platform_keys', 'lti_jti', 'push_config', 'push_subscriptions',
                          'guardian_codes', 'guardian_code_attempts', 'signup_attempts', 'pin_attempts', 'notify_sent')
  order by 1
$$;

create or replace function v2.backup_tables() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare t text; n bigint; v jsonb := '[]'::jsonb;
begin
  perform v2._require_admin();
  for t in select v2._backup_tables() loop
    execute format('select count(*) from v2.%I', t) into n;
    v := v || jsonb_build_object('name', t, 'rows', n);
  end loop;
  return v;
end $$;

create or replace function v2.backup_rows(p_table text, p_offset int default 0, p_limit int default 500) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_order text; v jsonb;
begin
  perform v2._require_admin();
  if not exists (select 1 from v2._backup_tables() t where t = p_table) then
    raise exception 'Bảng này không có trong bản sao lưu.' using errcode = '22023';
  end if;
  select string_agg(format('t.%I', a.attname), ', ' order by k.ord) into v_order
  from pg_index i
  cross join lateral unnest(i.indkey::int2[]) with ordinality as k(attnum, ord)
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
  where i.indrelid = format('v2.%I', p_table)::regclass and i.indisprimary;
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from (select t.* from v2.%I t order by %s offset $1 limit $2) x',
                 p_table, coalesce(v_order, 't.ctid'))
    into v using greatest(0, coalesce(p_offset, 0)), least(1000, greatest(1, coalesce(p_limit, 500)));
  return v;
end $$;

revoke execute on function v2._backup_tables(), v2.backup_tables(), v2.backup_rows(text, int, int) from public, anon, authenticated;
grant execute on function v2.backup_tables(), v2.backup_rows(text, int, int) to authenticated;

notify pgrst, 'reload schema';
