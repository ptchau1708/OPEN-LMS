-- pgTAP: học kì, hạn mức AI, môn học mới, mẫu dùng chung (SQL 52).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(67);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000052-0000-0000-0000-000000000001', 's52-qt@test.local', '{"role":"teacher","name":"Quản trị"}'),
  ('00000052-0000-0000-0000-000000000002', 's52-gv@test.local', '{"role":"teacher","name":"Cô An"}'),
  ('00000052-0000-0000-0000-000000000011', 's52-h1@test.local', '{"role":"student","name":"Ánh"}'),
  ('00000052-0000-0000-0000-000000000021', 's52-ph@test.local', '{"role":"parent","name":"Mẹ Ánh"}');
insert into v2.profiles (id, role, name, username) values
  ('00000052-0000-0000-0000-000000000001', 'admin', 'Quản trị', 's52.qt'),
  ('00000052-0000-0000-0000-000000000002', 'teacher', 'Cô An', 's52.gv'),
  ('00000052-0000-0000-0000-000000000011', 'student', 'Ánh', 's52.h1'),
  ('00000052-0000-0000-0000-000000000021', 'parent', 'Mẹ Ánh', 's52.ph')
on conflict (id) do update set role = excluded.role, name = excluded.name, username = excluded.username;
insert into v2.classes (id, name, grade, teacher_id) values ('s52-4a', '4A', 4, '00000052-0000-0000-0000-000000000002');
update v2.profiles set grade = 4, class_id = 's52-4a' where id = '00000052-0000-0000-0000-000000000011';

create function pg_temp.la(p text) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '00000052-0000-0000-0000-0000000000' || p, 'role', 'authenticated')::text, true) $$;
create function pg_temp.luu(p jsonb) returns jsonb language sql as $$ select v2.admin_save_settings('{"schoolName":"TH A","schoolYear":"2026-2027","termId":"GK1"}'::jsonb || p) $$;
create function pg_temp.log1() returns bigint language sql as $$ select (v2.admin_log_list(false, null, 1) -> 0 ->> 'id')::bigint $$;

-- quyền -------------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'v2.ai_quota_take(uuid,text,int)', 'execute'), 'lượt AI vẫn chỉ máy chủ lấy');
select ok(not has_function_privilege('authenticated', 'v2.subject_ok(text)', 'execute') and not has_function_privilege('anon', 'v2.admin_save_settings(jsonb)', 'execute'), 'hàm phụ và hàm quản trị không mở cho người ngoài');
select ok(not has_function_privilege('authenticated', 'v2_private.site_write(text,jsonb)', 'execute') and not has_function_privilege('authenticated', 'v2_private.site_write_48(text,jsonb)', 'execute'), 'hàm ghi cài đặt chỉ gọi qua hàm quản trị');

-- học kì ------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.la('02');
select throws_ok($$ select pg_temp.luu('{}') $$, '42501', null, 'giáo viên không đổi được cài đặt trường');
select pg_temp.la('01');
select is(pg_temp.luu('{"terms":{"2026-2027":{"hk1":"2026-09-05","hk2":"2027-01-18"}}}') -> 'terms', '{"2026-2027":{"hk1":"2026-09-05","hk2":"2027-01-18"}}'::jsonb, 'lưu ngày bắt đầu hai học kì');
select is(pg_temp.luu('{}') -> 'terms', null, 'bỏ ngày thì về mốc có sẵn');
select throws_ok($$ select pg_temp.luu('{"terms":{"2026-2027":{"hk1":"2026-09-05"}}}') $$, '22023', null, 'thiếu học kì II');
select throws_ok($$ select pg_temp.luu('{"terms":{"2026-2027":{"hk1":"hôm nay","hk2":"2027-01-18"}}}') $$, '22023', null, 'ngày viết sai');
select throws_ok($$ select pg_temp.luu('{"terms":{"2026-2027":{"hk1":"2027-01-18","hk2":"2026-09-05"}}}') $$, '22023', null, 'hai học kì ngược nhau');
select throws_ok($$ select pg_temp.luu('{"terms":{"2026-2027":{"hk1":"2025-09-05","hk2":"2027-01-18"}}}') $$, '22023', null, 'ngày không thuộc năm học');
select throws_ok($$ select pg_temp.luu('{"terms":{"nam-nay":{"hk1":"2026-09-05","hk2":"2027-01-18"}}}') $$, '22023', null, 'năm học viết sai');

-- hạn mức AI ---------------------------------------------------------------------------------
select is(pg_temp.luu('{"aiDailyQuota":150}') ->> 'aiDailyQuota', '150', 'chưa đặt hạn mức riêng: giữ số cũ');
reset role;
select is(v2.ai_quota_take('00000052-0000-0000-0000-000000000002', 'generate', 1), 1, 'chưa đặt: theo mức máy chủ, lượt 1');
select is(v2.ai_quota_take('00000052-0000-0000-0000-000000000002', 'generate', 1), null, 'chưa đặt: hết lượt trả null như trước');
set local role authenticated;
select pg_temp.la('01');
select is(pg_temp.luu('{"aiLimits":{"generate":3,"grade":2,"gradeHs":1,"hint":0,"la":9}}') -> 'aiLimits', '{"generate":3,"grade":2,"gradeHs":1,"hint":0}'::jsonb, 'lưu hạn mức, bỏ mục lạ');
select is((select data ->> 'aiDailyQuota' from v2.school_settings), '2', 'số so sánh ở Báo cáo trường theo hạn mức chấm');
select throws_ok($$ select pg_temp.luu('{"aiLimits":{"grade":5000}}') $$, '22023', null, 'hạn mức quá lớn');
select throws_ok($$ select pg_temp.luu('{"aiLimits":{"grade":"nhiều"}}') $$, '22023', null, 'hạn mức không phải số');
select throws_ok($$ select pg_temp.luu('{"aiLimits":{"grade":-1}}') $$, '22023', null, 'hạn mức âm');
reset role;
select is(v2.ai_quota_take('00000052-0000-0000-0000-000000000002', 'generate', 1), 2, 'trường nâng mức: dùng tiếp được');
select is(v2.ai_quota_take('00000052-0000-0000-0000-000000000002', 'generate', 1), 3, 'tới đúng mức của trường');
select throws_like($$ select v2.ai_quota_take('00000052-0000-0000-0000-000000000002', 'generate', 60) $$, '%đã dùng hết 3 lượt AI%', 'hết lượt: báo đúng mức của trường');
select is(v2.ai_quota_take('00000052-0000-0000-0000-000000000011', 'grade', 10), 1, 'học sinh nhờ chấm: tính theo mức học sinh');
select throws_like($$ select v2.ai_quota_take('00000052-0000-0000-0000-000000000011', 'grade', 10) $$, '%em đã dùng hết 1 lượt%', 'học sinh hết lượt');
select is(v2.ai_quota_take('00000052-0000-0000-0000-000000000011', 'hint', 40), null, 'mức 0: tắt gợi ý');
select is(v2.ai_quota_take('00000052-0000-0000-0000-000000000011', 'encourage', 40), 1, 'mục chưa đặt vẫn theo máy chủ');

-- môn học mới ---------------------------------------------------------------------------------
select throws_ok($$ insert into v2.lessons (id, title, subject, grade, owner_id) values ('s52-x', 'Lạ', 'vat-li', 4, '00000052-0000-0000-0000-000000000002') $$, '23514', null, 'môn lạ vẫn bị chặn');
select ok(not v2.subject_ok('mon-gddp') and v2.subject_ok('toan') and not v2.subject_ok(null) and not v2.subject_ok('mon-'), 'môn chưa thêm thì chưa dùng được');
select throws_ok($$ select v2._upsert_item('{"id":"s52-c0","type":"SHORT_ANSWER","grade":4,"subject":"mon-gddp","prompt":{"text":"?"},"payload":{},"key":{"accepted":["x"]}}'::jsonb, '00000052-0000-0000-0000-000000000002', '00000052-0000-0000-0000-000000000002', true) $$, '22023', null, 'câu hỏi của môn chưa thêm bị chặn');
set local role authenticated;
select pg_temp.la('01');
select is(pg_temp.luu('{"subjects":{"mon-gddp":{"name":"  Giáo dục   địa phương ","short":"GDĐP","grades":[5,4,4,9],"color":"su"},"toan":{"short":"T"},"vat-li":{"name":"Vật lí"}}}') -> 'subjects',
  '{"mon-gddp":{"name":"Giáo dục địa phương","short":"GDĐP","grades":[4,5],"color":"su"},"toan":{"short":"T"}}'::jsonb, 'thêm môn mới, gọn tên, bỏ lớp sai, bỏ môn lạ');
select throws_ok($$ select pg_temp.luu('{"subjects":{"mon-gddp":{"name":"X","grades":[]}}}') $$, '22023', null, 'môn mới phải có lớp');
select throws_ok($$ select pg_temp.luu('{"subjects":{"mon-gddp":{"grades":[4]}}}') $$, '22023', null, 'môn mới phải có tên');
select throws_ok($$ select pg_temp.luu('{"subjects":{"mon-Lạ":{"name":"X","grades":[4]}}}') $$, '22023', null, 'mã môn sai');
reset role;
select lives_ok($$ select v2._upsert_item('{"id":"s52-c1","type":"SHORT_ANSWER","grade":4,"subject":"mon-gddp","prompt":{"text":"?"},"payload":{},"key":{"accepted":["x"]}}'::jsonb, '00000052-0000-0000-0000-000000000002', '00000052-0000-0000-0000-000000000002', true) $$, 'thêm môn rồi thì lưu được câu hỏi');
set local role authenticated;
select pg_temp.la('02');
select lives_ok($$ select v2.save_skill('{"code":"GDDP4.GV.LE-HOI","subject":"mon-gddp","grade":4,"topic":"Quê em","short":"Lễ hội","text":"Kể tên lễ hội ở quê em"}') $$, 'giáo viên thêm kĩ năng cho môn mới');
select pg_temp.la('01');
select throws_ok($$ select pg_temp.luu('{}') $$, '55000', null, 'môn đã có câu hỏi: không xoá được');
select is(pg_temp.luu('{"subjects":{"mon-gddp":{"name":"Giáo dục địa phương","grades":[4],"hidden":true}}}') #>> '{subjects,mon-gddp,hidden}', 'true', 'ẩn được');
select is(pg_temp.luu('{"subjects":{"mon-gddp":{"name":"Giáo dục địa phương","grades":[4]},"mon-kns":{"name":"Kĩ năng sống","grades":[1,2]}}}') #>> '{subjects,mon-kns,name}', 'Kĩ năng sống', 'thêm môn thứ hai');
select is(pg_temp.luu('{"subjects":{"mon-gddp":{"name":"Giáo dục địa phương","grades":[4]}}}') #> '{subjects,mon-kns}', null, 'môn chưa có bài: xoá được');

-- mẫu dùng chung ------------------------------------------------------------------------------
select lives_ok($$ select v2.admin_site_save('behaviors', '[{"id":"bh-phat-bieu","label":"Phát biểu hay","points":3,"icon":"🙋","kind":"positive"},{"id":"bh-di-muon","label":"Đi học muộn","points":-2,"icon":"⏰","kind":"needs-work"}]') $$, 'đặt lí do thi đua chung');
select lives_ok($$ select v2.admin_site_save('parentTpl', '[{"id":"hop","label":"Họp","title":"Mời họp","body":"Kính mời"}]') $$, 'đặt mẫu tin phụ huynh');
select lives_ok($$ select v2.admin_site_save('comments', '{"T":{"student":["Tốt lắm"],"parent":["Con làm tốt"]},"H":{"student":["Khá"],"parent":["Con làm khá"]},"C":{"student":["Cố lên"],"parent":["Con cần cố gắng"]}}') $$, 'đặt câu nhận xét chung');
select throws_ok($$ select v2.admin_site_save('behaviors', '[]') $$, '22023', null, 'danh sách trống');
select throws_ok($$ select v2.admin_site_save('behaviors', '[{"id":"a","label":"X","points":0,"icon":"🙋"}]') $$, '22023', null, 'điểm 0');
select throws_ok($$ select v2.admin_site_save('behaviors', '[{"id":"a","label":"X","points":9,"icon":"🙋"}]') $$, '22023', null, 'điểm quá lớn');
select throws_ok($$ select v2.admin_site_save('behaviors', '[{"id":"a","label":"X","points":1,"icon":"🙋"},{"id":"a","label":"Y","points":1,"icon":"🙋"}]') $$, '22023', null, 'mã trùng');
select throws_ok($$ select v2.admin_site_save('parentTpl', '[{"id":"a","label":"X","title":" "}]') $$, '22023', null, 'mẫu tin thiếu tiêu đề');
select throws_ok($$ select v2.admin_site_save('comments', '{"T":{"student":["Tốt"],"parent":["Tốt"]}}') $$, '22023', null, 'thiếu mức');
select throws_ok($$ select v2.admin_site_save('comments', '{"T":{"student":[""],"parent":["a"]},"H":{"student":["a"],"parent":["a"]},"C":{"student":["a"],"parent":["a"]}}') $$, '22023', null, 'câu trống');
select throws_ok($$ select v2.admin_site_save('la', '{}') $$, '22023', null, 'phần lạ vẫn bị chặn');
select throws_ok($$ select v2.admin_site_save('banners', '{}') $$, '22023', null, 'phần cũ vẫn kiểm tra như trước');
select lives_ok($$ select v2.admin_site_save('brand', '{"name":"Trường A"}') $$, 'phần cũ vẫn lưu được');
select is(v2.admin_undo(pg_temp.log1()), 'Đã trả phần này về như trước.', 'hoàn tác phần cũ');
select lives_ok($$ select v2.admin_site_save('parentTpl', null) $$, 'về bản gốc');
select is(v2.site_info() -> 'parentTpl', null, 'mẫu tin đã về bản gốc');
select lives_ok($$ select v2.admin_undo(pg_temp.log1()) $$, 'hoàn tác việc về bản gốc');
select is(v2.site_info() #>> '{parentTpl,0,title}', 'Mời họp', 'mẫu tin trở lại');

select pg_temp.la('02');
select ok(v2.site_info() ?& array['behaviors', 'parentTpl', 'comments'], 'giáo viên nhận đủ mẫu');
select throws_ok($$ select v2.admin_site_save('behaviors', null) $$, '42501', null, 'giáo viên không đổi được mẫu chung');
select is(v2.record_behavior('s52-4a', 'bh-phat-bieu', array['00000052-0000-0000-0000-000000000011']::uuid[]) #>> '{0,points}', '3', 'ghi thi đua theo điểm của trường');
select is(v2.record_behavior('s52-4a', 'bh-trat-tu', array['00000052-0000-0000-0000-000000000011']::uuid[]) #>> '{0,points}', '1', 'máy đang mở danh sách cũ vẫn ghi được');
select throws_ok($$ select v2.record_behavior('s52-4a', 'bh-la', array['00000052-0000-0000-0000-000000000011']::uuid[]) $$, 'P0002', null, 'lí do lạ bị chặn');
insert into v2.behaviors (class_id, id, label, points, icon, kind) values ('s52-4a', 'bh-phat-bieu', 'Giơ tay phát biểu', 1, '🙋', 'positive');
select is(v2.record_behavior('s52-4a', 'bh-phat-bieu', array['00000052-0000-0000-0000-000000000011']::uuid[]) #>> '{0,points}', '1', 'lớp có danh sách riêng thì theo lớp');
reset role;
select is((select count(*) from v2.notifications where user_id = '00000052-0000-0000-0000-000000000011' and title in ('Em được thầy/cô khen: Phát biểu hay', 'Em được thầy/cô khen: Giơ tay phát biểu')), 2::bigint, 'thông báo ghi đúng lí do');
set local role authenticated;
select pg_temp.la('11');
select ok(v2.site_info() ? 'behaviors' and not v2.site_info() ?| array['parentTpl', 'comments'], 'học sinh không nhận mẫu tin, câu nhận xét');
select pg_temp.la('21');
select ok(not v2.site_info() ?| array['parentTpl', 'comments'], 'phụ huynh cũng không');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select ok(not v2.site_info() ?| array['behaviors', 'parentTpl', 'comments'], 'trang đăng nhập cũng không');

select * from finish();
rollback;
