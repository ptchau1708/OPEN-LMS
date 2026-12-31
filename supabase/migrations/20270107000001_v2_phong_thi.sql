-- =============================================================================
-- OPEN-EDU · SQL 60 · Chế độ phòng thi: toàn màn hình, ghi lại lúc em rời bài, tắt trợ giúp AI — cần SQL 1–58.
--   Tài liệu: docs/PHONG_THI.md.
--
--   • Thầy/cô bật cho từng đề kiểm tra, từng bài giao. Bài đã giao từ trước không tự đổi (cột guard để trống = không bật).
--   • Máy em gửi các lần rời bài lên v2.guard_events. Em chỉ gửi thêm được: không xem bảng, không xoá, không đổi loại, không rút
--     ngắn thời gian. Thầy/cô xem qua guard_report.
--   • Em đang làm bài bật chế độ này thì máy chủ không cho dùng gợi ý AI ở bất cứ đâu trong app.
-- Chạy lại nhiều lần được.
-- =============================================================================

alter table v2.exams add column if not exists guard jsonb;
alter table v2.assignments add column if not exists guard jsonb;
alter table v2.onthi_assignments add column if not exists guard jsonb;

-- -----------------------------------------------------------------------------
-- 1. Cấu hình { on, maxLeaves, listen } — bản TS: readGuard (packages/contracts/src/guard.ts)
-- -----------------------------------------------------------------------------
create or replace function v2._guard_norm(p jsonb) returns jsonb
language sql immutable set search_path = v2, public as $$
  select case when jsonb_typeof(p) = 'object' then jsonb_build_object(
    'on', coalesce(p -> 'on' = 'true'::jsonb, false),
    'maxLeaves', greatest(0, least(50, coalesce(v2.try_int(p ->> 'maxLeaves'), 0))),
    'listen', coalesce(p -> 'listen' <> 'false'::jsonb, true)) end
$$;
create or replace function v2._guard_is_on(p jsonb) returns boolean
language sql immutable set search_path = v2, public as $$ select coalesce(p -> 'on' = 'true'::jsonb, false) $$;

-- Gói câu hỏi bật chế độ này thì không gửi gợi ý xuống máy em.
create or replace function v2._trg_guard_norm() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  new.guard := v2._guard_norm(new.guard);
  if tg_table_name = 'assignments' then
    if new.target_type = 'qpack' and v2._guard_is_on(new.guard) then
      new.settings := coalesce(new.settings, '{}'::jsonb) || '{"showHints": false}'::jsonb;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists assignments_guard on v2.assignments;
create trigger assignments_guard before insert or update on v2.assignments for each row execute function v2._trg_guard_norm();
drop trigger if exists exams_guard on v2.exams;
create trigger exams_guard before insert or update on v2.exams for each row execute function v2._trg_guard_norm();

-- -----------------------------------------------------------------------------
-- 2. Bảng: chỉ các hàm ở dưới đọc, ghi
-- -----------------------------------------------------------------------------
create table if not exists v2.guard_events (
  id bigint generated always as identity primary key,
  work text not null check (work in ('exam', 'asg', 'onthi')),
  given_id text not null,
  attempt_id uuid,
  part smallint,                                                      -- lần làm thứ mấy, hoặc vòng thứ mấy (ôn thi)
  student_id uuid not null references v2.profiles (id) on delete cascade,
  cid text not null check (length(cid) between 8 and 40),             -- mã do máy em đặt: gửi lại vẫn là một lần
  kind text not null check (kind in ('hidden', 'blur', 'left', 'picker', 'fullscreen-exit', 'no-fullscreen', 'copy')),
  at timestamptz not null,
  away_ms int check (away_ms between 0 and 86400000),
  item_id text check (length(item_id) <= 128),
  made_at timestamptz not null default now(),
  unique (student_id, cid)
);
create index if not exists guard_events_work_idx on v2.guard_events (work, given_id, student_id);

-- Em mở bài lúc nào, còn làm không: để biết khi nào phải tắt AI.
create table if not exists v2.guard_seen (
  student_id uuid not null references v2.profiles (id) on delete cascade,
  work text not null check (work in ('exam', 'asg', 'onthi')),
  given_id text not null,
  attempt_id uuid,
  seen_at timestamptz not null default now(),
  done_at timestamptz,
  primary key (student_id, work, given_id)
);

alter table v2.guard_events enable row level security;
alter table v2.guard_seen enable row level security;
revoke all on v2.guard_events, v2.guard_seen from public, anon, authenticated;
grant all on v2.guard_events, v2.guard_seen to service_role;

-- Xoá đề, xoá bài giao thì xoá luôn phần ghi này.
create or replace function v2._trg_guard_cleanup() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  delete from v2.guard_events where work = tg_argv[0] and given_id = old.id::text;
  delete from v2.guard_seen where work = tg_argv[0] and given_id = old.id::text;
  return old;
end $$;
drop trigger if exists exams_guard_gone on v2.exams;
create trigger exams_guard_gone after delete on v2.exams for each row execute function v2._trg_guard_cleanup('exam');
drop trigger if exists assignments_guard_gone on v2.assignments;
create trigger assignments_guard_gone after delete on v2.assignments for each row execute function v2._trg_guard_cleanup('asg');
drop trigger if exists onthi_assignments_guard_gone on v2.onthi_assignments;
create trigger onthi_assignments_guard_gone after delete on v2.onthi_assignments for each row execute function v2._trg_guard_cleanup('onthi');

-- -----------------------------------------------------------------------------
-- 3. Học sinh: mở bài, gửi các lần rời bài
-- -----------------------------------------------------------------------------
-- Bài này có phải của em không, đang bật gì, lần làm nào. Có lần làm thì lần đó phải là của chính em.
create or replace function v2_private.guard_run(p_work text, p_id text, p_attempt uuid, p_user uuid,
  out cfg jsonb, out part int, out began timestamptz, out ended timestamptz)
language plpgsql stable security definer set search_path = v2, public as $$
declare e v2.exams; g v2.onthi_assignments; a v2.assignments; v_ok boolean := false; v_set uuid; v_dead timestamptz;
begin
  if p_work = 'exam' then
    select * into e from v2.exams where id = p_id;
    cfg := e.guard;
    if p_attempt is null then v_ok := e.id is not null and v2._exam_applies(e, p_user);
    else
      select x.attempt_no, x.started_at, x.submitted_at, x.deadline_at into part, began, ended, v_dead from v2.exam_attempts x where x.id = p_attempt and x.student_id = p_user and x.exam_id = p_id;
      v_ok := found;
    end if;
  elsif p_work = 'onthi' then
    select * into g from v2.onthi_assignments where id = v2.try_uuid(p_id);
    cfg := g.guard;
    if p_attempt is null then v_ok := g.id is not null and v2._onthi_asg_targeted(g, p_user);
    else
      select x.set_id, x.started_at, x.submitted_at, x.deadline_at into v_set, began, ended, v_dead from v2.onthi_attempts x where x.id = p_attempt and x.student_id = p_user and x.assignment_id = g.id;
      v_ok := found;
      part := array_position(g.set_ids, v_set);
    end if;
  elsif p_work = 'asg' then
    select * into a from v2.assignments where id = p_id;
    cfg := a.guard;
    if p_attempt is null then
      v_ok := a.id is not null and a.withdrawn is null and exists (select 1 from v2.class_ids_of(p_user) c where c = a.class_id)
        and (cardinality(a.student_ids) = 0 or p_user::text = any (a.student_ids));
    else
      select x.attempt_no, x.started_at, x.submitted_at, x.deadline_at into part, began, ended, v_dead from v2.qpack_attempts x where x.id = p_attempt and x.student_id = p_user and x.assignment_id = p_id;
      v_ok := found;
    end if;
  end if;
  if not v_ok then raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002'; end if;
  if ended is null and v_dead < now() then ended := v_dead; end if;
  if not v2._guard_is_on(cfg) then cfg := null; end if;
end $$;

create or replace function v2_private.guard_cap(p_ms numeric, p_at timestamptz, p_to timestamptz) returns int
language sql immutable set search_path = v2, public as $$
  select case when p_ms is not null then round(greatest(0, least(p_ms, extract(epoch from (p_to - p_at)) * 1000 + 5000)))::int end
$$;

create or replace function v2_private.guard_mark(p_work text, p_id text, p_attempt uuid, p_user uuid, p_done boolean default false) returns void
language sql volatile security definer set search_path = v2, public as $$
  insert into v2.guard_seen as s (student_id, work, given_id, attempt_id, done_at) values (p_user, p_work, p_id, p_attempt, case when p_done then now() end)
  on conflict (student_id, work, given_id) do update set attempt_id = excluded.attempt_id, seen_at = now(), done_at = coalesce(s.done_at, excluded.done_at)
$$;

-- p_enter: em vào làm (không phải chỉ xem trang giới thiệu).
create or replace function v2.guard_state(p_work text, p_id text, p_attempt uuid default null, p_enter boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare r record;
begin
  perform v2._require_user();
  select * into r from v2_private.guard_run(p_work, p_id, p_attempt, auth.uid());
  if r.cfg is null then return jsonb_build_object('settings', null, 'serverNow', now(), 'events', '[]'::jsonb); end if;
  if p_enter and r.ended is null then perform v2_private.guard_mark(p_work, p_id, p_attempt, auth.uid()); end if;
  return jsonb_build_object('settings', r.cfg, 'serverNow', now(),
    'done', p_attempt is null and exists (select 1 from v2.guard_seen s where s.student_id = auth.uid() and s.work = p_work and s.given_id = p_id and s.done_at is not null),
    'events', coalesce((select jsonb_agg(jsonb_build_object('cid', x.cid, 'kind', x.kind, 'at', x.at, 'awayMs', x.away_ms, 'itemId', x.item_id) order by x.at)
                        from v2.guard_events x where x.student_id = auth.uid() and x.work = p_work and x.given_id = p_id and x.attempt_id is not distinct from p_attempt), '[]'::jsonb));
end $$;

-- Giờ ghi lấy theo máy chủ làm mốc: không nhận giờ trước khi mở bài hay sau lúc này. Đã nộp thì còn nhận thêm 10 phút (mạng chậm).
create or replace function v2.guard_log(p_work text, p_id text, p_attempt uuid default null, p_events jsonb default '[]'::jsonb, p_done boolean default false) returns int
language plpgsql volatile security definer set search_path = v2, public as $$
declare r record; x jsonb; v_at timestamptz; v_away numeric; v_from timestamptz; v_to timestamptz; v_have int; n int := 0; k int;
begin
  if v2._require_user() <> 'student' then raise exception 'Trang này dành cho học sinh.' using errcode = '42501'; end if;
  if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) > 300 then raise exception 'Dữ liệu không hợp lệ.' using errcode = '22023'; end if;
  select * into r from v2_private.guard_run(p_work, p_id, p_attempt, auth.uid());
  if r.cfg is null or r.ended < now() - interval '10 minutes' then return 0; end if;
  v_from := coalesce(r.began, now() - interval '2 days');
  v_to := least(now(), coalesce(r.ended, now()));
  select count(*) into v_have from v2.guard_events e where e.student_id = auth.uid() and e.work = p_work and e.given_id = p_id and e.attempt_id is not distinct from p_attempt;
  for x in select v from jsonb_array_elements(p_events) v loop
    if jsonb_typeof(x) <> 'object' or coalesce(length(x ->> 'cid'), 0) not between 8 and 40
       or coalesce(x ->> 'kind', '') not in ('hidden', 'blur', 'left', 'picker', 'fullscreen-exit', 'no-fullscreen', 'copy') then continue; end if;
    begin v_at := (x ->> 'at')::timestamptz; exception when others then v_at := null; end;
    if v_at is null then continue; end if;
    v_at := greatest(v_from, least(v_to, v_at));
    v_away := case when jsonb_typeof(x -> 'awayMs') = 'number' then greatest(0, least((x ->> 'awayMs')::numeric, 86400000)) end;
    -- Đã có: chỉ kéo dài thời gian rời (không dài hơn thực tế, tính từ giờ đã ghi), không đổi gì khác.
    update v2.guard_events e set away_ms = v2_private.guard_cap(v_away, e.at, v_to)
     where e.student_id = auth.uid() and e.cid = x ->> 'cid' and e.work = p_work and e.given_id = p_id and v2_private.guard_cap(v_away, e.at, v_to) > coalesce(e.away_ms, -1);
    get diagnostics k = row_count;
    if k = 0 and v_have < 300 then
      insert into v2.guard_events (work, given_id, attempt_id, part, student_id, cid, kind, at, away_ms, item_id)
      values (p_work, p_id, p_attempt, r.part, auth.uid(), x ->> 'cid', x ->> 'kind', v_at, v2_private.guard_cap(v_away, v_at, v_to), left(nullif(x ->> 'itemId', ''), 128))
      on conflict (student_id, cid) do nothing;
      get diagnostics k = row_count;
      v_have := v_have + k;
    end if;
    n := n + k;
  end loop;
  if r.ended is null then perform v2_private.guard_mark(p_work, p_id, p_attempt, auth.uid(), p_done and p_attempt is null); end if;
  return n;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Thầy/cô: các lần rời bài của từng em { mã em: [ ... ] }
-- -----------------------------------------------------------------------------
create or replace function v2.guard_report(p_work text, p_id text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_ok boolean := false; v_all boolean := true; a v2.assignments; g v2.onthi_assignments;
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô xem được.' using errcode = '42501'; end if;
  if p_work = 'exam' then v_ok := v2.is_exam_teacher(p_id);
  elsif p_work = 'asg' then
    select * into a from v2.assignments where id = p_id;
    v_ok := a.id is not null and v2._qpack_can_see(a);
  elsif p_work = 'onthi' then
    select * into g from v2.onthi_assignments where id = v2.try_uuid(p_id);
    v_ok := g.id is not null and v2._onthi_asg_can_see(g);
    v_all := v2.is_admin() or g.created_by = auth.uid();  -- giao nhiều lớp: thầy/cô khác chỉ xem lớp mình dạy
  end if;
  if not coalesce(v_ok, false) then raise exception 'Không tìm thấy bài này, hoặc thầy/cô không dạy lớp này.' using errcode = 'P0002'; end if;
  return coalesce((
    select jsonb_object_agg(t.student_id, t.list) from (
      select e.student_id, jsonb_agg(jsonb_build_object('cid', e.cid, 'kind', e.kind, 'at', e.at, 'awayMs', e.away_ms, 'itemId', e.item_id, 'attemptId', e.attempt_id, 'part', e.part) order by e.at) as list
      from v2.guard_events e
      where e.work = p_work and e.given_id = p_id and (v_all or v2.is_teacher_of_student(e.student_id))
      group by e.student_id) t), '{}'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Tắt trợ giúp AI khi em đang làm bài
-- -----------------------------------------------------------------------------
-- Đang làm = lần làm chưa nộp, chưa hết giờ; hoặc bài không có giờ nộp mà em mới mở, hay máy em còn báo, trong 10 phút qua. p_item: câu nằm trong gói đang
-- làm dở thì khoá dù em đã đóng bài.
create or replace function v2.guard_ai_off(p_user uuid, p_item text default null, p_bucket text default 'hint') returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (
    select 1 from (
      select e.guard from v2.exam_attempts a join v2.exams e on e.id = a.exam_id
       where a.student_id = p_user and a.status = 'in-progress' and a.deadline_at > now()
      union all
      select g.guard from v2.onthi_attempts a join v2.onthi_assignments g on g.id = a.assignment_id
       where a.student_id = p_user and a.status = 'in-progress' and a.deadline_at > now()
      union all
      select x.guard from v2.qpack_attempts a join v2.assignments x on x.id = a.assignment_id
       where a.student_id = p_user and a.status = 'in-progress' and (a.deadline_at > now() or (a.deadline_at is null and (p_item = any (a.item_ids) or a.started_at > now() - interval '10 minutes')))
      union all
      select x.guard from v2.guard_seen s join v2.assignments x on x.id = s.given_id
       where s.student_id = p_user and s.work = 'asg' and s.done_at is null and s.seen_at > now() - interval '10 minutes'
         and not exists (select 1 from v2.qpack_attempts q where q.id = s.attempt_id and q.status <> 'in-progress')
    ) t
    where v2._guard_is_on(t.guard) and (p_bucket <> 'speak' or t.guard -> 'listen' = 'false'::jsonb))
$$;

-- Mọi việc AI đều lấy lượt ở đây trước (thân hàm như SQL 52).
create or replace function v2.ai_quota_take(p_user uuid, p_bucket text, p_limit int) returns int
language plpgsql security definer set search_path = v2, public as $$
declare
  v_count int; v_role text := (select p.role from v2.profiles p where p.id = p_user); v_limit int; v_set int;
begin
  -- Em đang làm bài ở chế độ phòng thi (SQL 60): không gợi ý; giọng đọc AI chỉ khi thầy/cô cho nghe đọc đề.
  if v_role = 'student' and p_bucket in ('hint', 'encourage', 'speak') and v2.guard_ai_off(p_user, null, p_bucket) then
    raise exception 'Em đang làm bài ở chế độ phòng thi nên chưa dùng trợ giúp AI được nhé.' using errcode = '42501';
  end if;
  -- Học sinh: chỉ phần gợi ý; bài nộp vẫn được chấm. Giáo viên: soạn, chấm, đọc bằng AI.
  if (v_role = 'teacher' or p_bucket = 'hint') and v2._access_off(p_user, 'ai') then
    raise exception '%', case when v_role = 'teacher' then 'Quản trị chưa mở trợ giúp AI cho thầy/cô.' else 'Thầy/cô chưa mở gợi ý AI cho em.' end using errcode = '42501';
  end if;
  v_set := (select v2.try_int(s.data -> 'aiLimits' ->> case when p_bucket = 'grade' and v_role = 'student' then 'gradeHs' else p_bucket end) from v2.school_settings s where s.id);
  v_limit := coalesce(v_set, p_limit);
  if v_limit > 0 then
    insert into v2.ai_usage as u (user_id, day, bucket, count)
    values (p_user, v2.today_vn(), p_bucket, 1)
    on conflict (user_id, day, bucket) do update set count = u.count + 1, updated_at = now()
    where u.count < v_limit
    returning u.count into v_count;
  end if;
  -- Câu báo của máy chủ ghi mức gốc. Trường đặt mức riêng thì báo đúng mức của trường.
  if v_count is null and v_set is not null and p_bucket in ('generate', 'grade') then
    raise exception '%', case
      when v_set = 0 then case when p_bucket = 'generate' then 'Quản trị đang tắt phần soạn bài bằng AI.' when v_role = 'student' then 'Trường em chưa mở chấm bài bằng AI. Em nhờ thầy/cô chấm nhé.' else 'Quản trị đang tắt phần chấm bài bằng AI.' end
      when v_role = 'student' then 'Hôm nay em đã dùng hết ' || v_set || ' lượt chấm AI. Mai dùng tiếp nhé.'
      else 'Hôm nay thầy/cô đã dùng hết ' || v_set || ' lượt AI. Mai dùng tiếp nhé.' end using errcode = '22023';
  end if;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Gửi cấu hình kèm đề, bài giao (thân các hàm giữ nguyên, chỉ thêm guard)
-- -----------------------------------------------------------------------------
create or replace function v2._exam_public(e v2.exams) returns jsonb
language sql stable set search_path = v2, public as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'subject', e.subject, 'grade', e.grade, 'durationMin', e.duration_min,
    'openAt', e.open_at, 'closeAt', e.close_at, 'resultsPolicy', e.results_policy, 'releasedAt', e.released_at,
    'fullscreenPrompt', e.fullscreen_prompt, 'termId', e.term_id, 'guard', e.guard,
    'questions', (select count(*) from v2._exam_slots(e.paper, 'A')) + jsonb_array_length(coalesce(e.essays, '[]'::jsonb)))
$$;

create or replace function v2._onthi_asg_json(g v2.onthi_assignments) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', g.id, 'title', g.title, 'style', g.style, 'grade', g.grade, 'setIds', to_jsonb(g.set_ids), 'targets', g.targets,
    'openAt', g.open_at, 'dueAt', g.due_at, 'maxAttempts', g.max_attempts, 'unlock', g.unlock, 'latePolicy', g.late_policy,
    'notifyParents', g.notify_parents, 'extra', g.extra, 'dueExt', g.due_ext, 'createdBy', g.created_by,
    'createdByName', (select p.name from v2.profiles p where p.id = g.created_by), 'createdAt', g.created_at, 'withdrawnAt', g.withdrawn -> 'at', 'guard', g.guard))
$$;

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
  v_guard jsonb := v2._guard_norm(p -> 'guard');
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
      guard = case when p ? 'guard' then v_guard else guard end,
      updated_at = now()
    where id = v_old.id returning * into v_row;
  else
    insert into v2.onthi_assignments (title, style, grade, set_ids, targets, open_at, due_at, max_attempts, unlock, late_policy, notify_parents, guard, created_by)
    values (v_title, v_style, v_grade, v_sets, v_targets, v_open, v_due, v_max, v_unlock, v_late, v_notify, v_guard, auth.uid())
    returning * into v_row;
  end if;
  return v2._onthi_asg_summary(v_row);
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname in ('guard_state', 'guard_log', 'guard_report', 'guard_ai_off', 'ai_quota_take', '_trg_guard_norm', '_trg_guard_cleanup', '_guard_norm', '_guard_is_on'))
       or (n.nspname = 'v2_private' and p.proname in ('guard_run', 'guard_mark', 'guard_cap')) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.guard_state(text, text, uuid, boolean), v2.guard_log(text, text, uuid, jsonb, boolean), v2.guard_report(text, text) to authenticated;

notify pgrst, 'reload schema';
