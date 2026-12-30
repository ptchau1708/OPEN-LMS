-- =============================================================================
-- OPEN-EDU · SQL 56 · Bông hoa thay cho xu; em nào cũng đổi được linh vật — cần SQL 1–54 (không cần SQL 55).
--   Tài liệu: docs/LINH_VAT.md.
--
--   • Câu chữ: "xu" thành "bông hoa". Cột `coins` giữ nguyên tên, số em đang có giữ nguyên.
--   • Ba linh vật đầu (Nghé, Shiba, Gấu trúc) mở sẵn cho mọi em. Các bạn sau cần ít sao hơn trước; em đã mở bạn nào vẫn giữ bạn đó.
--   • Thầy/cô chọn được cả linh vật em chưa đủ sao: lưu là mở tặng em bạn đó.
-- Mốc sao phải khớp packages/contracts/src/mascots.ts. Chạy lại nhiều lần được.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Câu chữ trong các hàm đang có (chỉ thay chữ, không đổi cách tính)
-- -----------------------------------------------------------------------------
do $$ declare f record; d text; begin
  for f in select p.oid, pg_get_functiondef(p.oid) as def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname = 'buy_item') or (n.nspname = 'v2_private' and p.proname in ('mascot_wear', 'site_write', 'site_write_48')) loop
    d := f.def;
    d := replace(d, 'Chỉ học sinh mới đổi xu lấy đồ.', 'Chỉ học sinh mới đổi hoa lấy đồ.');
    d := replace(d, 'không đổi bằng xu.', 'không đổi bằng hoa.');
    d := replace(d, 'không tiêu quá số xu.', 'không đổi quá số hoa.');
    d := replace(d, 'Em cần thêm % xu nữa nhé. Học thêm để nhận sao và xu!', 'Em cần thêm % bông hoa nữa nhé. Học thêm để nhận sao và hoa!');
    d := replace(d, 'Đổi xu lấy: ', 'Đổi hoa lấy: ');
    d := replace(d, 'Em cần đổi xu lấy món này trước nhé.', 'Em cần đổi hoa lấy món này trước nhé.');
    d := replace(d, 'Giá từ 1 đến 9999 xu.', 'Mỗi món cần từ 1 đến 9999 bông hoa.');
    if d <> f.def then execute d; end if;
  end loop;
end $$;
update v2.reward_ledger set reason = 'Đổi hoa lấy: ' || substr(reason, length('Đổi xu lấy: ') + 1) where source_type = 'shop' and starts_with(reason, 'Đổi xu lấy: ');

-- -----------------------------------------------------------------------------
-- 2. Mốc mở linh vật: ba bạn đầu mở sẵn
-- -----------------------------------------------------------------------------
insert into v2.mascots (id, unlock_stars, position) values
  ('nghe', 0, 0), ('shiba', 0, 1), ('panda', 0, 2), ('capybara', 20, 3), ('koala', 50, 4), ('voi', 90, 5), ('kiwi', 140, 6),
  ('ho', 200, 7), ('ga', 270, 8), ('cong', 350, 9), ('sutu', 440, 10), ('gautuyet', 540, 11), ('canhcut', 650, 12), ('lacda', 780, 13)
on conflict (id) do update set unlock_stars = excluded.unlock_stars, position = excluded.position;

alter table v2.passports alter column unlocked set default '{nghe,shiba,panda}';
insert into v2.passports (user_id) select p.id from v2.profiles p where p.role = 'student' on conflict (user_id) do nothing;
-- Mở luôn mọi bạn em đã đủ sao, để lần học sau không hiện dồn nhiều màn chúc mừng.
update v2.passports p set unlocked = x.ids from (
  select q.user_id, array(select m.id from v2.mascots m where m.id = any (q.unlocked) or m.unlock_stars <= coalesce(s.stars, 0) order by m.position) as ids
  from v2.passports q left join (select r.user_id, sum(greatest(r.stars, 0)) as stars from v2.reward_ledger r group by r.user_id) s on s.user_id = q.user_id
) x where x.user_id = p.user_id and p.unlocked is distinct from x.ids;

-- -----------------------------------------------------------------------------
-- 3. Lưu linh vật (thân hàm như SQL 48; thầy/cô chọn bạn chưa mở thì mở tặng em)
-- -----------------------------------------------------------------------------
create or replace function v2.mascot_save(p_user uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_who text := v2_private.mascot_who(p_user);
  p v2.passports;
  v_mascot text; v_name text; v_skin text; v_coat v2.mascot_coats; v_gift boolean := false; v_teacher text;
  s record;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023'; end if;
  if v_who = 'em' and v2._access_off(p_user, 'cua-hang') then raise exception 'Thầy/cô chưa mở phần này cho em.' using errcode = '42501'; end if;
  perform v2._sync_passport(p_user);
  select * into p from v2.passports where user_id = p_user for update;
  p.companion := coalesce(p_patch ->> 'companion', p.companion);
  v_mascot := coalesce(p_patch ->> 'mascot', p.companion);
  if v_who = 'thay-co' and not p.companion = any (p.unlocked) and exists (select 1 from v2.mascots m where m.id = p.companion) then
    p.unlocked := array(select m.id from v2.mascots m where m.id = any (p.unlocked) or m.id = p.companion order by m.position);
    v_gift := true;
  end if;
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
  update v2.passports set unlocked = p.unlocked, companion = p.companion, names = p.names, skins = p.skins, name_locked = p.name_locked where user_id = p_user;
  if jsonb_typeof(p_patch -> 'outfit') = 'object' then
    for s in select e.key, e.value #>> '{}' as item from jsonb_each(p_patch -> 'outfit') e order by e.key loop
      perform v2_private.mascot_wear(p_user, s.key, s.item);
    end loop;
  end if;
  if v_gift and not v2._access_off(p_user, 'cua-hang') then
    select name into v_teacher from v2.profiles where id = auth.uid();
    perform v2._notify(array[p_user], 'hs-khen', 'Em có linh vật mới!', coalesce(v_teacher, 'Thầy/cô') || ' mở tặng em. Vào Linh vật, tủ đồ để gặp bạn ấy nhé!', '/cua-hang', jsonb_build_object('mascot', p.companion));
  end if;
  return v2._shop_json(p_user);
end $$;

notify pgrst, 'reload schema';
