-- =============================================================================
-- OPEN-EDU · SQL 63 · Học sinh thấy rõ bài nào giáo viên đã thu hồi, đã xóa — cần SQL 1–54.
--   Tài liệu: docs/BAO_CAO_BAI_GIAO.md (mục "Học sinh thấy gì khi bài bị rút, bị xóa")
--
--  Trước đây bài bị rút hay xóa thì em mở ra chỉ gặp "không tìm thấy". Nay máy chủ ghi lại mã bài, giao cho ai, rút hay xóa, lúc nào.
--  KHÔNG ghi tên bài: em chỉ thấy "Giáo viên đã thu hồi đề" hoặc "Giáo viên đã xóa đề".
--  Trigger ghi ở năm bảng: bài giao (bài giảng, gói câu hỏi, gói HTML5), ôn thi, đề kiểm tra, bài viết, hộp nộp bài.
--  Hiện lại bài, hay quản trị lấy lại từ thùng rác, thì dòng ghi tự mất. Giữ 120 ngày.
-- Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.given_gone (
  kind text not null check (kind in ('lesson', 'qpack', 'package', 'practice', 'onthi', 'exam', 'work', 'drop')),
  ref text not null,                               -- mã bài giao, mã ôn thi, mã đề, mã bài viết, mã hộp
  how text not null check (how in ('rut', 'xoa')),
  at timestamptz not null default now(),           -- lúc em bắt đầu không thấy bài nữa
  targets jsonb not null default '[]'::jsonb check (jsonb_typeof(targets) = 'array'), -- [{ classId, studentIds }], studentIds rỗng = cả lớp
  target text,                                     -- mã bài giảng / gói của bài giao
  quiet boolean not null default false,            -- lúc rút, xóa bài vốn không ở trang Hôm nay (hộp đã đóng, ôn thi đã khóa vì hết hạn): không thêm dòng ở Hôm nay
  primary key (kind, ref)
);
create index if not exists given_gone_at_idx on v2.given_gone (at desc);
alter table v2.given_gone enable row level security;
revoke all on v2.given_gone from public, anon, authenticated;
grant all on v2.given_gone to service_role;

-- Ghi một dòng. Bài rút rồi mới xóa: đổi thành "xóa", giữ lúc rút (dọn bài cũ thì em không bị báo lại).
create or replace function v2_private.given_gone_put(p_kind text, p_ref text, p_how text, p_targets jsonb, p_target text, p_quiet boolean) returns void
language plpgsql security definer set search_path = v2, public as $$
begin
  insert into v2.given_gone as g (kind, ref, how, targets, target, quiet)
  values (p_kind, p_ref, p_how, coalesce(p_targets, '[]'::jsonb), p_target, coalesce(p_quiet, false))
  on conflict (kind, ref) do update set how = excluded.how;
  delete from v2.given_gone where at < now() - interval '120 days';
end $$;

/* Một trigger cho cả năm bảng.
   seen: học sinh từng thấy bài chưa (đề còn nháp, bài hẹn giờ chưa mở, hộp chưa mở đợt nào thì thôi). quiet: xem cột quiet. */
create or replace function v2_private.trg_given_gone() returns trigger
language plpgsql security definer set search_path = v2, public as $$
declare
  r jsonb;
  v_kind text; v_ref text; v_targets jsonb; v_target text; v_seen boolean := true; v_quiet boolean := false;
  v_was boolean := false; v_is boolean := false; v_ids jsonb;
begin
  if tg_op = 'INSERT' then r := to_jsonb(new); else r := to_jsonb(old); end if;
  v_ref := r ->> 'id';
  v_kind := case tg_table_name when 'assignments' then r ->> 'target_type' when 'onthi_assignments' then 'onthi' when 'exams' then 'exam' when 'work_tasks' then 'work' else 'drop' end;
  -- jsonb null của cột withdrawn coi như chưa rút.
  if tg_op <> 'INSERT' then v_was := case when tg_table_name = 'drop_boxes' then (r ->> 'archived')::boolean else r ->> 'withdrawn' is not null end; end if;
  if tg_op <> 'DELETE' then
    v_is := case when tg_table_name = 'drop_boxes' then (to_jsonb(new) ->> 'archived')::boolean else to_jsonb(new) ->> 'withdrawn' is not null end;
    if not v_is then
      -- Bài mới, bài hiện lại, bài lấy lại từ thùng rác: thôi báo.
      if v_was or tg_op = 'INSERT' then delete from v2.given_gone where kind = v_kind and ref = v_ref; end if;
      return null;
    end if;
    if tg_op = 'INSERT' then update v2.given_gone set how = 'rut' where kind = v_kind and ref = v_ref; return null; end if;
    if v_was then return null; end if;
  elsif v_was then
    update v2.given_gone set how = 'xoa' where kind = v_kind and ref = v_ref;
    return old;
  end if;

  if tg_table_name = 'onthi_assignments' then
    v_targets := r -> 'targets';
  elsif tg_table_name = 'drop_boxes' then
    -- Giao cho mọi em từng có tên trong một đợt.
    select case when bool_or(cardinality(x.student_ids) = 0) then '[]'::jsonb else (select jsonb_agg(distinct s) from v2.drop_rounds y, unnest(y.student_ids) s where y.box_id = old.id) end,
           count(*) > 0, not coalesce(bool_or(x.closes_at is null or x.closes_at > now()), false)
      into v_ids, v_seen, v_quiet from v2.drop_rounds x where x.box_id = old.id;
    v_targets := jsonb_build_array(jsonb_build_object('classId', r ->> 'class_id', 'studentIds', coalesce(v_ids, '[]'::jsonb)));
  else
    v_targets := jsonb_build_array(jsonb_build_object('classId', r ->> 'class_id', 'studentIds', r -> 'student_ids'));
  end if;
  if tg_table_name = 'assignments' then v_target := r ->> 'target_id'; v_seen := (r ->> 'open_at')::timestamptz <= now(); end if;
  if tg_table_name = 'exams' then v_seen := r ->> 'status' = 'published'; end if;
  if tg_table_name = 'onthi_assignments' then v_quiet := coalesce(r ->> 'late_policy' = 'lock' and (r ->> 'due_at')::timestamptz < now(), false); end if;
  -- Xóa cả lớp thì bài mất theo, không còn em nào để báo.
  v_seen := v_seen and exists (select 1 from jsonb_array_elements(v_targets) t join v2.classes c on c.id = t ->> 'classId');
  if v_seen then perform v2_private.given_gone_put(v_kind, v_ref, case when tg_op = 'DELETE' then 'xoa' else 'rut' end, v_targets, v_target, v_quiet); end if;
  return case when tg_op = 'DELETE' then old end;
end $$;

-- Xóa: chạy TRƯỚC (hộp còn đợt để biết giao cho ai). Rút, hiện lại, lấy lại: chạy sau khi ghi xong.
do $$
declare t text; c text;
begin
  foreach t in array array['assignments', 'onthi_assignments', 'exams', 'work_tasks', 'drop_boxes'] loop
    c := case when t = 'drop_boxes' then 'archived' else 'withdrawn' end;
    execute format('drop trigger if exists bao_xoa on v2.%I', t);
    execute format('create trigger bao_xoa before delete on v2.%I for each row execute function v2_private.trg_given_gone()', t);
    execute format('drop trigger if exists bao_rut on v2.%I', t);
    execute format('create trigger bao_rut after update of %I on v2.%I for each row when (old.%I is distinct from new.%I) execute function v2_private.trg_given_gone()', c, t, c, c);
    execute format('drop trigger if exists bao_co_lai on v2.%I', t);
    execute format('create trigger bao_co_lai after insert on v2.%I for each row execute function v2_private.trg_given_gone()', t);
  end loop;
end $$;

-- Các bài đã rút, đã xóa từng giao cho em đang đăng nhập (mới nhất trước). Không có tên bài. Người không phải học sinh: danh sách rỗng.
create or replace function v2.given_gone_mine() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare v_me text := auth.uid()::text; v_cls text[];
begin
  perform v2._require_user();
  if v2.current_role() is distinct from 'student' then return '[]'::jsonb; end if;
  select coalesce(array_agg(c), '{}') into v_cls from v2.class_ids_of(auth.uid()) c;
  return coalesce((
    select jsonb_agg(v2.jsonb_compact(jsonb_build_object('kind', x.kind, 'id', x.ref, 'how', x.how, 'at', x.at, 'target', x.target, 'quiet', case when x.quiet then true end)) order by x.at desc)
    from (select g.* from v2.given_gone g
          where g.at > now() - interval '120 days'
            and exists (select 1 from jsonb_array_elements(g.targets) t
                        where (t ->> 'classId' is null or t ->> 'classId' = any (v_cls))
                          and (jsonb_array_length(coalesce(t -> 'studentIds', '[]'::jsonb)) = 0 and t ->> 'classId' is not null or (t -> 'studentIds') ? v_me))
          order by g.at desc limit 200) x), '[]'::jsonb);
end $$;

revoke execute on function v2_private.given_gone_put(text, text, text, jsonb, text, boolean), v2_private.trg_given_gone() from public, anon, authenticated;
revoke execute on function v2.given_gone_mine() from public, anon;
grant execute on function v2.given_gone_mine() to authenticated, service_role;

-- ---------- Bài đã rút, đã xóa trước khi có tệp này ----------
insert into v2.given_gone (kind, ref, how, at, targets, target, quiet)
select a.target_type, a.id, 'rut', coalesce((a.withdrawn ->> 'at')::timestamptz, now()),
       jsonb_build_array(jsonb_build_object('classId', a.class_id, 'studentIds', to_jsonb(v2._asg_students(a)))), a.target_id, false
from v2.assignments a where a.withdrawn is not null and a.open_at <= now()
union all
select 'onthi', g.id::text, 'rut', coalesce((g.withdrawn ->> 'at')::timestamptz, now()), g.targets, null, coalesce(g.late_policy = 'lock' and g.due_at < now(), false) from v2.onthi_assignments g where g.withdrawn is not null
union all
select 'exam', e.id, 'rut', coalesce((e.withdrawn ->> 'at')::timestamptz, now()), jsonb_build_array(jsonb_build_object('classId', e.class_id, 'studentIds', to_jsonb(e.student_ids))), null, false
from v2.exams e where e.withdrawn is not null and e.status = 'published'
union all
select 'work', t.id, 'rut', coalesce((t.withdrawn ->> 'at')::timestamptz, now()), jsonb_build_array(jsonb_build_object('classId', t.class_id, 'studentIds', to_jsonb(t.student_ids))), null, false
from v2.work_tasks t where t.withdrawn is not null
on conflict (kind, ref) do nothing;

-- Bài đã xóa hẳn: chỉ còn dấu ở thông báo của các em. Ghi "đã xóa", chỉ hiện khi em bấm lại thông báo cũ.
insert into v2.given_gone (kind, ref, how, at, targets, quiet)
select x.kind, x.ref, 'xoa', max(x.at), jsonb_build_array(jsonb_build_object('studentIds', jsonb_agg(distinct x.user_id))), true
from (
  select case when n.ref ? 'onthiAssignmentId' then 'onthi' when n.ref ? 'taskId' then 'work' when n.link like '/goi-cau-hoi/%' then 'qpack' when n.link like '/goi/%' then 'package' when n.link like '/bai/%' then 'lesson' else 'practice' end as kind,
         coalesce(n.ref ->> 'onthiAssignmentId', n.ref ->> 'taskId', n.ref ->> 'assignmentId') as ref, n.user_id, n.updated_at as at
  from v2.notifications n where n.kind like 'hs-%'
) x
where x.ref is not null
  and not exists (select 1 from v2.assignments a where a.id = x.ref)
  and not exists (select 1 from v2.onthi_assignments g where g.id::text = x.ref)
  and not exists (select 1 from v2.work_tasks t where t.id = x.ref)
  and not exists (select 1 from v2.given_gone g where g.ref = x.ref)
group by x.kind, x.ref
on conflict (kind, ref) do nothing;

notify pgrst, 'reload schema';
