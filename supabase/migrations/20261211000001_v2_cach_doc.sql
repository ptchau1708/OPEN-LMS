-- =============================================================================
-- OPEN-EDU · SQL 36 · Cách cho em đọc (docs/DOC_HIEU.md › Cách đọc) — cần SQL 35.
--   • Thầy/cô chọn cách đọc cho bài giao gói câu hỏi: một cách cho cả lớp + nhóm riêng (từng em) trong cùng bài giao.
--     Cách đọc: theo-bai (như trước) · huong-dan · ho-tro · doc-lap · tuy-chinh (bật / tắt từng phần).
--   • Cách đọc mặc định của em nằm trong hồ sơ: profiles.settings.readingMode (thầy/cô đặt, không cần bảng mới).
--   • Em chỉ nhận cách đọc của mình (reading_plan_mine) — không thấy nhóm, không thấy bạn nào ở nhóm nào.
-- Chạy lại nhiều lần không sao.
-- =============================================================================

create table if not exists v2.assignment_reading (
  assignment_id text primary key references v2.assignments (id) on delete cascade,
  cfg jsonb not null default '{}'::jsonb check (jsonb_typeof(cfg) = 'object'),
  updated_by uuid references v2.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table v2.assignment_reading enable row level security;
-- Không có quy tắc đọc / ghi trực tiếp: chỉ qua các hàm dưới (thầy/cô của lớp; em chỉ nhận cách đọc của mình).
revoke all on v2.assignment_reading from anon, authenticated;

-- ---------- làm sạch (= TS cleanPlan, cleanReadingChoice, cleanAssignmentReading) ----------
create or replace function v2._reading_plan_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = v2, public as $$
declare
  v jsonb := '{"warmup":true,"predict":true,"stops":true,"organizer":true,"ownQuestion":true,"paged":false,"simple":"offer","listen":"offer","easy":false,"hints":true,"fluency":true}'::jsonb;
  k text;
begin
  if jsonb_typeof(p) is distinct from 'object' then return v; end if;
  foreach k in array array['warmup', 'predict', 'stops', 'organizer', 'ownQuestion', 'paged', 'easy', 'hints', 'fluency'] loop
    if jsonb_typeof(p -> k) = 'boolean' then v := jsonb_set(v, array[k], p -> k); end if;
  end loop;
  if p ->> 'simple' in ('off', 'offer', 'first') then v := jsonb_set(v, '{simple}', to_jsonb(p ->> 'simple')); end if;
  if p ->> 'listen' in ('off', 'offer', 'auto') then v := jsonb_set(v, '{listen}', to_jsonb(p ->> 'listen')); end if;
  return v;
end $$;

create or replace function v2._reading_choice_clean(p jsonb) returns jsonb
language sql immutable set search_path = v2, public as $$
  select case
    when jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'mode', '') not in ('theo-bai', 'huong-dan', 'ho-tro', 'doc-lap', 'tuy-chinh') then null
    when p ->> 'mode' = 'tuy-chinh' then jsonb_build_object('mode', 'tuy-chinh', 'plan', v2._reading_plan_clean(p -> 'plan'))
    else jsonb_build_object('mode', p ->> 'mode') end
$$;

-- Tối đa 8 nhóm; chỉ em thuộc bài giao; mỗi em một nhóm (nhóm trước giữ em); bỏ nhóm trống.
create or replace function v2._reading_cfg_clean(p jsonb, a v2.assignments) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_groups jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_ids text[];
  v_choice jsonb;
  v_name text;
  g jsonb;
  i int;
  s text;
begin
  if jsonb_typeof(p) is distinct from 'object' then p := '{}'::jsonb; end if;
  if jsonb_typeof(p -> 'groups') = 'array' then
    for g, i in select e.value, e.o from jsonb_array_elements(p -> 'groups') with ordinality e(value, o) loop
      exit when jsonb_array_length(v_groups) >= 8;
      continue when jsonb_typeof(g) is distinct from 'object';
      v_choice := v2._reading_choice_clean(g -> 'choice');
      continue when v_choice is null;
      v_ids := '{}';
      if jsonb_typeof(g -> 'studentIds') = 'array' then
        for s in select jsonb_array_elements_text(g -> 'studentIds') loop
          if v2.try_uuid(s) is not null and not (s = any (v_seen)) and not (s = any (v_ids)) and v2._qpack_applies(a, s::uuid) then
            v_ids := v_ids || s;
          end if;
        end loop;
      end if;
      continue when cardinality(v_ids) = 0;
      v_seen := v_seen || v_ids;
      v_name := left(btrim(regexp_replace(coalesce(g ->> 'name', ''), '\s+', ' ', 'g')), 40);
      v_groups := v_groups || jsonb_build_object(
        'id', coalesce(nullif(left(coalesce(g ->> 'id', ''), 40), ''), 'g' || i),
        'name', coalesce(nullif(v_name, ''), 'Nhóm ' || i),
        'studentIds', to_jsonb(v_ids),
        'choice', v_choice);
    end loop;
  end if;
  return jsonb_build_object(
    'all', coalesce(v2._reading_choice_clean(p -> 'all'), '{"mode":"theo-bai"}'::jsonb),
    'keepProfile', coalesce(p -> 'keepProfile', 'true'::jsonb) <> 'false'::jsonb,
    'groups', v_groups);
end $$;

-- Cách đọc của một em: nhóm riêng > cách đọc riêng trong hồ sơ em (khi giữ) > cả lớp. (= TS resolveReading)
create or replace function v2._reading_resolve(p_assignment text, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_cfg jsonb := coalesce((select r.cfg from v2.assignment_reading r where r.assignment_id = p_assignment), '{}'::jsonb);
  v_prof jsonb := v2._reading_choice_clean((select pr.settings -> 'readingMode' from v2.profiles pr where pr.id = p_user));
  g jsonb;
begin
  if jsonb_typeof(v_cfg -> 'groups') = 'array' then
    for g in select e.value from jsonb_array_elements(v_cfg -> 'groups') e loop
      if (g -> 'studentIds') ? p_user::text then
        return jsonb_build_object('choice', coalesce(v2._reading_choice_clean(g -> 'choice'), '{"mode":"theo-bai"}'::jsonb), 'source', 'nhom', 'group', g ->> 'name');
      end if;
    end loop;
  end if;
  if coalesce(v_cfg -> 'keepProfile', 'true'::jsonb) <> 'false'::jsonb and v_prof is not null and v_prof ->> 'mode' <> 'theo-bai' then
    return jsonb_build_object('choice', v_prof, 'source', 'ho-so');
  end if;
  return jsonb_build_object('choice', coalesce(v2._reading_choice_clean(v_cfg -> 'all'), '{"mode":"theo-bai"}'::jsonb), 'source', 'ca-lop');
end $$;

-- ---------- thầy/cô ----------
create or replace function v2._reading_asg(p_assignment text) returns v2.assignments
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  perform v2._require_user();
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô dùng được chức năng này.' using errcode = '42501'; end if;
  select * into a from v2.assignments where id = p_assignment;
  if a.id is null or not v2._qpack_can_see(a) then raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002'; end if;
  if a.target_type <> 'qpack' then raise exception 'Cách đọc chỉ dùng cho bài giao gói câu hỏi.' using errcode = '22023'; end if;
  return a;
end $$;

-- Cách đọc của bài giao (null = chưa đặt: theo bài đọc + hồ sơ em).
create or replace function v2.assignment_reading_get(p_assignment text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments := v2._reading_asg(p_assignment);
begin
  return (select v2._reading_cfg_clean(r.cfg, a) from v2.assignment_reading r where r.assignment_id = a.id);
end $$;

create or replace function v2.assignment_reading_save(p_assignment text, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  a v2.assignments := v2._reading_asg(p_assignment);
  v jsonb := v2._reading_cfg_clean(p, a);
begin
  if v = '{"all":{"mode":"theo-bai"},"keepProfile":true,"groups":[]}'::jsonb then
    delete from v2.assignment_reading where assignment_id = a.id;
  else
    insert into v2.assignment_reading (assignment_id, cfg, updated_by, updated_at) values (a.id, v, auth.uid(), now())
    on conflict (assignment_id) do update set cfg = excluded.cfg, updated_by = excluded.updated_by, updated_at = now();
  end if;
  return v;
end $$;

-- ---------- em ----------
-- Cách đọc của em trong bài giao này (không có tên nhóm).
create or replace function v2.reading_plan_mine(p_assignment text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  perform v2._require_user();
  select * into a from v2.assignments where id = p_assignment;
  if a.id is null or not v2.can_see_assignment(a.class_id, a.student_ids, a.created_by) then
    raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
  end if;
  return v2._reading_resolve(a.id, auth.uid()) - 'group';
end $$;

revoke execute on function v2._reading_plan_clean(jsonb), v2._reading_choice_clean(jsonb), v2._reading_cfg_clean(jsonb, v2.assignments),
  v2._reading_resolve(text, uuid), v2._reading_asg(text) from public, anon, authenticated;
revoke execute on function v2.assignment_reading_get(text), v2.assignment_reading_save(text, jsonb), v2.reading_plan_mine(text) from public, anon;
grant execute on function v2.assignment_reading_get(text), v2.assignment_reading_save(text, jsonb), v2.reading_plan_mine(text) to authenticated;
