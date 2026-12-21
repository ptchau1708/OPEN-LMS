-- =============================================================================
-- OPEN-EDU · SQL 38 · Google Tasks trên Tổng quan của giáo viên (docs/GOOGLE_TASKS.md) — cần SQL 1 (v2.profiles).
--   • v2.google_emails: "Email Google" quản trị đăng kí cho từng GV / quản trị. GV CHỈ kết nối được bằng đúng email
--     này (chưa đăng kí → dùng email đăng nhập, nếu đó là hộp thư thật — Edge Function `google-tasks` quyết định).
--   • v2.google_task_links: kết nối Google của từng người (refresh token đã mã hoá AES-GCM bằng khoá suy từ
--     GOOGLE_CLIENT_SECRET). KHÔNG có policy nào: chỉ Edge Function (service role) đọc/ghi; app không bao giờ thấy token.
--   • Quản trị: google_email_list() xem email + trạng thái kết nối; google_email_set(user, email) đăng kí / đổi / xoá.
--     Đổi hoặc xoá email → kết nối cũ bằng email khác bị gỡ (GV kết nối lại bằng đúng email mới).
-- Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.google_emails (
  user_id uuid primary key references v2.profiles(id) on delete cascade,
  email text not null check (length(email) between 6 and 254 and email = lower(email) and email ~ '^[^\s@<>"(),;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  set_by uuid references v2.profiles(id) on delete set null,
  set_at timestamptz not null default now()
);

create table if not exists v2.google_task_links (
  user_id uuid primary key references v2.profiles(id) on delete cascade,
  google_email text not null check (length(google_email) between 6 and 254),
  -- 'v1.<iv>.<bản mã>' (packages/data/src/gtasks/seal.ts)
  refresh_token text not null check (length(refresh_token) between 10 and 4000),
  scope text not null default '',
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 500)
);

alter table v2.google_emails enable row level security;
alter table v2.google_task_links enable row level security;
revoke all on table v2.google_emails, v2.google_task_links from public, anon, authenticated;

-- ---------- Quản trị: xem ----------
create or replace function v2.google_email_list() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_admin() then
    raise exception 'Chỉ quản trị trường xem được email Google của giáo viên.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'userId', p.id,
      'registeredEmail', g.email,
      'loginEmail', lower(u.email),
      'googleEmail', l.google_email,
      'connectedAt', l.connected_at,
      'lastSyncAt', l.last_sync_at
    ) order by p.name)
    from v2.profiles p
    join auth.users u on u.id = p.id
    left join v2.google_emails g on g.user_id = p.id
    left join v2.google_task_links l on l.user_id = p.id
    where p.role in ('teacher', 'admin')
  ), '[]'::jsonb);
end $$;

-- ---------- Quản trị: đăng kí / đổi / xoá ----------
create or replace function v2.google_email_set(p_user uuid, p_email text) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_role text;
begin
  if not v2.is_admin() then
    raise exception 'Chỉ quản trị trường đăng kí được email Google cho giáo viên.' using errcode = '42501';
  end if;
  select role into v_role from v2.profiles where id = p_user;
  if v_role is null then
    raise exception 'Không tìm thấy tài khoản này.' using errcode = 'P0002';
  end if;
  if v_role not in ('teacher', 'admin') then
    raise exception 'Chỉ đăng kí email Google cho giáo viên hoặc quản trị.' using errcode = '22023';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^\s@<>"(),;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$') then
    raise exception 'Email Google "%" chưa đúng dạng (vd ten.gv@gmail.com).', v_email using errcode = '22023';
  end if;

  if v_email is null then
    delete from v2.google_emails where user_id = p_user;
  else
    insert into v2.google_emails (user_id, email, set_by, set_at) values (p_user, v_email, auth.uid(), now())
    on conflict (user_id) do update set email = excluded.email, set_by = excluded.set_by, set_at = excluded.set_at;
  end if;
  -- Kết nối cũ bằng tài khoản Google khác → gỡ. (Xoá đăng kí → Edge Function tự kiểm lại theo email đăng nhập.)
  delete from v2.google_task_links where user_id = p_user and v_email is not null and lower(google_email) <> v_email;

  return jsonb_build_object('userId', p_user, 'registeredEmail', v_email);
end $$;

revoke execute on function v2.google_email_list(), v2.google_email_set(uuid, text) from public, anon;
grant execute on function v2.google_email_list(), v2.google_email_set(uuid, text) to authenticated;
