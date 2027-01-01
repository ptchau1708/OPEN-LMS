-- =============================================================================
-- OPEN-EDU · SQL 64 · Thống kê bài kiểm tra của lớp theo tuần, tháng, kì, năm học; phần kiểm tra trong hồ sơ học sinh — cần SQL 1–63.
--   Tài liệu: docs/THONG_KE_KIEM_TRA.md.
--
--   • Chỉ thêm cách đọc: không đổi điểm, không thêm bảng, không sửa bài làm nào.
--   • exam_stats(lớp): mọi đề đã giao của lớp và lần làm mới nhất của từng em, kể cả em đã chuyển lớp (thống kê năm cũ còn nguyên).
--   • exam_stats_student(em): mọi đề của một em qua các năm, kèm điểm trung bình của lớp ở từng đề.
--   • Chỉ thầy/cô của lớp (của em) và quản trị xem được. Trang và tệp Excel tính từ hai hàm này.
-- Chạy lại nhiều lần được.
-- =============================================================================

-- Đề gọn: câu nào ở mức nào, kĩ năng nào, mấy điểm. Không có đề bài, đáp án.
create or replace function v2._exam_stats_exam(e v2.exams) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', e.id, 'title', e.title, 'subject', e.subject, 'grade', e.grade, 'termId', e.term_id, 'classId', e.class_id,
    'className', (select c.name from v2.classes c where c.id = e.class_id),
    'openAt', e.open_at, 'closeAt', e.close_at, 'durationMin', e.duration_min,
    'studentIds', case when cardinality(e.student_ids) > 0 then to_jsonb(e.student_ids) end,
    'withdrawn', case when e.withdrawn is not null then true end,
    'rows', e.rows,
    'essays', (
      select jsonb_agg(jsonb_build_object('id', x.j ->> 'id', 'points', coalesce((x.j ->> 'points')::numeric, 0), 'text', left(coalesce(x.j ->> 'prompt', ''), 160)) order by x.n)
      from jsonb_array_elements(case when jsonb_typeof(e.essays) = 'array' then e.essays else '[]'::jsonb end) with ordinality x(j, n)),
    'questions', (
      select jsonb_agg(v2.jsonb_compact(jsonb_build_object(
               'variant', v.v, 'slotId', s.j ->> 'id', 'no', (s.j ->> 'no')::int, 'itemId', s.j ->> 'itemId', 'rowId', s.j ->> 'rowId',
               'level', (s.j ->> 'level')::int, 'qtype', s.j ->> 'qtype', 'points', coalesce((s.j ->> 'points')::numeric, 0),
               'skills', (select jsonb_agg(k.skill_code order by k.position, k.skill_code) from v2.item_skills k where k.item_id = s.j ->> 'itemId'))) order by v.v, s.n)
      from unnest(case when e.online_variants = 'AB' then array['A', 'B'] else array['A'] end) v(v)
      cross join lateral jsonb_array_elements(coalesce(e.paper -> v.v, '[]'::jsonb)) with ordinality s(j, n)
      where coalesce(s.j ->> 'itemId', '') <> '')))
$$;

-- Một lần làm: điểm, giờ làm, số câu đã trả lời, điểm từng câu (0..1). Không có câu trả lời, tệp bài làm.
create or replace function v2._exam_stats_attempt(a v2.exam_attempts) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', a.id, 'examId', a.exam_id, 'studentId', a.student_id, 'attemptNo', a.attempt_no, 'variant', a.variant, 'status', a.status,
    'startedAt', a.started_at, 'deadlineAt', a.deadline_at, 'submittedAt', a.submitted_at,
    'score', a.score, 'maxScore', a.max_score, 'score10', a.score10, 'essayPending', case when coalesce(a.essay_pending, false) then true end,
    'answered', case when a.status = 'submitted' then (
      select count(*) from v2.exam_answers x where x.attempt_id = a.id and x.response is not null and x.response <> 'null'::jsonb) end,
    'results', (
      select jsonb_object_agg(r.j ->> 'slotId', coalesce((r.j ->> 'score')::numeric, 0))
      from jsonb_array_elements(case when jsonb_typeof(a.results) = 'array' then a.results else '[]'::jsonb end) r(j) where coalesce(r.j ->> 'slotId', '') <> ''),
    'essays', (
      select jsonb_object_agg(g.key, coalesce((g.value ->> 'points')::numeric, 0))
      from jsonb_each(case when jsonb_typeof(a.essay_grades) = 'object' then a.essay_grades else '{}'::jsonb end) g)))
$$;

-- -----------------------------------------------------------------------------
-- Cả lớp
-- -----------------------------------------------------------------------------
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
      order by a.exam_id, a.student_id, a.attempt_no desc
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

-- -----------------------------------------------------------------------------
-- Một em: qua mọi lớp, mọi năm. classMean, classDone: điểm trung bình, số em có điểm của cả lớp ở đề đó
-- -----------------------------------------------------------------------------
create or replace function v2.exam_stats_student(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not (v2.is_admin() or (v2.is_staff() and v2.can_view_user(p_student))) then
    raise exception 'Không có quyền xem hồ sơ học sinh này.' using errcode = '42501';
  end if;
  return (
    with la as (
      select distinct on (a.exam_id) a.* from v2.exam_attempts a where a.student_id = p_student order by a.exam_id, a.attempt_no desc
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
          from (select distinct on (x.student_id) x.score10, x.status from v2.exam_attempts x where x.exam_id = e.id order by x.student_id, x.attempt_no desc) t
          where t.status = 'submitted') c on true
        where e.id in (select ex.id from ex)), '[]'::jsonb),
      'attempts', coalesce((select jsonb_agg(v2._exam_stats_attempt(a)) from v2.exam_attempts a where a.id in (select la.id from la) and a.exam_id in (select ex.id from ex)), '[]'::jsonb),
      'students', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)) from v2.profiles p where p.id = p_student), '[]'::jsonb)));
end $$;

-- -----------------------------------------------------------------------------
-- Quyền
-- -----------------------------------------------------------------------------
revoke execute on function v2._exam_stats_exam(v2.exams), v2._exam_stats_attempt(v2.exam_attempts), v2.exam_stats(text), v2.exam_stats_student(uuid) from public, anon, authenticated;
grant execute on function v2.exam_stats(text), v2.exam_stats_student(uuid) to authenticated;

notify pgrst, 'reload schema';
