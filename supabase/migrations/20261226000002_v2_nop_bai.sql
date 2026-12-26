-- =============================================================================
-- OPEN-EDU · SQL 46 · Nộp bài: hộp nộp bài nhận ảnh, PDF, âm thanh; tệp gốc nằm ở Google Drive của trường — cần SQL 1–45.
--   Tài liệu: docs/NOP_BAI.md
--
--   • v2.drop_boxes   hộp nộp bài của một lớp: tên, lời dặn, môn, nhãn, loại tệp được nhận.
--   • v2.drop_rounds  mỗi lần mở là một ĐỢT (giờ mở, giờ đóng, cả lớp hoặc vài em). Hộp chỉ nhận bài khi có đợt đang mở.
--   • v2.drop_items   một lần nộp của một em ('dang-gui' → 'da-nop').   • v2.drop_files  từng tệp, mã tệp trên Drive.
--   • v2.drive_link   tài khoản Google giữ tệp (một dòng). v2.drop_folders: thư mục đã tạo. v2.drop_trash: tệp chờ bỏ vào
--     thùng rác Drive. Ba bảng này chỉ Edge Function `nop-bai` (service role) đọc.
--   • Kho `nop-bai-nho`: ảnh xem nhỏ (≤ 60 KB) để mở danh sách nhanh, không phải tải ảnh gốc từ Drive.
-- App không đọc, ghi thẳng bảng nào: mọi việc đi qua các hàm bên dưới.
-- Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.drive_link (
  id boolean primary key default true check (id),
  email text not null check (length(email) between 3 and 320),
  refresh_token text not null,
  connected_by uuid references v2.profiles (id) on delete set null,
  connected_at timestamptz not null default now(),
  broken boolean not null default false,            -- đã ngắt, hoặc Google không còn cho dùng: phải nối lại
  last_ok_at timestamptz,
  last_error text check (length(last_error) <= 500)
);
create index if not exists drive_link_by_idx on v2.drive_link (connected_by);

create table if not exists v2.drop_folders (
  key text primary key check (length(key) between 1 and 200),
  drive_id text not null check (length(drive_id) between 5 and 200),
  made boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists v2.drop_boxes (
  id uuid primary key default gen_random_uuid(),
  class_id text not null references v2.classes (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  note text not null default '' check (length(note) <= 4000),
  subject text check (length(subject) <= 40),
  tags text[] not null default '{}' check (cardinality(tags) <= 8),
  kinds text[] not null default '{anh,pdf,am-thanh}' check (cardinality(kinds) between 1 and 3 and kinds <@ '{anh,pdf,am-thanh}'::text[]),
  max_files smallint not null default 5 check (max_files between 1 and 10),
  resend boolean not null default true,             -- trong một đợt, em được nộp lại nhiều lần
  archived boolean not null default false,
  created_by uuid references v2.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists drop_boxes_class_idx on v2.drop_boxes (class_id, archived, created_at desc);
create index if not exists drop_boxes_by_idx on v2.drop_boxes (created_by);

create table if not exists v2.drop_rounds (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references v2.drop_boxes (id) on delete cascade,
  no int not null check (no >= 1),
  name text not null default '' check (length(name) <= 80),
  student_ids uuid[] not null default '{}',         -- rỗng = cả lớp
  opens_at timestamptz not null default now(),
  closes_at timestamptz,                            -- null = mở tới khi thầy/cô đóng
  created_by uuid references v2.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (box_id, no),
  check (closes_at is null or closes_at >= opens_at)
);
create index if not exists drop_rounds_by_idx on v2.drop_rounds (created_by);

create table if not exists v2.drop_items (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references v2.drop_boxes (id) on delete cascade,
  round_id uuid references v2.drop_rounds (id) on delete set null,
  class_id text not null references v2.classes (id) on delete cascade,
  student_id uuid not null references v2.profiles (id) on delete cascade,
  turn int not null check (turn >= 1),
  note text not null default '' check (length(note) <= 500),
  status text not null default 'dang-gui' check (status in ('dang-gui', 'da-nop')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists drop_items_box_idx on v2.drop_items (box_id, student_id, turn desc);
create index if not exists drop_items_class_idx on v2.drop_items (class_id, sent_at desc) where status = 'da-nop';
create index if not exists drop_items_student_idx on v2.drop_items (student_id, created_at desc);
create index if not exists drop_items_round_idx on v2.drop_items (round_id);

create table if not exists v2.drop_files (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references v2.drop_items (id) on delete cascade,
  pos smallint not null check (pos between 1 and 10),
  kind text not null check (kind in ('anh', 'pdf', 'am-thanh')),
  name text not null default '' check (length(name) <= 200),   -- tên tệp trên máy của em
  mime text not null check (length(mime) <= 100),
  size bigint not null check (size > 0),
  drive_id text check (length(drive_id) <= 200),
  thumb text check (length(thumb) <= 200),
  ok boolean not null default false,
  unique (item_id, pos)
);

create table if not exists v2.drop_trash (
  id bigint generated always as identity primary key,
  drive_id text,
  thumb text,
  tries smallint not null default 0,
  at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['drive_link', 'drop_folders', 'drop_boxes', 'drop_rounds', 'drop_items', 'drop_files', 'drop_trash'] loop
    execute format('alter table v2.%I enable row level security', t);
    execute format('revoke all on v2.%I from anon, authenticated', t);
    execute format('grant all on v2.%I to service_role', t);
  end loop;
end $$;

drop trigger if exists drop_boxes_updated_at on v2.drop_boxes;
create trigger drop_boxes_updated_at before update on v2.drop_boxes for each row execute function v2.set_updated_at();

-- Xoá bài theo đường nào (xoá bài, xoá hộp, xoá lớp, xoá học sinh) thì tệp trên Drive cũng được dọn.
create or replace function v2._trg_drop_trash() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  if old.drive_id is not null or old.thumb is not null then
    insert into v2.drop_trash (drive_id, thumb) values (old.drive_id, old.thumb);
  end if;
  return null;
end $$;
drop trigger if exists bo_thung_rac on v2.drop_files;
create trigger bo_thung_rac after delete on v2.drop_files for each row execute function v2._trg_drop_trash();

-- -----------------------------------------------------------------------------
-- 1. Hàm dùng chung
-- -----------------------------------------------------------------------------
-- Bỏ dấu, chữ thường: gõ "nguyen an" vẫn ra "Nguyễn Ân".
create or replace function v2_private.bo_dau(p text) returns text
language sql immutable parallel safe set search_path = pg_catalog as $$
  select replace(regexp_replace(normalize(lower(coalesce(p, '')), NFD), E'[\u0300-\u036f]', '', 'g'), 'đ', 'd')
$$;

create or replace function v2_private.drop_kind_ok(p_kind text, p_mime text, p_size bigint) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select case p_kind
    when 'anh' then p_mime in ('image/jpeg', 'image/png', 'image/webp') and p_size between 1 and 8388608
    when 'pdf' then p_mime = 'application/pdf' and p_size between 1 and 26214400
    when 'am-thanh' then p_mime in ('audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/webm', 'audio/ogg') and p_size between 1 and 26214400
    else false end
$$;

-- Đợt đang mở của hộp với em này (null = đang đóng với em).
create or replace function v2_private.drop_live(p_box uuid, p_student uuid) returns uuid
language sql stable security definer set search_path = v2, public as $$
  select r.id from v2.drop_rounds r
  where r.box_id = p_box and r.opens_at <= now() and (r.closes_at is null or r.closes_at > now())
    and (cardinality(r.student_ids) = 0 or p_student = any (r.student_ids))
  order by r.no desc limit 1
$$;

create or replace function v2_private.drop_files_json(p_item uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'pos', f.pos, 'kind', f.kind, 'name', f.name, 'mime', f.mime, 'size', f.size, 'thumb', f.thumb) order by f.pos), '[]'::jsonb)
  from v2.drop_files f where f.item_id = p_item and f.ok
$$;

create or replace function v2_private.drop_ready() returns boolean
language sql stable security definer set search_path = v2, public as $$ select exists (select 1 from v2.drive_link d where not d.broken) $$;

create or replace function v2_private.drop_box_json(p_box uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object(
    'now', now(), 'id', b.id, 'classId', b.class_id, 'className', c.name, 'title', b.title, 'note', b.note, 'subject', b.subject, 'tags', to_jsonb(b.tags),
    'kinds', to_jsonb(b.kinds), 'maxFiles', b.max_files, 'resend', b.resend, 'archived', b.archived,
    'createdBy', b.created_by, 'createdByName', (select p.name from v2.profiles p where p.id = b.created_by), 'createdAt', b.created_at,
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'no', r.no, 'name', r.name, 'studentIds', to_jsonb(r.student_ids), 'opensAt', r.opens_at, 'closesAt', r.closes_at,
        'sent', (select count(distinct i.student_id) from v2.drop_items i where i.round_id = r.id and i.status = 'da-nop')) order by r.no desc)
      from v2.drop_rounds r where r.box_id = b.id), '[]'::jsonb),
    'sent', (select count(distinct i.student_id) from v2.drop_items i where i.box_id = b.id and i.status = 'da-nop'),
    'items', (select count(*) from v2.drop_items i where i.box_id = b.id and i.status = 'da-nop'),
    'lastAt', (select max(i.sent_at) from v2.drop_items i where i.box_id = b.id and i.status = 'da-nop'),
    'students', (select count(*) from v2.profiles p where p.role = 'student'
      and (p.class_id = b.class_id or exists (select 1 from v2.class_members m where m.class_id = b.class_id and m.user_id = p.id))))
  from v2.drop_boxes b join v2.classes c on c.id = b.class_id where b.id = p_box
$$;

create or replace function v2_private.drop_need_box(p_box uuid) returns v2.drop_boxes
language plpgsql stable security definer set search_path = v2, public as $$
declare b v2.drop_boxes;
begin
  select * into b from v2.drop_boxes x where x.id = p_box;
  if b.id is null or not v2.is_teacher_of_class(b.class_id) then
    raise exception 'Không tìm thấy hộp nộp bài này, hoặc thầy/cô không dạy lớp đó.' using errcode = '42501';
  end if;
  return b;
end $$;

create or replace function v2_private.drop_need_use() returns void
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.can_use('nop-bai') then
    raise exception 'Quản trị trường đang tắt chức năng Nộp bài với thầy/cô.' using errcode = '42501';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Thầy/cô: hộp nộp bài, mở, đóng
-- -----------------------------------------------------------------------------
create or replace function v2.drop_boxes_list(p_class text default null, p_archived boolean default false) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô xem được danh sách này.' using errcode = '42501'; end if;
  return jsonb_build_object('ready', v2_private.drop_ready(), 'boxes', coalesce((
    select jsonb_agg(v2_private.drop_box_json(b.id) order by b.created_at desc)
    from (select x.* from v2.drop_boxes x
          where x.archived = coalesce(p_archived, false) and (p_class is null or x.class_id = p_class)
            and x.class_id in (select c.id from v2.classes c where v2.is_teacher_of_class(c.id))
          order by x.created_at desc limit 500) b), '[]'::jsonb));
end $$;

create or replace function v2.drop_box_get(p_box uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2_private.drop_need_box(p_box);
  return v2_private.drop_box_json(p_box) || jsonb_build_object('ready', v2_private.drop_ready());
end $$;

create or replace function v2.drop_box_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  b v2.drop_boxes; v_id uuid := nullif(p ->> 'id', '')::uuid; v_class text := p ->> 'classId';
  v_title text := btrim(coalesce(p ->> 'title', '')); v_tags text[]; v_kinds text[];
begin
  perform v2_private.drop_need_use();
  if length(v_title) not between 1 and 160 then raise exception 'Tên hộp nộp bài dài từ 1 đến 160 chữ.' using errcode = '22023'; end if;
  select coalesce(array_agg(t order by n), '{}') into v_tags from (
    select distinct on (v2_private.bo_dau(btrim(x.t))) left(btrim(x.t), 40) as t, x.n
    from jsonb_array_elements_text(coalesce(p -> 'tags', '[]'::jsonb)) with ordinality x(t, n) where btrim(x.t) <> '' order by v2_private.bo_dau(btrim(x.t)), x.n) y;
  if cardinality(v_tags) > 8 then raise exception 'Mỗi hộp nộp bài đặt tối đa 8 nhãn.' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_kinds from jsonb_array_elements_text(coalesce(p -> 'kinds', '["anh","pdf","am-thanh"]'::jsonb)) x;
  if cardinality(v_kinds) = 0 or not v_kinds <@ '{anh,pdf,am-thanh}'::text[] then raise exception 'Chọn ít nhất một loại tệp: ảnh, PDF hoặc âm thanh.' using errcode = '22023'; end if;
  if v_id is not null then
    b := v2_private.drop_need_box(v_id);
    update v2.drop_boxes set title = v_title, note = left(coalesce(p ->> 'note', ''), 4000), subject = nullif(p ->> 'subject', ''), tags = v_tags, kinds = v_kinds,
      max_files = least(10, greatest(1, coalesce((p ->> 'maxFiles')::int, max_files))), resend = coalesce((p ->> 'resend')::boolean, resend), archived = coalesce((p ->> 'archived')::boolean, archived)
    where id = v_id;
    -- Cất hộp đi thì cũng thôi nhận bài.
    if (p ->> 'archived')::boolean then perform v2.drop_box_close(v_id); end if;
  else
    if not v2.is_teacher_of_class(v_class) then raise exception 'Thầy/cô không dạy lớp này.' using errcode = '42501'; end if;
    insert into v2.drop_boxes (class_id, title, note, subject, tags, kinds, max_files, resend, created_by)
    values (v_class, v_title, left(coalesce(p ->> 'note', ''), 4000), nullif(p ->> 'subject', ''), v_tags, v_kinds, least(10, greatest(1, coalesce((p ->> 'maxFiles')::int, 5))), coalesce((p ->> 'resend')::boolean, true), auth.uid())
    returning id into v_id;
  end if;
  return v2_private.drop_box_json(v_id);
end $$;

-- Mở một đợt mới. Đợt đang mở hoặc đang hẹn (nếu có) được đóng trước.
create or replace function v2.drop_box_open(p_box uuid, p_opens timestamptz default null, p_closes timestamptz default null, p_students uuid[] default '{}', p_name text default '') returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare b v2.drop_boxes; v_from timestamptz := greatest(coalesce(p_opens, now()), now()); v_ids uuid[] := coalesce(p_students, '{}');
begin
  perform v2_private.drop_need_use();
  b := v2_private.drop_need_box(p_box);
  if b.archived then raise exception 'Hộp này đã cất đi. Bấm Lấy lại trước khi mở.' using errcode = '22023'; end if;
  if p_closes is not null and p_closes <= v_from then raise exception 'Giờ đóng phải sau giờ mở.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_ids) s where not exists (select 1 from v2.profiles p where p.id = s and p.role = 'student'
      and (p.class_id = b.class_id or exists (select 1 from v2.class_members m where m.class_id = b.class_id and m.user_id = s)))) then
    raise exception 'Có em không thuộc lớp này.' using errcode = '22023';
  end if;
  perform 1 from v2.drop_boxes x where x.id = p_box for update;
  perform v2.drop_box_close(p_box);
  insert into v2.drop_rounds (box_id, no, name, student_ids, opens_at, closes_at, created_by)
  values (p_box, coalesce((select max(r.no) from v2.drop_rounds r where r.box_id = p_box), 0) + 1, left(btrim(coalesce(p_name, '')), 80), v_ids, v_from, p_closes, auth.uid());
  return v2_private.drop_box_json(p_box);
end $$;

create or replace function v2.drop_box_close(p_box uuid) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
begin
  perform v2_private.drop_need_box(p_box);
  -- Đợt hẹn giờ chưa tới mà chưa em nào nộp: bỏ hẳn.
  delete from v2.drop_rounds r where r.box_id = p_box and r.opens_at > now();
  update v2.drop_rounds r set closes_at = now() where r.box_id = p_box and (r.closes_at is null or r.closes_at > now());
  return v2_private.drop_box_json(p_box);
end $$;

-- Đổi giờ đóng của đợt đang mở (hoặc đang hẹn). null = mở tới khi thầy/cô đóng.
create or replace function v2.drop_box_until(p_box uuid, p_closes timestamptz) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
begin
  perform v2_private.drop_need_box(p_box);
  if p_closes is not null and p_closes <= now() then raise exception 'Giờ đóng phải sau lúc này.' using errcode = '22023'; end if;
  update v2.drop_rounds r set closes_at = p_closes
  where r.id = (select x.id from v2.drop_rounds x where x.box_id = p_box and (x.closes_at is null or x.closes_at > now()) order by x.no desc limit 1)
    and (p_closes is null or p_closes > r.opens_at);
  if not found then raise exception 'Hộp đang đóng. Bấm Mở để nhận bài tiếp.' using errcode = 'P0001'; end if;
  return v2_private.drop_box_json(p_box);
end $$;

create or replace function v2.drop_box_delete(p_box uuid) returns int
language plpgsql security definer set search_path = v2, public as $$
declare n int;
begin
  perform v2_private.drop_need_box(p_box);
  select count(*) into n from v2.drop_items i where i.box_id = p_box;
  delete from v2.drop_boxes where id = p_box;
  return n;
end $$;

-- Xoá bài của các lớp mình dạy. Trả số bài đã xoá.
create or replace function v2.drop_items_delete(p_items uuid[]) returns int
language plpgsql security definer set search_path = v2, public as $$
declare n int;
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô xoá được bài nộp.' using errcode = '42501'; end if;
  delete from v2.drop_items i where i.id = any (p_items) and v2.is_teacher_of_class(i.class_id);
  get diagnostics n = row_count;
  return n;
end $$;

-- Tìm bài đã nộp: chữ (tên em, tên hộp, nhãn, lời nhắn, tên tệp; không cần dấu), lớp, hộp, đợt, em, môn, nhãn, loại tệp, ngày.
create or replace function v2.drop_find(p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_q text := v2_private.bo_dau(btrim(coalesce(p ->> 'q', ''))); v_words text[];
  v_limit int := least(200, greatest(1, coalesce((p ->> 'limit')::int, 30))); v_offset int := greatest(0, coalesce((p ->> 'offset')::int, 0));
  v jsonb;
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô tìm được bài nộp.' using errcode = '42501'; end if;
  select coalesce(array_agg(w), '{}') into v_words from regexp_split_to_table(v_q, '\s+') w where w <> '';
  with cls as materialized (
    select c.id, c.name from v2.classes c where (p ->> 'classId' is null or c.id = p ->> 'classId') and v2.is_teacher_of_class(c.id)
  ), box as materialized (
    select b.id, b.title, b.subject, b.class_id, v2_private.bo_dau(b.title || ' ' || array_to_string(b.tags, ' ')) as chu
    from v2.drop_boxes b join cls on cls.id = b.class_id
    where (p ->> 'boxId' is null or b.id = (p ->> 'boxId')::uuid) and (p ->> 'subject' is null or b.subject = p ->> 'subject')
      and (p ->> 'tag' is null or exists (select 1 from unnest(b.tags) t where v2_private.bo_dau(t) = v2_private.bo_dau(p ->> 'tag')))
  ), hs as materialized (
    select s.id, s.name, v2_private.bo_dau(s.name) as chu from v2.profiles s where s.id in (select i.student_id from v2.drop_items i join box on box.id = i.box_id)
  ), hit as materialized (
    select i.id, i.box_id, i.round_id, i.class_id, i.student_id, i.turn, i.note, i.sent_at, box.title, box.subject, hs.name as student, count(*) over () as total
    from v2.drop_items i join box on box.id = i.box_id join hs on hs.id = i.student_id
    where i.status = 'da-nop'
      and (p ->> 'studentId' is null or i.student_id = (p ->> 'studentId')::uuid)
      and (p ->> 'roundId' is null or i.round_id = (p ->> 'roundId')::uuid)
      and (p ->> 'from' is null or i.sent_at >= (p ->> 'from')::timestamptz) and (p ->> 'to' is null or i.sent_at < (p ->> 'to')::timestamptz)
      and (p ->> 'kind' is null or exists (select 1 from v2.drop_files f where f.item_id = i.id and f.kind = p ->> 'kind'))
      and (cardinality(v_words) = 0 or not exists (select 1 from unnest(v_words) w where position(w in hs.chu) = 0 and position(w in box.chu) = 0
            and position(w in v2_private.bo_dau(i.note)) = 0
            and not exists (select 1 from v2.drop_files f where f.item_id = i.id and position(w in v2_private.bo_dau(f.name)) > 0)))
    order by i.sent_at desc, i.id limit v_limit offset v_offset
  )
  select jsonb_build_object('total', coalesce(max(h.total), 0), 'rows', coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'boxId', h.box_id, 'boxTitle', h.title, 'subject', h.subject, 'roundId', h.round_id, 'classId', h.class_id,
      'className', (select c.name from cls c where c.id = h.class_id), 'studentId', h.student_id, 'studentName', h.student, 'turn', h.turn, 'note', h.note,
      'sentAt', h.sent_at, 'files', v2_private.drop_files_json(h.id)) order by h.sent_at desc, h.id), '[]'::jsonb)) into v from hit h;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Học sinh: hộp của lớp mình, nộp, gỡ
-- -----------------------------------------------------------------------------
create or replace function v2.drop_mine() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_me uuid := auth.uid();
begin
  if v2.current_role() is distinct from 'student' then raise exception 'Trang này dành cho học sinh.' using errcode = '42501'; end if;
  if not v2.can_use('nop-bai') then return jsonb_build_object('ready', false, 'boxes', '[]'::jsonb); end if;
  return jsonb_build_object('ready', v2_private.drop_ready(), 'now', now(), 'boxes', coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', b.id, 'title', b.title, 'note', b.note, 'subject', b.subject, 'kinds', to_jsonb(b.kinds), 'maxFiles', b.max_files, 'resend', b.resend,
        'teacherName', (select p.name from v2.profiles p where p.id = b.created_by),
        'state', case when l.id is not null then 'mo' when n.id is not null then 'sap-mo' else 'dong' end,
        'roundId', l.id, 'roundName', coalesce(l.name, n.name, ''), 'opensAt', coalesce(l.opens_at, n.opens_at), 'closesAt', case when l.id is not null then l.closes_at else n.closes_at end,
        'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'turn', i.turn, 'roundId', i.round_id, 'note', i.note, 'sentAt', i.sent_at, 'files', v2_private.drop_files_json(i.id)) order by i.turn desc)
            from v2.drop_items i where i.box_id = b.id and i.student_id = v_me and i.status = 'da-nop'), '[]'::jsonb))
      order by (l.id is null), l.closes_at nulls last, b.created_at desc)
    from (select x.* from v2.drop_boxes x where not x.archived and v2.is_member_of_class(x.class_id)
            and (exists (select 1 from v2.drop_rounds r where r.box_id = x.id and (cardinality(r.student_ids) = 0 or v_me = any (r.student_ids)))
              or exists (select 1 from v2.drop_items i where i.box_id = x.id and i.student_id = v_me and i.status = 'da-nop'))
          order by x.created_at desc limit 200) b
    left join v2.drop_rounds l on l.id = v2_private.drop_live(b.id, v_me)
    left join lateral (select r.* from v2.drop_rounds r where l.id is null and r.box_id = b.id and r.opens_at > now()
        and (cardinality(r.student_ids) = 0 or v_me = any (r.student_ids)) order by r.opens_at limit 1) n on true), '[]'::jsonb));
end $$;

-- Bắt đầu một lần nộp: kiểm hộp đang mở, loại tệp, số tệp, dung lượng. Edge Function `nop-bai` gọi bằng quyền của chính em.
create or replace function v2.drop_begin(p_box uuid, p_files jsonb, p_note text default '') returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v_me uuid := auth.uid(); b v2.drop_boxes; v_round uuid; v_item uuid; v_turn int; v_n int;
begin
  if v2.current_role() is distinct from 'student' then raise exception 'Chỉ học sinh nộp được bài.' using errcode = '42501'; end if;
  if not v2.can_use('nop-bai') then raise exception 'Thầy/cô chưa mở phần Nộp bài cho em.' using errcode = '42501'; end if;
  select * into b from v2.drop_boxes x where x.id = p_box and not x.archived;
  if b.id is null or not v2.is_member_of_class(b.class_id) then raise exception 'Không tìm thấy hộp nộp bài này.' using errcode = '42501'; end if;
  if not v2_private.drop_ready() then raise exception 'Trường chưa nối kho lưu bài. Em báo thầy/cô nhé.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('nop-bai:' || v_me::text || ':' || p_box::text, 0));
  v_round := v2_private.drop_live(p_box, v_me);
  if v_round is null then raise exception 'Hộp nộp bài đang đóng. Em chờ thầy/cô mở nhé.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) = 0 then raise exception 'Em chưa chọn tệp nào.' using errcode = '22023'; end if;
  if jsonb_array_length(p_files) > b.max_files then raise exception 'Mỗi lần nộp tối đa % tệp.', b.max_files using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_files) f where not coalesce((f ->> 'kind') = any (b.kinds), false)) then
    raise exception 'Hộp này không nhận loại tệp em chọn.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_files) f where not coalesce(v2_private.drop_kind_ok(f ->> 'kind', f ->> 'mime', (f ->> 'size')::bigint), false)) then
    raise exception 'Tệp quá lớn hoặc không đúng loại. Ảnh tối đa 8 MB; PDF và âm thanh tối đa 25 MB.' using errcode = '22023';
  end if;
  if not b.resend and exists (select 1 from v2.drop_items i where i.round_id = v_round and i.student_id = v_me and i.status = 'da-nop') then
    raise exception 'Đợt này em nộp rồi. Muốn nộp lại, em nhờ thầy/cô mở thêm nhé.' using errcode = 'P0001';
  end if;
  select count(*) into v_n from v2.drop_items i where i.student_id = v_me and i.created_at > now() - interval '10 minutes';
  if v_n >= 20 then raise exception 'Em nộp nhiều lần quá. Nghỉ vài phút rồi nộp tiếp nhé.' using errcode = 'P0001'; end if;
  if (select count(*) from v2.drop_items i where i.box_id = p_box and i.student_id = v_me and i.status = 'da-nop') >= 60 then
    raise exception 'Em đã nộp rất nhiều lần vào hộp này. Em nhờ thầy/cô xoá bớt bài cũ nhé.' using errcode = 'P0001';
  end if;
  -- Lần gửi dở quá một giờ: bỏ, tệp đã lên (nếu có) vào danh sách dọn.
  delete from v2.drop_items i where i.box_id = p_box and i.student_id = v_me and i.status = 'dang-gui' and i.created_at < now() - interval '1 hour';
  select coalesce(max(i.turn), 0) + 1 into v_turn from v2.drop_items i where i.box_id = p_box and i.student_id = v_me and i.status = 'da-nop';
  insert into v2.drop_items (box_id, round_id, class_id, student_id, turn, note) values (p_box, v_round, b.class_id, v_me, v_turn, left(btrim(coalesce(p_note, '')), 500)) returning id into v_item;
  insert into v2.drop_files (item_id, pos, kind, name, mime, size)
  select v_item, f.n, f.x ->> 'kind', left(coalesce(f.x ->> 'name', ''), 200), f.x ->> 'mime', (f.x ->> 'size')::bigint from jsonb_array_elements(p_files) with ordinality f(x, n);
  return jsonb_build_object('itemId', v_item, 'turn', v_turn, 'boxId', b.id, 'boxTitle', b.title, 'classId', b.class_id,
    'className', (select c.name from v2.classes c where c.id = b.class_id), 'studentName', (select p.name from v2.profiles p where p.id = v_me),
    'files', (select jsonb_agg(jsonb_build_object('id', f.id, 'pos', f.pos, 'kind', f.kind, 'mime', f.mime, 'size', f.size) order by f.pos) from v2.drop_files f where f.item_id = v_item));
end $$;

-- Em gỡ bài của mình: khi hộp còn mở với em, hoặc lần gửi còn dở.
create or replace function v2.drop_remove_mine(p_item uuid) returns void
language plpgsql security definer set search_path = v2, public as $$
declare i v2.drop_items;
begin
  select * into i from v2.drop_items x where x.id = p_item and x.student_id = auth.uid();
  if i.id is null or not v2.not_locked() then raise exception 'Không tìm thấy bài này.' using errcode = '42501'; end if;
  if i.status = 'da-nop' and v2_private.drop_live(i.box_id, i.student_id) is null then
    raise exception 'Hộp nộp bài đã đóng nên em không gỡ bài được nữa. Em báo thầy/cô nhé.' using errcode = 'P0001';
  end if;
  delete from v2.drop_items where id = p_item;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Dành cho Edge Function `nop-bai`
-- -----------------------------------------------------------------------------
-- Ai được mở tệp gốc: chính em, phụ huynh của em, thầy/cô của lớp, quản trị. Không được thì trả null.
create or replace function v2.drop_file_open(p_file uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object('driveId', f.drive_id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'kind', f.kind)
  from v2.drop_files f join v2.drop_items i on i.id = f.item_id
  where f.id = p_file and f.ok and f.drive_id is not null and i.status = 'da-nop'
    and (v2.is_teacher_of_class(i.class_id) or (i.student_id = auth.uid() and v2.not_locked()) or v2.is_guardian_of(i.student_id))
$$;

-- Ảnh xem nhỏ trong kho: tên tệp là <mã lần nộp>/<mã tệp>.jpg.
create or replace function v2.drop_thumb_ok(p_name text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.drop_files f join v2.drop_items i on i.id = f.item_id
    where f.thumb = p_name and (v2.is_teacher_of_class(i.class_id) or (i.student_id = auth.uid() and v2.not_locked()) or v2.is_guardian_of(i.student_id)))
$$;
create unique index if not exists drop_files_thumb_idx on v2.drop_files (thumb) where thumb is not null;

-- Máy chủ báo tệp đã nằm trên Drive. Đủ tệp thì lần nộp thành "đã nộp". p_ok: [{id, size, thumb}]
create or replace function v2.drop_finish(p_item uuid, p_ok jsonb) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v_left int;
begin
  perform 1 from v2.drop_items i where i.id = p_item and (i.status = 'da-nop' or i.created_at > now() - interval '2 hours') for update;
  -- Bắt đầu lúc hộp mở rồi để đó: quá hai giờ thì phải nộp lại từ đầu.
  if not found then raise exception 'Lần gửi này đã quá lâu. Em nộp lại từ đầu nhé.' using errcode = 'P0001'; end if;
  update v2.drop_files f set ok = true, size = coalesce((x ->> 'size')::bigint, f.size), thumb = coalesce(x ->> 'thumb', f.thumb)
  from jsonb_array_elements(coalesce(p_ok, '[]'::jsonb)) x where f.item_id = p_item and f.id = (x ->> 'id')::uuid;
  select count(*) into v_left from v2.drop_files f where f.item_id = p_item and not f.ok;
  if v_left = 0 then update v2.drop_items set status = 'da-nop', sent_at = now() where id = p_item and status = 'dang-gui'; end if;
  return jsonb_build_object('left', v_left);
end $$;

-- Trạng thái kho Google Drive (quản trị).
create or replace function v2.drive_info() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_admin();
  return (select jsonb_build_object('connected', d.email is not null and not d.broken, 'email', d.email, 'connectedAt', d.connected_at, 'lastOkAt', d.last_ok_at, 'lastError', d.last_error,
      'files', f.n, 'bytes', f.b, 'trash', (select count(*) from v2.drop_trash))
    from (select count(*) n, coalesce(sum(size), 0) b from v2.drop_files where ok) f left join v2.drive_link d on true);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Quyền gọi hàm, kho ảnh nhỏ, bản sao lưu
-- -----------------------------------------------------------------------------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and (p.proname like 'drop\_%' or p.proname in ('drive_info', '_trg_drop_trash')))
       or (n.nspname = 'v2_private' and (p.proname like 'drop\_%' or p.proname = 'bo_dau')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.drop_boxes_list(text, boolean), v2.drop_box_get(uuid), v2.drop_box_save(jsonb), v2.drop_box_open(uuid, timestamptz, timestamptz, uuid[], text),
  v2.drop_box_close(uuid), v2.drop_box_until(uuid, timestamptz), v2.drop_box_delete(uuid), v2.drop_items_delete(uuid[]), v2.drop_find(jsonb), v2.drop_mine(), v2.drop_begin(uuid, jsonb, text),
  v2.drop_remove_mine(uuid), v2.drop_file_open(uuid), v2.drop_thumb_ok(text), v2.drive_info() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nop-bai-nho', 'nop-bai-nho', false, 61440, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists nop_bai_nho_read on storage.objects;
create policy nop_bai_nho_read on storage.objects for select to authenticated using (bucket_id = 'nop-bai-nho' and v2.drop_thumb_ok(name));

-- Bản sao lưu: thêm drive_link (khoá Google) và drop_trash vào các bảng không đưa ra ngoài.
create or replace function v2._backup_tables() returns setof text
language sql stable security definer set search_path = v2, public as $$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'v2' and c.relkind = 'r'
    and c.relname not in ('google_task_links', 'garden_tv_keys', 'lti_platform_keys', 'lti_jti', 'push_config', 'push_subscriptions',
                          'guardian_codes', 'guardian_code_attempts', 'signup_attempts', 'pin_attempts', 'notify_sent', 'drive_link', 'drop_trash')
  order by 1
$$;
revoke execute on function v2._backup_tables() from public, anon, authenticated;

notify pgrst, 'reload schema';
