-- =============================================================================
-- OPEN-EDU · SQL 33 · Câu viết thầy/cô chấm + chấm tay gói câu hỏi + kết quả ở Hồ sơ học sinh
--   (docs/DOC_HIEU.md, docs/GOI_CAU_HOI.md, docs/STUDENT_PROFILE_API.md)
--   • Dạng câu mới OPEN_RESPONSE ("Trả lời viết — thầy/cô chấm"): thêm vào ràng buộc v2.items.type và hàm v2._upsert_item.
--   • Gói câu hỏi / Đọc hiểu: câu viết có tính điểm, nộp xong là "chờ chấm" (Edge Function grade ghi cờ pending vào results).
--       v2.qpack_grade_items(attempt, grades) — thầy/cô chấm câu viết, hoặc sửa kết quả máy chấm (tính đúng / tính sai / ¼ ½ ¾),
--       có nhận xét từng câu; máy tính lại điểm thang 10, số câu đúng / sai / bỏ trống / chờ chấm (v2._qpack_rescore — bản TS:
--       applyItemGrades ở packages/data/src/qpack/scoring.ts).
--       Lần làm, kết quả, báo cáo bài giao có thêm "pending" (số câu chờ chấm).
--   • v2.student_results(student) — Hồ sơ học sinh › Bài làm & kết quả: gói câu hỏi / đọc hiểu, đề kiểm tra, ôn thi.
-- Chạy lại nhiều lần được.
-- =============================================================================

-- ---------- 1. Dạng câu OPEN_RESPONSE ----------
do $$
declare
  r record;
  v_list constant text := $l$('MCQ', 'MCQ_MULTIPLE', 'MATCHING', 'ORDERING', 'DRAG_DROP', 'SHORT_ANSWER', 'SENTENCE_SCRAMBLE', 'WORD_CLASSIFY', 'FILL_IN_PASSAGE', 'INLINE_DROPDOWN', 'LISTEN_CHOOSE', 'HOTSPOT', 'DRAW', 'RECORD_READ', 'MATH_MANIPULATIVE', 'POLL', 'TRUE_FALSE_MULTI', 'OPEN_RESPONSE')$l$;
begin
  for r in
    select c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.conrelid = 'v2.items'::regclass and c.contype = 'c'
      and pg_get_constraintdef(c.oid) like '%MATH_MANIPULATIVE%'
  loop
    if r.def not like '%OPEN_RESPONSE%' then
      execute format('alter table v2.items drop constraint %I', r.conname);
      execute format('alter table v2.items add constraint %I check (type in %s)', r.conname, v_list);
    end if;
  end loop;
end $$;

do $$
declare
  f constant text := 'v2._upsert_item(jsonb,uuid,uuid,boolean)';
  def text;
  v_old constant text := $o$'POLL', 'TRUE_FALSE_MULTI'])$o$;
  v_new constant text := $n$'POLL', 'TRUE_FALSE_MULTI', 'OPEN_RESPONSE'])$n$;
begin
  if to_regprocedure(f) is null then return; end if;
  def := pg_get_functiondef(to_regprocedure(f));
  if position(v_new in def) = 0 and position(v_old in def) > 0 then
    execute replace(def, v_old, v_new);
  end if;
end $$;

-- ---------- 2. Gói câu hỏi: chấm tay ----------
-- Số câu chờ chấm trong kết quả một lần làm.
create or replace function v2._qpack_pending(p_results jsonb) returns int
language sql immutable set search_path = v2, public as $$
  select count(*)::int from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) r
  where coalesce((r ->> 'pending')::boolean, false)
$$;

-- Áp điểm thầy/cô chấm vào kết quả một lần làm, tính lại điểm. Bản TS: applyItemGrades (packages/data/src/qpack/scoring.ts).
--   p_grades: { "<id câu>": { "fraction": 0 | 0.25 | 0.5 | 0.75 | 1 | null, "comment": "…" } } — fraction null = về kết quả máy chấm.
-- Trả về { items, score, correct, wrong, skipped, pending }.
create or replace function v2._qpack_rescore(p_results jsonb, p_grades jsonb) returns jsonb
language plpgsql immutable set search_path = v2, public as $$
declare
  r jsonb;
  g jsonb;
  v_new jsonb;
  v_out jsonb := '[]'::jsonb;
  v_pts numeric;
  v_auto numeric;
  v_f numeric;
  v_manual_type boolean;
  v_answered boolean;
  v_cmt text;
  v_total numeric := 0;
  v_correct int := 0;
  v_wrong int := 0;
  v_skipped int := 0;
  v_pending int := 0;
begin
  for r in select x from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) x loop
    g := case when jsonb_typeof(p_grades) = 'object' then p_grades -> (r ->> 'itemId') end;
    v_pts := coalesce((r ->> 'points')::numeric, 0);
    if g is null or jsonb_typeof(g) <> 'object' or v_pts <= 0 then
      v_new := r;
    else
      v_manual_type := (r ->> 'type') = any (array['OPEN_RESPONSE']);
      v_answered := coalesce((r ->> 'answered')::boolean, false);
      v_auto := coalesce((r ->> 'autoFraction')::numeric, case when v_manual_type then 0 else coalesce((r ->> 'fraction')::numeric, 0) end);
      v_new := jsonb_build_object('itemId', r -> 'itemId', 'type', r -> 'type', 'answered', to_jsonb(v_answered), 'points', r -> 'points');
      if coalesce(jsonb_typeof(g -> 'fraction'), 'null') = 'null' then
        v_new := v_new || jsonb_build_object('fraction', v_auto::float8, 'earned', round(v_auto * v_pts, 2)::float8,
                                             'correct', not v_manual_type and v_auto >= 1);
        if v_manual_type and v_answered then v_new := v_new || '{"pending": true}'::jsonb; end if;
      else
        if jsonb_typeof(g -> 'fraction') <> 'number' then
          raise exception 'Điểm câu không hợp lệ.' using errcode = '22023';
        end if;
        v_f := greatest(0, least(1, round((g ->> 'fraction')::numeric * 4) / 4));
        v_cmt := left(btrim(coalesce(g ->> 'comment', '')), 1000);
        v_new := v_new || jsonb_build_object('fraction', v_f::float8, 'earned', round(v_f * v_pts, 2)::float8, 'correct', v_f >= 1,
                                             'manual', true, 'autoFraction', v_auto::float8);
        if v_cmt <> '' then v_new := v_new || jsonb_build_object('comment', v_cmt); end if;
      end if;
    end if;
    v_out := v_out || jsonb_build_array(v_new);
    v_total := v_total + coalesce((v_new ->> 'earned')::numeric, 0);
    if not coalesce((v_new ->> 'answered')::boolean, false) and not coalesce((v_new ->> 'manual')::boolean, false) then v_skipped := v_skipped + 1;
    elsif coalesce((v_new ->> 'pending')::boolean, false) then v_pending := v_pending + 1;
    elsif coalesce((v_new ->> 'correct')::boolean, false) then v_correct := v_correct + 1;
    else v_wrong := v_wrong + 1;
    end if;
  end loop;
  return jsonb_build_object('items', v_out, 'score', round(greatest(0, least(10, v_total)), 1)::float8,
                            'correct', v_correct, 'wrong', v_wrong, 'skipped', v_skipped, 'pending', v_pending);
end $$;

-- Một dòng lần làm (thêm "pending").
create or replace function v2._qpack_row_json(t v2.qpack_attempts) returns jsonb
language sql stable set search_path = v2, public as $$
  select jsonb_build_object('attemptId', t.id, 'attemptNo', t.attempt_no, 'score', coalesce(t.score, 0), 'correct', coalesce(t.correct, 0),
    'wrong', coalesce(t.wrong, 0), 'skipped', coalesce(t.skipped, 0), 'durationMs', coalesce(t.duration_ms, 0), 'submittedAt', t.submitted_at)
    || case when v2._qpack_pending(t.results) > 0 then jsonb_build_object('pending', v2._qpack_pending(t.results)) else '{}'::jsonb end
$$;

-- Kết quả một lần đã nộp (thêm "pending"; còn lại như SQL 28).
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
    'canReveal', v_reveal,
    'best', coalesce((select max(x.score) from v2.qpack_attempts x where x.assignment_id = t.assignment_id and x.student_id = t.student_id and x.status = 'submitted'), 0)));
end $$;

-- Báo cáo bài giao (thêm "pending" cho từng em; còn lại như SQL 28).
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
        'best', st.best, 'last', st.last, 'lastAt', st.last_at, 'inProgress', st.ip, 'pending', nullif(st.pending, 0)))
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
      ) st), '[]'::jsonb),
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

-- Thầy/cô chấm câu viết / sửa kết quả máy chấm của một lần đã nộp. Trả về kết quả như qpack_result (bản thầy/cô).
create or replace function v2.qpack_grade_items(p_attempt uuid, p_grades jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  t v2.qpack_attempts;
  a v2.assignments;
  k text;
  v jsonb;
  r jsonb;
begin
  perform v2._qpack_require_staff();
  if jsonb_typeof(p_grades) is distinct from 'object' then raise exception 'Điểm chấm không hợp lệ.' using errcode = '22023'; end if;
  if pg_column_size(p_grades) > 200000 then raise exception 'Nhận xét quá dài.' using errcode = '22023'; end if;
  select * into t from v2.qpack_attempts where id = p_attempt for update;
  if t.id is null then raise exception 'Không tìm thấy bài làm.' using errcode = 'P0002'; end if;
  select * into a from v2.assignments where id = t.assignment_id;
  if a.id is null or not v2._qpack_can_see(a) then raise exception 'Không tìm thấy bài làm.' using errcode = 'P0002'; end if;
  if t.status <> 'submitted' then raise exception 'Bài này chưa nộp.' using errcode = 'P0001'; end if;
  for k, v in select e.key, e.value from jsonb_each(p_grades) e loop
    if not (k = any (t.item_ids)) then raise exception 'Có câu không thuộc bài làm này.' using errcode = '22023'; end if;
    if jsonb_typeof(v) is distinct from 'object' or coalesce(jsonb_typeof(v -> 'fraction'), 'null') not in ('null', 'number') then
      raise exception 'Điểm câu không hợp lệ.' using errcode = '22023';
    end if;
    if jsonb_typeof(v -> 'fraction') = 'number' and (v ->> 'fraction')::numeric not between 0 and 1 then
      raise exception 'Điểm câu từ 0 đến trọn điểm.' using errcode = '22023';
    end if;
  end loop;
  r := v2._qpack_rescore(t.results, p_grades);
  update v2.qpack_attempts set results = r -> 'items', score = (r ->> 'score')::numeric, correct = (r ->> 'correct')::int,
    wrong = (r ->> 'wrong')::int, skipped = (r ->> 'skipped')::int
  where id = t.id returning * into t;
  return v2._qpack_result_json(t, true);
end $$;

-- ---------- 3. Hồ sơ học sinh › Bài làm & kết quả ----------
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
      ) x), '[]'::jsonb));
end $$;

-- ---------- 4. Quyền ----------
revoke execute on function v2._qpack_pending(jsonb), v2._qpack_rescore(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function v2._qpack_row_json(v2.qpack_attempts), v2._qpack_result_json(v2.qpack_attempts, boolean) from public, anon, authenticated;
revoke execute on function v2.qpack_grade_items(uuid, jsonb), v2.student_results(uuid), v2.qpack_report(text) from public, anon;
grant execute on function v2.qpack_grade_items(uuid, jsonb), v2.student_results(uuid), v2.qpack_report(text) to authenticated;
