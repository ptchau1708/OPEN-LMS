-- =============================================================================
-- OPEN-EDU · SQL 50 · Sơ đồ chỗ ngồi của lớp — cần SQL 1–42.
--   Tài liệu: docs/SO_DO_LOP.md
--
--  Mỗi lớp lưu tối đa 5 sơ đồ (Ngày thường, Học nhóm, Kiểm tra…). Chủ nhiệm và quản trị sửa; giáo viên cùng dạy xem.
--  Học sinh, phụ huynh không đọc được. Giới hạn phải khớp packages/contracts/src/sodo.ts (SEAT_MAX, SEAT_PER).
-- Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.seat_plans (
  class_id text primary key references v2.classes (id) on delete cascade,
  data jsonb not null,
  updated_by uuid references v2.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
-- Chỉ đọc, ghi qua hai hàm dưới đây.
alter table v2.seat_plans enable row level security;
revoke all on v2.seat_plans from public, anon, authenticated;
grant all on v2.seat_plans to service_role;

create or replace function v2.seat_plan_get(p_class text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_teacher_of_class(p_class) then
    raise exception 'Chỉ giáo viên của lớp và quản trị xem được sơ đồ lớp.' using errcode = '42501';
  end if;
  return (select s.data || jsonb_build_object('updatedAt', s.updated_at, 'byName', (select p.name from v2.profiles p where p.id = s.updated_by))
    from v2.seat_plans s where s.class_id = p_class);
end $$;

-- Một sơ đồ gửi lên → bản đã soát: đúng khung, mỗi em một chỗ, chỉ em của lớp (em vừa ra khỏi lớp thì bỏ khỏi sơ đồ).
create or replace function v2_private.seat_plan_clean(p_class text, p jsonb) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_id text := coalesce(p ->> 'id', '');
  v_name text := btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g'));
  v_rows int := v2.try_int(p ->> 'rows');
  v_cols int := v2.try_int(p ->> 'cols');
  v_per int := v2.try_int(p ->> 'per');
  v_off jsonb;
  v_seats jsonb;
  v_pins jsonb;
begin
  if v_id !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'Sơ đồ không hợp lệ.' using errcode = '22023'; end if;
  if v_name = '' or length(v_name) > 40 then raise exception 'Tên sơ đồ dài từ 1 đến 40 kí tự.' using errcode = '22023'; end if;
  if v_rows is null or v_rows not between 1 and 10 or v_cols is null or v_cols not between 1 and 8 or v_per is null or v_per not in (1, 2, 4, 6) then
    raise exception 'Sơ đồ có tối đa 8 dãy, mỗi dãy 10 bàn, mỗi bàn 1, 2, 4 hoặc 6 chỗ.' using errcode = '22023';
  end if;
  if coalesce(jsonb_typeof(p -> 'seats'), 'object') <> 'object' or coalesce(jsonb_typeof(p -> 'off'), 'array') <> 'array' or coalesce(jsonb_typeof(p -> 'pins'), 'array') <> 'array' then
    raise exception 'Sơ đồ không hợp lệ.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(d order by d), '[]') into v_off from (
    select distinct d from jsonb_array_elements_text(coalesce(p -> 'off', '[]')) d
    where case when d ~ '^\d{1,2}\.\d$' then split_part(d, '.', 1)::int < v_rows and split_part(d, '.', 2)::int < v_cols else false end) x;
  select coalesce(jsonb_object_agg(k, sid), '{}') into v_seats from (
    select distinct on (e.value) e.key k, e.value sid from jsonb_each_text(coalesce(p -> 'seats', '{}')) e
    where case when e.key ~ '^\d{1,2}\.\d\.\d$' then split_part(e.key, '.', 1)::int < v_rows and split_part(e.key, '.', 2)::int < v_cols and split_part(e.key, '.', 3)::int < v_per else false end
      and not v_off ? regexp_replace(e.key, '\.\d$', '')
      and e.value in (select s.id::text from v2._class_student_ids(p_class) s(id))
    order by e.value, e.key) x;
  select coalesce(jsonb_agg(i order by i), '[]') into v_pins from (
    select distinct i from jsonb_array_elements_text(coalesce(p -> 'pins', '[]')) i where i in (select value from jsonb_each_text(v_seats))) x;
  return jsonb_build_object('id', v_id, 'name', v_name, 'rows', v_rows, 'cols', v_cols, 'per', v_per,
    'teacher', case when p ->> 'teacher' = 'phai' then 'phai' else 'trai' end, 'off', v_off, 'seats', v_seats, 'pins', v_pins);
end $$;

-- p_doc: { plans: [...], active }. Trả về bản đã lưu.
create or replace function v2.seat_plan_save(p_class text, p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v_plans jsonb; v_n int; v_active text := p_doc ->> 'active';
begin
  if not (v2.is_admin() or (v2.is_staff() and exists (select 1 from v2.classes c where c.id = p_class and c.teacher_id = auth.uid()))) then
    raise exception 'Chỉ giáo viên chủ nhiệm và quản trị sửa được sơ đồ lớp.' using errcode = '42501';
  end if;
  if not exists (select 1 from v2.classes c where c.id = p_class) then raise exception 'Không tìm thấy lớp này.' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_doc -> 'plans') is distinct from 'array' or length(p_doc::text) > 200000 then raise exception 'Sơ đồ không hợp lệ.' using errcode = '22023'; end if;
  v_n := jsonb_array_length(p_doc -> 'plans');
  if v_n not between 1 and 5 then raise exception 'Mỗi lớp có từ 1 đến 5 sơ đồ.' using errcode = '22023'; end if;
  select jsonb_agg(v2_private.seat_plan_clean(p_class, x.p) order by x.i) into v_plans from jsonb_array_elements(p_doc -> 'plans') with ordinality x(p, i);
  if (select count(distinct e ->> 'id') from jsonb_array_elements(v_plans) e) <> v_n then raise exception 'Sơ đồ không hợp lệ.' using errcode = '22023'; end if;
  if v_active is null or not exists (select 1 from jsonb_array_elements(v_plans) e where e ->> 'id' = v_active) then v_active := v_plans #>> '{0,id}'; end if;
  insert into v2.seat_plans (class_id, data, updated_by) values (p_class, jsonb_build_object('plans', v_plans, 'active', v_active), auth.uid())
  on conflict (class_id) do update set data = excluded.data, updated_by = excluded.updated_by, updated_at = now();
  return v2.seat_plan_get(p_class);
end $$;

revoke execute on function v2_private.seat_plan_clean(text, jsonb) from public, anon, authenticated;
revoke execute on function v2.seat_plan_get(text), v2.seat_plan_save(text, jsonb) from public, anon;
grant execute on function v2.seat_plan_get(text), v2.seat_plan_save(text, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';
