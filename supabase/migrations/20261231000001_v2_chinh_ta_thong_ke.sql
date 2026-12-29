-- =============================================================================
-- SQL 53 — Chấm chính tả; kết quả mọi loại bài giao vào thống kê (docs/CHINH_TA.md, docs/BAO_CAO_BAI_GIAO.md)
-- Chạy sau SQL 52. Chạy lại nhiều lần không sao.
--   • Bài luyện Ôn thi và gói câu hỏi: cách chấm chính tả cho câu gõ chữ (chặt, nửa điểm, bỏ qua lỗi).
--   • Lần làm gói câu hỏi, bài đọc, bài ôn thi được ghi vào nhật ký học tập: Tổng quan, Kiến thức, báo cáo trường
--     và trang phụ huynh tính cả các bài này. Lần làm từ trước cũng được ghi bù.
--   • Nhắc sắp hết hạn: thêm gói câu hỏi, bài đọc, gói HTML5. Thông báo bài giảng mở đúng lần giao.
--   • Bài vẽ, ghi âm, viết của em trong bài giảng được giữ lại để thầy/cô xem.
-- =============================================================================
set search_path = v2, public;

-- -----------------------------------------------------------------------------
-- 1. Chấm chính tả
-- -----------------------------------------------------------------------------
alter table v2.onthi_sets add column if not exists spelling text;
alter table v2.onthi_sets drop constraint if exists onthi_sets_spelling_check;
alter table v2.onthi_sets add constraint onthi_sets_spelling_check check (spelling in ('strict', 'half', 'ignore'));

create or replace function v2._onthi_set_json(s v2.onthi_sets) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', s.id, 'style', s.style, 'title', s.title, 'grade', s.grade, 'subject', s.subject, 'itemIds', to_jsonb(s.item_ids),
    'minutes', s.minutes, 'points', s.points, 'passScore', s.pass_score, 'lockOrder', s.lock_order, 'position', s.position,
    'showBoard', s.show_board, 'revealAnswers', s.reveal_answers, 'status', s.status, 'spelling', s.spelling, 'createdBy', s.created_by,
    'createdByName', (select p.name from v2.profiles p where p.id = s.created_by),
    'createdAt', s.created_at, 'updatedAt', s.updated_at))
$$;

create or replace function v2.onthi_set_save(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_id uuid := v2.try_uuid(p ->> 'id');
  v_old v2.onthi_sets;
  v_row v2.onthi_sets;
  v_style text := p ->> 'style';
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_grade int := v2.try_int(p ->> 'grade');
  v_subject text := coalesce(nullif(p ->> 'subject', ''), 'khac');
  v_items text[];
  v_minutes int := v2.try_int(p ->> 'minutes');
  v_points numeric := nullif(p ->> 'points', '')::numeric;
  v_pass numeric := coalesce(nullif(p ->> 'passScore', '')::numeric, 0);
  v_status text := coalesce(nullif(p ->> 'status', ''), 'published');
  v_spell text := nullif(p ->> 'spelling', '');
  v_bad int;
begin
  perform v2._onthi_require_staff();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Bài luyện không hợp lệ.' using errcode = '22023'; end if;
  if v_style is null or v_style not in ('tn', 'vio') then raise exception 'Kiểu bài luyện chỉ là "tn" hoặc "vio".' using errcode = '22023'; end if;
  if length(v_title) not between 1 and 120 then raise exception 'Tên bài luyện từ 1 đến 120 kí tự.' using errcode = '22023'; end if;
  if v_grade is null or v_grade not between 1 and 5 then raise exception 'Khối lớp phải từ 1 đến 5.' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'itemIds') is distinct from 'array' then raise exception 'Bài luyện cần danh sách câu hỏi.' using errcode = '22023'; end if;
  select array_agg(x order by o) into v_items from jsonb_array_elements_text(p -> 'itemIds') with ordinality as t(x, o);
  v_items := coalesce(v_items, '{}');
  if cardinality(v_items) not between 1 and 60 then raise exception 'Bài luyện có từ 1 đến 60 câu.' using errcode = '22023'; end if;
  if (select count(distinct x) from unnest(v_items) x) <> cardinality(v_items) then raise exception 'Có câu hỏi bị lặp trong bài luyện.' using errcode = '22023'; end if;
  select count(*) into v_bad from unnest(v_items) x where not exists (select 1 from v2.items i where i.id = x);
  if v_bad > 0 then raise exception 'Có % câu hỏi không còn trong ngân hàng.', v_bad using errcode = '22023'; end if;
  select count(*) into v_bad from unnest(v_items) x join v2.items i on i.id = x where i.grade <> v_grade;
  if v_bad > 0 then raise exception 'Mọi câu hỏi phải thuộc lớp %.', v_grade using errcode = '22023'; end if;
  if v_minutes is null or v_minutes not between 1 and 180 then raise exception 'Thời gian làm bài từ 1 đến 180 phút.' using errcode = '22023'; end if;
  if v_points is null or v_points <= 0 or v_points > 100 then raise exception 'Điểm mỗi câu không hợp lệ.' using errcode = '22023'; end if;
  if v_pass < 0 or v_pass > cardinality(v_items) * v_points then raise exception 'Mức đạt từ 0 đến % điểm.', cardinality(v_items) * v_points using errcode = '22023'; end if;
  if v_spell is not null and v_spell not in ('strict', 'half', 'ignore') then raise exception 'Cách chấm chính tả không hợp lệ.' using errcode = '22023'; end if;
  if v_status not in ('draft', 'published') then raise exception 'Trạng thái không hợp lệ.' using errcode = '22023'; end if;

  if v_id is not null then select * into v_old from v2.onthi_sets where id = v_id; end if;
  if v_old.id is not null then
    if not (v2.is_admin() or v_old.created_by = auth.uid() or v_old.created_by is null) then
      raise exception 'Chỉ thầy/cô tạo bài này mới sửa được.' using errcode = '42501';
    end if;
    update v2.onthi_sets set style = v_style, title = v_title, grade = v_grade, subject = v_subject, item_ids = v_items,
      minutes = v_minutes, points = v_points, pass_score = v_pass, lock_order = coalesce((p ->> 'lockOrder')::boolean, false),
      position = coalesce(v2.try_int(p ->> 'position'), position), show_board = coalesce((p ->> 'showBoard')::boolean, true),
      reveal_answers = coalesce((p ->> 'revealAnswers')::boolean, true), status = v_status, spelling = v_spell, updated_at = now()
    where id = v_old.id returning * into v_row;
  else
    insert into v2.onthi_sets (style, title, grade, subject, item_ids, minutes, points, pass_score, lock_order, position, show_board, reveal_answers, status, spelling, created_by)
    values (v_style, v_title, v_grade, v_subject, v_items, v_minutes, v_points, v_pass, coalesce((p ->> 'lockOrder')::boolean, false),
      coalesce(v2.try_int(p ->> 'position'), (select coalesce(max(s.position), 0) + 1 from v2.onthi_sets s where s.style = v_style and s.grade = v_grade and s.subject = v_subject)),
      coalesce((p ->> 'showBoard')::boolean, true), coalesce((p ->> 'revealAnswers')::boolean, true), v_status, v_spell, auth.uid())
    returning * into v_row;
  end if;
  return v2._onthi_set_json(v_row);
end $$;

create or replace function v2._qpack_norm_settings(p jsonb) returns jsonb
language plpgsql immutable set search_path = v2, public as $$
declare
  v_t int := coalesce(v2.try_int(p ->> 'timeLimitMin'), 20);
  v_m int := coalesce(v2.try_int(p ->> 'maxAttempts'), 5);
  v_h boolean := coalesce((p ->> 'showHints')::boolean, true);
  v_r text := coalesce(nullif(p ->> 'reveal', ''), 'before-last');
  v_s text := nullif(p ->> 'spelling', '');
begin
  if v_t not between 0 and 180 then raise exception 'Thời gian mỗi lần làm từ 0 (không giới hạn) đến 180 phút.' using errcode = '22023'; end if;
  if v_m not between 0 and 50 then raise exception 'Số lần làm từ 0 (không giới hạn) đến 50.' using errcode = '22023'; end if;
  if v_r not in ('never', 'each', 'before-last', 'after-all') then raise exception 'Cách cho xem đáp án không hợp lệ.' using errcode = '22023'; end if;
  if v_s is not null and v_s not in ('strict', 'half', 'ignore') then raise exception 'Cách chấm chính tả không hợp lệ.' using errcode = '22023'; end if;
  return jsonb_build_object('timeLimitMin', v_t, 'maxAttempts', v_m, 'showHints', v_h, 'reveal', v_r)
    || case when v_s is null then '{}'::jsonb else jsonb_build_object('spelling', v_s) end;
end $$;

-- Thầy/cô chấm tay: giữ nguyên phần chính tả máy đã soát.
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
      v_new := jsonb_build_object('itemId', r -> 'itemId', 'type', r -> 'type', 'answered', to_jsonb(v_answered), 'points', r -> 'points')
        || case when r ? 'spelling' then jsonb_build_object('spelling', r -> 'spelling') else '{}'::jsonb end;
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

-- -----------------------------------------------------------------------------
-- 2. Lần làm gói câu hỏi, bài đọc, ôn thi → nhật ký học tập
-- -----------------------------------------------------------------------------
alter table v2.learning_events drop constraint if exists learning_events_object_type_check;
alter table v2.learning_events add constraint learning_events_object_type_check
  check (object_type in ('slide', 'item', 'lesson', 'package', 'live', 'arena', 'remediation', 'work', 'exam', 'external', 'qpack', 'onthi'));

-- Mỗi câu em đã trả lời và đã có điểm: một dòng 'answered' (kèm mã kĩ năng của câu); cả lần làm: một dòng 'completed'.
-- Gọi lại với kết quả mới (thầy/cô chấm tay) thì sửa đúng các dòng cũ. Không cộng sao.
create or replace function v2._practice_log(p_kind text, p_attempt uuid, p_user uuid, p_object text, p_assignment text,
  p_results jsonb, p_at timestamptz, p_ms int, p_score numeric) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  v_key text := case p_kind when 'qpack' then 'qp:' else 'ot:' end || p_attempt || ':';
  v_rows jsonb := case when jsonb_typeof(p_results) = 'array' then p_results else '[]'::jsonb end;
begin
  -- Câu vừa trở lại "chờ chấm" thì bỏ dòng cũ.
  delete from v2.learning_events e
   where e.user_id = p_user and e.client_event_id = any (array(
     select v_key || left(md5(r ->> 'itemId'), 16) from jsonb_array_elements(v_rows) r where coalesce((r ->> 'pending')::boolean, false)));

  insert into v2.learning_events (user_id, verb, object_type, object_id, assignment_id, result, at, client_event_id)
  select p_user, 'answered', 'item', x.item, p_assignment,
         v2.jsonb_compact(jsonb_build_object('graded', true, 'correct', x.ok, 'score', x.f, 'source', p_kind, 'durationMs', x.ms,
           'skills', (select jsonb_agg(k.skill_code order by k.position) from v2.item_skills k where k.item_id = x.item))),
         p_at, v_key || left(md5(x.item), 16)
  from (
    select distinct on (r ->> 'itemId') r ->> 'itemId' as item, coalesce((r ->> 'correct')::boolean, false) as ok, v2.try_int(r ->> 'ms') as ms,
           round(greatest(0, least(1, coalesce((r ->> 'fraction')::numeric, (r ->> 'earned')::numeric / nullif((r ->> 'points')::numeric, 0), 0))), 2)::float8 as f
    from jsonb_array_elements(v_rows) r
    where coalesce((r ->> 'answered')::boolean, false) and not coalesce((r ->> 'pending')::boolean, false)
      and coalesce((r ->> 'points')::numeric, 0) > 0 and length(r ->> 'itemId') between 1 and 128
  ) x
  on conflict (user_id, client_event_id) where client_event_id is not null
  do update set verb = excluded.verb, object_type = excluded.object_type, object_id = excluded.object_id,
                assignment_id = excluded.assignment_id, result = excluded.result, at = excluded.at;

  insert into v2.learning_events (user_id, verb, object_type, object_id, assignment_id, result, at, client_event_id)
  values (p_user, 'completed', p_kind, left(p_object, 128), p_assignment,
          v2.jsonb_compact(jsonb_build_object('score', round(greatest(0, least(1, coalesce(p_score, 0))), 3)::float8, 'durationMs', p_ms)), p_at, v_key || 'xong')
  on conflict (user_id, client_event_id) where client_event_id is not null
  do update set verb = excluded.verb, object_type = excluded.object_type, object_id = excluded.object_id,
                assignment_id = excluded.assignment_id, result = excluded.result, at = excluded.at;
end $$;

create or replace function v2._trg_practice_log() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  if new.status <> 'submitted' or (tg_op = 'UPDATE' and old.status = 'submitted' and old.results is not distinct from new.results) then return null; end if;
  begin
    if tg_table_name = 'qpack_attempts' then
      perform v2._practice_log('qpack', new.id, new.student_id, coalesce(new.pack_id::text, new.assignment_id), new.assignment_id,
                               new.results, new.submitted_at, new.duration_ms, new.score / 10);
    else
      perform v2._practice_log('onthi', new.id, new.student_id, new.set_id::text, new.assignment_id::text,
                               new.results, new.submitted_at, new.duration_ms, new.score / nullif(new.max_score, 0));
    end if;
    if (tg_op = 'INSERT' or old.status <> 'submitted') and (new.submitted_at at time zone 'Asia/Ho_Chi_Minh')::date = v2.today_vn() then
      perform v2._touch_streak(new.student_id);
    end if;
  exception when others then
    -- Ghi nhật ký lỗi thì em vẫn nộp được bài.
    raise warning 'ghi nhật ký %: %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists qpack_attempts_log on v2.qpack_attempts;
create trigger qpack_attempts_log after insert or update on v2.qpack_attempts for each row execute function v2._trg_practice_log();
drop trigger if exists onthi_attempts_log on v2.onthi_attempts;
create trigger onthi_attempts_log after insert or update on v2.onthi_attempts for each row execute function v2._trg_practice_log();
revoke execute on function v2._practice_log(text, uuid, uuid, text, text, jsonb, timestamptz, int, numeric), v2._trg_practice_log() from public, anon, authenticated;

-- Ghi bù các lần làm đã nộp từ trước.
do $$
declare t record;
begin
  for t in select * from v2.qpack_attempts where status = 'submitted' and submitted_at is not null loop
    perform v2._practice_log('qpack', t.id, t.student_id, coalesce(t.pack_id::text, t.assignment_id), t.assignment_id, t.results, t.submitted_at, t.duration_ms, t.score / 10);
  end loop;
  for t in select * from v2.onthi_attempts where status = 'submitted' and submitted_at is not null loop
    perform v2._practice_log('onthi', t.id, t.student_id, t.set_id::text, t.assignment_id::text, t.results, t.submitted_at, t.duration_ms, t.score / nullif(t.max_score, 0));
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Thông báo bài mới, nhắc sắp hết hạn
-- -----------------------------------------------------------------------------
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
                     case a.target_type when 'lesson' then '/bai/' || a.target_id || '?giao=' || a.id
                                        when 'qpack' then '/goi-cau-hoi/' || a.id
                                        when 'package' then '/goi/' || a.target_id || '?giao=' || a.id
                                        else '/' end,
                     jsonb_build_object('assignmentId', a.id), false, 'asg:' || a.class_id);
end $$;

create or replace function v2._due_notify() returns int
language plpgsql security definer set search_path = v2, public as $$
declare
  r record; g v2.onthi_assignments; n int := 0; v_due timestamptz; v_st jsonb;
  v_end timestamptz := ((v2.today_vn() + 2)::timestamp) at time zone 'Asia/Ho_Chi_Minh';
begin
  for r in
    select a.id, a.title, a.class_id, a.target_type, a.target_id, a.due_at, s.sid
      from v2.assignments a
      cross join lateral unnest(case when cardinality(a.student_ids) > 0
                                     then (select coalesce(array_agg(x::uuid), '{}') from unnest(a.student_ids) x where x ~ '^[0-9a-fA-F-]{36}$')
                                     else v2._ph_students(a.class_id) end) as s(sid)
     where a.target_type in ('lesson', 'qpack', 'package') and a.withdrawn is null and a.due_at > now() and a.due_at <= v_end and a.open_at <= now()
       and not case a.target_type
             when 'lesson' then exists (select 1 from v2.lesson_progress lp where lp.user_id = s.sid and lp.lesson_id = a.target_id and lp.completed_at >= a.open_at)
             when 'qpack' then exists (select 1 from v2.qpack_attempts t where t.assignment_id = a.id and t.student_id = s.sid and t.status = 'submitted')
             else exists (select 1 from v2.learning_events e where e.user_id = s.sid and e.verb = 'completed' and e.object_type = 'package'
                            and e.object_id = a.target_id and e.at >= a.open_at)
           end
  loop
    if not v2._once('due:' || r.id || ':' || r.sid) then continue; end if;
    perform v2._notify(array[r.sid], 'hs-han-bai', 'Sắp hết hạn: ' || r.title,
                       'Hạn ' || to_char(r.due_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || '. Em làm nốt nhé!',
                       case r.target_type when 'qpack' then '/goi-cau-hoi/' || r.id
                                          when 'package' then '/goi/' || r.target_id || '?giao=' || r.id
                                          else '/bai/' || r.target_id || '?giao=' || r.id end,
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

-- -----------------------------------------------------------------------------
-- 4. Bài vẽ, ghi âm, viết, bình chọn của em trong bài giảng
-- -----------------------------------------------------------------------------
-- Mỗi em mỗi câu mỗi lần giao giữ bài mới nhất. Ảnh và bản ghi nằm ở kho riêng tư doc-to: hs/<id học sinh>/<tệp>.
create table if not exists v2.lesson_works (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references v2.profiles (id) on delete cascade,
  lesson_id text not null references v2.lessons (id) on delete cascade,
  assignment_id text not null default '',
  item_id text not null,
  kind text not null check (kind in ('DRAW', 'RECORD_READ', 'OPEN_RESPONSE', 'POLL')),
  response jsonb not null default '{}'::jsonb check (jsonb_typeof(response) = 'object' and pg_column_size(response) <= 20000),
  path text check (path is null or length(path) <= 200),
  at timestamptz not null default now(),
  unique (user_id, lesson_id, assignment_id, item_id)
);
create index if not exists lesson_works_lesson_idx on v2.lesson_works (lesson_id, assignment_id);
alter table v2.lesson_works enable row level security;
drop policy if exists lesson_works_read on v2.lesson_works;
create policy lesson_works_read on v2.lesson_works for select to authenticated using ((select v2.can_view_user(user_id)));
revoke all on v2.lesson_works from public, anon, authenticated;
grant select on v2.lesson_works to authenticated;   -- ghi: chỉ qua lesson_work_save
grant all on v2.lesson_works to service_role;

-- Trả về đường dẫn tệp cũ vừa bị thay (máy em xoá tệp đó khỏi kho), hoặc null.
create or replace function v2.lesson_work_save(p_lesson text, p_item text, p_response jsonb, p_assignment text default null, p_path text default null)
returns text
language plpgsql volatile security definer set search_path = v2, public as $$
declare v_uid uuid := auth.uid(); v_kind text; v_old text; a v2.assignments;
begin
  perform v2._require_user();
  select i.type into v_kind from v2.items i join v2.lesson_items li on li.item_id = i.id where i.id = p_item and li.lesson_id = p_lesson limit 1;
  if v_kind is null or v_kind not in ('DRAW', 'RECORD_READ', 'OPEN_RESPONSE', 'POLL') then
    raise exception 'Câu này không thuộc bài giảng.' using errcode = 'P0002';
  end if;
  if p_path is not null and p_path not like 'hs/' || v_uid || '/%' then
    raise exception 'Đường dẫn tệp không hợp lệ.' using errcode = '42501';
  end if;
  if nullif(p_assignment, '') is not null then
    select * into a from v2.assignments where id = p_assignment;
    if a.id is null or a.target_id <> p_lesson or not v2._qpack_applies(a, v_uid) then p_assignment := null; end if;
  end if;
  select w.path into v_old from v2.lesson_works w
   where w.user_id = v_uid and w.lesson_id = p_lesson and w.assignment_id = coalesce(p_assignment, '') and w.item_id = p_item;
  insert into v2.lesson_works (user_id, lesson_id, assignment_id, item_id, kind, response, path)
  values (v_uid, p_lesson, coalesce(p_assignment, ''), p_item, v_kind, coalesce(p_response, '{}'::jsonb), p_path)
  on conflict (user_id, lesson_id, assignment_id, item_id) do update set response = excluded.response, path = excluded.path, kind = excluded.kind, at = now();
  return case when v_old is distinct from p_path then v_old end;
end $$;
revoke execute on function v2.lesson_work_save(text, text, jsonb, text, text) from public, anon;
grant execute on function v2.lesson_work_save(text, text, jsonb, text, text) to authenticated;

-- Kho doc-to: em tải thêm được ảnh bài vẽ của mình.
drop policy if exists doc_to_insert on storage.objects;
create policy doc_to_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'doc-to' and (select v2.has_profile()) and v2._doc_to_owner(name) = auth.uid()
  and ((split_part(name, '/', 1) = 'mau' and v2.is_staff() and name ~* '\.(webm|ogg|m4a|mp3|wav)$')
    or (split_part(name, '/', 1) = 'hs' and name ~* '\.(webm|ogg|m4a|mp3|wav|png|jpg|webp)$')
    or (split_part(name, '/', 1) = 'anh' and v2.is_staff() and name ~* '\.(jpg|jpeg|png|webp)$'))
);

notify pgrst, 'reload schema';
