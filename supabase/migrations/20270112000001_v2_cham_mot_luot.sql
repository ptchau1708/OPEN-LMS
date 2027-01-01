-- =============================================================================
-- OPEN-EDU · SQL 65 · Em làm nhiều lượt: thầy/cô chấm câu tự luận ở MỘT lượt là bài đã chấm — cần SQL 1–64.
--   Tài liệu: docs/GOI_CAU_HOI.md (gói câu hỏi, bài đọc), docs/PHASE6_EXAM.md §13 (đề kiểm tra).
--
--   • Gói câu hỏi, bài đọc: một lượt đã chấm đủ các câu viết thì cả bài báo đã chấm, các lượt khác thôi báo chờ chấm.
--     Chưa chấm lượt nào thì "chờ chấm" là số câu của lượt ít câu chờ nhất, không cộng dồn các lượt.
--   • Đề kiểm tra: lượt mới nhất chờ chấm mà thầy/cô đã chấm xong lượt khác thì điểm lấy theo lượt đã chấm (mới nhất).
--     Thầy/cô bấm "Cho làm lại" sau khi đã chấm thì lượt làm lại vẫn chờ chấm.
--   • Bài viết: em có nhiều bản nộp, duyệt một bản là các bản còn lại thôi báo chờ.
--   • Không sửa bài làm, không đổi điểm đã lưu, không thêm bảng.
-- Chạy lại nhiều lần được.
-- =============================================================================

-- ---------- 1. Gói câu hỏi ----------
-- Số câu viết thầy/cô đã chấm trong một lượt (không tính câu máy chấm mà thầy/cô sửa lại).
create or replace function v2._qpack_written_graded(p_results jsonb) returns int
language sql immutable set search_path = v2, public as $$
  select count(*)::int from jsonb_array_elements(case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end) r
  where r ->> 'type' = 'OPEN_RESPONSE' and coalesce((r ->> 'manual')::boolean, false)
$$;

-- Cả bài của một em: {"gradedNo": lượt đã chấm đủ, mới nhất} hoặc {"pending": số câu còn chờ}. Bản TS: writtenMark (packages/data/src/qpack/scoring.ts).
create or replace function v2._qpack_mark(p_assignment text, p_student uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select case when max(x.no) filter (where x.graded > 0 and x.pending = 0) is not null
                then jsonb_build_object('gradedNo', max(x.no) filter (where x.graded > 0 and x.pending = 0))
              when min(x.pending) filter (where x.pending > 0) is not null
                then jsonb_build_object('pending', min(x.pending) filter (where x.pending > 0))
              else '{}'::jsonb end
  from (select t.attempt_no as no, v2._qpack_pending(t.results) as pending, v2._qpack_written_graded(t.results) as graded
        from v2.qpack_attempts t where t.assignment_id = p_assignment and t.student_id = p_student and t.status = 'submitted') x
$$;
revoke all on function v2._qpack_written_graded(jsonb), v2._qpack_mark(text, uuid) from public, anon, authenticated;

-- Một dòng lượt làm (thêm "graded": số câu viết đã chấm).
create or replace function v2._qpack_row_json(t v2.qpack_attempts) returns jsonb
language sql stable set search_path = v2, public as $$
  select jsonb_build_object('attemptId', t.id, 'attemptNo', t.attempt_no, 'score', coalesce(t.score, 0), 'correct', coalesce(t.correct, 0),
    'wrong', coalesce(t.wrong, 0), 'skipped', coalesce(t.skipped, 0), 'durationMs', coalesce(t.duration_ms, 0), 'submittedAt', t.submitted_at)
    || case when v2._qpack_pending(t.results) > 0 then jsonb_build_object('pending', v2._qpack_pending(t.results)) else '{}'::jsonb end
    || case when v2._qpack_written_graded(t.results) > 0 then jsonb_build_object('graded', v2._qpack_written_graded(t.results)) else '{}'::jsonb end
$$;

-- Kết quả một lượt (thêm "gradedNo"; còn lại như SQL 34).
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
    'gradedNo', v2._qpack_mark(t.assignment_id, t.student_id) -> 'gradedNo',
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

-- Báo cáo bài giao (chờ chấm tính theo em, không cộng dồn các lượt; còn lại như SQL 50).
create or replace function v2.qpack_report(p_assignment text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments; p v2.qpacks; s jsonb;
begin
  perform v2._qpack_require_staff();
  select * into a from v2.assignments where id = p_assignment and target_type = 'qpack';
  if a.id is null or not v2._qpack_can_see(a) then raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002'; end if;
  a.student_ids := v2._asg_students(a);
  select * into p from v2.qpacks where id = v2.try_uuid(a.target_id);
  s := v2._qpack_norm_settings(coalesce(a.settings, '{}'::jsonb));
  return case when a.withdrawn is null then '{}'::jsonb else jsonb_build_object('withdrawnAt', a.withdrawn -> 'at') end || jsonb_build_object(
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
        'best', st.best, 'last', st.last, 'lastAt', st.last_at, 'inProgress', st.ip, 'bestItems', bi.items))
        || v2._qpack_mark(a.id, k.id)
        || jsonb_build_object('attemptsLeft', to_jsonb(case when v2._qpack_allowed(s, v2._qpack_extra(a.id, k.id)) is null then null
                                                             else greatest(0, v2._qpack_allowed(s, v2._qpack_extra(a.id, k.id)) - st.n) end))
        order by k.name)
      from kids k
      cross join lateral (
        select count(*) filter (where t.status = 'submitted') as n,
               max(t.score) filter (where t.status = 'submitted') as best,
               (array_agg(t.score order by t.submitted_at desc) filter (where t.status = 'submitted'))[1] as last,
               max(t.submitted_at) filter (where t.status = 'submitted') as last_at,
               bool_or(t.status = 'in-progress') as ip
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

-- ---------- 2. Đề kiểm tra ----------
-- Lượt này chờ chấm nhưng thầy/cô đã chấm xong lượt khác của em → bỏ qua khi chọn lượt tính điểm.
-- Lượt làm lại (ngoài số lượt của đề, do thầy/cô cho) chỉ bỏ qua khi lượt kia được chấm SAU lúc em nộp lượt này.
-- Bản TS: settledElsewhere (packages/data/src/exam/report.ts).
create or replace function v2._exam_skip(a v2.exam_attempts) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select case when a.status = 'submitted' and coalesce(a.essay_pending, false) then exists (
    select 1 from v2.exam_attempts g join v2.exams e on e.id = g.exam_id
    where g.exam_id = a.exam_id and g.student_id = a.student_id and g.id <> a.id and g.status = 'submitted' and not coalesce(g.essay_pending, false)
      and jsonb_typeof(g.essay_grades) = 'object' and g.essay_grades <> '{}'::jsonb
      and (a.attempt_no <= e.max_attempts
        or exists (select 1 from jsonb_each(g.essay_grades) x where (x.value ->> 'gradedAt')::timestamptz > a.submitted_at))
  ) else false end
$$;
revoke all on function v2._exam_skip(v2.exam_attempts) from public, anon, authenticated;

-- Lượt tính điểm của một em: lượt mới nhất, trừ trường hợp trên.
create or replace function v2._exam_counted(p_exam text, p_student uuid) returns v2.exam_attempts
language sql stable security definer set search_path = v2, public as $$
  select a.* from v2.exam_attempts a where a.exam_id = p_exam and a.student_id = p_student order by v2._exam_skip(a), a.attempt_no desc limit 1
$$;
revoke all on function v2._exam_counted(text, uuid) from public, anon, authenticated;

-- Kết quả em xem được (thêm số lượt để biết điểm này của lượt nào).
create or replace function v2.exam_my_result(p_exam text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare e v2.exams; a v2.exam_attempts;
begin
  perform v2._require_user();
  select * into e from v2.exams where id = p_exam;
  if e.id is null or e.withdrawn is not null then return null; end if;
  a := v2._exam_counted(e.id, auth.uid());
  if a.id is null or a.status <> 'submitted' then return null; end if;
  return v2._exam_result_json(e, a) || jsonb_build_object('attemptNo', a.attempt_no,
    'attempts', (select count(*) from v2.exam_attempts x where x.exam_id = e.id and x.student_id = auth.uid()));
end $$;

-- Điểm đưa sang sổ điểm.
create or replace function v2.exam_scores(p_student uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('examId', e.id, 'title', e.title, 'subject', e.subject, 'termId', e.term_id,
           'score10', a.score10, 'at', coalesce(a.submitted_at, a.started_at)) order by a.submitted_at desc), '[]'::jsonb)
  from v2.exams e
  join lateral (select * from v2.exam_attempts x where x.exam_id = e.id and x.student_id = p_student and x.status = 'submitted'
                order by v2._exam_skip(x), x.attempt_no desc limit 1) a on true
  where v2.can_view_user(p_student) and a.score10 is not null and (e.results_policy = 'immediate' or e.released_at is not null)
    and (e.withdrawn is null or v2.is_staff())
$$;

-- Thống kê của lớp, của từng em (SQL 64).
create or replace function v2.exam_stats(p_class text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not v2.is_teacher_of_class(p_class) then raise exception 'Chỉ thầy/cô của lớp mới xem được thống kê bài kiểm tra.' using errcode = '42501'; end if;
  return (
    with ex as (
      select e.* from v2.exams e where e.class_id = p_class and e.status = 'published' and e.open_at <= now()
    ), la as (
      select distinct on (a.exam_id, a.student_id) a.* from v2.exam_attempts a where a.exam_id in (select ex.id from ex)
      order by a.exam_id, a.student_id, v2._exam_skip(a), a.attempt_no desc
    ), here as (
      select distinct z.id from v2._class_student_ids(p_class) z(id)
    )
    select jsonb_build_object(
      'exams', coalesce((select jsonb_agg(v2._exam_stats_exam(e) order by e.open_at, e.id) from v2.exams e where e.id in (select ex.id from ex)), '[]'::jsonb),
      'attempts', coalesce((select jsonb_agg(v2._exam_stats_attempt(a)) from v2.exam_attempts a where a.id in (select la.id from la)), '[]'::jsonb),
      'students', coalesce((
        select jsonb_agg(v2.jsonb_compact(jsonb_build_object('id', p.id, 'name', p.name,
                 'joinedAt', (select m.joined_at from v2.class_members m where m.class_id = p_class and m.user_id = p.id and m.role = 'student'),
                 'left', case when p.id not in (select here.id from here) then true end)))
        from v2.profiles p where p.id in (select here.id from here union select la.student_id from la)), '[]'::jsonb)));
end $$;

create or replace function v2.exam_stats_student(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not (v2.is_admin() or (v2.is_staff() and v2.can_view_user(p_student))) then
    raise exception 'Không có quyền xem hồ sơ học sinh này.' using errcode = '42501';
  end if;
  return (
    with la as (
      select distinct on (a.exam_id) a.* from v2.exam_attempts a where a.student_id = p_student order by a.exam_id, v2._exam_skip(a), a.attempt_no desc
    ), ex as (
      select e.id from v2.exams e
      where e.status = 'published' and e.open_at <= now()
        and (e.id in (select la.exam_id from la)
          or (v2._exam_applies(e, p_student) and not exists (
                select 1 from v2.class_members m where m.class_id = e.class_id and m.user_id = p_student and m.joined_at > e.close_at)))
    )
    select jsonb_build_object(
      'exams', coalesce((
        select jsonb_agg(v2._exam_stats_exam(e) || v2.jsonb_compact(jsonb_build_object('classMean', c.mean, 'classDone', c.n)) order by e.open_at, e.id)
        from v2.exams e
        left join lateral (
          select round(avg(t.score10), 2) as mean, count(t.score10)::int as n
          from (select distinct on (x.student_id) x.score10, x.status from v2.exam_attempts x where x.exam_id = e.id order by x.student_id, v2._exam_skip(x), x.attempt_no desc) t
          where t.status = 'submitted') c on true
        where e.id in (select ex.id from ex)), '[]'::jsonb),
      'attempts', coalesce((select jsonb_agg(v2._exam_stats_attempt(a)) from v2.exam_attempts a where a.id in (select la.id from la) and a.exam_id in (select ex.id from ex)), '[]'::jsonb),
      'students', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)) from v2.profiles p where p.id = p_student), '[]'::jsonb)));
end $$;

-- ---------- 3. Hồ sơ học sinh › Bài làm & kết quả (còn lại như SQL 34) ----------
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
                 'inProgress', case when st.ip then true end)) || v2._qpack_mark(a.id, p_student) as j,
               coalesce(st.last_at, a.open_at) as at
        from v2.assignments a
        join v2.qpacks p on p.id = v2.try_uuid(a.target_id)
        cross join lateral (
          select count(*) filter (where t.status = 'submitted') as n,
                 max(t.score) filter (where t.status = 'submitted') as best,
                 (array_agg(t.score order by t.submitted_at desc) filter (where t.status = 'submitted'))[1] as last,
                 max(t.submitted_at) filter (where t.status = 'submitted') as last_at,
                 coalesce(bool_or(t.status = 'in-progress'), false) as ip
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
          select * from v2.exam_attempts x where x.exam_id = e.id and x.student_id = p_student order by v2._exam_skip(x), x.attempt_no desc limit 1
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

-- ---------- 4. Việc hôm nay: Bài viết chờ duyệt (bỏ bản mà em đã có bản khác của cùng bài được duyệt; còn lại như SQL 50) ----------
create or replace function v2.today_work(p_classes text[], p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Ho_Chi_Minh')::date);
begin
  perform v2._require_user();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'classId', k.id,
      'review', (select count(*) from v2.submissions s where s.class_id = k.id and s.status in ('needs-review', 'graded', 'submitted', 'error')
                    and not exists (select 1 from v2.submissions o where o.task_id = s.task_id and o.student_id = s.student_id and o.status = 'approved')),
      'parentUnread', (select count(*) from v2.parent_messages m
                        where m.class_id = k.id and not m.from_teacher and m.read_at is null and m.deleted_at is null
                          and m.student_id = any (v2._ph_students(k.id))),
      'parentQueue', jsonb_array_length(v2.parent_queue(k.id)),
      'attendanceDone', exists (select 1 from v2.attendance a where a.class_id = k.id and a.date = v_day),
      'dueSoon', (select count(*) from v2.assignments a where a.class_id = k.id and a.withdrawn is null and a.due_at > now() and a.due_at < now() + interval '48 hours')))
    from (select c.id from v2.classes c where c.id = any (p_classes[1:20]) and v2.is_teacher_of_class(c.id)) k), '[]'::jsonb);
end $$;

notify pgrst, 'reload schema';
