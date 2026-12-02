-- =============================================================================
-- OPEN-EDU · SQL 27 · Giao bài ôn thi — vòng ôn liên tục (docs/ON_THI.md, mục "Giao bài")
--   • v2.onthi_assignments  bài giao: chuỗi bài luyện (vòng 1, 2, …) cho cả lớp hoặc từng em; mở/hạn; số lần mỗi vòng;
--                            điều kiện mở vòng sau ('pass' đạt vòng trước | 'submit' chỉ cần nộp); quá hạn cho làm / khóa;
--                            báo phụ huynh; lượt làm thêm từng em (extra).
--   • v2.onthi_attempts.assignment_id  lần làm thuộc bài giao nào.
--   • onthi_start(p_set, p_assignment)  làm theo bài giao (thay hàm onthi_start(uuid) của SQL 26).
--   • Thông báo: HS 'hs-bai-moi' khi được giao; phụ huynh 'ph-on-thi' khi giao và khi con nộp mỗi vòng
--     (nếu bài giao bật "báo phụ huynh" và lớp để chế độ chia sẻ "Bài được giao" = tự động).
-- Học sinh KHÔNG đọc/ghi trực tiếp bảng: mọi thao tác qua RPC security definer. Cần đã chạy SQL 26.
-- Chạy lại nhiều lần được.
-- =============================================================================

-- ---------- 1. Bảng ----------
create table if not exists v2.onthi_assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  style text not null check (style in ('tn', 'vio')),
  grade smallint not null check (grade between 1 and 5),
  set_ids uuid[] not null check (cardinality(set_ids) between 1 and 20),
  targets jsonb not null check (jsonb_typeof(targets) = 'array'),
  open_at timestamptz not null default now(),
  due_at timestamptz,
  max_attempts int not null default 0 check (max_attempts between 0 and 20),
  unlock text not null default 'pass' check (unlock in ('pass', 'submit')),
  late_policy text not null default 'allow' check (late_policy in ('allow', 'lock')),
  notify_parents boolean not null default true,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_by uuid references v2.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint onthi_assignments_due_check check (due_at is null or due_at > open_at)
);
create index if not exists onthi_assignments_grade_idx on v2.onthi_assignments (grade, style, created_at desc);

alter table v2.onthi_attempts add column if not exists assignment_id uuid references v2.onthi_assignments (id) on delete set null;
create index if not exists onthi_attempts_asg_idx on v2.onthi_attempts (assignment_id, student_id, set_id) where assignment_id is not null;

alter table v2.onthi_assignments enable row level security;
revoke all on v2.onthi_assignments from anon, authenticated;
grant all on v2.onthi_assignments to service_role;

-- ---------- 2. Hàm phụ ----------
-- Học sinh được giao (kèm lớp). studentIds rỗng = cả lớp (kể cả em vào lớp sau).
create or replace function v2._onthi_asg_students(g v2.onthi_assignments)
returns table (student_id uuid, class_id text)
language sql stable security definer set search_path = v2, public as $$
  select distinct on (x.sid) x.sid, x.cid
  from (
    select s.sid, t ->> 'classId' as cid
    from jsonb_array_elements(g.targets) t
    cross join lateral v2._class_student_ids(t ->> 'classId') as s(sid)
    where jsonb_array_length(coalesce(t -> 'studentIds', '[]'::jsonb)) = 0 or (t -> 'studentIds') ? s.sid::text
  ) x
  order by x.sid, x.cid
$$;

create or replace function v2._onthi_asg_targeted(g v2.onthi_assignments, p_user uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2._onthi_asg_students(g) x where x.student_id = p_user)
$$;

-- Thầy/cô xem được: người giao, quản trị, hoặc dạy một lớp được giao.
create or replace function v2._onthi_asg_can_see(g v2.onthi_assignments) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select v2.is_admin() or g.created_by = auth.uid()
      or exists (select 1 from jsonb_array_elements(g.targets) t where v2.is_teacher_of_class(t ->> 'classId'))
$$;

-- Tiến độ của một em: { rounds: [...], done, total, state }. Bản TS tương đương: assignProgress (packages/data/src/onthi/scoring.ts).
--   Vòng 1 luôn mở; vòng k mở khi vòng k-1 "xong" ('pass': điểm tốt nhất ≥ mức đạt; 'submit': đã nộp ≥ 1 lần).
--   Mỗi vòng tối đa max_attempts + extra[em] lần (0 = không giới hạn). Quá hạn + 'lock' → khóa (lần đang làm dở vẫn làm tiếp).
create or replace function v2._onthi_asg_state(g v2.onthi_assignments, p_user uuid, p_now timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_before boolean := p_now < g.open_at;
  v_over boolean := g.due_at is not null and p_now > g.due_at;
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
  return jsonb_build_object('rounds', v_rounds, 'done', v_done_n, 'total', v_total,
    'state', case when v_before then 'upcoming'
                  when v_total > 0 and v_done_n = v_total then 'done'
                  when v_over then case when g.late_policy = 'lock' then 'closed' else 'late' end
                  else 'open' end);
end $$;

create or replace function v2._onthi_asg_json(g v2.onthi_assignments) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', g.id, 'title', g.title, 'style', g.style, 'grade', g.grade, 'setIds', to_jsonb(g.set_ids), 'targets', g.targets,
    'openAt', g.open_at, 'dueAt', g.due_at, 'maxAttempts', g.max_attempts, 'unlock', g.unlock, 'latePolicy', g.late_policy,
    'notifyParents', g.notify_parents, 'extra', g.extra, 'createdBy', g.created_by,
    'createdByName', (select p.name from v2.profiles p where p.id = g.created_by), 'createdAt', g.created_at))
$$;

-- Tóm tắt cho danh sách của thầy/cô: số em được giao, số em xong mọi vòng.
create or replace function v2._onthi_asg_summary(g v2.onthi_assignments) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2._onthi_asg_json(g) || jsonb_build_object(
    'students', (select count(*) from v2._onthi_asg_students(g)),
    'completed', (select count(*) from v2._onthi_asg_students(g) x where v2._onthi_asg_state(g, x.student_id) ->> 'state' = 'done'))
$$;

-- Kết quả một lần đã nộp — thêm assignmentId (thay bản của SQL 26).
create or replace function v2._onthi_result_json(a v2.onthi_attempts, p_new_best boolean default null) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'attemptId', a.id, 'setId', s.id, 'assignmentId', a.assignment_id, 'style', s.style, 'title', s.title, 'score', a.score,
    'maxScore', a.max_score, 'passScore', s.pass_score, 'passed', coalesce(a.score, 0) >= s.pass_score, 'correct', a.correct,
    'wrong', a.wrong, 'skipped', a.skipped, 'durationMs', a.duration_ms, 'submittedAt', a.submitted_at, 'items', coalesce(a.results, '[]'::jsonb),
    'responses', coalesce((select jsonb_object_agg(x.item_id, x.response) from v2.onthi_answers x where x.attempt_id = a.id), '{}'::jsonb),
    'keys', case when s.reveal_answers then coalesce((select jsonb_object_agg(k.item_id, k.key) from v2.item_keys k where k.item_id = any (s.item_ids)), '{}'::jsonb) end,
    'best', (select b.score from v2._onthi_best(s.id, a.student_id) b),
    'newBest', coalesce(p_new_best, false)))
  from v2.onthi_sets s where s.id = a.set_id
$$;

-- ---------- 3. Thầy/cô ----------
create or replace function v2.onthi_assign_save(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_id uuid := v2.try_uuid(p ->> 'id');
  v_old v2.onthi_assignments;
  v_row v2.onthi_assignments;
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_style text := p ->> 'style';
  v_grade int := v2.try_int(p ->> 'grade');
  v_sets uuid[];
  v_targets jsonb := '[]'::jsonb;
  v_open timestamptz;
  v_due timestamptz;
  v_max int := coalesce(v2.try_int(p ->> 'maxAttempts'), 0);
  v_unlock text := coalesce(nullif(p ->> 'unlock', ''), 'pass');
  v_late text := coalesce(nullif(p ->> 'latePolicy', ''), 'allow');
  v_notify boolean := coalesce((p ->> 'notifyParents')::boolean, true);
  t jsonb;
  v_cls text;
  v_cgrade int;
  v_ids text[];
  v_bad text;
  st v2.onthi_sets;
begin
  perform v2._onthi_require_staff();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Bài giao không hợp lệ.' using errcode = '22023'; end if;
  if length(v_title) not between 1 and 120 then raise exception 'Tên bài giao từ 1 đến 120 kí tự.' using errcode = '22023'; end if;
  if v_style is null or v_style not in ('tn', 'vio') then raise exception 'Kiểu bài giao chỉ là "tn" hoặc "vio".' using errcode = '22023'; end if;
  if v_grade is null or v_grade not between 1 and 5 then raise exception 'Khối lớp phải từ 1 đến 5.' using errcode = '22023'; end if;

  -- Các vòng
  if jsonb_typeof(p -> 'setIds') is distinct from 'array' then raise exception 'Chọn ít nhất một bài luyện (vòng 1).' using errcode = '22023'; end if;
  select array_agg(v2.try_uuid(x) order by o) into v_sets from jsonb_array_elements_text(p -> 'setIds') with ordinality as u(x, o);
  v_sets := coalesce(v_sets, '{}');
  if cardinality(v_sets) not between 1 and 20 then raise exception 'Bài giao có từ 1 đến 20 vòng.' using errcode = '22023'; end if;
  if array_position(v_sets, null) is not null then raise exception 'Có bài luyện không hợp lệ.' using errcode = '22023'; end if;
  if (select count(distinct x) from unnest(v_sets) x) <> cardinality(v_sets) then raise exception 'Một bài luyện chỉ dùng cho một vòng.' using errcode = '22023'; end if;
  for st in select s.* from unnest(v_sets) u(sid) left join v2.onthi_sets s on s.id = u.sid loop
    if st.id is null then raise exception 'Có bài luyện không còn nữa.' using errcode = '22023'; end if;
    if st.grade <> v_grade or st.style <> v_style then
      raise exception 'Bài "%" không cùng kiểu, cùng khối với bài giao.', st.title using errcode = '22023';
    end if;
  end loop;

  -- Đối tượng giao
  if jsonb_typeof(p -> 'targets') is distinct from 'array' or jsonb_array_length(p -> 'targets') = 0 then
    raise exception 'Chọn lớp hoặc học sinh được giao.' using errcode = '22023';
  end if;
  if jsonb_array_length(p -> 'targets') > 20 then raise exception 'Tối đa 20 lớp một lần giao.' using errcode = '22023'; end if;
  for t in select x from jsonb_array_elements(p -> 'targets') x loop
    v_cls := t ->> 'classId';
    select c.grade into v_cgrade from v2.classes c where c.id = v_cls;
    if not found then raise exception 'Không tìm thấy lớp được giao.' using errcode = '22023'; end if;
    if v_cgrade is distinct from v_grade then raise exception 'Chỉ giao cho các lớp %.', v_grade using errcode = '22023'; end if;
    if not v2.is_teacher_of_class(v_cls) then
      raise exception 'Thầy/cô chưa dạy lớp %.', (select c.name from v2.classes c where c.id = v_cls) using errcode = '42501';
    end if;
    if v_targets @> jsonb_build_array(jsonb_build_object('classId', v_cls)) then raise exception 'Mỗi lớp chỉ chọn một lần.' using errcode = '22023'; end if;
    if jsonb_typeof(coalesce(t -> 'studentIds', '[]'::jsonb)) <> 'array' then raise exception 'Danh sách học sinh không hợp lệ.' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x order by x), '{}') into v_ids from jsonb_array_elements_text(coalesce(t -> 'studentIds', '[]'::jsonb)) x;
    if cardinality(v_ids) > 60 then raise exception 'Tối đa 60 học sinh mỗi lớp.' using errcode = '22023'; end if;
    select x into v_bad from unnest(v_ids) x
    where v2.try_uuid(x) is null or not exists (select 1 from v2._class_student_ids(v_cls) s where s = v2.try_uuid(x))
    limit 1;
    if v_bad is not null then raise exception 'Có học sinh không thuộc lớp %.', (select c.name from v2.classes c where c.id = v_cls) using errcode = '22023'; end if;
    v_targets := v_targets || jsonb_build_array(jsonb_build_object('classId', v_cls, 'studentIds', to_jsonb(v_ids)));
  end loop;

  -- Thời gian, lượt, điều kiện
  begin
    v_open := coalesce(nullif(p ->> 'openAt', '')::timestamptz, now());
    v_due := nullif(p ->> 'dueAt', '')::timestamptz;
  exception when others then
    raise exception 'Thời điểm mở hoặc hạn nộp chưa hợp lệ.' using errcode = '22023';
  end;
  if v_due is not null and v_due <= v_open then raise exception 'Hạn nộp phải sau thời điểm mở.' using errcode = '22023'; end if;
  if v_max not between 0 and 20 then raise exception 'Số lần làm mỗi vòng từ 0 (không giới hạn) đến 20.' using errcode = '22023'; end if;
  if v_unlock not in ('pass', 'submit') then raise exception 'Điều kiện mở vòng không hợp lệ.' using errcode = '22023'; end if;
  if v_late not in ('allow', 'lock') then raise exception 'Cách xử lí quá hạn không hợp lệ.' using errcode = '22023'; end if;

  if v_id is not null then
    select * into v_old from v2.onthi_assignments where id = v_id;
    if v_old.id is null then raise exception 'Không tìm thấy bài giao này.' using errcode = 'P0002'; end if;
    if not (v2.is_admin() or v_old.created_by = auth.uid()) then
      raise exception 'Chỉ thầy/cô giao bài này mới sửa được.' using errcode = '42501';
    end if;
    update v2.onthi_assignments set title = v_title, style = v_style, grade = v_grade, set_ids = v_sets, targets = v_targets,
      open_at = v_open, due_at = v_due, max_attempts = v_max, unlock = v_unlock, late_policy = v_late, notify_parents = v_notify,
      updated_at = now()
    where id = v_old.id returning * into v_row;
  else
    insert into v2.onthi_assignments (title, style, grade, set_ids, targets, open_at, due_at, max_attempts, unlock, late_policy, notify_parents, created_by)
    values (v_title, v_style, v_grade, v_sets, v_targets, v_open, v_due, v_max, v_unlock, v_late, v_notify, auth.uid())
    returning * into v_row;
  end if;
  return v2._onthi_asg_summary(v_row);
end $$;

create or replace function v2.onthi_assign_delete(p_id uuid) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare g v2.onthi_assignments;
begin
  perform v2._onthi_require_staff();
  select * into g from v2.onthi_assignments where id = p_id;
  if g.id is null then return; end if;
  if not (v2.is_admin() or g.created_by = auth.uid()) then raise exception 'Chỉ thầy/cô giao bài này mới xoá được.' using errcode = '42501'; end if;
  -- Bài làm vẫn giữ (assignment_id → null): tính vào luyện tự do.
  delete from v2.onthi_assignments where id = p_id;
end $$;

create or replace function v2.onthi_assign_list(p_style text default null, p_grade int default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._onthi_require_staff();
  return coalesce((
    select jsonb_agg(v2._onthi_asg_summary(g) order by g.created_at desc)
    from v2.onthi_assignments g
    where (p_style is null or g.style = p_style) and (p_grade is null or g.grade = p_grade) and v2._onthi_asg_can_see(g)), '[]'::jsonb);
end $$;

-- Người giao / quản trị: mọi em được giao. Thầy/cô khác: em ở các lớp mình dạy.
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
               'extra', coalesce(v2.try_int(g.extra ->> x.student_id::text), 0))) || v2._onthi_asg_state(g, x.student_id)
             order by c.name nulls last, p.name)
      from v2._onthi_asg_students(g) x
      join v2.profiles p on p.id = x.student_id
      left join v2.classes c on c.id = x.class_id
      where v_full or v2.is_teacher_of_class(x.class_id)), '[]'::jsonb));
end $$;

-- Cho em làm thêm p_add lượt (mỗi vòng). Chỉ có tác dụng khi bài giao giới hạn số lần.
create or replace function v2.onthi_assign_grant(p_id uuid, p_student uuid, p_add int default 1) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare g v2.onthi_assignments; v_cls text; v_n int;
begin
  perform v2._onthi_require_staff();
  select * into g from v2.onthi_assignments where id = p_id for update;
  if g.id is null or not v2._onthi_asg_can_see(g) then raise exception 'Không tìm thấy bài giao này.' using errcode = 'P0002'; end if;
  select x.class_id into v_cls from v2._onthi_asg_students(g) x where x.student_id = p_student;
  if v_cls is null then raise exception 'Em này không thuộc bài giao.' using errcode = '22023'; end if;
  if not (v2.is_admin() or g.created_by = auth.uid() or v2.is_teacher_of_class(v_cls)) then
    raise exception 'Thầy/cô chưa dạy lớp của em này.' using errcode = '42501';
  end if;
  v_n := greatest(0, least(20, coalesce(v2.try_int(g.extra ->> p_student::text), 0) + coalesce(p_add, 1)));
  update v2.onthi_assignments set extra = extra || jsonb_build_object(p_student::text, v_n), updated_at = now() where id = g.id returning * into g;
  return v2._onthi_asg_state(g, p_student);
end $$;

-- Các lần nộp của một em trong bài giao (thầy/cô xem bài làm; hoặc chính em).
create or replace function v2.onthi_assign_attempts(p_id uuid, p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare g v2.onthi_assignments; v_cls text;
begin
  perform v2._require_user();
  select * into g from v2.onthi_assignments where id = p_id;
  if g.id is null then raise exception 'Không tìm thấy bài giao này.' using errcode = 'P0002'; end if;
  if p_student <> auth.uid() then
    select x.class_id into v_cls from v2._onthi_asg_students(g) x where x.student_id = p_student;
    if not (v2.is_staff() and (v2.is_admin() or g.created_by = auth.uid() or v2.is_teacher_of_class(v_cls))) then
      raise exception 'Không xem được bài của bạn khác.' using errcode = '42501';
    end if;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'attemptId', a.id, 'setId', a.set_id, 'setTitle', s.title, 'score', a.score, 'maxScore', a.max_score,
      'passed', coalesce(a.score, 0) >= s.pass_score, 'correct', a.correct, 'wrong', a.wrong, 'skipped', a.skipped,
      'durationMs', a.duration_ms, 'submittedAt', a.submitted_at) order by a.submitted_at desc)
    from v2.onthi_attempts a join v2.onthi_sets s on s.id = a.set_id
    where a.assignment_id = g.id and a.student_id = p_student and a.status = 'submitted'), '[]'::jsonb);
end $$;

-- Xoá bài luyện: không cho xoá khi đang là một vòng của bài giao (thay bản của SQL 26).
create or replace function v2.onthi_set_delete(p_id uuid) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare v_old v2.onthi_sets; v_used text;
begin
  perform v2._onthi_require_staff();
  select * into v_old from v2.onthi_sets where id = p_id;
  if v_old.id is null then return; end if;
  if not (v2.is_admin() or v_old.created_by = auth.uid() or v_old.created_by is null) then
    raise exception 'Chỉ thầy/cô tạo bài này mới xoá được.' using errcode = '42501';
  end if;
  select g.title into v_used from v2.onthi_assignments g where p_id = any (g.set_ids) limit 1;
  if v_used is not null then
    raise exception 'Bài luyện đang là một vòng của bài giao "%". Thầy/cô xoá bài giao đó trước nhé.', v_used using errcode = 'P0001';
  end if;
  delete from v2.onthi_sets where id = p_id;
end $$;

-- ---------- 4. Học sinh ----------
-- Bài được giao cho em: đã mở hoặc sắp mở; bỏ bài quá hạn hơn 14 ngày và bài không hạn đã xong hơn 30 ngày.
create or replace function v2.onthi_my_assignments() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_grade smallint := v2._onthi_require_student(); v_uid uuid := auth.uid();
begin
  return coalesce((
    with mine as (
      select g, v2._onthi_asg_state(g, v_uid) as st
      from v2.onthi_assignments g
      where g.grade = v_grade and v2._onthi_asg_targeted(g, v_uid)
        and (g.due_at is null or g.due_at > now() - interval '14 days')
    )
    select jsonb_agg(jsonb_build_object('assignment', v2.jsonb_compact(jsonb_build_object(
             'id', (m.g).id, 'title', (m.g).title, 'style', (m.g).style, 'grade', (m.g).grade, 'openAt', (m.g).open_at,
             'dueAt', (m.g).due_at, 'maxAttempts', (m.g).max_attempts, 'unlock', (m.g).unlock, 'latePolicy', (m.g).late_policy,
             'createdByName', (select p.name from v2.profiles p where p.id = (m.g).created_by)))) || m.st
           order by case m.st ->> 'state' when 'open' then 0 when 'late' then 1 when 'upcoming' then 2 when 'done' then 3 else 4 end,
                    (m.g).due_at nulls last, (m.g).open_at)
    from mine m
    where not (m.st ->> 'state' = 'done' and (m.g).due_at is null and (m.g).created_at < now() - interval '30 days')), '[]'::jsonb);
end $$;

-- Mở bài (thay onthi_start(uuid) của SQL 26). p_assignment: làm theo bài được giao — bỏ qua "mở cho cả khối" và
-- "khóa theo thứ tự" của bài luyện; kiểm tra em được giao, vòng đã mở, còn lượt, còn hạn.
drop function if exists v2.onthi_start(uuid);
create or replace function v2.onthi_start(p_set uuid, p_assignment uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_grade smallint := v2._onthi_require_student();
  v_uid uuid := auth.uid();
  s v2.onthi_sets;
  a v2.onthi_attempts;
  g v2.onthi_assignments;
  v_lock text;
  v_st jsonb;
  v_round jsonb;
  v_need int;
begin
  if p_assignment is null then
    select * into s from v2.onthi_sets where id = p_set and status = 'published' and grade = v_grade;
    if s.id is null then
      -- Lần đang làm dở (vd bài giao) của bài chưa mở cho cả khối vẫn làm tiếp được.
      select st.* into s from v2.onthi_sets st
      where st.id = p_set and exists (select 1 from v2.onthi_attempts x where x.set_id = st.id and x.student_id = v_uid and x.status = 'in-progress');
    end if;
  else
    select * into g from v2.onthi_assignments where id = p_assignment;
    if g.id is null or g.grade <> v_grade or not (p_set = any (g.set_ids)) or not v2._onthi_asg_targeted(g, v_uid) then
      raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
    end if;
    select * into s from v2.onthi_sets where id = p_set;
  end if;
  if s.id is null then raise exception 'Không tìm thấy bài luyện này.' using errcode = 'P0002'; end if;

  select * into a from v2.onthi_attempts where set_id = s.id and student_id = v_uid and status = 'in-progress';
  if a.id is not null and now() > a.deadline_at + interval '30 seconds' then
    return jsonb_build_object('overdueAttemptId', a.id);
  end if;

  if g.id is not null and (a.id is null or a.assignment_id is distinct from g.id) then
    v_st := v2._onthi_asg_state(g, v_uid);
    select r into v_round from jsonb_array_elements(v_st -> 'rounds') r where r ->> 'setId' = s.id::text;
    if not coalesce((v_round ->> 'open')::boolean, false) then
      if v_st ->> 'state' = 'upcoming' then raise exception 'Bài này chưa mở.' using errcode = 'P0001'; end if;
      if v_st ->> 'state' = 'closed' then raise exception 'Đã hết hạn làm bài này.' using errcode = 'P0001'; end if;
      select min(o) into v_need from jsonb_array_elements(v_st -> 'rounds') with ordinality as r(x, o)
      where o < array_position(g.set_ids, s.id) and not (x ->> 'done')::boolean;
      if v_need is not null then raise exception 'Em cần hoàn thành vòng % trước nhé.', v_need using errcode = 'P0001'; end if;
      raise exception 'Em đã hết lượt làm vòng này. Em nhờ thầy/cô cho làm thêm nhé.' using errcode = 'P0001';
    end if;
    if a.id is not null and a.assignment_id is null then
      update v2.onthi_attempts set assignment_id = g.id where id = a.id returning * into a;
    end if;
  end if;

  if a.id is null then
    if g.id is null then
      v_lock := v2._onthi_locked_by(s, v_uid);
      if v_lock is not null then raise exception 'Em cần đạt bài "%" trước nhé.', v_lock using errcode = 'P0001'; end if;
    end if;
    insert into v2.onthi_attempts (set_id, student_id, started_at, deadline_at, assignment_id)
    values (s.id, v_uid, now(), now() + make_interval(mins => s.minutes), g.id)
    on conflict (set_id, student_id) where status = 'in-progress' do nothing
    returning * into a;
    if a.id is null then select * into a from v2.onthi_attempts where set_id = s.id and student_id = v_uid and status = 'in-progress'; end if;
  end if;
  return v2.jsonb_compact(jsonb_build_object(
    'attemptId', a.id, 'setId', s.id, 'assignmentId', a.assignment_id, 'style', s.style, 'title', s.title, 'minutes', s.minutes,
    'points', s.points, 'maxScore', cardinality(s.item_ids) * s.points, 'passScore', s.pass_score,
    'startedAt', a.started_at, 'deadlineAt', a.deadline_at, 'serverNow', now(),
    'items', coalesce((select jsonb_agg(v2.item_to_json(i, null, false) order by u.o)
                       from unnest(s.item_ids) with ordinality as u(iid, o) join v2.items i on i.id = u.iid), '[]'::jsonb),
    'answers', coalesce((select jsonb_object_agg(x.item_id, jsonb_build_object('response', x.response, 'ms', x.ms))
                         from v2.onthi_answers x where x.attempt_id = a.id), '{}'::jsonb)));
end $$;

-- ---------- 5. Thông báo ----------
create or replace function v2._trg_onthi_asg_notify() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare v_kids uuid[]; v_body text; r record;
begin
  begin
    select coalesce(array_agg(x.student_id), '{}') into v_kids from v2._onthi_asg_students(new) x;
    v_body := cardinality(new.set_ids) || ' vòng'
      || case when new.open_at > now() + interval '1 minute' then '. Mở lúc ' || to_char(new.open_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') else '' end
      || case when new.due_at is not null then '. Hạn: ' || to_char(new.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') else '' end || '.';
    perform v2._notify(v_kids, 'hs-bai-moi', 'Bài ôn thi mới: ' || new.title, v_body, '/on-thi/giao/' || new.id,
                       jsonb_build_object('onthiAssignmentId', new.id), false, null, case when new.open_at > now() then new.open_at end);
    if new.notify_parents then
      for r in select x.class_id, array_agg(x.student_id) as ids from v2._onthi_asg_students(new) x group by x.class_id loop
        if v2._ps_mode(r.class_id, 'assignments') = 'auto' then
          perform v2._notify(v2._ph_guardians(r.ids), 'ph-on-thi', 'Con có bài ôn thi mới: ' || new.title, v_body, '/phu-huynh',
                             jsonb_build_object('onthiAssignmentId', new.id));
        end if;
      end loop;
    end if;
  exception when others then raise warning 'thông báo (giao bài ôn thi): %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists onthi_assignments_notify on v2.onthi_assignments;
create trigger onthi_assignments_notify after insert on v2.onthi_assignments for each row execute function v2._trg_onthi_asg_notify();

-- Con nộp một vòng của bài giao → báo phụ huynh (gộp theo bài giao + em trong 12 giờ).
create or replace function v2._trg_onthi_round_notify() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare g v2.onthi_assignments; s v2.onthi_sets;
begin
  begin
    if new.assignment_id is null or new.status <> 'submitted' or old.status = 'submitted' then return null; end if;
    select * into g from v2.onthi_assignments where id = new.assignment_id;
    if g.id is null or not g.notify_parents then return null; end if;
    if v2._ps_mode(v2._class_of_student(new.student_id), 'assignments') <> 'auto' then return null; end if;
    select * into s from v2.onthi_sets where id = new.set_id;
    perform v2._notify(v2._ph_guardians(array[new.student_id]), 'ph-on-thi',
      v2._ph_name(new.student_id) || ' đã làm vòng ' || coalesce(array_position(g.set_ids, new.set_id), 1) || ': ' || g.title,
      s.title || ' — ' || trim_scale(coalesce(new.score, 0)) || '/' || trim_scale(coalesce(new.max_score, 0)) || ' điểm, '
        || case when coalesce(new.score, 0) >= s.pass_score then 'đạt' else 'chưa đạt' end || '.',
      '/phu-huynh', jsonb_build_object('studentId', new.student_id, 'onthiAssignmentId', g.id), false,
      'onthi:' || g.id || ':' || new.student_id);
  exception when others then raise warning 'thông báo (vòng ôn thi): %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists onthi_attempts_round_notify on v2.onthi_attempts;
create trigger onthi_attempts_round_notify after update of status on v2.onthi_attempts
  for each row execute function v2._trg_onthi_round_notify();

-- ---------- 6. Quyền ----------
revoke execute on function v2._onthi_asg_students(v2.onthi_assignments), v2._onthi_asg_targeted(v2.onthi_assignments, uuid),
  v2._onthi_asg_can_see(v2.onthi_assignments), v2._onthi_asg_state(v2.onthi_assignments, uuid, timestamptz),
  v2._onthi_asg_json(v2.onthi_assignments), v2._onthi_asg_summary(v2.onthi_assignments),
  v2._trg_onthi_asg_notify(), v2._trg_onthi_round_notify()
  from public, anon, authenticated;
revoke execute on function v2._onthi_result_json(v2.onthi_attempts, boolean) from public, anon, authenticated;
revoke execute on function v2.onthi_assign_save(jsonb), v2.onthi_assign_delete(uuid), v2.onthi_assign_list(text, int),
  v2.onthi_assign_report(uuid), v2.onthi_assign_grant(uuid, uuid, int), v2.onthi_assign_attempts(uuid, uuid),
  v2.onthi_my_assignments(), v2.onthi_start(uuid, uuid), v2.onthi_set_delete(uuid)
  from public, anon;
grant execute on function v2.onthi_assign_save(jsonb), v2.onthi_assign_delete(uuid), v2.onthi_assign_list(text, int),
  v2.onthi_assign_report(uuid), v2.onthi_assign_grant(uuid, uuid, int), v2.onthi_assign_attempts(uuid, uuid),
  v2.onthi_my_assignments(), v2.onthi_start(uuid, uuid), v2.onthi_set_delete(uuid)
  to authenticated;
