-- =============================================================================
-- OPEN-EDU · SQL 32 · Giao bài ôn thi: gia hạn riêng từng em, nhắc nhở, nhắc hạn tự động (docs/ON_THI.md, "Giao bài ôn")
--   • v2.onthi_assignments.due_ext     hạn riêng từng em { "<id HS>": "<thời điểm>" } (em vắng, ốm…). Không có = hạn chung.
--   • v2.onthi_assignments.remind_log  lần thầy/cô nhắc gần nhất của từng em (chống bấm nhắc liên tục: cách nhau ≥ 30 phút).
--   • _onthi_asg_state                 dùng hạn riêng nếu có; trả thêm 'dueExt' (hạn riêng của em).
--   • onthi_assign_extend(id, ids, hạn)  gia hạn riêng (hạn null = bỏ hạn riêng, về hạn chung).
--   • onthi_assign_remind(id, ids)       nhắc các em chưa xong (HS 'hs-han-bai'; phụ huynh 'ph-han-bai' nếu bài bật báo phụ huynh).
--   • onthi_assign_report                thêm 'remindedAt' từng em.
--   • _due_notify (19:00 hằng ngày)      nhắc thêm bài ôn thi sắp hết hạn (tới hết ngày mai) mà em chưa xong mọi vòng.
-- Cần SQL 27 đã chạy. Chạy lại nhiều lần được.
-- =============================================================================

alter table v2.onthi_assignments add column if not exists due_ext jsonb not null default '{}'::jsonb;
alter table v2.onthi_assignments add column if not exists remind_log jsonb not null default '{}'::jsonb;
alter table v2.onthi_assignments drop constraint if exists onthi_assignments_due_ext_check;
alter table v2.onthi_assignments add constraint onthi_assignments_due_ext_check check (jsonb_typeof(due_ext) = 'object' and jsonb_typeof(remind_log) = 'object');

-- Hạn của một em: hạn riêng (nếu thầy/cô gia hạn) hoặc hạn chung.
create or replace function v2._onthi_due_of(g v2.onthi_assignments, p_user uuid) returns timestamptz
language plpgsql stable as $$
declare v timestamptz;
begin
  if g.due_at is null then return null; end if;
  begin
    v := nullif(g.due_ext ->> p_user::text, '')::timestamptz;
  exception when others then v := null;
  end;
  return coalesce(v, g.due_at);
end $$;

-- Tiến độ của một em (thay bản SQL 27): như cũ, nhưng quá hạn tính theo hạn riêng của em nếu có.
create or replace function v2._onthi_asg_state(g v2.onthi_assignments, p_user uuid, p_now timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_due timestamptz := v2._onthi_due_of(g, p_user);
  v_before boolean := p_now < g.open_at;
  v_over boolean := v_due is not null and p_now > v_due;
  v_locked boolean;
  v_cap int := case when g.max_attempts > 0
                    then g.max_attempts + greatest(0, coalesce(v2.try_int(g.extra ->> p_user::text), 0)) end;
  v_prev_done boolean := true;
  v_rounds jsonb := '[]'::jsonb;
  v_done_n int := 0;
  v_total int := 0;
  s v2.onthi_sets;
  b v2.onthi_attempts;
  ip v2.onthi_attempts;
  v_sub int;
  v_done boolean;
  v_left int;
  v_open boolean;
begin
  v_locked := v_before or (v_over and g.late_policy = 'lock');
  for s in
    select st.* from unnest(g.set_ids) with ordinality as u(sid, o) join v2.onthi_sets st on st.id = u.sid order by u.o
  loop
    select count(*) into v_sub from v2.onthi_attempts a
    where a.assignment_id = g.id and a.student_id = p_user and a.set_id = s.id and a.status = 'submitted';
    b := null;
    select a.* into b from v2.onthi_attempts a
    where a.assignment_id = g.id and a.student_id = p_user and a.set_id = s.id and a.status = 'submitted'
    order by a.score desc nulls last, a.duration_ms asc nulls last, a.wrong asc nulls last, a.submitted_at asc
    limit 1;
    ip := null;
    select a.* into ip from v2.onthi_attempts a
    where a.assignment_id = g.id and a.student_id = p_user and a.set_id = s.id and a.status = 'in-progress'
    limit 1;
    v_done := case when g.unlock = 'pass' then b.id is not null and coalesce(b.score, 0) >= s.pass_score else v_sub > 0 end;
    v_left := case when v_cap is null then null else greatest(0, v_cap - v_sub) end;
    v_open := ip.id is not null or (v_prev_done and not v_locked and (v_left is null or v_left > 0));
    v_rounds := v_rounds || jsonb_build_array(jsonb_build_object(
      'setId', s.id, 'title', s.title, 'questions', cardinality(s.item_ids), 'minutes', s.minutes, 'points', s.points,
      'maxScore', cardinality(s.item_ids) * s.points, 'passScore', s.pass_score, 'attempts', v_sub, 'attemptsLeft', v_left,
      'best', v2._onthi_best_json(b, s), 'done', v_done, 'open', v_open,
      'inProgress', case when ip.id is not null then jsonb_build_object('attemptId', ip.id, 'deadlineAt', ip.deadline_at) end));
    v_prev_done := v_prev_done and v_done;
    v_total := v_total + 1;
    if v_done then v_done_n := v_done_n + 1; end if;
  end loop;
  return v2.jsonb_compact(jsonb_build_object('rounds', v_rounds, 'done', v_done_n, 'total', v_total,
    'dueExt', case when v_due is distinct from g.due_at then v_due end,
    'state', case when v_before then 'upcoming'
                  when v_total > 0 and v_done_n = v_total then 'done'
                  when v_over then case when g.late_policy = 'lock' then 'closed' else 'late' end
                  else 'open' end));
end $$;

create or replace function v2._onthi_asg_json(g v2.onthi_assignments) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', g.id, 'title', g.title, 'style', g.style, 'grade', g.grade, 'setIds', to_jsonb(g.set_ids), 'targets', g.targets,
    'openAt', g.open_at, 'dueAt', g.due_at, 'maxAttempts', g.max_attempts, 'unlock', g.unlock, 'latePolicy', g.late_policy,
    'notifyParents', g.notify_parents, 'extra', g.extra, 'dueExt', g.due_ext, 'createdBy', g.created_by,
    'createdByName', (select p.name from v2.profiles p where p.id = g.created_by), 'createdAt', g.created_at))
$$;

-- Tiến độ (thay bản SQL 27): thêm 'remindedAt'.
create or replace function v2.onthi_assign_report(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare g v2.onthi_assignments; v_full boolean;
begin
  perform v2._onthi_require_staff();
  select * into g from v2.onthi_assignments where id = p_id;
  if g.id is null or not v2._onthi_asg_can_see(g) then raise exception 'Không tìm thấy bài giao này.' using errcode = 'P0002'; end if;
  v_full := v2.is_admin() or g.created_by = auth.uid();
  return jsonb_build_object(
    'assignment', v2._onthi_asg_summary(g),
    'students', coalesce((
      select jsonb_agg(v2.jsonb_compact(jsonb_build_object(
               'studentId', x.student_id, 'name', p.name, 'classId', x.class_id, 'className', c.name,
               'extra', coalesce(v2.try_int(g.extra ->> x.student_id::text), 0),
               'remindedAt', g.remind_log ->> x.student_id::text)) || v2._onthi_asg_state(g, x.student_id)
             order by c.name nulls last, p.name)
      from v2._onthi_asg_students(g) x
      join v2.profiles p on p.id = x.student_id
      left join v2.classes c on c.id = x.class_id
      where v_full or v2.is_teacher_of_class(x.class_id)), '[]'::jsonb));
end $$;

-- Thầy/cô được thao tác với em này của bài giao (người giao, quản trị, hoặc dạy lớp của em).
create or replace function v2._onthi_asg_may(g v2.onthi_assignments, p_student uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (
    select 1 from v2._onthi_asg_students(g) x
    where x.student_id = p_student and (v2.is_admin() or g.created_by = auth.uid() or v2.is_teacher_of_class(x.class_id)))
$$;

-- Gia hạn riêng cho các em (p_due null = bỏ hạn riêng). Trả về số em đã đổi.
create or replace function v2.onthi_assign_extend(p_id uuid, p_students uuid[], p_due timestamptz) returns int
language plpgsql volatile security definer set search_path = v2, public as $$
declare g v2.onthi_assignments; u uuid; n int := 0; v_ext jsonb;
begin
  perform v2._onthi_require_staff();
  select * into g from v2.onthi_assignments where id = p_id for update;
  if g.id is null or not v2._onthi_asg_can_see(g) then raise exception 'Không tìm thấy bài giao này.' using errcode = 'P0002'; end if;
  if g.due_at is null then raise exception 'Bài giao này không có hạn nộp nên không cần gia hạn.' using errcode = '22023'; end if;
  if coalesce(cardinality(p_students), 0) = 0 then raise exception 'Chọn ít nhất một em.' using errcode = '22023'; end if;
  if cardinality(p_students) > 200 then raise exception 'Tối đa 200 em một lần.' using errcode = '22023'; end if;
  if p_due is not null and p_due <= g.open_at then raise exception 'Hạn riêng phải sau thời điểm mở bài.' using errcode = '22023'; end if;
  if p_due is not null and p_due > g.open_at + interval '366 days' then raise exception 'Hạn riêng quá xa.' using errcode = '22023'; end if;
  v_ext := g.due_ext;
  foreach u in array p_students loop
    if not v2._onthi_asg_may(g, u) then raise exception 'Có em không thuộc bài giao hoặc thầy/cô chưa dạy lớp của em.' using errcode = '42501'; end if;
    v_ext := case when p_due is null then v_ext - u::text else v_ext || jsonb_build_object(u::text, p_due) end;
    n := n + 1;
  end loop;
  update v2.onthi_assignments set due_ext = v_ext, updated_at = now() where id = g.id;
  return n;
end $$;

-- Nhắc các em chưa xong (p_students null = mọi em chưa xong mà thầy/cô được xem). Bỏ qua em vừa được nhắc < 30 phút.
-- Trả về { sent, skipped }.
create or replace function v2.onthi_assign_remind(p_id uuid, p_students uuid[] default null) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  g v2.onthi_assignments; r record; v_st jsonb; v_due timestamptz; v_last timestamptz; v_body text; v_left int;
  v_sent int := 0; v_skip int := 0; v_log jsonb;
begin
  perform v2._onthi_require_staff();
  select * into g from v2.onthi_assignments where id = p_id for update;
  if g.id is null or not v2._onthi_asg_can_see(g) then raise exception 'Không tìm thấy bài giao này.' using errcode = 'P0002'; end if;
  if now() < g.open_at then raise exception 'Bài chưa mở, chưa nhắc được.' using errcode = 'P0001'; end if;
  v_log := g.remind_log;
  for r in
    select x.student_id, x.class_id from v2._onthi_asg_students(g) x
    where (p_students is null or x.student_id = any (p_students))
      and (v2.is_admin() or g.created_by = auth.uid() or v2.is_teacher_of_class(x.class_id))
  loop
    v_st := v2._onthi_asg_state(g, r.student_id);
    if v_st ->> 'state' not in ('open', 'late') then v_skip := v_skip + 1; continue; end if;
    begin
      v_last := nullif(v_log ->> r.student_id::text, '')::timestamptz;
    exception when others then v_last := null;
    end;
    if v_last is not null and v_last > now() - interval '30 minutes' then v_skip := v_skip + 1; continue; end if;
    v_due := v2._onthi_due_of(g, r.student_id);
    v_left := (v_st ->> 'total')::int - (v_st ->> 'done')::int;
    v_body := 'Còn ' || v_left || ' vòng chưa xong'
      || case when v_due is not null then '. Hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') else '' end || '.';
    perform v2._notify(array[r.student_id], 'hs-han-bai', 'Thầy/cô nhắc: ' || g.title, v_body || ' Em làm tiếp nhé!',
                       '/on-thi/giao/' || g.id, jsonb_build_object('onthiAssignmentId', g.id));
    if g.notify_parents and v2._ps_mode(r.class_id, 'assignments') = 'auto' then
      perform v2._notify(v2._ph_guardians(array[r.student_id]), 'ph-han-bai',
                         v2._ph_name(r.student_id) || ' chưa xong bài ôn thi: ' || g.title, v_body, '/phu-huynh',
                         jsonb_build_object('studentId', r.student_id, 'onthiAssignmentId', g.id));
    end if;
    v_log := v_log || jsonb_build_object(r.student_id::text, now());
    v_sent := v_sent + 1;
  end loop;
  update v2.onthi_assignments set remind_log = v_log where id = g.id;
  return jsonb_build_object('sent', v_sent, 'skipped', v_skip);
end $$;

-- Học sinh (thay bản SQL 27): hạn hiển thị là hạn riêng của em nếu có; bỏ bài quá hạn (theo hạn của em) hơn 14 ngày.
create or replace function v2.onthi_my_assignments() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_grade smallint := v2._onthi_require_student(); v_uid uuid := auth.uid();
begin
  return coalesce((
    with mine as (
      select g, v2._onthi_asg_state(g, v_uid) as st, v2._onthi_due_of(g, v_uid) as due
      from v2.onthi_assignments g
      where g.grade = v_grade and v2._onthi_asg_targeted(g, v_uid)
    )
    select jsonb_agg(jsonb_build_object('assignment', v2.jsonb_compact(jsonb_build_object(
             'id', (m.g).id, 'title', (m.g).title, 'style', (m.g).style, 'grade', (m.g).grade, 'openAt', (m.g).open_at,
             'dueAt', m.due, 'maxAttempts', (m.g).max_attempts, 'unlock', (m.g).unlock, 'latePolicy', (m.g).late_policy,
             'createdByName', (select p.name from v2.profiles p where p.id = (m.g).created_by)))) || m.st
           order by case m.st ->> 'state' when 'open' then 0 when 'late' then 1 when 'upcoming' then 2 when 'done' then 3 else 4 end,
                    m.due nulls last, (m.g).open_at)
    from mine m
    where (m.due is null or m.due > now() - interval '14 days')
      and not (m.st ->> 'state' = 'done' and (m.g).due_at is null and (m.g).created_at < now() - interval '30 days')), '[]'::jsonb);
end $$;

-- Nhắc hạn lúc 19:00 (thay bản SQL 23): bài giảng như cũ + bài ôn thi sắp hết hạn (theo hạn của từng em) mà em chưa xong.
create or replace function v2._due_notify() returns int
language plpgsql security definer set search_path = v2, public as $$
declare
  r record; g v2.onthi_assignments; n int := 0; v_due timestamptz; v_st jsonb;
  v_end timestamptz := ((v2.today_vn() + 2)::timestamp) at time zone 'Asia/Ho_Chi_Minh';
begin
  for r in
    select a.id, a.title, a.class_id, a.target_id, a.due_at, s.sid
      from v2.assignments a
      cross join lateral unnest(case when cardinality(a.student_ids) > 0
                                     then (select coalesce(array_agg(x::uuid), '{}') from unnest(a.student_ids) x where x ~ '^[0-9a-fA-F-]{36}$')
                                     else v2._ph_students(a.class_id) end) as s(sid)
     where a.target_type = 'lesson' and a.due_at > now() and a.due_at <= v_end and a.open_at <= now()
       and not exists (select 1 from v2.lesson_progress lp where lp.user_id = s.sid and lp.lesson_id = a.target_id and lp.completed_at is not null)
  loop
    if not v2._once('due:' || r.id || ':' || r.sid) then continue; end if;
    perform v2._notify(array[r.sid], 'hs-han-bai', 'Sắp hết hạn: ' || r.title,
                       'Hạn ' || to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || '. Em làm nốt nhé!', '/bai/' || r.target_id,
                       jsonb_build_object('assignmentId', r.id), false, null, null, true);
    if v2._ps_mode(r.class_id, 'assignments') = 'auto' then
      perform v2._notify(v2._ph_guardians(array[r.sid]), 'ph-han-bai', v2._ph_name(r.sid) || ' chưa xong bài: ' || r.title,
                         'Hạn ' || to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || '.', '/phu-huynh',
                         jsonb_build_object('studentId', r.sid, 'assignmentId', r.id), false, null, null, true);
    end if;
    n := n + 1;
  end loop;

  begin
    for g in select * from v2.onthi_assignments x where x.due_at is not null and x.open_at <= now() and x.due_at > now() - interval '60 days' loop
      for r in select y.student_id as sid, y.class_id from v2._onthi_asg_students(g) y loop
        v_due := v2._onthi_due_of(g, r.sid);
        if not (v_due > now() and v_due <= v_end) then continue; end if;
        v_st := v2._onthi_asg_state(g, r.sid);
        if v_st ->> 'state' not in ('open', 'late') then continue; end if;
        if not v2._once('due-ot:' || g.id || ':' || r.sid || ':' || v_due) then continue; end if;
        perform v2._notify(array[r.sid], 'hs-han-bai', 'Sắp hết hạn: ' || g.title,
                           'Hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || '. Còn '
                             || ((v_st ->> 'total')::int - (v_st ->> 'done')::int) || ' vòng chưa xong. Em làm tiếp nhé!',
                           '/on-thi/giao/' || g.id, jsonb_build_object('onthiAssignmentId', g.id), false, null, null, true);
        if g.notify_parents and v2._ps_mode(r.class_id, 'assignments') = 'auto' then
          perform v2._notify(v2._ph_guardians(array[r.sid]), 'ph-han-bai', v2._ph_name(r.sid) || ' chưa xong bài ôn thi: ' || g.title,
                             'Hạn ' || to_char(v_due at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || '.', '/phu-huynh',
                             jsonb_build_object('studentId', r.sid, 'onthiAssignmentId', g.id), false, null, null, true);
        end if;
        n := n + 1;
      end loop;
    end loop;
  exception when others then raise warning 'nhắc hạn (ôn thi): %', sqlerrm;
  end;
  return n;
end $$;

-- ---------- Quyền ----------
revoke execute on function v2._onthi_due_of(v2.onthi_assignments, uuid), v2._onthi_asg_may(v2.onthi_assignments, uuid),
  v2._onthi_asg_state(v2.onthi_assignments, uuid, timestamptz), v2._onthi_asg_json(v2.onthi_assignments), v2._due_notify()
  from public, anon, authenticated;
revoke execute on function v2.onthi_assign_extend(uuid, uuid[], timestamptz), v2.onthi_assign_remind(uuid, uuid[]),
  v2.onthi_assign_report(uuid), v2.onthi_my_assignments() from public, anon;
grant execute on function v2.onthi_assign_extend(uuid, uuid[], timestamptz), v2.onthi_assign_remind(uuid, uuid[]),
  v2.onthi_assign_report(uuid), v2.onthi_my_assignments() to authenticated;
