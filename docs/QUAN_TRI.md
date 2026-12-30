# Trang quản trị (SQL 47, SQL 52)

Quản trị trường sửa được giao diện, chữ, thực đơn, nội dung, người dùng của cả hai app ngay trên màn hình, không cần đụng tới mã nguồn.
Đổi nhầm thì **Hoàn tác**; xoá nhầm thì **Khôi phục** từ thùng rác.

App giáo viên, đăng nhập tài khoản quản trị → nhóm **Quản trị** cuối thanh bên → **Bảng quản trị**.
Hướng dẫn dùng có ảnh: [huong-dan/quan-tri.md](huong-dan/quan-tri.md) mục 2.

## Sửa được gì, ở đâu
| Muốn sửa | Trang |
|---|---|
| Tên ứng dụng, logo, dòng chữ nhỏ, màu hai app, lời nhắn trang đăng nhập | **Giao diện → Tên, logo, màu** |
| Dòng tin đầu trang cho học sinh, giáo viên, phụ huynh, trang đăng nhập; hẹn giờ hiện và tắt | **Giao diện → Bảng tin** |
| Thanh bên app giáo viên: đổi tên, xếp lại, ẩn, đổi nhóm, thêm nhóm, thêm liên kết | **Giao diện → Thực đơn giáo viên** |
| Thanh dưới và các ô ở góc lớp của học sinh; thêm ô mở trang web khác | **Giao diện → Trang nhà học sinh** |
| Một câu chữ bất kì trên màn hình | **Giao diện → Sửa chữ** |
| Bài giảng, câu hỏi, gói, bài đọc, đề, bài giao, bài viết, trang học, thảo luận, hộp nộp bài… của mọi thầy cô | **Nội dung toàn trường** |
| Món đồ (tên, số hoa cần đổi, dùng hay ẩn); huy hiệu (tên, cách nhận, mốc, trao hay không) | **Tủ đồ, huy hiệu** |
| Đồ cao cấp của linh vật: mốc sao 5 hạng, tên món, dùng hay không ([LINH_VAT.md](LINH_VAT.md), cần SQL 48) | **Cửa hàng, huy hiệu → Đồ cao cấp** |
| Tài khoản: tên, lớp, khoá, mật khẩu, **vai trò giáo viên ↔ quản trị** | **Tài khoản** |
| Lớp, chủ nhiệm, thầy cô cùng dạy | **Quản lí lớp** |
| Ai được dùng chức năng, ứng dụng nào | **Phân quyền** ([PHAN_QUYEN.md](PHAN_QUYEN.md)) |
| Môn, mạch, kĩ năng | **Danh mục kĩ năng** |
| Tên trường, năm học, **ngày bắt đầu hai học kì**, **hạn mức AI**, đổi tên, ẩn, **thêm môn** (SQL 52) | **Cài đặt trường** |
| Hành vi thi đua, mẫu tin phụ huynh, câu nhận xét khi chấm bài của cả trường (SQL 52) | **Mẫu dùng chung** |
| Xem ai đã đổi gì, hoàn tác, khôi phục, xem lỗi app | **Nhật ký, thùng rác** |

Cần sửa thứ không có trong bảng: xem [Sơ đồ app](SO_DO_APP.md) mục 2.

## Quy tắc
- **Ẩn khác với khoá.** Ẩn một mục trên thực đơn chỉ cho gọn: vẫn mở được bằng Ctrl+K hoặc bằng địa chỉ. Muốn khoá hẳn thì dùng *Phân quyền*.
- Bảng quản trị và các mục nhóm Quản trị không ẩn được; *Nhà* và *Tôi* ở app học sinh cũng vậy, để không ai bị kẹt.
- Địa chỉ trong mục tự thêm phải bắt đầu bằng `https://` (hoặc `/` nếu là trang trong app).
- **Sửa chữ** khớp nguyên cả cụm: đổi "Nộp bài" không làm thay đổi "Nộp bài viết". Câu có tên hoặc số ở giữa được app ghép từ nhiều mảnh, chép đúng mảnh chữ
  đang thấy rồi thêm bằng tay. Nội dung thầy cô soạn thì sửa ở trang soạn.
- Đổi giá: học sinh đã đổi quà rồi không bị trừ thêm. Ngừng bán hoặc thôi trao: em đã có vẫn giữ.
- Quản trị xem và sửa được cả câu hỏi, gói thầy cô để riêng.
- **Mẫu dùng chung không đè lên phần riêng**: lớp đã tự sửa danh sách hành vi, thầy/cô đã tự sửa câu nhận xét thì giữ của mình. Muốn theo trường: *Thi đua → Sửa danh sách hành vi → Dùng danh sách của trường*;
  mẫu nhận xét có nút *Về câu mẫu ban đầu*.
- **Môn trường tự thêm** có câu hỏi, bài giảng, kĩ năng rồi thì không xoá được, chỉ ẩn.
- **Hạn mức AI** đặt ở đây thay cho số của máy chủ (`AI_DAILY_LIMIT_*`); để trống thì theo máy chủ, 0 là tắt.
- Máy đang mở app thấy giao diện mới sau vài phút, hoặc ngay khi tải lại trang.

## Xoá, khôi phục
- Xoá ở *Nội dung toàn trường* đưa cả mục và dữ liệu đi kèm (lượt học, bài kiểm tra, ý kiến…) vào thùng rác **60 ngày**. App nói rõ sẽ xoá theo những gì trước khi xoá.
- Khôi phục trả lại đủ như cũ, giữ nguyên mã nên liên kết cũ vẫn mở được.
- Hộp nộp bài còn bài trên Google Drive, tiêu chí đang dùng để chấm: không xoá được cho tới khi gỡ phần đó.
- Xoá ở các trang soạn của giáo viên vẫn như trước, **không** qua thùng rác.
- Nhật ký giữ 400 ngày. Mục đã được sửa tiếp sau đó thì không hoàn tác đè lên, app báo để thầy/cô sửa tay.

## Không làm ở đây
| Việc | Làm ở đâu |
|---|---|
| Thêm chức năng mới, đổi cách tính điểm | Sửa mã nguồn |
| Tên, biểu tượng app đã cài trên điện thoại | Cố định là OPEN-EDU (nằm trong bản dựng) |
| Xoá hẳn tài khoản | Khoá tài khoản; cần xoá hẳn thì vào Supabase → Authentication |
| Tin nhắn riêng phụ huynh – giáo viên | Không hiện ở trang quản trị |
| Sửa thẳng từng bảng dữ liệu | Supabase → Table Editor |

## Cài đặt
Supabase → **SQL Editor** → dán `supabase/migrations/20261227000001_v2_trang_quan_tri.sql` (**SQL 47**) → **Run**. Cần SQL 1–46. Chạy lại được.
Chưa chạy thì hai app vẫn chạy như trước, chỉ các trang quản trị mới báo cần SQL 47. Không cần triển khai lại hàm máy chủ.

Ngày học kì, hạn mức AI, thêm môn, mẫu dùng chung: chạy thêm `supabase/migrations/20261230000001_v2_mo_them_cai_dat.sql` (**SQL 52**). Cần SQL 1–51. Chạy lại được.
Chưa chạy thì bấm Lưu ở các phần này báo *cần chạy tệp SQL 52*, phần còn lại dùng như cũ. Không cần triển khai lại hàm máy chủ. Có lỡ chạy lại SQL 45, 47 hoặc 48 thì chạy lại SQL 52 sau cùng.

## Bên trong
- `v2.site_settings` (khoá: `brand`, `banners`, `menuGv`, `menuHs`, `words`, `behaviors`, `parentTpl`, `comments`; món đồ và huy hiệu ghi thẳng vào `shop_items`, `badges`), `v2.admin_log` (nhật ký kèm gói khôi phục).
  Hai bảng không đọc, ghi trực tiếp được; mọi việc qua hàm `admin_*`, hàm nào cũng kiểm vai trò quản trị.
- `site_info()` là phần hai app đọc. Người chưa đăng nhập chỉ nhận tên, logo, màu, bảng tin của trang đăng nhập và phần sửa chữ. Mỗi vai trò chỉ nhận bảng tin gửi cho mình.
- Danh sách loại nội dung và cột sửa nhanh: `v2_private.content_kinds()` trong SQL, `CONTENT_KINDS` trong `packages/contracts/src/site.ts`. Thêm loại mới thì thêm cả hai (có kiểm thử đối chiếu).
- Câu chữ cho *Sửa chữ* lấy tự động từ mã nguồn lúc dựng app: `tools/chu-goc.mjs`. Việc thay chữ: `packages/data/src/site/words.ts`. Vùng có `data-chu-goc` không bị thay.
- Ngày học kì, hạn mức AI, môn thêm nằm trong `v2.school_settings.data` (`terms`, `aiLimits`, `subjects`), ghi qua `admin_save_settings`. Mã môn thêm là `mon-<tên không dấu>`; cột môn nào cũng kiểm bằng `v2.subject_ok()`.
  App đọc môn qua `SUBJECTS` trong `packages/contracts/src/subjects.ts`; học kì tính ở `periodRange()` trong `packages/data/src/assignReport.ts`.
- Kiểm thử: `supabase/tests/database/cai_dat_them.test.sql`, `packages/data/src/__tests__/caiDatThem.test.ts`, `e2e/cai-dat-them.spec.ts`, `supabase/tests/database/quan_tri.test.sql`, `packages/data/src/__tests__/site.test.ts`, `e2e/quan-tri.spec.ts`, `tools/chu-goc.test.mjs`.
