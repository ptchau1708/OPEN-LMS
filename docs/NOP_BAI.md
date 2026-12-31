# Hộp nộp bài và ảnh bài làm trên Google Drive (SQL 46, 55, 57, 58)

Thầy/cô tạo **hộp nộp bài** cho lớp và mở hộp khi cần. Học sinh gửi ảnh, PDF hoặc ghi âm vào hộp. Tệp gốc nằm ở **một tài khoản Google Drive của trường**,
máy chủ chỉ giữ ảnh xem nhỏ (tối đa 60 KB mỗi ảnh) và danh sách bài.

Từ SQL 55, ảnh câu tự luận, Bài viết, đề kiểm tra, bài vẽ và ghi âm cũng được chuyển sang tài khoản đó: xem [Ảnh bài làm ngoài hộp nộp bài](#ảnh-bài-làm-ngoài-hộp-nộp-bài-sql-55).

App giáo viên → nhóm **Giao và chấm** → **Hộp nộp bài**. App học sinh → trang Nhà → ô **Nộp bài**.

## Cách dùng
| Ai | Làm gì |
|---|---|
| Thầy/cô | Tạo hộp (tên, lời dặn, môn, nhãn, loại tệp nhận), mở, đóng, mở lại nhiều lần, xem bài, tải về, tìm, xoá |
| Học sinh | Thấy hộp của lớp mình. Chỉ gửi được khi hộp **đang mở**. Gửi nhiều tệp một lần, kèm lời nhắn |
| Quản trị | Nối Google Drive, xem dung lượng, gửi thử, ngắt; xem bài của mọi lớp |

**Mở nhiều lần.** Mỗi lần mở là một *đợt*, có thể đặt tên (Tuần 16, Nộp bù…). Mở ngay hoặc hẹn giờ; đóng sau 15 phút, 45 phút, hết ngày, đúng giờ đã chọn
hoặc khi thầy/cô bấm đóng. Mở cho cả lớp hoặc vài em. Bài các đợt trước vẫn còn.

**Ai đã nộp, ai chưa (SQL 54).** Danh sách hộp hiện sẵn tên từng em ở hộp đang mở và hộp có bài mới; bấm tên em (`/nop-bai/<hộp>?em=<em>`) là mở bài của em.
Hộp mở vài lần thì tính theo đợt mới nhất, em chỉ nộp ở đợt trước xếp riêng. Máy chủ trả tên trong `v2.drop_boxes_list()` (trường `who`); chưa chạy SQL 54 thì app tự hỏi bài trong hộp đang xem.

**Báo bài mới (SQL 54).** Em nộp thì chủ hộp nhận thông báo `gv-hop-nop`, gộp theo hộp trong 12 giờ. Số đỏ ở mục Hộp nộp bài, ô ở *Việc hôm nay*, chuông.
Mở hộp là hết báo. Quy tắc chung cho mọi loại bài: [BAO_CAO_BAI_GIAO.md](BAO_CAO_BAI_GIAO.md#báo-bài-mới-sql-54).

**Liên hệ với Chấm bài.** Hộp chạy riêng: không có điểm, không vào trang Chấm bài. Hộp có mặt ở *Bài đã giao* với số em đã nộp, chưa nộp.

**Phân loại, tìm kiếm.** Mỗi hộp có môn và tối đa 8 nhãn. Thẻ **Tìm bài đã nộp** tìm theo tên em, tên hộp, nhãn, lời nhắn, tên tệp, không cần gõ dấu;
lọc theo loại tệp, môn, nhãn, ngày. Hộp dùng xong thì **Rút lại** cho gọn danh sách, bài vẫn còn; **Hiện lại cho HS** thì hộp vẫn đóng, cần bấm **Mở lại** để nhận bài tiếp.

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
Drive của tôi / OPEN-EDU - Bài nộp / Năm học 2026-2027 / 4A / Câu tự luận - Ôn tập tuần 18 / <tên em> - câu 2 - ngày 30-12 - 1.jpg
```
- **Đừng xoá, đừng chuyển** tệp sang tài khoản khác bằng tay trong Drive: app sẽ không mở được bài đó. Muốn xoá thì xoá trong app.
- Xoá bài trong app thì tệp vào **thùng rác** của Drive. Google giữ thùng rác 30 ngày rồi xoá hẳn.
- App chỉ thấy các tệp do chính nó tạo (quyền `drive.file`), không đọc được tệp khác trong Drive đó.
- Tệp **không** chia sẻ công khai. Em, thầy/cô của lớp và quản trị mở tệp qua app; app kiểm quyền rồi mới lấy tệp từ Drive về.
- Ai đăng nhập được vào tài khoản Google đó thì xem được mọi bài. Giữ mật khẩu cẩn thận và bật xác minh hai bước.

## Ảnh bài làm ngoài hộp nộp bài (SQL 55)
Học sinh gửi bài như cũ. Mọi việc sau đó máy chủ tự làm, **thầy/cô và quản trị không phải bấm gì**:

| Lúc nào | Tệp nằm ở đâu |
|---|---|
| Em vừa gửi | Kho Supabase, thầy/cô xem được ngay |
| Vài giây sau khi em nộp (chưa chạy SQL 57: trong 5 phút) | Cả Supabase và Google Drive |
| Từ 22 giờ ngày cuối tháng, khi máy chủ đã kiểm lại tệp trên Drive | Chỉ còn ở Google Drive |
| Kho Supabase đầy 90% trước cuối tháng | Bản nào đã có trên Drive thì xoá ngay ở Supabase, cũng kiểm lại trước |

- Ảnh nộp sau 22 giờ ngày cuối tháng được giữ tới cuối tháng sau. Hôm đó máy chủ hay Drive hỏng thì các hôm sau xoá tiếp.
- Ảnh **chưa** lên được Drive thì không bao giờ bị xoá ở Supabase, dù kho đầy.
- Mức đầy tính cho cả kho tệp của dự án Supabase này (ảnh bài làm, ảnh thảo luận, gói HTML5…), 5 phút xem một lần. Gói Free có 1 GB.
  Đổi gói thì báo cho máy chủ biết: `update v2.drive_link set room_gb = 100;` trong SQL Editor. Dự án Supabase khác trong cùng tổ chức cũng dùng chung hạn mức nhưng app không thấy.

| Được chuyển | Thư mục trên Drive |
|---|---|
| Ảnh câu tự luận trong gói câu hỏi, đọc hiểu | *Câu tự luận - tên bài giao* |
| Ảnh Bài viết | *Bài viết - tên bài* |
| Ảnh, PDF phần tự luận của đề kiểm tra | *Đề kiểm tra - tên đề* |
| Bài vẽ, ghi âm, ảnh trong bài giảng | *Bài giảng - tên bài* |
| Ghi âm đọc to | *Đọc to - tên bài đọc* |

- **Không chuyển**: ảnh trong Thảo luận, tranh và giọng mẫu của thầy/cô, ảnh của câu hỏi và bài giảng.
- Ai xem được ảnh lúc còn ở Supabase thì vẫn đúng người đó xem được khi ảnh ở Drive. AI chấm bài cũng đọc được ảnh ở Drive.
- Drive hỏng, đầy hoặc bị ngắt: bài em vừa nộp vẫn an toàn trên Supabase, tự chuyển tiếp khi Drive dùng lại được.
- Trường chưa nối Google Drive: tệp nằm yên trên Supabase như trước. Nối xong thì cả tệp cũ cũng được chuyển.
- Em nộp lại, thầy/cô xoá ảnh hoặc xoá bài: hai ngày sau tệp trên Drive vào thùng rác Drive. Bài còn trong thùng rác quản trị thì tệp được giữ.
- **Quản trị → Lưu trữ → Google Drive** cho biết đã chuyển bao nhiêu tệp, bao nhiêu tệp đang chuyển, bao nhiêu tệp còn giữ ở Supabase và ngày xoá, kho Supabase đã dùng bao nhiêu. Chỉ để xem. Tệp nào hỏng thì máy chủ tự thử lại, sau sáu lần thì mỗi ngày thử lại một lần.

**Bật phần này:** đã nối Google Drive và đã có thông báo trên điện thoại (hàm `push`, SQL 23) thì làm theo đúng thứ tự
1. Đưa bản app mới lên Vercel (học sinh và giáo viên).
2. Chạy **SQL 55** `supabase/migrations/20270102000001_v2_anh_len_drive.sql`.
3. Triển khai ba hàm `kho-anh` (kèm `--no-verify-jwt`), `nop-bai`, `ai-grade`, hoặc chạy `trien-khai-ham.bat`.
4. Chạy **SQL 57** `supabase/migrations/20270104000001_v2_anh_len_drive_ngay.sql` để ảnh đi ngay lúc em nộp, không đợi lịch 5 phút.
5. Chạy **SQL 58** `supabase/migrations/20270105000001_v2_don_anh_cuoi_thang.sql` để ảnh ở lại Supabase tới cuối tháng. Chưa chạy thì bản ở Supabase bị xoá sau một ngày.

## Cài một lần (quản trị)
Dùng chung **một ứng dụng Google** với Google Tasks và Google Classroom.

1. Supabase → **SQL Editor** → dán `supabase/migrations/20261226000002_v2_nop_bai.sql` (**SQL 46**) → **Run**. Chạy lại được. Cần SQL 1–45.
2. Triển khai hàm máy chủ: `npx supabase@latest functions deploy nop-bai --project-ref <ref> --use-api`.
3. Đưa bản app mới lên Vercel (học sinh và giáo viên). Tên em ở danh sách và thông báo bài mới cần thêm **SQL 54** `supabase/migrations/20270101000001_v2_bao_bai_moi_rut_bai.sql`.
4. Tạo ứng dụng ở Google, điền mã ở Vercel và Supabase, rồi nối: làm theo **[Nối Google Drive, từng bước](huong-dan/google-drive.md)**.
   Tóm tắt: ứng dụng kiểu *Personal* do chính tài khoản làm kho tạo ra; bật **Google Drive API**; `VITE_GOOGLE_CLIENT_ID` ở Vercel (app giáo viên) rồi **Redeploy**;
   `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` ở Supabase.

Mỗi trường nối **một** tài khoản. Nối nhầm thì ngắt rồi nối lại. Đã có bài nộp mà đổi sang tài khoản khác thì app không mở được bài cũ; app hỏi lại trước khi đổi.

Chưa làm đủ các bước trên thì app vẫn chạy như cũ: thầy/cô thấy lời nhắc trong trang Hộp nộp bài, học sinh không thấy ô Nộp bài.

## Xin phép phụ huynh
Bài nộp có thể có hình, giọng nói và tên của trẻ. Nên báo và xin phép phụ huynh trước khi dùng. Mẫu:

> Lớp … dùng ứng dụng OPEN-EDU để con làm bài và nộp bài bằng ảnh, PDF hoặc ghi âm. Bài của con lưu ở tài khoản Google Drive do nhà trường quản lí, không công khai.
> Chỉ con, thầy cô dạy lớp và quản trị trường xem được. Bài được xoá khi gia đình yêu cầu hoặc khi hết thời gian lưu của nhà trường.
> Phụ huynh đồng ý ☐ / không đồng ý ☐ cho con nộp bài theo cách này.

Em nào gia đình không đồng ý thì tắt **Nộp bài** cho riêng em đó ở **Phân quyền** và nhận bài trên giấy.
Ảnh trong câu tự luận, Bài viết, đề kiểm tra và ghi âm không có nút tắt riêng từng em: dặn em đó gõ chữ, hoặc làm trên giấy.

## Gặp sự cố
| Thấy | Làm |
|---|---|
| *Trường chưa nối kho lưu bài* | Quản trị nối Google Drive (bước 4) |
| *Google không còn cho OPEN-EDU dùng kho Drive này* | Quyền bị gỡ ở trang Google, kho bỏ không 6 tháng, hoặc ứng dụng kiểu *External* còn ở *Testing* quá 7 ngày. Nối lại đúng tài khoản cũ |
| *Google Cloud chưa bật Google Drive API* | Làm [phần B](huong-dan/google-drive.md#phần-b-bật-google-drive-api), đợi vài phút rồi thử lại |
| *Máy chủ chưa có mã ứng dụng Google* | Thiếu secret, làm [phần D](huong-dan/google-drive.md#phần-d-điền-hai-mã-ở-supabase) |
| *Máy chủ nhận bài chưa được bật* | Chưa triển khai hàm `nop-bai` (bước 2) |
| Drive đầy | Mua thêm dung lượng hoặc xoá bớt bài cũ trong app, rồi dọn thùng rác của Drive |
| *N tệp bài làm thử nhiều lần chưa chuyển được* | Tệp vẫn còn trên máy chủ, vẫn xem được, mỗi ngày tự thử lại. Vài ngày chưa hết thì gửi câu báo lỗi trong ngoặc cho người phụ trách kĩ thuật |
| Số tệp đang chuyển không giảm sau 15 phút | Chưa triển khai hàm `kho-anh`, hoặc triển khai thiếu `--no-verify-jwt` |
| Ảnh bài cũ không hiện | Tệp bị xoá tay trong Drive, hoặc Drive đang bị ngắt. Lấy lại từ thùng rác Drive, hoặc nối lại đúng tài khoản |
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
- **Ảnh bài làm (SQL 55).** Sổ `v2.work_files`, mỗi tệp một dòng: `cho` → `da-chep` → `xong`. Trigger ở `submissions`, `exam_attempts`, `qpack_attempts`, `lesson_works`, `fluency_reads`
  ghi sổ khi bài đã nộp; ghi sổ lỗi thì em vẫn nộp được. Có tệp mới vào sổ thì trigger `work_files_go` (SQL 57) gọi `v2_private.drive_kick()` ngay, mỗi lần nộp một lần gọi, đang có lượt chép thì không gọi chồng;
  pg_cron 5 phút một lần gọi lại để nhặt tệp sót. `drive_kick` thấy có việc mới gọi hàm `kho-anh` (địa chỉ và khoá lấy từ `push_config`).
  Bản ở Supabase tới lượt xoá khi `copied_at` trước `v2_private.work_clear_mark()` (SQL 58): 22 giờ ngày cuối tháng gần nhất, hoặc `drive_link.clear_mark` nếu muộn hơn. Lịch 5 phút gọi `drive_tick()`, thấy kho đầy 90% thì dời `clear_mark` tới bây giờ.
  Hàm nhận từng mẻ bằng `work_files_take`, chép bằng `gdrive/carry.ts`, dọn bằng `work_files_sweep`. Trước khi xoá bản ở Supabase, hàm hỏi lại Drive: có tệp, đúng cỡ, không nằm trong thùng rác.
- Xem ảnh đã chuyển: app gọi `fileUrls()` (`packages/data/src/workFiles.ts`), kí ở Supabase trước, tệp nào không còn thì xin `kho-anh`. Quyền do `v2.work_files_open` xét bằng tài khoản người xem;
  địa chỉ trả về có chữ kí, dùng được 2–4 giờ (`gdrive/links.ts`). Mỗi lần xem ảnh ở Drive có tính vào băng thông Supabase; trình duyệt nhớ ảnh 2 giờ.
- `CORS_ORIGINS` của Supabase phải có địa chỉ app học sinh và app giáo viên, như các hàm khác.
- Giờ mở, giờ đóng tính theo giờ máy chủ, đồng hồ máy của em hay của thầy/cô chạy sai không ảnh hưởng.
- Quyền: chức năng `nop-bai` trong Phân quyền, cho học sinh và giáo viên (`docs/PHAN_QUYEN.md`).
- Mã nguồn: `packages/contracts/src/nopbai.ts`, `packages/data/src/nopbai/`, `packages/data/src/gdrive/` (chép sang hàm bằng `tools/sync-scoring.mjs`),
  `supabase/functions/nop-bai/`, `supabase/functions/kho-anh/`, `supabase/functions/_shared/drive-link.ts`, `work-files.ts`, `apps/teacher/src/pages/nopbai/`, `apps/teacher/src/pages/admin/Drive.tsx`, `apps/learner/src/pages/nopbai/`.
- Kiểm thử: `supabase/tests/database/nop_bai.test.sql`, `anh_len_drive.test.sql`, `packages/data/src/__tests__/nopbai.test.ts`, `nopbaiSupabase.test.ts`, `workFiles.test.ts`, `e2e/nop-bai.spec.ts`.

⚠ **Chưa thử với tài khoản Google thật.** Phần gọi Google được kiểm bằng phản hồi giả, theo tài liệu của Google tháng 12/2026. Tài liệu của Google không nói rõ
trình duyệt có được gửi thẳng tệp tới địa chỉ của Drive hay không, nên app có sẵn đường gửi hộ qua máy chủ; nút **Gửi thử một tệp** cho biết đang đi đường nào.

## Chưa làm
- Chấm bài, nhận xét ngay trên bài nộp; nối sang Việc hôm nay, Trang học, Thảo luận, Thi đua, TT27, trang phụ huynh.
- Nhắc em chưa nộp, dọn bài của năm học cũ hàng loạt, báo quản trị khi Drive sắp đầy.
