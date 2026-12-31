-- =============================================================================
-- OPEN-EDU · SQL 57 · Ảnh bài làm tự lên Google Drive ngay khi học sinh nộp, không ai phải bấm — cần SQL 1–55.
--   Tài liệu: docs/NOP_BAI.md (phần "Ảnh bài làm ngoài hộp nộp bài").
--
--   • Em nộp xong là cơ sở dữ liệu gọi hàm `kho-anh` luôn. Lịch 5 phút một lần (SQL 55) vẫn còn, để nhặt tệp nào lỡ sót.
--   • Tệp hỏng sáu lần thì mỗi ngày tự thử lại một lần, không chờ quản trị.
-- Không đổi dữ liệu nào. Chạy lại nhiều lần được.
-- =============================================================================

-- Tệp đã tới lượt làm chưa: dùng chung cho hàm nhận việc và chỗ gọi `kho-anh`.
create or replace function v2_private.work_file_due(w v2.work_files) returns boolean
language sql stable as $$
  select w.state <> 'xong' and w.left_at is null and (w.busy_until is null or w.busy_until < now())
    and case w.state when 'cho' then w.tries < 6 or w.busy_until is null or w.busy_until < now() - interval '1 day'
                     else w.copied_at < now() - interval '1 day' end
$$;

create or replace function v2.work_files_take(p_limit int default 10) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v jsonb;
begin
  with pick as (
    select w.bucket, w.path from v2.work_files w where w.state <> 'xong' and v2_private.work_file_due(w)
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
declare c v2.push_config;
begin
  if to_regnamespace('net') is null or not v2_private.drop_ready() then return; end if;
  if not exists (select 1 from v2.work_files w where w.state <> 'xong' and v2_private.work_file_due(w))
     and not exists (select 1 from v2.work_files w where w.left_at < now() - interval '2 days')
     and not exists (select 1 from v2.drop_trash x where x.tries < 5) then return; end if;
  select * into c from v2.push_config where id = 1;
  if c.url is null or c.hook_token is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 8000)'
    using regexp_replace(c.url, '/[^/]+/?$', '/kho-anh'), jsonb_build_object('Content-Type', 'application/json', 'x-openedu-push', c.hook_token);
exception when others then raise warning 'Chưa gọi được hàm kho-anh: %', sqlerrm;
end $$;

-- Có tệp mới vào sổ thì gọi `kho-anh`; lời gọi chỉ đi sau khi bài đã lưu xong. Lỗi ở đây không được làm hỏng việc nộp bài.
create or replace function v2_private.trg_work_files_go() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  begin
    -- Nộp một lần nhiều ảnh chỉ gọi một lần. Đang có lượt chép thì lượt đó làm luôn tệp mới, không gọi chồng khi cả lớp cùng nộp.
    if current_setting('openedu.drive_kick', true) is distinct from txid_current()::text
       and exists (select 1 from v2.work_files w where w.state = 'cho' and v2_private.work_file_due(w))
       and not exists (select 1 from v2.work_files w where w.state = 'cho' and w.error is null and w.busy_until > now() + interval '8 minutes') then
      perform set_config('openedu.drive_kick', txid_current()::text, true);
      perform v2_private.drive_kick();
    end if;
  exception when others then raise warning 'Chưa gọi được việc chuyển ảnh: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists work_files_go on v2.work_files;
create trigger work_files_go after insert on v2.work_files for each statement execute function v2_private.trg_work_files_go();

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname = 'work_files_take') or (n.nspname = 'v2_private' and p.proname in ('work_file_due', 'trg_work_files_go', 'drive_kick')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
