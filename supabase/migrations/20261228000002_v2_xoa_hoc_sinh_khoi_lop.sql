-- =============================================================================
-- OPEN-EDU · SQL 49 · Xoá học sinh khỏi lớp ngay ở trang Lớp học — cần SQL 1–43 (chạy trước hay sau SQL 48 đều được).
--   Tài liệu: docs/QUAN_LI_TAI_KHOAN.md
--
--  Trước đây chỉ quản trị đưa em ra khỏi lớp được (Quản trị → Tài khoản). SQL này cho giáo viên chủ nhiệm làm với lớp mình:
--    • Xoá khỏi lớp: em không còn trong danh sách lớp. Tài khoản, bài đã làm, sao, nhận xét giữ nguyên.
--    • Danh sách em đã xoá của lớp, để đưa em trở lại (về đúng tổ cũ nếu tổ còn).
--  Chủ nhiệm chỉ đưa lại được em đã xoá từ chính lớp mình và chưa vào lớp khác.
-- Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.class_removals (
  class_id text not null references v2.classes (id) on delete cascade,
  user_id uuid not null references v2.profiles (id) on delete cascade,
  team_id text references v2.class_teams (id) on delete set null,
  removed_by uuid references v2.profiles (id) on delete set null,
  removed_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
create index if not exists class_removals_user_idx on v2.class_removals (user_id);
-- Chỉ đọc, ghi qua ba hàm dưới đây.
alter table v2.class_removals enable row level security;
revoke all on v2.class_removals from public, anon, authenticated;
grant all on v2.class_removals to service_role;

-- Chủ nhiệm của lớp, hoặc quản trị (tài khoản bị khoá thì không).
create or replace function v2_private.need_homeroom(p_class text) returns void
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not (v2.is_admin() or (v2.is_staff() and exists (select 1 from v2.classes c where c.id = p_class and c.teacher_id = auth.uid()))) then
    raise exception 'Chỉ giáo viên chủ nhiệm và quản trị xoá được học sinh của lớp.' using errcode = '42501';
  end if;
end $$;

-- Trả về số em đã xoá khỏi lớp. Em không ở lớp này (vừa bị xoá trên máy khác) thì bỏ qua.
create or replace function v2.class_remove_students(p_class text, p_students uuid[]) returns int
language plpgsql security definer set search_path = v2, public as $$
declare v_ids uuid[];
begin
  perform v2_private.need_homeroom(p_class);
  if coalesce(cardinality(p_students), 0) = 0 then raise exception 'Chọn ít nhất một học sinh.' using errcode = '22023'; end if;
  if cardinality(p_students) > 300 then raise exception 'Mỗi lần xoá tối đa 300 em.' using errcode = '22023'; end if;
  v_ids := array(select p.id from v2.profiles p where p.id = any (p_students) and p.role = 'student'
    and (p.class_id = p_class or exists (select 1 from v2.class_members m where m.class_id = p_class and m.user_id = p.id and m.role = 'student')));
  if cardinality(v_ids) = 0 then raise exception 'Em này không còn trong lớp. Tải lại trang để xem danh sách mới.' using errcode = 'P0002'; end if;
  insert into v2.class_removals (class_id, user_id, team_id, removed_by)
  select p_class, x, (select m.team_id from v2.class_members m where m.class_id = p_class and m.user_id = x), auth.uid() from unnest(v_ids) x
  on conflict (class_id, user_id) do update set team_id = excluded.team_id, removed_by = excluded.removed_by, removed_at = now();
  delete from v2.class_members m where m.class_id = p_class and m.user_id = any (v_ids) and m.role = 'student';
  update v2.profiles set class_id = null, updated_at = now() where id = any (v_ids) and class_id = p_class;
  return cardinality(v_ids);
end $$;

-- Các em đã xoá khỏi lớp và hiện chưa ở lớp nào.
create or replace function v2.class_removed_students(p_class text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2_private.need_homeroom(p_class);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username, 'removed_at', r.removed_at,
      'by_name', (select b.name from v2.profiles b where b.id = r.removed_by)) order by r.removed_at desc, p.name)
    from v2.class_removals r join v2.profiles p on p.id = r.user_id
    where r.class_id = p_class and p.role = 'student' and p.class_id is null), '[]'::jsonb);
end $$;

-- Đưa em trở lại lớp. Trả về [{id, team_id}].
create or replace function v2.class_restore_students(p_class text, p_students uuid[]) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v_ids uuid[]; v_grade smallint; r record;
begin
  perform v2_private.need_homeroom(p_class);
  v_ids := array(select distinct x from unnest(coalesce(p_students, '{}')) x where x is not null);
  if cardinality(v_ids) = 0 then raise exception 'Chọn ít nhất một học sinh.' using errcode = '22023'; end if;
  if (select count(*) from v2.class_removals k join v2.profiles p on p.id = k.user_id
      where k.class_id = p_class and k.user_id = any (v_ids) and p.role = 'student') <> cardinality(v_ids) then
    raise exception 'Không thấy em này trong danh sách đã xoá của lớp.' using errcode = 'P0002';
  end if;
  select p.name, c.name as lop into r from v2.profiles p join v2.classes c on c.id = p.class_id where p.id = any (v_ids) limit 1;
  if found then raise exception '% đang ở lớp %. Nhờ quản trị chuyển lớp cho em.', r.name, r.lop using errcode = '22023'; end if;
  select c.grade into v_grade from v2.classes c where c.id = p_class;
  insert into v2.class_members (class_id, user_id, role, team_id)
  select p_class, k.user_id, 'student', k.team_id from v2.class_removals k where k.class_id = p_class and k.user_id = any (v_ids)
  on conflict (class_id, user_id) do nothing;
  update v2.profiles set class_id = p_class, grade = v_grade, updated_at = now() where id = any (v_ids);
  delete from v2.class_removals where class_id = p_class and user_id = any (v_ids);
  return (select jsonb_agg(jsonb_build_object('id', m.user_id, 'team_id', m.team_id)) from v2.class_members m where m.class_id = p_class and m.user_id = any (v_ids));
end $$;

revoke execute on function v2_private.need_homeroom(text) from public, anon, authenticated;
revoke execute on function v2.class_remove_students(text, uuid[]), v2.class_removed_students(text), v2.class_restore_students(text, uuid[]) from public, anon;
grant execute on function v2.class_remove_students(text, uuid[]), v2.class_removed_students(text), v2.class_restore_students(text, uuid[]) to authenticated, service_role;

notify pgrst, 'reload schema';
