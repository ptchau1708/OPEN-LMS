# Báo cáo bài giao, giao lại nhiều lượt, chính sách quá hạn

## Chấm và ghi kết quả
- HS mở bài từ trang **Hôm nay** → địa chỉ `/bai/<bài>?giao=<lần giao>`. Mỗi câu trả lời được máy chủ chấm (Edge
  Function `grade`, máy HS không có đáp án) và ghi vào `learning_events` **kèm mã lần giao**.
- Báo cáo đọc từ đó: mỗi câu lấy kết quả **lần trả lời cuối** (điểm bài, câu nhiều ý tính từng phần) và **lần đầu**
  ("đúng ngay lần đầu"). **Hoàn thành** = đã trả lời đủ mọi câu của bài; **muộn** = hoàn thành sau hạn nộp;
  **quá hạn** = qua hạn mà chưa xong. Thời gian làm = từ câu đầu tới câu cuối.
- **Gói câu hỏi, bài đọc** không ghi vào `learning_events`: báo cáo lấy từ `v2.qpack_report` (như trang Theo dõi). Điểm = lần nộp **cao nhất**,
  đổi sang %; **hoàn thành** = đã nộp ít nhất một lần; **muộn** = lần nộp **đầu tiên** sau hạn (làm lại sau hạn không tính muộn).
  Còn câu viết chưa chấm thì có nhãn *Chờ chấm N em*, điểm còn có thể tăng.
- Bài viết tự luận không chấm tự động (GV chấm ở mục Chấm bài).
- Kết quả làm bài trước khi có bản này (không kèm mã lần giao) không hiện trong báo cáo bài giao — vẫn có trong hồ sơ HS.

## Xem ở đâu
- **Giao bài**: mỗi bài đã giao hiện điểm / trạng thái từng em, nút **Báo cáo** (điểm từng em, câu sai nhiều lên
  trước, so sánh các lượt, xuất Excel) và **Giao lại**.
- **Báo cáo bài giao** (menu): chọn lớp, đợt **Ngày / Tuần / Tháng / Học kì** và một ngày trong đợt → các bài **mở**
  trong đợt. Bấm **Xem**: bài giảng mở hộp chi tiết, gói câu hỏi và bài đọc mở trang **Theo dõi** (quay lại vẫn đúng đợt).
  Xuất Excel 4 trang: Tổng hợp, Điểm theo học sinh (bảng HS × bài), Chi tiết, Câu hỏi.
  Tuần: thứ Hai → Chủ nhật. Học kì: HK I 01/09 → 15/01, HK II 16/01 → 31/08 (giờ Việt Nam).

## Giao lại
- **Giao lại** tạo lần giao mới cùng bài (lượt 2, 3…), chọn: cả lớp / **em chưa đạt** (chưa xong hoặc dưới 80%) /
  từng em; ngày mở, hạn nộp, chính sách quá hạn riêng.
- HS làm lượt mới **từ đầu** (`v2.start_assignment` xóa tiến độ cũ có trước ngày mở của lượt). Kết quả các lượt cũ
  vẫn giữ để so sánh. Sao: lượt mới có thể nhận lại sao lần đúng đầu tiên của lượt đó.

## Rút lại (SQL 51)
- **Rút lại** ẩn bài với học sinh và phụ huynh, giữ nguyên bài làm, điểm, báo cáo. **Hiện lại cho HS** thì bài về như cũ: đúng các em, đúng hạn, đúng số lượt.
- Ai rút được: người giao bài, giáo viên của lớp, quản trị. Dùng cho bài giảng, gói câu hỏi, gói HTML5.
- Máy chủ (`v2.assignment_withdraw(p_id, p_on)`): danh sách em được giao cất vào cột `assignments.withdrawn` (`{ at, by, studentIds }`), `student_ids`
  thành `{da-rut}` nên không em nào khớp. Quyền xem, làm bài, nhắc hạn, thông báo, báo cáo tuần của phụ huynh tự bỏ qua bài.
  Trigger `assignments_withdrawn` giữ hai cột khớp nhau: sửa bài đang rút thì danh sách mới được cất, bài vẫn ẩn.
- Viết hàm mới cho **thầy/cô** cần danh sách em: dùng `v2._asg_students(a)`, đừng đọc thẳng `a.student_ids`. Hàm cho học sinh cứ đọc `student_ids` như cũ.
- Lớp còn lượt khác của cùng nội dung thì học sinh thấy lượt đó; trang Giao bài nhắc thầy/cô.
- Bài giảng nằm trong một khóa học thì học sinh vẫn mở được ở trang **Học**, dù bài giao đã rút.

## Khi quá hạn
- **Cho nộp muộn** (mặc định): HS vẫn làm, báo cáo ghi "muộn", thẻ việc ghi "vẫn nộp được".
- **Khóa bài**: qua hạn thì HS không mở được bài và máy chủ từ chối câu trả lời mới (403 `past_due`).

## Cài đặt
1. Supabase → SQL Editor: chạy `13_giao-lai-bao-cao.sql` (migration `20261123000001_v2_assign_rounds.sql`).
   Chưa chạy thì giao bài vẫn như cũ (không có giao lại / khóa bài).
   Nút Rút lại cần thêm **SQL 51**: `supabase/migrations/20261229000002_v2_rut_bai_da_giao.sql` (chạy lại nhiều lần được).
2. Triển khai lại `grade`: `npx supabase@latest functions deploy grade --project-ref <ref> --use-api`.

Mã: `packages/data/src/assignReport.ts`, `export/assignReportXlsx.ts`, `apps/teacher/src/pages/assign/report.tsx`.
Kiểm thử: `__tests__/assignReport.test.ts`, `__tests__/rutBai.test.ts`, `supabase/tests/database/rut_bai.test.sql`, `e2e/rut-bai.spec.ts`, `supabase/tests/database/assign_rounds.test.sql`, `e2e/bao-cao-bai-giao.spec.ts`.
⚠ Chưa chạy trên Supabase thật.
