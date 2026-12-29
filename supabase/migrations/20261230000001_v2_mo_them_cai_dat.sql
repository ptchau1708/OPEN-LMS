-- =============================================================================
-- SQL 52 — Quản trị đặt thêm được: học kì, hạn mức AI, môn học mới, mẫu dùng chung (docs/QUAN_TRI.md)
-- Chạy sau SQL 51. Chạy lại nhiều lần không sao.
--   • Năm học & kì: ngày bắt đầu học kì I, học kì II của từng năm học (báo cáo theo học kì dùng mốc này).
--   • Hạn mức AI mỗi người mỗi ngày: chặn thật ở máy chủ. Chưa đặt thì theo mức có sẵn của máy chủ.
--   • Môn học mới của trường: mã bắt đầu bằng "mon-". Môn đã có bài thì chỉ ẩn, không xoá.
--   • Hành vi thi đua, mẫu tin phụ huynh, câu nhận xét khi chấm bài dùng chung cả trường.
-- =============================================================================
set search_path = v2, public;

-- -----------------------------------------------------------------------------
-- 1. Môn học của trường
-- -----------------------------------------------------------------------------
create or replace function v2.subject_ok(p text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select coalesce(p = any (array['toan', 'tieng-viet', 'tieng-anh', 'dao-duc', 'lich-su-dia-li', 'khoa-hoc', 'tin-hoc', 'cong-nghe', 'gdtc', 'am-nhac', 'mi-thuat', 'hdtn', 'tnxh', 'tieng-dan-toc', 'khac'])
    or (p ~ '^mon-[a-z0-9-]{1,30}$' and exists (select 1 from v2.school_settings s where s.id and s.data -> 'subjects' ? p)), false)
$$;

-- Ràng buộc cột môn: danh sách gốc, hoặc mã môn của trường.
do $$
declare r record; d text;
begin
  for r in
    select c.conrelid::regclass::text as tbl, c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c join pg_namespace n on n.oid = c.connamespace
    where n.nspname = 'v2' and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%subject%khoa-hoc%' and pg_get_constraintdef(c.oid) not like '%mon-%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I check (subject in (%s) or subject ~ %L)', r.tbl, r.conname,
      $l$'toan', 'tieng-viet', 'tieng-anh', 'dao-duc', 'lich-su-dia-li', 'khoa-hoc', 'tin-hoc', 'cong-nghe', 'gdtc', 'am-nhac', 'mi-thuat', 'hdtn', 'tnxh', 'tieng-dan-toc', 'khac'$l$, '^mon-[a-z0-9-]{1,30}$');
  end loop;
  -- Các hàm lưu câu hỏi, bài giảng, kĩ năng: hỏi subject_ok thay cho danh sách viết sẵn.
  foreach d in array array['v2._upsert_item(jsonb,uuid,uuid,boolean)', 'v2.save_lesson(jsonb)', 'v2.save_skill(jsonb)'] loop
    continue when to_regprocedure(d) is null;
    d := pg_get_functiondef(to_regprocedure(d));
    continue when d like '%subject_ok%';
    d := regexp_replace(d, 'v_subject <> all \(array\[[^\]]*\]\)', 'not v2.subject_ok(v_subject)');
    if d not like '%subject_ok%' then raise exception 'SQL 52: không tìm thấy chỗ kiểm tra môn học để thay.'; end if;
    execute d;
  end loop;
end $$;

-- Bảng nào đang có dữ liệu của môn này.
create or replace function v2_private.subject_used(p text) returns boolean
language plpgsql stable security definer set search_path = v2, public as $$
declare t text; v boolean;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
    where n.nspname = 'v2' and c.relkind = 'r' and a.attname = 'subject' and not a.attisdropped and a.atttypid = 'text'::regtype loop
    execute format('select exists (select 1 from v2.%I x where x.subject = $1)', t) into v using p;
    if v then return true; end if;
  end loop;
  return false;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Năm học, học kì, hạn mức AI, môn học (thân hàm như SQL 19, thêm terms, aiLimits, môn mới)
-- -----------------------------------------------------------------------------
create or replace function v2.admin_save_settings(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v jsonb; v_old jsonb; v_subj jsonb := '{}'::jsonb; v_terms jsonb := '{}'::jsonb; v_ai jsonb := '{}'::jsonb;
  k text; o jsonb; e jsonb; g int[]; n int; h1 date; h2 date; y int;
begin
  perform v2._require_admin();
  perform pg_advisory_xact_lock(hashtext('v2.school_settings'));
  select data into v_old from v2.school_settings where id;
  if coalesce(p_data ->> 'schoolYear', '') !~ '^\d{4}-\d{4}$' then
    raise exception 'Năm học có dạng 2026-2027.' using errcode = '22023';
  end if;
  if coalesce(p_data ->> 'termId', '') not in ('GK1', 'CK1', 'GK2', 'CN') then
    raise exception 'Kì đánh giá không hợp lệ.' using errcode = '22023';
  end if;

  -- Môn học: đổi tên, ẩn hiện môn có sẵn; thêm môn của trường (mã mon-…).
  if jsonb_typeof(p_data -> 'subjects') = 'object' then
    for k, o in select key, value from jsonb_each(p_data -> 'subjects') loop
      continue when jsonb_typeof(o) <> 'object';
      e := '{}'::jsonb;
      if v2._clean(o ->> 'name', 40) is not null then e := e || jsonb_build_object('name', v2._clean(o ->> 'name', 40)); end if;
      if v2._clean(o ->> 'short', 12) is not null then e := e || jsonb_build_object('short', v2._clean(o ->> 'short', 12)); end if;
      if jsonb_typeof(o -> 'hidden') = 'boolean' then e := e || jsonb_build_object('hidden', (o ->> 'hidden')::boolean); end if;
      if k ~ '^mon-' then
        if k !~ '^mon-[a-z0-9-]{1,30}$' then raise exception 'Mã môn học không hợp lệ.' using errcode = '22023'; end if;
        if not e ? 'name' then raise exception 'Môn mới cần có tên.' using errcode = '22023'; end if;
        g := array(select distinct v2.try_int(x) from jsonb_array_elements_text(case when jsonb_typeof(o -> 'grades') = 'array' then o -> 'grades' else '[]'::jsonb end) x where v2.try_int(x) between 1 and 5 order by 1);
        if cardinality(g) = 0 then raise exception 'Chọn lớp học môn "%".', e ->> 'name' using errcode = '22023'; end if;
        e := e || jsonb_build_object('grades', to_jsonb(g)) || case when coalesce(o ->> 'color', '') ~ '^[a-z-]{1,20}$' then jsonb_build_object('color', o ->> 'color') else '{}'::jsonb end;
      elsif not v2.subject_ok(k) then
        continue;
      end if;
      if e <> '{}'::jsonb then v_subj := v_subj || jsonb_build_object(k, e); end if;
    end loop;
  end if;
  if (select count(*) from jsonb_object_keys(v_subj) x where x like 'mon-%') > 20 then raise exception 'Thêm tối đa 20 môn.' using errcode = '22023'; end if;
  for k in select x from jsonb_object_keys(coalesce(v_old -> 'subjects', '{}'::jsonb)) x where x like 'mon-%' and not v_subj ? x loop
    if v2_private.subject_used(k) then
      raise exception 'Môn "%" đã có câu hỏi hoặc bài học nên không xoá được. Thầy/cô bỏ chọn "Dùng" để ẩn môn này.', v_old -> 'subjects' -> k ->> 'name' using errcode = '55000';
    end if;
  end loop;

  -- Học kì: {"2026-2027": {"hk1": "2026-09-05", "hk2": "2027-01-18"}}
  if jsonb_typeof(p_data -> 'terms') = 'object' then
    for k, o in select key, value from jsonb_each(p_data -> 'terms') order by key desc limit 10 loop
      if k !~ '^\d{4}-\d{4}$' or jsonb_typeof(o) <> 'object' then raise exception 'Năm học có dạng 2026-2027.' using errcode = '22023'; end if;
      begin
        h1 := (o ->> 'hk1')::date; h2 := (o ->> 'hk2')::date;
      exception when others then raise exception 'Ngày bắt đầu học kì chưa đúng.' using errcode = '22023'; end;
      y := left(k, 4)::int;
      if h1 is null or h2 is null or h1 not between make_date(y, 7, 1) and make_date(y, 11, 30) or h2 not between make_date(y, 12, 1) and make_date(y + 1, 4, 30) then
        raise exception 'Năm học %: học kì I bắt đầu từ tháng 7 đến tháng 11, học kì II từ tháng 12 đến tháng 4.', k using errcode = '22023';
      end if;
      v_terms := v_terms || jsonb_build_object(k, jsonb_build_object('hk1', h1, 'hk2', h2));
    end loop;
  end if;

  -- Hạn mức AI mỗi người mỗi ngày.
  if jsonb_typeof(p_data -> 'aiLimits') = 'object' then
    for k in select unnest(array['generate', 'grade', 'gradeHs', 'hint', 'encourage', 'speak']) loop
      continue when not p_data -> 'aiLimits' ? k;
      n := v2.try_int(p_data -> 'aiLimits' ->> k);
      if n is null or n not between 0 and 2000 then raise exception 'Hạn mức AI từ 0 đến 2000 lượt mỗi ngày.' using errcode = '22023'; end if;
      v_ai := v_ai || jsonb_build_object(k, n);
    end loop;
  end if;

  v := jsonb_build_object('schoolName', btrim(coalesce(p_data ->> 'schoolName', '')), 'schoolYear', p_data ->> 'schoolYear', 'termId', p_data ->> 'termId',
         'aiDailyQuota', coalesce(v2.try_int(v_ai ->> 'grade'), greatest(0, coalesce(v2.try_int(p_data ->> 'aiDailyQuota'), 200))))
       || case when v_subj <> '{}'::jsonb then jsonb_build_object('subjects', v_subj) else '{}'::jsonb end
       || case when v_terms <> '{}'::jsonb then jsonb_build_object('terms', v_terms) else '{}'::jsonb end
       || case when v_ai <> '{}'::jsonb then jsonb_build_object('aiLimits', v_ai) else '{}'::jsonb end;
  insert into v2.school_settings (id, data, updated_by, updated_at) values (true, v, auth.uid(), now())
  on conflict (id) do update set data = excluded.data, updated_by = excluded.updated_by, updated_at = now();
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Lấy lượt AI: mức quản trị đặt thay cho mức của máy chủ (thân hàm như SQL 45)
-- -----------------------------------------------------------------------------
create or replace function v2.ai_quota_take(p_user uuid, p_bucket text, p_limit int) returns int
language plpgsql security definer set search_path = v2, public as $$
declare
  v_count int; v_role text := (select p.role from v2.profiles p where p.id = p_user); v_limit int; v_set int;
begin
  -- Học sinh: chỉ phần gợi ý; bài nộp vẫn được chấm. Giáo viên: soạn, chấm, đọc bằng AI.
  if (v_role = 'teacher' or p_bucket = 'hint') and v2._access_off(p_user, 'ai') then
    raise exception '%', case when v_role = 'teacher' then 'Quản trị chưa mở trợ giúp AI cho thầy/cô.' else 'Thầy/cô chưa mở gợi ý AI cho em.' end using errcode = '42501';
  end if;
  v_set := (select v2.try_int(s.data -> 'aiLimits' ->> case when p_bucket = 'grade' and v_role = 'student' then 'gradeHs' else p_bucket end) from v2.school_settings s where s.id);
  v_limit := coalesce(v_set, p_limit);
  if v_limit > 0 then
    insert into v2.ai_usage as u (user_id, day, bucket, count)
    values (p_user, v2.today_vn(), p_bucket, 1)
    on conflict (user_id, day, bucket) do update set count = u.count + 1, updated_at = now()
    where u.count < v_limit
    returning u.count into v_count;
  end if;
  -- Câu báo của máy chủ ghi mức gốc. Trường đặt mức riêng thì báo đúng mức của trường.
  if v_count is null and v_set is not null and p_bucket in ('generate', 'grade') then
    raise exception '%', case
      when v_set = 0 then case when p_bucket = 'generate' then 'Quản trị đang tắt phần soạn bài bằng AI.' when v_role = 'student' then 'Trường em chưa mở chấm bài bằng AI. Em nhờ thầy/cô chấm nhé.' else 'Quản trị đang tắt phần chấm bài bằng AI.' end
      when v_role = 'student' then 'Hôm nay em đã dùng hết ' || v_set || ' lượt chấm AI. Mai dùng tiếp nhé.'
      else 'Hôm nay thầy/cô đã dùng hết ' || v_set || ' lượt AI. Mai dùng tiếp nhé.' end using errcode = '22023';
  end if;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Mẫu dùng chung: hành vi thi đua, mẫu tin phụ huynh, câu nhận xét
-- -----------------------------------------------------------------------------
alter table v2.site_settings drop constraint if exists site_settings_key_check;
alter table v2.site_settings add constraint site_settings_key_check
  check (key in ('brand', 'banners', 'menuGv', 'menuHs', 'words', 'shop', 'badges', 'ranks', 'behaviors', 'parentTpl', 'comments'));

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
  -- Mẫu tin, câu nhận xét chỉ dành cho thầy/cô.
  if v_who <> 'gv' then v := v - 'parentTpl' - 'comments'; end if;
  return v;
end $$;

-- Ba phần mới kiểm tra ở đây rồi ghi; các phần cũ giữ nguyên hàm của SQL 48 (đổi tên thành site_write_48).
do $$ begin
  if to_regprocedure('v2_private.site_write_48(text,jsonb)') is null then
    alter function v2_private.site_write(text, jsonb) rename to site_write_48;
  end if;
end $$;
create or replace function v2_private.site_write(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = v2, public as $$
declare x jsonb; l text; w text; v_list jsonb;
begin
  if p_key is null or not p_key = any (array['behaviors', 'parentTpl', 'comments']) then
    perform v2_private.site_write_48(p_key, p_value);
    return;
  end if;
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    delete from v2.site_settings where key = p_key;
    return;
  end if;
  if octet_length(p_value::text) > 60000 then raise exception 'Phần này dài quá. Thầy/cô rút gọn bớt nhé.' using errcode = '22023'; end if;
  if p_key = 'comments' then
    if jsonb_typeof(p_value) <> 'object' then raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023'; end if;
    foreach l in array array['T', 'H', 'C'] loop
      foreach w in array array['student', 'parent'] loop
        v_list := p_value -> l -> w;
        if jsonb_typeof(v_list) is distinct from 'array' then raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023'; end if;
        if jsonb_array_length(v_list) not between 1 and 30 or exists (select 1 from jsonb_array_elements(v_list) t where jsonb_typeof(t) <> 'string' or length(btrim(t #>> '{}')) not between 1 and 500) then
          raise exception 'Mỗi mức cần từ 1 đến 30 câu, mỗi câu dài tối đa 500 chữ.' using errcode = '22023';
        end if;
      end loop;
    end loop;
  else
    if jsonb_typeof(p_value) <> 'array' then raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023'; end if;
    if jsonb_array_length(p_value) not between 1 and 40 then raise exception 'Danh sách có từ 1 đến 40 mục.' using errcode = '22023'; end if;
    if (select count(distinct t ->> 'id') from jsonb_array_elements(p_value) t) <> jsonb_array_length(p_value) or exists (select 1 from jsonb_array_elements(p_value) t where coalesce(t ->> 'id', '') !~ '^[a-z0-9-]{1,60}$') then
      raise exception 'Dữ liệu gửi lên chưa đúng dạng.' using errcode = '22023';
    end if;
    for x in select * from jsonb_array_elements(p_value) loop
      if length(btrim(coalesce(x ->> 'label', ''))) not between 1 and 60 then raise exception 'Tên mỗi mục dài từ 1 đến 60 chữ.' using errcode = '22023'; end if;
      if p_key = 'behaviors' then
        if coalesce(v2.try_int(x ->> 'points'), 0) not between -5 and 5 or coalesce(v2.try_int(x ->> 'points'), 0) = 0 then raise exception 'Điểm thi đua từ 1 đến 5, cộng hoặc trừ.' using errcode = '22023'; end if;
        if length(coalesce(x ->> 'icon', '')) not between 1 and 12 then raise exception 'Mỗi hành vi cần một biểu tượng.' using errcode = '22023'; end if;
      elsif length(btrim(coalesce(x ->> 'title', ''))) not between 1 and 200 or length(coalesce(x ->> 'body', '')) > 5000 then
        raise exception 'Mẫu tin cần tiêu đề (tối đa 200 chữ), nội dung tối đa 5000 chữ.' using errcode = '22023';
      end if;
    end loop;
  end if;
  insert into v2.site_settings (key, value, updated_by) values (p_key, p_value, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Hành vi thi đua theo thứ tự: của lớp, của trường, danh sách gốc (packages/data/src/engagement.ts DEFAULT_BEHAVIORS).
create or replace function v2_private.behavior_of(p_class text, p_id text, out label text, out points int, out icon text) returns record
language plpgsql stable security definer set search_path = v2, public as $$
begin
  select b.label, b.points, b.icon into label, points, icon from v2.behaviors b where b.class_id = p_class and b.id = p_id;
  if found then return; end if;
  select btrim(x ->> 'label'), v2.try_int(x ->> 'points'), x ->> 'icon' into label, points, icon
    from v2.site_settings s, jsonb_array_elements(s.value) x where s.key = 'behaviors' and x ->> 'id' = p_id limit 1;
  if found then return; end if;
  select d.l, d.p, d.i into label, points, icon from (values
    ('bh-phat-bieu', 'Hăng hái phát biểu', 1, '🙋'), ('bh-giup-ban', 'Giúp đỡ bạn', 2, '🤝'), ('bh-trat-tu', 'Giữ trật tự', 1, '🤫'),
    ('bh-hoan-thanh', 'Hoàn thành bài tập', 1, '✅'), ('bh-vo-sach', 'Vở sạch, chữ đẹp', 1, '✍️'), ('bh-trung-thuc', 'Trung thực', 2, '💎'),
    ('bh-quen-do', 'Quên đồ dùng học tập', -1, '🎒'), ('bh-noi-chuyen', 'Nói chuyện riêng', -1, '💬'), ('bh-chua-lam-bai', 'Chưa làm bài tập', -1, '📒')
  ) as d(id, l, p, i) where d.id = p_id;
end $$;

create or replace function v2.record_behavior(p_class text, p_behavior text, p_students uuid[], p_note text default null)
returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_label text; v_points int;
  v_out jsonb := '[]'::jsonb;
  v_sid uuid;
  v_log v2.behavior_logs;
begin
  if not v2.is_teacher_of_class(p_class) then
    raise exception 'Chỉ giáo viên của lớp mới ghi thi đua.' using errcode = '42501';
  end if;
  select b.label, b.points into v_label, v_points from v2_private.behavior_of(p_class, p_behavior) b;
  if v_label is null then
    raise exception 'Không tìm thấy hành vi này.' using errcode = 'P0002';
  end if;
  foreach v_sid in array coalesce(p_students, '{}') loop
    if not exists (select 1 from v2.class_ids_of(v_sid) c where c = p_class) then continue; end if;
    insert into v2.behavior_logs (student_id, class_id, behavior_id, points, note, team_id, "by")
    values (v_sid, p_class, p_behavior, v_points, nullif(btrim(p_note), ''),
            (select m.team_id from v2.class_members m where m.class_id = p_class and m.user_id = v_sid), auth.uid())
    returning * into v_log;
    if v_points > 0 then
      perform v2._award(v_sid, v_points, v_points, v_points * 10, 'Thầy/cô khen: ' || v_label, 'behavior', v_log.id::text,
                        'behavior:' || v_log.id::text, auth.uid());
    end if;
    v_out := v_out || jsonb_build_object('id', v_log.id, 'studentId', v_log.student_id, 'classId', v_log.class_id,
      'behaviorId', v_log.behavior_id, 'points', v_log.points, 'note', v_log.note, 'teamId', v_log.team_id, 'at', v_log.at, 'by', v_log."by");
  end loop;
  return v_out;
end $$;

-- Thông báo khen, nhắc nhở ghi đúng tên hành vi cả khi lớp dùng danh sách chung (trước đây chỉ ghi "thi đua").
do $$
declare d text := pg_get_functiondef('v2._trg_behavior_notify()'::regprocedure);
begin
  if d not like '%behavior_of%' then
    d := replace(d, 'select b.label into v_label from v2.behaviors b where b.class_id = new.class_id and b.id = new.behavior_id;', 'select b.label into v_label from v2_private.behavior_of(new.class_id, new.behavior_id) b;');
    if d not like '%behavior_of%' then raise exception 'SQL 52: không tìm thấy chỗ đọc hành vi thi đua để thay.'; end if;
    execute d;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Quyền gọi hàm
-- -----------------------------------------------------------------------------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname in ('subject_ok', 'admin_save_settings', 'ai_quota_take', 'site_info', 'record_behavior', '_trg_behavior_notify'))
       or (n.nspname = 'v2_private' and p.proname in ('subject_used', 'site_write', 'site_write_48', 'behavior_of')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.site_info() to anon, authenticated;
grant execute on function v2.admin_save_settings(jsonb), v2.record_behavior(text, text, uuid[], text) to authenticated;

notify pgrst, 'reload schema';
