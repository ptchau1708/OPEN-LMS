-- =============================================================================
-- OPEN-EDU · SQL 66 · Thống kê leo tháp, đấu 1–1, giải đấu của lớp và từng học sinh — cần SQL 1–64 (chạy trước hay sau SQL 65 đều được).
--   Tài liệu: docs/DAU_TRUONG.md mục 6.
--
--   • Leo tháp: trước đây máy chủ không lưu em leo tới tầng mấy (kỉ lục chỉ nằm trong máy của em). Từ khi chạy tệp này, mỗi lượt leo
--     được ghi lại ngay lúc hàm grade chấm câu: v2.tower_runs (lượt), v2.tower_answers (từng câu). Số tầng do máy chủ tính, máy em không gửi lên.
--     Không cần triển khai lại hàm grade. Lượt leo trước đó không có dữ liệu để dựng lại.
--   • Đấu 1–1, giải đấu: dữ liệu vốn đã có (duels, duel_answers, cup_matches), tệp này chỉ thêm cách đọc.
--   • Chỉ thầy/cô của lớp, của em và quản trị xem được. Không đổi sao, hoa, điểm xếp hạng.
-- Chạy lại nhiều lần được.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Lượt leo tháp. Luật như app (TOWER_PER_FLOOR, TOWER_HEARTS ở packages/contracts/src/arenaStats.ts): mỗi tầng 3 câu, sai 3 câu thì hết lượt
-- -----------------------------------------------------------------------------
create table if not exists v2.tower_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references v2.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  -- true = hết ba trái tim, hoặc em đã vào leo lượt khác.
  ended boolean not null default false,
  answered int not null default 0,
  correct int not null default 0,
  -- Số tầng đã qua. Câu sai thứ ba làm dừng ở giữa tầng nên tầng đó không tính.
  floors int generated always as (case when answered - correct >= 3 then greatest(answered - 1, 0) / 3 else answered / 3 end) stored,
  check (correct between 0 and answered)
);
create index if not exists tower_runs_user_idx on v2.tower_runs (user_id, started_at desc);
create table if not exists v2.tower_answers (
  run_id uuid not null references v2.tower_runs (id) on delete cascade,
  q int not null,
  item_id text not null,
  correct boolean not null,
  at timestamptz not null default now(),
  primary key (run_id, q)
);
alter table v2.tower_runs enable row level security;
alter table v2.tower_answers enable row level security;
-- Không có policy: đọc / ghi qua các hàm bên dưới.
revoke all on v2.tower_runs, v2.tower_answers from public, anon, authenticated;

-- Ghi một câu vào lượt đang leo; không có lượt dở (hoặc bỏ dở quá 30 phút) thì mở lượt mới.
create or replace function v2._tower_log(p_user uuid, p_item text, p_correct boolean, p_at timestamptz) returns void
language plpgsql volatile security definer set search_path = v2, public as $$
declare
  r v2.tower_runs;
  v_at timestamptz := v2._plausible_at(p_at, false);
begin
  perform pg_advisory_xact_lock(hashtextextended('tower:' || p_user::text, 0));
  select * into r from v2.tower_runs t
   where t.user_id = p_user and not t.ended and t.started_at <= v_at and t.last_at > v_at - interval '30 minutes'
   order by t.started_at desc limit 1;
  if not found then
    update v2.tower_runs set ended = true where user_id = p_user and not ended and last_at <= v_at;
    insert into v2.tower_runs (user_id, started_at, last_at) values (p_user, v_at, v_at) returning * into r;
  end if;
  insert into v2.tower_answers (run_id, q, item_id, correct, at) values (r.id, r.answered, p_item, coalesce(p_correct, false), v_at);
  update v2.tower_runs set answered = r.answered + 1, correct = r.correct + (coalesce(p_correct, false))::int, last_at = greatest(r.last_at, v_at),
    ended = (r.answered + 1) - (r.correct + (coalesce(p_correct, false))::int) >= 3
  where id = r.id;
end $$;

-- Em mở trang Leo tháp: lượt đang dở (em đã thoát ra) khép lại. Trả tầng cao nhất em từng lên, máy nào cũng thấy.
create or replace function v2.tower_open() returns jsonb
language plpgsql volatile security definer set search_path = v2, public as $$
begin
  perform v2._require_user();
  update v2.tower_runs set ended = true where user_id = auth.uid() and not ended;
  return jsonb_build_object('best', coalesce((select max(floors) from v2.tower_runs where user_id = auth.uid()), 0));
end $$;

-- Hàm grade gọi hàm này cho câu em tự luyện (SQL 62); thêm phần ghi lượt leo tháp, còn lại giữ nguyên.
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
  if p_origin in ('leo-thap', 'on-lai', 'luyen-dang') and p_lesson_id is null and p_assignment_id is null and p_live_session_id is null then
    if coalesce((v ->> 'starsAwarded')::int, 0) > 0 then
      update v2.reward_ledger set origin = p_origin where user_id = p_user and dedupe_key = 'item:' || p_item_id || ':free' and origin is null;
    end if;
    if p_origin = 'leo-thap' and coalesce(p_graded, false) and not coalesce((v ->> 'duplicate')::boolean, false) then
      -- Ghi lượt leo mà hỏng thì em vẫn phải nhận được kết quả chấm.
      begin
        perform v2._tower_log(p_user, p_item_id, coalesce(p_correct, false), p_answered_at);
      exception when others then
        raise warning 'tower log: %', sqlerrm;
      end;
    end if;
  end if;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Đọc số liệu. "Lượt" = một em chơi một lần: trận giữa hai bạn cùng lớp tính hai lượt
-- -----------------------------------------------------------------------------
-- Trận đấu 1–1 đã xong của từng em (không gồm trận trong giải).
create or replace function v2._arena_duels(p_users uuid[], p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, duel_id uuid, at timestamptz, subject text, bot boolean, outcome text, opponent uuid, forfeit_by uuid, total int, answered int, correct int, ms bigint)
language sql stable security definer set search_path = v2, public as $$
  select u.id, d.id, d.ended_at, d.subject, d.mode = 'bot',
         case when d.winner = u.id then 'win' when d.winner is null and not d.winner_bot then 'draw' else 'lose' end,
         (select o from unnest(d.players) o where o <> u.id limit 1), d.forfeit_by, cardinality(d.item_ids), a.n, a.c, a.ms
  from v2.duels d
  cross join lateral (select x as id from unnest(d.players) x where x = any (p_users)) u
  cross join lateral (select count(*)::int as n, (count(*) filter (where z.correct))::int as c, coalesce(sum(z.ms), 0)::bigint as ms
                      from v2.duel_answers z where z.duel_id = d.id and z.user_id = u.id) a
  where d.players && p_users and d.status = 'finished' and d.mode in ('queue', 'code', 'challenge', 'bot')
    and d.ended_at >= coalesce(p_from, '-infinity') and d.ended_at < coalesce(p_to, 'infinity')
$$;

-- Trận trong giải đã có kết quả của từng em. fought = có thi đấu (bỏ lượt miễn đấu, và trận cả hai đều vắng).
create or replace function v2._arena_cup_matches(p_users uuid[], p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, cup_id uuid, duel_id uuid, at timestamptz, won boolean, fought boolean, answered int, correct int)
language sql stable security definer set search_path = v2, public as $$
  select u.id, m.cup_id, m.duel_id, m.decided_at, m.winner = u.id, m.decided_by in ('play', 'walkover', 'teacher'),
         coalesce((m.result -> u.id::text ->> 'answered')::int, 0), coalesce((m.result -> u.id::text ->> 'correct')::int, 0)
  from v2.cup_matches m join v2.cups c on c.id = m.cup_id
  cross join lateral (select x as id from unnest(array[m.p1, m.p2]) x where x = any (p_users)) u
  where (m.p1 = any (p_users) or m.p2 = any (p_users)) and m.status = 'done' and c.status in ('running', 'finished')
    and m.decided_at >= coalesce(p_from, '-infinity') and m.decided_at < coalesce(p_to, 'infinity')
$$;

-- Giải em có tên, diễn ra (ít nhất một phần) trong đợt.
create or replace function v2._arena_cups(p_users uuid[], p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, cup_id uuid, place text)
language sql stable security definer set search_path = v2, public as $$
  select p.user_id, c.id,
         case when c.status <> 'finished' or c.finished_at >= coalesce(p_to, 'infinity') then null
              when c.champion = p.user_id then 'vo-dich' when c.runner_up = p.user_id then 'a-quan' when p.user_id = any (c.thirds) then 'hang-ba' end
  from v2.cup_players p join v2.cups c on c.id = p.cup_id
  where p.user_id = any (p_users) and c.status in ('running', 'finished')
    and coalesce(c.started_at, c.start_at) < coalesce(p_to, 'infinity') and coalesce(c.finished_at, now()) >= coalesce(p_from, '-infinity')
$$;

-- Tổng của từng em, kể cả em chưa chơi.
create or replace function v2._arena_totals(p_users uuid[], p_from timestamptz, p_to timestamptz) returns table (user_id uuid, j jsonb)
language sql stable security definer set search_path = v2, public as $$
  with t as (
    select r.user_id, count(*)::int as runs, max(r.floors) as best, sum(r.floors)::int as floors, sum(r.answered)::int as answered, sum(r.correct)::int as correct, max(r.last_at) as last
    from v2.tower_runs r
    where r.user_id = any (p_users) and r.answered > 0 and r.started_at >= coalesce(p_from, '-infinity') and r.started_at < coalesce(p_to, 'infinity')
    group by r.user_id
  ), d as (
    select x.user_id, count(*)::int as played, (count(*) filter (where x.outcome = 'win'))::int as wins, (count(*) filter (where x.outcome = 'draw'))::int as draws,
      (count(*) filter (where x.outcome = 'lose'))::int as losses, (count(*) filter (where x.bot))::int as bot,
      sum(x.answered)::int as answered, sum(x.correct)::int as correct, sum(x.ms)::bigint as ms, max(x.at) as last
    from v2._arena_duels(p_users, p_from, p_to) x group by x.user_id
  ), m as (
    select x.user_id, (count(*) filter (where x.fought))::int as played, (count(*) filter (where x.fought and x.won))::int as wins,
      sum(x.answered)::int as answered, sum(x.correct)::int as correct, max(x.at) filter (where x.answered > 0) as last
    from v2._arena_cup_matches(p_users, p_from, p_to) x group by x.user_id
  ), c as (
    select x.user_id, count(*)::int as cups, (count(*) filter (where x.place = 'vo-dich'))::int as g, (count(*) filter (where x.place = 'a-quan'))::int as s, (count(*) filter (where x.place = 'hang-ba'))::int as b
    from v2._arena_cups(p_users, p_from, p_to) x group by x.user_id
  )
  select u.id, jsonb_strip_nulls(jsonb_build_object('userId', u.id, 'lastAt', greatest(t.last, d.last, m.last),
    'tower', jsonb_build_object('runs', coalesce(t.runs, 0), 'best', coalesce(t.best, 0), 'floors', coalesce(t.floors, 0), 'answered', coalesce(t.answered, 0), 'correct', coalesce(t.correct, 0)),
    'duel', jsonb_build_object('played', coalesce(d.played, 0), 'wins', coalesce(d.wins, 0), 'draws', coalesce(d.draws, 0), 'losses', coalesce(d.losses, 0), 'bot', coalesce(d.bot, 0),
                               'answered', coalesce(d.answered, 0), 'correct', coalesce(d.correct, 0), 'ms', coalesce(d.ms, 0)),
    'cup', jsonb_build_object('cups', coalesce(c.cups, 0), 'played', coalesce(m.played, 0), 'wins', coalesce(m.wins, 0), 'champion', coalesce(c.g, 0), 'runnerUp', coalesce(c.s, 0), 'third', coalesce(c.b, 0),
                              'answered', coalesce(m.answered, 0), 'correct', coalesce(m.correct, 0))))
  from unnest(p_users) u(id) left join t on t.user_id = u.id left join d on d.user_id = u.id left join m on m.user_id = u.id left join c on c.user_id = u.id
$$;

-- Đúng sai theo môn và kĩ năng (kĩ năng đầu tiên của câu), tách theo trò.
create or replace function v2._arena_tallies(p_users uuid[], p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = v2, public as $$
  with a as (
    select 'thap' as play, r.user_id, x.item_id, x.correct, null::text as subject
    from v2.tower_runs r join v2.tower_answers x on x.run_id = r.id
    where r.user_id = any (p_users) and r.started_at >= coalesce(p_from, '-infinity') and r.started_at < coalesce(p_to, 'infinity')
    union all
    select 'dau', d.user_id, x.item_id, x.correct, d.subject
    from v2._arena_duels(p_users, p_from, p_to) d join v2.duel_answers x on x.duel_id = d.duel_id and x.user_id = d.user_id
    union all
    select 'giai', m.user_id, x.item_id, x.correct, null
    from v2._arena_cup_matches(p_users, p_from, p_to) m join v2.duel_answers x on x.duel_id = m.duel_id and x.user_id = m.user_id
  ), g as (
    select a.play, coalesce(i.subject, a.subject, 'khac') as subject,
           (select s.skill_code from v2.item_skills s where s.item_id = a.item_id order by s.position, s.skill_code limit 1) as skill, a.user_id, a.correct
    from a left join v2.items i on i.id = a.item_id
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('play', z.play, 'subject', z.subject, 'skill', z.skill, 'n', z.n, 'correct', z.c, 'pupils', z.p))
                            order by z.play, z.subject, z.skill nulls last), '[]'::jsonb)
  from (select g.play, g.subject, g.skill, count(*)::int as n, (count(*) filter (where g.correct))::int as c, count(distinct g.user_id)::int as p
        from g group by g.play, g.subject, g.skill) z
$$;

-- Cả lớp trong một đợt.
create or replace function v2.arena_stats(p_class text, p_from timestamptz default null, p_to timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_users uuid[];
begin
  perform v2._require_user();
  if not v2.is_teacher_of_class(p_class) then raise exception 'Chỉ thầy/cô của lớp mới xem được thống kê đấu trường.' using errcode = '42501'; end if;
  v_users := array(select distinct z.id from v2._class_student_ids(p_class) z(id));
  return jsonb_build_object(
    'pupils', coalesce((select jsonb_agg(t.j) from v2._arena_totals(v_users, p_from, p_to) t), '[]'::jsonb),
    'tallies', v2._arena_tallies(v_users, p_from, p_to),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', z.day, 'tower', z.t, 'duel', z.d, 'cup', z.c, 'pupils', z.p) order by z.day)
      from (select (x.at at time zone 'Asia/Ho_Chi_Minh')::date as day, (count(*) filter (where x.k = 't'))::int as t, (count(*) filter (where x.k = 'd'))::int as d,
                   (count(*) filter (where x.k = 'c'))::int as c, count(distinct x.user_id)::int as p
            from (select 't' as k, r.user_id, r.started_at as at from v2.tower_runs r
                  where r.user_id = any (v_users) and r.answered > 0 and r.started_at >= coalesce(p_from, '-infinity') and r.started_at < coalesce(p_to, 'infinity')
                  union all select 'd', d.user_id, d.at from v2._arena_duels(v_users, p_from, p_to) d
                  union all select 'c', m.user_id, m.at from v2._arena_cup_matches(v_users, p_from, p_to) m where m.fought and m.answered > 0) x
            group by 1) z), '[]'::jsonb));
end $$;

-- Một em: tổng, từng lượt leo, từng trận, từng giải (mỗi loại tối đa 200 dòng mới nhất).
create or replace function v2.arena_stats_student(p_student uuid, p_from timestamptz default null, p_to timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_users uuid[] := array[p_student];
begin
  perform v2._require_user();
  if not (v2.is_admin() or (v2.is_staff() and v2.can_view_user(p_student))) then
    raise exception 'Không có quyền xem hồ sơ học sinh này.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'totals', (select t.j from v2._arena_totals(v_users, p_from, p_to) t),
    'tallies', v2._arena_tallies(v_users, p_from, p_to),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.started_at, 'floors', r.floors, 'answered', r.answered, 'correct', r.correct, 'done', r.answered - r.correct >= 3) order by r.started_at desc)
      from (select * from v2.tower_runs x where x.user_id = p_student and x.answered > 0 and x.started_at >= coalesce(p_from, '-infinity') and x.started_at < coalesce(p_to, 'infinity')
            order by x.started_at desc limit 200) r), '[]'::jsonb),
    'duels', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.duel_id, 'at', d.at, 'subject', d.subject, 'bot', d.bot, 'outcome', d.outcome,
        'opponent', case when d.bot then 'Bạn Robo' else coalesce(o.name, 'Bạn đã nghỉ') end, 'opponentClass', k.name, 'total', d.total, 'correct', d.correct,
        'opponentCorrect', coalesce((w.correct ->> coalesce(d.opponent::text, 'bot-robo'))::int, 0), 'points', coalesce((w.scores ->> p_student::text)::int, 0),
        'opponentPoints', coalesce((w.scores ->> coalesce(d.opponent::text, 'bot-robo'))::int, 0),
        'left', case when d.forfeit_by = p_student then 'em' when d.forfeit_by is not null then 'ban' end)) order by d.at desc)
      from (select * from v2._arena_duels(v_users, p_from, p_to) x order by x.at desc limit 200) d
      join v2.duels w on w.id = d.duel_id left join v2.profiles o on o.id = d.opponent left join v2.classes k on k.id = o.class_id), '[]'::jsonb),
    'cups', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', c.id, 'title', c.title, 'at', coalesce(c.started_at, c.start_at), 'subject', c.subject, 'scope', c.scope, 'status', c.status,
        'rounds', c.rounds, 'place', y.place, 'outRound', p.out_round, 'played', coalesce(m.n, 0), 'wins', coalesce(m.w, 0), 'answered', coalesce(m.a, 0), 'correct', coalesce(m.c, 0))) order by coalesce(c.started_at, c.start_at) desc)
      from v2._arena_cups(v_users, p_from, p_to) y join v2.cups c on c.id = y.cup_id join v2.cup_players p on p.cup_id = c.id and p.user_id = p_student
      left join lateral (select (count(*) filter (where x.fought))::int as n, (count(*) filter (where x.fought and x.won))::int as w, sum(x.answered)::int as a, sum(x.correct)::int as c
                         from v2._arena_cup_matches(v_users, p_from, p_to) x where x.cup_id = c.id) m on true), '[]'::jsonb));
end $$;

-- -----------------------------------------------------------------------------
-- Quyền gọi hàm
-- -----------------------------------------------------------------------------
revoke all on function v2._tower_log(uuid, text, boolean, timestamptz), v2._arena_duels(uuid[], timestamptz, timestamptz), v2._arena_cup_matches(uuid[], timestamptz, timestamptz),
  v2._arena_cups(uuid[], timestamptz, timestamptz), v2._arena_totals(uuid[], timestamptz, timestamptz), v2._arena_tallies(uuid[], timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function v2.record_grade_from(text, uuid, text, jsonb, boolean, boolean, real, text, text, uuid, int, int, text, timestamptz) from public, anon, authenticated;
grant execute on function v2.record_grade_from(text, uuid, text, jsonb, boolean, boolean, real, text, text, uuid, int, int, text, timestamptz) to service_role;
revoke all on function v2.tower_open(), v2.arena_stats(text, timestamptz, timestamptz), v2.arena_stats_student(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function v2.tower_open(), v2.arena_stats(text, timestamptz, timestamptz), v2.arena_stats_student(uuid, timestamptz, timestamptz) to authenticated;

notify pgrst, 'reload schema';
