-- =============================================================================
-- OPEN-EDU · SQL 58 · Ảnh bài làm ở lại Supabase tới cuối tháng, đầy 90% thì dọn sớm — cần SQL 1–57.
--   Tài liệu: docs/NOP_BAI.md (phần "Ảnh bài làm ngoài hộp nộp bài").
--
--   • Trước đây ảnh lên Google Drive đủ một ngày thì bản ở Supabase bị xoá. Nay chờ tới 22 giờ ngày cuối tháng.
--   • Kho Supabase dùng tới 90% thì xoá luôn các bản đã có trên Drive, không chờ cuối tháng. 5 phút xem một lần.
--   • Trước khi xoá, hàm `kho-anh` vẫn hỏi lại Drive như cũ. Ảnh chưa lên Drive thì không bao giờ bị xoá ở đây.
--   • Gói Supabase Free có 1 GB. Đổi gói thì chạy: update v2.drive_link set room_gb = 100;
-- Chạy lại nhiều lần được.
-- =============================================================================

alter table v2.drive_link add column if not exists room_gb numeric not null default 1 check (room_gb > 0);  -- kho Supabase được bao nhiêu GB
alter table v2.drive_link add column if not exists clear_mark timestamptz;                                 -- lần gần nhất phải dọn sớm vì kho đầy
create index if not exists work_files_kept_idx on v2.work_files (copied_at) where state = 'da-chep';

-- -----------------------------------------------------------------------------
-- 1. Bản nào tới lượt xoá: bản chép sang Drive trước "mốc dọn"
-- -----------------------------------------------------------------------------
-- 22 giờ (giờ Việt Nam) ngày cuối của tháng chứa p_at, cộng thêm p_add tháng.
create or replace function v2_private.month_end_at(p_at timestamptz, p_add int default 0) returns timestamptz
language sql stable as $$
  select (date_trunc('month', p_at at time zone 'Asia/Ho_Chi_Minh') + make_interval(months => p_add + 1) - interval '2 hours') at time zone 'Asia/Ho_Chi_Minh'
$$;

-- Mốc dọn = lần cuối tháng gần nhất đã qua, hoặc lần dọn sớm nếu muộn hơn. Hôm đó máy chủ hay Drive hỏng thì các hôm sau vẫn dọn tiếp.
create or replace function v2_private.work_clear_mark(p_at timestamptz default now()) returns timestamptz
language sql stable security definer set search_path = v2, public as $$
  select greatest(v2_private.month_end_at(p_at, case when v2_private.month_end_at(p_at) <= p_at then 0 else -1 end), (select d.clear_mark from v2.drive_link d limit 1))
$$;

-- Cả kho Supabase đang dùng bao nhiêu, tính mọi thư mục kho.
create or replace function v2_private.store_used() returns bigint
language sql stable security definer set search_path = v2, public as $$
  select coalesce(sum(v2._obj_size(o.metadata)), 0)::bigint from storage.objects o
$$;

-- Kho đầy 90% mà còn bản đã có trên Drive: dời mốc dọn tới bây giờ.
create or replace function v2_private.work_files_room() returns void
language plpgsql security definer set search_path = v2, public as $$
declare v_room numeric;
begin
  select d.room_gb * 1073741824 into v_room from v2.drive_link d where not d.broken;
  if v_room is null or not exists (select 1 from v2.work_files w where w.state = 'da-chep' and w.copied_at >= v2_private.work_clear_mark()) then return; end if;
  if v2_private.store_used() >= 0.9 * v_room then update v2.drive_link set clear_mark = now() where not broken; end if;
exception when others then raise warning 'Chưa xem được kho đầy chưa: %', sqlerrm;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Nhận việc và gọi `kho-anh`
-- -----------------------------------------------------------------------------
-- Tệp chờ chép đã tới lượt chưa. Bản chờ xoá xét theo mốc dọn ở hai hàm dưới.
create or replace function v2_private.work_file_due(w v2.work_files) returns boolean
language sql stable as $$
  select w.state = 'cho' and w.left_at is null and (w.busy_until is null or w.busy_until < now())
    and (w.tries < 6 or w.busy_until is null or w.busy_until < now() - interval '1 day')
$$;

create or replace function v2.work_files_take(p_limit int default 10) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v jsonb; v_mark timestamptz := v2_private.work_clear_mark();
begin
  with pick as (
    select w.bucket, w.path from v2.work_files w
    where (w.state = 'cho' and v2_private.work_file_due(w))
       or (w.state = 'da-chep' and w.copied_at < v_mark and w.left_at is null and (w.busy_until is null or w.busy_until < now()))
    order by (w.state = 'cho') desc, w.created_at limit greatest(1, least(coalesce(p_limit, 10), 50)) for update skip locked
  ), got as (
    update v2.work_files w set busy_until = now() + interval '10 minutes', tries = w.tries + (w.state = 'cho')::int, error = null
    from pick p where w.bucket = p.bucket and w.path = p.path returning w.*
  )
  select jsonb_agg(jsonb_build_object('bucket', g.bucket, 'path', g.path, 'state', g.state, 'tries', g.tries, 'driveId', g.drive_id, 'size', g.size,
      'student', coalesce(p.name, 'Học sinh'), 'classId', coalesce(g.class_id, 'khac'), 'className', coalesce(c.name, 'Lớp khác'),
      'folder', g.folder, 'title', g.title, 'part', g.part, 'pos', g.pos, 'at', g.created_at) order by g.created_at)
    into v from got g left join v2.profiles p on p.id = g.student_id left join v2.classes c on c.id = g.class_id;
  return coalesce(v, '[]'::jsonb);
end $$;

create or replace function v2_private.drive_kick() returns void
language plpgsql security definer set search_path = v2, public as $$
declare c v2.push_config; v_mark timestamptz;
begin
  if to_regnamespace('net') is null or not v2_private.drop_ready() then return; end if;
  v_mark := v2_private.work_clear_mark();
  if not exists (select 1 from v2.work_files w where w.state = 'cho' and v2_private.work_file_due(w))
     and not exists (select 1 from v2.work_files w where w.state = 'da-chep' and w.copied_at < v_mark and w.left_at is null and (w.busy_until is null or w.busy_until < now()))
     and not exists (select 1 from v2.work_files w where w.left_at < now() - interval '2 days')
     and not exists (select 1 from v2.drop_trash x where x.tries < 5) then return; end if;
  select * into c from v2.push_config where id = 1;
  if c.url is null or c.hook_token is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 8000)'
    using regexp_replace(c.url, '/[^/]+/?$', '/kho-anh'), jsonb_build_object('Content-Type', 'application/json', 'x-openedu-push', c.hook_token);
exception when others then raise warning 'Chưa gọi được hàm kho-anh: %', sqlerrm;
end $$;

-- Lịch 5 phút: xem kho đầy chưa, rồi gọi `kho-anh` nếu có việc. Lúc em nộp bài thì chỉ gọi, không đếm kho.
create or replace function v2_private.drive_tick() returns void
language plpgsql security definer set search_path = v2, public as $$
begin
  perform v2_private.work_files_room();
  perform v2_private.drive_kick();
end $$;

do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'openedu-anh-len-drive';
    perform cron.schedule('openedu-anh-len-drive', '*/5 * * * *', 'select v2_private.drive_tick()');
  end if;
exception when others then raise notice 'Chưa đặt được lịch chuyển ảnh lên Drive: %', sqlerrm;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Trang Lưu trữ: bản còn giữ ở Supabase, ngày dọn, kho đã dùng bao nhiêu
-- -----------------------------------------------------------------------------
create or replace function v2.drive_info() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_admin();
  return (select jsonb_build_object('connected', d.email is not null and not d.broken, 'email', d.email, 'connectedAt', d.connected_at, 'lastOkAt', d.last_ok_at, 'lastError', d.last_error,
      'files', f.n, 'bytes', f.b, 'trash', (select count(*) from v2.drop_trash),
      'work', (select jsonb_build_object('files', count(*) filter (where w.state <> 'cho'), 'bytes', coalesce(sum(w.size) filter (where w.state <> 'cho'), 0),
          'waiting', count(*) filter (where w.state = 'cho' and w.tries < 6 and w.left_at is null), 'failed', count(*) filter (where w.state = 'cho' and w.tries >= 6 and w.left_at is null),
          'error', (select x.error from v2.work_files x where x.state = 'cho' and x.error is not null and x.left_at is null order by x.busy_until desc nulls last limit 1),
          'kept', count(*) filter (where w.state = 'da-chep'), 'keptBytes', coalesce(sum(w.size) filter (where w.state = 'da-chep'), 0),
          'clearAt', v2_private.month_end_at(now(), case when v2_private.month_end_at(now()) <= now() then 1 else 0 end),
          'storeUsed', v2_private.store_used(), 'storeRoom', (coalesce(d.room_gb, 1) * 1073741824)::bigint) from v2.work_files w))
    from (select count(*) n, coalesce(sum(size), 0) b from v2.drop_files where ok) f left join v2.drive_link d on true);
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname in ('work_files_take', 'drive_info'))
       or (n.nspname = 'v2_private' and p.proname in ('month_end_at', 'work_clear_mark', 'store_used', 'work_files_room', 'work_file_due', 'drive_kick', 'drive_tick')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.drive_info() to authenticated;
