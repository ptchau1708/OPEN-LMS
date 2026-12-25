-- =============================================================================
-- OPEN-EDU · SQL 44 · Phân quyền dùng chức năng và ứng dụng cho học sinh, giáo viên — cần SQL 1–42.
--   Tài liệu: docs/PHAN_QUYEN.md
--
--  Mặc định mọi thứ đều MỞ như trước. Bảng v2.access_rules chỉ ghi những chỗ khác mặc định:
--    who = 'truong-hs'  tắt với học sinh cả trường (quản trị). Đã tắt thì lớp không tự mở lại được.
--    who = 'lop'        tắt với một lớp (chủ nhiệm, quản trị).
--    who = 'hs'         riêng một em, khác với lớp: lớp mở mà em không được dùng, hoặc lớp tắt mà em được dùng.
--    who = 'truong-gv'  tắt với mọi giáo viên (quản trị).     who = 'gv'  riêng một giáo viên, khác với mức chung.
--    key: 'dau-truong', 'on-thi'… (packages/contracts/src/access.ts) · 'app:<mã ứng dụng>' · 'trang:<mã trang học>'.
--  Quản trị luôn dùng được mọi thứ. Bài thầy/cô đã giao vẫn làm được dù phần tự luyện bị tắt.
--  App bản mới chạy được khi chưa có SQL này (mọi thứ mở như cũ; trang Phân quyền báo cần chạy SQL 44).
-- Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.access_rules (
  who text not null check (who in ('truong-hs', 'lop', 'hs', 'truong-gv', 'gv')),
  who_id text not null default '',
  key text not null check (key ~ '^([a-z0-9-]{2,40}|(app|trang):[A-Za-z0-9-]{1,64})$'),
  allow boolean not null,
  set_by uuid references v2.profiles (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (who, who_id, key),
  check ((who in ('truong-hs', 'truong-gv')) = (who_id = ''))
);
create index if not exists access_rules_key_idx on v2.access_rules (key);
create index if not exists access_rules_by_idx on v2.access_rules (set_by);
alter table v2.access_rules enable row level security;
-- Chỉ đọc, ghi qua các hàm bên dưới.
revoke all on v2.access_rules from anon, authenticated;
grant all on v2.access_rules to service_role;

-- -----------------------------------------------------------------------------
-- 1. Người này có bị tắt chức năng / ứng dụng này không
-- -----------------------------------------------------------------------------
create or replace function v2._access_off(p_user uuid, p_key text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select coalesce((
    select case p.role
      when 'student' then
        exists (select 1 from v2.access_rules r where r.who = 'truong-hs' and r.key = p_key and not r.allow)
        or not coalesce(
          (select r.allow from v2.access_rules r where r.who = 'hs' and r.who_id = p.id::text and r.key = p_key),
          (select r.allow from v2.access_rules r where r.who = 'lop' and r.who_id = p.class_id and r.key = p_key), true)
      when 'teacher' then
        not coalesce(
          (select r.allow from v2.access_rules r where r.who = 'gv' and r.who_id = p.id::text and r.key = p_key),
          (select r.allow from v2.access_rules r where r.who = 'truong-gv' and r.key = p_key), true)
      else false end
    from v2.profiles p where p.id = p_user), false)
$$;

create or replace function v2.can_use(p_key text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select not v2._access_off(auth.uid(), p_key)
$$;

-- App hỏi một lần: những gì người đang đăng nhập KHÔNG được dùng.
create or replace function v2.my_access() returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object('off', coalesce((
    select jsonb_agg(k.key order by k.key)
    from (select distinct r.key from v2.access_rules r join v2.profiles p on p.id = auth.uid()
          where (p.role = 'student' and (r.who = 'truong-hs' or (r.who = 'lop' and r.who_id = p.class_id) or (r.who = 'hs' and r.who_id = p.id::text)))
             or (p.role = 'teacher' and (r.who = 'truong-gv' or (r.who = 'gv' and r.who_id = p.id::text)))) k
    where v2._access_off(auth.uid(), k.key)), '[]'::jsonb))
$$;

-- Trang học: tắt "Ứng dụng học", tắt đúng trang đó, tắt trang chứa nó hoặc tắt ứng dụng mà trang mở.
create or replace function v2._page_off(p_user uuid, p_page uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  with recursive t as (
    select c.id, c.parent_id, c.app_id, 1 as d from v2.class_pages c where c.id = p_page
    union all
    select c.id, c.parent_id, null::text, t.d + 1 from t join v2.class_pages c on c.id = t.parent_id where t.d < 6)
  select v2._access_off(p_user, 'ung-dung')
      or exists (select 1 from t where v2._access_off(p_user, 'trang:' || t.id::text) or (t.app_id is not null and v2._access_off(p_user, 'app:' || t.app_id)))
$$;
create or replace function v2.can_open_page(p_page uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select not v2._page_off(auth.uid(), p_page)
$$;

-- Edge Function `lti` hỏi trước khi kí đăng nhập vào ứng dụng ngoài.
create or replace function v2.lti_may_open(p_user uuid, p_app text, p_page uuid default null) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select not (v2._access_off(p_user, 'app:' || p_app)
    or (exists (select 1 from v2.profiles p where p.id = p_user and p.role = 'student')
        and (v2._access_off(p_user, 'ung-dung') or (p_page is not null and v2._page_off(p_user, p_page)))))
$$;

-- -----------------------------------------------------------------------------
-- 2. Chủ nhiệm, quản trị đặt quyền
-- -----------------------------------------------------------------------------
-- Ứng dụng riêng / trang học do chính người này thêm: giáo viên cùng dạy cũng chọn được ai trong lớp được mở.
create or replace function v2._access_mine(p_class text, p_key text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select v2.is_staff() and v2.is_teacher_of_class(p_class) and case split_part(p_key, ':', 1)
    when 'app' then exists (select 1 from v2.external_apps a where a.id = substr(p_key, 5) and a.scope = 'teacher' and a.created_by = auth.uid())
    when 'trang' then exists (select 1 from v2.class_pages g where g.id::text = substr(p_key, 7) and g.class_id = p_class and g.created_by = auth.uid())
    else false end
$$;

create or replace function v2._access_homeroom(p_class text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select v2.is_admin() or (v2.is_staff() and exists (select 1 from v2.classes c where c.id = p_class and c.teacher_id = auth.uid()))
$$;

create or replace function v2._access_need(p_who text, p_class text, p_key text) returns void
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if p_who in ('truong-hs', 'truong-gv') then perform v2._require_admin(); return; end if;
  if p_who is distinct from 'lop' then raise exception 'Phạm vi phân quyền không hợp lệ.' using errcode = '22023'; end if;
  if not v2._access_homeroom(p_class) then
    if not v2._access_mine(p_class, p_key) then
      raise exception 'Chỉ giáo viên chủ nhiệm và quản trị phân quyền được cho học sinh của lớp.' using errcode = '42501';
    end if;
    -- Chủ nhiệm hoặc quản trị đã đặt thì người thêm ứng dụng không đổi lại được.
    if exists (select 1 from v2.access_rules r where r.key = p_key and r.set_by is distinct from auth.uid()
               and ((r.who = 'lop' and r.who_id = p_class)
                 or (r.who = 'hs' and exists (select 1 from v2.profiles s where s.id::text = r.who_id and s.class_id = p_class)))) then
      raise exception 'Giáo viên chủ nhiệm hoặc quản trị đã đặt quyền cho phần này. Thầy/cô liên hệ người đó để đổi.' using errcode = '42501';
    end if;
  end if;
  if p_key like 'trang:%' and not exists (select 1 from v2.class_pages g where g.id::text = substr(p_key, 7) and g.class_id = p_class) then
    raise exception 'Không tìm thấy trang học này trong lớp.' using errcode = 'P0002';
  end if;
end $$;

-- Những người mà mức chung (lớp / mọi giáo viên) áp dụng.
create or replace function v2._access_people(p_who text, p_class text) returns table (who text, id text)
language sql stable security definer set search_path = v2, public as $$
  select 'hs', p.id::text from v2.profiles p where p_who = 'lop' and p.role = 'student' and p.class_id = p_class
  union all
  select 'gv', p.id::text from v2.profiles p where p_who = 'truong-gv' and p.role = 'teacher'
$$;

-- Bật / tắt cho tất cả: cả lớp, học sinh cả trường, mọi giáo viên. Các ngoại lệ đã chọn riêng cho phần này được xoá.
create or replace function v2.access_switch(p_who text, p_class text, p_key text, p_allow boolean) returns void
language plpgsql security definer set search_path = v2, public as $$
declare v_id text := case when p_who = 'lop' then p_class else '' end;
begin
  perform v2._access_need(p_who, p_class, p_key);
  delete from v2.access_rules r using v2._access_people(p_who, p_class) x where r.who = x.who and r.who_id = x.id and r.key = p_key;
  if coalesce(p_allow, true) then
    delete from v2.access_rules where who = p_who and who_id = v_id and key = p_key;
  else
    insert into v2.access_rules (who, who_id, key, allow, set_by) values (p_who, v_id, p_key, false, auth.uid())
    on conflict (who, who_id, key) do update set allow = false, set_by = excluded.set_by, set_at = now();
  end if;
end $$;

-- Chọn từng người: đúng những người trong p_allowed được dùng. Mức chung giữ nguyên (em mới vào lớp theo mức chung).
create or replace function v2.access_pick(p_who text, p_class text, p_key text, p_allowed uuid[]) returns void
language plpgsql security definer set search_path = v2, public as $$
declare
  v_id text := case when p_who = 'lop' then p_class else '' end;
  v_ok text[] := coalesce(p_allowed, '{}')::text[];
  v_base boolean;
  v_all int;
  v_yes int;
begin
  if p_who = 'truong-hs' then raise exception 'Muốn chọn từng em thì vào phần của lớp.' using errcode = '22023'; end if;
  perform v2._access_need(p_who, p_class, p_key);
  select count(*), count(*) filter (where x.id = any (v_ok)) into v_all, v_yes from v2._access_people(p_who, p_class) x;
  if v_yes = v_all or v_yes = 0 then
    perform v2.access_switch(p_who, p_class, p_key, v_all > 0 and v_yes = v_all);
    return;
  end if;
  v_base := coalesce((select r.allow from v2.access_rules r where r.who = p_who and r.who_id = v_id and r.key = p_key), true);
  delete from v2.access_rules r using v2._access_people(p_who, p_class) x where r.who = x.who and r.who_id = x.id and r.key = p_key;
  insert into v2.access_rules (who, who_id, key, allow, set_by)
  select x.who, x.id, p_key, not v_base, auth.uid() from v2._access_people(p_who, p_class) x where (x.id = any (v_ok)) <> v_base;
end $$;

-- Bảng quyền để hiện trên màn hình. p_class null = phần của quản trị (cả trường, giáo viên).
create or replace function v2.access_board(p_class text default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_full boolean;
begin
  if p_class is null then
    perform v2._require_admin();
    return jsonb_build_object(
      'full', true,
      'rules', coalesce((select jsonb_agg(jsonb_build_object('who', r.who, 'id', r.who_id, 'key', r.key, 'allow', r.allow))
                         from v2.access_rules r where r.who in ('truong-hs', 'truong-gv', 'gv')), '[]'::jsonb),
      'apps', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'description', a.description, 'scope', a.scope) order by a.name)
                        from v2.external_apps a where a.enabled and a.scope = 'school'), '[]'::jsonb));
  end if;
  if not v2.is_staff() or not v2.is_teacher_of_class(p_class) then
    raise exception 'Chỉ thầy/cô của lớp xem được phần phân quyền.' using errcode = '42501';
  end if;
  v_full := v2._access_homeroom(p_class);
  return jsonb_build_object(
    'full', v_full,
    'rules', coalesce((select jsonb_agg(jsonb_build_object('who', r.who, 'id', r.who_id, 'key', r.key, 'allow', r.allow))
      from v2.access_rules r
      where r.who = 'truong-hs' or (r.who = 'lop' and r.who_id = p_class)
         or (r.who = 'hs' and r.who_id in (select x.id from v2._access_people('lop', p_class) x))), '[]'::jsonb),
    'apps', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'description', a.description, 'scope', a.scope,
          'owner', (select o.name from v2.profiles o where o.id = a.created_by and a.scope = 'teacher')) order by a.scope, a.name)
      from v2.external_apps a
      where a.enabled and (a.scope = 'school'
        or exists (select 1 from v2.classes c where c.id = p_class and c.teacher_id = a.created_by)
        or exists (select 1 from v2.class_members m where m.class_id = p_class and m.user_id = a.created_by and m.role = 'teacher'))), '[]'::jsonb),
    -- Giáo viên cùng dạy: những phần của chính mình.
    'mine', case when v_full then '[]'::jsonb else coalesce((select jsonb_agg(k) from (
        select 'app:' || a.id as k from v2.external_apps a where a.scope = 'teacher' and a.created_by = auth.uid()
        union all select 'trang:' || g.id::text from v2.class_pages g where g.class_id = p_class and g.created_by = auth.uid()) z), '[]'::jsonb) end);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Máy chủ chặn thật, không chỉ ẩn nút
-- -----------------------------------------------------------------------------
create or replace function v2._access_guard() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare v_uid uuid := coalesce(auth.uid(), v2.try_uuid(to_jsonb(new) ->> 'created_by'));
begin
  if v2._access_off(v_uid, tg_argv[0]) then
    raise exception '%', case when (select p.role from v2.profiles p where p.id = v_uid) = 'teacher'
      then 'Quản trị chưa mở chức năng này cho thầy/cô.' else 'Thầy/cô chưa mở phần này cho em.' end using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text[];
begin
  foreach t slice 1 in array array[
    ['discussions', 'thao-luan'], ['discussion_posts', 'thao-luan'], ['discussion_reactions', 'thao-luan'], ['duels', 'dau-truong'], ['cups', 'dau-truong'], ['cup_players', 'dau-truong'],
    ['user_items', 'cua-hang'], ['onthi_sets', 'on-thi'], ['onthi_assignments', 'on-thi'], ['live_sessions', 'truc-tiep'],
    ['exams', 'de-kiem-tra'], ['work_tasks', 'bai-viet'], ['passages', 'doc-hieu'], ['behavior_logs', 'thi-dua'], ['attendance', 'diem-danh'],
    ['parent_posts', 'phu-huynh'], ['parent_messages', 'phu-huynh'], ['class_pages', 'trang-hoc'],
    ['lessons', 'bai-giang'], ['tt27_evaluations', 'tt27']] loop
    execute format('drop trigger if exists phan_quyen on v2.%I', t[1]);
    execute format('create trigger phan_quyen before insert on v2.%I for each row execute function v2._access_guard(%L)', t[1], t[2]);
  end loop;
end $$;
-- Vào trận đấu của bạn (thêm mình vào players).
drop trigger if exists phan_quyen_vao on v2.duels;
create trigger phan_quyen_vao before update of players on v2.duels for each row
  when (cardinality(new.players) > cardinality(old.players)) execute function v2._access_guard('dau-truong');
-- Tự luyện ở Ôn thi; bài thầy/cô giao (có assignment_id) vẫn làm được.
drop trigger if exists phan_quyen on v2.onthi_attempts;
create trigger phan_quyen before insert on v2.onthi_attempts for each row when (new.assignment_id is null) execute function v2._access_guard('on-thi');
-- Giáo viên tự thêm ứng dụng ngoài.
drop trigger if exists phan_quyen on v2.external_apps;
create trigger phan_quyen before insert on v2.external_apps for each row when (new.scope = 'teacher') execute function v2._access_guard('ung-dung-rieng');

-- Đấu trường: báo đúng lí do trước khi xét giờ mở, kiểu chơi (phần còn lại như SQL 22).
create or replace function v2._arena_require(p_class text, p_mode text) returns v2.arena_settings
language plpgsql stable security definer set search_path = v2, public as $$
declare s v2.arena_settings := v2._arena_settings(p_class);
begin
  if v2._access_off(auth.uid(), 'dau-truong') then
    raise exception 'Thầy/cô chưa mở phần này cho em.' using errcode = '42501';
  end if;
  if not s.enabled then
    raise exception 'Thầy/cô đang tạm đóng Đấu trường. Em quay lại sau nhé!' using errcode = '42501';
  end if;
  if not v2._arena_open(s.hours) then
    raise exception 'Đấu trường đang đóng cửa. Em xem giờ mở ở trang Đấu trường nhé!' using errcode = '42501';
  end if;
  if p_mode is not null and not (p_mode = any (s.modes)) then
    raise exception '%', case when p_mode = 'duel' then 'Thầy/cô đang tạm tắt Đấu 1–1.' else 'Thầy/cô đang tạm tắt Leo tháp.' end using errcode = '42501';
  end if;
  return s;
end $$;

-- Học sinh không đọc được trang học, phòng thảo luận đã tắt với em. Thầy/cô vẫn xem được để quản lí.
drop policy if exists phan_quyen on v2.class_pages;
create policy phan_quyen on v2.class_pages as restrictive for select to authenticated using ((select v2.is_staff()) or v2.can_open_page(id));
drop policy if exists phan_quyen on v2.discussions;
create policy phan_quyen on v2.discussions as restrictive for select to authenticated using ((select v2.is_staff()) or (select v2.can_use('thao-luan')));
drop policy if exists phan_quyen on v2.discussion_posts;
create policy phan_quyen on v2.discussion_posts as restrictive for select to authenticated using ((select v2.is_staff()) or (select v2.can_use('thao-luan')));

-- Không báo cho học sinh về phần em không vào được (bấm vào cũng chỉ thấy "chưa mở").
create or replace function v2._access_notify() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  if (select p.role from v2.profiles p where p.id = new.user_id) = 'student'
     and v2._access_off(new.user_id, case when new.link like '/thao-luan%' then 'thao-luan' else 'dau-truong' end) then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists phan_quyen on v2.notifications;
create trigger phan_quyen before insert on v2.notifications for each row
  when (new.link like '/thao-luan%' or new.link like '/choi%') execute function v2._access_notify();

-- Danh sách ứng dụng ngoài: như SQL 40, bỏ những ứng dụng người này không được dùng.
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
    and v2.lti_may_open(auth.uid(), a.id)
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

-- "Đăng nhập bằng OPEN-EDU" (/ket-noi): chỉ app chung của trường mà em được dùng.
create or replace function v2.get_external_app(p_id text) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object('id', a.id, 'name', a.name, 'allowedOrigins', to_jsonb(a.allowed_origins))
  from v2.external_apps a
  where a.id = p_id and a.enabled and a.scope = 'school' and auth.uid() is not null and v2.lti_may_open(auth.uid(), a.id)
$$;

-- Trợ giúp AI: mọi việc AI đều lấy lượt ở đây trước (ai-gateway, ai-grade).
create or replace function v2.ai_quota_take(p_user uuid, p_bucket text, p_limit int) returns int
language plpgsql security definer set search_path = v2, public as $$
declare v_count int; v_role text := (select p.role from v2.profiles p where p.id = p_user);
begin
  if p_limit is null or p_limit <= 0 then
    return null;
  end if;
  -- Học sinh: chỉ phần gợi ý; bài nộp vẫn được chấm. Giáo viên: soạn, chấm, đọc bằng AI.
  if (v_role = 'teacher' or p_bucket = 'hint') and v2._access_off(p_user, 'ai') then
    raise exception '%', case when v_role = 'teacher' then 'Quản trị chưa mở trợ giúp AI cho thầy/cô.' else 'Thầy/cô chưa mở gợi ý AI cho em.' end using errcode = '42501';
  end if;
  insert into v2.ai_usage as u (user_id, day, bucket, count)
  values (p_user, v2.today_vn(), p_bucket, 1)
  on conflict (user_id, day, bucket) do update set count = u.count + 1, updated_at = now()
  where u.count < p_limit
  returning u.count into v_count;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Xoá lớp, tài khoản, ứng dụng, trang học thì xoá luôn quyền đã đặt
-- -----------------------------------------------------------------------------
create or replace function v2._access_cleanup() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  if tg_argv[0] = 'lop' then delete from v2.access_rules where who = 'lop' and who_id = old.id::text;
  elsif tg_argv[0] = 'nguoi' then delete from v2.access_rules where who in ('hs', 'gv') and who_id = old.id::text;
  else delete from v2.access_rules where key = tg_argv[0] || old.id::text; end if;
  return old;
end $$;
drop trigger if exists phan_quyen_don on v2.classes;
create trigger phan_quyen_don after delete on v2.classes for each row execute function v2._access_cleanup('lop');
drop trigger if exists phan_quyen_don on v2.profiles;
create trigger phan_quyen_don after delete on v2.profiles for each row execute function v2._access_cleanup('nguoi');
drop trigger if exists phan_quyen_don on v2.external_apps;
create trigger phan_quyen_don after delete on v2.external_apps for each row execute function v2._access_cleanup('app:');
drop trigger if exists phan_quyen_don on v2.class_pages;
create trigger phan_quyen_don after delete on v2.class_pages for each row execute function v2._access_cleanup('trang:');

-- -----------------------------------------------------------------------------
-- 5. Quyền gọi hàm
-- -----------------------------------------------------------------------------
revoke execute on function v2._access_off(uuid, text), v2._page_off(uuid, uuid), v2._access_mine(text, text), v2._access_homeroom(text),
  v2._access_need(text, text, text), v2._access_people(text, text), v2._access_guard(), v2._access_notify(), v2._access_cleanup(), v2.lti_may_open(uuid, text, uuid),
  v2.ai_quota_take(uuid, text, int) from public, anon, authenticated;
grant execute on function v2.lti_may_open(uuid, text, uuid), v2.ai_quota_take(uuid, text, int) to service_role;
revoke execute on function v2.can_use(text), v2.can_open_page(uuid), v2.my_access(), v2.access_switch(text, text, text, boolean),
  v2.access_pick(text, text, text, uuid[]), v2.access_board(text), v2.list_lti_tools(), v2.get_external_app(text) from public, anon;
grant execute on function v2.can_use(text), v2.can_open_page(uuid), v2.my_access(), v2.access_switch(text, text, text, boolean),
  v2.access_pick(text, text, text, uuid[]), v2.access_board(text), v2.list_lti_tools(), v2.get_external_app(text) to authenticated, service_role;

notify pgrst, 'reload schema';
