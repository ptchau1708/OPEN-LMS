-- =============================================================================
-- OPEN-EDU · SQL 31 · Đề kiểm tra: tự luận dài (GV chấm), điểm thấp nhất 0, cài đặt đề (thứ tự câu, mã đề, trang in).
-- docs/PHASE6_EXAM.md §7–9. Cần migration đề kiểm tra (20261115000001_v2_exam.sql) đã chạy. Chạy lại nhiều lần được.
--   • v2.exams.essays (câu tự luận dài: đề, điểm, hướng dẫn chấm — HS không đọc được hướng dẫn), v2.exams.setup.
--   • v2.exam_attempts.essay_answers / essay_grades / essay_pending; score10 0–10 (trước: 1–10), null khi còn câu chưa chấm.
--   • Kho tệp `exam-files` (ảnh / PDF bài tự luận): <attempt>/<câu>/<tệp>. HS ghi khi đang làm; GV của lớp xem / xoá.
--   • RPC: exam_save_essay (HS), exam_grade_essays (GV); exam_start gửi kèm câu tự luận (không có hướng dẫn chấm);
--     exam_record_results + _exam_rescore cộng điểm tự luận; _exam_result_json báo "chờ chấm tự luận".
-- =============================================================================

alter table v2.exams add column if not exists essays jsonb not null default '[]'::jsonb;
alter table v2.exams add column if not exists setup jsonb not null default '{}'::jsonb;
alter table v2.exams drop constraint if exists exams_essays_check;
alter table v2.exams add constraint exams_essays_check check (jsonb_typeof(essays) = 'array' and jsonb_array_length(essays) <= 5);
alter table v2.exams drop constraint if exists exams_setup_check;
alter table v2.exams add constraint exams_setup_check check (jsonb_typeof(setup) = 'object');

alter table v2.exam_attempts add column if not exists essay_answers jsonb not null default '{}'::jsonb;
alter table v2.exam_attempts add column if not exists essay_grades jsonb not null default '{}'::jsonb;
alter table v2.exam_attempts add column if not exists essay_pending boolean not null default false;
alter table v2.exam_attempts drop constraint if exists exam_attempts_score10_check;
alter table v2.exam_attempts add constraint exam_attempts_score10_check check (score10 between 0 and 10);

-- -----------------------------------------------------------------------------
-- Điểm thang 10 (KTĐK): số nguyên 0–10, 0,5 làm tròn lên.
create or replace function v2._exam_score10(p_score numeric, p_max numeric) returns smallint
language sql immutable as $$
  select case when coalesce(p_max, 0) <= 0 then 0
              else least(10, greatest(0, floor(greatest(coalesce(p_score, 0), 0) / p_max * 10 + 0.5 + 0.000000001)))::smallint end
$$;

-- Tính lại điểm một bài đã nộp: phần máy chấm (results) + câu tự luận đã chấm. Còn câu chưa chấm → score10 null.
create or replace function v2._exam_rescore(p_attempt uuid) returns void
language plpgsql security definer set search_path = v2, public as $$
declare
  a v2.exam_attempts; e v2.exams; x jsonb; g jsonb;
  v_auto numeric := 0; v_amax numeric := 0; v_ess numeric := 0; v_emax numeric := 0; v_pending boolean := false;
begin
  select * into a from v2.exam_attempts where id = p_attempt;
  if a.id is null or a.status <> 'submitted' then return; end if;
  select * into e from v2.exams where id = a.exam_id;
  select coalesce(sum(coalesce((r ->> 'earned')::numeric, 0)), 0), coalesce(sum(coalesce((r ->> 'points')::numeric, 0)), 0)
    into v_auto, v_amax from jsonb_array_elements(coalesce(a.results, '[]'::jsonb)) r;
  for x in select * from jsonb_array_elements(coalesce(e.essays, '[]'::jsonb)) loop
    v_emax := v_emax + coalesce((x ->> 'points')::numeric, 0);
    g := a.essay_grades -> (x ->> 'id');
    if g is null or (g ->> 'points') is null then v_pending := true;
    else v_ess := v_ess + least(coalesce((x ->> 'points')::numeric, 0), greatest(0, (g ->> 'points')::numeric));
    end if;
  end loop;
  update v2.exam_attempts
     set score = round(v_auto + v_ess, 2), max_score = round(v_amax + v_emax, 2), essay_pending = v_pending,
         score10 = case when v_pending then null else v2._exam_score10(v_auto + v_ess, v_amax + v_emax) end
   where id = a.id;
end $$;

-- Ghi điểm — CHỈ service role (Edge Function grade, action exam-finalize). Điểm 0–10; cộng tự luận (nếu có).
create or replace function v2.exam_record_results(p_attempt uuid, p_results jsonb, p_score numeric, p_max numeric, p_score10 int,
  p_auto boolean, p_events jsonb) returns boolean
language plpgsql volatile security definer set search_path = v2, public as $$
declare a v2.exam_attempts;
begin
  update v2.exam_attempts set status = 'submitted', submitted_at = now(), auto_submitted = coalesce(p_auto, false),
    results = p_results, score = p_score, max_score = p_max, score10 = greatest(0, least(10, p_score10))
  where id = p_attempt and status = 'in-progress' returning * into a;
  if a.id is null then return false; end if;
  insert into v2.learning_events (user_id, verb, object_type, object_id, assignment_id, result)
  select a.student_id, 'answered', 'exam', left(x ->> 'itemId', 128), 'exam:' || a.exam_id,
         jsonb_build_object('correct', coalesce((x ->> 'correct')::boolean, false), 'score', coalesce((x ->> 'score')::numeric, 0),
           'durationMs', v2.try_int(x ->> 'durationMs'), 'skills', coalesce(x -> 'skills', '[]'::jsonb),
           'misconceptions', coalesce(x -> 'misconceptions', '[]'::jsonb), 'examId', a.exam_id)
  from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) x
  where coalesce(x ->> 'itemId', '') <> '';
  perform v2._exam_rescore(a.id);
  return true;
end $$;

-- Kết quả của em: thêm phần tự luận (điểm, nhận xét) và "chờ chấm tự luận".
create or replace function v2._exam_result_json(e v2.exams, a v2.exam_attempts) returns jsonb
language sql stable set search_path = v2, public as $$
  select jsonb_build_object('examId', e.id, 'title', e.title, 'submittedAt', a.submitted_at,
           'released', (e.results_policy = 'immediate' or e.released_at is not null))
    || case when e.results_policy = 'immediate' or e.released_at is not null then jsonb_build_object(
         'score', a.score, 'maxScore', a.max_score, 'score10', a.score10, 'seed', a.seed, 'essayPending', a.essay_pending,
         'results', coalesce((select jsonb_agg(jsonb_build_object('itemId', r ->> 'itemId', 'correct', (r ->> 'correct')::boolean,
                                'earned', coalesce((r ->> 'earned')::numeric, 0), 'points', coalesce((r ->> 'points')::numeric, 0)))
                              from jsonb_array_elements(coalesce(a.results, '[]'::jsonb)) r), '[]'::jsonb),
         'entries', coalesce((select jsonb_agg(jsonb_build_object('id', s.item_id, 'qtype', s.qtype)) from v2._exam_slots(e.paper, a.variant) s), '[]'::jsonb),
         'essays', coalesce((select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'points', (x ->> 'points')::numeric)) from jsonb_array_elements(e.essays) x), '[]'::jsonb),
         'essayGrades', coalesce((select jsonb_object_agg(k, jsonb_build_object('points', v -> 'points', 'comment', v -> 'comment', 'gradedAt', v -> 'gradedAt'))
                                  from jsonb_each(a.essay_grades) as t(k, v)), '{}'::jsonb))
       else '{}'::jsonb end
$$;

-- Thẻ đề cho HS: số câu tính cả câu tự luận dài.
create or replace function v2._exam_public(e v2.exams) returns jsonb
language sql stable set search_path = v2, public as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'subject', e.subject, 'grade', e.grade, 'durationMin', e.duration_min,
    'openAt', e.open_at, 'closeAt', e.close_at, 'resultsPolicy', e.results_policy, 'releasedAt', e.released_at,
    'fullscreenPrompt', e.fullscreen_prompt, 'termId', e.term_id,
    'questions', (select count(*) from v2._exam_slots(e.paper, 'A')) + jsonb_array_length(coalesce(e.essays, '[]'::jsonb)))
$$;

-- -----------------------------------------------------------------------------
-- Bắt đầu / tiếp tục bài: như trước + câu tự luận (bỏ hướng dẫn chấm) và bài tự luận đã lưu.
create or replace function v2.exam_start(p_exam text, p_session text) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  e v2.exams; a v2.exam_attempts; v_count int; v_seed bigint; v_other boolean := false; v_variant text;
begin
  perform v2._require_user();
  select * into e from v2.exams where id = p_exam;
  if e.id is null or not v2._exam_applies(e, auth.uid()) then
    raise exception 'Không tìm thấy bài kiểm tra này.' using errcode = 'P0002';
  end if;
  if length(coalesce(p_session, '')) not between 8 and 64 then raise exception 'Phiên làm bài không hợp lệ.' using errcode = '22023'; end if;
  a := v2._exam_latest(e.id, auth.uid());
  select count(*) into v_count from v2.exam_attempts where exam_id = e.id and student_id = auth.uid();
  if a.id is null or (a.status = 'submitted' and (a.retake_allowed or v_count < e.max_attempts)) then
    if now() < e.open_at then raise exception 'Bài kiểm tra chưa mở. Em quay lại sau nhé.' using errcode = 'P0001'; end if;
    if now() >= e.close_at then raise exception 'Bài kiểm tra đã đóng.' using errcode = 'P0001'; end if;
    if a.id is not null then update v2.exam_attempts set retake_allowed = false where id = a.id; end if;
    v_seed := floor(random() * 2147483647)::bigint;
    v_variant := case when e.online_variants = 'AB' and v_seed % 2 = 1 then 'B' else 'A' end;
    insert into v2.exam_attempts (exam_id, student_id, attempt_no, variant, seed, deadline_at, session_id, session_seen_at)
    values (e.id, auth.uid(), coalesce(a.attempt_no, 0) + 1, v_variant, v_seed,
            least(now() + make_interval(mins => e.duration_min), e.close_at), p_session, now())
    returning * into a;
  elsif a.status = 'in-progress' then
    if a.session_id is distinct from p_session then
      if a.session_seen_at > now() - interval '45 seconds' then
        v_other := true;
        insert into v2.integrity_events (attempt_id, kind) values (a.id, 'duplicate-session');
      else
        insert into v2.integrity_events (attempt_id, kind) values (a.id, 'resume');
      end if;
    end if;
    update v2.exam_attempts set session_id = p_session, session_seen_at = now() where id = a.id returning * into a;
  end if;
  return jsonb_build_object(
    'exam', v2._exam_public(e), 'attemptId', a.id, 'attemptNo', a.attempt_no, 'variant', a.variant, 'seed', a.seed,
    'startedAt', a.started_at, 'deadlineAt', a.deadline_at, 'serverNow', now(), 'status', a.status, 'otherSession', v_other,
    'items', case when a.status = 'in-progress' then coalesce((
        select jsonb_agg(v2.item_to_json(i, null, false)) from v2._exam_slots(e.paper, a.variant) s join v2.items i on i.id = s.item_id), '[]'::jsonb)
      else '[]'::jsonb end,
    'points', coalesce((select jsonb_object_agg(s.item_id, s.points) from v2._exam_slots(e.paper, a.variant) s), '{}'::jsonb),
    'answers', coalesce((select jsonb_object_agg(x.item_id, jsonb_build_object('response', x.response, 'ms', x.ms, 'flagged', x.flagged, 'savedAt', x.saved_at))
                         from v2.exam_answers x where x.attempt_id = a.id), '{}'::jsonb),
    'essays', case when a.status = 'in-progress' then coalesce((select jsonb_agg(x - 'guide') from jsonb_array_elements(e.essays) x), '[]'::jsonb)
                   else '[]'::jsonb end,
    'essayAnswers', a.essay_answers);
end $$;

-- -----------------------------------------------------------------------------
-- HS lưu bài tự luận: chữ (≤ 20 000 kí tự) + tệp đã tải lên kho exam-files (≤ 6 tệp, đường dẫn thuộc bài của em).
create or replace function v2.exam_save_essay(p_attempt uuid, p_essay text, p_text text, p_files jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare a v2.exam_attempts; e v2.exams; x jsonb; f jsonb; v_files jsonb := '[]'::jsonb; v_ans jsonb; v_text text := coalesce(p_text, '');
begin
  a := v2._own_attempt(p_attempt);
  if a.status <> 'in-progress' then raise exception 'Em đã nộp bài rồi.' using errcode = 'P0001'; end if;
  if now() > a.deadline_at + interval '30 seconds' then raise exception 'Đã hết giờ làm bài.' using errcode = 'P0001'; end if;
  select * into e from v2.exams where id = a.exam_id;
  select el into x from jsonb_array_elements(e.essays) el where el ->> 'id' = p_essay;
  if x is null then raise exception 'Câu này không có trong bài.' using errcode = '22023'; end if;
  if length(v_text) > 20000 then raise exception 'Bài viết dài quá 20 000 kí tự.' using errcode = '22023'; end if;
  if btrim(v_text) <> '' and not coalesce((x ->> 'allowText')::boolean, true) then raise exception 'Câu này chỉ nộp bằng ảnh / PDF.' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 6 then
    raise exception 'Mỗi câu tối đa 6 tệp.' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 0 and not coalesce((x ->> 'allowFiles')::boolean, true) then
    raise exception 'Câu này chỉ gõ bài trên máy.' using errcode = '22023';
  end if;
  for f in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    if coalesce(f ->> 'path', '') not like p_attempt::text || '/%' or coalesce(f ->> 'kind', '') not in ('image', 'pdf') then
      raise exception 'Tệp không hợp lệ.' using errcode = '22023';
    end if;
    v_files := v_files || jsonb_build_array(jsonb_build_object('path', f ->> 'path', 'name', left(coalesce(f ->> 'name', 'tep'), 120),
      'kind', f ->> 'kind', 'bytes', greatest(0, coalesce(v2.try_int(f ->> 'bytes'), 0))));
  end loop;
  v_ans := jsonb_build_object('text', nullif(v_text, ''), 'files', v_files, 'savedAt', now());
  update v2.exam_attempts set essay_answers = essay_answers || jsonb_build_object(p_essay, v_ans) where id = a.id;
  return v_ans;
end $$;

-- GV chấm câu tự luận của một bài: { "<id câu>": { "points": 1.5, "comment": "…" } } → cộng điểm, tính lại thang 10.
create or replace function v2.exam_grade_essays(p_attempt uuid, p_grades jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare a v2.exam_attempts; e v2.exams; k text; v jsonb; x jsonb; v_pts numeric; v_max numeric; v_grades jsonb;
begin
  if not v2.is_attempt_teacher(p_attempt) then raise exception 'Chỉ thầy/cô của lớp mới chấm được bài này.' using errcode = '42501'; end if;
  select * into a from v2.exam_attempts where id = p_attempt for update;
  if a.status <> 'submitted' then raise exception 'Em này chưa nộp bài.' using errcode = 'P0001'; end if;
  select * into e from v2.exams where id = a.exam_id;
  if jsonb_typeof(coalesce(p_grades, '{}'::jsonb)) <> 'object' then raise exception 'Dữ liệu chấm không hợp lệ.' using errcode = '22023'; end if;
  v_grades := a.essay_grades;
  for k, v in select * from jsonb_each(coalesce(p_grades, '{}'::jsonb)) loop
    select el into x from jsonb_array_elements(e.essays) el where el ->> 'id' = k;
    if x is null then raise exception 'Câu tự luận không có trong đề.' using errcode = '22023'; end if;
    v_max := coalesce((x ->> 'points')::numeric, 0);
    begin
      v_pts := round((v ->> 'points')::numeric * 4) / 4;
    exception when others then
      raise exception 'Điểm không hợp lệ.' using errcode = '22023';
    end;
    if v_pts is null or v_pts < 0 or v_pts > v_max then
      raise exception 'Điểm câu này từ 0 đến %.', replace(v_max::text, '.', ',') using errcode = '22023';
    end if;
    v_grades := v_grades || jsonb_build_object(k, jsonb_build_object('points', v_pts, 'comment', nullif(left(btrim(coalesce(v ->> 'comment', '')), 2000), ''),
      'gradedBy', auth.uid(), 'gradedAt', now()));
  end loop;
  update v2.exam_attempts set essay_grades = v_grades where id = a.id;
  perform v2._exam_rescore(a.id);
  select * into a from v2.exam_attempts where id = p_attempt;
  return to_jsonb(a);
end $$;

-- -----------------------------------------------------------------------------
-- Kho tệp bài tự luận: <attempt id>/<id câu>/<tệp>. HS ghi / xoá khi đang làm; HS chủ bài + GV của lớp xem; GV xoá.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-files', 'exam-files', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function v2._exam_file_attempt(p_name text) returns uuid
language plpgsql immutable as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end $$;

create or replace function v2._exam_file_own(p_name text, p_writing boolean) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.exam_attempts a
                 where a.id = v2._exam_file_attempt(p_name) and a.student_id = auth.uid()
                   and (not p_writing or (a.status = 'in-progress' and now() <= a.deadline_at + interval '30 seconds')))
$$;

drop policy if exists exam_files_insert on storage.objects;
create policy exam_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'exam-files' and v2._exam_file_own(name, true)
);
drop policy if exists exam_files_read on storage.objects;
create policy exam_files_read on storage.objects for select to authenticated using (
  bucket_id = 'exam-files' and (v2._exam_file_own(name, false) or v2.is_attempt_teacher(v2._exam_file_attempt(name)))
);
drop policy if exists exam_files_delete on storage.objects;
create policy exam_files_delete on storage.objects for delete to authenticated using (
  bucket_id = 'exam-files' and (v2._exam_file_own(name, true) or v2.is_attempt_teacher(v2._exam_file_attempt(name)))
);

revoke execute on function v2._exam_rescore(uuid), v2._exam_score10(numeric, numeric) from public, anon, authenticated;
grant execute on function v2._exam_rescore(uuid), v2._exam_score10(numeric, numeric) to service_role;
revoke execute on function v2.exam_save_essay(uuid, text, text, jsonb), v2.exam_grade_essays(uuid, jsonb),
  v2._exam_file_attempt(text), v2._exam_file_own(text, boolean) from public, anon;
grant execute on function v2.exam_save_essay(uuid, text, text, jsonb), v2.exam_grade_essays(uuid, jsonb),
  v2._exam_file_attempt(text), v2._exam_file_own(text, boolean) to authenticated, service_role;
