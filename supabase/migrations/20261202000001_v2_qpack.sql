-- =============================================================================
-- OPEN-EDU · SQL 28 · Gói câu hỏi (docs/GOI_CAU_HOI.md)
--   • v2.qpacks          gói câu hỏi: tên chủ đề / bài / nhóm bài, môn, lớp, 1–3 mạch kiến thức, danh sách câu (id câu của
--                        ngân hàng — câu vẫn dùng riêng cho việc khác như trước).
--   • Giao gói ở trang Giao bài: v2.assignments.target_type = 'qpack', target_id = id gói, cài đặt ở cột settings
--     { timeLimitMin, maxAttempts, showHints, reveal: 'never' | 'each' | 'before-last' | 'after-all' }.
--   • v2.qpack_attempts / v2.qpack_answers  lần làm + câu trả lời (tự lưu). Điểm chỉ do Edge Function grade ghi
--     (qpack_record_results — service role), thang 10.
--   • v2.qpack_grants    lượt làm thêm thầy/cô cho từng em.
-- Học sinh KHÔNG đọc/ghi trực tiếp các bảng qpack_*: mọi thao tác qua RPC security definer.
-- Câu gửi cho HS không có đáp án và KHÔNG có lời giải; gợi ý chỉ khi bài giao cho xem gợi ý.
-- Đáp án + lời giải chỉ trả về khi được xem theo cài đặt (thầy/cô luôn xem được).
-- Chạy lại nhiều lần được.
-- =============================================================================

-- ---------- 1. Bài giao: thêm loại 'qpack' + cột settings ----------
do $$
begin
  alter table v2.assignments drop constraint if exists assignments_target_type_check;
  alter table v2.assignments add constraint assignments_target_type_check
    check (target_type in ('lesson', 'practice', 'package', 'qpack'));
end $$;
alter table v2.assignments add column if not exists settings jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'assignments_settings_chk') then
    alter table v2.assignments add constraint assignments_settings_chk check (settings is null or jsonb_typeof(settings) = 'object');
  end if;
end $$;

-- ---------- 2. Bảng ----------
create table if not exists v2.qpacks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 150),
  subject text not null check (length(subject) between 1 and 40),
  grade smallint not null check (grade between 1 and 5),
  topics text[] not null default '{}' check (cardinality(topics) <= 3),
  item_ids text[] not null check (cardinality(item_ids) between 1 and 100),
  note text check (note is null or length(note) <= 2000),
  created_by uuid references v2.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists qpacks_subject_grade_idx on v2.qpacks (subject, grade, updated_at desc);

create table if not exists v2.qpack_attempts (
  id uuid primary key default gen_random_uuid(),
  assignment_id text not null references v2.assignments (id) on delete cascade,
  pack_id uuid references v2.qpacks (id) on delete set null,
  student_id uuid not null references v2.profiles (id) on delete cascade,
  attempt_no int not null check (attempt_no between 1 and 100),
  item_ids text[] not null,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  status text not null default 'in-progress' check (status in ('in-progress', 'submitted')),
  score numeric(5, 2),
  correct int,
  wrong int,
  skipped int,
  duration_ms int,
  results jsonb
);
create unique index if not exists qpack_attempts_one_open on v2.qpack_attempts (assignment_id, student_id) where status = 'in-progress';
create unique index if not exists qpack_attempts_no on v2.qpack_attempts (assignment_id, student_id, attempt_no);

create table if not exists v2.qpack_answers (
  attempt_id uuid not null references v2.qpack_attempts (id) on delete cascade,
  item_id text not null,
  response jsonb,
  ms int not null default 0 check (ms >= 0),
  updated_at timestamptz not null default now(),
  primary key (attempt_id, item_id)
);

create table if not exists v2.qpack_grants (
  assignment_id text not null references v2.assignments (id) on delete cascade,
  student_id uuid not null references v2.profiles (id) on delete cascade,
  extra int not null default 0 check (extra between 0 and 20),
  primary key (assignment_id, student_id)
);

alter table v2.qpacks enable row level security;
alter table v2.qpack_attempts enable row level security;
alter table v2.qpack_answers enable row level security;
alter table v2.qpack_grants enable row level security;
revoke all on v2.qpacks, v2.qpack_attempts, v2.qpack_answers, v2.qpack_grants from anon, authenticated;
grant all on v2.qpacks, v2.qpack_attempts, v2.qpack_answers, v2.qpack_grants to service_role;

-- ---------- 3. Hàm phụ ----------
-- Cài đặt chuẩn hoá (mặc định: 20 phút, 5 lần, cho gợi ý, xem đáp án trước lần cuối). Sai → báo lỗi.
create or replace function v2._qpack_norm_settings(p jsonb) returns jsonb
language plpgsql immutable set search_path = v2, public as $$
declare
  v_t int := coalesce(v2.try_int(p ->> 'timeLimitMin'), 20);
  v_m int := coalesce(v2.try_int(p ->> 'maxAttempts'), 5);
  v_h boolean := coalesce((p ->> 'showHints')::boolean, true);
  v_r text := coalesce(nullif(p ->> 'reveal', ''), 'before-last');
begin
  if v_t not between 0 and 180 then raise exception 'Thời gian mỗi lần làm từ 0 (không giới hạn) đến 180 phút.' using errcode = '22023'; end if;
  if v_m not between 0 and 50 then raise exception 'Số lần làm từ 0 (không giới hạn) đến 50.' using errcode = '22023'; end if;
  if v_r not in ('never', 'each', 'before-last', 'after-all') then raise exception 'Cách cho xem đáp án không hợp lệ.' using errcode = '22023'; end if;
  return jsonb_build_object('timeLimitMin', v_t, 'maxAttempts', v_m, 'showHints', v_h, 'reveal', v_r);
end $$;

-- Gói phải có thật; chuẩn hoá cài đặt khi giao / sửa bài giao loại 'qpack'.
create or replace function v2._trg_assignment_qpack() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  if new.target_type <> 'qpack' then return new; end if;
  if v2.try_uuid(new.target_id) is null or not exists (select 1 from v2.qpacks q where q.id = v2.try_uuid(new.target_id)) then
    raise exception 'Không tìm thấy gói câu hỏi này.' using errcode = '23503';
  end if;
  new.settings := v2._qpack_norm_settings(coalesce(new.settings, '{}'::jsonb));
  return new;
end $$;
drop trigger if exists assignments_qpack_check on v2.assignments;
create trigger assignments_qpack_check before insert or update on v2.assignments for each row execute function v2._trg_assignment_qpack();

create or replace function v2._qpack_applies(a v2.assignments, p_user uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select case when cardinality(a.student_ids) > 0 then p_user::text = any (a.student_ids)
              else exists (select 1 from v2._class_student_ids(a.class_id) s(id) where s.id = p_user) end
$$;

create or replace function v2._qpack_can_see(a v2.assignments) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select v2.is_admin() or a.created_by = auth.uid() or v2.is_teacher_of_class(a.class_id)
$$;

create or replace function v2._qpack_extra(p_asg text, p_user uuid) returns int
language sql stable security definer set search_path = v2, public as $$
  select coalesce((select g.extra from v2.qpack_grants g where g.assignment_id = p_asg and g.student_id = p_user), 0)
$$;

-- Số lượt được làm (kể cả lượt thêm); null = không giới hạn. Bản TS: qpackAllowed (packages/contracts/src/qpack.ts).
create or replace function v2._qpack_allowed(s jsonb, p_extra int) returns int
language sql immutable set search_path = v2, public as $$
  select case when coalesce((s ->> 'maxAttempts')::int, 0) > 0 then (s ->> 'maxAttempts')::int + greatest(0, coalesce(p_extra, 0)) end
$$;

-- Được xem đáp án + lời giải chưa. Bản TS: qpackCanReveal.
create or replace function v2._qpack_can_reveal(s jsonb, p_used int, p_extra int, p_closed boolean) returns boolean
language plpgsql immutable set search_path = v2, public as $$
declare v_allowed int := v2._qpack_allowed(s, p_extra); v_left int;
begin
  if coalesce(p_used, 0) < 1 then return false; end if;
  v_left := case when v_allowed is null then null else greatest(0, v_allowed - p_used) end;
  return coalesce(case s ->> 'reveal'
    when 'never' then false
    when 'each' then true
    when 'before-last' then case when v_allowed is null then true when v_allowed < 2 then v_left = 0 or coalesce(p_closed, false)
                                 else v_left <= 1 or coalesce(p_closed, false) end
    when 'after-all' then coalesce(v_left = 0, false) or coalesce(p_closed, false)
    else false end, false);
end $$;

create or replace function v2._qpack_json(p v2.qpacks) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', p.id, 'title', p.title, 'subject', p.subject, 'grade', p.grade, 'topics', to_jsonb(p.topics), 'itemIds', to_jsonb(p.item_ids),
    'note', p.note, 'createdBy', p.created_by, 'createdByName', (select x.name from v2.profiles x where x.id = p.created_by),
    'createdAt', p.created_at, 'updatedAt', p.updated_at,
    'assigned', (select count(*) from v2.assignments a where a.target_type = 'qpack' and a.target_id = p.id::text)))
$$;

create or replace function v2._qpack_row_json(t v2.qpack_attempts) returns jsonb
language sql stable set search_path = v2, public as $$
  select jsonb_build_object('attemptId', t.id, 'attemptNo', t.attempt_no, 'score', coalesce(t.score, 0), 'correct', coalesce(t.correct, 0),
    'wrong', coalesce(t.wrong, 0), 'skipped', coalesce(t.skipped, 0), 'durationMs', coalesce(t.duration_ms, 0), 'submittedAt', t.submitted_at)
$$;

-- Trạng thái bài giao của một em (bản TS: DemoQPackService.stateOf).
create or replace function v2._qpack_state(a v2.assignments, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  p v2.qpacks;
  s jsonb := v2._qpack_norm_settings(coalesce(a.settings, '{}'::jsonb));
  v_extra int := v2._qpack_extra(a.id, p_user);
  v_allowed int;
  v_used int;
  v_left int;
  v_over boolean := a.due_at is not null and a.due_at < now();
  v_locked boolean;
  ip v2.qpack_attempts;
  b v2.qpack_attempts;
begin
  select * into p from v2.qpacks where id = v2.try_uuid(a.target_id);
  v_locked := v_over and coalesce(a.late_policy, 'allow') = 'lock';
  select count(*) into v_used from v2.qpack_attempts t where t.assignment_id = a.id and t.student_id = p_user and t.status = 'submitted';
  v_allowed := v2._qpack_allowed(s, v_extra);
  v_left := case when v_allowed is null then null else greatest(0, v_allowed - v_used) end;
  select * into ip from v2.qpack_attempts t where t.assignment_id = a.id and t.student_id = p_user and t.status = 'in-progress';
  select * into b from v2.qpack_attempts t where t.assignment_id = a.id and t.student_id = p_user and t.status = 'submitted'
    order by t.score desc nulls last, t.attempt_no limit 1;
  return v2.jsonb_compact(jsonb_build_object(
    'assignmentId', a.id, 'title', coalesce(nullif(a.title, ''), p.title), 'packTitle', p.title, 'subject', p.subject, 'grade', p.grade,
    'topics', to_jsonb(coalesce(p.topics, '{}')), 'questions', coalesce(cardinality(p.item_ids), 0), 'settings', s,
    'openAt', a.open_at, 'dueAt', a.due_at, 'overdue', v_over, 'locked', v_locked,
    'attempts', coalesce((select jsonb_agg(v2._qpack_row_json(t) order by t.attempt_no) from v2.qpack_attempts t
                          where t.assignment_id = a.id and t.student_id = p_user and t.status = 'submitted'), '[]'::jsonb),
    'best', case when b.id is not null then jsonb_build_object('attemptId', b.id, 'score', coalesce(b.score, 0)) end,
    'inProgress', case when ip.id is not null then jsonb_build_object('attemptId', ip.id, 'deadlineAt', ip.deadline_at) end,
    'canReveal', v2._qpack_can_reveal(s, v_used, v_extra, v_over),
    'canStart', ip.id is not null or (a.open_at <= now() and not v_locked and (v_left is null or v_left > 0))))
    || jsonb_build_object('attemptsLeft', to_jsonb(v_left));
end $$;

-- Kết quả một lần đã nộp. p_staff: thầy/cô (luôn xem đáp án). Còn lại: theo cài đặt của bài giao.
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
    'submittedAt', t.submitted_at, 'items', coalesce(t.results, '[]'::jsonb),
    'responses', coalesce((select jsonb_object_agg(x.item_id, x.response) from v2.qpack_answers x where x.attempt_id = t.id), '{}'::jsonb),
    'keys', case when v_reveal then coalesce((select jsonb_object_agg(k.item_id, k.key) from v2.item_keys k where k.item_id = any (t.item_ids)), '{}'::jsonb) end,
    'explanations', case when v_reveal then coalesce((select jsonb_object_agg(i.id, i.explanation) from v2.items i
                                                      where i.id = any (t.item_ids) and coalesce(i.explanation, '') <> ''), '{}'::jsonb) end,
    'canReveal', v_reveal,
    'best', coalesce((select max(x.score) from v2.qpack_attempts x where x.assignment_id = t.assignment_id and x.student_id = t.student_id and x.status = 'submitted'), 0)));
end $$;

create or replace function v2._qpack_require_staff() returns void
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô dùng được chức năng này.' using errcode = '42501'; end if;
end $$;

-- Bài giao của em (HS) — kiểm loại, em được giao.
create or replace function v2._qpack_student_asg(p_assignment text) returns v2.assignments
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  perform v2._require_user();
  if (select role from v2.profiles where id = auth.uid()) is distinct from 'student' then
    raise exception 'Trang này dành cho học sinh.' using errcode = '42501';
  end if;
  select * into a from v2.assignments where id = p_assignment and target_type = 'qpack';
  if a.id is null or not v2._qpack_applies(a, auth.uid()) then
    raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002';
  end if;
  return a;
end $$;

-- ---------- 4. Thầy/cô: gói ----------
create or replace function v2.qpack_list(p_subject text default null, p_grade int default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._qpack_require_staff();
  return coalesce((select jsonb_agg(v2._qpack_json(p) order by p.updated_at desc) from v2.qpacks p
                   where (p_subject is null or p.subject = p_subject) and (p_grade is null or p.grade = p_grade)), '[]'::jsonb);
end $$;

create or replace function v2.qpack_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare p v2.qpacks;
begin
  perform v2._qpack_require_staff();
  select * into p from v2.qpacks where id = p_id;
  if p.id is null then raise exception 'Không tìm thấy gói câu hỏi này.' using errcode = 'P0002'; end if;
  return v2._qpack_json(p);
end $$;

create or replace function v2.qpack_save(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_id uuid := v2.try_uuid(p ->> 'id');
  v_old v2.qpacks;
  v_row v2.qpacks;
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_subject text := nullif(btrim(coalesce(p ->> 'subject', '')), '');
  v_grade int := v2.try_int(p ->> 'grade');
  v_topics text[];
  v_items text[];
  v_note text := nullif(btrim(coalesce(p ->> 'note', '')), '');
begin
  perform v2._qpack_require_staff();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Gói câu hỏi không hợp lệ.' using errcode = '22023'; end if;
  if length(v_title) not between 1 and 150 then raise exception 'Tên gói từ 1 đến 150 kí tự.' using errcode = '22023'; end if;
  if v_subject is null then raise exception 'Chọn môn học cho gói.' using errcode = '22023'; end if;
  if v_grade is null or v_grade not between 1 and 5 then raise exception 'Lớp phải từ 1 đến 5.' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'topics') is distinct from 'array' then raise exception 'Chọn ít nhất 1 mạch kiến thức.' using errcode = '22023'; end if;
  select coalesce(array_agg(btrim(x) order by o), '{}') into v_topics from jsonb_array_elements_text(p -> 'topics') with ordinality as u(x, o) where btrim(x) <> '';
  if cardinality(v_topics) not between 1 and 3 then raise exception 'Chọn từ 1 đến 3 mạch kiến thức.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_topics) x where length(x) > 150) then raise exception 'Tên mạch kiến thức quá dài.' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'itemIds') is distinct from 'array' then raise exception 'Gói chưa có câu hỏi nào.' using errcode = '22023'; end if;
  select coalesce(array_agg(x order by o), '{}') into v_items from jsonb_array_elements_text(p -> 'itemIds') with ordinality as u(x, o);
  if cardinality(v_items) not between 1 and 100 then raise exception 'Một gói có từ 1 đến 100 câu.' using errcode = '22023'; end if;
  if (select count(distinct x) from unnest(v_items) x) <> cardinality(v_items) then raise exception 'Gói có câu bị lặp.' using errcode = '22023'; end if;
  if (select count(*) from v2.items i where i.id = any (v_items)) <> cardinality(v_items) then
    raise exception 'Có câu hỏi không còn trong ngân hàng.' using errcode = '22023';
  end if;
  if v_note is not null and length(v_note) > 2000 then raise exception 'Ghi chú tối đa 2000 kí tự.' using errcode = '22023'; end if;

  if v_id is not null then
    select * into v_old from v2.qpacks where id = v_id;
    if v_old.id is null then raise exception 'Không tìm thấy gói câu hỏi này.' using errcode = 'P0002'; end if;
    if not (v2.is_admin() or v_old.created_by = auth.uid() or v_old.created_by is null) then
      raise exception 'Chỉ thầy/cô tạo gói này mới sửa được.' using errcode = '42501';
    end if;
    update v2.qpacks set title = v_title, subject = v_subject, grade = v_grade, topics = v_topics, item_ids = v_items, note = v_note, updated_at = now()
    where id = v_id returning * into v_row;
  else
    insert into v2.qpacks (title, subject, grade, topics, item_ids, note, created_by)
    values (v_title, v_subject, v_grade, v_topics, v_items, v_note, auth.uid()) returning * into v_row;
  end if;
  return v2._qpack_json(v_row);
end $$;

create or replace function v2.qpack_delete(p_id uuid) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare p v2.qpacks; v_used text;
begin
  perform v2._qpack_require_staff();
  select * into p from v2.qpacks where id = p_id;
  if p.id is null then return; end if;
  if not (v2.is_admin() or p.created_by = auth.uid() or p.created_by is null) then
    raise exception 'Chỉ thầy/cô tạo gói này mới xoá được.' using errcode = '42501';
  end if;
  select a.title into v_used from v2.assignments a where a.target_type = 'qpack' and a.target_id = p_id::text limit 1;
  if v_used is not null then
    raise exception 'Gói đang được giao (“%”). Thầy/cô xoá bài giao đó trước nhé.', v_used using errcode = 'P0001';
  end if;
  delete from v2.qpacks where id = p_id;
end $$;

-- ---------- 5. Thầy/cô: theo dõi bài giao ----------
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
        'best', st.best, 'last', st.last, 'lastAt', st.last_at, 'inProgress', st.ip))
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
      ) st), '[]'::jsonb),
    'itemStats', coalesce((
      with best as (
        select distinct on (t.student_id) t.results from v2.qpack_attempts t
        where t.assignment_id = a.id and t.status = 'submitted' order by t.student_id, t.score desc nulls last, t.attempt_no
      ), parts as (
        select r ->> 'itemId' as item_id, r ->> 'type' as type, (r ->> 'answered')::boolean as answered, (r ->> 'correct')::boolean as correct
        from best, jsonb_array_elements(coalesce(best.results, '[]'::jsonb)) r
      )
      select jsonb_agg(jsonb_build_object('itemId', u.iid, 'type', coalesce((select i.type from v2.items i where i.id = u.iid), 'MCQ'),
               'done', (select count(*) from parts x where x.item_id = u.iid and x.answered),
               'correct', (select count(*) from parts x where x.item_id = u.iid and x.correct)) order by u.o)
      from unnest(coalesce(p.item_ids, '{}')) with ordinality as u(iid, o)), '[]'::jsonb));
end $$;

create or replace function v2.qpack_student_attempts(p_assignment text, p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  perform v2._require_user();
  select * into a from v2.assignments where id = p_assignment and target_type = 'qpack';
  if a.id is null then raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002'; end if;
  if p_student <> auth.uid() and not (v2.is_staff() and v2._qpack_can_see(a)) then
    raise exception 'Không xem được bài của bạn khác.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(v2._qpack_row_json(t) order by t.attempt_no desc) from v2.qpack_attempts t
                   where t.assignment_id = a.id and t.student_id = p_student and t.status = 'submitted'), '[]'::jsonb);
end $$;

create or replace function v2.qpack_grant(p_assignment text, p_student uuid, p_add int default 1) returns int
language plpgsql volatile security definer set search_path = v2, public as $$
declare a v2.assignments; v_n int;
begin
  perform v2._qpack_require_staff();
  select * into a from v2.assignments where id = p_assignment and target_type = 'qpack';
  if a.id is null or not v2._qpack_can_see(a) then raise exception 'Không tìm thấy bài được giao này.' using errcode = 'P0002'; end if;
  if not v2._qpack_applies(a, p_student) then raise exception 'Em này không thuộc bài giao.' using errcode = '22023'; end if;
  v_n := greatest(0, least(20, v2._qpack_extra(a.id, p_student) + coalesce(p_add, 1)));
  insert into v2.qpack_grants (assignment_id, student_id, extra) values (a.id, p_student, v_n)
  on conflict (assignment_id, student_id) do update set extra = excluded.extra;
  return v_n;
end $$;

-- ---------- 6. Học sinh ----------
create or replace function v2.qpack_state(p_assignment text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare a v2.assignments := v2._qpack_student_asg(p_assignment);
begin
  return v2._qpack_state(a, auth.uid());
end $$;

-- Mở lần làm mới (hoặc làm tiếp lần đang dở). Lần đang làm đã quá giờ → trả overdueAttemptId để nộp hộ rồi gọi lại.
create or replace function v2.qpack_start(p_assignment text) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  a v2.assignments := v2._qpack_student_asg(p_assignment);
  v_uid uuid := auth.uid();
  p v2.qpacks;
  s jsonb;
  t v2.qpack_attempts;
  v_used int;
  v_allowed int;
begin
  s := v2._qpack_norm_settings(coalesce(a.settings, '{}'::jsonb));
  select * into p from v2.qpacks where id = v2.try_uuid(a.target_id);
  if p.id is null then raise exception 'Gói câu hỏi này không còn nữa.' using errcode = 'P0002'; end if;
  select * into t from v2.qpack_attempts x where x.assignment_id = a.id and x.student_id = v_uid and x.status = 'in-progress';
  if t.id is not null and t.deadline_at is not null and now() > t.deadline_at + interval '30 seconds' then
    return jsonb_build_object('overdueAttemptId', t.id);
  end if;
  if t.id is null then
    if a.open_at > now() then raise exception 'Bài này chưa mở.' using errcode = 'P0001'; end if;
    if a.due_at is not null and a.due_at < now() and coalesce(a.late_policy, 'allow') = 'lock' then
      raise exception 'Đã hết hạn làm bài này.' using errcode = 'P0001';
    end if;
    select count(*) into v_used from v2.qpack_attempts x where x.assignment_id = a.id and x.student_id = v_uid and x.status = 'submitted';
    v_allowed := v2._qpack_allowed(s, v2._qpack_extra(a.id, v_uid));
    if v_allowed is not null and v_used >= v_allowed then
      raise exception 'Em đã làm hết số lượt. Em nhờ thầy/cô cho làm thêm nhé.' using errcode = 'P0001';
    end if;
    insert into v2.qpack_attempts (assignment_id, pack_id, student_id, attempt_no, item_ids, deadline_at)
    values (a.id, p.id, v_uid,
            coalesce((select max(x.attempt_no) from v2.qpack_attempts x where x.assignment_id = a.id and x.student_id = v_uid), 0) + 1,
            p.item_ids, case when (s ->> 'timeLimitMin')::int > 0 then now() + make_interval(mins => (s ->> 'timeLimitMin')::int) end)
    on conflict (assignment_id, student_id) where status = 'in-progress' do nothing
    returning * into t;
    if t.id is null then select * into t from v2.qpack_attempts x where x.assignment_id = a.id and x.student_id = v_uid and x.status = 'in-progress'; end if;
  end if;
  return jsonb_build_object(
    'attemptId', t.id, 'assignmentId', a.id, 'title', coalesce(nullif(a.title, ''), p.title), 'attemptNo', t.attempt_no,
    'startedAt', t.started_at, 'deadlineAt', t.deadline_at, 'serverNow', now(), 'showHints', (s ->> 'showHints')::boolean,
    'items', coalesce((select jsonb_agg(case when (s ->> 'showHints')::boolean then v2.item_to_json(i, null, false) - 'explanation'
                                             else v2.item_to_json(i, null, false) - 'explanation' - 'hint' end order by u.o)
                       from unnest(t.item_ids) with ordinality as u(iid, o) join v2.items i on i.id = u.iid), '[]'::jsonb),
    'answers', coalesce((select jsonb_object_agg(x.item_id, jsonb_build_object('response', x.response, 'ms', x.ms))
                         from v2.qpack_answers x where x.attempt_id = t.id), '{}'::jsonb));
end $$;

create or replace function v2.qpack_save_answer(p_attempt uuid, p_item text, p_response jsonb, p_ms int default 0) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare t v2.qpack_attempts;
begin
  perform v2._require_user();
  select * into t from v2.qpack_attempts where id = p_attempt;
  if t.id is null or t.student_id <> auth.uid() then raise exception 'Không tìm thấy bài làm.' using errcode = 'P0002'; end if;
  if t.status <> 'in-progress' then raise exception 'Bài này đã nộp rồi.' using errcode = 'P0001'; end if;
  if t.deadline_at is not null and now() > t.deadline_at + interval '30 seconds' then raise exception 'Đã hết giờ làm bài.' using errcode = 'P0001'; end if;
  if not (p_item = any (t.item_ids)) then raise exception 'Câu này không có trong bài.' using errcode = '22023'; end if;
  if pg_column_size(p_response) > 20000 then raise exception 'Câu trả lời quá dài.' using errcode = '22023'; end if;
  insert into v2.qpack_answers (attempt_id, item_id, response, ms) values (t.id, p_item, p_response, greatest(0, least(coalesce(p_ms, 0), 86400000)))
  on conflict (attempt_id, item_id) do update set response = excluded.response, ms = excluded.ms, updated_at = now();
end $$;

create or replace function v2.qpack_result(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare t v2.qpack_attempts; a v2.assignments; v_staff boolean;
begin
  perform v2._require_user();
  select * into t from v2.qpack_attempts where id = p_attempt;
  if t.id is null then raise exception 'Không tìm thấy bài làm.' using errcode = 'P0002'; end if;
  select * into a from v2.assignments where id = t.assignment_id;
  v_staff := v2.is_staff() and v2._qpack_can_see(a);
  if t.student_id <> auth.uid() and not v_staff then raise exception 'Không xem được bài của bạn khác.' using errcode = '42501'; end if;
  if t.status <> 'submitted' then raise exception 'Bài này chưa nộp.' using errcode = 'P0001'; end if;
  return v2._qpack_result_json(t, v_staff);
end $$;

-- Thông tin rút gọn cho trang Hôm nay: { "<id bài giao>": { subject, questions, attempts, attemptsLeft, best } }.
create or replace function v2.qpack_task_info(p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_uid uuid := auth.uid();
begin
  perform v2._require_user();
  return coalesce((
    select jsonb_object_agg(a.id, v2.jsonb_compact(jsonb_build_object(
             'subject', p.subject, 'questions', cardinality(p.item_ids), 'attempts', st.n, 'best', st.best))
             || jsonb_build_object('attemptsLeft', to_jsonb(case when v2._qpack_allowed(a.settings, v2._qpack_extra(a.id, v_uid)) is null then null
                                                                 else greatest(0, v2._qpack_allowed(a.settings, v2._qpack_extra(a.id, v_uid)) - st.n) end)))
    from v2.assignments a
    join v2.qpacks p on p.id = v2.try_uuid(a.target_id)
    cross join lateral (
      select count(*) as n, max(t.score) as best from v2.qpack_attempts t
      where t.assignment_id = a.id and t.student_id = v_uid and t.status = 'submitted'
    ) st
    where a.id = any (coalesce(p_ids, '{}')) and a.target_type = 'qpack' and v2._qpack_applies(a, v_uid)), '{}'::jsonb);
end $$;

-- Chỉ Edge Function grade (service role): ghi điểm + nộp bài. Trả về kết quả như qpack_result cho chính em.
create or replace function v2.qpack_record_results(p_attempt uuid, p_results jsonb, p_score numeric, p_correct int, p_wrong int, p_skipped int)
returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare t v2.qpack_attempts; v_end timestamptz;
begin
  select * into t from v2.qpack_attempts where id = p_attempt for update;
  if t.id is null then raise exception 'Không tìm thấy bài làm.' using errcode = 'P0002'; end if;
  if t.status = 'in-progress' then
    v_end := case when t.deadline_at is not null then least(now(), t.deadline_at) else now() end;
    update v2.qpack_attempts set status = 'submitted', submitted_at = v_end, score = greatest(0, least(10, coalesce(p_score, 0))),
      correct = greatest(0, coalesce(p_correct, 0)), wrong = greatest(0, coalesce(p_wrong, 0)), skipped = greatest(0, coalesce(p_skipped, 0)),
      duration_ms = greatest(0, (extract(epoch from (v_end - t.started_at)) * 1000)::int),
      results = case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end
    where id = t.id returning * into t;
  end if;
  return v2._qpack_result_json(t, false);
end $$;

-- ---------- 7. Thông báo giao bài: đường dẫn đúng cho gói câu hỏi / gói HTML5 (thay bản của SQL 23) ----------
create or replace function v2._assignment_notify(p_id text) returns void
language plpgsql security definer set search_path = v2, public as $$
declare
  a v2.assignments;
  v_students uuid[];
begin
  select * into a from v2.assignments where id = p_id;
  if not found or a.open_at > now() + interval '1 minute' or not v2._once('asg:' || p_id) then return; end if;
  if cardinality(a.student_ids) > 0 then
    select coalesce(array_agg(x::uuid), '{}') into v_students from unnest(a.student_ids) x where x ~ '^[0-9a-fA-F-]{36}$';
  else
    v_students := v2._ph_students(a.class_id);
  end if;
  perform v2._notify(v_students, 'hs-bai-moi', case when a.parent_id is not null then 'Bài làm lại: ' else 'Bài mới: ' end || a.title,
                     case when a.due_at is not null then 'Hạn: ' || to_char(a.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') else 'Không có hạn' end,
                     case a.target_type when 'lesson' then '/bai/' || a.target_id
                                        when 'qpack' then '/goi-cau-hoi/' || a.id
                                        when 'package' then '/goi/' || a.target_id
                                        else '/' end,
                     jsonb_build_object('assignmentId', a.id), false, 'asg:' || a.class_id);
end $$;

-- ---------- 8. Quyền ----------
revoke execute on function v2._qpack_norm_settings(jsonb), v2._trg_assignment_qpack(), v2._qpack_applies(v2.assignments, uuid),
  v2._qpack_can_see(v2.assignments), v2._qpack_extra(text, uuid), v2._qpack_allowed(jsonb, int), v2._qpack_can_reveal(jsonb, int, int, boolean),
  v2._qpack_json(v2.qpacks), v2._qpack_row_json(v2.qpack_attempts), v2._qpack_state(v2.assignments, uuid),
  v2._qpack_result_json(v2.qpack_attempts, boolean), v2._qpack_require_staff(), v2._qpack_student_asg(text)
  from public, anon, authenticated;
revoke execute on function v2.qpack_record_results(uuid, jsonb, numeric, int, int, int) from public, anon, authenticated;
grant execute on function v2.qpack_record_results(uuid, jsonb, numeric, int, int, int) to service_role;
revoke execute on function v2.qpack_list(text, int), v2.qpack_get(uuid), v2.qpack_save(jsonb), v2.qpack_delete(uuid), v2.qpack_report(text),
  v2.qpack_student_attempts(text, uuid), v2.qpack_grant(text, uuid, int), v2.qpack_state(text), v2.qpack_start(text),
  v2.qpack_save_answer(uuid, text, jsonb, int), v2.qpack_result(uuid), v2.qpack_task_info(text[])
  from public, anon;
grant execute on function v2.qpack_list(text, int), v2.qpack_get(uuid), v2.qpack_save(jsonb), v2.qpack_delete(uuid), v2.qpack_report(text),
  v2.qpack_student_attempts(text, uuid), v2.qpack_grant(text, uuid, int), v2.qpack_state(text), v2.qpack_start(text),
  v2.qpack_save_answer(uuid, text, jsonb, int), v2.qpack_result(uuid), v2.qpack_task_info(text[])
  to authenticated;
