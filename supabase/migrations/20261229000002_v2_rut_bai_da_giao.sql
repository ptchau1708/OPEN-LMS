-- =============================================================================
-- OPEN-EDU · SQL 51 · Rút bài đã giao lại: ẩn với học sinh, giữ nguyên bài làm và điểm, hiện lại được — cần SQL 1–42.
--   Tài liệu: docs/BAO_CAO_BAI_GIAO.md
--
--  Rút = danh sách em được giao (student_ids) cất vào cột withdrawn, student_ids thành '{da-rut}': không em nào khớp.
--  Nhờ vậy quyền xem, làm bài, nhắc hạn, thông báo, báo cáo tuần cho phụ huynh tự ẩn bài mà không phải sửa từng hàm.
--  withdrawn: { at, by, studentIds }. Trigger giữ hai cột luôn khớp nhau, kể cả khi thầy/cô sửa bài đang rút.
-- Chạy lại nhiều lần được.
-- =============================================================================

alter table v2.assignments add column if not exists withdrawn jsonb;
do $$ begin
  alter table v2.assignments add constraint assignments_withdrawn_chk check (withdrawn is null or jsonb_typeof(withdrawn) = 'object');
exception when duplicate_object then null; end $$;

-- Các em được giao, tính cả khi bài đang rút (rỗng = cả lớp).
create or replace function v2._asg_students(a v2.assignments) returns text[]
language sql immutable set search_path = v2, public as $$
  select case when a.withdrawn is null then a.student_ids
              when jsonb_typeof(a.withdrawn -> 'studentIds') = 'array' then array(select jsonb_array_elements_text(a.withdrawn -> 'studentIds'))
              else '{}'::text[] end
$$;

create or replace function v2._trg_assignment_withdrawn() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  if new.withdrawn is null then
    if tg_op = 'UPDATE' and old.withdrawn is not null and new.student_ids = '{da-rut}'::text[] then new.student_ids := v2._asg_students(old); end if;
  elsif new.student_ids is distinct from '{da-rut}'::text[] then
    new.withdrawn := new.withdrawn || jsonb_build_object('studentIds', to_jsonb(new.student_ids));
    new.student_ids := '{da-rut}';
  end if;
  return new;
end $$;
drop trigger if exists assignments_withdrawn on v2.assignments;
create trigger assignments_withdrawn before insert or update on v2.assignments for each row execute function v2._trg_assignment_withdrawn();

-- p_on = true: rút lại; false: hiện lại cho học sinh. Ai sửa, xoá được bài giao thì rút được.
create or replace function v2.assignment_withdraw(p_id text, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  perform v2._require_user();
  select * into a from v2.assignments where id = p_id for update;
  if a.id is null or not (v2.is_staff() and v2._qpack_can_see(a)) then
    raise exception 'Không tìm thấy bài này, hoặc thầy/cô không có quyền rút.' using errcode = '42501';
  end if;
  if coalesce(p_on, true) <> (a.withdrawn is not null) then
    update v2.assignments set withdrawn = case when coalesce(p_on, true) then jsonb_build_object('at', now(), 'by', auth.uid()) end
    where id = a.id returning * into a;
  end if;
  return to_jsonb(a);
end $$;

-- ---------- Học sinh: báo rõ khi mở bài đã rút ----------
create or replace function v2.start_assignment(p_assignment text) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare a v2.assignments; v_reset boolean := false;
begin
  perform v2._require_user();
  select * into a from v2.assignments where id = p_assignment;
  if a.withdrawn is not null and v2.is_member_of_class(a.class_id) then
    raise exception 'Thầy/cô đã rút bài này lại.' using errcode = 'P0001';
  end if;
  if a.id is null or not (v2.is_member_of_class(a.class_id) and (cardinality(a.student_ids) = 0 or auth.uid()::text = any (a.student_ids))) then
    raise exception 'Không tìm thấy bài được giao.' using errcode = 'P0002';
  end if;
  if a.open_at > now() then
    raise exception 'Bài này chưa đến giờ mở.' using errcode = 'P0001';
  end if;
  if a.late_policy = 'lock' and a.due_at is not null and a.due_at < now() then
    raise exception 'Bài này đã hết hạn nộp. Em hỏi thầy/cô nhé.' using errcode = 'P0001';
  end if;
  if a.target_type = 'lesson' then
    update v2.lesson_progress
       set slide_index = 0, completed_slides = '{}', answers = '{}'::jsonb, completed_at = null, updated_at = now()
     where user_id = auth.uid() and lesson_id = a.target_id and updated_at < a.open_at;
    v_reset := found;
  end if;
  return jsonb_build_object('ok', true, 'reset', v_reset);
end $$;

create or replace function v2._qpack_student_asg(p_assignment text) returns v2.assignments
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  perform v2._require_user();
  if (select role from v2.profiles where id = auth.uid()) is distinct from 'student' then
    raise exception 'Trang này dành cho học sinh.' using errcode = '42501';
  end if;
  select * into a from v2.assignments where id = p_assignment and target_type = 'qpack';
  if a.withdrawn is not null and v2.is_member_of_class(a.class_id) then
    raise exception 'Thầy/cô đã rút bài này lại.' using errcode = 'P0001';
  end if;
  if a.id is null or not v2._qpack_applies(a, auth.uid()) then
    raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
  end if;
  return a;
end $$;

-- ---------- Thầy/cô: vẫn xem đủ kết quả của bài đã rút ----------
-- Bài đã rút: chỉ thầy/cô hỏi hộ thì em còn thuộc bài giao; chính em và phụ huynh thì không.
create or replace function v2._qpack_applies(a v2.assignments, p_user uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select case when a.withdrawn is not null and (p_user = auth.uid() or not v2.is_staff()) then false
              when cardinality(v2._asg_students(a)) > 0 then p_user::text = any (v2._asg_students(a))
              else exists (select 1 from v2._class_student_ids(a.class_id) s(id) where s.id = p_user) end
$$;

-- Như SQL 34, thêm: danh sách em của bài đã rút, "withdrawnAt".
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

-- Như SQL 41, "sắp hết hạn" không tính bài đã rút.
create or replace function v2.today_work(p_classes text[], p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_day date := coalesce(p_day, (now() at time zone 'Asia/Ho_Chi_Minh')::date);
begin
  perform v2._require_user();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'classId', k.id,
      'review', (select count(*) from v2.submissions s where s.class_id = k.id and s.status in ('needs-review', 'graded', 'submitted', 'error')),
      'parentUnread', (select count(*) from v2.parent_messages m
                        where m.class_id = k.id and not m.from_teacher and m.read_at is null and m.deleted_at is null
                          and m.student_id = any (v2._ph_students(k.id))),
      'parentQueue', jsonb_array_length(v2.parent_queue(k.id)),
      'attendanceDone', exists (select 1 from v2.attendance a where a.class_id = k.id and a.date = v_day),
      'dueSoon', (select count(*) from v2.assignments a where a.class_id = k.id and a.withdrawn is null and a.due_at > now() and a.due_at < now() + interval '48 hours')))
    from (select c.id from v2.classes c where c.id = any (p_classes[1:20]) and v2.is_teacher_of_class(c.id)) k), '[]'::jsonb);
end $$;

revoke execute on function v2._asg_students(v2.assignments), v2._trg_assignment_withdrawn(), v2._qpack_applies(v2.assignments, uuid),
  v2._qpack_student_asg(text) from public, anon, authenticated;
revoke execute on function v2.assignment_withdraw(text, boolean), v2.start_assignment(text), v2.qpack_report(text), v2.today_work(text[], date) from public, anon;
grant execute on function v2.assignment_withdraw(text, boolean), v2.start_assignment(text), v2.qpack_report(text), v2.today_work(text[], date) to authenticated, service_role;

notify pgrst, 'reload schema';
