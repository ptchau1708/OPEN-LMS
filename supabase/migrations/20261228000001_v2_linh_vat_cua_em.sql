-- =============================================================================
-- SQL 48 — Linh vật của em: tên riêng, màu lông, hạng theo sao, đồ cao cấp (docs/LINH_VAT.md)
-- Chạy sau SQL 47. Chạy lại nhiều lần không sao.
--   • Mỗi em đặt tên, chọn màu lông cho từng linh vật đã mở. Thầy/cô của em đổi hộ, khoá tên, tặng đồ được.
--   • 5 hạng theo TỔNG SAO tích luỹ (sao học + sao thi đua, tiêu xu không giảm). Đạt hạng thì mở 3 món và 1 màu lông.
--   • Quản trị đổi mốc sao của hạng, tên món, ẩn món ở Quản trị → Cửa hàng, huy hiệu.
-- Danh sách hạng, món, màu lông phải khớp packages/contracts/src/{badges,linhvat}.ts.
-- =============================================================================
set search_path = v2, public;

-- -----------------------------------------------------------------------------
-- 1. Bảng
-- -----------------------------------------------------------------------------
create table if not exists v2.mascot_ranks (
  id text primary key,
  name text not null,
  min_stars int not null check (min_stars > 0),
  position int not null
);
insert into v2.mascot_ranks (id, name, min_stars, position) values
  ('dong', 'Đồng', 50, 1), ('bac', 'Bạc', 150, 2), ('vang', 'Vàng', 350, 3), ('kim-cuong', 'Kim cương', 700, 4), ('huyen-thoai', 'Huyền thoại', 1200, 5)
on conflict (id) do nothing;

create table if not exists v2.mascot_coats (
  id text primary key,
  rank_id text references v2.mascot_ranks (id)
);
insert into v2.mascot_coats (id, rank_id) values
  ('dao', null), ('troi', null), ('la', null), ('tim', null),
  ('dong', 'dong'), ('bac', 'bac'), ('vang', 'vang'), ('kim-cuong', 'kim-cuong'), ('huyen-thoai', 'huyen-thoai')
on conflict (id) do update set rank_id = excluded.rank_id;

-- Tên em đặt, màu lông: {"nghe": "Tí Nâu"}, {"nghe": "dao"}. Bảng này chỉ ghi qua hàm (như cột companion).
alter table v2.passports
  add column if not exists names jsonb not null default '{}'::jsonb,
  add column if not exists skins jsonb not null default '{}'::jsonb,
  add column if not exists name_locked boolean not null default false;

-- Đồ cao cấp nằm chung bảng món đồ: có hạng, giá 0. Thêm ba chỗ mặc: lưng, tay, hào quang.
alter table v2.shop_items add column if not exists rank_id text references v2.mascot_ranks (id);
alter table v2.shop_items drop constraint if exists shop_items_slot_check;
alter table v2.shop_items add constraint shop_items_slot_check check (slot in ('hat', 'glasses', 'neck', 'bg', 'back', 'hand', 'aura'));
alter table v2.shop_items drop constraint if exists shop_items_price_check;
alter table v2.shop_items add constraint shop_items_price_check check (price > 0 or (rank_id is not null and price = 0));
alter table v2.equipped drop constraint if exists equipped_slot_check;
alter table v2.equipped add constraint equipped_slot_check check (slot in ('hat', 'glasses', 'neck', 'bg', 'back', 'hand', 'aura'));
insert into v2.shop_items (id, slot, name, price, position, rank_id) values
  ('back-cape', 'back', 'Áo choàng dũng sĩ', 0, 101, 'dong'), ('hand-flag', 'hand', 'Cờ chiến thắng', 0, 102, 'dong'), ('aura-star', 'aura', 'Vòng sao lấp lánh', 0, 103, 'dong'),
  ('back-butterfly', 'back', 'Cánh bướm', 0, 104, 'bac'), ('hand-shield', 'hand', 'Khiên bạc', 0, 105, 'bac'), ('aura-rainbow', 'aura', 'Cầu vồng', 0, 106, 'bac'),
  ('back-angel', 'back', 'Cánh thiên thần', 0, 107, 'vang'), ('hand-wand', 'hand', 'Đũa phép ngôi sao', 0, 108, 'vang'), ('aura-sun', 'aura', 'Hào quang mặt trời', 0, 109, 'vang'),
  ('back-crystal', 'back', 'Cánh pha lê', 0, 110, 'kim-cuong'), ('hand-scepter', 'hand', 'Quyền trượng kim cương', 0, 111, 'kim-cuong'), ('aura-ice', 'aura', 'Hào quang băng', 0, 112, 'kim-cuong'),
  ('back-dragon', 'back', 'Cánh rồng lửa', 0, 113, 'huyen-thoai'), ('hand-trophy', 'hand', 'Cúp huyền thoại', 0, 114, 'huyen-thoai'), ('aura-fire', 'aura', 'Vầng lửa rồng', 0, 115, 'huyen-thoai')
on conflict (id) do update set slot = excluded.slot, rank_id = excluded.rank_id, position = excluded.position;

-- Ai tặng món này (trống = em tự đổi xu, hoặc mở theo hạng).
alter table v2.user_items add column if not exists gift_by uuid references v2.profiles (id) on delete set null;
alter table v2.user_items add column if not exists gifted boolean not null default false;

-- Mốc sao của hạng là một phần cài đặt mới ở Trang quản trị.
alter table v2.site_settings drop constraint if exists site_settings_key_check;
alter table v2.site_settings add constraint site_settings_key_check check (key in ('brand', 'banners', 'menuGv', 'menuHs', 'words', 'shop', 'badges', 'ranks'));

alter table v2.mascot_ranks enable row level security;
alter table v2.mascot_coats enable row level security;
drop policy if exists mascot_ranks_read on v2.mascot_ranks;
create policy mascot_ranks_read on v2.mascot_ranks for select to authenticated using (true);
drop policy if exists mascot_coats_read on v2.mascot_coats;
create policy mascot_coats_read on v2.mascot_coats for select to authenticated using (true);
revoke all on v2.mascot_ranks, v2.mascot_coats from anon, authenticated;
grant select on v2.mascot_ranks, v2.mascot_coats to authenticated;
grant all on v2.mascot_ranks, v2.mascot_coats to service_role;

-- -----------------------------------------------------------------------------
-- 2. Hàm dùng chung
-- -----------------------------------------------------------------------------
create or replace function v2_private.star_total(p_user uuid) returns int
language sql stable security definer set search_path = v2, public as $$
  select coalesce(sum(greatest(r.stars, 0)), 0)::int from v2.reward_ledger r where r.user_id = p_user
$$;

-- Hạng này em đã đạt chưa (không có hạng = ai cũng dùng được).
create or replace function v2_private.rank_ok(p_user uuid, p_rank text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select p_rank is null or coalesce((select v2_private.star_total(p_user) >= k.min_stars from v2.mascot_ranks k where k.id = p_rank), false)
$$;

-- Tên linh vật: gọn, ngắn, không chứa kí hiệu lạ và từ cần chặn (dùng chung danh sách từ của Thảo luận). '' = lấy lại tên gốc.
create or replace function v2_private.mascot_name(p_name text, p_class text) returns text
language plpgsql stable security definer set search_path = v2, public as $$
declare n text := btrim(regexp_replace(normalize(coalesce(p_name, ''), NFC), '[[:space:]]+', ' ', 'g'));
begin
  if n = '' then return ''; end if;
  if length(n) > 20 then raise exception 'Tên dài tối đa 20 chữ.' using errcode = '22023'; end if;
  if n ~ '[<>{}\[\]\\/|@#$%^&*=+~`"_:;[:cntrl:]]' or upper(n) = lower(n) then raise exception 'Tên chỉ gồm chữ, số và dấu cách.' using errcode = '22023'; end if;
  if length(regexp_replace(n, '[^0-9]', '', 'g')) > 3 then raise exception 'Tên có tối đa 3 chữ số.' using errcode = '22023'; end if;
  -- Xét cả khi viết rời từng chữ ("n g u", "n.g.u").
  if v2.discussion_flagged(p_class, n) or v2.discussion_flagged(p_class, regexp_replace(n, '[ .,!?''()-]', '', 'g')) then
    raise exception 'Tên này chưa phù hợp. Chọn tên khác nhé!' using errcode = '22023';
  end if;
  return n;
end $$;

-- Mặc / tháo một món. Món cao cấp đạt hạng thì ghi vào tủ của em luôn (sau này quản trị nâng mốc, em không mất đồ).
create or replace function v2_private.mascot_wear(p_user uuid, p_slot text, p_item text) returns void
language plpgsql security definer set search_path = v2, public as $$
declare i v2.shop_items;
begin
  if p_slot is null or p_slot not in ('hat', 'glasses', 'neck', 'bg', 'back', 'hand', 'aura') then raise exception 'Chỗ mặc không hợp lệ.' using errcode = '22023'; end if;
  if p_item is null then
    delete from v2.equipped where user_id = p_user and slot = p_slot;
    return;
  end if;
  select * into i from v2.shop_items where id = p_item;
  if i.slot is distinct from p_slot then raise exception 'Món này không mặc ở chỗ đó được.' using errcode = '22023'; end if;
  if not exists (select 1 from v2.user_items where user_id = p_user and item_id = p_item) then
    if i.rank_id is null then raise exception 'Em cần đổi xu lấy món này trước nhé.' using errcode = '42501'; end if;
    if not i.active or not v2_private.rank_ok(p_user, i.rank_id) then
      raise exception 'Món này mở ở hạng %. Học thêm để nhận sao nhé!', (select name from v2.mascot_ranks where id = i.rank_id) using errcode = '42501';
    end if;
    insert into v2.user_items (user_id, item_id, price) values (p_user, p_item, 0) on conflict (user_id, item_id) do nothing;
  end if;
  insert into v2.equipped (user_id, slot, item_id) values (p_user, p_slot, p_item)
  on conflict (user_id, slot) do update set item_id = excluded.item_id;
end $$;

-- Tủ đồ của một em (khung cũ giữ nguyên, thêm phần "pro").
create or replace function v2._shop_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object(
    'userId', p_user,
    'coins', greatest(coalesce((select sum(coins) from v2.reward_ledger where user_id = p_user), 0), 0),
    'owned', coalesce((select jsonb_agg(item_id order by bought_at) from v2.user_items where user_id = p_user), '[]'::jsonb),
    'outfit', coalesce((select jsonb_object_agg(slot, item_id) from v2.equipped where user_id = p_user), '{}'::jsonb),
    'companion', coalesce((select companion from v2.passports where user_id = p_user), 'nghe'),
    'pro', (select jsonb_build_object(
      'stars', v2_private.star_total(p_user),
      'unlocked', to_jsonb(coalesce(p.unlocked, array['nghe'])),
      'names', coalesce(p.names, '{}'::jsonb),
      'skins', coalesce(p.skins, '{}'::jsonb),
      'nameLocked', coalesce(p.name_locked, false),
      'gifts', coalesce((select jsonb_agg(g.item_id) from v2.user_items g where g.user_id = p_user and g.gifted), '[]'::jsonb),
      'ranks', (select jsonb_object_agg(k.id, k.min_stars) from v2.mascot_ranks k))
      from (select 1) z left join v2.passports p on p.user_id = p_user))
$$;

-- -----------------------------------------------------------------------------
-- 3. Hàm app gọi
-- -----------------------------------------------------------------------------
create or replace function v2.buy_item(p_item text) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v_uid uuid := auth.uid(); v_item v2.shop_items; v_balance int; v_ledger uuid;
begin
  if v2._require_user() <> 'student' then
    raise exception 'Chỉ học sinh mới đổi xu lấy đồ.' using errcode = '42501';
  end if;
  select * into v_item from v2.shop_items where id = p_item and active;
  if not found then raise exception 'Không tìm thấy món đồ này.' using errcode = 'P0002'; end if;
  if v_item.rank_id is not null then raise exception 'Món này mở theo hạng, không đổi bằng xu.' using errcode = '22023'; end if;
  -- Khóa theo HS để hai lần bấm cùng lúc không tiêu quá số xu.
  perform pg_advisory_xact_lock(hashtext('v2.buy_item:' || v_uid::text));
  if exists (select 1 from v2.user_items where user_id = v_uid and item_id = p_item) then
    raise exception 'Em đã có món này rồi.' using errcode = '23505';
  end if;
  select coalesce(sum(coins), 0) into v_balance from v2.reward_ledger where user_id = v_uid;
  if v_balance < v_item.price then
    raise exception 'Em cần thêm % xu nữa nhé. Học thêm để nhận sao và xu!', v_item.price - v_balance using errcode = 'P0001';
  end if;
  insert into v2.reward_ledger (user_id, stars, coins, xp, reason, source_type, source_id, dedupe_key, created_by)
  values (v_uid, 0, -v_item.price, 0, 'Đổi xu lấy: ' || v_item.name, 'shop', v_item.id, 'shop:' || v_item.id, v_uid)
  returning id into v_ledger;
  insert into v2.user_items (user_id, item_id, price, ledger_id) values (v_uid, v_item.id, v_item.price, v_ledger);
  return v2._shop_json(v_uid);
end $$;

create or replace function v2.equip_item(p_slot text, p_item text default null) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  perform v2_private.mascot_wear(auth.uid(), p_slot, p_item);
  return v2._shop_json(auth.uid());
end $$;

-- Trả thêm tên và màu lông (khung cũ giữ nguyên).
create or replace function v2.set_companion(p_mascot text) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_uid uuid := auth.uid();
  v_p v2.passports;
begin
  perform v2._require_user();
  if not exists (select 1 from v2.mascots where id = p_mascot) then
    raise exception 'Không có bạn đồng hành "%".', coalesce(p_mascot, '') using errcode = '22023';
  end if;
  perform v2._sync_passport(v_uid);
  select * into v_p from v2.passports where user_id = v_uid for update;
  if not (p_mascot = any (v_p.unlocked)) then
    raise exception 'Em chưa mở khóa bạn này. Học thêm để nhận sao nhé!' using errcode = '42501';
  end if;
  update v2.passports set companion = p_mascot where user_id = v_uid returning * into v_p;
  return jsonb_build_object('userId', v_uid, 'unlocked', to_jsonb(v_p.unlocked), 'companion', v_p.companion, 'names', v_p.names, 'skins', v_p.skins);
end $$;

-- Ai được xem, đổi linh vật của một em: chính em, thầy/cô dạy em, quản trị.
create or replace function v2_private.mascot_who(p_user uuid) returns text
language plpgsql stable security definer set search_path = v2, public as $$
declare v_role text := v2._require_user();
begin
  if not exists (select 1 from v2.profiles p where p.id = p_user and p.role = 'student') then raise exception 'Không tìm thấy học sinh này.' using errcode = 'P0002'; end if;
  if p_user = auth.uid() then return 'em'; end if;
  if v_role in ('teacher', 'admin') and v2.is_teacher_of_student(p_user) then return 'thay-co'; end if;
  raise exception 'Chỉ thầy/cô của em mới xem được phần này.' using errcode = '42501';
end $$;

create or replace function v2.mascot_of(p_user uuid) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
begin
  perform v2_private.mascot_who(p_user);
  perform v2._sync_passport(p_user);
  return v2._shop_json(p_user);
end $$;

-- Tên, màu lông áp cho "mascot", không ghi thì cho bạn đồng hành. Lưu một lần: {"companion": "shiba", "name": "Mochi", "skin": "dao", "outfit": {"back": "back-cape", "hat": null}, "nameLocked": true}
create or replace function v2.mascot_save(p_user uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_who text := v2_private.mascot_who(p_user);
  p v2.passports;
  v_mascot text; v_name text; v_skin text; v_coat v2.mascot_coats;
  s record;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023'; end if;
  if v_who = 'em' and v2._access_off(p_user, 'cua-hang') then raise exception 'Thầy/cô chưa mở phần này cho em.' using errcode = '42501'; end if;
  perform v2._sync_passport(p_user);
  select * into p from v2.passports where user_id = p_user for update;
  p.companion := coalesce(p_patch ->> 'companion', p.companion);
  v_mascot := coalesce(p_patch ->> 'mascot', p.companion);
  if not (p.companion = any (p.unlocked) and v_mascot = any (p.unlocked)) then raise exception 'Bạn này chưa mở khoá.' using errcode = '42501'; end if;
  if p_patch ? 'nameLocked' then
    if v_who = 'em' then raise exception 'Chỉ thầy/cô mới khoá tên được.' using errcode = '42501'; end if;
    p.name_locked := coalesce((p_patch ->> 'nameLocked')::boolean, false);
  end if;
  if p_patch ? 'name' then
    if v_who = 'em' and p.name_locked then raise exception 'Thầy/cô đang giữ tên này. Em muốn đổi thì nhờ thầy/cô nhé!' using errcode = '42501'; end if;
    v_name := v2_private.mascot_name(p_patch ->> 'name', (select class_id from v2.profiles where id = p_user));
    p.names := case when v_name = '' then p.names - v_mascot else p.names || jsonb_build_object(v_mascot, v_name) end;
  end if;
  if p_patch ? 'skin' then
    v_skin := coalesce(p_patch ->> 'skin', 'goc');
    if v_skin = 'goc' then p.skins := p.skins - v_mascot;
    else
      select * into v_coat from v2.mascot_coats where id = v_skin;
      if not found then raise exception 'Không có màu lông này.' using errcode = '22023'; end if;
      if p.skins ->> v_mascot is distinct from v_skin and not v2_private.rank_ok(p_user, v_coat.rank_id) then
        raise exception 'Màu này mở ở hạng %.', (select name from v2.mascot_ranks where id = v_coat.rank_id) using errcode = '42501';
      end if;
      p.skins := p.skins || jsonb_build_object(v_mascot, v_skin);
    end if;
  end if;
  update v2.passports set companion = p.companion, names = p.names, skins = p.skins, name_locked = p.name_locked where user_id = p_user;
  if jsonb_typeof(p_patch -> 'outfit') = 'object' then
    for s in select e.key, e.value #>> '{}' as item from jsonb_each(p_patch -> 'outfit') e order by e.key loop
      perform v2_private.mascot_wear(p_user, s.key, s.item);
    end loop;
  end if;
  return v2._shop_json(p_user);
end $$;

-- Thầy/cô tặng một món làm phần thưởng (không cần đủ sao, không trừ xu). p_take = lấy lại món đã tặng nhầm.
create or replace function v2.mascot_gift(p_user uuid, p_item text, p_take boolean default false) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare i v2.shop_items; v_name text;
begin
  if v2_private.mascot_who(p_user) <> 'thay-co' then raise exception 'Chỉ thầy/cô mới tặng đồ được.' using errcode = '42501'; end if;
  if p_take then
    delete from v2.user_items where user_id = p_user and item_id = p_item and gifted;
    if not found then raise exception 'Món này không phải đồ thầy/cô tặng.' using errcode = '22023'; end if;
    return v2._shop_json(p_user);
  end if;
  select * into i from v2.shop_items where id = p_item and active;
  if not found then raise exception 'Không tìm thấy món đồ này.' using errcode = 'P0002'; end if;
  if i.rank_id is not null and v2_private.rank_ok(p_user, i.rank_id) then raise exception 'Em đã mở món này rồi.' using errcode = '23505'; end if;
  insert into v2.user_items (user_id, item_id, price, gift_by, gifted) values (p_user, p_item, 0, auth.uid(), true) on conflict (user_id, item_id) do nothing;
  if not found then raise exception 'Em đã có món này rồi.' using errcode = '23505'; end if;
  if not v2._access_off(p_user, 'cua-hang') then
    select name into v_name from v2.profiles where id = auth.uid();
    perform v2._notify(array[p_user], 'hs-khen', 'Quà cho bạn đồng hành: ' || i.name, coalesce(v_name, 'Thầy/cô') || ' tặng em. Vào Tủ đồ để mặc thử nhé!', '/cua-hang', jsonb_build_object('item', p_item));
  end if;
  return v2._shop_json(p_user);
end $$;

-- Linh vật của cả lớp cho trang Lớp học.
create or replace function v2.class_mascots(p_class text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not v2.is_teacher_of_class(p_class) then raise exception 'Chỉ thầy/cô của lớp mới xem được.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'userId', u.id, 'companion', coalesce(p.companion, 'nghe'), 'name', p.names ->> p.companion, 'skin', p.skins ->> p.companion,
      'outfit', coalesce(o.outfit, '{}'::jsonb), 'stars', coalesce(r.stars, 0), 'nameLocked', coalesce(p.name_locked, false))))
    from (select distinct z.id from v2._class_student_ids(p_class) z(id)) u
    left join v2.passports p on p.user_id = u.id
    left join lateral (select jsonb_object_agg(q.slot, q.item_id) as outfit from v2.equipped q where q.user_id = u.id) o on true
    left join lateral (select sum(greatest(l.stars, 0))::int as stars from v2.reward_ledger l where l.user_id = u.id) r on true), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Quản trị: đổi mốc sao của hạng, tên món cao cấp (thân hàm như SQL 47, thêm phần 'ranks')
-- -----------------------------------------------------------------------------
create or replace function v2_private.site_now(p_key text) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select case p_key
    when 'shop' then (select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'price', s.price, 'active', s.active) order by s.position, s.id) from v2.shop_items s)
    when 'badges' then (select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'hint', b.hint, 'min', b.min_value, 'active', not b.hidden) order by b.position, b.id) from v2.badges b where b.rule_kind is not null)
    when 'ranks' then (select jsonb_agg(jsonb_build_object('id', r.id, 'stars', r.min_stars) order by r.position) from v2.mascot_ranks r)
    else (select s.value from v2.site_settings s where s.key = p_key) end
$$;

create or replace function v2_private.site_write(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = v2, public as $$
declare v_logo text; x jsonb; v_gear boolean; v_last int := 0; r record;
begin
  if p_key is null or not p_key = any (array['brand', 'banners', 'menuGv', 'menuHs', 'words', 'shop', 'badges', 'ranks']) then raise exception 'Không có phần cài đặt này.' using errcode = '22023'; end if;
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    delete from v2.site_settings where key = p_key;
    return;
  end if;
  if jsonb_typeof(p_value) <> (case when p_key in ('banners', 'shop', 'badges', 'ranks') then 'array' else 'object' end) then raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023'; end if;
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
      -- Đồ cao cấp mở theo hạng, không có giá.
      v_gear := exists (select 1 from v2.shop_items i where i.id = x ->> 'id' and i.rank_id is not null);
      if not v_gear and coalesce(v2.try_int(x ->> 'price'), 0) not between 1 and 9999 then raise exception 'Giá từ 1 đến 9999 xu.' using errcode = '22023'; end if;
      update v2.shop_items set name = btrim(x ->> 'name'), price = case when v_gear then 0 else v2.try_int(x ->> 'price') end, active = coalesce((x ->> 'active')::boolean, true) where id = x ->> 'id';
    end loop;
  elsif p_key = 'badges' then
    for x in select * from jsonb_array_elements(p_value) loop
      if length(btrim(coalesce(x ->> 'title', ''))) not between 1 and 60 or length(btrim(coalesce(x ->> 'hint', ''))) not between 1 and 120 then
        raise exception 'Tên huy hiệu dài tối đa 60 chữ, gợi ý tối đa 120 chữ, không để trống.' using errcode = '22023';
      end if;
      if coalesce(v2.try_int(x ->> 'min'), 0) not between 1 and 9999 then raise exception 'Mốc nhận huy hiệu từ 1 đến 9999.' using errcode = '22023'; end if;
      update v2.badges set title = btrim(x ->> 'title'), hint = btrim(x ->> 'hint'), min_value = v2.try_int(x ->> 'min'), hidden = not coalesce((x ->> 'active')::boolean, true) where id = x ->> 'id' and rule_kind is not null;
    end loop;
  elsif p_key = 'ranks' then
    for x in select * from jsonb_array_elements(p_value) loop
      if coalesce(v2.try_int(x ->> 'stars'), 0) not between 1 and 99999 then raise exception 'Mốc sao từ 1 đến 99999.' using errcode = '22023'; end if;
      update v2.mascot_ranks set min_stars = v2.try_int(x ->> 'stars') where id = x ->> 'id';
    end loop;
    for r in select min_stars from v2.mascot_ranks order by position loop
      if r.min_stars <= v_last then raise exception 'Hạng sau phải cần nhiều sao hơn hạng trước.' using errcode = '22023'; end if;
      v_last := r.min_stars;
    end loop;
  end if;
  insert into v2.site_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- -----------------------------------------------------------------------------
-- 5. Quyền gọi hàm
-- -----------------------------------------------------------------------------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname in ('_shop_json', 'buy_item', 'equip_item', 'set_companion', 'mascot_of', 'mascot_save', 'mascot_gift', 'class_mascots'))
       or (n.nspname = 'v2_private' and p.proname in ('star_total', 'rank_ok', 'mascot_name', 'mascot_wear', 'mascot_who', 'site_now', 'site_write')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.buy_item(text), v2.equip_item(text, text), v2.set_companion(text), v2.mascot_of(uuid), v2.mascot_save(uuid, jsonb), v2.mascot_gift(uuid, text, boolean), v2.class_mascots(text) to authenticated;

notify pgrst, 'reload schema';
