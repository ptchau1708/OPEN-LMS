-- =============================================================================
-- OPEN-EDU · SQL 30 · Tiêu chí "không tính điểm", bài nộp & lưu trữ (docs/CHAM_BAI.md, docs/LUU_TRU.md)
--   • v2.rubrics.scoring           'diem' (tính điểm, mặc định) | 'muc' (không tính điểm — chỉ mức T/H/C).
--   • v2.submissions.files_cleared_at  GV đã xoá ảnh bài làm (giữ mức, điểm, nhận xét) để nhẹ dung lượng.
--   • submission_files_info(ids)   số tệp + dung lượng ảnh của từng bài nộp (GV của lớp).
--   • submissions_clear_files(ids) bỏ ảnh khỏi bài nộp, trả về đường dẫn tệp để app xoá bằng Storage API
--                                  (Supabase không cho xoá thẳng bảng storage.objects).
--   • admin_storage_usage()        quản trị: dung lượng theo từng tài khoản GV (ảnh bài nộp + ảnh thảo luận của HS
--                                  các lớp GV phụ trách), tệp "mồ côi" (bài / thảo luận đã xoá).
--   • admin_orphan_files(limit)    quản trị: danh sách tệp mồ côi để dọn; chính sách xoá tệp cho quản trị.
-- Chạy lại nhiều lần được.
-- =============================================================================

alter table v2.rubrics add column if not exists scoring text not null default 'diem';
alter table v2.rubrics drop constraint if exists rubrics_scoring_check;
alter table v2.rubrics add constraint rubrics_scoring_check check (scoring in ('diem', 'muc'));

alter table v2.submissions add column if not exists files_cleared_at timestamptz;

-- Dung lượng một tệp trong storage.objects (metadata.size, byte).
create or replace function v2._obj_size(p_meta jsonb) returns bigint
language sql immutable as $$
  select case when coalesce(p_meta ->> 'size', '') ~ '^[0-9]+$' then (p_meta ->> 'size')::bigint else 0 end
$$;

-- -----------------------------------------------------------------------------
-- Số tệp + dung lượng ảnh của các bài nộp (bỏ qua bài GV không phụ trách). ≤ 1000 bài.
-- Trả về { "<id>": { "files": n, "bytes": n } }.
-- -----------------------------------------------------------------------------
create or replace function v2.submission_files_info(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô xem được dung lượng bài nộp.' using errcode = '42501'; end if;
  if cardinality(coalesce(p_ids, '{}')) > 1000 then raise exception 'Tối đa 1000 bài mỗi lần.' using errcode = '22023'; end if;
  return coalesce((
    select jsonb_object_agg(s.id::text, jsonb_build_object('files', x.files, 'bytes', x.bytes))
    from v2.submissions s
    cross join lateral (
      select count(o.id)::int as files, coalesce(sum(v2._obj_size(o.metadata)), 0)::bigint as bytes
      from jsonb_array_elements(s.images) im
      join storage.objects o on o.bucket_id = 'submissions' and o.name = im ->> 'path'
    ) x
    where s.id = any (p_ids) and v2.is_teacher_of_class(s.class_id)
  ), '{}'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- Bỏ ảnh khỏi bài nộp (giữ chữ đánh máy, mức, điểm, nhận xét). Chỉ bài của lớp GV phụ trách.
-- Trả về { "cleared": n, "paths": ["<task>/<hs>/<tệp>", …] } — app xoá các tệp này bằng Storage API.
-- -----------------------------------------------------------------------------
create or replace function v2.submissions_clear_files(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare
  v_paths text[];
  v_n int;
begin
  if not v2.is_staff() then raise exception 'Chỉ thầy/cô mới xoá được ảnh bài làm.' using errcode = '42501'; end if;
  if cardinality(coalesce(p_ids, '{}')) > 1000 then raise exception 'Tối đa 1000 bài mỗi lần.' using errcode = '22023'; end if;
  if exists (select 1 from v2.submissions s where s.id = any (p_ids) and not v2.is_teacher_of_class(s.class_id)) then
    raise exception 'Có bài nộp không thuộc lớp thầy/cô phụ trách.' using errcode = '42501';
  end if;
  select coalesce(array_agg(im ->> 'path') filter (where coalesce(im ->> 'path', '') <> ''), '{}')
    into v_paths
    from v2.submissions s cross join lateral jsonb_array_elements(s.images) im
   where s.id = any (p_ids);
  update v2.submissions s
     set images = '[]'::jsonb,
         kind = case when coalesce(btrim(s.text), '') <> '' then 'text' else s.kind end,
         files_cleared_at = now()
   where s.id = any (p_ids) and jsonb_array_length(s.images) > 0;
  get diagnostics v_n = row_count;
  return jsonb_build_object('cleared', v_n, 'paths', to_jsonb(v_paths));
end $$;

-- -----------------------------------------------------------------------------
-- Quản trị: dung lượng theo tài khoản GV. Một lớp nhiều GV thì tính cho mỗi GV của lớp.
-- -----------------------------------------------------------------------------
create or replace function v2.admin_storage_usage() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
declare
  v_rows jsonb;
  v_orphan jsonb;
  v_total jsonb;
begin
  if not v2.is_admin() then raise exception 'Chỉ quản trị xem được thống kê lưu trữ.' using errcode = '42501'; end if;

  with tclass as (
    select c.id as class_id, c.teacher_id as teacher_id from v2.classes c where c.teacher_id is not null
    union
    select m.class_id, m.user_id from v2.class_members m where m.role = 'teacher'
  ),
  sobj as (
    select o.id, v2._obj_size(o.metadata) as size, o.created_at, t.class_id
    from storage.objects o left join v2.work_tasks t on t.id = split_part(o.name, '/', 1)
    where o.bucket_id = 'submissions'
  ),
  dobj as (
    select o.id, v2._obj_size(o.metadata) as size, o.created_at, d.class_id
    from storage.objects o left join v2.discussions d on d.id::text = split_part(o.name, '/', 1)
    where o.bucket_id = 'discussion'
  ),
  per as (
    select p.id, p.name, p.username, p.role,
      (select count(distinct tc.class_id) from tclass tc where tc.teacher_id = p.id) as classes,
      (select count(distinct s.id) from tclass tc cross join lateral v2._class_student_ids(tc.class_id) s(id) where tc.teacher_id = p.id) as students,
      (select count(*) from v2.work_tasks w where w.class_id in (select tc.class_id from tclass tc where tc.teacher_id = p.id)) as tasks,
      (select count(*) from v2.submissions s where s.class_id in (select tc.class_id from tclass tc where tc.teacher_id = p.id)) as submissions,
      (select count(*) from sobj where sobj.class_id in (select tc.class_id from tclass tc where tc.teacher_id = p.id)) as sub_files,
      (select coalesce(sum(size), 0) from sobj where sobj.class_id in (select tc.class_id from tclass tc where tc.teacher_id = p.id)) as sub_bytes,
      (select count(*) from dobj where dobj.class_id in (select tc.class_id from tclass tc where tc.teacher_id = p.id)) as dis_files,
      (select coalesce(sum(size), 0) from dobj where dobj.class_id in (select tc.class_id from tclass tc where tc.teacher_id = p.id)) as dis_bytes,
      (select max(x.created_at) from (select created_at, class_id from sobj union all select created_at, class_id from dobj) x
        where x.class_id in (select tc.class_id from tclass tc where tc.teacher_id = p.id)) as last_upload
    from v2.profiles p
    where p.role = 'teacher' or (p.role = 'admin' and exists (select 1 from tclass tc where tc.teacher_id = p.id))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'teacherId', id, 'name', name, 'username', username, 'role', role,
      'classes', classes, 'students', students, 'tasks', tasks, 'submissions', submissions,
      'submissionFiles', sub_files, 'submissionBytes', sub_bytes, 'discussionFiles', dis_files, 'discussionBytes', dis_bytes,
      'totalBytes', sub_bytes + dis_bytes, 'lastUpload', last_upload
    ) order by (sub_bytes + dis_bytes) desc, name), '[]'::jsonb)
  into v_rows from per;

  select jsonb_build_object(
      'files', count(*) filter (where class_id is null),
      'bytes', coalesce(sum(size) filter (where class_id is null), 0))
    into v_orphan
    from (select size, class_id from (
            select v2._obj_size(o.metadata) as size, t.class_id
            from storage.objects o left join v2.work_tasks t on t.id = split_part(o.name, '/', 1) where o.bucket_id = 'submissions'
            union all
            select v2._obj_size(o.metadata), d.class_id
            from storage.objects o left join v2.discussions d on d.id::text = split_part(o.name, '/', 1) where o.bucket_id = 'discussion'
          ) z) y;

  select jsonb_build_object(
      'files', count(*), 'bytes', coalesce(sum(v2._obj_size(o.metadata)), 0),
      'submissionBytes', coalesce(sum(v2._obj_size(o.metadata)) filter (where o.bucket_id = 'submissions'), 0),
      'discussionBytes', coalesce(sum(v2._obj_size(o.metadata)) filter (where o.bucket_id = 'discussion'), 0))
    into v_total
    from storage.objects o where o.bucket_id in ('submissions', 'discussion');

  return jsonb_build_object('rows', v_rows, 'orphan', v_orphan, 'total', v_total, 'generatedAt', now());
end $$;

-- Tệp mồ côi (bài làm / thảo luận đã bị xoá nhưng ảnh còn): quản trị xem để dọn.
create or replace function v2.admin_orphan_files(p_limit int default 500) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_admin() then raise exception 'Chỉ quản trị.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('bucket', z.bucket_id, 'path', z.name, 'bytes', z.size) order by z.size desc)
    from (
      select o.bucket_id, o.name, v2._obj_size(o.metadata) as size
      from storage.objects o
      where (o.bucket_id = 'submissions' and not exists (select 1 from v2.work_tasks t where t.id = split_part(o.name, '/', 1)))
         or (o.bucket_id = 'discussion' and not exists (select 1 from v2.discussions d where d.id::text = split_part(o.name, '/', 1)))
      limit greatest(1, least(coalesce(p_limit, 500), 2000))
    ) z
  ), '[]'::jsonb);
end $$;

-- Quản trị xoá được ảnh bài nộp / thảo luận (để dọn tệp mồ côi qua Storage API).
drop policy if exists storage_admin_delete on storage.objects;
create policy storage_admin_delete on storage.objects for delete to authenticated using (
  bucket_id in ('submissions', 'discussion') and v2.is_admin()
);

revoke execute on function v2.submission_files_info(uuid[]), v2.submissions_clear_files(uuid[]), v2.admin_storage_usage(), v2.admin_orphan_files(int) from public, anon;
grant execute on function v2.submission_files_info(uuid[]), v2.submissions_clear_files(uuid[]), v2.admin_storage_usage(), v2.admin_orphan_files(int) to authenticated;
revoke execute on function v2._obj_size(jsonb) from public, anon;
grant execute on function v2._obj_size(jsonb) to authenticated, service_role;
