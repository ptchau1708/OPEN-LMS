-- pgTAP: bảng mà Edge Function đọc thẳng (service role) phải được cấp quyền. Thiếu một dòng grant thì hàm bị từ chối
-- (lỗi 42501) dù mọi thứ khác đã cài đủ — như Google Tasks trước SQL 61.
-- Thêm .from('<bảng>') vào supabase/functions thì thêm tên bảng vào đây (packages/data/src/__tests__/quyenHam.test.ts nhắc).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(1);

select is((
  select coalesce(string_agg(t, ', ' order by t), '') from unnest(array[
    'ai_grades', 'ai_usage', 'assignments', 'class_members', 'class_pages', 'classes', 'drive_link', 'drop_files',
    'drop_folders', 'drop_items', 'drop_trash', 'duels', 'exam_answers', 'exam_attempts', 'exams', 'external_activities',
    'external_apps', 'google_emails', 'google_task_links', 'grade_reviews', 'guardian_codes', 'guardian_links', 'item_keys', 'item_skills',
    'items', 'learning_events', 'lti_lineitems', 'lti_platform_keys', 'misconceptions', 'onthi_answers', 'onthi_attempts', 'onthi_sets',
    'packages', 'profiles', 'qpack_answers', 'qpack_attempts', 'skill_mastery', 'skills', 'submissions', 'work_files',
    'xapi_statements'
  ]) t
  where not coalesce(has_table_privilege('service_role', to_regclass('v2.' || t), 'select'), false)
), '', 'Edge Function đọc được mọi bảng nó dùng');

select * from finish();
rollback;
