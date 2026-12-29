# Hộp nộp bài: ảnh, PDF, âm thanh nằm ở Google Drive (SQL 46)

Thầy/cô tạo **hộp nộp bài** cho lớp và mở hộp khi cần. Học sinh gửi ảnh, PDF hoặc ghi âm vào hộp. Tệp gốc nằm ở **một tài khoản Google Drive của trường**,
máy chủ chỉ giữ ảnh xem nhỏ (tối đa 60 KB mỗi ảnh) và danh sách bài.

App giáo viên → nhóm **Giao và chấm** → **Hộp nộp bài**. App học sinh → trang Nhà → ô **Nộp bài**.

## Cách dùng
| Ai | Làm gì |
|---|---|
| Thầy/cô | Tạo hộp (tên, lời dặn, môn, nhãn, loại tệp nhận), mở, đóng, mở lại nhiều lần, xem bài, tải về, tìm, xoá |
| Học sinh | Thấy hộp của lớp mình. Chỉ gửi được khi hộp **đang mở**. Gửi nhiều tệp một lần, kèm lời nhắn |
| Quản trị | Nối Google Drive, xem dung lượng, gửi thử, ngắt; xem bài của mọi lớp |

**Mở nhiều lần.** Mỗi lần mở là một *đợt*, có thể đặt tên (Tuần 16, Nộp bù…). Mở ngay hoặc hẹn giờ; đóng sau 15 phút, 45 phút, hết ngày, đúng giờ đã chọn
hoặc khi thầy/cô bấm đóng. Mở cho cả lớp hoặc vài em. Bài các đợt trước vẫn còn.

**Phân loại, tìm kiếm.** Mỗi hộp có môn và tối đa 8 nhãn. Thẻ **Tìm bài đã nộp** tìm theo tên em, tên hộp, nhãn, lời nhắn, tên tệp, không cần gõ dấu;
lọc theo loại tệp, môn, nhãn, ngày. Hộp dùng xong thì **Cất đi** cho gọn danh sách, bài vẫn còn.

**Tải về cả hộp.** Trong hộp: **Tải cả hộp** gom mọi bài vào một tệp nén, mỗi em một thư mục; **Tải danh sách** ra Excel ai đã nộp, nộp lúc nào, ai chưa.
Hộp nhiều tệp thì tải lâu, để nguyên trang cho tới khi xong; tệp nào không lấy được thì app ghi tên để tải riêng.

| Giới hạn | |
|---|---|
| Ảnh | Máy em tự thu nhỏ trước khi gửi; tối đa 8 MB |
| PDF, âm thanh | 25 MB một tệp. Nhận mp3, m4a, aac, wav, ogg, webm |
| Mỗi lần nộp | 1, 3, 5 hoặc 10 tệp, tuỳ hộp |
| Ghi âm trên trang | 10 phút một đoạn |
| Không nhận | Video, Word, tệp nén |

Hộp đóng lúc em đang gửi: em gửi nốt được lần đang dở trong 2 giờ. Rớt mạng: các tệp đã chọn vẫn còn, bấm **Gửi lại** thì chỉ gửi tiếp phần thiếu.
Đóng hẳn trang giữa chừng thì phải chọn lại tệp.

## Tệp nằm ở đâu
```
Drive của tôi / OPEN-EDU - Bài nộp / Năm học 2026-2027 / 4A / Vẽ tranh ngôi nhà của em / <tên em> - lần 1 - 1.jpg
```
- **Đừng xoá, đừng chuyển** tệp sang tài khoản khác bằng tay trong Drive: app sẽ không mở được bài đó. Muốn xoá thì xoá trong app.
- Xoá bài trong app thì tệp vào **thùng rác** của Drive. Google giữ thùng rác 30 ngày rồi xoá hẳn.
- App chỉ thấy các tệp do chính nó tạo (quyền `drive.file`), không đọc được tệp khác trong Drive đó.
- Tệp **không** chia sẻ công khai. Em, thầy/cô của lớp và quản trị mở tệp qua app; app kiểm quyền rồi mới lấy tệp từ Drive về.
- Ai đăng nhập được vào tài khoản Google đó thì xem được mọi bài. Giữ mật khẩu cẩn thận và bật xác minh hai bước.

## Cài một lần (quản trị)
Dùng chung **một ứng dụng Google** với Google Tasks và Google Classroom. Trường đã nối Google Tasks thì chỉ làm bước 1, 2, 5, 6, 7, 8.

1. https://console.cloud.google.com → chọn dự án của trường → **APIs & Services → Library** → tìm **Google Drive API** → **Enable**.
2. **OAuth consent screen** (Google Auth Platform):
   - Kho là Gmail cá nhân thì chọn **External**; kho là email Google Workspace của trường thì chọn **Internal**.
   - Thêm phạm vi `openid`, `.../auth/userinfo.email`, `https://www.googleapis.com/auth/drive.file`.
   - External thì phải bấm **Publish app** để trạng thái là **In production**. Để ở *Testing* thì **sau 7 ngày Google tự ngắt** và học sinh không nộp được bài.
3. **Credentials → Create credentials → OAuth client ID → Web application**. Ô *Authorized JavaScript origins* và *Authorized redirect URIs* đều điền địa chỉ
   app giáo viên, không có dấu `/` ở cuối. Chép **Client ID** và **Client secret**.
4. Điền mã:
   - Vercel, dự án app giáo viên: biến `VITE_GOOGLE_CLIENT_ID` = Client ID, rồi **Redeploy**.
   - Supabase → **Edge Functions → Secrets**: `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET`. Client secret là mật khẩu của ứng dụng: chỉ dán ở đây.
5. Supabase → **SQL Editor** → dán `supabase/migrations/20261226000002_v2_nop_bai.sql` (**SQL 46**) → **Run**. Chạy lại được. Cần SQL 1–45.
6. Triển khai hàm máy chủ: `npx supabase@latest functions deploy nop-bai --project-ref <ref> --use-api`.
7. Đưa bản app mới lên Vercel (học sinh và giáo viên).
8. App giáo viên → **Quản trị → Lưu trữ → Google Drive chứa bài nộp** → **Nối Google Drive** → chọn tài khoản làm kho → đánh dấu đủ các ô quyền → **Tiếp tục**.
   Google hiện *“Google chưa xác minh ứng dụng này”* thì bấm **Nâng cao → Tiếp tục**: đây là ứng dụng do chính trường tạo ở bước 3.
   Xong thì bấm **Gửi thử một tệp**.

Mỗi trường nối **một** tài khoản. Nối nhầm thì ngắt rồi nối lại. Đã có bài nộp mà đổi sang tài khoản khác thì app không mở được bài cũ; app hỏi lại trước khi đổi.

Chưa làm đủ các bước trên thì app vẫn chạy như cũ: thầy/cô thấy lời nhắc trong trang Hộp nộp bài, học sinh không thấy ô Nộp bài.

## Xin phép phụ huynh
Bài nộp có thể có hình, giọng nói và tên của trẻ. Nên báo và xin phép phụ huynh trước khi dùng. Mẫu:

> Lớp … dùng ứng dụng OPEN-EDU để con nộp bài bằng ảnh, PDF hoặc ghi âm. Bài của con lưu ở tài khoản Google Drive do nhà trường quản lí, không công khai.
> Chỉ con, thầy cô dạy lớp và quản trị trường xem được. Bài được xoá khi gia đình yêu cầu hoặc khi hết thời gian lưu của nhà trường.
> Phụ huynh đồng ý ☐ / không đồng ý ☐ cho con nộp bài theo cách này.

Em nào gia đình không đồng ý thì tắt **Nộp bài** cho riêng em đó ở **Phân quyền** và nhận bài trên giấy.

## Gặp sự cố
| Thấy | Làm |
|---|---|
| *Trường chưa nối kho lưu bài* | Quản trị nối Google Drive (bước 8) |
| *Google không còn cho OPEN-EDU dùng kho Drive này* | Quyền bị gỡ ở trang Google, kho bỏ không 6 tháng, hoặc ứng dụng còn ở *Testing* quá 7 ngày. Nối lại đúng tài khoản cũ; kiểm bước 2 |
| *Google Cloud chưa bật Google Drive API* | Làm bước 1, đợi vài phút rồi thử lại |
| *Máy chủ chưa có mã ứng dụng Google* | Thiếu secret ở bước 4 |
| *Máy chủ nhận bài chưa được bật* | Chưa triển khai hàm `nop-bai` (bước 6) |
| Drive đầy | Mua thêm dung lượng hoặc xoá bớt bài cũ trong app, rồi dọn thùng rác của Drive |
| Gửi thử báo *đi qua máy chủ* | Vẫn dùng được, chỉ chậm hơn và tốn băng thông Supabase |

## Kĩ thuật
```
Máy học sinh                       Edge Function nop-bai                     Google Drive
 thu nhỏ ảnh, làm ảnh 60 KB
 begin {boxId, files} ───────────▶ drop_begin bằng quyền của em (hộp mở?)
                                   xin mã tệp, tạo thư mục, mở phiên gửi ──▶ địa chỉ nhận từng tệp
 ◀─ địa chỉ ──────────────────────
 PUT tệp ─────────────────────────────────────────────────────────────────▶ (gửi thẳng)
   không gửi thẳng được: POST ?put=<mã tệp> ──▶ gửi hộ ────────────────────▶
 finish {itemId, ảnh nhỏ} ───────▶ hỏi Drive: có tệp, đúng dung lượng? ────▶ drop_finish → "đã nộp"
```
- Bài chỉ tính là đã nộp khi máy chủ **tự thấy đủ tệp trên Drive**, không tin lời máy học sinh.
- Bảng `v2.drop_boxes`, `drop_rounds`, `drop_items`, `drop_files`: app không đọc, ghi thẳng, chỉ gọi hàm `drop_*`. `drive_link`, `drop_folders`, `drop_trash`: chỉ service role.
- Refresh token của Google được mã hoá bằng `GOOGLE_CLIENT_SECRET` như Google Tasks (`gtasks/seal.ts`). Đổi secret thì phải nối lại. Bản sao lưu không chứa khoá này.
- Mở tệp gốc thì tệp đi từ Drive qua hàm rồi tới máy người xem, nên có tính vào băng thông Supabase. Danh sách chỉ tải ảnh nhỏ. Gửi bài thì không tốn, trừ khi phải gửi hộ.
- `CORS_ORIGINS` của Supabase phải có địa chỉ app học sinh và app giáo viên, như các hàm khác.
- Giờ mở, giờ đóng tính theo giờ máy chủ, đồng hồ máy của em hay của thầy/cô chạy sai không ảnh hưởng.
- Quyền: chức năng `nop-bai` trong Phân quyền, cho học sinh và giáo viên (`docs/PHAN_QUYEN.md`).
- Mã nguồn: `packages/contracts/src/nopbai.ts`, `packages/data/src/nopbai/`, `packages/data/src/gdrive/` (chép sang hàm bằng `tools/sync-scoring.mjs`),
  `supabase/functions/nop-bai/`, `apps/teacher/src/pages/nopbai/`, `apps/teacher/src/pages/admin/Drive.tsx`, `apps/learner/src/pages/nopbai/`.
- Kiểm thử: `supabase/tests/database/nop_bai.test.sql`, `packages/data/src/__tests__/nopbai.test.ts`, `nopbaiSupabase.test.ts`, `e2e/nop-bai.spec.ts`.

⚠ **Chưa thử với tài khoản Google thật.** Phần gọi Google được kiểm bằng phản hồi giả, theo tài liệu của Google tháng 12/2026. Tài liệu của Google không nói rõ
trình duyệt có được gửi thẳng tệp tới địa chỉ của Drive hay không, nên app có sẵn đường gửi hộ qua máy chủ; nút **Gửi thử một tệp** cho biết đang đi đường nào.

## Chưa làm
- Chấm bài, nhận xét ngay trên bài nộp; nối sang Việc hôm nay, Trang học, Thảo luận, Thi đua, TT27, trang phụ huynh.
- Nhắc em chưa nộp, dọn bài của năm học cũ hàng loạt, báo quản trị khi Drive sắp đầy.
