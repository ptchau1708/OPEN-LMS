# Tốc độ — cách app đọc dữ liệu

Tài liệu cho người bảo trì: các quy ước giúp app nhanh khi trường có nhiều học sinh và nhật ký học tập dài ra.

## 1. Trang Tổng quan và "Việc hôm nay" (SQL 41)

`supabase/migrations/20261223000001_v2_tong_quan_nhanh.sql` thêm hai hàm chỉ đọc:

| Hàm | Trả về | App gọi |
|---|---|---|
| `v2.class_activity(p_class, p_days)` | hoạt động từng ngày, em đã học trong 7 ngày, lần học cuối, em đã xong 5 bài giao gần nhất | `getClassActivity` |
| `v2.today_work(p_classes, p_day)` | số bài chờ xem lại, tin phụ huynh, tin chờ duyệt, đã điểm danh chưa, bài sắp hết hạn của nhiều lớp | `getTodayCounts` |

- Hàm kiểm tra quyền **một lần cho mỗi lớp** rồi đếm. Đọc thẳng bảng nhật ký thì quyền được kiểm tra trên **từng dòng**, nên
  càng nhiều dòng càng chậm.
- Chưa chạy SQL 41 app vẫn dùng được: tự đọc nhật ký của các em trong lớp rồi đếm trên máy (`packages/data/src/classActivity.ts`).
- Sửa cách đếm thì sửa **cả hai nơi**: hàm SQL và `classActivity.ts`.

**Cài đặt:** Supabase → SQL Editor → dán toàn bộ tệp SQL 41 → **Run**. Chạy lại nhiều lần được.

## 2. Vùng chạy Edge Function

Cơ sở dữ liệu ở `ap-south-1` (Mumbai). App gọi Edge Function kèm `?forceFunctionRegion=ap-south-1` để hàm chạy cạnh cơ sở dữ
liệu (`packages/data/src/functionRegion.ts`), vì mỗi lần chấm một câu hàm hỏi cơ sở dữ liệu nhiều lượt nối tiếp.

Đổi vùng cơ sở dữ liệu thì đặt biến `VITE_FUNCTION_REGION` trên Vercel (cả ba dự án) rồi **Redeploy**; `auto` = để Supabase tự chọn.

## 3. Quy ước khi viết truy vấn

- **Nhật ký học tập** (`learning_events`): luôn lọc theo học sinh, bài học hoặc bài giao. Không đọc cả bảng rồi lọc trên máy.
- **Quá 1.000 dòng**: Supabase trả tối đa 1.000 dòng mỗi lần và không báo khi cắt bớt. Dùng `readRows`
  (`packages/data/src/supabase/pages.ts`), nhớ `.order(...)` kết thúc bằng khóa chính.
- **Cần dữ liệu gần đây**: xếp mới nhất trước, để nếu có cắt thì chỉ mất phần cũ.
- **Danh sách bài giảng** (`listLessons`) chỉ có số trang và mã câu hỏi, không có nội dung slide (`LessonInfo`). Muốn mở, sửa,
  nhân bản thì gọi `getLesson`.
- **Lưu tiến độ bài học**: các lần lưu của một bài xếp hàng, lần sau đọc bản của lần trước. Câu trả lời do hàm `grade` ghi.
  Khi kết thúc bài, app chờ các câu đang chấm (tối đa 15 giây) rồi mới tính thưởng.
