-- =============================================================================
-- OPEN-EDU · SQL 35 · Đọc hiểu — Đợt 2 (docs/DOC_HIEU.md › Đợt 2)
--   • v2.passages: bản dễ (simple_body — bài đọc hai mức), hướng dẫn đọc (guide: đoán nội dung, ý chính sau đoạn,
--     tự đặt câu hỏi), sơ đồ ý (organizer: trình tự / so sánh / nguyên nhân – kết quả), luyện đọc to (fluency) + giọng mẫu.
--   • Kho âm thanh riêng tư "doc-to": mau/<id thầy cô>/… (giọng mẫu), hs/<id học sinh>/… (bản ghi của em —
--     chỉ em, thầy/cô của em và quản trị nghe được; app giữ 3 bản ghi mới nhất mỗi bài).
--   • v2.fluency_reads (các lần đọc to: thời gian, số tiếng → tiếng/phút; thầy/cô chấm lỗi, ngắt nghỉ, diễn cảm).
--   • v2.reading_notes (ghi chép đọc của em: dự đoán, ý chính từng đoạn, kết quả sơ đồ ý, câu hỏi em tự đặt).
-- Chạy sau SQL 34. Chạy lại nhiều lần được.
-- =============================================================================

-- ---------- 1. Cột mới của bài đọc ----------
alter table v2.passages add column if not exists simple_body text;
alter table v2.passages add column if not exists guide jsonb not null default '{}'::jsonb;
alter table v2.passages add column if not exists organizer jsonb;
alter table v2.passages add column if not exists fluency boolean not null default false;
alter table v2.passages add column if not exists model_audio text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'passages_simple_len') then
    alter table v2.passages add constraint passages_simple_len check (simple_body is null or length(simple_body) between 1 and 20000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'passages_guide_obj') then
    alter table v2.passages add constraint passages_guide_obj check (jsonb_typeof(guide) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'passages_organizer_obj') then
    alter table v2.passages add constraint passages_organizer_obj check (organizer is null or jsonb_typeof(organizer) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'passages_model_audio') then
    alter table v2.passages add constraint passages_model_audio check (model_audio is null or (length(model_audio) <= 300 and model_audio like 'mau/%'));
  end if;
end $$;

-- Gộp khoảng trắng, bỏ khoảng trắng hai đầu, cắt n kí tự.
create or replace function v2._clean_text(p text, n int) returns text
language sql immutable set search_path = v2, public as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), n)
$$;

-- Số tiếng (chữ) của bài: các cụm cách nhau bởi khoảng trắng có ít nhất một chữ / số. Bản TS: passageWords.
create or replace function v2._syllables(p text) returns int
language sql immutable set search_path = v2, public as $$
  select count(*)::int from regexp_split_to_table(coalesce(p, ''), '\s+') w where w ~ '[^[:space:][:punct:]“”‘’«»…–—]'
$$;

-- Hướng dẫn đọc: đoán nội dung, ý chính sau đoạn (1..n; có "right" (+ ≤ 3 "wrong") → em chọn, trống → em tự viết), tự đặt câu hỏi.
-- Rỗng → null. Bản TS: cleanGuide.
create or replace function v2._clean_guide(g jsonb, n int) returns jsonb
language sql immutable set search_path = v2, public as $$
  with mi as (
    select e.key::int as k, v2._clean_text(e.value ->> 'right', 200) as r,
           case when jsonb_typeof(e.value -> 'wrong') = 'array' then e.value -> 'wrong' else '[]'::jsonb end as w
    from jsonb_each(case when jsonb_typeof(g -> 'mainIdeas') = 'object' then g -> 'mainIdeas' else '{}'::jsonb end) e
    where e.key ~ '^\d{1,3}$' and e.key::int between 1 and greatest(coalesce(n, 0), 0) and jsonb_typeof(e.value) = 'object'
  ), mi2 as (
    select mi.k, case when mi.r = '' then '{}'::jsonb else jsonb_build_object('right', mi.r) || coalesce((
      select jsonb_build_object('wrong', jsonb_agg(z.x order by z.o)) from (
        select v2._clean_text(x, 200) as x, o from jsonb_array_elements_text(mi.w) with ordinality t(x, o)
        where v2._clean_text(x, 200) <> '' and v2._clean_text(x, 200) <> mi.r order by o limit 3) z
      having count(*) > 0), '{}'::jsonb) end as v
    from mi
  )
  select nullif(v2.jsonb_compact(jsonb_build_object(
    'predict', case when g ->> 'predict' = 'true' then true end,
    'mainIdeas', (select jsonb_object_agg(mi2.k::text, mi2.v) from mi2),
    'ownQuestion', case when g ->> 'ownQuestion' = 'true' then true end)), '{}'::jsonb)
$$;

-- Sơ đồ ý: trình tự (2–6 bước) | so sánh (tên 2 sự vật ≤ 40 kí tự + 2–8 đặc điểm a | b | ca-hai) | nguyên nhân – kết quả (2–5 cặp).
-- Không đủ → null. Bản TS: cleanOrganizer.
drop function if exists v2._clean_organizer(jsonb);
create or replace function v2._clean_organizer(p_org jsonb) returns jsonb
language plpgsql immutable set search_path = v2, public as $$
declare k text := p_org ->> 'kind'; r jsonb; a text; b text;
begin
  if p_org is null or jsonb_typeof(p_org) <> 'object' then return null; end if;
  if k = 'trinh-tu' then
    select coalesce(jsonb_agg(z.x order by z.o), '[]'::jsonb) into r from (
      select v2._clean_text(x, 160) as x, o from jsonb_array_elements_text(case when jsonb_typeof(p_org -> 'steps') = 'array' then p_org -> 'steps' else '[]'::jsonb end) with ordinality t(x, o)
      where v2._clean_text(x, 160) <> '' order by o limit 6) z;
    return case when jsonb_array_length(r) between 2 and 6 then jsonb_build_object('kind', k, 'steps', r) end;
  elsif k = 'so-sanh' then
    a := v2._clean_text(p_org -> 'sides' ->> 0, 40);
    b := v2._clean_text(p_org -> 'sides' ->> 1, 40);
    select coalesce(jsonb_agg(jsonb_build_object('text', z.x, 'side', z.s) order by z.o), '[]'::jsonb) into r from (
      select v2._clean_text(e ->> 'text', 160) as x, case when e ->> 'side' in ('a', 'b', 'ca-hai') then e ->> 'side' else 'a' end as s, o
      from jsonb_array_elements(case when jsonb_typeof(p_org -> 'traits') = 'array' then p_org -> 'traits' else '[]'::jsonb end) with ordinality t(e, o)
      where jsonb_typeof(e) = 'object' and v2._clean_text(e ->> 'text', 160) <> '' order by o limit 8) z;
    return case when a <> '' and b <> '' and jsonb_array_length(r) between 2 and 8 then jsonb_build_object('kind', k, 'sides', jsonb_build_array(a, b), 'traits', r) end;
  elsif k = 'nguyen-nhan' then
    select coalesce(jsonb_agg(jsonb_build_object('cause', z.c, 'effect', z.e) order by z.o), '[]'::jsonb) into r from (
      select v2._clean_text(e ->> 'cause', 160) as c, v2._clean_text(e ->> 'effect', 160) as e, o
      from jsonb_array_elements(case when jsonb_typeof(p_org -> 'pairs') = 'array' then p_org -> 'pairs' else '[]'::jsonb end) with ordinality t(e, o)
      where jsonb_typeof(e) = 'object' and v2._clean_text(e ->> 'cause', 160) <> '' and v2._clean_text(e ->> 'effect', 160) <> '' order by o limit 5) z;
    return case when jsonb_array_length(r) between 2 and 5 then jsonb_build_object('kind', k, 'pairs', r) end;
  end if;
  return null;
end $$;

-- p_full (thầy/cô): đủ bằng chứng kèm câu trích. HS (đang làm bài): chỉ số đoạn. Thêm Đợt 2 (bản dễ, hướng dẫn, sơ đồ ý, đọc to).
create or replace function v2._passage_json(p v2.passages, p_full boolean) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', p.id, 'title', p.title, 'author', p.author, 'genre', p.genre, 'body', p.body, 'image', p.image,
    'glossary', case when jsonb_array_length(p.glossary) > 0 then p.glossary end,
    'background', p.background,
    'warmup', case when p.warmup then true end,
    'simpleBody', p.simple_body,
    'guide', case when p.guide <> '{}'::jsonb then p.guide end,
    'organizer', p.organizer,
    'fluency', case when p.fluency then true end,
    'modelAudio', p.model_audio,
    'evidence', case when p.evidence <> '{}'::jsonb then
                  case when p_full then p.evidence
                       else (select jsonb_object_agg(e.key, jsonb_build_object('blocks', e.value -> 'blocks'))
                             from jsonb_each(p.evidence) e
                             where jsonb_typeof(e.value -> 'blocks') = 'array' and jsonb_array_length(e.value -> 'blocks') > 0) end end,
    'subject', p.subject, 'grade', p.grade, 'topics', to_jsonb(p.topics), 'itemIds', to_jsonb(p.item_ids),
    'note', case when p_full then p.note end,
    'createdBy', case when p_full then p.created_by end,
    'createdByName', case when p_full then (select x.name from v2.profiles x where x.id = p.created_by) end,
    'createdAt', p.created_at, 'updatedAt', p.updated_at,
    'packs', case when p_full then (select count(*) from v2.qpacks q where q.item_ids && p.item_ids and cardinality(p.item_ids) > 0) end))
$$;

-- ---------- 2. Lưu bài đọc (thêm bản dễ, hướng dẫn đọc, sơ đồ ý, luyện đọc to, giọng mẫu; còn lại như SQL 34) ----------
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
  v_bg text := nullif(btrim(replace(coalesce(p ->> 'background', ''), E'\r', '')), '');
  v_warm boolean := case when jsonb_typeof(p -> 'warmup') = 'boolean' then (p ->> 'warmup')::boolean else false end;
  v_nb int;
  v_ev jsonb;
  v_simple text := nullif(btrim(replace(coalesce(p ->> 'simpleBody', ''), E'\r', '')), '');
  v_guide jsonb;
  v_org jsonb;
  v_flu boolean := case when jsonb_typeof(p -> 'fluency') = 'boolean' then (p ->> 'fluency')::boolean else false end;
  v_audio text := nullif(btrim(coalesce(p ->> 'modelAudio', '')), '');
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
  if v_bg is not null and length(v_bg) > 600 then raise exception 'Phần "Em cần biết" tối đa 600 kí tự.' using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(p -> 'evidence'), 'null') not in ('object', 'null') then raise exception 'Bằng chứng không hợp lệ.' using errcode = '22023'; end if;
  -- bằng chứng: chỉ câu thuộc bài đọc; số đoạn trong khoảng số đoạn / khổ của bài
  v_nb := v2._passage_block_count(v_body, v_genre);
  select coalesce(jsonb_object_agg(e.key, e.c), '{}'::jsonb) into v_ev
  from (select x.key, v2._evidence_clean(x.value, v_nb) as c
        from jsonb_each(case when jsonb_typeof(p -> 'evidence') = 'object' then p -> 'evidence' else '{}'::jsonb end) x
        where x.key = any (v_items)) e
  where e.c is not null;
  -- Đợt 2: bản dễ, hướng dẫn đọc, sơ đồ ý, luyện đọc to, giọng mẫu
  if v_simple is not null and length(v_simple) > 20000 then raise exception 'Bản dễ tối đa 20.000 kí tự.' using errcode = '22023'; end if;
  if v_audio is not null and (length(v_audio) > 300 or v_audio !~ '^mau/[0-9a-f-]{36}/[A-Za-z0-9_.-]{1,100}$') then
    raise exception 'Giọng đọc mẫu không hợp lệ.' using errcode = '22023';
  end if;
  v_guide := coalesce(v2._clean_guide(case when jsonb_typeof(p -> 'guide') = 'object' then p -> 'guide' end, v_nb), '{}'::jsonb);
  if jsonb_typeof(p -> 'organizer') = 'object' then
    v_org := v2._clean_organizer(p -> 'organizer');
    if v_org is null then raise exception 'Sơ đồ ý chưa đủ (trình tự 2–6 bước; so sánh: tên hai sự vật + 2–8 đặc điểm; nguyên nhân – kết quả 2–5 cặp).' using errcode = '22023'; end if;
  end if;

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
      subject = v_subject, grade = v_grade, topics = v_topics, item_ids = v_items, note = v_note,
      background = v_bg, warmup = v_warm, evidence = v_ev,
      simple_body = v_simple, guide = v_guide, organizer = v_org, fluency = v_flu, model_audio = v_audio, updated_at = now()
    where id = v_id returning * into v_row;
  else
    insert into v2.passages (title, author, genre, body, image, glossary, subject, grade, topics, item_ids, note, background, warmup, evidence,
                             simple_body, guide, organizer, fluency, model_audio, created_by)
    values (v_title, v_author, v_genre, v_body, v_image, v_gloss, v_subject, v_grade, v_topics, v_items, v_note, v_bg, v_warm, v_ev,
            v_simple, v_guide, v_org, v_flu, v_audio, auth.uid())
    returning * into v_row;
  end if;
  return v2._passage_json(v_row, true);
end $$;

-- ---------- 3. Kho âm thanh riêng tư "doc-to" ----------
--   mau/<id thầy cô>/<tệp>  giọng đọc mẫu: thầy/cô tải lên / xoá của mình; ai đăng nhập cũng nghe được (bài đọc không bí mật)
--   hs/<id học sinh>/<tệp>  bản ghi của em: em tải lên / xoá; em, thầy/cô của em, quản trị nghe; thầy/cô của em xoá được
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('doc-to', 'doc-to', false, 10485760,
        array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/m4a', 'audio/wav', 'audio/x-wav'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function v2._doc_to_owner(p_name text) returns uuid
language plpgsql immutable as $$
begin
  return split_part(p_name, '/', 2)::uuid;
exception when others then
  return null;
end $$;

drop policy if exists doc_to_insert on storage.objects;
create policy doc_to_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'doc-to' and v2._doc_to_owner(name) = auth.uid()
  and ((split_part(name, '/', 1) = 'mau' and v2.is_staff()) or split_part(name, '/', 1) = 'hs')
);
drop policy if exists doc_to_read on storage.objects;
create policy doc_to_read on storage.objects for select to authenticated using (
  bucket_id = 'doc-to' and (split_part(name, '/', 1) = 'mau' or v2._doc_to_owner(name) = auth.uid()
    or v2.is_teacher_of_student(v2._doc_to_owner(name)) or v2.is_admin())
);
drop policy if exists doc_to_delete on storage.objects;
create policy doc_to_delete on storage.objects for delete to authenticated using (
  bucket_id = 'doc-to' and (v2._doc_to_owner(name) = auth.uid()
    or (split_part(name, '/', 1) = 'hs' and (v2.is_teacher_of_student(v2._doc_to_owner(name)) or v2.is_admin())))
);

-- ---------- 4. Luyện đọc to ----------
create table if not exists v2.fluency_reads (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references v2.profiles (id) on delete cascade,
  passage_id uuid not null references v2.passages (id) on delete cascade,
  assignment_id text references v2.assignments (id) on delete set null,
  version text not null default 'full' check (version in ('full', 'simple')),
  seconds numeric(6, 1) not null check (seconds between 3 and 900),
  syllables int not null check (syllables between 1 and 6000),
  audio_path text check (audio_path is null or (length(audio_path) <= 300 and audio_path like 'hs/%')),
  self_rating smallint check (self_rating between 1 and 3),
  errors int check (errors is null or errors >= 0),
  rating jsonb check (rating is null or jsonb_typeof(rating) = 'object'),
  comment text check (comment is null or length(comment) <= 500),
  graded_by uuid references v2.profiles (id) on delete set null,
  graded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists fluency_reads_student_idx on v2.fluency_reads (student_id, passage_id, created_at desc);
create index if not exists fluency_reads_assign_idx on v2.fluency_reads (assignment_id);
alter table v2.fluency_reads enable row level security;
revoke all on v2.fluency_reads from anon, authenticated;
grant all on v2.fluency_reads to service_role;

create or replace function v2._fluency_json(r v2.fluency_reads) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', r.id, 'studentId', r.student_id, 'studentName', (select x.name from v2.profiles x where x.id = r.student_id),
    'passageId', r.passage_id, 'passageTitle', (select x.title from v2.passages x where x.id = r.passage_id),
    'grade', (select x.grade from v2.passages x where x.id = r.passage_id),
    'assignmentId', r.assignment_id, 'version', r.version, 'seconds', r.seconds, 'syllables', r.syllables,
    'rate', round(r.syllables * 60.0 / r.seconds), 'audioPath', r.audio_path, 'self', r.self_rating, 'errors', r.errors,
    'correctRate', case when r.errors is not null then round(greatest(0, r.syllables - r.errors) * 60.0 / r.seconds) end,
    'rating', case when r.rating <> '{}'::jsonb then r.rating end, 'comment', r.comment, 'gradedAt', r.graded_at, 'createdAt', r.created_at))
$$;

-- Em lưu một lần đọc to. Số tiếng do máy chủ đếm từ bản em đọc (đầy đủ / bản dễ). Tối đa 30 lần mỗi bài.
create or replace function v2.fluency_save(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_uid uuid := auth.uid();
  v_p v2.passages;
  v_a v2.assignments;
  v_aid text := nullif(btrim(coalesce(p ->> 'assignmentId', '')), '');
  v_ver text;
  v_sec numeric;
  v_syl int;
  v_audio text := nullif(btrim(coalesce(p ->> 'audioPath', '')), '');
  v_self smallint := case when p ->> 'self' in ('1', '2', '3') then (p ->> 'self')::smallint end;
  r v2.fluency_reads;
begin
  perform v2._require_user();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Dữ liệu không hợp lệ.' using errcode = '22023'; end if;
  select * into v_p from v2.passages where id = v2.try_uuid(p ->> 'passageId');
  if v_p.id is null then raise exception 'Không tìm thấy bài đọc này.' using errcode = 'P0002'; end if;
  if not v_p.fluency then raise exception 'Bài đọc này chưa bật luyện đọc to.' using errcode = '22023'; end if;
  if v_aid is not null then
    select * into v_a from v2.assignments where id = v_aid;
    if v_a.id is null or not v2.can_see_assignment(v_a.class_id, v_a.student_ids, v_a.created_by) then
      raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
    end if;
  end if;
  v_ver := case when p ->> 'version' = 'simple' and nullif(btrim(coalesce(v_p.simple_body, '')), '') is not null then 'simple' else 'full' end;
  v_sec := case when coalesce(p ->> 'seconds', '') ~ '^\d{1,4}(\.\d+)?$' then round((p ->> 'seconds')::numeric, 1) end;
  if v_sec is null or v_sec < 3 or v_sec > 900 then raise exception 'Thời gian đọc phải từ 3 giây đến 15 phút.' using errcode = '22023'; end if;
  v_syl := greatest(1, v2._syllables(case v_ver when 'simple' then v_p.simple_body else v_p.body end));
  -- quá 250 tiếng/phút: em chưa đọc hết bài (bấm dừng sớm)
  if v_syl * 60 > 250 * v_sec then
    raise exception 'Em đọc nhanh quá — có thể em chưa đọc hết bài. Em đọc lại cả bài nhé.' using errcode = '22023';
  end if;
  if v_audio is not null and v_audio !~ ('^hs/' || v_uid::text || '/[A-Za-z0-9_.-]{1,100}$') then
    raise exception 'Bản ghi âm không hợp lệ.' using errcode = '22023';
  end if;
  if (select count(*) from v2.fluency_reads x where x.student_id = v_uid and x.passage_id = v_p.id) >= 30 then
    raise exception 'Em đã luyện đọc bài này 30 lần rồi — thật chăm chỉ! Em luyện bài khác nhé.' using errcode = '22023';
  end if;
  insert into v2.fluency_reads (student_id, passage_id, assignment_id, version, seconds, syllables, audio_path, self_rating)
  values (v_uid, v_p.id, v_aid, v_ver, v_sec, v_syl, v_audio, v_self)
  returning * into r;
  return v2._fluency_json(r);
end $$;

-- Các lần đọc to của em với một bài đọc (mới trước, tối đa 30).
create or replace function v2.fluency_mine(p_passage uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select coalesce(jsonb_agg(v2._fluency_json(r) order by r.created_at desc), '[]'::jsonb)
  from (select * from v2.fluency_reads x where x.student_id = auth.uid() and x.passage_id = p_passage order by x.created_at desc limit 30) r
$$;

-- Bỏ bản ghi âm của một lần đọc (em, thầy/cô của em, quản trị) → trả đường dẫn để app xoá tệp. Số liệu tốc độ vẫn giữ.
create or replace function v2.fluency_forget_audio(p_id uuid) returns text
language plpgsql volatile security definer set search_path = v2, public as $$
declare r v2.fluency_reads;
begin
  perform v2._require_user();
  select * into r from v2.fluency_reads where id = p_id;
  if r.id is null or not (r.student_id = auth.uid() or v2.is_teacher_of_student(r.student_id) or v2.is_admin()) then
    raise exception 'Không tìm thấy lần đọc này.' using errcode = 'P0002';
  end if;
  update v2.fluency_reads set audio_path = null where id = p_id;
  return r.audio_path;
end $$;

-- Thầy/cô chấm: số tiếng đọc sai / bỏ sót (0..số tiếng), ngắt nghỉ + diễn cảm (1–3), nhận xét. Gửi null để bỏ.
create or replace function v2.fluency_grade(p_id uuid, p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare r v2.fluency_reads; v_err int; v_rating jsonb; v_comment text;
begin
  perform v2._require_user();
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô dùng được chức năng này.' using errcode = '42501'; end if;
  select * into r from v2.fluency_reads where id = p_id;
  if r.id is null or not (v2.is_teacher_of_student(r.student_id) or v2.is_admin()) then
    raise exception 'Không tìm thấy lần đọc này.' using errcode = 'P0002';
  end if;
  v_err := case when coalesce(p ->> 'errors', '') ~ '^\d{1,5}$' then (p ->> 'errors')::int end;
  if v_err is not null and v_err > r.syllables then raise exception 'Số tiếng đọc sai không quá % tiếng.', r.syllables using errcode = '22023'; end if;
  select nullif(v2.jsonb_compact(jsonb_build_object(
           'ngat', case when p -> 'rating' ->> 'ngat' in ('1', '2', '3') then (p -> 'rating' ->> 'ngat')::int end,
           'cam', case when p -> 'rating' ->> 'cam' in ('1', '2', '3') then (p -> 'rating' ->> 'cam')::int end)), '{}'::jsonb) into v_rating;
  v_comment := nullif(v2._clean_text(p ->> 'comment', 500), '');
  update v2.fluency_reads set errors = v_err, rating = v_rating, comment = v_comment,
    graded_by = case when v_err is null and v_rating is null and v_comment is null then null else auth.uid() end,
    graded_at = case when v_err is null and v_rating is null and v_comment is null then null else now() end
  where id = p_id returning * into r;
  return v2._fluency_json(r);
end $$;

-- Hồ sơ học sinh: 30 lần đọc to gần đây (thầy/cô xem được em; quản trị).
create or replace function v2.fluency_of_student(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not ((v2.is_staff() and v2.can_view_user(p_student)) or v2.is_admin()) then
    raise exception 'Thầy/cô chưa xem được học sinh này.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(v2._fluency_json(r) order by r.created_at desc)
                   from (select * from v2.fluency_reads x where x.student_id = p_student order by x.created_at desc limit 30) r), '[]'::jsonb);
end $$;

-- ---------- 5. Ghi chép đọc của em ----------
create table if not exists v2.reading_notes (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references v2.profiles (id) on delete cascade,
  passage_id uuid not null references v2.passages (id) on delete cascade,
  assignment_id text references v2.assignments (id) on delete cascade,
  version text not null default 'full' check (version in ('full', 'simple')),
  prediction text check (prediction is null or length(prediction) <= 300),
  predict_check text check (predict_check is null or predict_check in ('dung', 'gan', 'khac')),
  main_ideas jsonb not null default '{}'::jsonb check (jsonb_typeof(main_ideas) = 'object'),
  organizer jsonb check (organizer is null or jsonb_typeof(organizer) = 'object'),
  own_question text check (own_question is null or length(own_question) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists reading_notes_uniq on v2.reading_notes (student_id, passage_id, (coalesce(assignment_id, '')));
create index if not exists reading_notes_assign_idx on v2.reading_notes (assignment_id);
alter table v2.reading_notes enable row level security;
revoke all on v2.reading_notes from anon, authenticated;
grant all on v2.reading_notes to service_role;

create or replace function v2._note_json(n v2.reading_notes) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'studentId', n.student_id, 'studentName', (select x.name from v2.profiles x where x.id = n.student_id),
    'passageId', n.passage_id, 'assignmentId', n.assignment_id, 'version', n.version,
    'prediction', n.prediction, 'predictCheck', n.predict_check,
    'mainIdeas', case when n.main_ideas <> '{}'::jsonb then n.main_ideas end,
    'organizer', n.organizer, 'ownQuestion', n.own_question, 'updatedAt', n.updated_at))
$$;

-- Em lưu ghi chép (chỉ phần có trong p được ghi; ý chính từng đoạn gộp thêm). Đúng / sai của ý chính do máy chủ chấm.
create or replace function v2.reading_note_save(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_uid uuid := auth.uid();
  v_p v2.passages;
  v_a v2.assignments;
  v_aid text := nullif(btrim(coalesce(p ->> 'assignmentId', '')), '');
  v_ver text;
  v_mi jsonb := '{}'::jsonb;
  v_org jsonb;
  n v2.reading_notes;
begin
  perform v2._require_user();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Dữ liệu không hợp lệ.' using errcode = '22023'; end if;
  select * into v_p from v2.passages where id = v2.try_uuid(p ->> 'passageId');
  if v_p.id is null then raise exception 'Không tìm thấy bài đọc này.' using errcode = 'P0002'; end if;
  if v_aid is not null then
    select * into v_a from v2.assignments where id = v_aid;
    if v_a.id is null or not v2.can_see_assignment(v_a.class_id, v_a.student_ids, v_a.created_by) then
      raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
    end if;
  end if;
  v_ver := case when p ->> 'version' = 'simple' and nullif(btrim(coalesce(v_p.simple_body, '')), '') is not null then 'simple' else 'full' end;
  if jsonb_typeof(p -> 'mainIdeas') = 'object' then
    select coalesce(jsonb_object_agg(e.key, v2.jsonb_compact(jsonb_build_object(
             'pick', nullif(v2._clean_text(e.value ->> 'pick', 200), ''),
             'ok', case when nullif(v2._clean_text(e.value ->> 'pick', 200), '') is not null
                        then v2._clean_text(e.value ->> 'pick', 200) = coalesce(v_p.guide -> 'mainIdeas' -> e.key ->> 'right', '') end,
             'text', nullif(v2._clean_text(e.value ->> 'text', 300), '')))), '{}'::jsonb) into v_mi
    from jsonb_each(p -> 'mainIdeas') e
    where e.key ~ '^\d{1,3}$' and jsonb_typeof(e.value) = 'object' and v_p.guide -> 'mainIdeas' ? e.key;
  end if;
  if jsonb_typeof(p -> 'organizer') = 'object' then
    v_org := case when coalesce(p -> 'organizer' ->> 'total', '') ~ '^\d{1,2}$' and (p -> 'organizer' ->> 'total')::int between 1 and 50
                       and coalesce(p -> 'organizer' ->> 'correct', '') ~ '^\d{1,2}$'
                  then jsonb_build_object('total', (p -> 'organizer' ->> 'total')::int,
                                          'correct', least((p -> 'organizer' ->> 'correct')::int, (p -> 'organizer' ->> 'total')::int),
                                          'tries', case when coalesce(p -> 'organizer' ->> 'tries', '') ~ '^\d{1,2}$' then greatest(1, (p -> 'organizer' ->> 'tries')::int) else 1 end) end;
  end if;
  insert into v2.reading_notes (student_id, passage_id, assignment_id, version) values (v_uid, v_p.id, v_aid, v_ver)
  on conflict (student_id, passage_id, (coalesce(assignment_id, ''))) do nothing;
  update v2.reading_notes x set
    version = v_ver,
    prediction = case when p ? 'prediction' then nullif(v2._clean_text(p ->> 'prediction', 300), '') else x.prediction end,
    predict_check = case when p ? 'predictCheck' then (case when p ->> 'predictCheck' in ('dung', 'gan', 'khac') then p ->> 'predictCheck' end) else x.predict_check end,
    main_ideas = x.main_ideas || v_mi,
    organizer = case when p ? 'organizer' then v_org else x.organizer end,
    own_question = case when p ? 'ownQuestion' then nullif(v2._clean_text(p ->> 'ownQuestion', 300), '') else x.own_question end,
    updated_at = now()
  where x.student_id = v_uid and x.passage_id = v_p.id and coalesce(x.assignment_id, '') = coalesce(v_aid, '')
  returning * into n;
  return v2._note_json(n);
end $$;

create or replace function v2.reading_note_mine(p_passage uuid, p_assignment text default null) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2._note_json(n) from v2.reading_notes n
  where n.student_id = auth.uid() and n.passage_id = p_passage and coalesce(n.assignment_id, '') = coalesce(nullif(p_assignment, ''), '')
$$;

-- Thầy/cô: đọc to + ghi chép đọc của bài giao (gói câu hỏi), các em của bài giao.
create or replace function v2.reading_report(p_assignment text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  perform v2._qpack_require_staff();
  select * into a from v2.assignments where id = p_assignment and target_type = 'qpack';
  if a.id is null or not v2._qpack_can_see(a) then raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'reads', coalesce((select jsonb_agg(v2._fluency_json(r) order by r.created_at desc) from v2.fluency_reads r where r.assignment_id = a.id), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(v2._note_json(n) order by n.updated_at desc) from v2.reading_notes n where n.assignment_id = a.id), '[]'::jsonb));
end $$;

-- ---------- 6. Quyền ----------
revoke execute on function v2._clean_text(text, int), v2._syllables(text), v2._clean_guide(jsonb, int), v2._clean_organizer(jsonb),
  v2._fluency_json(v2.fluency_reads), v2._note_json(v2.reading_notes) from public, anon, authenticated;
revoke execute on function v2._doc_to_owner(text) from public, anon;
grant execute on function v2._doc_to_owner(text) to authenticated;
revoke execute on function v2.fluency_save(jsonb), v2.fluency_mine(uuid), v2.fluency_forget_audio(uuid), v2.fluency_grade(uuid, jsonb),
  v2.fluency_of_student(uuid), v2.reading_note_save(jsonb), v2.reading_note_mine(uuid, text), v2.reading_report(text) from public, anon;
grant execute on function v2.fluency_save(jsonb), v2.fluency_mine(uuid), v2.fluency_forget_audio(uuid), v2.fluency_grade(uuid, jsonb),
  v2.fluency_of_student(uuid), v2.reading_note_save(jsonb), v2.reading_note_mine(uuid, text), v2.reading_report(text) to authenticated;
revoke execute on function v2._passage_json(v2.passages, boolean) from public, anon, authenticated;
revoke execute on function v2.passage_save(jsonb) from public, anon;
grant execute on function v2.passage_save(jsonb) to authenticated;
