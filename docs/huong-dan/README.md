# Hướng dẫn sử dụng OPEN-EDU

OPEN-EDU gồm hai ứng dụng chạy trên trình duyệt, cài được lên màn hình chính của điện thoại / máy tính bảng:

- **Góc học tập** — cho **học sinh** và **phụ huynh**. Đây cũng là **địa chỉ đăng nhập chung** của cả trường.
- **Bàn làm việc giáo viên** — cho **giáo viên** và **quản trị trường** (tự chuyển sang khi đăng nhập ở địa chỉ chung).

Màn hình lớp học (TV) mở từ nút *Mở trên TV* của thầy/cô, không cần đăng nhập.

## Chọn hướng dẫn theo vai trò

| Tôi là | Đọc | Có gì |
|---|---|---|
| 🧒 **Học sinh** | [hoc-sinh.md](hoc-sinh.md) | Vào học, làm bài, đọc hiểu, bài kiểm tra, bài viết, lớp trực tiếp, đấu trường, ôn thi, sao & quà, cài đặt, học khi mất mạng |
| 👪 **Phụ huynh** | [phu-huynh.md](phu-huynh.md) | Tạo tài khoản bằng mã liên kết, xem việc học của con, thông báo, nhắn tin thầy/cô, giúp con ở nhà |
| 👩‍🏫 **Giáo viên** | [giao-vien.md](giao-vien.md) | 30 mục theo thanh bên: soạn bài, ngân hàng câu hỏi, đọc hiểu, ôn thi, dạy trên TV, đố vui, đấu trường, thảo luận, giao bài, đề kiểm tra, AI chấm, TT27, hồ sơ HS, thi đua, phụ huynh, VnEdu / Classroom |
| 🛠 **Quản trị trường** | [quan-tri.md](quan-tri.md) | Duyệt, sửa, khoá tài khoản, lớp, mật khẩu, lưu trữ, năm học & kì, ứng dụng kết nối, sao lưu, chuyển dữ liệu, bảo mật, sự cố |
| 📋 **Người tập huấn** | [tap-huan.md](tap-huan.md) | Kế hoạch buổi tập huấn GV 90 phút, 5 bài thực hành |
| 🗺 **Người tiếp nhận, sửa app** | [Sơ đồ app](../SO_DO_APP.md) | Trang nào nối với trang nào; muốn sửa một thứ thì vào trang nào hoặc tệp mã nào |
| 📁 **Quản trị nối Google Drive** | [google-drive.md](google-drive.md) | Từng bước nối kho chứa bài nộp: tạo ứng dụng ở Google, điền mã, nối, thử, sửa lỗi |
| 📅 **GV dùng Google Tasks** | [google-tasks.md](google-tasks.md) | Đưa việc ghi trên điện thoại lên Tổng quan; phần cài đặt cho quản trị |

## Bắt đầu trong 5 phút

**Giáo viên**
1. Đăng nhập bằng tài khoản app cũ → màn **Tổng quan** hiện *Việc hôm nay*.
2. Thử **Tìm nhanh** (Ctrl+K): gõ "giao bai", "diem danh"…
3. Đọc mục cần dùng trong [giao-vien.md](giao-vien.md) — bảng ở mục 3 cho biết mỗi mục thanh bên ở đâu trong hướng dẫn.

**Học sinh** (thầy/cô hướng dẫn trên lớp)
1. Phát **phiếu tài khoản** (tên đăng nhập + mật khẩu); lớp 1, lớp 2 dùng **thẻ QR** (*Lớp học → Thẻ QR*).
2. Cho các em đăng nhập, cài app lên màn hình chính, bấm ▶ một bài ở *Nhiệm vụ hôm nay*.
3. Thử **Vào lớp trực tiếp** bằng mã 6 số trên TV.

**Phụ huynh**
1. GVCN in **phiếu liên kết** (*Phụ huynh → Liên kết tài khoản*) gửi về nhà.
2. Phụ huynh quét mã QR / nhập mã → tạo tài khoản → **Xem việc học** của con.
3. Bật **thông báo** trên điện thoại.

## Tập luyện không cần dữ liệu thật
Bản **demo** chạy trên máy (`pnpm dev:*`, không cần máy chủ) có sẵn trường mẫu. Mật khẩu mọi tài khoản mẫu: `123456`.

| Vai trò | Tên đăng nhập |
|---|---|
| Giáo viên | `colan` (lớp 2A), `cothu` (lớp 4A), `thayquang` (lớp 5A) |
| Quản trị | `admin` |
| Học sinh | `an2a1`, `binh2a2`, `chi2a3`, `dung2a4` (lớp 2A) |
| Phụ huynh | `phuhuynh` (mẹ bạn Minh An) |

Ảnh trong các hướng dẫn chụp từ bản demo, tên người là tên mẫu.

## Tài liệu kĩ thuật
Mỗi chức năng có tài liệu chi tiết trong thư mục `docs/` (vd `DOC_HIEU.md`, `ON_THI.md`, `DAU_TRUONG.md`,
`GOI_CAU_HOI.md`, `PHU_HUYNH_THONG_BAO.md`, `CAU_NOI_VNEDU_CLASSROOM.md`) — dành cho người cài đặt, phát triển.
