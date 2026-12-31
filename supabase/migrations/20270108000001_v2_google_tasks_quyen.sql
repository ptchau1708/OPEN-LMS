-- =============================================================================
-- OPEN-EDU · SQL 61 · Sửa lỗi Google Tasks không hiện ở Tổng quan — cần SQL 38.
--   Tài liệu: docs/GOOGLE_TASKS.md.
--
--   • SQL 38 tạo hai bảng của Google Tasks nhưng chưa cấp quyền cho máy chủ (service role), nên hàm google-tasks bị từ chối
--     ngay câu hỏi đầu tiên và thẻ Google Tasks không hiện với giáo viên.
--   • Chỉ cấp đúng quyền hàm cần: đọc email đã đăng kí; đọc, ghi, xoá kết nối. Giáo viên, học sinh vẫn không đọc được hai bảng này.
-- Chạy lại nhiều lần được.
-- =============================================================================

revoke all on table v2.google_emails, v2.google_task_links from public, anon, authenticated;
grant select on table v2.google_emails to service_role;
grant select, insert, update, delete on table v2.google_task_links to service_role;

notify pgrst, 'reload schema';
