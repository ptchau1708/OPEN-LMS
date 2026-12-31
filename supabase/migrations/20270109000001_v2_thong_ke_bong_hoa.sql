-- =============================================================================
-- OPEN-EDU · SQL 62 · Thống kê bông hoa của lớp và từng học sinh, ghi rõ hoa đến từ việc nào — cần SQL 1–56.
--   Tài liệu: docs/BONG_HOA.md.
--
--   • Không đổi số hoa của em nào. Mọi lần cộng, trừ hoa vốn đã nằm trong sổ v2.reward_ledger; tệp này chỉ thêm cách đọc.
--   • Câu trả lời đúng lúc tự luyện trước đây ghi chung một kiểu. Từ nay ghi thêm cột origin: Leo tháp, Ôn lại cho chắc,
--     Luyện theo dạng (hàm grade gọi record_grade_from). Lượt cũ thì suy ra từ dấu vết còn lại (mục 4).
--   • Chỉ thầy/cô của lớp và quản trị xem được.
-- Chạy lại nhiều lần được.
-- =============================================================================

alter table v2.reward_ledger add column if not exists origin text;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'v2.reward_ledger'::regclass and conname = 'reward_ledger_origin_check') then
    alter table v2.reward_ledger add constraint reward_ledger_origin_check check (origin is null or origin in ('leo-thap', 'on-lai', 'luyen-dang'));
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Nguồn của một dòng sổ — bản TS: flowerSourceOf (packages/data/src/flowers/stats.ts)
-- -----------------------------------------------------------------------------
-- 'item:<câu>:<ngữ cảnh>' → 'lesson:<bài>', 'live:<buổi>', 'assignment:<bài giao>', 'free'.
create or replace function v2._flower_ctx(p_source text, p_key text) returns text
language sql immutable set search_path = v2, public as $$
  select case when starts_with(p_key, 'item:' || p_source || ':') then substr(p_key, length('item:' || p_source || ':') + 1) end
$$;

create or replace function v2._flower_src(p_type text, p_source text, p_key text, p_origin text) returns text
language sql immutable set search_path = v2, public as $$
  select case p_type
    when 'shop' then 'doi-do'
    when 'lesson' then 'bai-giang'
    when 'live' then 'truc-tiep'
    when 'arena' then 'dau'
    when 'work' then 'bai-viet'
    when 'behavior' then 'khen'
    when 'bonus' then 'khen'
    else case split_part(coalesce(v2._flower_ctx(p_source, p_key), ''), ':', 1)
      when 'lesson' then 'bai-giang'
      when 'assignment' then 'bai-giang'
      when 'live' then 'truc-tiep'
      else coalesce(p_origin, 'tu-luyen') end
  end
$$;

-- -----------------------------------------------------------------------------
-- 2. Cả lớp: mỗi em đang có bao nhiêu, trong đợt nhận từ đâu, đổi đồ hết bao nhiêu
-- -----------------------------------------------------------------------------
create or replace function v2.flower_stats(p_class text, p_from timestamptz default null, p_to timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  if not v2.is_teacher_of_class(p_class) then raise exception 'Chỉ thầy/cô của lớp mới xem được thống kê bông hoa.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('userId', u.id, 'balance', greatest(coalesce(t.balance, 0), 0), 'spent', coalesce(t.spent, 0), 'sources', coalesce(s.sources, '{}'::jsonb)))
    from (select distinct z.id from v2._class_student_ids(p_class) z(id)) u
    left join lateral (
      select sum(r.coins)::int as balance,
             (-sum(r.coins) filter (where r.coins < 0 and r.at >= coalesce(p_from, '-infinity') and r.at < coalesce(p_to, 'infinity')))::int as spent
      from v2.reward_ledger r where r.user_id = u.id) t on true
    left join lateral (
      select jsonb_object_agg(x.src, x.n) as sources from (
        select v2._flower_src(r.source_type, r.source_id, r.dedupe_key, r.origin) as src, sum(r.coins)::int as n
        from v2.reward_ledger r
        where r.user_id = u.id and r.coins > 0 and r.at >= coalesce(p_from, '-infinity') and r.at < coalesce(p_to, 'infinity')
        group by 1) x) s on true), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Từng việc: gộp theo ngày (giờ Việt Nam), nguồn, tên bài. p_user rỗng = cả lớp
-- -----------------------------------------------------------------------------
create or replace function v2.flower_log(p_class text, p_user uuid default null, p_from timestamptz default null, p_to timestamptz default null, p_limit int default 3000) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_users uuid[];
  v_limit int := greatest(1, least(5000, coalesce(p_limit, 3000)));
begin
  perform v2._require_user();
  if not v2.is_teacher_of_class(p_class) then raise exception 'Chỉ thầy/cô của lớp mới xem được thống kê bông hoa.' using errcode = '42501'; end if;
  v_users := array(select distinct z.id from v2._class_student_ids(p_class) z(id) where p_user is null or z.id = p_user);
  if p_user is not null and cardinality(v_users) = 0 then raise exception 'Em này không có trong lớp.' using errcode = 'P0002'; end if;
  return (
    with raw as (
      select r.*, v2._flower_src(r.source_type, r.source_id, r.dedupe_key, r.origin) as src,
             case when r.source_type = 'item' then v2._flower_ctx(r.source_id, r.dedupe_key) end as ctx
      from v2.reward_ledger r
      where r.user_id = any (v_users) and r.coins <> 0 and r.at >= coalesce(p_from, '-infinity') and r.at < coalesce(p_to, 'infinity')
    ), named as (
      select raw.user_id, raw.at, raw.coins, raw.src, raw.source_type, (raw.at at time zone 'Asia/Ho_Chi_Minh')::date as day,
             case raw.source_type when 'item' then coalesce(l.title, a.title)
                                  when 'lesson' then coalesce(l.title, nullif(raw.reason, ''))
                                  else nullif(raw.reason, '') end as title,
             case when l.id is not null then l.subject else i.subject end as subject,
             case when raw.source_type in ('behavior', 'bonus', 'live') then t.name end as by_name
      from raw
      left join v2.items i on raw.source_type = 'item' and i.id = raw.source_id
      left join v2.live_sessions ls on ls.id = case when raw.ctx like 'live:%' then substr(raw.ctx, 6)::uuid end
      left join v2.lessons l on l.id = case when raw.source_type = 'lesson' then raw.source_id when raw.ctx like 'lesson:%' then substr(raw.ctx, 8) else ls.lesson_id end
      left join v2.assignments a on a.id = case when raw.ctx like 'assignment:%' then substr(raw.ctx, 12) end
      left join v2.profiles t on t.id = raw.created_by
    ), g as (
      select n.user_id, n.day, n.src, n.title, n.subject, n.by_name, max(n.at) as at, sum(n.coins)::int as coins,
             (count(*) filter (where n.source_type = 'item'))::int as answers,
             (count(*) filter (where n.source_type not in ('item', 'lesson')))::int as times,
             bool_or(n.source_type = 'lesson') as done
      from named n group by n.user_id, n.day, n.src, n.title, n.subject, n.by_name
    ), top as (select g.* from g order by g.at desc, g.user_id, g.src limit v_limit)
    select jsonb_build_object('more', (select count(*) from g) > v_limit,
      'rows', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'userId', top.user_id, 'day', top.day, 'at', top.at, 'source', top.src, 'title', top.title, 'subject', top.subject, 'by', top.by_name,
        'coins', top.coins, 'answers', nullif(top.answers, 0), 'times', nullif(top.times, 0), 'done', case when top.done then true end)) order by top.at desc, top.user_id, top.src) from top), '[]'::jsonb))
  );
end $$;

-- -----------------------------------------------------------------------------
-- 4. Ghi nguồn khi em tự luyện. record_grade giữ nguyên; hàm grade cũ vẫn chạy như trước
-- -----------------------------------------------------------------------------
create or replace function v2.record_grade_from(
  p_origin text, p_user uuid, p_item_id text, p_response jsonb, p_graded boolean, p_correct boolean, p_score real,
  p_lesson_id text default null, p_assignment_id text default null, p_live_session_id uuid default null, p_slide_index int default null,
  p_duration_ms int default null, p_client_event_id text default null, p_answered_at timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
declare v jsonb;
begin
  v := v2.record_grade(p_user => p_user, p_item_id => p_item_id, p_response => p_response, p_graded => p_graded, p_correct => p_correct, p_score => p_score,
    p_lesson_id => p_lesson_id, p_assignment_id => p_assignment_id, p_live_session_id => p_live_session_id, p_slide_index => p_slide_index,
    p_duration_ms => p_duration_ms, p_client_event_id => p_client_event_id, p_answered_at => p_answered_at);
  if p_origin in ('leo-thap', 'on-lai', 'luyen-dang') and p_lesson_id is null and p_assignment_id is null and p_live_session_id is null
     and coalesce((v ->> 'starsAwarded')::int, 0) > 0 then
    update v2.reward_ledger set origin = p_origin where user_id = p_user and dedupe_key = 'item:' || p_item_id || ':free' and origin is null;
  end if;
  return v;
end $$;

-- Lượt cũ chưa ghi mục: suy ra từ dấu vết còn lại, không chắc thì để trống (trang hiện 'Tự luyện (lượt cũ)').
-- a) Câu nằm trong một bộ Ôn lại cho chắc em vừa làm xong (sự kiện ghi đủ danh sách câu).
update v2.reward_ledger r set origin = 'on-lai'
from v2.learning_events e
where e.object_type = 'remediation' and e.verb = 'completed' and jsonb_typeof(e.result -> 'itemIds') = 'array'
  and r.user_id = e.user_id and r.source_type = 'item' and r.origin is null and r.dedupe_key = 'item:' || r.source_id || ':free'
  and e.result -> 'itemIds' ? r.source_id and r.at between e.at - interval '3 hours' and e.at + interval '1 minute';

-- b) Trong vòng 10 phút em đúng câu của từ ba môn trở lên, có câu không nằm trong bộ ôn thi nào: chỉ Leo tháp mới trộn như vậy
--    (Luyện theo dạng chỉ lấy câu trong bộ ôn thi, Ôn lại cho chắc chỉ một mạch kiến thức).
update v2.reward_ledger r set origin = 'leo-thap'
where r.source_type = 'item' and r.origin is null and r.dedupe_key = 'item:' || r.source_id || ':free'
  and (select count(distinct i.subject) >= 3 and bool_or(not exists (select 1 from v2.onthi_sets s where q.source_id = any (s.item_ids)))
       from v2.reward_ledger q join v2.items i on i.id = q.source_id
       where q.user_id = r.user_id and q.source_type = 'item' and q.dedupe_key = 'item:' || q.source_id || ':free' and q.origin is distinct from 'on-lai'
         and q.at between r.at - interval '10 minutes' and r.at + interval '10 minutes');

-- -----------------------------------------------------------------------------
-- 5. Quyền
-- -----------------------------------------------------------------------------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'v2' and p.proname in ('_flower_ctx', '_flower_src', 'flower_stats', 'flower_log', 'record_grade_from') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.flower_stats(text, timestamptz, timestamptz), v2.flower_log(text, uuid, timestamptz, timestamptz, int) to authenticated;

notify pgrst, 'reload schema';
