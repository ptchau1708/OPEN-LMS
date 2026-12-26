-- =============================================================================
-- OPEN-EDU · SQL 45 · Câu hỏi, gói, bài đọc là của riêng người tạo; chia sẻ thì cả trường dùng được — cần SQL 1–44.
--   Tài liệu: docs/CHIA_SE_CAU_HOI.md
--
--  Mặc định CÁ NHÂN: chỉ người tạo (và quản trị) thấy. Mọi câu, gói, bài đọc đang có cũng chuyển về riêng của người tạo.
--  Người tạo bấm Chia sẻ: thầy cô khác trong trường thấy và DÙNG được (giao, đưa vào gói, đề, trò chơi), không sửa, không xoá.
--    v2.items.shared           chia sẻ từng câu.
--    v2.items.shared_by_pack   câu nằm trong gói / bài đọc đã chia sẻ của chính người soạn câu (máy tự ghi).
--    v2.qpacks.shared, v2.passages.shared
--  Thôi chia sẻ: không ai dùng mới được nữa; bài đã giao, gói, đề, bài luyện đã dùng câu đó vẫn chạy như thường.
--  Học sinh: phần tự luyện (đấu trường, leo tháp, ôn lại) chỉ lấy câu đã chia sẻ và câu của thầy cô dạy lớp em.
--  App bản mới chạy được khi chưa có SQL này (mọi giáo viên vẫn thấy hết như cũ; nút Chia sẻ báo cần chạy SQL 45).
-- Chạy lại nhiều lần được (không làm mất những gì đã chia sẻ).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Cột chia sẻ. Lần đầu thêm cột: câu, gói không có chủ (bộ mẫu chung cũ) vẫn để cả trường dùng.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'v2' and table_name = 'items' and column_name = 'shared') then
    alter table v2.items add column shared boolean not null default false;
    update v2.items set shared = true where owner_id is null;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'v2' and table_name = 'qpacks' and column_name = 'shared') then
    alter table v2.qpacks add column shared boolean not null default false;
    update v2.qpacks set shared = true where created_by is null;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'v2' and table_name = 'passages' and column_name = 'shared') then
    alter table v2.passages add column shared boolean not null default false;
    update v2.passages set shared = true where created_by is null;
  end if;
end $$;
alter table v2.items add column if not exists shared_by_pack boolean not null default false;

-- Câu nạp vào mà không có chủ (bộ mẫu chung, dữ liệu chuyển từ app cũ) thì cả trường dùng. Tài khoản thầy cô bị xoá sau này
-- (owner_id về trống) KHÔNG làm câu riêng thành câu chung: khi đó chỉ quản trị còn thấy.
create or replace function v2._trg_items_ownerless() returns trigger
language plpgsql set search_path = v2, public as $$
begin
  new.shared := true;
  return new;
end $$;
drop trigger if exists cau_khong_chu on v2.items;
create trigger cau_khong_chu before insert on v2.items for each row when (new.owner_id is null) execute function v2._trg_items_ownerless();

-- -----------------------------------------------------------------------------
-- 2. Ai dạy em này; câu nào người đang đăng nhập được dùng
-- -----------------------------------------------------------------------------
create or replace function v2_private.class_teachers(p_class text) returns uuid[]
language sql stable security definer set search_path = v2, public as $$
  select coalesce(array_agg(distinct s.t), '{}'::uuid[]) from (
    select c.teacher_id as t from v2.classes c where c.id = p_class and c.teacher_id is not null
    union all
    select m.user_id from v2.class_members m where m.class_id = p_class and m.role = 'teacher'
  ) s
$$;

create or replace function v2_private.teachers_of(p_user uuid) returns uuid[]
language sql stable security definer set search_path = v2, public as $$
  select coalesce(array_agg(distinct t), '{}'::uuid[])
  from (select v2.class_ids_of(p_user) as id) c cross join lateral unnest(v2_private.class_teachers(c.id)) t
$$;

-- Thầy cô của em đang đăng nhập (phụ huynh: thầy cô của các con).
create or replace function v2_private.my_teachers() returns uuid[]
language sql stable security definer set search_path = v2, public as $$
  select coalesce(array_agg(distinct t), '{}'::uuid[])
  from (select auth.uid() as id union select g.student_id from v2.guardian_links g where g.parent_id = auth.uid()) u
  cross join lateral unnest(v2_private.teachers_of(u.id)) t
$$;

-- Số câu là câu riêng của người khác (chưa chia sẻ), người đang đăng nhập không được dùng mới.
create or replace function v2_private.items_closed(p_ids text[]) returns int
language sql stable security definer set search_path = v2, public as $$
  select case when auth.uid() is null or coalesce(cardinality(p_ids), 0) = 0 or v2.is_admin() then 0
    else (select count(*)::int from v2.items i
          where i.id = any (p_ids) and not (i.shared or i.shared_by_pack or coalesce(i.owner_id = auth.uid(), false))) end
$$;

-- Câu riêng của người khác nhưng nằm trong thứ thầy/cô đang xem được: gói (của mình, đã chia sẻ, giao cho lớp mình), bài đọc,
-- bài luyện, bài giảng, đề, đấu trường, bài học sinh mình đã làm. Nhờ vậy thôi chia sẻ không làm hỏng việc đang dở.
create or replace function v2_private.items_in_use(p_ids text[]) returns text[]
language sql stable security definer set search_path = v2, public as $$
  with cls as materialized (
    select c.id from v2.classes c where c.teacher_id = auth.uid()
    union select m.class_id from v2.class_members m where m.user_id = auth.uid() and m.role = 'teacher'
  ), asg as materialized (
    select a.id, a.target_id from v2.assignments a
    where a.target_type = 'qpack' and (a.created_by = auth.uid() or a.class_id in (select id from cls))
  ), u as (
    select x from v2.qpacks q cross join lateral unnest(q.item_ids) x
     where q.item_ids && p_ids and (q.shared or q.created_by = auth.uid() or q.id::text in (select target_id from asg))
    union
    select x from v2.qpack_attempts t cross join lateral unnest(t.item_ids) x
     where t.item_ids && p_ids and t.assignment_id in (select id from asg)
    union
    select x from v2.passages p cross join lateral unnest(p.item_ids) x
     where p.item_ids && p_ids and (p.shared or p.created_by = auth.uid())
    union
    select x from v2.onthi_sets s cross join lateral unnest(s.item_ids) x
     where s.item_ids && p_ids and (s.status = 'published' or s.created_by = auth.uid())
    union
    select li.item_id from v2.lesson_items li join v2.lessons l on l.id = li.lesson_id
     where li.item_id = any (p_ids) and v2.lesson_visible(l.id, l.owner_id, l.status, l.grade)
    union
    select s ->> 'itemId' from v2.exams e
     cross join lateral jsonb_array_elements(coalesce(e.paper -> 'A', '[]'::jsonb) || coalesce(e.paper -> 'B', '[]'::jsonb)) s
     where e.class_id in (select id from cls)
    union
    select x from v2.arena_settings s cross join lateral unnest(s.item_ids) x
     where s.item_ids && p_ids and s.class_id in (select id from cls)
    union
    select x from v2.cups c cross join lateral unnest(c.item_ids) x
     where c.item_ids && p_ids and (c.created_by = auth.uid() or c.class_id in (select id from cls))
    union
    select e.object_id from v2.learning_events e
     where e.user_id in (select k from cls cross join lateral v2._class_student_ids(cls.id) k)
       and e.object_type = 'item' and e.object_id = any (p_ids)
  )
  select coalesce(array_agg(distinct x), '{}'::text[]) from u where x = any (p_ids)
$$;

revoke execute on function v2_private.class_teachers(text), v2_private.teachers_of(uuid), v2_private.items_closed(text[]), v2_private.items_in_use(text[])
  from public, anon, authenticated;
revoke execute on function v2_private.my_teachers() from public, anon;
grant execute on function v2_private.my_teachers() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Quyền đọc bảng câu hỏi, đáp án, kĩ năng của câu
-- -----------------------------------------------------------------------------
drop policy if exists items_read on v2.items;
create policy items_read on v2.items for select to authenticated using (
  case when (select v2.is_staff())
    then shared or shared_by_pack or owner_id = (select auth.uid()) or (select v2.is_admin())
    else grade = any ((select v2.my_grades())::smallint[])
      and (shared or shared_by_pack or owner_id = any ((select v2_private.my_teachers())::uuid[]))
      and not (id = any ((select v2_private.locked_item_ids())::text[]))
  end);

-- Đáp án, kĩ năng đi theo câu: thấy câu mới thấy.
drop policy if exists item_keys_read on v2.item_keys;
create policy item_keys_read on v2.item_keys for select to authenticated
  using ((select v2.is_staff()) and exists (select 1 from v2.items i where i.id = item_id));
drop policy if exists item_skills_read on v2.item_skills;
create policy item_skills_read on v2.item_skills for select to authenticated
  using (exists (select 1 from v2.items i where i.id = item_id));

-- Lấy câu theo mã. Thầy/cô: câu của mình, câu đã chia sẻ, câu nằm trong thứ đang xem được (kèm người soạn). Học sinh: như cũ.
create or replace function v2.get_items(p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_role text := v2._require_user();
  v_staff boolean := v_role in ('teacher', 'admin');
  v_locked text[] := '{}';
  v_open text[];
  v_rest text[];
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return '[]'::jsonb;
  end if;
  if cardinality(p_ids) > 300 then
    raise exception 'Mỗi lần chỉ lấy tối đa 300 câu hỏi.' using errcode = '22023';
  end if;
  if v_staff then
    v_open := array(select i.id from v2.items i where i.id = any (p_ids) and (v_role = 'admin' or i.shared or i.shared_by_pack or i.owner_id = auth.uid()));
    v_rest := array(select x from unnest(p_ids) x where not (x = any (v_open)));
    if cardinality(v_rest) > 0 then v_open := v_open || v2_private.items_in_use(v_rest); end if;
    return coalesce((
      select jsonb_agg(v2.item_to_json(i, k.key, k.item_id is not null)
                       || jsonb_build_object('ownerId', i.owner_id, 'shared', i.shared, 'sharedByPack', i.shared_by_pack) order by x.ord)
      from (select u.id, min(u.ord) as ord from unnest(p_ids) with ordinality as u(id, ord) group by u.id) x
      join v2.items i on i.id = x.id and i.id = any (v_open)
      left join v2.item_keys k on k.item_id = i.id
    ), '[]'::jsonb);
  end if;
  v_locked := array(select x from unnest(v2_private.locked_item_ids()) x where x = any (p_ids));
  return coalesce((
    select jsonb_agg(case when i.id = any (v_locked) then v2.item_to_json(i, null, false) - 'explanation' - 'hint'
                          else v2.item_to_json(i, null, false) end order by x.ord)
    from (select u.id, min(u.ord) as ord from unnest(p_ids) with ordinality as u(id, ord) group by u.id) x
    join v2.items i on i.id = x.id
    where (not (i.id = any (v_locked)) and v2.student_can_read_item(i.id, i.grade))
       or (i.id = any (v_locked) and exists (
             select 1 from v2.lesson_items li join v2.lessons l on l.id = li.lesson_id
             where li.item_id = i.id and v2.lesson_visible(l.id, l.owner_id, l.status, l.grade)))
  ), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Chia sẻ gói / bài đọc thì chia sẻ luôn các câu của người soạn nằm trong đó
-- -----------------------------------------------------------------------------
create or replace function v2_private.sync_shared_items(p_ids text[]) returns void
language sql volatile security definer set search_path = v2, public as $$
  update v2.items i set shared_by_pack = s.is_open
  from (
    select x.id,
           exists (select 1 from v2.qpacks q where q.shared and q.created_by is not distinct from x.owner_id and x.id = any (q.item_ids))
        or exists (select 1 from v2.passages p where p.shared and p.created_by is not distinct from x.owner_id and x.id = any (p.item_ids)) as is_open
    from v2.items x where x.id = any (p_ids)
  ) s
  where i.id = s.id and i.shared_by_pack is distinct from s.is_open
$$;
revoke execute on function v2_private.sync_shared_items(text[]) from public, anon, authenticated;

create or replace function v2._trg_share_sync() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare v_ids text[] := '{}';
begin
  if tg_op <> 'INSERT' and old.shared then v_ids := old.item_ids; end if;
  if tg_op <> 'DELETE' and new.shared then v_ids := v_ids || new.item_ids; end if;
  if cardinality(v_ids) > 0 then perform v2_private.sync_shared_items(v_ids); end if;
  return null;
end $$;
-- "update of": người soạn bị xoá tài khoản (created_by về trống) không làm gói đã chia sẻ mất câu.
drop trigger if exists chia_se_cau on v2.qpacks;
create trigger chia_se_cau after insert or delete or update of shared, item_ids on v2.qpacks for each row execute function v2._trg_share_sync();
drop trigger if exists chia_se_cau on v2.passages;
create trigger chia_se_cau after insert or delete or update of shared, item_ids on v2.passages for each row execute function v2._trg_share_sync();

-- -----------------------------------------------------------------------------
-- 5. Người nhận chỉ dùng: không sửa, không xoá gói / bài đọc của người khác; không dùng mới câu riêng của người khác
-- -----------------------------------------------------------------------------
create or replace function v2._trg_owner_only() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  if auth.uid() is not null and old.created_by is distinct from auth.uid() and not v2.is_admin() then
    raise exception 'Đây là phần thầy/cô khác chia sẻ: thầy/cô dùng được, chỉ người soạn mới sửa hoặc xoá.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
-- pg_trigger_depth() = 0: chỉ xét lệnh của người dùng, không chặn việc máy tự gỡ tên người soạn khi xoá tài khoản.
drop trigger if exists chi_nguoi_soan on v2.qpacks;
create trigger chi_nguoi_soan before update or delete on v2.qpacks for each row when (pg_trigger_depth() = 0) execute function v2._trg_owner_only();
drop trigger if exists chi_nguoi_soan on v2.passages;
create trigger chi_nguoi_soan before update or delete on v2.passages for each row when (pg_trigger_depth() = 0) execute function v2._trg_owner_only();

-- Câu mới đưa vào gói, bài đọc, bài luyện, đấu trường, giải đấu phải là câu của mình hoặc đã chia sẻ (câu có sẵn từ trước thì giữ).
create or replace function v2._trg_item_use() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare v_old text[] := '{}'; n int;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    v_old := old.item_ids;
  elsif tg_table_name = 'arena_settings' then
    -- insert … on conflict: dòng cũ của lớp đã có sẵn câu.
    select s.item_ids into v_old from v2.arena_settings s where s.class_id = new.class_id;
  end if;
  n := v2_private.items_closed(array(select x from unnest(new.item_ids) x where not (x = any (coalesce(v_old, '{}')))));
  if n > 0 then
    raise exception 'Có % câu là câu riêng của thầy/cô khác (chưa chia sẻ) nên không dùng được.', n using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists dung_cau on v2.qpacks;
create trigger dung_cau before insert or update of item_ids on v2.qpacks for each row execute function v2._trg_item_use();
drop trigger if exists dung_cau on v2.passages;
create trigger dung_cau before insert or update of item_ids on v2.passages for each row execute function v2._trg_item_use();
drop trigger if exists dung_cau on v2.onthi_sets;
create trigger dung_cau before insert or update of item_ids on v2.onthi_sets for each row execute function v2._trg_item_use();
drop trigger if exists dung_cau on v2.arena_settings;
create trigger dung_cau before insert or update of item_ids on v2.arena_settings for each row execute function v2._trg_item_use();
drop trigger if exists dung_cau on v2.cups;
create trigger dung_cau before insert or update of item_ids on v2.cups for each row execute function v2._trg_item_use();

-- Bài giảng, đề kiểm tra: như trên, thêm câu đang nằm trong thứ thầy/cô xem được (nhân bản bài giảng, giao đề cho lớp khác, sửa bài cũ).
create or replace function v2_private.items_barred(p_ids text[]) returns int
language plpgsql stable security definer set search_path = v2, public as $$
declare v text[];
begin
  if v2_private.items_closed(p_ids) = 0 then return 0; end if;
  v := array(select i.id from v2.items i where i.id = any (p_ids) and not (i.shared or i.shared_by_pack or coalesce(i.owner_id = auth.uid(), false)));
  return cardinality(v) - cardinality(v2_private.items_in_use(v));
end $$;

create or replace function v2_private.slide_item_ids(p jsonb) returns text[]
language sql immutable set search_path = v2, public as $$
  select coalesce(array_agg(distinct x), '{}'::text[]) from (
    select p ->> 'itemId' as x
    union all select p -> 'item' ->> 'id' where jsonb_typeof(p -> 'item') = 'object'
    union all select q ->> 'itemId' from jsonb_array_elements(case when jsonb_typeof(p -> 'video' -> 'questions') = 'array' then p -> 'video' -> 'questions' else '[]'::jsonb end) q
  ) s where x is not null and x <> ''
$$;
revoke execute on function v2_private.items_barred(text[]), v2_private.slide_item_ids(jsonb) from public, anon, authenticated;

-- save_lesson xoá hết slide cũ rồi ghi lại: nhớ các câu bài giảng đang dùng, trong cùng lần lưu, để không chặn nhầm.
create or replace function v2._trg_slides_gone() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  perform set_config('v2.cau_bai_giang', concat_ws(E'\n', nullif(current_setting('v2.cau_bai_giang', true), ''),
    (select string_agg(distinct cu.lesson_id || E'\t' || x, E'\n') from cu cross join lateral unnest(v2_private.slide_item_ids(cu.data)) x)), true);
  return null;
end $$;
drop trigger if exists nho_cau on v2.lesson_slides;
create trigger nho_cau after delete on v2.lesson_slides referencing old table as cu for each statement execute function v2._trg_slides_gone();

create or replace function v2._trg_slide_item_use() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare v_old text[] := string_to_array(coalesce(current_setting('v2.cau_bai_giang', true), ''), E'\n'); n int;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and v2_private.slide_item_ids(new.data) <@ v2_private.slide_item_ids(old.data) then return new; end if;
  n := v2_private.items_barred(array(select x from unnest(v2_private.slide_item_ids(new.data)) x where not (new.lesson_id || E'\t' || x = any (v_old))));
  if n > 0 then
    raise exception 'Bài giảng có câu là câu riêng của thầy/cô khác (chưa chia sẻ) nên không dùng được.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists dung_cau on v2.lesson_slides;
create trigger dung_cau before insert or update of data on v2.lesson_slides for each row execute function v2._trg_slide_item_use();

create or replace function v2._trg_exam_item_use() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare n int;
begin
  if auth.uid() is null then return new; end if;
  n := v2_private.items_barred(array(
    select distinct s ->> 'itemId' from jsonb_array_elements(coalesce(new.paper -> 'A', '[]'::jsonb) || coalesce(new.paper -> 'B', '[]'::jsonb)) s where s ->> 'itemId' is not null));
  if n > 0 then
    raise exception 'Đề có % câu là câu riêng của thầy/cô khác (chưa chia sẻ) nên không dùng được.', n using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists dung_cau on v2.exams;
create trigger dung_cau before insert or update of paper on v2.exams for each row execute function v2._trg_exam_item_use();

-- Giao gói: gói của mình, gói đã chia sẻ, hoặc gói mình đã giao trước đó. Sửa bài đã giao thì không xét lại.
create or replace function v2._trg_assignment_qpack() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare q v2.qpacks;
begin
  if new.target_type <> 'qpack' then return new; end if;
  if v2.try_uuid(new.target_id) is not null then select * into q from v2.qpacks x where x.id = v2.try_uuid(new.target_id); end if;
  if q.id is null then
    raise exception 'Không tìm thấy gói câu hỏi này.' using errcode = '23503';
  end if;
  if auth.uid() is not null and not q.shared and q.created_by is distinct from auth.uid() and not v2.is_admin()
     and not exists (select 1 from v2.assignments a where a.target_type = 'qpack' and a.target_id = new.target_id and (a.id = new.id or a.created_by = auth.uid())) then
    raise exception 'Gói này là gói riêng của thầy/cô khác (chưa chia sẻ) nên không giao được.' using errcode = '42501';
  end if;
  new.settings := v2._qpack_norm_settings(coalesce(new.settings, '{}'::jsonb));
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Danh sách gói, bài đọc: của mình và của người khác đã chia sẻ
-- -----------------------------------------------------------------------------
create or replace function v2._qpack_json(p v2.qpacks) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', p.id, 'title', p.title, 'subject', p.subject, 'grade', p.grade, 'topics', to_jsonb(p.topics), 'itemIds', to_jsonb(p.item_ids),
    'note', p.note, 'createdBy', p.created_by, 'createdByName', (select x.name from v2.profiles x where x.id = p.created_by),
    'createdAt', p.created_at, 'updatedAt', p.updated_at, 'shared', p.shared,
    'assigned', (select count(*) from v2.assignments a where a.target_type = 'qpack' and a.target_id = p.id::text)))
$$;

create or replace function v2.qpack_list(p_subject text default null, p_grade int default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_all boolean := v2.is_admin();
begin
  perform v2._qpack_require_staff();
  return coalesce((select jsonb_agg(v2._qpack_json(p) order by p.updated_at desc) from v2.qpacks p
                   where (v_all or p.shared or p.created_by = auth.uid())
                     and (p_subject is null or p.subject = p_subject) and (p_grade is null or p.grade = p_grade)), '[]'::jsonb);
end $$;

create or replace function v2.qpack_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare p v2.qpacks;
begin
  perform v2._qpack_require_staff();
  select * into p from v2.qpacks where id = p_id;
  if p.id is null or not (v2.is_admin() or p.shared or coalesce(p.created_by = auth.uid(), false)
       or exists (select 1 from v2.assignments a where a.target_type = 'qpack' and a.target_id = p_id::text and v2._qpack_can_see(a))) then
    raise exception 'Không tìm thấy gói câu hỏi này.' using errcode = 'P0002';
  end if;
  return v2._qpack_json(p);
end $$;

create or replace function v2.qpack_delete(p_id uuid) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare p v2.qpacks; v_used text; v_by uuid; v_name text;
begin
  perform v2._qpack_require_staff();
  select * into p from v2.qpacks where id = p_id;
  if p.id is null then return; end if;
  if not (v2.is_admin() or coalesce(p.created_by = auth.uid(), false)) then
    raise exception 'Chỉ thầy/cô tạo gói này mới xoá được.' using errcode = '42501';
  end if;
  select a.title, a.created_by into v_used, v_by from v2.assignments a
   where a.target_type = 'qpack' and a.target_id = p_id::text order by (a.created_by is distinct from auth.uid()) desc limit 1;
  if v_used is not null and v_by is distinct from auth.uid() then
    select x.name into v_name from v2.profiles x where x.id = v_by;
    raise exception 'Gói đang được % giao cho học sinh (“%”) nên chưa xoá được. Bấm Chia sẻ, chọn Chỉ mình tôi để không ai dùng thêm.', coalesce(v_name, 'thầy/cô khác'), v_used using errcode = 'P0001';
  elsif v_used is not null then
    raise exception 'Gói đang được giao (“%”). Thầy/cô xoá bài giao đó trước nhé.', v_used using errcode = 'P0001';
  end if;
  delete from v2.qpacks where id = p_id;
end $$;

-- Bài đọc đi theo câu hỏi: gói đã chia sẻ có câu của bài đọc thì người nhận xem được cả bài đọc.
create or replace function v2_private.passage_open(p v2.passages) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select p.shared or coalesce(p.created_by = auth.uid(), false)
      or exists (select 1 from v2.items i where i.id = any (p.item_ids) and (i.shared or i.shared_by_pack)) or v2.is_admin()
$$;
revoke execute on function v2_private.passage_open(v2.passages) from public, anon, authenticated;

create or replace function v2._passage_json(p v2.passages, p_full boolean) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', p.id, 'title', p.title, 'author', p.author, 'genre', p.genre, 'body', p.body, 'image', p.image,
    'glossary', case when jsonb_array_length(p.glossary) > 0 then p.glossary end,
    'background', p.background,
    'warmup', case when p.warmup then true end,
    'simpleBody', p.simple_body,
    'midBody', p.mid_body,
    'guide', case when p.guide <> '{}'::jsonb then p.guide end,
    'organizer', p.organizer,
    'fluency', case when p.fluency then true end,
    'modelAudio', p.model_audio,
    'evidence', case when p.evidence <> '{}'::jsonb then
                  case when p_full then p.evidence
                       else (select jsonb_object_agg(e.key, jsonb_build_object('blocks', e.value -> 'blocks'))
                             from jsonb_each(p.evidence) e
                             where jsonb_typeof(e.value -> 'blocks') = 'array' and jsonb_array_length(e.value -> 'blocks') > 0) end end,
    'subject', p.subject, 'grade', p.grade, 'topics', to_jsonb(p.topics), 'itemIds', to_jsonb(p.item_ids),
    'note', case when p_full then p.note end,
    'createdBy', case when p_full then p.created_by end,
    'createdByName', case when p_full then (select x.name from v2.profiles x where x.id = p.created_by) end,
    'shared', case when p_full then p.shared end,
    'createdAt', p.created_at, 'updatedAt', p.updated_at,
    'packs', case when p_full then (select count(*) from v2.qpacks q where q.item_ids && p.item_ids and cardinality(p.item_ids) > 0
                                      and (q.shared or q.created_by = auth.uid() or v2.is_admin())) end))
$$;

create or replace function v2.passage_list(p_grade int default null, p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._passage_require_staff();
  return coalesce((select jsonb_agg(v2._passage_json(p, true) order by p.updated_at desc) from v2.passages p
                   where (p_grade is null or p.grade = p_grade) and (p_subject is null or p.subject = p_subject) and v2_private.passage_open(p)), '[]'::jsonb);
end $$;

create or replace function v2.passage_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare p v2.passages;
begin
  perform v2._passage_require_staff();
  select * into p from v2.passages where id = p_id;
  if p.id is null or not v2_private.passage_open(p) then raise exception 'Không tìm thấy bài đọc này.' using errcode = 'P0002'; end if;
  return v2._passage_json(p, true);
end $$;

-- -----------------------------------------------------------------------------
-- 7. Đấu trường tự chọn câu: chỉ câu đã chia sẻ và câu của thầy cô dạy em / lớp mở giải
-- -----------------------------------------------------------------------------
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
      and case when (st.s).source = 'picked' then i.id = any ((st.s).item_ids)
               else i.shared or i.shared_by_pack or i.owner_id = any ((select v2_private.teachers_of(p_user))::uuid[]) end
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
      and case when c.source = 'picked' then i.id = any (c.item_ids)
               else i.grade = c.grade and i.subject = c.subject
                    and (i.shared or i.shared_by_pack or i.owner_id = c.created_by or i.owner_id = any ((select v2_private.class_teachers(c.class_id))::uuid[])) end
  ), z as (select id from pool order by old, r limit c.questions)
  select coalesce(array_agg(id order by random()), '{}') from z
$$;

create or replace function v2._cup_pool_size(c v2.cups) returns int
language sql stable security definer set search_path = v2, public as $$
  select count(*)::int from v2.items i join v2.item_keys k on k.item_id = i.id and k.key is not null
  where i.type in ('MCQ', 'LISTEN_CHOOSE', 'SHORT_ANSWER', 'MATH_MANIPULATIVE', 'MCQ_MULTIPLE', 'ORDERING')
    and case when c.source = 'picked' then i.id = any (c.item_ids)
             else i.grade = c.grade and i.subject = c.subject
                  and (i.shared or i.shared_by_pack or i.owner_id = c.created_by or i.owner_id = any ((select v2_private.class_teachers(c.class_id))::uuid[])) end
$$;

-- -----------------------------------------------------------------------------
-- 8. App gọi: chia sẻ / thôi chia sẻ, tên người soạn, ai đang dùng phần của mình
-- -----------------------------------------------------------------------------
-- p_kind: 'cau' (câu hỏi), 'goi' (gói câu hỏi), 'bai-doc' (bài đọc).
-- Trả { done, denied, viaPack }: denied = của người khác hoặc không còn; viaPack = thôi chia sẻ rồi nhưng câu còn nằm trong gói đang chia sẻ.
create or replace function v2.bank_share(p_kind text, p_ids text[], p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_ids text[] := coalesce(p_ids, '{}');
  v_admin boolean := v2.is_admin();
  v_done text[];
  v_via text[] := '{}';
begin
  perform v2._qpack_require_staff();
  if p_on is null or p_kind is null or p_kind not in ('cau', 'goi', 'bai-doc') then raise exception 'Yêu cầu chia sẻ không hợp lệ.' using errcode = '22023'; end if;
  if cardinality(v_ids) > 2000 then raise exception 'Mỗi lần chia sẻ tối đa 2000 mục.' using errcode = '22023'; end if;
  if p_kind = 'cau' then
    v_done := array(select i.id from v2.items i where i.id = any (v_ids) and (v_admin or i.owner_id = auth.uid()));
    update v2.items set shared = p_on where id = any (v_done) and shared is distinct from p_on;
    if not p_on then v_via := array(select i.id from v2.items i where i.id = any (v_done) and i.shared_by_pack); end if;
  elsif p_kind = 'goi' then
    v_done := array(select q.id::text from v2.qpacks q where q.id::text = any (v_ids) and (v_admin or q.created_by = auth.uid()));
    update v2.qpacks set shared = p_on where id::text = any (v_done) and shared is distinct from p_on;
  else
    v_done := array(select p.id::text from v2.passages p where p.id::text = any (v_ids) and (v_admin or p.created_by = auth.uid()));
    update v2.passages set shared = p_on where id::text = any (v_done) and shared is distinct from p_on;
  end if;
  return jsonb_build_object('done', to_jsonb(v_done), 'viaPack', to_jsonb(v_via),
    'denied', to_jsonb(array(select distinct x from unnest(v_ids) x where not (x = any (v_done)))));
end $$;

-- Tên những thầy cô có câu trong ngân hàng mà người đang đăng nhập thấy được.
create or replace function v2.bank_authors() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_all boolean := v2.is_admin();
begin
  perform v2._qpack_require_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name)
    from v2.profiles p
    where p.id in (select i.owner_id from v2.items i where v_all or i.shared or i.shared_by_pack or i.owner_id = auth.uid())), '[]'::jsonb);
end $$;

-- Phần của mình đang được thầy cô khác dùng ở mấy chỗ (hỏi trước khi xoá hoặc thôi chia sẻ).
create or replace function v2.bank_usage(p_kind text, p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_admin boolean := v2.is_admin(); v_ids text[] := coalesce(p_ids, '{}'); r jsonb;
begin
  perform v2._qpack_require_staff();
  if cardinality(v_ids) > 2000 then raise exception 'Mỗi lần hỏi tối đa 2000 mục.' using errcode = '22023'; end if;
  with pk as (
    select q.id, q.created_by from v2.qpacks q where p_kind = 'goi' and q.id::text = any (v_ids) and (v_admin or q.created_by = auth.uid())
  ), it as (
    select i.id, i.owner_id from v2.items i
    where (v_admin or i.owner_id = auth.uid())
      and i.id = any (case p_kind
        when 'cau' then v_ids
        when 'goi' then array(select unnest(q.item_ids) from v2.qpacks q where q.id in (select id from pk))
        when 'bai-doc' then array(select unnest(p.item_ids) from v2.passages p where p.id::text = any (v_ids))
        else '{}'::text[] end)
  ), u as (
    select a.created_by as who, 'giao:' || a.id as ref from v2.assignments a join pk on a.target_type = 'qpack' and a.target_id = pk.id::text and a.created_by is distinct from pk.created_by
    union
    select q.created_by, 'goi:' || q.id from it join v2.qpacks q on it.id = any (q.item_ids) and q.created_by is distinct from it.owner_id
    union
    select s.created_by, 'luyen:' || s.id from it join v2.onthi_sets s on it.id = any (s.item_ids) and s.created_by is distinct from it.owner_id
    union
    select l.owner_id, 'giang:' || l.id from it join v2.lesson_items li on li.item_id = it.id join v2.lessons l on l.id = li.lesson_id and l.owner_id is distinct from it.owner_id
  )
  select jsonb_build_object('uses', count(*), 'teachers', coalesce(jsonb_agg(distinct p.name) filter (where p.name is not null), '[]'::jsonb)) into r
  from u left join v2.profiles p on p.id = u.who;
  return r;
end $$;

-- -----------------------------------------------------------------------------
-- 9. Quyền gọi hàm
-- -----------------------------------------------------------------------------
revoke execute on function v2._trg_items_ownerless(), v2._trg_share_sync(), v2._trg_owner_only(), v2._trg_item_use(), v2._trg_slides_gone(), v2._trg_slide_item_use(), v2._trg_exam_item_use(), v2._trg_assignment_qpack(), v2._qpack_json(v2.qpacks),
  v2._passage_json(v2.passages, boolean), v2._duel_pick_items(uuid, int, text), v2._cup_items(v2.cups, uuid, uuid), v2._cup_pool_size(v2.cups)
  from public, anon, authenticated;
revoke execute on function v2.get_items(text[]), v2.qpack_list(text, int), v2.qpack_get(uuid), v2.qpack_delete(uuid), v2.passage_list(int, text), v2.passage_get(uuid),
  v2.bank_share(text, text[], boolean), v2.bank_authors(), v2.bank_usage(text, text[]) from public, anon;
grant execute on function v2.get_items(text[]), v2.qpack_list(text, int), v2.qpack_get(uuid), v2.qpack_delete(uuid), v2.passage_list(int, text), v2.passage_get(uuid),
  v2.bank_share(text, text[], boolean), v2.bank_authors(), v2.bank_usage(text, text[]) to authenticated, service_role;

notify pgrst, 'reload schema';
