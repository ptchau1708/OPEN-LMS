-- pgTAP: SQL 66 — thống kê leo tháp, đấu 1–1, giải đấu (20270113000001_v2_thong_ke_dau_truong.sql).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(45);

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000f661-0000-0000-0000-000000000001', 'dt-gv@test.local', '{"role":"teacher","name":"Cô Lan"}'),
  ('0000f661-0000-0000-0000-000000000002', 'dt-gv2@test.local', '{"role":"teacher","name":"Thầy Nam"}'),
  ('0000f662-0000-0000-0000-000000000001', 'dtan@openlms.edu', '{"role":"student","name":"An"}'),
  ('0000f662-0000-0000-0000-000000000002', 'dtbinh@openlms.edu', '{"role":"student","name":"Bình"}'),
  ('0000f662-0000-0000-0000-000000000003', 'dtchi@openlms.edu', '{"role":"student","name":"Chi"}'),
  ('0000f662-0000-0000-0000-000000000004', 'dtdung@openlms.edu', '{"role":"student","name":"Dũng"}');
insert into v2.classes (id, name, grade, teacher_id) values
  ('dt-5a', '5A', 5, '0000f661-0000-0000-0000-000000000001'), ('dt-5b', '5B', 5, '0000f661-0000-0000-0000-000000000002');
update v2.profiles set grade = 5, class_id = 'dt-5a' where id::text like '0000f662%' and id <> '0000f662-0000-0000-0000-000000000004';
update v2.profiles set grade = 5, class_id = 'dt-5b' where id = '0000f662-0000-0000-0000-000000000004';
insert into v2.class_members (class_id, user_id, role) select class_id, id, 'student' from v2.profiles where id::text like '0000f662%' on conflict do nothing;
insert into v2.items (id, type, grade, subject, prompt, payload)
select 'dt-i' || g, 'MCQ', 5, case when g <= 6 then 'toan' else 'khoa-hoc' end, jsonb_build_object('text', 'Câu ' || g), '{"options":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}' from generate_series(1, 12) g;
insert into v2.item_keys (item_id, key) select 'dt-i' || g, '{"correct":"a"}' from generate_series(1, 12) g;
create or replace function pg_temp.la(p uuid) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true); $$;

-- ---------- 1. Lượt leo tháp ----------
create or replace function pg_temp.cham(u int, i int, ok boolean, at timestamptz, org text default 'leo-thap', ev text default null) returns jsonb language sql as $$
  select v2.record_grade_from(p_origin => org, p_user => ('0000f662-0000-0000-0000-00000000000' || u)::uuid, p_item_id => 'dt-i' || i, p_response => '{"kind":"choice","ids":["a"]}', p_graded => true,
    p_correct => ok, p_score => case when ok then 1 else 0 end, p_client_event_id => ev, p_answered_at => at) $$;
create or replace function pg_temp.lan(u int) returns table (floors int, answered int, correct int, ended boolean) language sql as $$
  select t.floors, t.answered, t.correct, t.ended from v2.tower_runs t where t.user_id = ('0000f662-0000-0000-0000-00000000000' || u)::uuid order by t.started_at $$;
-- "tầng/câu/đúng" của từng lượt, lượt đang leo có dấu +
create or replace function pg_temp.viet(u int) returns text language sql as $$ select string_agg(l.floors || '/' || l.answered || '/' || l.correct || case when l.ended then '' else '+' end, ' ') from pg_temp.lan(u) l $$;

-- An: lượt 1 đúng 7 sai 3 (hết tim ở câu thứ 10)
select pg_temp.cham(1, i, i not in (4, 8, 10), now() - interval '5 days' + i * interval '20 seconds') from generate_series(1, 10) i;
select is(pg_temp.viet(1), '3/10/7', 'mười câu, sai ba: qua 3 tầng, hết lượt');
-- lượt 2: leo 4 câu rồi thoát, 2 giờ sau leo tiếp 6 câu đúng
select pg_temp.cham(1, i, true, now() - interval '3 days' + i * interval '20 seconds') from generate_series(1, 4) i;
select pg_temp.cham(1, i, true, now() - interval '3 days' + interval '2 hours' + i * interval '20 seconds') from generate_series(5, 10) i;
select is(pg_temp.viet(1), '3/10/7 1/4/4 2/6/6+', 'bỏ dở quá 30 phút thì tính lượt mới, lượt cũ khép lại');
select pg_temp.cham(1, 11, true, now() - interval '2 days', 'on-lai');
select pg_temp.cham(1, 11, true, now() - interval '2 days', 'luyen-dang');
select is((select count(*)::int from pg_temp.lan(1)), 3, 'câu tự ôn, luyện theo dạng không tính vào leo tháp');
select pg_temp.cham(2, 1, true, now() - interval '1 day', 'leo-thap', 'leo-thap-cau-0001');
select pg_temp.cham(2, 1, true, now() - interval '1 day', 'leo-thap', 'leo-thap-cau-0001');
select is((select answered from pg_temp.lan(2)), 1, 'câu gửi lại (mất mạng) không ghi hai lần');
select is(pg_temp.cham(2, 2, true, now() - interval '1 day' + interval '20 seconds') ->> 'starsAwarded', '1', 'hàm grade vẫn nhận kết quả như cũ');
select is((select origin from v2.reward_ledger where user_id = '0000f662-0000-0000-0000-000000000002' and dedupe_key = 'item:dt-i2:free'), 'leo-thap', 'hoa vẫn ghi đúng nguồn leo tháp');
select ok((select bool_and(floors = t) from (values (0, 0, 0), (2, 2, 0), (3, 3, 1), (9, 7, 3), (3, 0, 0), (10, 7, 3), (12, 9, 3), (30, 28, 10)) x(a, c, t)
           cross join lateral (select case when x.a - x.c >= 3 then greatest(x.a - 1, 0) / 3 else x.a / 3 end as floors) f), 'cách tính tầng: sai câu thứ ba thì tầng đang leo không tính');

set local role authenticated;
select pg_temp.la('0000f662-0000-0000-0000-000000000001');
select is((v2.tower_open() ->> 'best')::int, 3, 'em mở trang: thấy tầng cao nhất em từng lên');
select throws_ok('select * from v2.tower_runs', '42501', null, 'học sinh không đọc thẳng bảng lượt leo');
select throws_ok($$ insert into v2.tower_runs (user_id, answered, correct) values ('0000f662-0000-0000-0000-000000000001', 90, 90) $$, '42501', null, 'không tự ghi kỉ lục được');
reset role;
select ok((select bool_and(ended) from pg_temp.lan(1)), 'mở trang là lượt dở khép lại');
select is((select count(*)::int from pg_temp.lan(2) where not ended), 1, 'không đụng tới lượt của bạn khác');
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select throws_ok('select v2.tower_open()', '42501', null, 'chưa đăng nhập thì không gọi được');
reset role;

-- ---------- 2. Đấu 1–1 ----------
insert into v2.duels (id, code, mode, class_id, subject, grade, players, item_ids, status, scores, correct, winner, winner_bot, forfeit_by, created_by, started_at, ended_at) values
  ('0000f663-0000-0000-0000-000000000001', '9001', 'queue', 'dt-5a', 'toan', 5, '{0000f662-0000-0000-0000-000000000001,0000f662-0000-0000-0000-000000000002}', '{dt-i1,dt-i2,dt-i3}', 'finished',
   '{"0000f662-0000-0000-0000-000000000001":250,"0000f662-0000-0000-0000-000000000002":120}', '{"0000f662-0000-0000-0000-000000000001":2,"0000f662-0000-0000-0000-000000000002":1}', '0000f662-0000-0000-0000-000000000001', false, null, '0000f662-0000-0000-0000-000000000001', now() - interval '2 days', now() - interval '2 days'),
  ('0000f663-0000-0000-0000-000000000002', '9002', 'bot', 'dt-5a', 'toan', 5, '{0000f662-0000-0000-0000-000000000001}', '{dt-i1,dt-i2,dt-i3}', 'finished',
   '{"0000f662-0000-0000-0000-000000000001":100,"bot-robo":300}', '{"0000f662-0000-0000-0000-000000000001":1,"bot-robo":3}', null, true, null, '0000f662-0000-0000-0000-000000000001', now() - interval '40 days', now() - interval '40 days'),
  ('0000f663-0000-0000-0000-000000000003', '9003', 'challenge', 'dt-5b', 'khoa-hoc', 5, '{0000f662-0000-0000-0000-000000000004,0000f662-0000-0000-0000-000000000001}', '{dt-i7,dt-i8,dt-i9}', 'finished',
   '{"0000f662-0000-0000-0000-000000000001":0,"0000f662-0000-0000-0000-000000000004":0}', '{}', null, false, null, '0000f662-0000-0000-0000-000000000004', now() - interval '1 day', now() - interval '1 day'),
  ('0000f663-0000-0000-0000-000000000004', '9004', 'queue', 'dt-5a', 'toan', 5, '{0000f662-0000-0000-0000-000000000001,0000f662-0000-0000-0000-000000000002}', '{dt-i1,dt-i2,dt-i3}', 'finished',
   '{}', '{}', '0000f662-0000-0000-0000-000000000002', false, '0000f662-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000001', now() - interval '1 day', now() - interval '1 day'),
  ('0000f663-0000-0000-0000-000000000005', '9005', 'queue', 'dt-5a', 'toan', 5, '{0000f662-0000-0000-0000-000000000001,0000f662-0000-0000-0000-000000000002}', '{dt-i1,dt-i2,dt-i3}', 'playing', '{}', '{}', null, false, null, '0000f662-0000-0000-0000-000000000001', now(), null);
insert into v2.duel_answers (duel_id, user_id, q, item_id, correct, points, ms) values
  ('0000f663-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000001', 0, 'dt-i1', true, 125, 4000), ('0000f663-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000001', 1, 'dt-i2', true, 125, 6000),
  ('0000f663-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000001', 2, 'dt-i3', false, 0, 20000), ('0000f663-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000002', 0, 'dt-i1', true, 120, 5000),
  ('0000f663-0000-0000-0000-000000000002', '0000f662-0000-0000-0000-000000000001', 0, 'dt-i1', true, 100, 9000);

-- ---------- 3. Giải đấu ----------
insert into v2.cups (id, title, class_id, grade, subject, questions, round_minutes, status, round, rounds, champion, runner_up, thirds, start_at, started_at, finished_at, created_by) values
  ('0000f664-0000-0000-0000-000000000001', 'Giải Toán', 'dt-5a', 5, 'toan', 3, 30, 'finished', 2, 2, '0000f662-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000002', '{0000f662-0000-0000-0000-000000000003}',
   now() - interval '4 days', now() - interval '4 days', now() - interval '3 days', '0000f661-0000-0000-0000-000000000001');
insert into v2.cup_players (cup_id, user_id, seed, out_round) values
  ('0000f664-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000001', 1, null), ('0000f664-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000002', 2, 2), ('0000f664-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000003', 3, 1);
insert into v2.duels (id, code, mode, class_id, subject, grade, players, item_ids, status, winner, created_by, started_at, ended_at) values
  ('0000f663-0000-0000-0000-000000000009', '9009', 'cup', 'dt-5a', 'toan', 5, '{0000f662-0000-0000-0000-000000000001,0000f662-0000-0000-0000-000000000002}', '{dt-i4,dt-i5,dt-i6}', 'finished', '0000f662-0000-0000-0000-000000000001', '0000f661-0000-0000-0000-000000000001', now() - interval '3 days', now() - interval '3 days');
insert into v2.duel_answers (duel_id, user_id, q, item_id, correct, points, ms)
select '0000f663-0000-0000-0000-000000000009', ('0000f662-0000-0000-0000-00000000000' || u)::uuid, q, 'dt-i' || (q + 4), u = 1 or q = 0, 100, 5000 from generate_series(1, 2) u, generate_series(0, 2) q;
insert into v2.cup_matches (cup_id, round, slot, p1, p2, duel_id, winner, status, decided_by, decided_at, result) values
  ('0000f664-0000-0000-0000-000000000001', 1, 0, '0000f662-0000-0000-0000-000000000001', null, null, '0000f662-0000-0000-0000-000000000001', 'done', 'bye', now() - interval '4 days', '{}'),
  ('0000f664-0000-0000-0000-000000000001', 1, 1, '0000f662-0000-0000-0000-000000000002', '0000f662-0000-0000-0000-000000000003', null, '0000f662-0000-0000-0000-000000000002', 'done', 'seed', now() - interval '4 days', '{}'),
  ('0000f664-0000-0000-0000-000000000001', 2, 0, '0000f662-0000-0000-0000-000000000001', '0000f662-0000-0000-0000-000000000002', '0000f663-0000-0000-0000-000000000009', '0000f662-0000-0000-0000-000000000001', 'done', 'play', now() - interval '3 days',
   '{"0000f662-0000-0000-0000-000000000001":{"answered":3,"correct":3,"points":300,"ms":15000},"0000f662-0000-0000-0000-000000000002":{"answered":3,"correct":1,"points":100,"ms":15000}}');

-- ---------- 4. Cả lớp ----------
set local role authenticated;
select pg_temp.la('0000f661-0000-0000-0000-000000000001');
create temp table _all on commit drop as select v2.arena_stats('dt-5a') as j;
create or replace function pg_temp.em(j jsonb, u int) returns jsonb language sql as $$ select p from jsonb_array_elements(j -> 'pupils') p where p ->> 'userId' = '0000f662-0000-0000-0000-00000000000' || u $$;
select is((select jsonb_array_length(j -> 'pupils') from _all), 3, 'đủ ba em của lớp 5A, không có em lớp khác');
select is((select pg_temp.em(j, 1) -> 'tower' from _all), '{"runs":3,"best":3,"floors":6,"answered":20,"correct":17}'::jsonb, 'An: ba lượt leo, cao nhất tầng 3');
select is((select pg_temp.em(j, 1) -> 'duel' from _all), '{"played":4,"wins":1,"draws":1,"losses":2,"bot":1,"answered":4,"correct":3,"ms":39000}'::jsonb, 'An: bốn trận, thắng 1, hoà 1, thua 2 (thua Robo và bỏ cuộc), không tính trận đang đấu và trận trong giải');
select is((select pg_temp.em(j, 1) -> 'cup' from _all), '{"cups":1,"played":1,"wins":1,"champion":1,"runnerUp":0,"third":0,"answered":3,"correct":3}'::jsonb, 'An: vô địch, lượt miễn đấu không tính là trận');
select is((select pg_temp.em(j, 2) -> 'duel' ->> 'wins' from _all), '1', 'Bình: bạn bỏ cuộc thì Bình thắng');
select is((select pg_temp.em(j, 2) -> 'cup' from _all), '{"cups":1,"played":1,"wins":0,"champion":0,"runnerUp":1,"third":0,"answered":3,"correct":1}'::jsonb, 'Bình: á quân; trận cả hai đều vắng không tính');
select is((select pg_temp.em(j, 3) -> 'cup' from _all), '{"cups":1,"played":0,"wins":0,"champion":0,"runnerUp":0,"third":1,"answered":0,"correct":0}'::jsonb, 'Chi: hạng ba mà chưa đấu trận nào');
select ok((select not (pg_temp.em(j, 3) ? 'lastAt') from _all), 'Chi chưa chơi câu nào thì không có lần chơi gần nhất');
select ok((select (pg_temp.em(j, 1) ->> 'lastAt')::timestamptz between now() - interval '25 hours' and now() from _all), 'An chơi gần nhất hôm qua');
select is((select (t ->> 'n') || '/' || (t ->> 'correct') || '/' || (t ->> 'pupils') from _all, jsonb_array_elements(j -> 'tallies') t where t ->> 'play' = 'thap' and t ->> 'subject' = 'toan'), '14/13/2', 'leo tháp, môn Toán: số câu, số câu đúng, số em');
select is((select sum((t ->> 'n')::int)::int from _all, jsonb_array_elements(j -> 'tallies') t where t ->> 'play' = 'dau'), 5, 'đấu 1–1: câu của cả An và Bình');
select is((select sum((t ->> 'n')::int)::int from _all, jsonb_array_elements(j -> 'tallies') t where t ->> 'play' = 'giai'), 6, 'giải đấu: câu của cả hai em');
select is((select sum((d ->> 'tower')::int)::int from _all, jsonb_array_elements(j -> 'days') d), 4, 'biểu đồ: bốn lượt leo');
select is((select sum((d ->> 'duel')::int)::int from _all, jsonb_array_elements(j -> 'days') d), 6, 'biểu đồ: trận giữa hai bạn cùng lớp là hai lượt');
select is((select sum((d ->> 'cup')::int)::int from _all, jsonb_array_elements(j -> 'days') d), 2, 'biểu đồ: trận chung kết là hai lượt');
select is((select pg_temp.em(v2.arena_stats('dt-5a', now() - interval '36 hours', now() + interval '1 minute'), 1) -> 'duel' ->> 'played'), '2', 'theo đợt: chỉ trận trong đợt');
select is((select pg_temp.em(v2.arena_stats('dt-5a', now() - interval '36 hours', now() + interval '1 minute'), 1) -> 'tower' ->> 'runs'), '0', 'theo đợt: lượt leo cũ không tính');
select is((select pg_temp.em(v2.arena_stats('dt-5a', now() - interval '36 hours', now() + interval '1 minute'), 1) -> 'cup' ->> 'cups'), '0', 'theo đợt: giải đã xong trước đó không tính');
select is((select pg_temp.em(v2.arena_stats('dt-5a', now() - interval '60 days', now() - interval '84 hours'), 1) -> 'cup'), '{"cups":1,"played":0,"wins":0,"champion":0,"runnerUp":0,"third":0,"answered":0,"correct":0}'::jsonb, 'đợt kết thúc trước khi giải xong thì chưa có danh hiệu');

-- ---------- 5. Từng em ----------
create temp table _an on commit drop as select v2.arena_stats_student('0000f662-0000-0000-0000-000000000001') as j;
select is((select j -> 'totals' -> 'duel' from _an), (select pg_temp.em(j, 1) -> 'duel' from _all), 'hồ sơ và bảng của lớp cùng một con số');
select is((select array_agg((r ->> 'floors')::int order by o) from _an, jsonb_array_elements(j -> 'runs') with ordinality r(r, o)), '{2,1,3}', 'lượt leo mới đứng trước');
select is((select count(*)::int from _an, jsonb_array_elements(j -> 'runs') r where (r ->> 'done')::boolean), 1, 'biết lượt nào hết tim, lượt nào em dừng giữa chừng');
select is((select d ->> 'opponent' || '|' || (d ->> 'opponentClass') || '|' || (d ->> 'outcome') from _an, jsonb_array_elements(j -> 'duels') d where d ->> 'id' = '0000f663-0000-0000-0000-000000000003'), 'Dũng|5B|draw', 'trận với bạn lớp khác: có tên lớp bạn');
select is((select (d ->> 'opponent') || '|' || (d ->> 'correct') || '|' || (d ->> 'opponentCorrect') || '|' || (d ->> 'points') || '|' || (d ->> 'opponentPoints') from _an, jsonb_array_elements(j -> 'duels') d where (d ->> 'bot')::boolean), 'Bạn Robo|1|3|100|300', 'trận với Robo');
select is((select d ->> 'left' from _an, jsonb_array_elements(j -> 'duels') d where d ->> 'id' = '0000f663-0000-0000-0000-000000000004'), 'em', 'trận em rời giữa chừng có ghi rõ');
select is((select (c ->> 'title') || '|' || (c ->> 'place') || '|' || (c ->> 'wins') || '/' || (c ->> 'played') from _an, jsonb_array_elements(j -> 'cups') c), 'Giải Toán|vo-dich|1/1', 'giải đấu và thành tích');
select is((v2.arena_stats_student('0000f662-0000-0000-0000-000000000003') -> 'cups' -> 0 ->> 'outRound'), '1', 'Chi dừng ở vòng 1');
select throws_ok($$ select v2.arena_stats_student('0000f662-0000-0000-0000-000000000004') $$, '42501', null, 'không xem được em lớp khác');
select throws_ok($$ select v2.arena_stats('dt-5b') $$, '42501', null, 'không xem được lớp của người khác');
select pg_temp.la('0000f662-0000-0000-0000-000000000001');
select throws_ok($$ select v2.arena_stats('dt-5a') $$, '42501', null, 'học sinh không xem được thống kê của lớp');
select throws_ok($$ select v2.arena_stats_student('0000f662-0000-0000-0000-000000000001') $$, '42501', null, 'học sinh không mở được thống kê này, kể cả của mình');
reset role;
select ok(not has_function_privilege('authenticated', 'v2.record_grade_from(text, uuid, text, jsonb, boolean, boolean, real, text, text, uuid, int, int, text, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'v2._tower_log(uuid, text, boolean, timestamptz)', 'execute') and not has_function_privilege('anon', 'v2.tower_open()', 'execute'), 'hàm nội bộ không gọi thẳng được');
select * from finish();
rollback;
