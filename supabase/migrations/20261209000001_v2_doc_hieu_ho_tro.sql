-- =============================================================================
-- OPEN-EDU · SQL 34 · Đọc hiểu — hỗ trợ đọc (docs/DOC_HIEU.md › Hỗ trợ đọc)
--   • v2.passages: thêm "Em cần biết" (background), khởi động từ ngữ (warmup), bằng chứng của từng câu (evidence:
--     { "<id câu>": { "blocks": [số đoạn / khổ], "quote": "câu trích" } }).
--   • HS đang làm bài chỉ nhận số đoạn của bằng chứng (passages_for_items); câu trích chỉ có trong kết quả khi em được xem đáp án.
--   • qpack_report: thêm bestItems (kết quả từng câu ở lần làm tốt nhất của mỗi em) — báo cáo theo kĩ năng đọc.
--   • student_results: thêm skills — kĩ năng đọc (câu gắn tag kn:tim | kn:suy | kn:tong | kn:danh).
--   • "Hỗ trợ nghe" / "Dễ đọc" của từng em lưu trong profiles.settings (đã có sẵn, không cần SQL).
-- Chạy sau SQL 33. Chạy lại nhiều lần được.
-- =============================================================================

-- ---------- 1. Cột mới của bài đọc ----------
alter table v2.passages add column if not exists background text;
alter table v2.passages add column if not exists warmup boolean not null default false;
alter table v2.passages add column if not exists evidence jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'passages_background_len') then
    alter table v2.passages add constraint passages_background_len check (background is null or length(background) <= 600);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'passages_evidence_obj') then
    alter table v2.passages add constraint passages_evidence_obj check (jsonb_typeof(evidence) = 'object');
  end if;
end $$;

-- Số đoạn (văn xuôi, văn bản thông tin: mỗi dòng không rỗng) / số khổ (thơ: các khổ cách nhau dòng trống). Bản TS: passageBlocks.
create or replace function v2._passage_block_count(p_body text, p_genre text) returns int
language sql immutable set search_path = v2, public as $$
  select case when p_genre = 'tho'
    then (select count(*)::int from regexp_split_to_table(replace(coalesce(p_body, ''), E'\r', ''), E'\n\\s*\n') c where btrim(c, E' \t\n') <> '')
    else (select count(*)::int from regexp_split_to_table(replace(coalesce(p_body, ''), E'\r', ''), E'\n') l where btrim(l, E' \t') <> '') end
$$;

-- Bằng chứng một câu: đoạn 1..n (bỏ trùng, tăng dần, tối đa 5) + câu trích ≤ 300 kí tự. Rỗng cả hai → null. Bản TS: cleanEvidence.
create or replace function v2._evidence_clean(v jsonb, n int) returns jsonb
language sql immutable set search_path = v2, public as $$
  with b as (
    select coalesce((array_agg(u.x order by u.x))[1:5], '{}'::int[]) as blocks from (
      select distinct btrim(t)::int as x
      from jsonb_array_elements_text(case when jsonb_typeof(v -> 'blocks') = 'array' then v -> 'blocks' else '[]'::jsonb end) t
      where t ~ '^\s*\d{1,3}\s*$' and btrim(t)::int between 1 and greatest(coalesce(n, 0), 0)
    ) u
  ), q as (
    select left(btrim(regexp_replace(coalesce(case when jsonb_typeof(v) = 'object' then v ->> 'quote' end, ''), '\s+', ' ', 'g')), 300) as quote
  )
  select case when cardinality(b.blocks) = 0 and q.quote = '' then null
              else jsonb_build_object('blocks', to_jsonb(b.blocks))
                   || case when q.quote <> '' then jsonb_build_object('quote', q.quote) else '{}'::jsonb end end
  from b, q
$$;

-- p_full (thầy/cô): đủ bằng chứng kèm câu trích. HS (đang làm bài): chỉ số đoạn — câu trích lộ câu trả lời.
create or replace function v2._passage_json(p v2.passages, p_full boolean) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', p.id, 'title', p.title, 'author', p.author, 'genre', p.genre, 'body', p.body, 'image', p.image,
    'glossary', case when jsonb_array_length(p.glossary) > 0 then p.glossary end,
    'background', p.background,
    'warmup', case when p.warmup then true end,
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

-- ---------- 2. Lưu bài đọc (thêm Em cần biết, khởi động, bằng chứng; còn lại như SQL 29) ----------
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
      background = v_bg, warmup = v_warm, evidence = v_ev, updated_at = now()
    where id = v_id returning * into v_row;
  else
    insert into v2.passages (title, author, genre, body, image, glossary, subject, grade, topics, item_ids, note, background, warmup, evidence, created_by)
    values (v_title, v_author, v_genre, v_body, v_image, v_gloss, v_subject, v_grade, v_topics, v_items, v_note, v_bg, v_warm, v_ev, auth.uid())
    returning * into v_row;
  end if;
  return v2._passage_json(v_row, true);
end $$;

-- ---------- 3. Gói câu hỏi ----------
-- Kết quả một lần đã nộp (thêm "evidence" khi được xem đáp án; còn lại như SQL 33).
create or replace function v2._qpack_result_json(t v2.qpack_attempts, p_staff boolean) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  a v2.assignments;
  s jsonb;
  v_used int;
  v_reveal boolean;
begin
  select * into a from v2.assignments where id = t.assignment_id;
  s := v2._qpack_norm_settings(coalesce(a.settings, '{}'::jsonb));
  select count(*) into v_used from v2.qpack_attempts x where x.assignment_id = t.assignment_id and x.student_id = t.student_id and x.status = 'submitted';
  v_reveal := coalesce(p_staff, false) or v2._qpack_can_reveal(s, v_used, v2._qpack_extra(t.assignment_id, t.student_id), a.due_at is not null and a.due_at < now());
  return v2.jsonb_compact(jsonb_build_object(
    'attemptId', t.id, 'assignmentId', t.assignment_id, 'title', a.title, 'attemptNo', t.attempt_no, 'score', coalesce(t.score, 0),
    'correct', coalesce(t.correct, 0), 'wrong', coalesce(t.wrong, 0), 'skipped', coalesce(t.skipped, 0), 'durationMs', coalesce(t.duration_ms, 0),
    'pending', nullif(v2._qpack_pending(t.results), 0),
    'submittedAt', t.submitted_at, 'items', coalesce(t.results, '[]'::jsonb),
    'responses', coalesce((select jsonb_object_agg(x.item_id, x.response) from v2.qpack_answers x where x.attempt_id = t.id), '{}'::jsonb),
    'keys', case when v_reveal then coalesce((select jsonb_object_agg(k.item_id, k.key) from v2.item_keys k where k.item_id = any (t.item_ids)), '{}'::jsonb) end,
    'explanations', case when v_reveal then coalesce((select jsonb_object_agg(i.id, i.explanation) from v2.items i
                                                      where i.id = any (t.item_ids) and coalesce(i.explanation, '') <> ''), '{}'::jsonb) end,
    -- bằng chứng trong bài đọc (đoạn + câu trích) — chỉ khi được xem đáp án
    'evidence', case when v_reveal then (select jsonb_object_agg(e.key, e.value) from v2.passages ps, jsonb_each(ps.evidence) e
                                         where ps.item_ids && t.item_ids and e.key = any (t.item_ids)) end,
    'canReveal', v_reveal,
    'best', coalesce((select max(x.score) from v2.qpack_attempts x where x.assignment_id = t.assignment_id and x.student_id = t.student_id and x.status = 'submitted'), 0)));
end $$;

-- Báo cáo bài giao (thêm "bestItems" cho từng em; còn lại như SQL 33).
create or replace function v2.qpack_report(p_assignment text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments; p v2.qpacks; s jsonb;
begin
  perform v2._qpack_require_staff();
  select * into a from v2.assignments where id = p_assignment and target_type = 'qpack';
  if a.id is null or not v2._qpack_can_see(a) then raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002'; end if;
  select * into p from v2.qpacks where id = v2.try_uuid(a.target_id);
  s := v2._qpack_norm_settings(coalesce(a.settings, '{}'::jsonb));
  return jsonb_build_object(
    'assignmentId', a.id, 'title', a.title, 'settings', s, 'dueAt', a.due_at,
    'pack', jsonb_build_object('id', p.id, 'title', p.title, 'subject', p.subject, 'grade', p.grade, 'topics', to_jsonb(coalesce(p.topics, '{}')),
                               'itemIds', to_jsonb(coalesce(p.item_ids, '{}'))),
    'students', coalesce((
      with kids as (
        select x.id, x.name from v2.profiles x
        where case when cardinality(a.student_ids) > 0 then x.id::text = any (a.student_ids)
                   else x.id in (select s.id from v2._class_student_ids(a.class_id) s(id)) end
      )
      select jsonb_agg(v2.jsonb_compact(jsonb_build_object(
        'studentId', k.id, 'name', k.name, 'attempts', st.n, 'extra', v2._qpack_extra(a.id, k.id),
        'best', st.best, 'last', st.last, 'lastAt', st.last_at, 'inProgress', st.ip, 'pending', nullif(st.pending, 0), 'bestItems', bi.items))
        || jsonb_build_object('attemptsLeft', to_jsonb(case when v2._qpack_allowed(s, v2._qpack_extra(a.id, k.id)) is null then null
                                                             else greatest(0, v2._qpack_allowed(s, v2._qpack_extra(a.id, k.id)) - st.n) end))
        order by k.name)
      from kids k
      cross join lateral (
        select count(*) filter (where t.status = 'submitted') as n,
               max(t.score) filter (where t.status = 'submitted') as best,
               (array_agg(t.score order by t.submitted_at desc) filter (where t.status = 'submitted'))[1] as last,
               max(t.submitted_at) filter (where t.status = 'submitted') as last_at,
               bool_or(t.status = 'in-progress') as ip,
               coalesce(sum(v2._qpack_pending(t.results)) filter (where t.status = 'submitted'), 0)::int as pending
        from v2.qpack_attempts t where t.assignment_id = a.id and t.student_id = k.id
      ) st
      -- kết quả từng câu ở lần làm tốt nhất (0..1; bỏ câu chờ chấm) — báo cáo theo kĩ năng đọc
      left join lateral (
        select (select jsonb_object_agg(r ->> 'itemId', coalesce((r ->> 'fraction')::float8, case when coalesce((r ->> 'correct')::boolean, false) then 1 else 0 end))
                from jsonb_array_elements(coalesce(b.results, '[]'::jsonb)) r
                where not coalesce((r ->> 'pending')::boolean, false) and r ? 'itemId') as items
        from v2.qpack_attempts b where b.assignment_id = a.id and b.student_id = k.id and b.status = 'submitted'
        order by b.score desc nulls last, b.attempt_no limit 1
      ) bi on true), '[]'::jsonb),
    'itemStats', coalesce((
      with best as (
        select distinct on (t.student_id) t.results from v2.qpack_attempts t
        where t.assignment_id = a.id and t.status = 'submitted' order by t.student_id, t.score desc nulls last, t.attempt_no
      ), parts as (
        -- câu em bỏ trống nhưng thầy/cô chấm tay vẫn tính là đã làm (tỉ lệ đúng không vượt 100%)
        select r ->> 'itemId' as item_id, r ->> 'type' as type,
               coalesce((r ->> 'answered')::boolean, false) or coalesce((r ->> 'manual')::boolean, false) as answered,
               coalesce((r ->> 'correct')::boolean, false) as correct
        from best, jsonb_array_elements(coalesce(best.results, '[]'::jsonb)) r
      )
      select jsonb_agg(jsonb_build_object('itemId', u.iid, 'type', coalesce((select i.type from v2.items i where i.id = u.iid), 'MCQ'),
               'done', (select count(*) from parts x where x.item_id = u.iid and x.answered),
               'correct', (select count(*) from parts x where x.item_id = u.iid and x.correct)) order by u.o)
      from unnest(coalesce(p.item_ids, '{}')) with ordinality as u(iid, o)), '[]'::jsonb));
end $$;

-- ---------- 4. Hồ sơ học sinh › Bài làm & kết quả (thêm "skills" — kĩ năng đọc; còn lại như SQL 33) ----------
create or replace function v2.student_results(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not (v2.is_admin() or (v2.is_staff() and v2.can_view_user(p_student))) then
    raise exception 'Không có quyền xem hồ sơ học sinh này.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'packs', coalesce((
      select jsonb_agg(x.j order by x.at desc) from (
        select v2.jsonb_compact(jsonb_build_object(
                 'assignmentId', a.id, 'title', coalesce(nullif(a.title, ''), p.title), 'subject', p.subject,
                 'reading', case when exists (select 1 from v2.passages ps where ps.item_ids && p.item_ids) then true end,
                 'questions', cardinality(p.item_ids), 'openAt', a.open_at, 'dueAt', a.due_at,
                 'attempts', st.n, 'best', st.best, 'last', st.last, 'lastAt', st.last_at,
                 'pending', nullif(st.pending, 0), 'inProgress', case when st.ip then true end)) as j,
               coalesce(st.last_at, a.open_at) as at
        from v2.assignments a
        join v2.qpacks p on p.id = v2.try_uuid(a.target_id)
        cross join lateral (
          select count(*) filter (where t.status = 'submitted') as n,
                 max(t.score) filter (where t.status = 'submitted') as best,
                 (array_agg(t.score order by t.submitted_at desc) filter (where t.status = 'submitted'))[1] as last,
                 max(t.submitted_at) filter (where t.status = 'submitted') as last_at,
                 coalesce(bool_or(t.status = 'in-progress'), false) as ip,
                 coalesce(sum(v2._qpack_pending(t.results)) filter (where t.status = 'submitted'), 0)::int as pending
          from v2.qpack_attempts t where t.assignment_id = a.id and t.student_id = p_student
        ) st
        where a.target_type = 'qpack' and v2._qpack_applies(a, p_student)
        order by coalesce(st.last_at, a.open_at) desc
        limit 60
      ) x), '[]'::jsonb),
    'exams', coalesce((
      select jsonb_agg(x.j order by x.at desc) from (
        select v2.jsonb_compact(jsonb_build_object(
                 'examId', e.id, 'title', e.title, 'subject', e.subject, 'termId', e.term_id,
                 'status', case when t.id is null then 'chua-lam' when t.status = 'submitted' then 'da-nop' else 'dang-lam' end,
                 'attemptNo', t.attempt_no, 'score', t.score, 'maxScore', t.max_score, 'score10', t.score10,
                 'essayPending', case when coalesce(t.essay_pending, false) then true end,
                 'submittedAt', t.submitted_at, 'openAt', e.open_at, 'closeAt', e.close_at)) as j,
               coalesce(t.submitted_at, t.started_at, e.open_at) as at
        from v2.exams e
        left join lateral (
          select * from v2.exam_attempts x where x.exam_id = e.id and x.student_id = p_student order by x.attempt_no desc limit 1
        ) t on true
        where t.id is not null or v2._exam_applies(e, p_student)
        order by coalesce(t.submitted_at, t.started_at, e.open_at) desc
        limit 40
      ) x), '[]'::jsonb),
    'onthi', coalesce((
      select jsonb_agg(x.j order by x.at desc) from (
        select v2.jsonb_compact(jsonb_build_object(
                 'setId', s.id, 'title', s.title, 'style', s.style, 'attempts', st.n, 'best', coalesce(st.best, 0),
                 'maxScore', coalesce(st.max_score, s.points), 'lastAt', st.last_at, 'assignmentId', st.asg)) as j,
               st.last_at as at
        from v2.onthi_sets s
        cross join lateral (
          select count(*) as n, max(t.score) as best, max(t.max_score) as max_score, max(t.submitted_at) as last_at,
                 (array_agg(t.assignment_id order by t.submitted_at desc) filter (where t.assignment_id is not null))[1] as asg
          from v2.onthi_attempts t where t.set_id = s.id and t.student_id = p_student and t.status = 'submitted'
        ) st
        where st.n > 0
        order by st.last_at desc
        limit 40
      ) x), '[]'::jsonb),
    -- kĩ năng đọc: câu gắn tag kn:… ở lần làm tốt nhất của mỗi bài giao gói câu hỏi (bỏ câu chờ chấm)
    'skills', coalesce((
      with best as (
        select distinct on (t.assignment_id) t.results from v2.qpack_attempts t
        where t.student_id = p_student and t.status = 'submitted'
        order by t.assignment_id, t.score desc nulls last, t.attempt_no
      ), parts as (
        select r ->> 'itemId' as item_id,
               coalesce((r ->> 'fraction')::numeric, case when coalesce((r ->> 'correct')::boolean, false) then 1 else 0 end) as f
        from best, jsonb_array_elements(coalesce(best.results, '[]'::jsonb)) r
        where not coalesce((r ->> 'pending')::boolean, false)
      ), tagged as (
        select substr(tg, 4) as skill, greatest(0, least(1, parts.f)) as f
        from parts join v2.items i on i.id = parts.item_id cross join lateral unnest(i.tags) tg
        where tg in ('kn:tim', 'kn:suy', 'kn:tong', 'kn:danh')
      )
      select jsonb_agg(jsonb_build_object('skill', g.skill, 'total', g.n, 'score', round(g.s, 2)::float8)
                       order by array_position(array['tim', 'suy', 'tong', 'danh'], g.skill))
      from (select skill, count(*)::int as n, sum(f) as s from tagged group by skill) g), '[]'::jsonb));
end $$;

-- ---------- 5. Quyền ----------
revoke execute on function v2._passage_block_count(text, text), v2._evidence_clean(jsonb, int) from public, anon, authenticated;
revoke execute on function v2._passage_json(v2.passages, boolean) from public, anon, authenticated;
revoke execute on function v2._qpack_result_json(v2.qpack_attempts, boolean) from public, anon, authenticated;
revoke execute on function v2.passage_save(jsonb), v2.qpack_report(text), v2.student_results(uuid) from public, anon;
grant execute on function v2.passage_save(jsonb), v2.qpack_report(text), v2.student_results(uuid) to authenticated;
