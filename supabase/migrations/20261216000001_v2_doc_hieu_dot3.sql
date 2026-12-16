-- =============================================================================
-- OPEN-EDU · SQL 37 · Đọc hiểu — Đợt 3 (docs/DOC_HIEU.md › Đợt 3) — cần SQL 35 + SQL 36.
--   • Bài đọc ba mức: bản dễ (simple_body) · bản vừa (mid_body — mới) · bản đầy đủ (body). Lần đọc to / ghi chép
--     ghi bản em đọc: 'simple' | 'mid' | 'full'. Cách đọc tùy chỉnh thêm "Mở bản vừa trước" (simple = 'mid').
--   • Ảnh minh hoạ tải lên kho riêng tư doc-to: anh/<id thầy cô>/<tệp>.jpg|png|webp (ai đăng nhập cũng xem được,
--     như giọng mẫu). Ảnh của bài đọc chỉ nhận: đường dẫn anh/…, link https://…, hoặc emoji:…
--   • Đọc theo cặp / nhóm: thầy/cô xếp các nhóm 2–4 em trong cách đọc của bài giao (cfg.partners). Em đọc to,
--     bạn cùng nhóm nghe và chấm 3 điều (đọc to rõ ràng · đọc đúng · ngắt nghỉ, mỗi điều 1–3) + lời nhắn ngắn
--     → v2.fluency_reads.peer_* (chỉ bạn cùng nhóm trong bài giao đó). Em nhận tên các bạn cùng nhóm (reading_plan_mine).
-- Chạy lại nhiều lần được.
-- =============================================================================

-- ---------- 1. Bản vừa ----------
alter table v2.passages add column if not exists mid_body text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'passages_mid_len') then
    alter table v2.passages add constraint passages_mid_len check (mid_body is null or length(mid_body) between 1 and 20000);
  end if;
end $$;

-- Bản em đọc hợp lệ với bài: bài không có bản đó → 'full'. Bản TS: cleanVersion.
create or replace function v2._passage_version(p v2.passages, v text) returns text
language sql immutable set search_path = v2, public as $$
  select case
    when v = 'simple' and nullif(btrim(coalesce(p.simple_body, '')), '') is not null then 'simple'
    when v = 'mid' and nullif(btrim(coalesce(p.mid_body, '')), '') is not null then 'mid'
    else 'full' end
$$;
create or replace function v2._passage_version_body(p v2.passages, v text) returns text
language sql immutable set search_path = v2, public as $$
  select case v2._passage_version(p, v) when 'simple' then p.simple_body when 'mid' then p.mid_body else p.body end
$$;

-- Ảnh minh hoạ hợp lệ: anh/<uuid>/<tệp ảnh> · https://… (≤ 2000 kí tự, không khoảng trắng) · emoji:… (≤ 40 kí tự).
create or replace function v2._passage_image_ok(v text) returns boolean
language sql immutable set search_path = v2, public as $$
  select v is null
      or v ~ '^anh/[0-9a-f-]{36}/[A-Za-z0-9_-]{1,100}\.(jpg|jpeg|png|webp)$'
      or (v ~ '^https://[^\s<>"]+$' and length(v) <= 2000)
      or (v like 'emoji:%' and length(v) between 7 and 40)
$$;

create or replace function v2._passage_json(p v2.passages, p_full boolean) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', p.id, 'title', p.title, 'author', p.author, 'genre', p.genre, 'body', p.body, 'image', p.image,
    'glossary', case when jsonb_array_length(p.glossary) > 0 then p.glossary end,
    'background', p.background,
    'warmup', case when p.warmup then true end,
    'simpleBody', p.simple_body,
    'midBody', p.mid_body,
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

-- ---------- 2. Lưu bài đọc (thêm bản vừa, kiểm tra ảnh; còn lại như SQL 35) ----------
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
  v_mid text := nullif(btrim(replace(coalesce(p ->> 'midBody', ''), E'\r', '')), '');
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
  if not v2._passage_image_ok(v_image) then
    raise exception 'Ảnh minh hoạ không hợp lệ (tải ảnh lên, hoặc dán link https://…).' using errcode = '22023';
  end if;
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
  v_nb := v2._passage_block_count(v_body, v_genre);
  select coalesce(jsonb_object_agg(e.key, e.c), '{}'::jsonb) into v_ev
  from (select x.key, v2._evidence_clean(x.value, v_nb) as c
        from jsonb_each(case when jsonb_typeof(p -> 'evidence') = 'object' then p -> 'evidence' else '{}'::jsonb end) x
        where x.key = any (v_items)) e
  where e.c is not null;
  if v_simple is not null and length(v_simple) > 20000 then raise exception 'Bản dễ tối đa 20.000 kí tự.' using errcode = '22023'; end if;
  if v_mid is not null and length(v_mid) > 20000 then raise exception 'Bản vừa tối đa 20.000 kí tự.' using errcode = '22023'; end if;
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
      simple_body = v_simple, mid_body = v_mid, guide = v_guide, organizer = v_org, fluency = v_flu, model_audio = v_audio, updated_at = now()
    where id = v_id returning * into v_row;
  else
    insert into v2.passages (title, author, genre, body, image, glossary, subject, grade, topics, item_ids, note, background, warmup, evidence,
                             simple_body, mid_body, guide, organizer, fluency, model_audio, created_by)
    values (v_title, v_author, v_genre, v_body, v_image, v_gloss, v_subject, v_grade, v_topics, v_items, v_note, v_bg, v_warm, v_ev,
            v_simple, v_mid, v_guide, v_org, v_flu, v_audio, auth.uid())
    returning * into v_row;
  end if;
  return v2._passage_json(v_row, true);
end $$;

-- ---------- 3. Kho doc-to: thêm ảnh minh hoạ ----------
--   mau/<id thầy cô>/<tệp âm thanh>   giọng đọc mẫu (như SQL 35)
--   hs/<id học sinh>/<tệp âm thanh>   bản ghi của em (như SQL 35)
--   anh/<id thầy cô>/<tệp ảnh>        ảnh minh hoạ bài đọc: thầy/cô tải lên / xoá của mình; ai đăng nhập cũng xem được
update storage.buckets
set allowed_mime_types = array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/x-m4a', 'audio/m4a', 'audio/wav', 'audio/x-wav',
                               'image/jpeg', 'image/png', 'image/webp']
where id = 'doc-to';

drop policy if exists doc_to_insert on storage.objects;
create policy doc_to_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'doc-to' and v2._doc_to_owner(name) = auth.uid()
  and ((split_part(name, '/', 1) = 'mau' and v2.is_staff() and name ~* '\.(webm|ogg|m4a|mp3|wav)$')
    or (split_part(name, '/', 1) = 'hs' and name ~* '\.(webm|ogg|m4a|mp3|wav)$')
    or (split_part(name, '/', 1) = 'anh' and v2.is_staff() and name ~* '\.(jpg|jpeg|png|webp)$'))
);
drop policy if exists doc_to_read on storage.objects;
create policy doc_to_read on storage.objects for select to authenticated using (
  bucket_id = 'doc-to' and (split_part(name, '/', 1) in ('mau', 'anh') or v2._doc_to_owner(name) = auth.uid()
    or v2.is_teacher_of_student(v2._doc_to_owner(name)) or v2.is_admin())
);

-- ---------- 4. Bản em đọc: 'simple' | 'mid' | 'full'; bạn nghe chấm ----------
alter table v2.fluency_reads drop constraint if exists fluency_reads_version_check;
alter table v2.fluency_reads add constraint fluency_reads_version_check check (version in ('full', 'mid', 'simple'));
alter table v2.reading_notes drop constraint if exists reading_notes_version_check;
alter table v2.reading_notes add constraint reading_notes_version_check check (version in ('full', 'mid', 'simple'));

alter table v2.fluency_reads add column if not exists peer_id uuid references v2.profiles (id) on delete set null;
alter table v2.fluency_reads add column if not exists peer_rating jsonb;
alter table v2.fluency_reads add column if not exists peer_note text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fluency_reads_peer_rating_obj') then
    alter table v2.fluency_reads add constraint fluency_reads_peer_rating_obj check (peer_rating is null or jsonb_typeof(peer_rating) = 'object');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fluency_reads_peer_note_len') then
    alter table v2.fluency_reads add constraint fluency_reads_peer_note_len check (peer_note is null or length(peer_note) <= 150);
  end if;
end $$;

-- Bạn chấm: to / dung / ngat, mỗi điều 1–3. Không chấm điều nào → null. Bản TS: cleanPeerRating.
create or replace function v2._peer_rating_clean(p jsonb) returns jsonb
language sql immutable set search_path = v2, public as $$
  select case when jsonb_typeof(p) = 'object' then nullif(v2.jsonb_compact(jsonb_build_object(
    'to', case when p ->> 'to' in ('1', '2', '3') then (p ->> 'to')::int end,
    'dung', case when p ->> 'dung' in ('1', '2', '3') then (p ->> 'dung')::int end,
    'ngat', case when p ->> 'ngat' in ('1', '2', '3') then (p ->> 'ngat')::int end)), '{}'::jsonb) end
$$;

create or replace function v2._fluency_json(r v2.fluency_reads) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', r.id, 'studentId', r.student_id, 'studentName', (select x.name from v2.profiles x where x.id = r.student_id),
    'passageId', r.passage_id, 'passageTitle', (select x.title from v2.passages x where x.id = r.passage_id),
    'grade', (select x.grade from v2.passages x where x.id = r.passage_id),
    'assignmentId', r.assignment_id, 'version', r.version, 'seconds', r.seconds, 'syllables', r.syllables,
    'rate', round(r.syllables * 60.0 / r.seconds), 'audioPath', r.audio_path, 'self', r.self_rating, 'errors', r.errors,
    'correctRate', case when r.errors is not null then round(greatest(0, r.syllables - r.errors) * 60.0 / r.seconds) end,
    'rating', case when r.rating <> '{}'::jsonb then r.rating end, 'comment', r.comment, 'gradedAt', r.graded_at,
    'peerId', case when r.peer_rating is not null then r.peer_id end,
    'peerName', case when r.peer_rating is not null then (select x.name from v2.profiles x where x.id = r.peer_id) end,
    'peerRating', r.peer_rating, 'peerNote', case when r.peer_rating is not null then r.peer_note end,
    'createdAt', r.created_at))
$$;

-- ---------- 5. Nhóm đọc trong cách đọc của bài giao (cfg.partners) ----------
-- Mỗi nhóm 2–4 em của bài giao, mỗi em một nhóm (nhóm trước giữ em), tối đa 30 nhóm. Bản TS: cleanPartners.
create or replace function v2._reading_partners_clean(p jsonb, a v2.assignments) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_ids text[];
  g jsonb;
  s text;
begin
  if jsonb_typeof(p) is distinct from 'array' then return v; end if;
  for g in select e.value from jsonb_array_elements(p) e loop
    exit when jsonb_array_length(v) >= 30;
    continue when jsonb_typeof(g) is distinct from 'array';
    v_ids := '{}';
    for s in select case when jsonb_typeof(e.value) = 'string' then e.value #>> '{}' end from jsonb_array_elements(g) e loop
      continue when s is null or cardinality(v_ids) >= 4;
      if v2.try_uuid(s) is not null and not (s = any (v_seen)) and not (s = any (v_ids)) and v2._qpack_applies(a, s::uuid) then
        v_ids := v_ids || s;
      end if;
    end loop;
    continue when cardinality(v_ids) < 2;
    v_seen := v_seen || v_ids;
    v := v || jsonb_build_array(to_jsonb(v_ids));
  end loop;
  return v;
end $$;

-- Các bạn cùng nhóm đọc của em trong bài giao (đọc từ cách đọc đã lưu — đã làm sạch khi lưu).
create or replace function v2._reading_partners_of(p_assignment text, p_user uuid) returns uuid[]
language sql stable security definer set search_path = v2, public as $$
  select coalesce((
    select array_agg(x::uuid order by o)
    from v2.assignment_reading r,
         lateral (select g from jsonb_array_elements(case when jsonb_typeof(r.cfg -> 'partners') = 'array' then r.cfg -> 'partners' else '[]'::jsonb end) e(g)
                  where jsonb_typeof(e.g) = 'array' and e.g ? p_user::text limit 1) grp,
         lateral jsonb_array_elements_text(grp.g) with ordinality t(x, o)
    where r.assignment_id = p_assignment and x <> p_user::text and v2.try_uuid(x) is not null), '{}')
$$;

create or replace function v2._reading_plan_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = v2, public as $$
declare
  v jsonb := '{"warmup":true,"predict":true,"stops":true,"organizer":true,"ownQuestion":true,"paged":false,"simple":"offer","listen":"offer","easy":false,"hints":true,"fluency":true}'::jsonb;
  k text;
begin
  if jsonb_typeof(p) is distinct from 'object' then return v; end if;
  foreach k in array array['warmup', 'predict', 'stops', 'organizer', 'ownQuestion', 'paged', 'easy', 'hints', 'fluency'] loop
    if jsonb_typeof(p -> k) = 'boolean' then v := jsonb_set(v, array[k], p -> k); end if;
  end loop;
  if p ->> 'simple' in ('off', 'offer', 'first', 'mid') then v := jsonb_set(v, '{simple}', to_jsonb(p ->> 'simple')); end if;
  if p ->> 'listen' in ('off', 'offer', 'auto') then v := jsonb_set(v, '{listen}', to_jsonb(p ->> 'listen')); end if;
  return v;
end $$;

-- Như SQL 36 + nhóm đọc (chỉ ghi khi có ít nhất một nhóm — cách đọc mặc định vẫn là {"all":theo-bai,"keepProfile":true,"groups":[]}).
create or replace function v2._reading_cfg_clean(p jsonb, a v2.assignments) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_groups jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  v_ids text[];
  v_choice jsonb;
  v_name text;
  v_partners jsonb;
  g jsonb;
  i int;
  s text;
begin
  if jsonb_typeof(p) is distinct from 'object' then p := '{}'::jsonb; end if;
  if jsonb_typeof(p -> 'groups') = 'array' then
    for g, i in select e.value, e.o from jsonb_array_elements(p -> 'groups') with ordinality e(value, o) loop
      exit when jsonb_array_length(v_groups) >= 8;
      continue when jsonb_typeof(g) is distinct from 'object';
      v_choice := v2._reading_choice_clean(g -> 'choice');
      continue when v_choice is null;
      v_ids := '{}';
      if jsonb_typeof(g -> 'studentIds') = 'array' then
        for s in select jsonb_array_elements_text(g -> 'studentIds') loop
          if v2.try_uuid(s) is not null and not (s = any (v_seen)) and not (s = any (v_ids)) and v2._qpack_applies(a, s::uuid) then
            v_ids := v_ids || s;
          end if;
        end loop;
      end if;
      continue when cardinality(v_ids) = 0;
      v_seen := v_seen || v_ids;
      v_name := left(btrim(regexp_replace(coalesce(g ->> 'name', ''), '\s+', ' ', 'g')), 40);
      v_groups := v_groups || jsonb_build_object(
        'id', coalesce(nullif(left(coalesce(g ->> 'id', ''), 40), ''), 'g' || i),
        'name', coalesce(nullif(v_name, ''), 'Nhóm ' || i),
        'studentIds', to_jsonb(v_ids),
        'choice', v_choice);
    end loop;
  end if;
  v_partners := v2._reading_partners_clean(p -> 'partners', a);
  return jsonb_build_object(
    'all', coalesce(v2._reading_choice_clean(p -> 'all'), '{"mode":"theo-bai"}'::jsonb),
    'keepProfile', coalesce(p -> 'keepProfile', 'true'::jsonb) <> 'false'::jsonb,
    'groups', v_groups)
    || case when jsonb_array_length(v_partners) > 0 then jsonb_build_object('partners', v_partners) else '{}'::jsonb end;
end $$;

-- Như SQL 36 + các bạn cùng nhóm đọc (id). (= TS resolveReading)
create or replace function v2._reading_resolve(p_assignment text, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_cfg jsonb := coalesce((select r.cfg from v2.assignment_reading r where r.assignment_id = p_assignment), '{}'::jsonb);
  v_prof jsonb := v2._reading_choice_clean((select pr.settings -> 'readingMode' from v2.profiles pr where pr.id = p_user));
  v_mates uuid[] := v2._reading_partners_of(p_assignment, p_user);
  v_extra jsonb := case when cardinality(v_mates) > 0 then jsonb_build_object('partners', to_jsonb(v_mates)) else '{}'::jsonb end;
  g jsonb;
begin
  if jsonb_typeof(v_cfg -> 'groups') = 'array' then
    for g in select e.value from jsonb_array_elements(v_cfg -> 'groups') e loop
      if (g -> 'studentIds') ? p_user::text then
        return jsonb_build_object('choice', coalesce(v2._reading_choice_clean(g -> 'choice'), '{"mode":"theo-bai"}'::jsonb), 'source', 'nhom', 'group', g ->> 'name') || v_extra;
      end if;
    end loop;
  end if;
  if coalesce(v_cfg -> 'keepProfile', 'true'::jsonb) <> 'false'::jsonb and v_prof is not null and v_prof ->> 'mode' <> 'theo-bai' then
    return jsonb_build_object('choice', v_prof, 'source', 'ho-so') || v_extra;
  end if;
  return jsonb_build_object('choice', coalesce(v2._reading_choice_clean(v_cfg -> 'all'), '{"mode":"theo-bai"}'::jsonb), 'source', 'ca-lop') || v_extra;
end $$;

-- Em: cách đọc của em (không có tên nhóm riêng) + tên các bạn cùng nhóm đọc.
create or replace function v2.reading_plan_mine(p_assignment text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments; v jsonb;
begin
  perform v2._require_user();
  select * into a from v2.assignments where id = p_assignment;
  if a.id is null or not v2.can_see_assignment(a.class_id, a.student_ids, a.created_by) then
    raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
  end if;
  v := v2._reading_resolve(a.id, auth.uid()) - 'group';
  if v ? 'partners' then
    v := jsonb_set(v, '{partners}', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.x, 'name', coalesce((select pr.name from v2.profiles pr where pr.id = t.x::uuid), 'Bạn')) order by t.o)
      from jsonb_array_elements_text(v -> 'partners') with ordinality t(x, o)), '[]'::jsonb));
  end if;
  return v;
end $$;

-- ---------- 6. Lưu lần đọc to (bản vừa + bạn nghe chấm; còn lại như SQL 35) ----------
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
  v_peer uuid;
  v_peer_rating jsonb;
  v_peer_note text;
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
  v_ver := v2._passage_version(v_p, p ->> 'version');
  v_sec := case when coalesce(p ->> 'seconds', '') ~ '^\d{1,4}(\.\d+)?$' then round((p ->> 'seconds')::numeric, 1) end;
  if v_sec is null or v_sec < 3 or v_sec > 900 then raise exception 'Thời gian đọc phải từ 3 giây đến 15 phút.' using errcode = '22023'; end if;
  v_syl := greatest(1, v2._syllables(v2._passage_version_body(v_p, v_ver)));
  if v_syl * 60 > 250 * v_sec then
    raise exception 'Em đọc nhanh quá — có thể em chưa đọc hết bài. Em đọc lại cả bài nhé.' using errcode = '22023';
  end if;
  if v_audio is not null and v_audio !~ ('^hs/' || v_uid::text || '/[A-Za-z0-9_.-]{1,100}$') then
    raise exception 'Bản ghi âm không hợp lệ.' using errcode = '22023';
  end if;
  -- Bạn nghe chấm: phải là bạn cùng nhóm đọc của em trong bài giao này.
  if jsonb_typeof(p -> 'peer') = 'object' then
    v_peer_rating := v2._peer_rating_clean(p -> 'peer' -> 'rating');
    if v_peer_rating is not null then
      v_peer := v2.try_uuid(p -> 'peer' ->> 'id');
      if v_peer is null or v_aid is null or not (v_peer = any (v2._reading_partners_of(v_aid, v_uid))) then
        raise exception 'Bạn này không cùng nhóm đọc với em trong bài này.' using errcode = '22023';
      end if;
      v_peer_note := nullif(v2._clean_text(p -> 'peer' ->> 'note', 150), '');
    end if;
  end if;
  if (select count(*) from v2.fluency_reads x where x.student_id = v_uid and x.passage_id = v_p.id) >= 30 then
    raise exception 'Em đã luyện đọc bài này 30 lần rồi — thật chăm chỉ! Em luyện bài khác nhé.' using errcode = '22023';
  end if;
  insert into v2.fluency_reads (student_id, passage_id, assignment_id, version, seconds, syllables, audio_path, self_rating, peer_id, peer_rating, peer_note)
  values (v_uid, v_p.id, v_aid, v_ver, v_sec, v_syl, v_audio, v_self, v_peer, v_peer_rating, v_peer_note)
  returning * into r;
  return v2._fluency_json(r);
end $$;

-- ---------- 7. Ghi chép đọc: ghi bản vừa (còn lại như SQL 35) ----------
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
  v_ver := v2._passage_version(v_p, p ->> 'version');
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

-- ---------- 8. Quyền ----------
revoke execute on function v2._passage_version(v2.passages, text), v2._passage_version_body(v2.passages, text), v2._passage_image_ok(text),
  v2._peer_rating_clean(jsonb), v2._reading_partners_clean(jsonb, v2.assignments), v2._reading_partners_of(text, uuid),
  v2._reading_plan_clean(jsonb), v2._reading_cfg_clean(jsonb, v2.assignments), v2._reading_resolve(text, uuid),
  v2._passage_json(v2.passages, boolean), v2._fluency_json(v2.fluency_reads) from public, anon, authenticated;
revoke execute on function v2.passage_save(jsonb), v2.fluency_save(jsonb), v2.reading_note_save(jsonb), v2.reading_plan_mine(text) from public, anon;
grant execute on function v2.passage_save(jsonb), v2.fluency_save(jsonb), v2.reading_note_save(jsonb), v2.reading_plan_mine(text) to authenticated;
