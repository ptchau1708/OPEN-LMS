-- =============================================================================
-- OPEN-EDU · SQL 47 · Trang quản trị: sửa giao diện, thực đơn, chữ, nội dung toàn trường; nhật ký, thùng rác — cần SQL 1–46.
--   Tài liệu: docs/QUAN_TRI.md
--
--  v2.site_settings   mỗi phần cài đặt giao diện một dòng: brand, banners, menuGv, menuHs, words, shop, badges.
--  v2.admin_log       quản trị đã đổi gì, lúc nào; giữ bản cũ để hoàn tác. Mục bị xoá nằm trong cột pack 60 ngày (thùng rác).
--  Mọi hàm admin_* chỉ quản trị gọi được. Người chưa đăng nhập chỉ đọc được tên, logo, màu và bảng tin của trang đăng nhập.
--  App bản mới chạy được khi chưa có SQL này (giao diện như bản gốc; trang quản trị báo cần chạy SQL 47).
-- Chạy lại nhiều lần được (không mất cài đặt, nhật ký).
-- =============================================================================

create table if not exists v2.site_settings (
  key text primary key check (key in ('brand', 'banners', 'menuGv', 'menuHs', 'words', 'shop', 'badges')),
  value jsonb not null,
  updated_by uuid references v2.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create table if not exists v2.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_id uuid references v2.profiles (id) on delete set null,
  by_name text not null default '',
  action text not null check (action in ('cai-dat', 'sua', 'xoa', 'them', 'vai-tro', 'hoan-tac')),
  kind text not null,
  target text not null default '',
  title text not null default '',
  before jsonb,
  after jsonb,
  pack jsonb,
  pack_rows int not null default 0,
  undone_at timestamptz
);
create index if not exists admin_log_trash_idx on v2.admin_log (id desc) where pack is not null;
alter table v2.site_settings enable row level security;
alter table v2.admin_log enable row level security;
revoke all on v2.site_settings, v2.admin_log from public, anon, authenticated;
grant all on v2.site_settings, v2.admin_log to service_role;

alter table v2.badges add column if not exists hidden boolean not null default false;

-- -----------------------------------------------------------------------------
-- 1. Nhật ký
-- -----------------------------------------------------------------------------
create or replace function v2_private.admin_note(p_action text, p_kind text, p_target text, p_title text, p_before jsonb, p_after jsonb, p_pack jsonb default null, p_rows int default 0)
returns bigint language plpgsql security definer set search_path = v2, public as $$
declare v_id bigint;
begin
  insert into v2.admin_log (by_id, by_name, action, kind, target, title, before, after, pack, pack_rows)
  values (auth.uid(), coalesce((select p.name from v2.profiles p where p.id = auth.uid()), ''), p_action, p_kind, left(coalesce(p_target, ''), 200), left(coalesce(p_title, ''), 300), p_before, p_after, p_pack, p_rows)
  returning id into v_id;
  -- Thùng rác giữ 60 ngày, nhật ký giữ 400 ngày.
  update v2.admin_log set pack = null where pack is not null and at < now() - interval '60 days';
  delete from v2.admin_log where at < now() - interval '400 days';
  return v_id;
end $$;

-- Rút gọn để hiện trong danh sách (logo, bài đọc dài…).
create or replace function v2_private.brief(p jsonb) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select case when p is null or jsonb_typeof(p) in ('null', 'number', 'boolean') then p
              when jsonb_typeof(p) = 'string' then to_jsonb(case when length(p #>> '{}') > 160 then left(p #>> '{}', 160) || '…' else p #>> '{}' end)
              when jsonb_typeof(p) = 'array' then to_jsonb(jsonb_array_length(p) || ' mục')
              else to_jsonb('…'::text) end
$$;

-- Trước → sau, theo từng ô. Bản ghi nhiều mục: lấy mục đầu.
create or replace function v2_private.log_changes(l v2.admin_log) returns jsonb
language plpgsql immutable set search_path = pg_catalog as $$
declare b jsonb := l.before; a jsonb := l.after; k text;
begin
  if l.action = 'xoa' then return '[]'::jsonb; end if;
  if l.action <> 'cai-dat' and jsonb_typeof(coalesce(b, a)) = 'object' then
    select x into k from jsonb_object_keys(coalesce(b, a)) x order by x limit 1;
    b := b -> k; a := a -> k;
    -- school_settings để mọi thứ trong một cột data.
    if b ? 'data' or a ? 'data' then b := b -> 'data'; a := a -> 'data'; end if;
  end if;
  if jsonb_typeof(coalesce(b, a)) <> 'object' or jsonb_typeof(coalesce(a, b)) <> 'object' then
    return jsonb_build_array(jsonb_build_object('field', '', 'from', v2_private.brief(b), 'to', v2_private.brief(a)));
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('field', x, 'from', v2_private.brief(b -> x), 'to', v2_private.brief(a -> x)) order by x)
    from (select jsonb_object_keys(coalesce(b, '{}')) x union select jsonb_object_keys(coalesce(a, '{}'))) u where b -> x is distinct from a -> x), '[]'::jsonb);
end $$;

-- Quản trị sửa lớp, tài khoản, năm học ở các trang sẵn có cũng vào nhật ký.
create or replace function v2._trg_admin_log() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare v_kind text := tg_argv[0]; v_cols text[] := string_to_array(tg_argv[1], ','); v_b jsonb; v_a jsonb; v_n int; v_id text; v_ten text;
begin
  if auth.uid() is null or coalesce(current_setting('v2.nhat_ky', true), '') = 'tat' or not v2.is_admin() then return null; end if;
  with d as (
    select to_jsonb(x) o, to_jsonb(y) n from cu x join moi y on (to_jsonb(x) ->> 'id') = (to_jsonb(y) ->> 'id')
  ), k as (
    select d.o ->> 'id' as id, d.n ->> 'name' as ten,
      (select jsonb_object_agg(c, d.o -> c) from unnest(v_cols) c where d.o -> c is distinct from d.n -> c) b,
      (select jsonb_object_agg(c, d.n -> c) from unnest(v_cols) c where d.o -> c is distinct from d.n -> c) a
    from d
  )
  select jsonb_object_agg(k.id, k.b), jsonb_object_agg(k.id, k.a), count(*), min(k.id), min(k.ten) into v_b, v_a, v_n, v_id, v_ten from k where k.b is not null;
  if v_n > 0 then
    perform v2_private.admin_note('sua', v_kind, v_id, coalesce(v_ten, 'Năm học, kì, môn học') || case when v_n > 1 then ' và ' || (v_n - 1) || ' mục khác' else '' end, v_b, v_a);
  end if;
  return null;
end $$;
drop trigger if exists nhat_ky on v2.classes;
create trigger nhat_ky after update on v2.classes referencing old table as cu new table as moi for each statement execute function v2._trg_admin_log('lop', 'name,grade,teacher_id');
drop trigger if exists nhat_ky on v2.profiles;
create trigger nhat_ky after update on v2.profiles referencing old table as cu new table as moi for each statement execute function v2._trg_admin_log('tai-khoan', 'name,class_id,locked');
drop trigger if exists nhat_ky on v2.school_settings;
create trigger nhat_ky after update on v2.school_settings referencing old table as cu new table as moi for each statement execute function v2._trg_admin_log('truong', 'data');

-- -----------------------------------------------------------------------------
-- 2. Cài đặt giao diện
-- -----------------------------------------------------------------------------
create or replace function v2.site_info() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_role text; v jsonb; v_who text;
begin
  select p.role into v_role from v2.profiles p where p.id = auth.uid() and not p.locked;
  select coalesce(jsonb_object_agg(s.key, s.value), '{}'::jsonb) into v from v2.site_settings s;
  if v_role = 'admin' then return v; end if;
  v_who := case v_role when 'student' then 'hs' when 'teacher' then 'gv' when 'parent' then 'ph' else 'dang-nhap' end;
  if v ? 'banners' then
    v := jsonb_set(v, '{banners}', coalesce((select jsonb_agg(b order by n) from jsonb_array_elements(v -> 'banners') with ordinality x(b, n)
      where b -> 'to' ? v_who and not coalesce((b ->> 'off')::boolean, false) and coalesce(nullif(b ->> 'until', '')::timestamptz, 'infinity') > now()), '[]'::jsonb));
  end if;
  -- Trang đăng nhập: chỉ những gì ai cũng thấy.
  if v_who = 'dang-nhap' then
    return jsonb_strip_nulls(jsonb_build_object('brand', v -> 'brand', 'banners', v -> 'banners', 'words', v -> 'words'));
  end if;
  return v;
end $$;

-- Giá trị đang chạy của cửa hàng, huy hiệu (để hoàn tác về đúng như trước).
create or replace function v2_private.site_now(p_key text) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select case p_key
    when 'shop' then (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'price', s.price, 'active', s.active) order by s.position, s.id) from v2.shop_items s)
    when 'badges' then (select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'hint', b.hint, 'min', b.min_value, 'active', not b.hidden) order by b.position, b.id) from v2.badges b where b.rule_kind is not null)
    else (select s.value from v2.site_settings s where s.key = p_key) end
$$;

create or replace function v2_private.site_write(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = v2, public as $$
declare v_logo text; x jsonb;
begin
  if p_key is null or not p_key = any (array['brand', 'banners', 'menuGv', 'menuHs', 'words', 'shop', 'badges']) then raise exception 'Không có phần cài đặt này.' using errcode = '22023'; end if;
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    delete from v2.site_settings where key = p_key;
    return;
  end if;
  if jsonb_typeof(p_value) <> (case when p_key in ('banners', 'shop', 'badges') then 'array' else 'object' end) then raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023'; end if;
  if octet_length(p_value::text) > (case p_key when 'brand' then 90000 when 'words' then 250000 else 60000 end) then raise exception 'Phần này dài quá. Thầy/cô rút gọn bớt nhé.' using errcode = '22023'; end if;
  -- Địa chỉ: chỉ trang web (http, https) hoặc trang trong app (/…). Chặn javascript:, data:, //…
  if exists (select 1 from jsonb_path_query(p_value, '$.**.url') u where jsonb_typeof(u) <> 'string' or (u #>> '{}') !~* '^(https?://[^\s]+|/([^/\s][^\s]*)?)$') then
    raise exception 'Địa chỉ phải bắt đầu bằng https:// (hoặc / nếu là trang trong app).' using errcode = '22023';
  end if;
  if p_key = 'brand' then
    v_logo := p_value ->> 'logo';
    if v_logo is not null and v_logo !~ '^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$' then raise exception 'Logo phải là ảnh PNG, JPG hoặc WebP.' using errcode = '22023'; end if;
    if length(coalesce(p_value ->> 'name', '')) > 30 then raise exception 'Tên ứng dụng dài tối đa 30 chữ.' using errcode = '22023'; end if;
  elsif p_key = 'banners' then
    if jsonb_array_length(p_value) > 10 then raise exception 'Đặt tối đa 10 bảng tin.' using errcode = '22023'; end if;
    for x in select * from jsonb_array_elements(p_value) loop
      if length(btrim(coalesce(x ->> 'text', ''))) not between 1 and 300 then raise exception 'Bảng tin dài từ 1 đến 300 chữ.' using errcode = '22023'; end if;
      if jsonb_typeof(x -> 'to') is distinct from 'array' then raise exception 'Chọn ai thấy bảng tin.' using errcode = '22023'; end if;
      begin
        perform nullif(x ->> 'from', '')::timestamptz, nullif(x ->> 'until', '')::timestamptz, (x ->> 'off')::boolean;
      exception when others then raise exception 'Ngày giờ của bảng tin chưa đúng.' using errcode = '22023'; end;
    end loop;
  elsif p_key = 'words' then
    for x in select w from jsonb_each(p_value) e(k, l) cross join lateral jsonb_array_elements(case when jsonb_typeof(l) = 'array' then l else '[]'::jsonb end) w loop
      if length(btrim(coalesce(x ->> 'from', ''))) not between 1 and 300 or length(btrim(coalesce(x ->> 'to', ''))) not between 1 and 300 then
        raise exception 'Chữ gốc và chữ mới dài từ 1 đến 300 chữ.' using errcode = '22023';
      end if;
    end loop;
  elsif p_key = 'shop' then
    for x in select * from jsonb_array_elements(p_value) loop
      if length(btrim(coalesce(x ->> 'name', ''))) not between 1 and 40 then raise exception 'Tên món đồ dài từ 1 đến 40 chữ.' using errcode = '22023'; end if;
      if coalesce(v2.try_int(x ->> 'price'), 0) not between 1 and 9999 then raise exception 'Giá từ 1 đến 9999 xu.' using errcode = '22023'; end if;
      update v2.shop_items set name = btrim(x ->> 'name'), price = v2.try_int(x ->> 'price'), active = coalesce((x ->> 'active')::boolean, true) where id = x ->> 'id';
    end loop;
  elsif p_key = 'badges' then
    for x in select * from jsonb_array_elements(p_value) loop
      if length(btrim(coalesce(x ->> 'title', ''))) not between 1 and 60 or length(btrim(coalesce(x ->> 'hint', ''))) not between 1 and 120 then
        raise exception 'Tên huy hiệu dài tối đa 60 chữ, gợi ý tối đa 120 chữ, không để trống.' using errcode = '22023';
      end if;
      if coalesce(v2.try_int(x ->> 'min'), 0) not between 1 and 9999 then raise exception 'Mốc nhận huy hiệu từ 1 đến 9999.' using errcode = '22023'; end if;
      update v2.badges set title = btrim(x ->> 'title'), hint = btrim(x ->> 'hint'), min_value = v2.try_int(x ->> 'min'), hidden = not coalesce((x ->> 'active')::boolean, true) where id = x ->> 'id' and rule_kind is not null;
    end loop;
  end if;
  insert into v2.site_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
end $$;

create or replace function v2.admin_site_save(p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v_old jsonb;
begin
  perform v2._require_admin();
  perform pg_advisory_xact_lock(hashtext('v2.site:' || coalesce(p_key, '')));
  v_old := v2_private.site_now(p_key);
  perform v2_private.site_write(p_key, p_value);
  if v_old is distinct from nullif(p_value, 'null'::jsonb) then
    perform v2_private.admin_note('cai-dat', p_key, p_key, '', v_old, nullif(p_value, 'null'::jsonb));
  end if;
  return v2.site_info();
end $$;

-- Huy hiệu đã tắt thì không trao mới (huy hiệu các em đã có vẫn giữ).
create or replace function v2.evaluate_badges() returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_uid uuid := auth.uid();
  v_stats jsonb;
  v_first boolean;
begin
  if v2._require_user() <> 'student' then return '[]'::jsonb; end if;
  v_first := not exists (select 1 from v2.badge_evals e where e.user_id = v_uid);
  v_stats := v2._badge_stats(v_uid);
  insert into v2.user_badges (user_id, badge_id, seen_at)
  select v_uid, b.id, case when v_first then now() end
  from v2.badges b
  where b.rule_kind is not null and not b.hidden and v2._badge_stat_value(v_stats, b.rule_kind, b.subject) >= b.min_value
  on conflict (user_id, badge_id) where badge_id <> 'cua-co' do nothing;
  insert into v2.badge_evals (user_id) values (v_uid) on conflict (user_id) do update set last_at = now();
  return coalesce((select jsonb_agg(v2._user_badge_json(b) order by b.earned_at)
                   from v2.user_badges b where b.user_id = v_uid and b.seen_at is null), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Kho nội dung toàn trường. Tên bảng, tên cột chỉ lấy từ danh sách này, không nhận từ người gọi.
-- -----------------------------------------------------------------------------
create or replace function v2_private.content_kinds() returns table (kind text, tbl text, title text, owner_col text, class_col text, at_col text, cols text[])
language sql immutable set search_path = pg_catalog as $$
  values
    ('bai-giang', 'lessons', 't.title', 'owner_id', null, 'updated_at', '{title,grade,subject,description,minutes,status}'::text[]),
    ('cau-hoi', 'items', 't.prompt ->> ''text''', 'owner_id', null, 'updated_at', '{difficulty,hint,explanation,shared}'),
    ('goi', 'qpacks', 't.title', 'created_by', null, 'updated_at', '{title,grade,subject,note,shared}'),
    ('bai-doc', 'passages', 't.title', 'created_by', null, 'updated_at', '{title,author,grade,subject,body,note,shared}'),
    ('on-thi', 'onthi_sets', 't.title', 'created_by', null, 'updated_at', '{title,grade,minutes,status}'),
    ('tieu-chi', 'rubrics', 't.title', 'owner_id', null, 'updated_at', '{title,grade,subject,model_answer}'),
    ('nhan-xet', 'comment_bank', 't.text', 'owner_id', null, 'updated_at', '{text,shared}'),
    ('bai-giao', 'assignments', 't.title', 'created_by', 'class_id', 'created_at', '{title,open_at,due_at,late_policy}'),
    ('de', 'exams', 't.title', 'created_by', 'class_id', 'updated_at', '{title,open_at,close_at,duration_min,max_attempts}'),
    ('bai-viet', 'work_tasks', 't.title', 'created_by', 'class_id', 'created_at', '{title,due_at,allow_photo,allow_text}'),
    ('trang-hoc', 'class_pages', 't.title', 'created_by', 'class_id', 'created_at', '{title,description,body,url,hidden}'),
    ('thao-luan', 'discussions', 't.title', 'created_by', 'class_id', 'updated_at', '{title,prompt,moderation,locked,pinned,archived}'),
    ('thong-bao', 'parent_posts', 't.title', 'author_id', 'class_id', 'created_at', '{title,body}'),
    ('hop-nop', 'drop_boxes', 't.title', 'created_by', 'class_id', 'updated_at', '{title,note,max_files,resend,archived}'),
    ('giai-dau', 'cups', 't.title', 'created_by', 'class_id', 'created_at', '{title,note}')
$$;

create or replace function v2_private.has_col(p_tbl text, p_col text) returns boolean
language sql stable set search_path = pg_catalog as $$
  select exists (select 1 from pg_attribute a where a.attrelid = format('v2.%I', p_tbl)::regclass and a.attname = p_col and a.attnum > 0 and not a.attisdropped)
$$;

create or replace function v2_private.need_content(p_kind text) returns record
language plpgsql stable security definer set search_path = v2, public as $$
declare k record;
begin
  perform v2._require_admin();
  select * into k from v2_private.content_kinds() c where c.kind = p_kind;
  if not found then raise exception 'Không có loại nội dung này.' using errcode = '22023'; end if;
  return k;
end $$;

-- Giá trị hiện tại của vài cột, theo từng mục: {"id": {"cột": giá trị}}
create or replace function v2_private.pick(p_tbl text, p_ids text[], p_cols text[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v jsonb;
begin
  execute format('select jsonb_object_agg(t.id::text, (select jsonb_object_agg(c, to_jsonb(t) -> c) from unnest($2) c)) from v2.%I t where t.id::text = any ($1)', p_tbl) into v using p_ids, p_cols;
  return coalesce(v, '{}'::jsonb);
end $$;

create or replace function v2.admin_content(p_kind text, p_q text default '', p_owner text default null, p_class text default null, p_grade int default null, p_offset int default 0, p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare k record; v_words text[]; v_where text := 'true'; v_from text; v_total bigint; v_rows jsonb; v_cls text; v_grade text;
begin
  k := v2_private.need_content(p_kind);
  v_words := array(select w from regexp_split_to_table(v2_private.bo_dau(left(btrim(coalesce(p_q, '')), 200)), '\s+') w where w <> '');
  v_cls := case when k.class_col is null then 'null::text' else format('t.%I', k.class_col) end;
  v_from := format('v2.%I t left join v2.profiles o on o.id = t.%I left join v2.classes c on c.id = %s', k.tbl, k.owner_col, v_cls);
  v_grade := case when v2_private.has_col(k.tbl, 'grade') then 't.grade' else 'c.grade' end;
  if cardinality(v_words) > 0 then
    v_where := format('(t.id::text = $5 or not exists (select 1 from unnest($1) w where position(w in v2_private.bo_dau(coalesce(%s, '''') || '' '' || coalesce(o.name, '''') || '' '' || coalesce(c.name, ''''))) = 0))', k.title);
  end if;
  if p_owner = '-' then v_where := v_where || format(' and t.%I is null', k.owner_col);
  elsif coalesce(p_owner, '') <> '' then v_where := v_where || format(' and t.%I::text = $2', k.owner_col); end if;
  if coalesce(p_class, '') <> '' then v_where := v_where || format(' and %s = $3', v_cls); end if;
  if p_grade is not null then v_where := v_where || format(' and %s = $4', v_grade); end if;
  execute format('select count(*) from %s where %s', v_from, v_where) into v_total using v_words, p_owner, p_class, p_grade, btrim(coalesce(p_q, ''));
  execute format($q$
    select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'title', left(z.ten, 300), 'owner', z.owner, 'ownerName', z.owner_name, 'classId', z.cid, 'className', z.cname, 'grade', z.g,
        'subject', z.j ->> 'subject', 'at', z.at, 'fields', (select jsonb_object_agg(f, z.j -> f) from unnest($8) f)) order by z.at desc nulls last, z.id), '[]'::jsonb)
    from (select t.id::text as id, coalesce(%s, '') as ten, t.%I as owner, o.name as owner_name, %s as cid, c.name as cname, %s as g, t.%I as at, to_jsonb(t) as j
          from %s where %s order by t.%I desc nulls last, t.id limit $6 offset $7) z$q$,
    k.title, k.owner_col, v_cls, v_grade, k.at_col, v_from, v_where, k.at_col)
    into v_rows using v_words, p_owner, p_class, p_grade, btrim(coalesce(p_q, '')), least(100, greatest(1, coalesce(p_limit, 30))), greatest(0, coalesce(p_offset, 0)), k.cols;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;

create or replace function v2.admin_content_save(p_kind text, p_ids text[], p_patch jsonb) returns int
language plpgsql security definer set search_path = v2, public as $$
declare k record; v_ids text[]; v_patch jsonb; v_cols text[]; v_bad text; v_owner uuid; v_before jsonb; v_after jsonb; v_title text; n int; x text;
begin
  k := v2_private.need_content(p_kind);
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'::jsonb then raise exception 'Chưa có gì để lưu.' using errcode = '22023'; end if;
  v_ids := array(select distinct i from unnest(coalesce(p_ids, '{}')) i where i is not null);
  if cardinality(v_ids) not between 1 and 200 then raise exception 'Mỗi lần sửa từ 1 đến 200 mục.' using errcode = '22023'; end if;
  v_patch := p_patch - 'owner';
  select string_agg(f, ', ') into v_bad from jsonb_object_keys(v_patch) f where not f = any (k.cols);
  if v_bad is not null then raise exception 'Không sửa được ô này ở đây: %.', v_bad using errcode = '22023'; end if;
  if p_patch ? 'owner' then
    v_owner := v2.try_uuid(p_patch ->> 'owner');
    if not exists (select 1 from v2.profiles p where p.id = v_owner and p.role in ('teacher', 'admin') and not p.locked) then raise exception 'Chọn một thầy/cô đang dùng tài khoản để phụ trách.' using errcode = '22023'; end if;
    v_patch := v_patch || jsonb_build_object(k.owner_col, v_owner);
  end if;
  -- Bỏ khoảng trắng thừa ở tên.
  if jsonb_typeof(v_patch -> 'title') = 'string' then v_patch := v_patch || jsonb_build_object('title', btrim(v_patch ->> 'title')); end if;
  v_cols := array(select f from jsonb_object_keys(v_patch) f);
  v_before := v2_private.pick(k.tbl, v_ids, v_cols);
  if v_before = '{}'::jsonb then raise exception 'Không tìm thấy mục này. Có thể ai đó vừa xoá.' using errcode = 'P0002'; end if;
  begin
    execute format('update v2.%I t set (%s) = (select %s from jsonb_populate_record(t, $2) r) where t.id::text = any ($1)', k.tbl,
      (select string_agg(format('%I', c), ', ') from unnest(v_cols) c), (select string_agg(format('r.%I', c), ', ') from unnest(v_cols) c)) using v_ids, v_patch;
    get diagnostics n = row_count;
  exception
    when check_violation or not_null_violation or string_data_right_truncation or numeric_value_out_of_range or invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
      raise exception 'Có ô chưa đúng: để trống, dài quá, số ngoài khoảng cho phép, hoặc hạn trước giờ mở.' using errcode = '22023';
  end;
  if p_kind = 'hop-nop' and (v_patch ->> 'archived')::boolean then
    foreach x in array v_ids loop perform v2.drop_box_close(x::uuid); end loop;
  end if;
  v_after := v2_private.pick(k.tbl, v_ids, v_cols);
  if v_after is distinct from v_before then
    execute format('select left(coalesce(%s, ''''), 200) from v2.%I t where t.id::text = any ($1) order by t.id limit 1', k.title, k.tbl) into v_title using v_ids;
    perform v2_private.admin_note('sua', p_kind, v_ids[1], v_title || case when n > 1 then ' và ' || (n - 1) || ' mục khác' else '' end, v_before, v_after);
  end if;
  return n;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Thùng rác: gói một mục cùng mọi dòng sẽ mất theo (theo khoá ngoại), khôi phục lại đúng như cũ
-- -----------------------------------------------------------------------------
create or replace function v2_private.trash_pack(p_tbl text, p_ids text[], p_max int default 20000) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare q_t text[] := array[p_tbl]; q_r jsonb[]; i int := 1; v_total int; v_rows jsonb := '[]'; v_null jsonb := '[]'; r jsonb; f record;
begin
  execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from v2.%I t where t.id::text = any ($1)', p_tbl) into r using p_ids;
  q_r := array[r];
  v_total := jsonb_array_length(r);
  while i <= cardinality(q_t) loop
    v_rows := v_rows || jsonb_build_object('t', q_t[i], 'rows', q_r[i]);
    for f in
      select cl.relname::text as ct, c.confdeltype as d,
        (select string_agg(format('p.%I = ch.%I', pa.attname, ca.attname), ' and ')
           from unnest(c.conkey, c.confkey) u(ck, pk) join pg_attribute ca on ca.attrelid = c.conrelid and ca.attnum = u.ck join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = u.pk) as noi,
        (select a.attname::text from pg_attribute a where a.attrelid = c.conrelid and a.attnum = c.conkey[1]) as cot
      from pg_constraint c join pg_class cl on cl.oid = c.conrelid join pg_namespace n on n.oid = cl.relnamespace
      where c.contype = 'f' and n.nspname = 'v2' and c.confrelid = format('v2.%I', q_t[i])::regclass and c.confdeltype in ('c', 'n')
      order by c.oid
    loop
      if f.d = 'c' then
        execute format('select coalesce(jsonb_agg(to_jsonb(ch)), ''[]''::jsonb) from v2.%1$I ch where exists (select 1 from jsonb_populate_recordset(null::v2.%2$I, $1) p where %3$s)%4$s', f.ct, q_t[i], f.noi,
          case when f.ct = q_t[i] then ' and not exists (select 1 from jsonb_array_elements($1) s where s ->> ''id'' = ch.id::text)' else '' end) into r using q_r[i];
        if jsonb_array_length(r) > 0 then
          v_total := v_total + jsonb_array_length(r);
          if v_total > p_max then raise exception 'Mục này kèm quá nhiều dữ liệu của học sinh nên không xoá ở đây được. Thầy/cô cất đi hoặc khoá lại thay vì xoá.' using errcode = '54000'; end if;
          q_t := q_t || f.ct; q_r := array_append(q_r, r);
        end if;
      elsif v2_private.has_col(f.ct, 'id') then
        execute format('select coalesce(jsonb_agg(jsonb_build_object(''id'', ch.id, ''v'', ch.%4$I)), ''[]''::jsonb) from v2.%1$I ch where exists (select 1 from jsonb_populate_recordset(null::v2.%2$I, $1) p where %3$s)', f.ct, q_t[i], f.noi, f.cot) into r using q_r[i];
        if jsonb_array_length(r) > 0 then v_null := v_null || jsonb_build_object('t', f.ct, 'c', f.cot, 'rows', r); end if;
      end if;
    end loop;
    i := i + 1;
  end loop;
  return jsonb_build_object('rows', v_rows, 'nulls', v_null, 'total', v_total);
end $$;

create or replace function v2_private.trash_restore(p jsonb) returns int
language plpgsql security definer set search_path = v2, public as $$
declare v_todo jsonb := p -> 'rows'; v_left jsonb; e jsonb; r jsonb; x record; n int := 0; m int; v_cols text; v_tbls text[]; v_pass int; t text;
begin
  v_tbls := array(select distinct z ->> 't' from jsonb_array_elements(p -> 'rows') z);
  -- Trả lại dữ liệu cũ thì không báo tin, không cộng thưởng, không đổi giờ sửa lần nữa. Khoá ngoại vẫn được kiểm.
  foreach t in array v_tbls loop execute format('alter table v2.%I disable trigger user', t); end loop;
  for v_pass in 1..10 loop
    v_left := '[]'::jsonb;
    for e in select z from jsonb_array_elements(v_todo) z loop
      select string_agg(format('%I', a.attname), ', ' order by a.attnum) into v_cols from pg_attribute a
      where a.attrelid = format('v2.%I', e ->> 't')::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and (e -> 'rows' -> 0) ? a.attname;
      begin
        execute format('insert into v2.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_recordset(null::v2.%1$I, $1) on conflict do nothing', e ->> 't', v_cols) using e -> 'rows';
        get diagnostics m = row_count;
        n := n + m;
      exception when foreign_key_violation then
        v_left := v_left || jsonb_build_array(e);
      end;
    end loop;
    exit when v_left = '[]'::jsonb;
    -- Không tiến thêm được nữa: có dòng trỏ tới thứ đã mất hẳn (học sinh đã xoá…). Trả lại từng dòng còn trả được.
    if v_left = v_todo then
      for e in select z from jsonb_array_elements(v_left) z loop
        select string_agg(format('%I', a.attname), ', ' order by a.attnum) into v_cols from pg_attribute a
        where a.attrelid = format('v2.%I', e ->> 't')::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and (e -> 'rows' -> 0) ? a.attname;
        for r in select z from jsonb_array_elements(e -> 'rows') z loop
          begin
            execute format('insert into v2.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_record(null::v2.%1$I, $1) on conflict do nothing', e ->> 't', v_cols) using r;
            get diagnostics m = row_count;
            n := n + m;
          exception when foreign_key_violation then null;
          end;
        end loop;
      end loop;
      exit;
    end if;
    v_todo := v_left;
  end loop;
  foreach t in array v_tbls loop execute format('alter table v2.%I enable trigger user', t); end loop;
  -- Những chỗ từng trỏ tới mục này (máy tự gỡ lúc xoá) trỏ lại như cũ, nếu chưa trỏ sang chỗ khác.
  for x in select z ->> 't' as t, z ->> 'c' as c, z -> 'rows' as rs from jsonb_array_elements(coalesce(p -> 'nulls', '[]'::jsonb)) z loop
    begin
      execute format('update v2.%1$I ch set %2$I = q.%2$I from (select s ->> ''id'' as id, (jsonb_populate_record(null::v2.%1$I, jsonb_build_object(%3$L, s -> ''v''))).%2$I as %2$I from jsonb_array_elements($1) s) q
        where ch.id::text = q.id and ch.%2$I is null', x.t, x.c, x.c) using x.rs;
    exception when others then null;
    end;
  end loop;
  for x in select z ->> 't' as t, z -> 'rows' as rs from jsonb_array_elements(p -> 'rows') z where z ->> 't' in ('qpacks', 'passages') loop
    perform v2_private.sync_shared_items(array(select i from jsonb_array_elements(x.rs) s cross join lateral jsonb_array_elements_text(s -> 'item_ids') i));
  end loop;
  return n;
end $$;

-- Xoá thì mất theo những gì (để hỏi lại trước khi xoá).
create or replace function v2.admin_content_impact(p_kind text, p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare k record; v jsonb; v_use int := 0; v_block text;
begin
  k := v2_private.need_content(p_kind);
  if cardinality(coalesce(p_ids, '{}')) not between 1 and 200 then raise exception 'Mỗi lần xoá từ 1 đến 200 mục.' using errcode = '22023'; end if;
  begin
    v := v2_private.trash_pack(k.tbl, p_ids);
  exception when program_limit_exceeded then v_block := sqlerrm; v := '{"rows": [], "total": 0}'::jsonb; end;
  if p_kind = 'cau-hoi' then
    select count(*)::int into v_use from (select 1 from v2.qpacks q where q.item_ids && p_ids union all select 1 from v2.passages q where q.item_ids && p_ids union all select 1 from v2.onthi_sets q where q.item_ids && p_ids
      union all select 1 from v2.lesson_items l where l.item_id = any (p_ids)) z;
  elsif p_kind = 'hop-nop' then
    select count(*)::int into v_use from v2.drop_items i where i.box_id::text = any (p_ids);
    if v_use > 0 then v_block := format('Hộp còn %s bài học sinh đã nộp trên Google Drive. Thầy/cô cất hộp đi, hoặc mở hộp và xoá bài trước.', v_use); end if;
  elsif p_kind = 'tieu-chi' then
    select count(*)::int into v_use from v2.work_tasks w where w.rubric_id = any (p_ids);
    if v_use > 0 then v_block := format('Đang dùng để chấm %s bài viết nên không xoá được.', v_use); end if;
  end if;
  return jsonb_build_object('total', v -> 'total', 'use', v_use, 'blocked', v_block, 'parts', coalesce((
    select jsonb_agg(jsonb_build_object('table', z.t, 'rows', z.n) order by z.t) from (
      select e ->> 't' as t, sum(jsonb_array_length(e -> 'rows')) as n from jsonb_array_elements(v -> 'rows') e where e ->> 't' <> k.tbl group by 1) z), '[]'::jsonb));
end $$;

create or replace function v2.admin_content_delete(p_kind text, p_ids text[]) returns int
language plpgsql security definer set search_path = v2, public as $$
declare k record; v_ids text[]; v_block text; v_pack jsonb; v_title text; n int;
begin
  k := v2_private.need_content(p_kind);
  v_ids := array(select distinct i from unnest(coalesce(p_ids, '{}')) i where i is not null);
  v_block := v2.admin_content_impact(p_kind, v_ids) ->> 'blocked';
  if v_block is not null then raise exception '%', v_block using errcode = '55000'; end if;
  v_pack := v2_private.trash_pack(k.tbl, v_ids);
  execute format('select left(coalesce(%s, ''''), 200) from v2.%I t where t.id::text = any ($1) order by t.id limit 1', k.title, k.tbl) into v_title using v_ids;
  begin
    execute format('delete from v2.%I t where t.id::text = any ($1)', k.tbl) using v_ids;
    get diagnostics n = row_count;
  exception when foreign_key_violation then raise exception 'Mục này đang được dùng ở chỗ khác nên không xoá được.' using errcode = '55000'; end;
  if n = 0 then raise exception 'Không tìm thấy mục này. Có thể ai đó vừa xoá.' using errcode = 'P0002'; end if;
  perform v2_private.admin_note('xoa', p_kind, v_ids[1], v_title || case when n > 1 then ' và ' || (n - 1) || ' mục khác' else '' end, null, null, v_pack, (v_pack ->> 'total')::int);
  return n;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Xem nhật ký, hoàn tác, vai trò, tổng quan, lỗi app
-- -----------------------------------------------------------------------------
create or replace function v2_private.log_undoable(l v2.admin_log) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select l.undone_at is null and case l.action
    when 'cai-dat' then true
    when 'xoa' then l.pack is not null
    when 'vai-tro' then true
    when 'sua' then l.before is not null and case l.kind
      -- Đổi lớp, khoá tài khoản, đổi chủ nhiệm còn kéo theo nhiều thứ: làm lại ở trang tương ứng.
      when 'tai-khoan' then not exists (select 1 from jsonb_each(l.before) e where e.value - 'name' <> '{}'::jsonb)
      when 'lop' then not exists (select 1 from jsonb_each(l.before) e where e.value - 'name' <> '{}'::jsonb)
      else true end
    else false end
$$;

create or replace function v2.admin_log_list(p_trash boolean default false, p_before bigint default null, p_limit int default 40) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'byName', nullif(l.by_name, ''), 'action', l.action, 'kind', l.kind, 'target', l.target, 'title', l.title,
      'changes', v2_private.log_changes(l), 'canUndo', v2_private.log_undoable(l), 'undoneAt', l.undone_at, 'rows', l.pack_rows) order by l.id desc)
    from (select * from v2.admin_log x where (p_before is null or x.id < p_before) and (not coalesce(p_trash, false) or (x.pack is not null and x.undone_at is null))
          order by x.id desc limit least(200, greatest(1, coalesce(p_limit, 40)))) l), '[]'::jsonb);
end $$;

create or replace function v2.admin_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = v2, public as $$
declare p v2.profiles;
begin
  perform v2._require_admin();
  if p_role is null or p_role not in ('teacher', 'admin') then raise exception 'Chỉ đổi qua lại giữa giáo viên và quản trị.' using errcode = '22023'; end if;
  if p_user = auth.uid() then raise exception 'Thầy/cô không tự đổi vai trò của mình. Nhờ một quản trị khác.' using errcode = '22023'; end if;
  select * into p from v2.profiles where id = p_user for update;
  if not found or p.role not in ('teacher', 'admin') then raise exception 'Chỉ đổi được vai trò của tài khoản giáo viên.' using errcode = '22023'; end if;
  if p.locked then raise exception 'Tài khoản đang khoá. Mở khoá trước rồi đổi vai trò.' using errcode = '22023'; end if;
  if p.role = p_role then return; end if;
  update v2.profiles set role = p_role, updated_at = now() where id = p_user;
  perform v2_private.admin_note('vai-tro', 'tai-khoan', p_user::text, p.name, jsonb_build_object(p_user, jsonb_build_object('role', p.role)), jsonb_build_object(p_user, jsonb_build_object('role', p_role)));
end $$;

create or replace function v2.admin_undo(p_id bigint) returns text
language plpgsql security definer set search_path = v2, public as $$
declare l v2.admin_log; v_tbl text; v_cols text[]; v_ids text[]; x record; v_now jsonb; n int; v_said text;
begin
  perform v2._require_admin();
  select * into l from v2.admin_log where id = p_id for update;
  if not found then raise exception 'Không tìm thấy dòng nhật ký này.' using errcode = 'P0002'; end if;
  if not v2_private.log_undoable(l) then raise exception 'Việc này không hoàn tác được nữa.' using errcode = '55000'; end if;
  if l.action = 'cai-dat' then
    perform v2_private.site_write(l.kind, l.before);
    v_said := 'Đã trả phần này về như trước.';
  elsif l.action = 'vai-tro' then
    perform v2.admin_set_role(l.target::uuid, l.before -> l.target ->> 'role');
    v_said := 'Đã trả lại vai trò cũ.';
  elsif l.action = 'xoa' then
    n := v2_private.trash_restore(l.pack);
    select c.tbl into v_tbl from v2_private.content_kinds() c where c.kind = l.kind;
    v_ids := array(select r ->> 'id' from jsonb_array_elements(l.pack -> 'rows' -> 0 -> 'rows') r);
    execute format('select count(*) from v2.%I t where t.id::text = any ($1)', v_tbl) into n using v_ids;
    if n < cardinality(v_ids) then raise exception 'Không khôi phục được: lớp hoặc người liên quan đã bị xoá khỏi hệ thống.' using errcode = '55000'; end if;
    v_said := 'Đã khôi phục ' || n || ' mục.';
  else
    v_tbl := case l.kind when 'lop' then 'classes' when 'tai-khoan' then 'profiles' when 'truong' then 'school_settings' else (select c.tbl from v2_private.content_kinds() c where c.kind = l.kind) end;
    v_ids := array(select jsonb_object_keys(l.before));
    n := 0;
    perform set_config('v2.nhat_ky', 'tat', true);
    for x in select e.key as id, e.value as v from jsonb_each(l.before) e loop
      v_cols := array(select jsonb_object_keys(x.v));
      v_now := v2_private.pick(v_tbl, array[x.id], v_cols) -> x.id;
      continue when v_now is null;
      if v_now is distinct from (l.after -> x.id) then raise exception 'Mục này đã được sửa tiếp sau đó nên không hoàn tác được. Thầy/cô mở mục để sửa tay.' using errcode = '55000'; end if;
      execute format('update v2.%I t set (%s) = (select %s from jsonb_populate_record(t, $2) r) where t.id::text = $1', v_tbl,
        (select string_agg(format('%I', c), ', ') from unnest(v_cols) c), (select string_agg(format('r.%I', c), ', ') from unnest(v_cols) c)) using x.id, x.v;
      n := n + 1;
    end loop;
    perform set_config('v2.nhat_ky', '', true);
    if n = 0 then raise exception 'Mục này không còn nữa.' using errcode = 'P0002'; end if;
    v_said := 'Đã trả ' || n || ' mục về như trước.';
  end if;
  update v2.admin_log set undone_at = now(), pack = null where id = p_id;
  if l.action <> 'vai-tro' then perform v2_private.admin_note('hoan-tac', l.kind, l.target, l.title, null, null); end if;
  return v_said;
end $$;

-- Xoá hẳn khỏi thùng rác (không lấy lại được nữa).
create or replace function v2.admin_trash_purge(p_ids bigint[]) returns int
language plpgsql security definer set search_path = v2, public as $$
declare n int;
begin
  perform v2._require_admin();
  update v2.admin_log set pack = null where id = any (coalesce(p_ids, '{}')) and pack is not null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function v2.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v jsonb := '{}'; k record; n bigint;
begin
  perform v2._require_admin();
  for k in select * from v2_private.content_kinds() loop
    execute format('select count(*) from v2.%I', k.tbl) into n;
    v := v || jsonb_build_object(k.kind, n);
  end loop;
  v := v || jsonb_build_object('hoc-sinh', (select count(*) from v2.profiles where role = 'student' and not locked), 'giao-vien', (select count(*) from v2.profiles where role in ('teacher', 'admin') and not locked),
    'phu-huynh', (select count(*) from v2.profiles where role = 'parent' and not locked), 'lop', (select count(*) from v2.classes));
  return jsonb_build_object('counts', v, 'trash', (select count(*) from v2.admin_log where pack is not null and undone_at is null), 'todo', jsonb_build_object(
    'signups', (select count(*) from v2.signup_requests where status = 'pending'),
    'reports', (select count(distinct r.post_id) from v2.discussion_reports r where r.resolved_at is null),
    'errors', (select count(*) from v2.client_errors e where e.at > now() - interval '7 days'),
    'noTeacher', (select count(*) from v2.classes c where c.teacher_id is null),
    'noClass', (select count(*) from v2.profiles p where p.role = 'student' and not p.locked and p.class_id is null and not exists (select 1 from v2.class_members m where m.user_id = p.id))));
end $$;

create or replace function v2.admin_errors() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.at, 'app', e.app, 'message', e.message, 'url', e.url, 'version', e.app_version, 'who', p.name) order by e.id desc)
    from (select * from v2.client_errors order by id desc limit 200) e left join v2.profiles p on p.id = e.user_id), '[]'::jsonb);
end $$;
create or replace function v2.admin_errors_clear() returns void
language plpgsql security definer set search_path = v2, public as $$
begin
  perform v2._require_admin();
  delete from v2.client_errors where true;
end $$;

-- Ảnh của bài viết, thảo luận còn nằm trong thùng rác không bị coi là tệp thừa (khôi phục lại vẫn đủ ảnh).
create or replace function v2_private.in_trash(p_kind text, p_id text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.admin_log l where l.pack is not null and l.undone_at is null and l.kind = p_kind and l.pack -> 'rows' -> 0 -> 'rows' @> jsonb_build_array(jsonb_build_object('id', p_id)))
$$;
create or replace function v2.admin_orphan_files(p_limit int default 500) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_admin() then raise exception 'Chỉ quản trị.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('bucket', z.bucket_id, 'path', z.name, 'bytes', z.size) order by z.size desc)
    from (
      select o.bucket_id, o.name, v2._obj_size(o.metadata) as size
      from storage.objects o
      where (o.bucket_id = 'submissions' and not exists (select 1 from v2.work_tasks t where t.id = split_part(o.name, '/', 1)) and not v2_private.in_trash('bai-viet', split_part(o.name, '/', 1)))
         or (o.bucket_id = 'discussion' and not exists (select 1 from v2.discussions d where d.id::text = split_part(o.name, '/', 1)) and not v2_private.in_trash('thao-luan', split_part(o.name, '/', 1)))
      limit greatest(1, least(coalesce(p_limit, 500), 2000))
    ) z
  ), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 6. Quyền gọi hàm
-- -----------------------------------------------------------------------------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname in ('site_info', 'admin_site_save', 'admin_content', 'admin_content_save', 'admin_content_impact', 'admin_content_delete', 'admin_log_list', 'admin_set_role', 'admin_undo',
                                              'admin_trash_purge', 'admin_overview', 'admin_errors', 'admin_errors_clear', 'admin_orphan_files', 'evaluate_badges', '_trg_admin_log'))
       or (n.nspname = 'v2_private' and p.proname in ('admin_note', 'brief', 'log_changes', 'site_now', 'site_write', 'content_kinds', 'has_col', 'need_content', 'pick', 'trash_pack', 'trash_restore', 'log_undoable', 'in_trash')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.site_info() to anon, authenticated;
grant execute on function v2.admin_site_save(text, jsonb), v2.admin_content(text, text, text, text, int, int, int), v2.admin_content_save(text, text[], jsonb), v2.admin_content_impact(text, text[]),
  v2.admin_content_delete(text, text[]), v2.admin_log_list(boolean, bigint, int), v2.admin_set_role(uuid, text), v2.admin_undo(bigint), v2.admin_trash_purge(bigint[]), v2.admin_overview(), v2.admin_errors(),
  v2.admin_errors_clear(), v2.admin_orphan_files(int), v2.evaluate_badges() to authenticated;

notify pgrst, 'reload schema';
