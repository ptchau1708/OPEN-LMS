-- =============================================================================
-- OPEN-EDU · SQL 41 · Số liệu trang Tổng quan tính sẵn trên máy chủ (docs/TOC_DO.md) — cần SQL 1–40.
--
--  * class_activity(lớp, số ngày) : hoạt động từng ngày, em đã học tuần này, lần học cuối, em đã xong bài giao.
--  * today_work(các lớp, ngày)    : số đếm "Việc hôm nay" của nhiều lớp trong một lần gọi.
--  Trước đây app tải từng dòng nhật ký / từng bài nộp về máy giáo viên rồi mới đếm.
--  Chỉ giáo viên của lớp và quản trị gọi được (is_teacher_of_class), kiểm tra MỘT lần cho mỗi lớp.
--  App bản mới chạy được cả khi chưa có SQL này (tự đếm như cũ), chỉ chậm hơn.
-- Chạy lại nhiều lần được.
-- =============================================================================

create or replace function v2.class_activity(p_class text, p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  c_tz constant text := 'Asia/Ho_Chi_Minh';
  v_days int := greatest(7, least(coalesce(p_days, 14), 60));
  v_today date := (now() at time zone c_tz)::date;
  v_from timestamptz := ((v_today - (v_days - 1))::timestamp at time zone c_tz);
  v_week date := v_today - 6;
  v_ids uuid[];
begin
  if not v2.is_teacher_of_class(p_class) then
    raise exception 'Chỉ giáo viên của lớp xem được hoạt động của lớp.' using errcode = '42501';
  end if;
  select coalesce(array_agg(m.user_id), '{}') into v_ids from v2.class_members m where m.class_id = p_class and m.role = 'student';

  return (
    with ev as materialized (
      select e.user_id as u, (e.at at time zone c_tz)::date as d, e.verb = 'answered' as ans, e.result ->> 'correct' as c
      from v2.learning_events e
      where e.user_id = any (v_ids) and e.at >= v_from
    ),
    per_day as (
      select ev.d,
             count(*) filter (where ans and c = 'true') as ok,
             count(*) filter (where ans and c = 'false') as no,
             count(*) as n,
             count(distinct u) as us
      from ev group by ev.d
    ),
    recent as (
      select a.id, a.target_id from v2.assignments a where a.class_id = p_class order by a.open_at desc limit 5
    ),
    finished as (
      select distinct e.user_id as u, e.assignment_id as a, e.lesson_id as l, e.object_id as o
      from v2.learning_events e where e.user_id = any (v_ids) and e.verb = 'completed'
    )
    select jsonb_build_object(
      'days', (
        select jsonb_agg(jsonb_build_object('date', to_char(g.d, 'YYYY-MM-DD'), 'correct', coalesce(p.ok, 0), 'wrong', coalesce(p.no, 0),
                 'other', coalesce(p.n - p.ok - p.no, 0), 'users', coalesce(p.us, 0)) order by g.d)
        from (select v_today - i as d from generate_series(0, v_days - 1) i) g left join per_day p on p.d = g.d),
      'week', (
        select jsonb_build_object('userIds', coalesce(jsonb_agg(distinct u), '[]'::jsonb),
                 'correct', count(*) filter (where ans and c = 'true'), 'wrong', count(*) filter (where ans and c = 'false'), 'offline', 0)
        from ev where ev.d >= v_week),
      'lastSeen', (
        select coalesce(jsonb_object_agg(s.u, x.at), '{}'::jsonb)
        from unnest(v_ids) as s(u)
        cross join lateral (select e.at from v2.learning_events e where e.user_id = s.u order by e.at desc limit 1) x),
      'doneBy', (
        select coalesce(jsonb_object_agg(r.id, (
                 select coalesce(jsonb_agg(distinct f.u), '[]'::jsonb) from finished f
                 where f.a = r.id or f.l = r.target_id or f.o = r.target_id)), '{}'::jsonb)
        from recent r))
  );
end $$;
revoke execute on function v2.class_activity(text, int) from public, anon;
grant execute on function v2.class_activity(text, int) to authenticated, service_role;


-- p_day: ngày trên máy giáo viên (điểm danh theo ngày địa phương). Lớp không dạy thì bỏ qua, không báo lỗi.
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
      'dueSoon', (select count(*) from v2.assignments a where a.class_id = k.id and a.due_at > now() and a.due_at < now() + interval '48 hours')))
    from (select c.id from v2.classes c where c.id = any (p_classes[1:20]) and v2.is_teacher_of_class(c.id)) k), '[]'::jsonb);
end $$;
revoke execute on function v2.today_work(text[], date) from public, anon;
grant execute on function v2.today_work(text[], date) to authenticated, service_role;
