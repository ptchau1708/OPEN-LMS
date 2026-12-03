-- =============================================================================
-- OPEN-EDU · SQL 29 · Đọc hiểu (docs/DOC_HIEU.md)
--   • v2.passages  bài đọc: tên bài, tác giả / nguồn, thể loại (văn xuôi / thơ / văn bản thông tin), nội dung, chú giải từ khó,
--                  môn, lớp, mạch kiến thức, danh sách câu hỏi theo thứ tự (item_ids — câu thường của ngân hàng).
--   • Mỗi câu thuộc tối đa một bài đọc (passage_save kiểm tra). Chấm điểm không đổi: từng câu chấm riêng.
--   • Thầy/cô quản lí qua RPC passage_*; HS lấy bài đọc của câu đang làm qua passages_for_items (bài đọc không có đáp án).
-- Không ai đọc / ghi thẳng bảng. Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.passages (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 150),
  author text check (author is null or length(author) <= 200),
  genre text not null default 'van-xuoi' check (genre in ('van-xuoi', 'tho', 'thong-tin')),
  body text not null check (length(body) between 1 and 20000),
  image text check (image is null or length(image) <= 2000),
  glossary jsonb not null default '[]'::jsonb check (jsonb_typeof(glossary) = 'array'),
  subject text not null default 'tieng-viet' check (length(subject) between 1 and 40),
  grade smallint not null check (grade between 1 and 5),
  topics text[] not null default '{}' check (cardinality(topics) <= 3),
  item_ids text[] not null default '{}' check (cardinality(item_ids) <= 30),
  note text check (note is null or length(note) <= 2000),
  created_by uuid references v2.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists passages_grade_idx on v2.passages (subject, grade, updated_at desc);
create index if not exists passages_items_gin on v2.passages using gin (item_ids);

alter table v2.passages enable row level security;
revoke all on v2.passages from anon, authenticated;
grant all on v2.passages to service_role;

-- p_full: thêm người tạo, ghi chú, số gói câu hỏi dùng bài đọc (thầy/cô).
create or replace function v2._passage_json(p v2.passages, p_full boolean) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', p.id, 'title', p.title, 'author', p.author, 'genre', p.genre, 'body', p.body, 'image', p.image,
    'glossary', case when jsonb_array_length(p.glossary) > 0 then p.glossary end,
    'subject', p.subject, 'grade', p.grade, 'topics', to_jsonb(p.topics), 'itemIds', to_jsonb(p.item_ids),
    'note', case when p_full then p.note end,
    'createdBy', case when p_full then p.created_by end,
    'createdByName', case when p_full then (select x.name from v2.profiles x where x.id = p.created_by) end,
    'createdAt', p.created_at, 'updatedAt', p.updated_at,
    'packs', case when p_full then (select count(*) from v2.qpacks q where q.item_ids && p.item_ids and cardinality(p.item_ids) > 0) end))
$$;

create or replace function v2._passage_require_staff() returns void
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô dùng được chức năng này.' using errcode = '42501'; end if;
end $$;

create or replace function v2.passage_list(p_grade int default null, p_subject text default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._passage_require_staff();
  return coalesce((select jsonb_agg(v2._passage_json(p, true) order by p.updated_at desc) from v2.passages p
                   where (p_grade is null or p.grade = p_grade) and (p_subject is null or p.subject = p_subject)), '[]'::jsonb);
end $$;

create or replace function v2.passage_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare p v2.passages;
begin
  perform v2._passage_require_staff();
  select * into p from v2.passages where id = p_id;
  if p.id is null then raise exception 'Không tìm thấy bài đọc này.' using errcode = 'P0002'; end if;
  return v2._passage_json(p, true);
end $$;

create or replace function v2.passage_save(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_id uuid := v2.try_uuid(p ->> 'id');
  v_old v2.passages;
  v_row v2.passages;
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_author text := nullif(btrim(coalesce(p ->> 'author', '')), '');
  v_genre text := coalesce(nullif(p ->> 'genre', ''), 'van-xuoi');
  v_body text := btrim(replace(coalesce(p ->> 'body', ''), E'\r', ''));
  v_image text := nullif(btrim(coalesce(p ->> 'image', '')), '');
  v_subject text := coalesce(nullif(btrim(coalesce(p ->> 'subject', '')), ''), 'tieng-viet');
  v_grade int := v2.try_int(p ->> 'grade');
  v_topics text[];
  v_items text[];
  v_gloss jsonb;
  v_note text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  v_taken text;
begin
  perform v2._passage_require_staff();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Bài đọc không hợp lệ.' using errcode = '22023'; end if;
  if length(v_title) not between 1 and 150 then raise exception 'Tên bài đọc từ 1 đến 150 kí tự.' using errcode = '22023'; end if;
  if v_author is not null and length(v_author) > 200 then raise exception 'Tác giả / nguồn tối đa 200 kí tự.' using errcode = '22023'; end if;
  if v_genre not in ('van-xuoi', 'tho', 'thong-tin') then raise exception 'Thể loại bài đọc không hợp lệ.' using errcode = '22023'; end if;
  if length(v_body) not between 1 and 20000 then raise exception 'Nội dung bài đọc từ 1 đến 20.000 kí tự.' using errcode = '22023'; end if;
  if v_grade is null or v_grade not between 1 and 5 then raise exception 'Lớp phải từ 1 đến 5.' using errcode = '22023'; end if;
  select coalesce(array_agg(btrim(x) order by o), '{}') into v_topics
  from jsonb_array_elements_text(case when jsonb_typeof(p -> 'topics') = 'array' then p -> 'topics' else '[]'::jsonb end) with ordinality as u(x, o)
  where btrim(x) <> '';
  if cardinality(v_topics) > 3 then raise exception 'Chọn tối đa 3 mạch kiến thức.' using errcode = '22023'; end if;
  select coalesce(array_agg(x order by o), '{}') into v_items
  from jsonb_array_elements_text(case when jsonb_typeof(p -> 'itemIds') = 'array' then p -> 'itemIds' else '[]'::jsonb end) with ordinality as u(x, o);
  if cardinality(v_items) > 30 then raise exception 'Một bài đọc tối đa 30 câu hỏi.' using errcode = '22023'; end if;
  if (select count(distinct x) from unnest(v_items) x) <> cardinality(v_items) then raise exception 'Bài đọc có câu hỏi bị lặp.' using errcode = '22023'; end if;
  if (select count(*) from v2.items i where i.id = any (v_items)) <> cardinality(v_items) then
    raise exception 'Có câu hỏi không còn trong ngân hàng.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('term', left(btrim(g ->> 'term'), 100), 'meaning', left(btrim(g ->> 'meaning'), 500))), '[]'::jsonb) into v_gloss
  from jsonb_array_elements(case when jsonb_typeof(p -> 'glossary') = 'array' then p -> 'glossary' else '[]'::jsonb end) g
  where jsonb_typeof(g) = 'object' and btrim(coalesce(g ->> 'term', '')) <> '' and btrim(coalesce(g ->> 'meaning', '')) <> '';
  if jsonb_array_length(v_gloss) > 50 then raise exception 'Chú giải tối đa 50 từ.' using errcode = '22023'; end if;
  if v_note is not null and length(v_note) > 2000 then raise exception 'Ghi chú tối đa 2000 kí tự.' using errcode = '22023'; end if;

  if v_id is not null then
    select * into v_old from v2.passages where id = v_id;
    if v_old.id is null then raise exception 'Không tìm thấy bài đọc này.' using errcode = 'P0002'; end if;
    if not (v2.is_admin() or v_old.created_by = auth.uid() or v_old.created_by is null) then
      raise exception 'Chỉ thầy/cô soạn bài đọc này mới sửa được.' using errcode = '42501';
    end if;
  end if;
  select x.title into v_taken from v2.passages x where x.item_ids && v_items and (v_id is null or x.id <> v_id) limit 1;
  if v_taken is not null then
    raise exception 'Có câu hỏi đã thuộc bài đọc “%”. Mỗi câu chỉ thuộc một bài đọc.', v_taken using errcode = '22023';
  end if;

  if v_id is not null then
    update v2.passages set title = v_title, author = v_author, genre = v_genre, body = v_body, image = v_image, glossary = v_gloss,
      subject = v_subject, grade = v_grade, topics = v_topics, item_ids = v_items, note = v_note, updated_at = now()
    where id = v_id returning * into v_row;
  else
    insert into v2.passages (title, author, genre, body, image, glossary, subject, grade, topics, item_ids, note, created_by)
    values (v_title, v_author, v_genre, v_body, v_image, v_gloss, v_subject, v_grade, v_topics, v_items, v_note, auth.uid())
    returning * into v_row;
  end if;
  return v2._passage_json(v_row, true);
end $$;

-- Xoá bài đọc: câu hỏi vẫn còn trong ngân hàng (thành câu thường).
create or replace function v2.passage_delete(p_id uuid) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare p v2.passages;
begin
  perform v2._passage_require_staff();
  select * into p from v2.passages where id = p_id;
  if p.id is null then return; end if;
  if not (v2.is_admin() or p.created_by = auth.uid() or p.created_by is null) then
    raise exception 'Chỉ thầy/cô soạn bài đọc này mới xoá được.' using errcode = '42501';
  end if;
  delete from v2.passages where id = p_id;
end $$;

-- Bài đọc của các câu (HS đang làm bài, GV xem bài). Không trả người tạo / ghi chú.
create or replace function v2.passages_for_items(p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if cardinality(coalesce(p_ids, '{}')) > 300 then raise exception 'Quá nhiều câu.' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(v2._passage_json(p, false) order by p.title) from v2.passages p
                   where p.item_ids && coalesce(p_ids, '{}')), '[]'::jsonb);
end $$;

revoke execute on function v2._passage_json(v2.passages, boolean), v2._passage_require_staff() from public, anon, authenticated;
revoke execute on function v2.passage_list(int, text), v2.passage_get(uuid), v2.passage_save(jsonb), v2.passage_delete(uuid),
  v2.passages_for_items(text[]) from public, anon;
grant execute on function v2.passage_list(int, text), v2.passage_get(uuid), v2.passage_save(jsonb), v2.passage_delete(uuid),
  v2.passages_for_items(text[]) to authenticated;
