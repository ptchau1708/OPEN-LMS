# Quản lí tài khoản, giáo viên cùng dạy, thẻ QR (SQL 42)

Trước khi dùng: chạy `supabase/migrations/20261224000001_v2_quan_li_tai_khoan.sql` (**SQL 42**) trong SQL Editor, rồi triển khai lại
cả 8 Edge Function (hàm nào cũng kiểm tra tài khoản bị khoá; riêng thẻ QR nằm ở `school-admin`). Chưa chạy thì app vẫn dùng như cũ; bấm vào tính năng mới sẽ báo *cần chạy tệp SQL 42*.

Muốn giáo viên chủ nhiệm tự sửa tên học sinh: chạy thêm `supabase/migrations/20261225000001_v2_sua_ten_hoc_sinh.sql` (**SQL 43**).
Chưa chạy thì nút **Sửa tên** báo *cần chạy tệp SQL 43*; quản trị vẫn sửa được ở trang Tài khoản.

Muốn xoá học sinh khỏi lớp ngay ở trang Lớp học: chạy thêm `supabase/migrations/20261228000002_v2_xoa_hoc_sinh_khoi_lop.sql` (**SQL 49**).
Chưa chạy thì nút **Xoá khỏi lớp** báo *cần chạy tệp SQL 49*; quản trị vẫn đưa em ra khỏi lớp được ở trang Tài khoản.

## Quản trị → Tài khoản
| Việc | Cách làm |
|---|---|
| Tìm người | Gõ tên hoặc tên đăng nhập: tìm trong toàn trường |
| Sửa tên | **Sửa** ở dòng của người đó. Tên đăng nhập giữ nguyên |
| Chuyển lớp một em | **Sửa** → chọn lớp mới, hoặc *Chưa xếp lớp* |
| Chuyển nhiều em | Tích các em → chọn lớp ở thanh hiện ra → **Chuyển** |
| Khoá tài khoản | **Sửa** → **Khoá tài khoản** → ghi lí do. Có thể đưa người đó ra khỏi lớp luôn |
| Mở khoá | **Sửa** → **Mở khoá** |

### Nhập học sinh, giáo viên từ một tệp Excel
**Nhập từ Excel** ở thẻ *Học sinh* hoặc *Giáo viên* → **Tải tệp mẫu** → điền → **Chọn tệp** → xem lại → **Tạo … tài khoản** → in phiếu ngay.

| Tệp | Cột |
|---|---|
| Học sinh | Họ và tên (hoặc *Họ đệm* + *Tên*), Lớp, Mã học sinh (không bắt buộc) |
| Giáo viên | Họ và tên, Tên đăng nhập (để trống thì app tự đặt), Lớp chủ nhiệm |

- Nhiều lớp ghi chung một trang, hoặc mỗi lớp một trang tính đặt tên theo lớp. Lớp chưa có thì app mở lớp mới.
- Người đã có tài khoản được giữ nguyên, nhập lại cùng tệp không tạo trùng. Trùng tên mà app chưa chắc thì ghi *Có thể trùng* và để thầy/cô chọn.
- **Tải danh sách**: học sinh hoặc giáo viên toàn trường ra Excel, cùng cột với tệp mẫu, không có mật khẩu.
- Chủ nhiệm nhập lớp mình ở *Xuất / nhập dữ liệu → Nhập danh sách*. Tệp có nhiều lớp thì chỉ lấy đúng lớp đang chọn, app báo số em của lớp khác đã để lại.

- Chuyển lớp: bài đã làm, sao, huy hiệu đi theo em. Em rời tổ của lớp cũ; giáo viên lớp cũ không xem được em nữa.
- Khoá: người đó đăng nhập chỉ thấy màn *Tài khoản đang bị khoá* kèm lí do. Dữ liệu vẫn còn nguyên. Không tự khoá được mình.
- Khoá chỉ có tác dụng trong OPEN-EDU, không đụng tới app khác dùng chung hệ thống đăng nhập.

## Giáo viên chủ nhiệm và giáo viên cùng dạy
**Quản trị → Quản lí lớp → Sửa**: mỗi lớp có một chủ nhiệm và nhiều **giáo viên cùng dạy** (giáo viên bộ môn).

| | Chủ nhiệm | Cùng dạy |
|---|---|---|
| Thấy lớp, giao bài, chấm, thi đua, điểm danh, báo cáo | ✓ | ✓ |
| Thêm, xoá học sinh, sửa tên, cấp lại mật khẩu, thẻ QR | ✓ | – |

Sửa tên: **Lớp học** → nút bút chì ở ô của em → gõ họ tên → **Lưu**. Tên đăng nhập và mật khẩu giữ nguyên; phiếu và thẻ QR đã in vẫn ghi tên cũ.
Chuyển sang lớp khác và khoá tài khoản vẫn là việc của quản trị.

### Xoá học sinh khỏi lớp (SQL 49)
**Lớp học** → nút **thùng rác** ở ô của em → **Xoá khỏi lớp**. Nhiều em một lần: tích các em → **Xoá khỏi lớp** ở thanh hiện ra.

- Em rời danh sách, tổ và bài giao của lớp; giáo viên lớp cũ không xem được em nữa. Tài khoản, bài đã làm, sao, huy hiệu giữ nguyên.
- Lấy lại: **Hoàn tác** ngay sau khi xoá, hoặc **Đã xoá** ở đầu danh sách → **Đưa trở lại**. Em về đúng tổ cũ nếu tổ còn.
- Chủ nhiệm chỉ đưa lại được em đã xoá từ chính lớp mình. Em đã vào lớp khác thì nhờ quản trị chuyển.
- Em đã xoá nằm ở *Chưa xếp lớp* của trang Tài khoản và vẫn đăng nhập được. Em chuyển trường thì quản trị vào **Sửa** → **Khoá tài khoản**.
- App không xoá hẳn tài khoản: hệ thống đăng nhập dùng chung với app khác, và bài đã làm sẽ mất theo.

Đổi chủ nhiệm: người cũ **không còn vào được lớp**, trừ khi tích *Giữ làm giáo viên cùng dạy*.
Sau khi chạy SQL 42, mở từng lớp xem cột *Cùng dạy* và bỏ người không còn dạy lớp.

## Thẻ QR đăng nhập (lớp 1, lớp 2)
**Lớp học → Thẻ QR** (chủ nhiệm) hoặc **Quản trị → Tài khoản → Thẻ QR**: chọn em → **Làm thẻ và in**. Nên ép nhựa.

- Em mở máy ảnh, quét thẻ, chạm địa chỉ hiện ra là vào học. Máy Android có thể quét ngay trong app: trang đăng nhập → **Em có thẻ QR**.
- iPhone, iPad: máy ảnh mở thẻ bằng Safari. Nếu đã cài app ra màn hình chính thì lần đầu nên đăng nhập trong app bằng mật khẩu.
- Ai cầm thẻ cũng vào được tài khoản của em: giữ như phiếu mật khẩu. Mất thẻ → **làm thẻ mới** (thẻ cũ hết dùng) hoặc **Thu hồi**.
- Mã chỉ hiện lúc in; hệ thống chỉ lưu bản băm. Cấp lại mật khẩu không làm hỏng thẻ. Khoá tài khoản thì thẻ hết dùng.
- Cả lớp quét cùng lúc trên một mạng có thể gặp *đợi một phút*: Supabase giới hạn số lượt xác nhận theo địa chỉ mạng
  (Authentication → Rate Limits → *Token verifications*). Lớp đông thì tăng số này, hoặc cho các em vào theo tổ.

## Mã
- `profiles.locked`, `account_locks`, hàm `not_locked()` và quy tắc `khong_khoa` trên các bảng; `admin_save_user`, `admin_move_students`,
  `admin_set_lock`, `admin_save_class`; `login_cards`, `login_cards_issue / revoke / list`, `login_card_use` (chỉ máy chủ gọi).
- `rename_student` (SQL 43): chỉ đổi cột họ tên; quyền như cấp thẻ QR (`_can_issue_login`: chủ nhiệm của em hoặc quản trị).
- Edge Function `school-admin`: việc `card-login` đổi mã trên thẻ lấy mã đăng nhập một lần.
- App: `apps/teacher/src/pages/admin/{TaiKhoan,SuaTaiKhoan,Lop,The}.tsx`, `apps/learner/src/pages/account/VaoThe.tsx`.
- Kiểm thử: `supabase/tests/database/{quan_li_tai_khoan,sua_ten_hoc_sinh}.test.sql`, `packages/data/src/__tests__/taiKhoan.test.ts`, `e2e/quan-li-tai-khoan.spec.ts`.
