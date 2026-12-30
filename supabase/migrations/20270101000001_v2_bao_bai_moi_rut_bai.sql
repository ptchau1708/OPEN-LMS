-- =============================================================================
-- SQL 54 — Báo cho thầy/cô khi học sinh nộp bài, làm xong bài; rút lại được ôn thi, đề kiểm tra, bài viết (docs/NOP_BAI.md, docs/BAO_CAO_BAI_GIAO.md)
-- Chạy sau SQL 53. Chạy lại nhiều lần không sao. Không tạo bảng mới.
--   • Hộp nộp bài: danh sách hộp trả về luôn em nào đã nộp, để thẻ của hộp hiện tên mà không phải mở hộp.
--   • Em nộp bài vào hộp, em làm xong bài giao (bài giảng, gói câu hỏi, bài đọc, gói HTML5, ôn thi, đề kiểm tra):
--     báo cho người giao; người giao không dạy lớp đó thì báo cả thầy/cô của lớp.
--   • Chuông trả về thêm "news": mỗi hộp, mỗi bài có bao nhiêu bài mới chưa xem. Thanh bên và Việc hôm nay lấy số ở đây.
--   • Em học lại một bài giảng được giao lần nữa: ghi đúng là đã xong, không còn bị nhắc "sắp hết hạn".
--   • Rút lại ôn thi, đề kiểm tra, bài viết như bài giảng, gói câu hỏi (SQL 51): ẩn với học sinh, giữ bài làm và điểm, hiện lại được.
--   • Câu viết có ảnh bài làm trên giấy: Quản trị → Lưu trữ đếm được dung lượng và dọn được ảnh không bài nào dùng nữa.
-- =============================================================================
set search_path = v2, public;

-- -----------------------------------------------------------------------------
-- 0. Cột "đã rút": { at, by }
-- -----------------------------------------------------------------------------
do $$ declare t text; begin
  foreach t in array array['onthi_assignments', 'exams', 'work_tasks'] loop
    execute format('alter table v2.%I add column if not exists withdrawn jsonb', t);
    execute format('alter table v2.%I drop constraint if exists %I', t, t || '_withdrawn_chk');
    execute format('alter table v2.%I add constraint %I check (withdrawn is null or jsonb_typeof(withdrawn) = ''object'')', t, t || '_withdrawn_chk');
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Hộp nộp bài: ai đã nộp
-- -----------------------------------------------------------------------------
-- Như SQL 46, thêm "who": mỗi em một dòng, lấy lần nộp mới nhất, em nộp sau đứng trước.
create or replace function v2_private.drop_box_json(p_box uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select jsonb_build_object(
    'now', now(), 'id', b.id, 'classId', b.class_id, 'className', c.name, 'title', b.title, 'note', b.note, 'subject', b.subject, 'tags', to_jsonb(b.tags),
    'kinds', to_jsonb(b.kinds), 'maxFiles', b.max_files, 'resend', b.resend, 'archived', b.archived,
    'createdBy', b.created_by, 'createdByName', (select p.name from v2.profiles p where p.id = b.created_by), 'createdAt', b.created_at,
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'no', r.no, 'name', r.name, 'studentIds', to_jsonb(r.student_ids), 'opensAt', r.opens_at, 'closesAt', r.closes_at,
        'sent', (select count(distinct i.student_id) from v2.drop_items i where i.round_id = r.id and i.status = 'da-nop')) order by r.no desc)
      from v2.drop_rounds r where r.box_id = b.id), '[]'::jsonb),
    'sent', (select count(distinct i.student_id) from v2.drop_items i where i.box_id = b.id and i.status = 'da-nop'),
    'items', (select count(*) from v2.drop_items i where i.box_id = b.id and i.status = 'da-nop'),
    'lastAt', (select max(i.sent_at) from v2.drop_items i where i.box_id = b.id and i.status = 'da-nop'),
    'who', coalesce((select jsonb_agg(jsonb_build_object('id', x.student_id, 'name', v2._ph_name(x.student_id), 'roundId', x.round_id, 'at', x.sent_at) order by x.sent_at desc, x.student_id)
      from (select distinct on (i.student_id) i.student_id, i.round_id, i.sent_at from v2.drop_items i
            where i.box_id = b.id and i.status = 'da-nop' order by i.student_id, i.sent_at desc, i.turn desc) x), '[]'::jsonb),
    'students', (select count(*) from v2.profiles p where p.role = 'student'
      and (p.class_id = b.class_id or exists (select 1 from v2.class_members m where m.class_id = b.class_id and m.user_id = p.id))))
  from v2.drop_boxes b join v2.classes c on c.id = b.class_id where b.id = p_box
$$;

-- Hộp đã đóng quá 7 ngày: bỏ danh sách tên cho nhẹ, thầy/cô bấm xem thì app hỏi riêng hộp đó (drop_box_get).
create or replace function v2.drop_boxes_list(p_class text default null, p_archived boolean default false) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô xem được danh sách này.' using errcode = '42501'; end if;
  return jsonb_build_object('ready', v2_private.drop_ready(), 'boxes', coalesce((
    select jsonb_agg(case when exists (select 1 from v2.drop_rounds r where r.box_id = b.id and (r.closes_at is null or r.closes_at > now() - interval '7 days'))
                          then v2_private.drop_box_json(b.id) else v2_private.drop_box_json(b.id) - 'who' end order by b.created_at desc)
    from (select x.* from v2.drop_boxes x
          where x.archived = coalesce(p_archived, false) and (p_class is null or x.class_id = p_class)
            and x.class_id in (select c.id from v2.classes c where v2.is_teacher_of_class(c.id))
          order by x.created_at desc limit 500) b), '[]'::jsonb));
end $$;

-- -----------------------------------------------------------------------------
-- 2. Báo cho ai
-- -----------------------------------------------------------------------------
-- Người giao còn dạy lớp thì chỉ báo người giao. Không thì báo thầy/cô của lớp, và người giao (ví dụ quản trị giao hộ).
create or replace function v2_private.staff_to_tell(p_class text, p_by uuid) returns uuid[]
language sql stable security definer set search_path = v2, public as $$
  select case when p_by = any (t.ids) then array[p_by]
              when exists (select 1 from v2.profiles p where p.id = p_by and p.role in ('teacher', 'admin')) then t.ids || p_by
              else t.ids end
  from (select v2._ph_teachers(p_class) as ids) t
$$;

-- Một em làm xong một bài giao. Mỗi em báo một lần cho mỗi bài (p_key: làm lại lần nữa vẫn báo, dùng cho đề kiểm tra).
create or replace function v2_private.tell_done(p_kind text, p_id text, p_title text, p_class text, p_by uuid, p_student uuid, p_link text, p_key text default null) returns void
language plpgsql security definer set search_path = v2, public as $$
begin
  if not v2._once('xong:' || p_id || ':' || coalesce(p_key, p_student::text)) then return; end if;
  perform v2._notify(v2_private.staff_to_tell(p_class, p_by), 'gv-lam-xong',
                     case p_kind when 'exam' then '%s em nộp bài kiểm tra: ' else '%s em làm xong: ' end || p_title,
                     v2._ph_name(p_student) || case p_kind when 'exam' then ' vừa nộp bài.' else ' vừa làm xong.' end,
                     p_link, jsonb_build_object('giao', p_id, 'loai', p_kind, 'classId', p_class, 'studentId', p_student), false, left('xong:' || p_id || ':' || p_class, 120));
end $$;

-- -----------------------------------------------------------------------------
-- 3. Lúc nào thì báo
-- -----------------------------------------------------------------------------
create or replace function v2_private.trg_tell_drop() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare b v2.drop_boxes;
begin
  begin
    select * into b from v2.drop_boxes where id = new.box_id;
    if b.id is not null then
      perform v2._notify(v2_private.staff_to_tell(b.class_id, b.created_by), 'gv-hop-nop', '%s bài mới trong hộp: ' || b.title, v2._ph_name(new.student_id) || ' vừa nộp bài.',
                         '/nop-bai/' || b.id, jsonb_build_object('boxId', b.id, 'classId', b.class_id, 'studentId', new.student_id), false, 'hop:' || b.id);
    end if;
  exception when others then
    -- Báo lỗi thì em vẫn nộp được bài.
    raise warning 'báo bài nộp: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists drop_items_tell on v2.drop_items;
create trigger drop_items_tell after update on v2.drop_items for each row
  when (old.status <> 'da-nop' and new.status = 'da-nop') execute function v2_private.trg_tell_drop();

-- Bài giảng: xong khi đã trả lời đủ mọi câu của bài trong lần giao này. Cùng cách tính với báo cáo (buildAssignmentReport).
create or replace function v2_private.tell_lesson(a v2.assignments, p_user uuid) returns void
language plpgsql security definer set search_path = v2, public as $$
declare v_all text[];
begin
  if a.id is null or a.withdrawn is not null or a.target_type <> 'lesson' or not v2._qpack_applies(a, p_user)
     or exists (select 1 from v2.notify_sent s where s.key = 'xong:' || a.id || ':' || p_user) then return; end if;
  select array_agg(distinct li.item_id) into v_all from v2.lesson_items li where li.lesson_id = a.target_id and li.kind in ('activity', 'video');
  if v_all is null or cardinality(v_all) > (select count(distinct e.object_id) from v2.learning_events e
       where e.assignment_id = a.id and e.user_id = p_user and e.verb = 'answered' and e.object_type = 'item' and e.object_id = any (v_all)) then return; end if;
  perform v2_private.tell_done('lesson', a.id, a.title, a.class_id, a.created_by, p_user, '/giao-bai/xem/' || a.id || '?lop=' || a.class_id);
end $$;

create or replace function v2_private.trg_tell_event() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare a v2.assignments; g v2.onthi_assignments; v_class text;
begin
  begin
    -- Dữ liệu cũ nạp bù thì không báo.
    if new.at < now() - interval '7 days' then return null; end if;
    if new.object_type = 'onthi' then
      select * into g from v2.onthi_assignments x where x.id = v2.try_uuid(new.assignment_id);
      if g.id is null or v2._onthi_asg_state(g, new.user_id) ->> 'state' is distinct from 'done' then return null; end if;
      select x.class_id into v_class from v2._onthi_asg_students(g) x where x.student_id = new.user_id limit 1;
      if v_class is not null then
        perform v2_private.tell_done('onthi', g.id::text, g.title, v_class, g.created_by, new.user_id, '/on-thi/giao/' || g.id);
      end if;
      return null;
    end if;
    select * into a from v2.assignments where id = new.assignment_id;
    if a.id is null or a.withdrawn is not null then return null; end if;
    if a.target_type = 'lesson' then
      if new.verb = 'answered' then perform v2_private.tell_lesson(a, new.user_id); end if;
    elsif new.verb = 'completed' and a.target_type = new.object_type and (new.object_type = 'qpack' or (new.object_type = 'package' and new.object_id = a.target_id))
      and v2._qpack_applies(a, new.user_id) then
      perform v2_private.tell_done(a.target_type, a.id, a.title, a.class_id, a.created_by, new.user_id,
        case a.target_type when 'qpack' then '/giao-bai/goi/' || a.id else '/giao-bai/xem/' || a.id || '?lop=' || a.class_id end);
    end if;
  exception when others then
    raise warning 'báo làm xong bài: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists learning_events_tell on v2.learning_events;
create trigger learning_events_tell after insert on v2.learning_events for each row
  when (new.assignment_id is not null and (new.verb = 'completed' or (new.verb = 'answered' and new.lesson_id is not null)))
  execute function v2_private.trg_tell_event();

-- Hai câu cuối gửi lên cùng lúc thì lần ghi nào cũng tưởng còn thiếu câu của lần kia: xem lại lúc em học xong bài.
create or replace function v2_private.trg_tell_lesson_end() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare a v2.assignments;
begin
  begin
    for a in select x.* from v2.assignments x where x.target_type = 'lesson' and x.target_id = new.lesson_id and x.withdrawn is null and x.open_at <= now()
               and x.class_id in (select p.class_id from v2.profiles p where p.id = new.user_id union select m.class_id from v2.class_members m where m.user_id = new.user_id) loop
      perform v2_private.tell_lesson(a, new.user_id);
    end loop;
  exception when others then
    raise warning 'báo học xong bài: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists lesson_progress_tell on v2.lesson_progress;
create trigger lesson_progress_tell after update on v2.lesson_progress for each row
  when (old.completed_at is null and new.completed_at is not null) execute function v2_private.trg_tell_lesson_end();

create or replace function v2_private.trg_tell_exam() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare e v2.exams;
begin
  begin
    select * into e from v2.exams where id = new.exam_id;
    if e.status = 'published' and e.withdrawn is null then
      perform v2_private.tell_done('exam', e.id, e.title, e.class_id, e.created_by, new.student_id, '/de-kiem-tra/' || e.id || '/ket-qua', new.id::text);
    end if;
  exception when others then
    raise warning 'báo nộp bài kiểm tra: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists exam_attempts_tell on v2.exam_attempts;
create trigger exam_attempts_tell after update on v2.exam_attempts for each row
  when (old.status <> 'submitted' and new.status = 'submitted') execute function v2_private.trg_tell_exam();

-- -----------------------------------------------------------------------------
-- 4. Chuông: số bài mới của từng hộp, từng bài
-- -----------------------------------------------------------------------------
-- Một dòng cho mỗi hộp / mỗi bài còn thông báo chưa đọc. "ids": các thông báo để đánh dấu đã xem. "since": em nộp từ lúc này là mới.
-- Hộp đếm đúng số bài còn trong hộp. Bài đã rút, hộp đã cất hoặc đã xoá thì thôi.
create or replace function v2_private.notify_news(p_user uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'ref', x.ref, 'classId', x.class_id, 'n', x.n, 'since', x.since, 'ids', x.ids, 'link', x.link) order by x.last desc), '[]'::jsonb)
  from (
    select k.kind, k.ref, k.class_id, k.since, k.last, k.ids, k.link,
           case when k.kind = 'gv-hop-nop' then (select count(*) from v2.drop_items i join v2.drop_boxes b on b.id = i.box_id
                                                  where i.box_id = v2.try_uuid(k.ref) and i.status = 'da-nop' and i.sent_at >= k.since and not b.archived)
                when k.loai = 'exam' then case when exists (select 1 from v2.exams e where e.id = k.ref and e.withdrawn is null) then k.total else 0 end
                when k.loai = 'onthi' then case when exists (select 1 from v2.onthi_assignments g where g.id = v2.try_uuid(k.ref) and g.withdrawn is null) then k.total else 0 end
                else case when exists (select 1 from v2.assignments a where a.id = k.ref and a.withdrawn is null) then k.total else 0 end end as n
    from (select n.kind, coalesce(n.ref ->> 'boxId', n.ref ->> 'giao') as ref, n.ref ->> 'classId' as class_id, max(n.ref ->> 'loai') as loai, max(n.link) as link,
                 min(n.created_at) as since, max(n.updated_at) as last, sum(n.count) as total, jsonb_agg(n.id order by n.id) as ids
          from v2.notifications n where n.user_id = p_user and n.read_at is null and n.kind in ('gv-hop-nop', 'gv-lam-xong')
          group by 1, 2, 3) k
  ) x where x.n > 0
$$;

create or replace function v2.notify_list(p_limit int default 50, p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  return jsonb_build_object(
    'unread', (select count(*) from v2.notifications n where n.user_id = auth.uid() and n.read_at is null),
    'news', case when v2.is_staff() then v2_private.notify_news(auth.uid()) else '[]'::jsonb end,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'link', n.link, 'ref', n.ref,
               'count', n.count, 'at', n.updated_at, 'readAt', n.read_at) order by n.updated_at desc, n.id desc)
        from (select * from v2.notifications x where x.user_id = auth.uid() and (p_before is null or x.id < p_before)
               order by x.updated_at desc, x.id desc limit greatest(1, least(coalesce(p_limit, 50), 200))) n), '[]'::jsonb));
end $$;

-- -----------------------------------------------------------------------------
-- 5. Học lại bài giảng được giao lần nữa: ghi là đã xong
-- -----------------------------------------------------------------------------
-- Như bản học offline (20261115000020). Trước đây chỉ ghi giờ xong ở lần đầu (lúc được thưởng sao); lần giao sau mở bài làm giờ xong bị xoá mà không ghi lại,
-- nên em học xong rồi vẫn bị nhắc hạn, phụ huynh vẫn nhận "chưa xong bài".
create or replace function v2.complete_lesson(p_lesson_id text, p_completed_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_uid uuid := auth.uid();
  v_role text := v2._require_user();
  v_l v2.lessons;
  v_answers jsonb;
  v_correct int;
  v_stars int;
  v_res jsonb;
  v_at timestamptz := v2._plausible_at(p_completed_at, false);
begin
  select * into v_l from v2.lessons where id = p_lesson_id;
  if not found then
    raise exception 'Không tìm thấy bài học.' using errcode = 'P0002';
  end if;
  if not v2.lesson_visible(v_l.id, v_l.owner_id, v_l.status, v_l.grade) then
    raise exception 'Bài học này chưa được mở cho em.' using errcode = '42501';
  end if;
  -- GV/phụ huynh xem thử: không cộng thưởng.
  if v_role <> 'student' then
    return jsonb_build_object('wallet', v2.wallet_json(v_uid), 'newlyUnlocked', '[]'::jsonb, 'starsAwarded', 0);
  end if;

  insert into v2.lesson_progress (user_id, lesson_id) values (v_uid, p_lesson_id) on conflict do nothing;
  select lp.answers into v_answers from v2.lesson_progress lp
  where lp.user_id = v_uid and lp.lesson_id = p_lesson_id for update;

  select count(*) into v_correct
  from jsonb_each(coalesce(v_answers, '{}'::jsonb)) e
  where jsonb_typeof(e.value) = 'object'
    and e.value ->> 'correct' = 'true'
    and coalesce(e.value ->> 'graded', 'true') <> 'false';
  v_stars := least(v_correct, 10);

  perform v2._touch_streak(v_uid);
  v_res := v2._award(v_uid, v_stars, 0, 20, left('Hoàn thành bài: ' || v_l.title, 200),
                     'lesson', p_lesson_id, 'lesson:' || p_lesson_id, v_uid);

  if (v_res ->> 'awarded')::boolean then
    update v2.lesson_progress
      set completed_at = coalesce(completed_at, v_at), stars_earned = stars_earned + v_stars
      where user_id = v_uid and lesson_id = p_lesson_id;
    insert into v2.learning_events (user_id, verb, object_type, object_id, lesson_id, result, at)
    values (v_uid, 'completed', 'lesson', p_lesson_id, p_lesson_id,
            jsonb_build_object('correct', v_correct, 'stars', v_stars) || case when p_completed_at is not null then '{"offline":true}'::jsonb else '{}'::jsonb end,
            v_at);
  else
    update v2.lesson_progress set completed_at = v_at where user_id = v_uid and lesson_id = p_lesson_id and completed_at is null;
  end if;

  return jsonb_build_object('wallet', v_res -> 'wallet', 'newlyUnlocked', v_res -> 'newlyUnlocked', 'starsAwarded', v_res -> 'stars');
end $$;

-- -----------------------------------------------------------------------------
-- 6. Rút lại ôn thi, đề kiểm tra, bài viết
-- -----------------------------------------------------------------------------
-- Mỗi loại có một hàm quyết định em nào được giao; bài đã rút thì hàm đó không trả em nào. Nhờ vậy danh sách bài, quyền làm, nhắc hạn,
-- phụ huynh tự ẩn theo. Thầy/cô (is_staff) vẫn thấy đủ để xem kết quả. Em đang làm dở lúc bị rút vẫn nộp được lần đó.
create or replace function v2._onthi_asg_students(g v2.onthi_assignments)
returns table (student_id uuid, class_id text)
language sql stable security definer set search_path = v2, public as $$
  select distinct on (x.sid) x.sid, x.cid
  from (
    select s.sid, t ->> 'classId' as cid
    from jsonb_array_elements(g.targets) t
    cross join lateral v2._class_student_ids(t ->> 'classId') as s(sid)
    where (g.withdrawn is null or v2.is_staff())
      and (jsonb_array_length(coalesce(t -> 'studentIds', '[]'::jsonb)) = 0 or (t -> 'studentIds') ? s.sid::text)
  ) x
  order by x.sid, x.cid
$$;

create or replace function v2._onthi_asg_json(g v2.onthi_assignments) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select v2.jsonb_compact(jsonb_build_object(
    'id', g.id, 'title', g.title, 'style', g.style, 'grade', g.grade, 'setIds', to_jsonb(g.set_ids), 'targets', g.targets,
    'openAt', g.open_at, 'dueAt', g.due_at, 'maxAttempts', g.max_attempts, 'unlock', g.unlock, 'latePolicy', g.late_policy,
    'notifyParents', g.notify_parents, 'extra', g.extra, 'dueExt', g.due_ext, 'createdBy', g.created_by,
    'createdByName', (select p.name from v2.profiles p where p.id = g.created_by), 'createdAt', g.created_at, 'withdrawnAt', g.withdrawn -> 'at'))
$$;

create or replace function v2._exam_applies(e v2.exams, p_student uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select e.status = 'published' and e.withdrawn is null
     and exists (select 1 from v2.class_ids_of(p_student) c where c = e.class_id)
     and (cardinality(e.student_ids) = 0 or p_student = any (e.student_ids))
$$;

create or replace function v2.exam_my_result(p_exam text) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare e v2.exams; a v2.exam_attempts;
begin
  perform v2._require_user();
  select * into e from v2.exams where id = p_exam;
  if e.id is null or e.withdrawn is not null then return null; end if;
  a := v2._exam_latest(e.id, auth.uid());
  if a.id is null or a.status <> 'submitted' then return null; end if;
  return v2._exam_result_json(e, a);
end $$;

-- Điểm của đề đã rút: thầy/cô vẫn thấy, em và phụ huynh thì không.
create or replace function v2.exam_scores(p_student uuid) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('examId', e.id, 'title', e.title, 'subject', e.subject, 'termId', e.term_id,
           'score10', a.score10, 'at', coalesce(a.submitted_at, a.started_at)) order by a.submitted_at desc), '[]'::jsonb)
  from v2.exams e
  join lateral (select * from v2.exam_attempts x where x.exam_id = e.id and x.student_id = p_student and x.status = 'submitted'
                order by x.attempt_no desc limit 1) a on true
  where v2.can_view_user(p_student) and a.score10 is not null and (e.results_policy = 'immediate' or e.released_at is not null)
    and (e.withdrawn is null or v2.is_staff())
$$;

create or replace function v2.task_visible_to_student(p_task text, p_student uuid) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (
    select 1 from v2.work_tasks t
     where t.id = p_task and (t.withdrawn is null or v2.is_staff())
       and t.class_id in (select v2.class_ids_of(p_student))
       and (cardinality(t.student_ids) = 0 or p_student::text = any (t.student_ids))
  )
$$;

-- p_on = true: rút lại; false: hiện lại. Ai xoá được bài thì rút được: ôn thi là người giao và quản trị; đề, bài viết là thầy/cô của lớp.
create or replace function v2.given_withdraw(p_kind text, p_id text, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v jsonb := case when coalesce(p_on, true) then jsonb_build_object('at', now(), 'by', auth.uid()) end; v_out jsonb;
begin
  perform v2._require_user();
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô rút được bài.' using errcode = '42501'; end if;
  -- Rút hai lần thì giữ giờ rút đầu.
  if p_kind = 'onthi' then
    update v2.onthi_assignments g set withdrawn = case when v is null then null else coalesce(g.withdrawn, v) end
    where g.id = v2.try_uuid(p_id) and (v2.is_admin() or g.created_by = auth.uid()) returning jsonb_build_object('id', g.id, 'withdrawnAt', g.withdrawn -> 'at') into v_out;
  elsif p_kind = 'exam' then
    update v2.exams e set withdrawn = case when v is null then null else coalesce(e.withdrawn, v) end
    where e.id = p_id and v2.is_teacher_of_class(e.class_id) returning jsonb_build_object('id', e.id, 'withdrawnAt', e.withdrawn -> 'at') into v_out;
  elsif p_kind = 'work' then
    update v2.work_tasks t set withdrawn = case when v is null then null else coalesce(t.withdrawn, v) end
    where t.id = p_id and v2.is_teacher_of_class(t.class_id) returning jsonb_build_object('id', t.id, 'withdrawnAt', t.withdrawn -> 'at') into v_out;
  else
    raise exception 'Loại bài không hợp lệ.' using errcode = '22023';
  end if;
  if v_out is null then raise exception 'Không tìm thấy bài này, hoặc thầy/cô không có quyền rút.' using errcode = '42501'; end if;
  return v_out;
end $$;
revoke execute on function v2.given_withdraw(text, text, boolean) from public, anon;
grant execute on function v2.given_withdraw(text, text, boolean) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Ảnh bài viết tay, bài vẽ, bản ghi của học sinh trong kho doc-to (hs/<id em>/<tệp>): đếm dung lượng, tìm tệp không bài nào dùng
-- -----------------------------------------------------------------------------
-- Chừa tệp mới gửi trong hai ngày (em đang làm bài) và tệp của mục còn trong thùng rác quản trị.
create or replace function v2_private.doc_to_left() returns table (name text, size bigint)
language sql stable security definer set search_path = v2, public as $$
  with used as materialized (
    select r.audio_path as p from v2.fluency_reads r where r.audio_path is not null
    union select w.path from v2.lesson_works w where w.path is not null
    union select x.p from v2.lesson_works w, jsonb_array_elements_text(case when jsonb_typeof(w.response -> 'photos') = 'array' then w.response -> 'photos' else '[]' end) x(p)
    union select x.p from v2.qpack_answers a, jsonb_array_elements_text(case when jsonb_typeof(a.response -> 'photos') = 'array' then a.response -> 'photos' else '[]' end) x(p)
  ), spare as materialized (
    select o.name, v2._obj_size(o.metadata)::bigint as size from storage.objects o
    where o.bucket_id = 'doc-to' and o.name like 'hs/%' and o.created_at < now() - interval '2 days' and not exists (select 1 from used u where u.p = o.name)
  )
  select s.name, s.size from spare s
  where not exists (select 1 from v2.admin_log l where l.pack is not null and l.undone_at is null and strpos(l.pack::text, s.name) > 0)
$$;

create or replace function v2.admin_orphan_files(p_limit int default 500) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_admin() then raise exception 'Chỉ quản trị.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('bucket', z.bucket_id, 'path', z.name, 'bytes', z.size) order by z.size desc)
    from (
      select o.bucket_id, o.name, v2._obj_size(o.metadata)::bigint as size
      from storage.objects o
      where (o.bucket_id = 'submissions' and not exists (select 1 from v2.work_tasks t where t.id = split_part(o.name, '/', 1)) and not v2_private.in_trash('bai-viet', split_part(o.name, '/', 1)))
         or (o.bucket_id = 'discussion' and not exists (select 1 from v2.discussions d where d.id::text = split_part(o.name, '/', 1)) and not v2_private.in_trash('thao-luan', split_part(o.name, '/', 1)))
      union all
      select 'doc-to', d.name, d.size from v2_private.doc_to_left() d
      limit greatest(1, least(coalesce(p_limit, 500), 2000))
    ) z
  ), '[]'::jsonb);
end $$;

create or replace function v2.admin_pupil_files() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_admin() then raise exception 'Chỉ quản trị.' using errcode = '42501'; end if;
  return (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum(v2._obj_size(o.metadata)), 0)) from storage.objects o where o.bucket_id = 'doc-to' and o.name like 'hs/%')
    || jsonb_build_object('orphan', (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum(d.size), 0)) from v2_private.doc_to_left() d));
end $$;
revoke execute on function v2.admin_pupil_files(), v2_private.doc_to_left() from public, anon, authenticated;
grant execute on function v2.admin_pupil_files() to authenticated, service_role;

revoke execute on function v2_private.drop_box_json(uuid), v2_private.staff_to_tell(text, uuid), v2_private.tell_done(text, text, text, text, uuid, uuid, text, text),
  v2_private.trg_tell_drop(), v2_private.tell_lesson(v2.assignments, uuid), v2_private.trg_tell_event(), v2_private.trg_tell_lesson_end(), v2_private.trg_tell_exam(),
  v2_private.notify_news(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
