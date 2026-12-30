-- =============================================================================
-- OPEN-EDU · SQL 55 · Ảnh bài làm của học sinh nằm ở Google Drive của trường — cần SQL 1–54.
--   Tài liệu: docs/NOP_BAI.md (phần "Ảnh bài làm ngoài hộp nộp bài").
--
--   Câu tự luận, Bài viết, đề kiểm tra, bài vẽ, ghi âm: em vẫn gửi tệp vào kho riêng như trước, nên Drive trục trặc thì bài của em
--   vẫn còn. Máy chủ tự chép tệp sang Drive (5 phút xem một lần), giữ bản cũ thêm một ngày cho thầy/cô chấm nhanh rồi mới xoá.
--
--   • v2.work_files   mỗi tệp một dòng: nằm ở kho nào, của bài nào, mã trên Drive, đang ở bước nào
--       'cho' (mới có ở kho) → 'da-chep' (có ở cả hai nơi) → 'xong' (chỉ còn ở Drive).
--   • Trigger ở năm bảng bài làm ghi tệp vào sổ này; xoá bài thì đánh dấu, hai ngày sau tệp được dọn.
--   • Edge Function `kho-anh` (service role) làm việc chép, xoá, mở tệp; pg_cron gọi hàm này khi có việc.
--   • Trang Lưu trữ đếm và dọn thêm kho đề kiểm tra (exam-files).
-- Trường chưa nối Google Drive thì tệp nằm yên trong kho như trước.
-- Chạy lại nhiều lần được.
-- =============================================================================

create table if not exists v2.work_files (
  bucket text not null check (bucket in ('submissions', 'exam-files', 'doc-to')),
  path text not null check (length(path) between 5 and 300),
  src text not null check (src in ('bai-viet', 'de-kiem-tra', 'goi-cau-hoi', 'bai-giang', 'doc-to')),
  src_id text not null,
  student_id uuid references v2.profiles (id) on delete set null,
  class_id text references v2.classes (id) on delete set null,
  folder text not null check (length(folder) between 1 and 180),   -- khoá thư mục trên Drive: một bài giao một thư mục
  title text not null default '',
  part text not null default '',                                    -- 'câu 2'
  pos smallint not null default 1,
  size bigint,
  mime text,
  drive_id text check (length(drive_id) <= 200),
  state text not null default 'cho' check (state in ('cho', 'da-chep', 'xong')),
  tries smallint not null default 0,
  error text check (length(error) <= 500),
  busy_until timestamptz,
  created_at timestamptz not null default now(),
  copied_at timestamptz,
  left_at timestamptz,                                              -- bài đã xoá hoặc em đã thay tệp khác
  primary key (bucket, path)
);
create index if not exists work_files_todo_idx on v2.work_files (state, created_at) where state <> 'xong';
create index if not exists work_files_src_idx on v2.work_files (src, src_id);
create index if not exists work_files_left_idx on v2.work_files (left_at) where left_at is not null;
create index if not exists work_files_student_idx on v2.work_files (student_id);
create index if not exists work_files_class_idx on v2.work_files (class_id);
alter table v2.work_files enable row level security;
revoke all on v2.work_files from anon, authenticated;
grant all on v2.work_files to service_role;

-- -----------------------------------------------------------------------------
-- 1. Ghi sổ: tệp nào thuộc bài nào
-- -----------------------------------------------------------------------------
create or replace function v2_private.work_file_add(p_bucket text, p_path text, p_src text, p_src_id text, p_student uuid, p_class text, p_folder text, p_title text, p_part text, p_pos int, p_at timestamptz) returns void
language sql security definer set search_path = v2, public as $$
  insert into v2.work_files (bucket, path, src, src_id, student_id, class_id, folder, title, part, pos, created_at)
  select p_bucket, p_path, p_src, p_src_id, p_student, (select c.id from v2.classes c where c.id = p_class), left(p_folder, 180), left(coalesce(p_title, ''), 200), left(coalesce(p_part, ''), 40), p_pos, coalesce(p_at, now())
  -- Đường dẫn do máy của em gửi lên: chỉ nhận tệp nằm trong chỗ của chính em.
  where length(p_path) between 5 and 300 and p_path !~ '\.\.' and case p_bucket
      when 'doc-to' then starts_with(p_path, 'hs/' || p_student::text || '/')
      when 'exam-files' then starts_with(p_path, p_src_id || '/')
      else split_part(p_path, '/', 2) = p_student::text end
  on conflict (bucket, path) do update set src = excluded.src, src_id = excluded.src_id, left_at = null
$$;

create or replace function v2_private.work_files_task(s v2.submissions) returns void
language sql security definer set search_path = v2, public as $$
  select v2_private.work_file_add('submissions', im.x ->> 'path', 'bai-viet', s.id::text, s.student_id, s.class_id, 'viet:' || s.task_id, 'Bài viết - ' || t.title, '', im.n::int, s.created_at)
  from v2.work_tasks t, jsonb_array_elements(case when jsonb_typeof(s.images) = 'array' then s.images else '[]' end) with ordinality im(x, n)
  where t.id = s.task_id and starts_with(im.x ->> 'path', s.task_id || '/')
$$;

create or replace function v2_private.work_files_exam(a v2.exam_attempts) returns void
language sql security definer set search_path = v2, public as $$
  select v2_private.work_file_add('exam-files', f.x ->> 'path', 'de-kiem-tra', a.id::text, a.student_id, e.class_id, 'de:' || e.id, 'Đề kiểm tra - ' || e.title,
    'tự luận ' || coalesce((select q.n from jsonb_array_elements(case when jsonb_typeof(e.essays) = 'array' then e.essays else '[]' end) with ordinality q(x, n) where q.x ->> 'id' = k.key limit 1), 1), f.n::int, a.submitted_at)
  from v2.exams e, jsonb_each(case when jsonb_typeof(a.essay_answers) = 'object' then a.essay_answers else '{}' end) k,
    jsonb_array_elements(case when jsonb_typeof(k.value -> 'files') = 'array' then k.value -> 'files' else '[]' end) with ordinality f(x, n)
  where e.id = a.exam_id and a.status = 'submitted'
$$;

create or replace function v2_private.work_files_pack(t v2.qpack_attempts) returns void
language sql security definer set search_path = v2, public as $$
  select v2_private.work_file_add('doc-to', f.x, 'goi-cau-hoi', t.id::text, t.student_id, g.class_id, 'goi:' || g.id, 'Câu tự luận - ' || g.title,
    'câu ' || coalesce(array_position(t.item_ids, w.item_id), 1), f.n::int, t.submitted_at)
  from v2.assignments g, v2.qpack_answers w,
    jsonb_array_elements_text(case when jsonb_typeof(w.response -> 'photos') = 'array' then w.response -> 'photos' else '[]' end) with ordinality f(x, n)
  where g.id = t.assignment_id and w.attempt_id = t.id and t.status = 'submitted'
$$;

create or replace function v2_private.work_files_lesson(w v2.lesson_works) returns void
language sql security definer set search_path = v2, public as $$
  select v2_private.work_file_add('doc-to', f.x, 'bai-giang', w.id::text, w.user_id, coalesce((select g.class_id from v2.assignments g where g.id = w.assignment_id), p.class_id),
    'bai:' || l.id, 'Bài giảng - ' || l.title, case w.kind when 'DRAW' then 'bài vẽ' when 'RECORD_READ' then 'ghi âm' else 'bài viết' end, f.n::int, w.at)
  from v2.lessons l, v2.profiles p, (
    select x, n from jsonb_array_elements_text(case when jsonb_typeof(w.response -> 'photos') = 'array' then w.response -> 'photos' else '[]' end) with ordinality y(x, n)
    union all select w.path, 1 where w.path is not null) f
  where l.id = w.lesson_id and p.id = w.user_id
$$;

create or replace function v2_private.work_files_read(r v2.fluency_reads) returns void
language sql security definer set search_path = v2, public as $$
  select v2_private.work_file_add('doc-to', r.audio_path, 'doc-to', r.id::text, r.student_id, coalesce((select g.class_id from v2.assignments g where g.id = r.assignment_id), p.class_id),
    'doc:' || r.passage_id, 'Đọc to - ' || (select b.title from v2.passages b where b.id = r.passage_id), 'đọc to', 1, r.created_at)
  from v2.profiles p where p.id = r.student_id and r.audio_path is not null
$$;

-- Lỗi ở đây không được làm hỏng việc nộp bài của em: chỉ ghi cảnh báo, tệp vẫn nằm trong kho.
create or replace function v2_private.trg_work_files() returns trigger
language plpgsql security definer set search_path = v2, public as $$
begin
  begin
    if tg_op <> 'INSERT' then
      update v2.work_files w set left_at = now() where w.src = tg_argv[0] and w.src_id = old.id::text and w.left_at is null;
    end if;
    if tg_op <> 'DELETE' then
      case tg_argv[0]
        when 'bai-viet' then perform v2_private.work_files_task(new);
        when 'de-kiem-tra' then perform v2_private.work_files_exam(new);
        when 'goi-cau-hoi' then perform v2_private.work_files_pack(new);
        when 'bai-giang' then perform v2_private.work_files_lesson(new);
        else perform v2_private.work_files_read(new);
      end case;
    end if;
  exception when others then
    raise warning 'Chưa ghi sổ tệp bài làm (%): %', tg_argv[0], sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists submissions_files on v2.submissions;
create trigger submissions_files after insert or delete or update of images on v2.submissions for each row execute function v2_private.trg_work_files('bai-viet');
drop trigger if exists exam_attempts_files on v2.exam_attempts;
create trigger exam_attempts_files after insert or delete or update of status, essay_answers on v2.exam_attempts for each row execute function v2_private.trg_work_files('de-kiem-tra');
drop trigger if exists qpack_attempts_files on v2.qpack_attempts;
create trigger qpack_attempts_files after insert or delete or update of status on v2.qpack_attempts for each row execute function v2_private.trg_work_files('goi-cau-hoi');
drop trigger if exists lesson_works_files on v2.lesson_works;
create trigger lesson_works_files after insert or delete or update of response, path on v2.lesson_works for each row execute function v2_private.trg_work_files('bai-giang');
drop trigger if exists fluency_reads_files on v2.fluency_reads;
create trigger fluency_reads_files after insert or delete or update of audio_path on v2.fluency_reads for each row execute function v2_private.trg_work_files('doc-to');

-- Bài đã có từ trước.
do $$ begin
  perform v2_private.work_files_task(s) from v2.submissions s where s.images <> '[]'::jsonb;
  perform v2_private.work_files_exam(a) from v2.exam_attempts a where a.status = 'submitted' and a.essay_answers <> '{}'::jsonb;
  perform v2_private.work_files_pack(t) from v2.qpack_attempts t where t.status = 'submitted'
    and exists (select 1 from v2.qpack_answers w where w.attempt_id = t.id and jsonb_typeof(w.response -> 'photos') = 'array');
  perform v2_private.work_files_lesson(w) from v2.lesson_works w where w.path is not null or jsonb_typeof(w.response -> 'photos') = 'array';
  perform v2_private.work_files_read(r) from v2.fluency_reads r where r.audio_path is not null;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Còn bài nào dùng tệp này không
-- -----------------------------------------------------------------------------
create or replace function v2_private.work_file_used(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select case p_bucket
    when 'submissions' then exists (select 1 from v2.submissions s where s.task_id = split_part(p_path, '/', 1) and s.images @> jsonb_build_array(jsonb_build_object('path', p_path)))
    when 'exam-files' then exists (select 1 from v2.exam_attempts a, jsonb_each(case when jsonb_typeof(a.essay_answers) = 'object' then a.essay_answers else '{}' end) k
      where a.id = v2._exam_file_attempt(p_path) and k.value -> 'files' @> jsonb_build_array(jsonb_build_object('path', p_path)))
    else exists (select 1 from v2.lesson_works w where w.user_id = v2._doc_to_owner(p_path) and (w.path = p_path or w.response -> 'photos' ? p_path))
      or exists (select 1 from v2.fluency_reads r where r.student_id = v2._doc_to_owner(p_path) and r.audio_path = p_path)
      or exists (select 1 from v2.qpack_attempts t join v2.qpack_answers w on w.attempt_id = t.id where t.student_id = v2._doc_to_owner(p_path) and w.response -> 'photos' ? p_path) end
$$;
-- Bài vừa xoá còn nằm trong thùng rác quản trị (lấy lại được): giữ tệp.
create or replace function v2_private.work_file_kept(p_path text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select exists (select 1 from v2.admin_log l where l.pack is not null and l.undone_at is null and strpos(l.pack::text, p_path) > 0)
$$;

-- -----------------------------------------------------------------------------
-- 3. Việc của Edge Function `kho-anh` (service role)
-- -----------------------------------------------------------------------------
-- Nhận một mẻ tệp: chép sang Drive, hoặc (đã chép đủ một ngày) xoá bản trong kho. Hai lượt chạy cùng lúc không nhận trùng.
create or replace function v2.work_files_take(p_limit int default 10) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare v jsonb;
begin
  with pick as (
    select w.bucket, w.path from v2.work_files w
    where w.left_at is null and (w.busy_until is null or w.busy_until < now())
      and ((w.state = 'cho' and w.tries < 6) or (w.state = 'da-chep' and w.copied_at < now() - interval '1 day'))
    order by (w.state = 'cho') desc, w.created_at limit greatest(1, least(coalesce(p_limit, 10), 50)) for update skip locked
  ), got as (
    update v2.work_files w set busy_until = now() + interval '10 minutes', tries = w.tries + (w.state = 'cho')::int, error = null
    from pick p where w.bucket = p.bucket and w.path = p.path returning w.*
  )
  select jsonb_agg(jsonb_build_object('bucket', g.bucket, 'path', g.path, 'state', g.state, 'tries', g.tries, 'driveId', g.drive_id, 'size', g.size,
      'student', coalesce(p.name, 'Học sinh'), 'classId', coalesce(g.class_id, 'khac'), 'className', coalesce(c.name, 'Lớp khác'),
      'folder', g.folder, 'title', g.title, 'part', g.part, 'pos', g.pos, 'at', g.created_at) order by g.created_at)
    into v from got g left join v2.profiles p on p.id = g.student_id left join v2.classes c on c.id = g.class_id;
  return coalesce(v, '[]'::jsonb);
end $$;

-- Dọn sổ: bài đã xoá quá hai ngày thì tệp trên Drive vào thùng rác Drive; trả các tệp còn trong kho để xoá.
create or replace function v2.work_files_sweep(p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = v2, public as $$
declare r v2.work_files; v jsonb := '[]'::jsonb;
begin
  for r in select * from v2.work_files w where w.left_at < now() - interval '2 days' and (w.busy_until is null or w.busy_until < now())
           order by w.left_at limit greatest(1, least(coalesce(p_limit, 100), 500)) for update skip locked loop
    if v2_private.work_file_used(r.bucket, r.path) then
      update v2.work_files set left_at = null where bucket = r.bucket and path = r.path;
    elsif v2_private.work_file_kept(r.path) then
      update v2.work_files set left_at = now() where bucket = r.bucket and path = r.path;
    else
      if r.drive_id is not null then insert into v2.drop_trash (drive_id) values (r.drive_id); end if;
      if r.state <> 'xong' then v := v || jsonb_build_object('bucket', r.bucket, 'path', r.path); end if;
      delete from v2.work_files where bucket = r.bucket and path = r.path;
    end if;
  end loop;
  return v;
end $$;

create or replace function v2_private.drive_kick() returns void
language plpgsql security definer set search_path = v2, public as $$
declare c v2.push_config;
begin
  if to_regnamespace('net') is null or not v2_private.drop_ready() then return; end if;
  if not exists (select 1 from v2.work_files w where w.left_at is null and (w.busy_until is null or w.busy_until < now())
                   and ((w.state = 'cho' and w.tries < 6) or (w.state = 'da-chep' and w.copied_at < now() - interval '1 day')))
     and not exists (select 1 from v2.work_files w where w.left_at < now() - interval '2 days')
     and not exists (select 1 from v2.drop_trash x where x.tries < 5) then return; end if;
  select * into c from v2.push_config where id = 1;
  if c.url is null or c.hook_token is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 8000)'
    using regexp_replace(c.url, '/[^/]+/?$', '/kho-anh'), jsonb_build_object('Content-Type', 'application/json', 'x-openedu-push', c.hook_token);
exception when others then raise warning 'Chưa gọi được hàm kho-anh: %', sqlerrm;
end $$;

do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'openedu-anh-len-drive';
    perform cron.schedule('openedu-anh-len-drive', '*/5 * * * *', 'select v2_private.drive_kick()');
  end if;
exception when others then raise notice 'Chưa đặt được lịch chuyển ảnh lên Drive: %', sqlerrm;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Mở tệp: đúng những người mở được tệp khi còn trong kho
-- -----------------------------------------------------------------------------
create or replace function v2_private.work_file_ok(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = v2, public as $$
  select v2.not_locked() and case p_bucket
    when 'submissions' then split_part(p_path, '/', 2) = auth.uid()::text
      or exists (select 1 from v2.work_tasks t where t.id = split_part(p_path, '/', 1) and v2.is_teacher_of_class(t.class_id))
      or exists (select 1 from v2.submissions s where s.task_id = split_part(p_path, '/', 1) and s.student_id::text = split_part(p_path, '/', 2) and s.status = 'approved' and v2.is_guardian_of(s.student_id))
    when 'exam-files' then v2._exam_file_own(p_path, false) or v2.is_attempt_teacher(v2._exam_file_attempt(p_path))
    else split_part(p_path, '/', 1) = 'hs' and v2.has_profile() and (v2._doc_to_owner(p_path) = auth.uid() or v2.is_teacher_of_student(v2._doc_to_owner(p_path)) or v2.is_admin()) end
$$;

create or replace function v2.work_files_open(p_files jsonb) returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if auth.uid() is null then raise exception 'Cần đăng nhập trước.' using errcode = '42501'; end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) > 200 then raise exception 'Mỗi lần mở tối đa 200 tệp.' using errcode = '22023'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('bucket', w.bucket, 'path', w.path, 'driveId', w.drive_id, 'mime', w.mime, 'student', coalesce(p.name, ''), 'part', w.part, 'pos', w.pos, 'at', w.created_at))
    from (select distinct x ->> 'bucket' as bucket, x ->> 'path' as path from jsonb_array_elements(p_files) x) q
    join v2.work_files w on w.bucket = q.bucket and w.path = q.path left join v2.profiles p on p.id = w.student_id
    where w.state in ('da-chep', 'xong') and w.drive_id is not null and v2_private.work_file_ok(w.bucket, w.path)), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Đếm và dọn: thêm kho đề kiểm tra, thêm phần đã lên Drive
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
      select count(*) filter (where o.id is not null or w.state = 'xong')::int as files,
        coalesce(sum(case when o.id is not null then v2._obj_size(o.metadata) when w.state = 'xong' then w.size end), 0)::bigint as bytes
      from jsonb_array_elements(s.images) im
      left join storage.objects o on o.bucket_id = 'submissions' and o.name = im ->> 'path'
      left join v2.work_files w on w.bucket = 'submissions' and w.path = im ->> 'path'
    ) x
    where s.id = any (p_ids) and v2.is_teacher_of_class(s.class_id)
  ), '{}'::jsonb);
end $$;

-- Tệp đề kiểm tra không bài nào dùng: đề đã xoá, hoặc em đã bỏ ảnh đó. Chừa tệp mới gửi trong hai ngày.
create or replace function v2_private.exam_files_left() returns table (name text, size bigint)
language sql stable security definer set search_path = v2, public as $$
  select o.name, v2._obj_size(o.metadata)::bigint from storage.objects o
  where o.bucket_id = 'exam-files' and o.created_at < now() - interval '2 days' and not v2_private.work_file_used('exam-files', o.name) and not v2_private.work_file_kept(o.name)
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
      union all
      select 'exam-files', d.name, d.size from v2_private.exam_files_left() d
      limit greatest(1, least(coalesce(p_limit, 500), 2000))
    ) z
  ), '[]'::jsonb);
end $$;

create or replace function v2.admin_pupil_files() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  if not v2.is_admin() then raise exception 'Chỉ quản trị.' using errcode = '42501'; end if;
  return (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum(v2._obj_size(o.metadata)), 0)) from storage.objects o
          where (o.bucket_id = 'doc-to' and o.name like 'hs/%') or o.bucket_id = 'exam-files')
    || jsonb_build_object('orphan', (select jsonb_build_object('files', count(*), 'bytes', coalesce(sum(d.size), 0))
          from (select * from v2_private.doc_to_left() union all select * from v2_private.exam_files_left()) d));
end $$;

drop policy if exists storage_admin_delete on storage.objects;
create policy storage_admin_delete on storage.objects for delete to authenticated using (
  bucket_id in ('submissions', 'discussion', 'exam-files') and v2.is_admin()
);

create or replace function v2.drive_info() returns jsonb
language plpgsql stable security definer set search_path = v2, public as $$
begin
  perform v2._require_admin();
  return (select jsonb_build_object('connected', d.email is not null and not d.broken, 'email', d.email, 'connectedAt', d.connected_at, 'lastOkAt', d.last_ok_at, 'lastError', d.last_error,
      'files', f.n, 'bytes', f.b, 'trash', (select count(*) from v2.drop_trash),
      'work', (select jsonb_build_object('files', count(*) filter (where w.state <> 'cho'), 'bytes', coalesce(sum(w.size) filter (where w.state <> 'cho'), 0),
          'waiting', count(*) filter (where w.state = 'cho' and w.tries < 6 and w.left_at is null), 'failed', count(*) filter (where w.state = 'cho' and w.tries >= 6 and w.left_at is null),
          'error', (select x.error from v2.work_files x where x.state = 'cho' and x.error is not null and x.left_at is null order by x.busy_until desc nulls last limit 1)) from v2.work_files w))
    from (select count(*) n, coalesce(sum(size), 0) b from v2.drop_files where ok) f left join v2.drive_link d on true);
end $$;

-- -----------------------------------------------------------------------------
-- 6. Quyền gọi hàm
-- -----------------------------------------------------------------------------
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'v2' and p.proname in ('work_files_take', 'work_files_sweep', 'work_files_open', 'drive_info', 'submission_files_info', 'admin_orphan_files', 'admin_pupil_files'))
       or (n.nspname = 'v2_private' and (p.proname like 'work\_file%' or p.proname in ('trg_work_files', 'drive_kick', 'exam_files_left'))) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function v2.work_files_open(jsonb), v2.drive_info(), v2.submission_files_info(uuid[]), v2.admin_orphan_files(int), v2.admin_pupil_files() to authenticated;

notify pgrst, 'reload schema';
