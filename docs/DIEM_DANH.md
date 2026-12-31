# Điểm danh: thống kê tuần, tháng và tệp Excel

Trang **Điểm danh** (`/diem-danh`) của app giáo viên có hai phần: **Điểm danh** (chấm từng ngày) và **Thống kê tuần, tháng**. Nút **Nhập Excel**, **Xuất Excel** ở đầu trang.
Hướng dẫn bấm từng bước: [Hướng dẫn giáo viên, mục 26](huong-dan/giao-vien.md#26-điểm-danh).

## Thống kê
- **Tuần** tính từ thứ Hai tới Chủ nhật, **Tháng** từ ngày 1 tới ngày cuối. Chỉ đếm những buổi lớp đã điểm danh.
- Mỗi em: số buổi **Có mặt**, **Đi muộn**, **Vắng có phép**, **Vắng không phép**, tỉ lệ **Chuyên cần**, và từng buổi một ô.
- **Chuyên cần** = (có mặt + đi muộn) / số buổi đã ghi cho em. Buổi có điểm danh mà em chưa có tên (em mới vào lớp) hiện dấu `–`, không tính là có mặt hay vắng. Bấm vào ngày đó, trang ghi *Còn 1 em chưa ghi*, bấm **Lưu điểm danh** để ghi bổ sung.
- Em đã rời lớp không tính trong bảng; dưới bảng có ghi còn bao nhiêu em như vậy.
- Địa chỉ trang giữ nguyên chỗ đang xem: `?xem=thong-ke&dot=tuan&ngay=2026-12-16&lop=…`.

## Tệp Excel
Tệp xuất và tệp mẫu cùng một kiểu, nên tệp nào sửa xong cũng nhập lại được.

| Cột | Nội dung |
|---|---|
| STT, Mã học sinh, Họ và tên | Mã học sinh lấy từ hồ sơ; em chưa có mã thì là tên đăng nhập |
| Mỗi ngày một cột | Tiêu đề gồm thứ và ngày, ví dụ `T3 01/12 2026` |
| Cột cuối | Có mặt, Đi muộn, Vắng có phép, Vắng không phép, Chuyên cần (app không đọc lại các cột này) |

| Ghi trong ô | Nghĩa |
|---|---|
| `x` | Có mặt |
| `M` | Đi muộn |
| `P` | Vắng có phép |
| `K` | Vắng không phép |
| để trống | Có mặt, nếu cột ngày đó đã ghi cho em khác. Cả cột trống thì bỏ qua ngày đó |
| `-` | Chưa ghi, app không động tới |

Viết hoa, viết thường, hoặc viết đủ chữ (*vắng có phép*, *đi muộn*) đều được. `V`, `0`, `1` không rõ nghĩa nên app báo lại, không đoán.

### Khi nhập
1. Tìm em theo **mã học sinh** hoặc **họ tên**. Hai em trùng tên thì cần mã.
2. Màn xem trước chia ba phần: **Cần xem lại** (không lưu), **Sẽ lưu** (buổi mới, hoặc em còn thiếu trong buổi đã có), **Đã điểm danh, tệp ghi khác**.
3. Buổi đã điểm danh mà tệp ghi khác thì app **giữ kết quả đang có**. Muốn đổi theo tệp phải đánh dấu từng buổi.
4. Ngay trước khi lưu, app đọc lại điểm danh. Nếu vừa có người sửa thì xem trước được làm mới, chưa lưu gì.

Những lỗi được báo kèm ô, dòng hoặc cột: tên không có trong lớp, trùng tên, hai dòng cùng một em, mã của em khác, trạng thái không hiểu được, ngày không có thật, ngày chưa tới,
ngày cách đây hơn một năm, trùng ngày, có điểm danh mà tiêu đề không phải ngày. Nhầm lớp, nhầm tệp, tệp trên 5 MB thì báo và không cho lưu.

**Phụ huynh**: nhập điểm danh giống như chấm tay. Nếu lớp bật báo tự động thì phụ huynh nhận tin cho em vắng, đi muộn **hôm nay hoặc hôm qua**; nhập các ngày cũ hơn thì không gửi tin.

## Quyền
Như điểm danh hằng ngày: giáo viên của lớp và quản trị. Không cần chạy thêm SQL.

## Kĩ thuật
- Tính toán: `packages/data/src/attendance.ts` (`attendancePeriod`, `attendanceTally`, `classAttendance`). Hàm thuần, bản demo và Supabase dùng chung.
- Tệp Excel: `packages/data/src/export/attendanceXlsx.ts` (`attendanceBook` ghi, `parseAttendance` đọc, `planAttendance` đối chiếu, `rowsToSave` chọn phần được ghi).
- Lưu nhiều buổi: `saveAttendanceDays(classId, days)`, chỉ ghi các em có trong `days`. Trên Supabase là `upsert` vào `v2.attendance`, mỗi lần khoảng 600 dòng và luôn trọn buổi.
- Màn hình: `apps/teacher/src/pages/assess/{Attendance,AttendanceStats,AttendanceImport}.tsx`.
- Bài thử: `packages/data/src/__tests__/diemDanh.test.ts`, `supabase/tests/database/diem_danh_nhap.test.sql`, `e2e/diem-danh.spec.ts`.
