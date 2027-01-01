# Sơ đồ app và chỗ sửa

Dành cho người mới tiếp nhận, quản trị trường và người viết mã: app có những trang nào, trang nào nối với trang nào, **muốn sửa một thứ thì vào đâu**.

Bản tra cứu bấm được, có ô tìm: tải [so-do-app.html](so-do-app.html) về rồi mở bằng trình duyệt.

> Tệp này do `node tools/so-do/tao.mjs` tạo ra. Đừng sửa tay: sửa `tools/so-do/du-lieu.mjs` rồi chạy lại lệnh đó.

**Mục lục:** [1. Toàn cảnh](#1-toàn-cảnh) · [2. Muốn sửa gì, vào đâu](#2-muốn-sửa-gì-vào-đâu) · [3. Thầy/cô làm, học sinh thấy](#3-thầycô-làm-học-sinh-thấy) · [4. Sơ đồ trang](#4-sơ-đồ-trang) · [5. Từng tính năng nằm ở đâu trong mã](#5-từng-tính-năng-nằm-ở-đâu-trong-mã) · [6. Sửa mã nguồn cho an toàn](#6-sửa-mã-nguồn-cho-an-toàn)

## 1. Toàn cảnh

```mermaid
flowchart LR
  subgraph NG["Người dùng"]
    HS["Học sinh, phụ huynh"]
    GV["Giáo viên, quản trị"]
    TV["Màn hình lớp"]
  end
  subgraph AP["Ba app trên Vercel"]
    L["Góc học tập<br/>apps/learner · 46 trang"]
    T["Bàn làm việc giáo viên<br/>apps/teacher · 77 trang"]
    P["Màn hình lớp<br/>apps/present · 2 trang"]
  end
  subgraph CH["Mã dùng chung (packages)"]
    UI["ui: màu, nút, linh vật"]
    AE["activity-engine: dạng câu hỏi"]
    LP["lesson-player: phát bài giảng"]
    DA["data: đọc, ghi dữ liệu"]
    CO["contracts: khuôn dữ liệu"]
  end
  subgraph SB["Supabase"]
    DB[("Cơ sở dữ liệu, quyền, hàm SQL")]
    FN["Hàm máy chủ"]
  end
  NGOAI["AI, Google Drive, Google Tasks, ứng dụng LTI"]
  HS --> L
  GV --> T
  TV --> P
  L & T & P --> UI & LP & DA
  LP --> AE
  DA --> CO
  DA --> DB & FN
  FN --> DB
  FN --> NGOAI
```

| Phần | Để làm gì |
|---|---|
| [apps/teacher](../apps/teacher) | Bàn làm việc giáo viên, trang quản trị |
| [apps/learner](../apps/learner) | Góc học tập của học sinh, phụ huynh |
| [apps/present](../apps/present) | Màn hình lớp (TV) |
| [packages/contracts](../packages/contracts) | Khuôn dữ liệu, danh mục gốc (môn, kĩ năng, linh vật, quyền) |
| [packages/ui](../packages/ui) | Màu, phông chữ, nút, biểu tượng, linh vật, âm thanh |
| [packages/activity-engine](../packages/activity-engine) | Các dạng câu hỏi: làm, soạn, chấm |
| [packages/lesson-player](../packages/lesson-player) | Phát bài giảng, trò chơi, gói HTML5 |
| [packages/data](../packages/data) | Đọc, ghi dữ liệu; nhập xuất tệp; dữ liệu mẫu của bản demo |
| [supabase/migrations](../supabase/migrations) | Cơ sở dữ liệu: bảng, quyền, hàm (SQL) |
| [supabase/functions](../supabase/functions) | Hàm máy chủ: chấm điểm, AI, tài khoản, Drive, thông báo |
| [e2e](../e2e) | Bài kiểm tra bấm thử như người dùng |
| [docs](../docs) | Tài liệu từng tính năng, hướng dẫn sử dụng |

## 2. Muốn sửa gì, vào đâu

Bốn mức, thử từ trên xuống. Phần lớn việc hằng ngày không cần đụng tới mã nguồn.

| Dấu | Nghĩa |
|---|---|
| **Quản trị** | Quản trị sửa trên app. Đăng nhập tài khoản quản trị, đổi xong là có, phần lớn hoàn tác được. Không cần biết lập trình. |
| **Thầy/cô** | Thầy/cô tự sửa trên app. Mỗi thầy/cô sửa cho lớp mình hoặc nội dung mình soạn. |
| **Mã nguồn** | Sửa trong mã nguồn. Cần người biết lập trình: sửa tệp, chạy kiểm tra, đẩy lên GitHub. |
| **Máy chủ** | Sửa ở dịch vụ ngoài. Vào Supabase, Vercel hoặc Google. Dành cho người quản lí kĩ thuật. |

### Chữ, màu, thực đơn

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Tên ứng dụng, logo, màu, lời ở trang đăng nhập | **Quản trị** | Giao diện → Tên, logo, màu (`/quan-tri/giao-dien`) |
| Một câu chữ bất kì đang thấy trên màn hình | **Quản trị** | Giao diện → Sửa chữ (`/quan-tri/giao-dien`) |
| Dòng tin đầu trang (nghỉ học, họp phụ huynh…) | **Quản trị** | Giao diện → Bảng tin (`/quan-tri/giao-dien`) |
| Thanh bên của giáo viên: tên, thứ tự, ẩn, thêm liên kết | **Quản trị** | Giao diện → Thực đơn giáo viên (`/quan-tri/giao-dien`) |
| Nút dưới cùng và các ô ở trang Nhà của học sinh | **Quản trị** | Giao diện → Trang nhà học sinh (`/quan-tri/giao-dien`) |
| Mục ghim ở đầu thanh bên của riêng mình | **Thầy/cô** | Thanh bên → nút ghim ở từng mục (`/`) |
| Thêm hẳn một mục, một trang mới vào thanh bên | **Mã nguồn** | [apps/teacher/src/lib/nav.ts](../apps/teacher/src/lib/nav.ts), [apps/teacher/src/App.tsx](../apps/teacher/src/App.tsx), [tools/so-do/du-lieu.mjs](../tools/so-do/du-lieu.mjs)<br/>Thêm vào thực đơn, thêm đường dẫn, rồi ghi tên trang vào sơ đồ này. |
| Bảng màu, cỡ chữ, bo góc của cả hai app | **Mã nguồn** | [packages/ui/src/tokens.css](../packages/ui/src/tokens.css), [apps/teacher/src/styles/app.css](../apps/teacher/src/styles/app.css), [apps/learner/src/styles/app.css](../apps/learner/src/styles/app.css) |
| Kiểu dáng của một trang cụ thể | **Mã nguồn** | [apps/teacher/src/styles](../apps/teacher/src/styles), [apps/learner/src/styles](../apps/learner/src/styles)<br/>Mỗi nhóm trang có một tệp .css riêng; một số trang để .css cạnh tệp trang. |
| Biểu tượng trong app | **Mã nguồn** | [packages/ui/src/components/Icon.tsx](../packages/ui/src/components/Icon.tsx) |
| Tên và hình app khi cài lên điện thoại | **Mã nguồn** | [apps/learner/vite.config.ts](../apps/learner/vite.config.ts), [apps/teacher/vite.config.ts](../apps/teacher/vite.config.ts), [tools/gen-app-icons.mjs](../tools/gen-app-icons.mjs)<br/>Máy đã cài phải gỡ ra cài lại mới thấy tên mới. |

### Nội dung dạy học

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Bài giảng, câu hỏi, gói, bài đọc, đề của mình | **Thầy/cô** | Mở đúng trang soạn: Bài giảng, Ngân hàng câu hỏi, Đọc hiểu, Ôn thi, Đề kiểm tra (`/bai-giang`) |
| Máy đọc sai đề, ma trận, công thức toán trong tệp tải lên | **Mã nguồn** | [packages/data/src/import/mathText.ts](../packages/data/src/import/mathText.ts), [packages/data/src/exam/examFile.ts](../packages/data/src/exam/examFile.ts), [packages/data/src/exam/matrixFile.ts](../packages/data/src/exam/matrixFile.ts)<br/>Đọc docs/DE_TU_TEP.md trước. Thêm một bài thử có đúng kiểu viết bị đọc sai rồi mới sửa. |
| Bài của thầy/cô khác, xoá, khôi phục | **Quản trị** | Nội dung toàn trường; xoá nhầm thì vào Nhật ký, thùng rác (`/quan-tri/noi-dung`) |
| Tên kĩ năng, mạch kiến thức, thêm kĩ năng | **Thầy/cô** | Danh mục kĩ năng (`/ki-nang`) |
| Thêm môn, đổi tên hoặc ẩn môn | **Quản trị** | Cài đặt trường → Môn học của trường (`/quan-tri/cai-dat`) |
| Chuyển câu hỏi sang kĩ năng, học kì, lớp khác | **Thầy/cô** | Ngân hàng câu hỏi → đánh dấu các câu → Chuyển (`/ngan-hang`) |
| Tệp mẫu Word, Excel để nhập câu hỏi | **Mã nguồn** | [packages/data/src/import/wordTemplate.ts](../packages/data/src/import/wordTemplate.ts), [packages/data/src/import/template.ts](../packages/data/src/import/template.ts) |
| Thêm một dạng câu hỏi mới | **Mã nguồn** | [packages/activity-engine/src/types](../packages/activity-engine/src/types), [packages/activity-engine/src/registry.ts](../packages/activity-engine/src/registry.ts), [packages/activity-engine/src/scoring.ts](../packages/activity-engine/src/scoring.ts), [packages/contracts/src/items.ts](../packages/contracts/src/items.ts)<br/>Sửa cách chấm thì chạy tools/sync-scoring.mjs và triển khai lại hàm grade. |
| Trò chơi trong bài giảng và trên TV | **Mã nguồn** | [packages/lesson-player/src/games.tsx](../packages/lesson-player/src/games.tsx), [packages/lesson-player/src/games.css](../packages/lesson-player/src/games.css), [apps/present/src/GameStage.tsx](../apps/present/src/GameStage.tsx) |

### Người dùng, lớp, quyền

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Thêm, sửa, khoá tài khoản; cấp lại mật khẩu; đổi vai trò | **Quản trị** | Tài khoản (`/quan-tri/tai-khoan`) |
| Nhập danh sách học sinh, giáo viên từ Excel | **Quản trị** | Tài khoản → Nhập từ Excel (có tệp mẫu) (`/quan-tri/tai-khoan`) |
| Thêm học sinh, sửa tên, xoá em khỏi lớp mình | **Thầy/cô** | Lớp học (`/lop`) |
| Tạo lớp, đổi chủ nhiệm, thêm thầy/cô cùng dạy | **Quản trị** | Quản lí lớp (`/quan-tri/lop`) |
| Duyệt người mới đăng kí | **Quản trị** | Duyệt tài khoản (`/quan-tri/duyet-tai-khoan`) |
| Cho hoặc không cho dùng một chức năng, một ứng dụng | **Quản trị** | Phân quyền (chủ nhiệm đặt được cho lớp mình) (`/phan-quyen`) |
| Thêm một mục mới vào danh sách phân quyền | **Mã nguồn** | [packages/contracts/src/access.ts](../packages/contracts/src/access.ts), [apps/teacher/src/lib/nav.ts](../apps/teacher/src/lib/nav.ts), [apps/learner/src/lib/access.ts](../apps/learner/src/lib/access.ts) |
| Ai được đọc, ghi dữ liệu nào | **Mã nguồn** | [supabase/migrations](../supabase/migrations)<br/>Quyền đặt trong SQL. Viết tệp SQL mới kèm bài kiểm tra trong supabase/tests, không sửa tệp cũ đã chạy. |

### Quy tắc, điểm, phần thưởng

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Ngày bắt đầu học kì, năm học, tên trường | **Quản trị** | Cài đặt trường → Trường, năm học (`/quan-tri/cai-dat`) |
| Số lượt AI mỗi người mỗi ngày | **Quản trị** | Cài đặt trường → Hạn mức AI mỗi ngày (`/quan-tri/cai-dat`) |
| Hành vi thi đua của cả trường | **Quản trị** | Mẫu dùng chung → Hành vi thi đua (`/quan-tri/mau`) |
| Hành vi thi đua của riêng lớp mình | **Thầy/cô** | Thi đua → Sửa danh sách hành vi (`/thi-dua`) |
| Số hoa đổi món đồ, mốc huy hiệu, đồ cao cấp | **Quản trị** | Tủ đồ, huy hiệu (`/quan-tri/danh-muc`) |
| Tiêu chí, thang điểm chấm bài viết | **Thầy/cô** | Tiêu chí chấm (`/rubric`) |
| Giờ chơi, câu hỏi dùng trong Đấu trường của lớp | **Thầy/cô** | Đấu trường → Cài đặt (`/dau-truong`) |
| Cách chấm từng dạng câu | **Mã nguồn** | [packages/activity-engine/src/scoring.ts](../packages/activity-engine/src/scoring.ts), [packages/data/src/qpack/scoring.ts](../packages/data/src/qpack/scoring.ts), [packages/data/src/onthi/scoring.ts](../packages/data/src/onthi/scoring.ts), [packages/data/src/exam/scoring.ts](../packages/data/src/exam/scoring.ts)<br/>Chạy tools/sync-scoring.mjs rồi triển khai lại hàm grade, nếu không máy chủ vẫn chấm theo cách cũ. |
| Cách chấm chính tả câu gõ chữ | **Thầy/cô** | Kết quả → Sửa bài luyện → Chấm chính tả; gói câu hỏi chọn lúc giao (`/on-thi`)<br/>Luật so chữ nằm ở packages/activity-engine/src/shared/spelling.ts; sửa thì chạy tools/sync-scoring.mjs và triển khai lại hàm grade. |
| Thế nào là một lần rời bài (chế độ phòng thi) | **Mã nguồn** | [packages/data/src/guard/watch.ts](../packages/data/src/guard/watch.ts), [packages/contracts/src/guard.ts](../packages/contracts/src/guard.ts) |
| Mức thành thạo kĩ năng (vững, đang học, chưa) | **Mã nguồn** | [packages/data/src/mastery/constants.ts](../packages/data/src/mastery/constants.ts), [packages/data/src/mastery/compute.ts](../packages/data/src/mastery/compute.ts)<br/>Chạy tools/sync-scoring.mjs rồi triển khai lại hàm grade. |
| Số sao, bông hoa nhận được khi học | **Mã nguồn** | [SQL rpc.sql](../supabase/migrations/20261106000003_v2_rpc.sql), [packages/data/src/rewards.ts](../packages/data/src/rewards.ts)<br/>Sao tính trong các hàm SQL (ví dụ complete_lesson). Viết tệp SQL mới thay hàm đó, đừng sửa tệp cũ. |
| Linh vật, trang phục, huy hiệu mới | **Mã nguồn** | [packages/contracts/src/mascots.ts](../packages/contracts/src/mascots.ts), [packages/ui/src/mascots/species.tsx](../packages/ui/src/mascots/species.tsx), [packages/ui/src/outfits](../packages/ui/src/outfits), [packages/ui/src/badges/BadgeArt.tsx](../packages/ui/src/badges/BadgeArt.tsx)<br/>Hình vẽ nằm trong mã. Linh vật mới còn cần một tệp SQL. |

### Phụ huynh, tin nhắn, nhận xét

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Mẫu tin gửi phụ huynh của trường | **Quản trị** | Mẫu dùng chung → Mẫu tin phụ huynh (`/quan-tri/mau`) |
| Câu nhận xét khi chấm bài | **Quản trị** | Mẫu dùng chung → Câu nhận xét (thầy/cô vẫn sửa riêng được) (`/quan-tri/mau`) |
| Ngân hàng nhận xét TT27 | **Thầy/cô** | Nhận xét TT27 → Ngân hàng nhận xét (`/tt27`) |
| Phụ huynh được thấy những gì | **Thầy/cô** | Phụ huynh → Phụ huynh thấy gì (`/phu-huynh`) |
| Loại thông báo, giờ gửi, câu chữ thông báo tự động | **Mã nguồn** | [SQL parent_hub_notify.sql](../supabase/migrations/20261127000001_v2_parent_hub_notify.sql), [packages/data/src/notify](../packages/data/src/notify), [packages/data/src/webpush/message.ts](../packages/data/src/webpush/message.ts) |

### Trợ giúp AI

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Lời dặn AI khi soạn câu hỏi, giải nghĩa, đọc | **Mã nguồn** | [supabase/functions/ai-gateway/index.ts](../supabase/functions/ai-gateway/index.ts), [supabase/functions/ai-gateway/extract.ts](../supabase/functions/ai-gateway/extract.ts)<br/>Triển khai lại hàm ai-gateway. |
| Lời dặn AI khi chấm bài viết | **Mã nguồn** | [packages/data/src/assess/prompt.ts](../packages/data/src/assess/prompt.ts)<br/>Chạy tools/sync-scoring.mjs, triển khai lại hàm ai-grade. |
| Gợi ý khi học sinh làm sai | **Mã nguồn** | [packages/data/src/hint/hint.ts](../packages/data/src/hint/hint.ts), [supabase/functions/ai-gateway/hint.ts](../supabase/functions/ai-gateway/hint.ts)<br/>Chạy tools/sync-scoring.mjs, triển khai lại hàm ai-gateway. |
| Đổi loại AI, khoá AI | **Máy chủ** | Supabase → Edge Functions → Secrets: OPENROUTER_MODEL, GEMINI_MODEL và khoá đi kèm |

### Tệp, xuất nhập, in

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Loại tệp, cỡ tệp học sinh được nộp | **Mã nguồn** | [packages/contracts/src/nopbai.ts](../packages/contracts/src/nopbai.ts), [supabase/functions/nop-bai/index.ts](../supabase/functions/nop-bai/index.ts)<br/>Hiện nay: ảnh 8 MB, PDF và âm thanh 25 MB, mỗi lần 10 tệp. |
| Cột trong tệp Excel xuất ra, tệp VnEdu | **Mã nguồn** | [packages/data/src/export](../packages/data/src/export), [packages/data/src/import/template.ts](../packages/data/src/import/template.ts) |
| Mẫu in: đề kiểm tra, bài đọc, phiếu tài khoản, giấy khen | **Mã nguồn** | [apps/teacher/src/pages/exam/PrintSheets.tsx](../apps/teacher/src/pages/exam/PrintSheets.tsx), [apps/teacher/src/pages/dochieu/PassagePrint.tsx](../apps/teacher/src/pages/dochieu/PassagePrint.tsx), [apps/teacher/src/pages/admin/Slips.tsx](../apps/teacher/src/pages/admin/Slips.tsx), [apps/teacher/src/pages/arena/Certificates.tsx](../apps/teacher/src/pages/arena/Certificates.tsx) |
| Nơi cất bài nộp (Google Drive) | **Quản trị** | Lưu trữ → Google Drive chứa bài của học sinh (`/quan-tri/luu-tru`) |
| Tải bản sao lưu | **Quản trị** | Lưu trữ → Tải bản sao lưu (`/quan-tri/luu-tru`) |

### Kết nối, máy chủ, đưa lên web

| Muốn sửa | Ai sửa | Vào đâu |
|---|---|---|
| Thêm ứng dụng ngoài cho cả trường | **Quản trị** | Ứng dụng kết nối (`/quan-tri/ung-dung`) |
| Thêm ứng dụng ngoài cho lớp mình | **Thầy/cô** | Ứng dụng của tôi (`/ung-dung-cua-toi`) |
| Trang web nào được nhúng, được tải | **Thầy/cô** | Trang học → Trang được phép nhúng (`/trang-hoc`) |
| Quy tắc chặn của trình duyệt (CSP) | **Mã nguồn** | [tools/make-headers.mjs](../tools/make-headers.mjs) |
| Thêm cột, bảng, đổi hàm trong cơ sở dữ liệu | **Mã nguồn** | [supabase/migrations](../supabase/migrations), [supabase/tests/database](../supabase/tests/database)<br/>Mỗi lần đổi là một tệp SQL mới; quản trị dán vào Supabase → SQL Editor → Run. |
| Địa chỉ web, biến môi trường | **Máy chủ** | Vercel → dự án → Settings → Domains, Environment Variables; đổi xong bấm Redeploy |
| Xoá hẳn một tài khoản, sửa thẳng dữ liệu | **Máy chủ** | Supabase → Authentication, Table Editor. Tải bản sao lưu trước khi làm. |

## 3. Thầy/cô làm, học sinh thấy

Mũi tên đi từ chỗ làm tới chỗ hiện ra. Sửa một đầu thì xem luôn đầu kia. Xanh dương: app giáo viên. Cam: app học sinh, phụ huynh. Xám: TV.

### Giao bài, làm bài, chấm bài

```mermaid
flowchart LR
  t10["Giao bài mới"]:::gv
  t86["Nhà (Hôm nay)"]:::hs
  t88["Học một bài"]:::hs
  t104["Gói câu hỏi được giao"]:::hs
  t24["Ôn thi"]:::gv
  t103["Ôn thi được giao"]:::hs
  t46["Đề kiểm tra"]:::gv
  t101["Làm bài kiểm tra"]:::hs
  t35["Bài viết"]:::gv
  t100["Bài viết"]:::hs
  t37["Chấm bài"]:::gv
  t53["Kết quả đề"]:::gv
  t47["Thống kê bài kiểm tra"]:::gv
  t19["Hồ sơ một học sinh"]:::gv
  t105["Làm gói câu hỏi"]:::hs
  t12["Kết quả một gói câu hỏi đã giao"]:::gv
  t108["Phòng ôn thi"]:::hs
  t25["Theo dõi bài ôn thi đã giao"]:::gv
  t11["Kết quả một bài giảng đã giao"]:::gv
  t9["Giao bài & kết quả"]:::gv
  t17["Bản đồ kiến thức của lớp"]:::gv
  t99["Ôn lại chỗ hổng"]:::hs
  t10 -- "bài hiện ở Nhà" --> t86
  t10 -- "giao bài giảng" --> t88
  t10 -- "giao gói, bài đọc" --> t104
  t24 -- "giao vòng ôn" --> t103
  t46 -- "mở đề cho lớp" --> t101
  t35 -- "giao đề viết" --> t100
  t100 -- "em nộp bài" --> t37
  t101 -- "em nộp bài" --> t53
  t101 -- "điểm qua các đợt" --> t47
  t101 -- "phân tích, hướng hỗ trợ" --> t19
  t105 -- "em làm xong" --> t12
  t108 -- "em làm xong" --> t25
  t88 -- "em học xong" --> t11
  t105 -- "điểm, đã nộp" --> t9
  t17 -- "gửi bài ôn" --> t99
  classDef gv fill:#e2efff,stroke:#2d7ff9,color:#15294a
  classDef hs fill:#fff1e0,stroke:#e0701a,color:#3a1c00
  classDef tv fill:#e9ecf2,stroke:#52627f,color:#15294a
```

### Cùng lớp: trực tiếp, nộp bài, thảo luận, thi đấu

```mermaid
flowchart LR
  t29["Hộp nộp bài"]:::gv
  t114["Nộp bài"]:::hs
  t115["Nộp vào một hộp"]:::hs
  t30["Một hộp nộp bài"]:::gv
  t34["Điều khiển lớp trực tiếp"]:::gv
  t123["Màn hình lớp trực tiếp"]:::tv
  t112["Phòng học trực tiếp"]:::hs
  t111["Vào lớp trực tiếp"]:::hs
  t27["Thảo luận"]:::gv
  t116["Thảo luận"]:::hs
  t62["Trang học"]:::gv
  t113["Ứng dụng học"]:::hs
  t21["Đấu trường"]:::gv
  t90["Chơi"]:::hs
  t91["Leo tháp"]:::hs
  t19["Hồ sơ một học sinh"]:::gv
  t43["Vườn lớp & huy hiệu"]:::gv
  t124["Vườn lớp trên TV"]:::tv
  t98["Vườn lớp"]:::hs
  t97["Linh vật và tủ đồ"]:::hs
  t44["Thống kê bông hoa"]:::gv
  t29 -- "mở hộp" --> t114
  t115 -- "em gửi tệp" --> t30
  t34 -- "chiếu câu hỏi" --> t123
  t34 -- "câu hỏi về máy em" --> t112
  t123 -- "mã 6 số" --> t111
  t112 -- "câu trả lời" --> t34
  t27 -- "mở phòng" --> t116
  t62 -- "trang của lớp" --> t113
  t21 -- "mở giải, đặt giờ chơi" --> t90
  t91 -- "lượt leo, trận đấu (tab Thống kê)" --> t21
  t21 -- "thống kê từng em" --> t19
  t43 -- "chiếu vườn" --> t124
  t43 -- "mục tiêu, huy hiệu" --> t98
  t97 -- "hoa đã nhận, đã đổi" --> t44
  classDef gv fill:#e2efff,stroke:#2d7ff9,color:#15294a
  classDef hs fill:#fff1e0,stroke:#e0701a,color:#3a1c00
  classDef tv fill:#e9ecf2,stroke:#52627f,color:#15294a
```

### Phụ huynh, tài khoản, quản trị

```mermaid
flowchart LR
  t57["Phụ huynh"]:::gv
  t120["Xem việc học của con"]:::hs
  t122["Nhắn tin thầy/cô"]:::hs
  t45["Điểm danh"]:::gv
  t42["Thi đua"]:::gv
  t41["Nhận xét TT27"]:::gv
  t56["Phân quyền"]:::gv
  t86["Nhà (Hôm nay)"]:::hs
  t67["Giao diện"]:::gv
  t68["Tủ đồ, huy hiệu"]:::gv
  t97["Linh vật và tủ đồ"]:::hs
  t79["Đăng kí"]:::hs
  t73["Duyệt tài khoản"]:::gv
  t77["Đăng nhập"]:::hs
  t3["Tổng quan"]:::gv
  t57 -- "thông báo, tin nhắn" --> t120
  t122 -- "phụ huynh trả lời" --> t57
  t45 -- "báo vắng" --> t120
  t42 -- "lời khen, nề nếp" --> t120
  t41 -- "kết quả TT27" --> t120
  t56 -- "ẩn, hiện chức năng" --> t86
  t67 -- "tên, màu, thực đơn, tin" --> t86
  t68 -- "giá đồ, mốc huy hiệu" --> t97
  t79 -- "người mới chờ duyệt" --> t73
  t77 -- "thầy/cô tự chuyển sang" --> t3
  classDef gv fill:#e2efff,stroke:#2d7ff9,color:#15294a
  classDef hs fill:#fff1e0,stroke:#e0701a,color:#3a1c00
  classDef tv fill:#e9ecf2,stroke:#52627f,color:#15294a
```

## 4. Sơ đồ trang

Nét liền: trang con. Nét đứt: nút hoặc liên kết mở sang trang khác. Ô viền đứt: trang thuộc nhóm khác.
Cột *Địa chỉ* là phần sau tên miền của app; `:id` là mã của từng bài, từng lớp.

### Bàn làm việc giáo viên

Giáo viên, quản trị. Mã ở [apps/teacher](../apps/teacher).

#### Giáo viên: Của tôi

```mermaid
flowchart LR
  t3["Tổng quan"]
  t58["Cài đặt thông báo"]
  t59["Cài đặt cá nhân"]
  t61["Đổi mật khẩu"]
  t59 --> t58
  t59 --> t61
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Tổng quan** | `/` | Việc hôm nay, số liệu của lớp | [Dashboard.tsx](../apps/teacher/src/pages/Dashboard.tsx) | Lớp học, Chấm bài, Điểm danh, Vườn lớp & huy hiệu, Bản đồ kiến thức của lớp, Hồ sơ một học sinh, Giao bài & kết quả, Thi đua, Đề kiểm tra, Kết quả đề, Sửa đề, Hộp nộp bài, Phụ huynh, Bài giảng, Trực tiếp, Giao bài mới, Quản lí lớp, Soạn bài giảng, Kết quả một gói câu hỏi đã giao, Kết quả một bài giảng đã giao |
| **Cài đặt thông báo** | `/thong-bao` | Nhận gì, giờ yên lặng, thông báo trên điện thoại | [NotifySettings.tsx](../apps/teacher/src/pages/NotifySettings.tsx) | – |
| **Cài đặt cá nhân** | `/cai-dat` | Khối ưu tiên, thông báo, mật khẩu | [PersonalSettings.tsx](../apps/teacher/src/pages/PersonalSettings.tsx) | Cài đặt thông báo, Đổi mật khẩu |
| **Đổi mật khẩu** | `/doi-mat-khau` | Thầy/cô tự đổi mật khẩu | [Password.tsx](../apps/teacher/src/pages/Password.tsx) | Tổng quan |

#### Giáo viên: Dạy học

```mermaid
flowchart LR
  t0["Cửa vào ứng dụng ngoài"]
  t1["Thảo luận trên TV"]
  t4["Bài giảng"]
  t5["Soạn bài giảng"]
  t6["Ngân hàng câu hỏi"]
  t7["Đọc hiểu"]
  t8["In bài đọc"]
  t15["Danh mục kĩ năng"]
  t20["Trực tiếp"]
  t24["Ôn thi"]
  t25["Theo dõi bài ôn thi đã giao"]
  t26["Đề ôn thi"]
  t27["Thảo luận"]
  t28["Phòng thảo luận"]
  t31["Buổi đã dạy"]
  t32["Kết quả một buổi đã dạy"]
  t33["Thẻ giấy"]
  t34["Điều khiển lớp trực tiếp"]
  t62["Trang học"]
  t63["Ứng dụng của tôi"]
  t10["Giao bài mới"]:::ngoai
  t21["Đấu trường"]:::ngoai
  t22["Một giải đấu"]:::ngoai
  t14["Kiến thức"]:::ngoai
  t56["Phân quyền"]:::ngoai
  t76["Ứng dụng kết nối"]:::ngoai
  t62 --> t0
  t28 --> t1
  t4 --> t5
  t5 -.-> t34
  t6 -.-> t10
  t6 -.-> t15
  t6 -.-> t7
  t6 -.-> t21
  t6 -.-> t22
  t6 -.-> t34
  t6 -.-> t33
  t7 -.-> t10
  t7 -.-> t15
  t7 --> t8
  t15 -.-> t14
  t20 -.-> t6
  t24 --> t25
  t24 --> t26
  t27 --> t28
  t20 --> t31
  t31 -.-> t34
  t31 -.-> t6
  t31 --> t32
  t32 -.-> t20
  t32 -.-> t34
  t32 -.-> t6
  t20 --> t33
  t20 --> t34
  t34 -.-> t6
  t62 -.-> t56
  t62 -.-> t76
  t62 -.-> t63
  t63 -.-> t62
  t63 -.-> t56
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Cửa vào ứng dụng ngoài** | `/lti/auth` | Xác nhận thầy/cô khi mở một ứng dụng ngoài | [LtiAuth.tsx](../apps/teacher/src/pages/pages/LtiAuth.tsx) | Trang học |
| **Thảo luận trên TV** | `/thao-luan/:id/tv` | Chiếu ý kiến lên màn hình lớp | [DiscussTv.tsx](../apps/teacher/src/pages/discuss/DiscussTv.tsx) | – |
| **Bài giảng** | `/bai-giang` | Soạn bài, trò chơi, hoạt động | [Lessons.tsx](../apps/teacher/src/pages/Lessons.tsx) | Soạn bài giảng |
| **Soạn bài giảng** | `/bai-giang/:id` | Trình soạn từng slide, hoạt động, trò chơi | [LessonEditor.tsx](../apps/teacher/src/pages/editor/LessonEditor.tsx) | Bài giảng, Điều khiển lớp trực tiếp |
| **Ngân hàng câu hỏi** | `/ngan-hang` | Câu hỏi, gói câu hỏi, chia sẻ | [ItemBank.tsx](../apps/teacher/src/pages/ItemBank.tsx) | Giao bài mới, Danh mục kĩ năng, Đọc hiểu, Đấu trường, Một giải đấu, Điều khiển lớp trực tiếp, Thẻ giấy |
| **Đọc hiểu** | `/doc-hieu` | Bài đọc kèm câu hỏi Tiếng Việt | [DocHieu.tsx](../apps/teacher/src/pages/dochieu/DocHieu.tsx) | In bài đọc, Giao bài mới, Danh mục kĩ năng |
| **In bài đọc** | `/doc-hieu/:id/in` | Bản in bài đọc và câu hỏi | [PassagePrint.tsx](../apps/teacher/src/pages/dochieu/PassagePrint.tsx) | – |
| **Danh mục kĩ năng** | `/ki-nang` | Yêu cầu cần đạt của từng môn | [SkillCatalog.tsx](../apps/teacher/src/pages/SkillCatalog.tsx) | Kiến thức |
| **Trực tiếp** | `/truc-tiep` | Dạy trên TV, cả lớp cùng trả lời | [LiveStart.tsx](../apps/teacher/src/pages/LiveStart.tsx) | Điều khiển lớp trực tiếp, Buổi đã dạy, Thẻ giấy, Ngân hàng câu hỏi |
| **Ôn thi** | `/on-thi` | Luyện kiểu Trạng Nguyên, VioEdu | [OnThiHome.tsx](../apps/teacher/src/pages/onthi/OnThiHome.tsx) | Đề ôn thi, Theo dõi bài ôn thi đã giao |
| **Theo dõi bài ôn thi đã giao** | `/on-thi/giao/:id` | Vòng của từng em, gia hạn, nhắc | [AssignDetail.tsx](../apps/teacher/src/pages/onthi/AssignDetail.tsx) | Ôn thi |
| **Đề ôn thi** | `/on-thi/:id` | Xem, sửa câu, giao, tải về một đề | [OnThiDetail.tsx](../apps/teacher/src/pages/onthi/OnThiDetail.tsx) | Ôn thi |
| **Thảo luận** | `/thao-luan` | Hỏi đáp, nêu ý kiến cùng lớp | [DiscussList.tsx](../apps/teacher/src/pages/discuss/DiscussList.tsx) | Phòng thảo luận |
| **Phòng thảo luận** | `/thao-luan/:id` | Bảng ý kiến hoặc trò chuyện của lớp | [DiscussBoard.tsx](../apps/teacher/src/pages/discuss/DiscussBoard.tsx) | Thảo luận, Thảo luận trên TV |
| **Buổi đã dạy** | `/truc-tiep/da-day` | Danh sách buổi trực tiếp, đố vui đã mở | [PastLives.tsx](../apps/teacher/src/pages/live/PastLives.tsx) | Trực tiếp, Kết quả một buổi đã dạy, Điều khiển lớp trực tiếp, Ngân hàng câu hỏi |
| **Kết quả một buổi đã dạy** | `/truc-tiep/da-day/:sessionId` | Bảng học sinh theo từng câu, xuất Excel | [PastLives.tsx](../apps/teacher/src/pages/live/PastLives.tsx) | Trực tiếp, Buổi đã dạy, Điều khiển lớp trực tiếp, Ngân hàng câu hỏi |
| **Thẻ giấy** | `/truc-tiep/the-giay` | In thẻ trả lời cho lớp không có máy | [PaperCards.tsx](../apps/teacher/src/pages/live/PaperCards.tsx) | – |
| **Điều khiển lớp trực tiếp** | `/truc-tiep/:sessionId` | Chuyển câu, xem ai trả lời, bật tắt TV | [LiveControl.tsx](../apps/teacher/src/pages/LiveControl.tsx) | Trực tiếp, Tổng quan, Ngân hàng câu hỏi |
| **Trang học** | `/trang-hoc` | Trang nội dung riêng cho lớp | [ClassPages.tsx](../apps/teacher/src/pages/pages/ClassPages.tsx) | Phân quyền, Ứng dụng kết nối, Ứng dụng của tôi |
| **Ứng dụng của tôi** | `/ung-dung-cua-toi` | Thêm ứng dụng ngoài cho lớp | [ConnectApps.tsx](../apps/teacher/src/pages/admin/ConnectApps.tsx) | Trang học, Phân quyền |

#### Giáo viên: Giao và chấm

```mermaid
flowchart LR
  t9["Giao bài & kết quả"]
  t10["Giao bài mới"]
  t11["Kết quả một bài giảng đã giao"]
  t12["Kết quả một gói câu hỏi đã giao"]
  t29["Hộp nộp bài"]
  t30["Một hộp nộp bài"]
  t35["Bài viết"]
  t36["Chụp bài cả lớp"]
  t37["Chấm bài"]
  t38["Chấm một bài"]
  t39["Bài nộp & lưu trữ"]
  t40["Tiêu chí chấm"]
  t46["Đề kiểm tra"]
  t47["Thống kê bài kiểm tra"]
  t48["Ma trận đề"]
  t49["Tạo đề từ tệp"]
  t50["Ra đề mới"]
  t51["Sửa đề"]
  t52["In đề"]
  t53["Kết quả đề"]
  t19["Hồ sơ một học sinh"]:::ngoai
  t74["Lưu trữ"]:::ngoai
  t6["Ngân hàng câu hỏi"]:::ngoai
  t9 -.-> t19
  t9 -.-> t37
  t9 -.-> t51
  t9 -.-> t35
  t9 --> t10
  t9 --> t11
  t11 -.-> t37
  t11 -.-> t19
  t11 -.-> t51
  t11 -.-> t35
  t11 -.-> t12
  t11 -.-> t10
  t9 --> t12
  t12 -.-> t37
  t12 -.-> t19
  t12 -.-> t51
  t12 -.-> t35
  t12 -.-> t11
  t12 -.-> t10
  t29 -.-> t74
  t29 --> t30
  t30 -.-> t74
  t35 -.-> t37
  t35 -.-> t39
  t35 --> t36
  t36 -.-> t38
  t36 -.-> t37
  t37 -.-> t39
  t37 -.-> t9
  t37 -.-> t35
  t37 --> t38
  t38 -.-> t39
  t38 -.-> t9
  t38 -.-> t35
  t39 -.-> t37
  t39 -.-> t35
  t39 -.-> t38
  t46 --> t47
  t47 -.-> t50
  t47 -.-> t19
  t47 -.-> t6
  t47 -.-> t53
  t47 -.-> t51
  t47 -.-> t52
  t47 -.-> t10
  t46 --> t48
  t48 -.-> t50
  t48 -.-> t47
  t48 -.-> t51
  t48 -.-> t52
  t48 -.-> t53
  t46 --> t49
  t49 -.-> t51
  t49 -.-> t47
  t49 -.-> t52
  t49 -.-> t53
  t46 --> t50
  t50 -.-> t51
  t50 -.-> t52
  t50 -.-> t47
  t50 -.-> t53
  t46 --> t51
  t51 -.-> t52
  t51 -.-> t47
  t51 -.-> t53
  t46 --> t52
  t52 -.-> t47
  t52 -.-> t51
  t52 -.-> t53
  t46 --> t53
  t53 -.-> t47
  t53 -.-> t51
  t53 -.-> t52
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Giao bài & kết quả** | `/giao-bai` | Giao bài, xem ai xong, điểm, bảng điểm | [GivenHome.tsx](../apps/teacher/src/pages/assign/GivenHome.tsx) | Giao bài mới, Hồ sơ một học sinh, Chấm bài, Sửa đề, Bài viết, Kết quả một gói câu hỏi đã giao, Kết quả một bài giảng đã giao |
| **Giao bài mới** | `/giao-bai/moi` | Chọn loại bài, nội dung, lớp, hạn nộp | [NewAssign.tsx](../apps/teacher/src/pages/assign/NewAssign.tsx) | Ôn thi, Ra đề mới, Bài viết, Hộp nộp bài, Giao bài & kết quả, Ngân hàng câu hỏi, Bài giảng, Chấm bài, Hồ sơ một học sinh, Sửa đề, Kết quả một gói câu hỏi đã giao, Kết quả một bài giảng đã giao |
| **Kết quả một bài giảng đã giao** | `/giao-bai/xem/:id` | Từng em, từng câu, bài vẽ, giao lại, rút lại | [Result.tsx](../apps/teacher/src/pages/assign/Result.tsx) | Chấm bài, Giao bài & kết quả, Hồ sơ một học sinh, Sửa đề, Bài viết, Kết quả một gói câu hỏi đã giao, Giao bài mới |
| **Kết quả một gói câu hỏi đã giao** | `/giao-bai/goi/:id` | Từng em, chấm câu viết, cho làm thêm, giao lại | [AssignTrack.tsx](../apps/teacher/src/pages/qpack/AssignTrack.tsx) | Chấm bài, Giao bài & kết quả, Hồ sơ một học sinh, Sửa đề, Bài viết, Kết quả một bài giảng đã giao, Giao bài mới |
| **Hộp nộp bài** | `/nop-bai` | Thu ảnh, PDF, ghi âm của học sinh | [NopBai.tsx](../apps/teacher/src/pages/nopbai/NopBai.tsx) | Một hộp nộp bài, Lưu trữ |
| **Một hộp nộp bài** | `/nop-bai/:id` | Ai đã nộp, xem bài, nhận xét, tải về | [HopNopBai.tsx](../apps/teacher/src/pages/nopbai/HopNopBai.tsx) | Hộp nộp bài, Lưu trữ |
| **Bài viết** | `/bai-viet` | Giao đề viết, học sinh gửi bài | [WorkTasks.tsx](../apps/teacher/src/pages/assess/WorkTasks.tsx) | Chụp bài cả lớp, Chấm bài, Bài nộp & lưu trữ |
| **Chụp bài cả lớp** | `/bai-viet/:taskId/chup` | Đưa ảnh bài viết tay lên, chia theo từng em | [BatchUpload.tsx](../apps/teacher/src/pages/assess/BatchUpload.tsx) | Chấm một bài, Chấm bài, Bài viết |
| **Chấm bài** | `/cham-bai` | Chấm bài viết, câu tự luận | [Review.tsx](../apps/teacher/src/pages/assess/Review.tsx) | Bài nộp & lưu trữ, Giao bài & kết quả, Bài viết, Chấm một bài |
| **Chấm một bài** | `/cham-bai/:submissionId` | Ảnh bài làm, AI gợi ý, tiêu chí, nhận xét | [Review.tsx](../apps/teacher/src/pages/assess/Review.tsx) | Bài nộp & lưu trữ, Giao bài & kết quả, Bài viết, Chấm bài |
| **Bài nộp & lưu trữ** | `/bai-nop` | Tải về, dọn bài làm cũ | [Submissions.tsx](../apps/teacher/src/pages/assess/Submissions.tsx) | Chấm bài, Bài viết, Chấm một bài |
| **Tiêu chí chấm** | `/rubric` | Thang điểm để chấm bài viết | [Rubrics.tsx](../apps/teacher/src/pages/assess/Rubrics.tsx) | – |
| **Đề kiểm tra** | `/de-kiem-tra` | Ra đề từ tệp, ma trận, ngân hàng; in; làm trên máy | [ExamHome.tsx](../apps/teacher/src/pages/exam/ExamHome.tsx) | In đề, Sửa đề, Kết quả đề, Tạo đề từ tệp, Ra đề mới, Ma trận đề, Thống kê bài kiểm tra |
| **Thống kê bài kiểm tra** | `/de-kiem-tra/thong-ke` | Theo tuần, tháng, học kì, năm học; từng bài, từng em, từng câu; tải Excel | [ExamStats.tsx](../apps/teacher/src/pages/exam/ExamStats.tsx) | Ra đề mới, Hồ sơ một học sinh, Ngân hàng câu hỏi, Kết quả đề, Đề kiểm tra, Sửa đề, In đề, Giao bài mới |
| **Ma trận đề** | `/de-kiem-tra/ma-tran/:id` | Số câu theo mạch kiến thức và mức; tải lên từ tệp, bản đặc tả | [MatrixEditor.tsx](../apps/teacher/src/pages/exam/MatrixEditor.tsx) | Ra đề mới, Đề kiểm tra, Thống kê bài kiểm tra, Sửa đề, In đề, Kết quả đề |
| **Tạo đề từ tệp** | `/de-kiem-tra/tu-tep` | Đọc đề Word, PDF, ảnh; soát từng câu rồi tạo đề | [ExamFromFile.tsx](../apps/teacher/src/pages/exam/ExamFromFile.tsx) | Sửa đề, Đề kiểm tra, Thống kê bài kiểm tra, In đề, Kết quả đề |
| **Ra đề mới** | `/de-kiem-tra/ra-de` | Lấy câu theo ma trận hoặc tự chọn câu, chọn lớp, giờ làm | [ExamBuilder.tsx](../apps/teacher/src/pages/exam/ExamBuilder.tsx) | Đề kiểm tra, Sửa đề, In đề, Thống kê bài kiểm tra, Kết quả đề |
| **Sửa đề** | `/de-kiem-tra/:examId/sua` | Đổi câu, điểm, thời gian | [ExamBuilder.tsx](../apps/teacher/src/pages/exam/ExamBuilder.tsx) | Đề kiểm tra, In đề, Thống kê bài kiểm tra, Kết quả đề |
| **In đề** | `/de-kiem-tra/:examId/in` | Đề giấy, mã đề, đáp án | [ExamPrint.tsx](../apps/teacher/src/pages/exam/ExamPrint.tsx) | Đề kiểm tra, Thống kê bài kiểm tra, Sửa đề, Kết quả đề |
| **Kết quả đề** | `/de-kiem-tra/:examId/ket-qua` | Điểm, bài làm từng em, câu sai nhiều, chấm tự luận | [ExamResults.tsx](../apps/teacher/src/pages/exam/ExamResults.tsx) | Đề kiểm tra, Thống kê bài kiểm tra, Sửa đề, In đề |

#### Giáo viên: Lớp và học sinh

```mermaid
flowchart LR
  t13["Lớp học"]
  t14["Kiến thức"]
  t16["Sơ đồ chỗ ngồi"]
  t17["Bản đồ kiến thức của lớp"]
  t18["Hồ sơ học sinh"]
  t19["Hồ sơ một học sinh"]
  t41["Nhận xét TT27"]
  t45["Điểm danh"]
  t56["Phân quyền"]
  t57["Phụ huynh"]
  t64["Xuất / nhập dữ liệu"]:::ngoai
  t9["Giao bài & kết quả"]:::ngoai
  t34["Điều khiển lớp trực tiếp"]:::ngoai
  t71["Quản lí lớp"]:::ngoai
  t13 -.-> t17
  t13 -.-> t19
  t13 -.-> t64
  t14 -.-> t19
  t14 -.-> t9
  t14 -.-> t34
  t13 --> t16
  t16 -.-> t19
  t14 --> t17
  t17 -.-> t19
  t17 -.-> t9
  t17 -.-> t34
  t18 -.-> t71
  t18 -.-> t13
  t18 --> t19
  t45 -.-> t19
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Lớp học** | `/lop` | Danh sách, tổ, sơ đồ chỗ ngồi | [Classes.tsx](../apps/teacher/src/pages/Classes.tsx) | Sơ đồ chỗ ngồi, Bản đồ kiến thức của lớp, Hồ sơ một học sinh, Xuất / nhập dữ liệu |
| **Kiến thức** | `/kien-thuc` | Lớp vững phần nào, hổng phần nào | [Heatmap.tsx](../apps/teacher/src/pages/Heatmap.tsx) | Bản đồ kiến thức của lớp, Hồ sơ một học sinh, Giao bài & kết quả, Điều khiển lớp trực tiếp |
| **Sơ đồ chỗ ngồi** | `/lop/:classId/so-do` | Xếp chỗ, in, chiếu | [SoDoLop.tsx](../apps/teacher/src/pages/lop/SoDoLop.tsx) | Lớp học, Hồ sơ một học sinh |
| **Bản đồ kiến thức của lớp** | `/lop/:classId/ban-do-kien-thuc` | Từng em, từng kĩ năng | [Heatmap.tsx](../apps/teacher/src/pages/Heatmap.tsx) | Hồ sơ một học sinh, Giao bài & kết quả, Điều khiển lớp trực tiếp |
| **Hồ sơ học sinh** | `/hoc-sinh` | Kết quả và tiến bộ của từng em | [Students.tsx](../apps/teacher/src/pages/Students.tsx) | Quản lí lớp, Lớp học, Hồ sơ một học sinh |
| **Hồ sơ một học sinh** | `/hoc-sinh/:studentId` | Kết quả, lỗ hổng, ghi chép, sao | [StudentProfile.tsx](../apps/teacher/src/pages/StudentProfile.tsx) | Hồ sơ học sinh, Xuất / nhập dữ liệu, Thống kê bông hoa, Bản đồ kiến thức của lớp, Chấm bài, Chấm một bài, Nhận xét TT27, Kết quả một gói câu hỏi đã giao, Kết quả đề, Theo dõi bài ôn thi đã giao, Đề ôn thi, Giao bài mới, Điều khiển lớp trực tiếp, Một giải đấu |
| **Nhận xét TT27** | `/tt27` | Viết nhận xét theo Thông tư 27 | [Tt27.tsx](../apps/teacher/src/pages/assess/Tt27.tsx) | – |
| **Điểm danh** | `/diem-danh` | Chấm hằng ngày, thống kê, Excel | [Attendance.tsx](../apps/teacher/src/pages/assess/Attendance.tsx) | Hồ sơ một học sinh |
| **Phân quyền** | `/phan-quyen` | Mở, tắt chức năng cho học sinh | [PhanQuyen.tsx](../apps/teacher/src/pages/PhanQuyen.tsx) | – |
| **Phụ huynh** | `/phu-huynh` | Nhắn tin, gửi thông báo | [ParentHub.tsx](../apps/teacher/src/pages/parents/ParentHub.tsx) | – |

#### Giáo viên: Thi đua, đấu trường

```mermaid
flowchart LR
  t2["Giải đấu trên TV"]
  t21["Đấu trường"]
  t22["Một giải đấu"]
  t23["Giấy khen"]
  t42["Thi đua"]
  t43["Vườn lớp & huy hiệu"]
  t44["Thống kê bông hoa"]
  t60["Thống kê thi đua"]
  t19["Hồ sơ một học sinh"]:::ngoai
  t10["Giao bài mới"]:::ngoai
  t6["Ngân hàng câu hỏi"]:::ngoai
  t22 --> t2
  t21 -.-> t19
  t21 -.-> t10
  t21 -.-> t6
  t21 --> t22
  t22 -.-> t23
  t21 --> t23
  t23 -.-> t22
  t43 -.-> t44
  t44 -.-> t19
  t42 --> t60
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Giải đấu trên TV** | `/dau-truong/giai/:id/tv` | Chiếu nhánh đấu | [CupTv.tsx](../apps/teacher/src/pages/arena/CupTv.tsx) | – |
| **Đấu trường** | `/dau-truong` | Giải đấu, xếp hạng, thống kê leo tháp | [ArenaHome.tsx](../apps/teacher/src/pages/arena/ArenaHome.tsx) | Một giải đấu, Giấy khen, Hồ sơ một học sinh, Giao bài mới, Ngân hàng câu hỏi |
| **Một giải đấu** | `/dau-truong/giai/:id` | Nhánh đấu, lịch, kết quả | [CupDetail.tsx](../apps/teacher/src/pages/arena/CupDetail.tsx) | Đấu trường, Giải đấu trên TV, Giấy khen |
| **Giấy khen** | `/dau-truong/giay-khen` | In giấy khen cho các em | [Certificates.tsx](../apps/teacher/src/pages/arena/Certificates.tsx) | Một giải đấu, Đấu trường |
| **Thi đua** | `/thi-dua` | Khen, nhắc nhở, điểm từng tổ | [Behavior.tsx](../apps/teacher/src/pages/assess/Behavior.tsx) | Thống kê thi đua |
| **Vườn lớp & huy hiệu** | `/vuon-lop` | Cây của lớp lớn theo số sao | [ClassGarden.tsx](../apps/teacher/src/pages/rewards/ClassGarden.tsx) | Thống kê bông hoa |
| **Thống kê bông hoa** | `/bong-hoa` | Em nào có bao nhiêu hoa, từ việc nào | [BongHoa.tsx](../apps/teacher/src/pages/rewards/BongHoa.tsx) | Hồ sơ một học sinh |
| **Thống kê thi đua** | `/thi-dua/thong-ke` | Bảng tuần, tháng, vinh danh | [BehaviorStats.tsx](../apps/teacher/src/pages/assess/BehaviorStats.tsx) | Thi đua |

#### Giáo viên: Báo cáo, dữ liệu

```mermaid
flowchart LR
  t54["Báo cáo"]
  t55["Bản đồ kiến thức của khối"]
  t64["Xuất / nhập dữ liệu"]
  t17["Bản đồ kiến thức của lớp"]:::ngoai
  t19["Hồ sơ một học sinh"]:::ngoai
  t54 -.-> t17
  t54 --> t55
  t55 -.-> t17
  t64 -.-> t19
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Báo cáo** | `/bao-cao` | Kết quả theo lớp, khối, cả trường | [Reports.tsx](../apps/teacher/src/pages/admin/Reports.tsx) | Bản đồ kiến thức của khối, Bản đồ kiến thức của lớp |
| **Bản đồ kiến thức của khối** | `/bao-cao/ban-do-khoi` | So các lớp cùng khối | [GradeMap.tsx](../apps/teacher/src/pages/admin/GradeMap.tsx) | Báo cáo, Bản đồ kiến thức của lớp |
| **Xuất / nhập dữ liệu** | `/xuat-nhap` | Excel, VnEdu, Google Classroom | [BridgePage.tsx](../apps/teacher/src/pages/bridge/BridgePage.tsx) | Hồ sơ một học sinh |

#### Giáo viên: Quản trị

```mermaid
flowchart LR
  t65["Bảng quản trị"]
  t66["Nội dung toàn trường"]
  t67["Giao diện"]
  t68["Tủ đồ, huy hiệu"]
  t69["Mẫu dùng chung"]
  t70["Nhật ký, thùng rác"]
  t71["Quản lí lớp"]
  t72["Tài khoản"]
  t73["Duyệt tài khoản"]
  t74["Lưu trữ"]
  t75["Cài đặt trường"]
  t76["Ứng dụng kết nối"]
  t41["Nhận xét TT27"]:::ngoai
  t62["Trang học"]:::ngoai
  t56["Phân quyền"]:::ngoai
  t69 -.-> t41
  t76 -.-> t62
  t76 -.-> t56
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Bảng quản trị** | `/quan-tri` | Tình hình chung của cả trường | [BangQuanTri.tsx](../apps/teacher/src/pages/admin/quantri/BangQuanTri.tsx) | Giao diện, Nội dung toàn trường, Danh mục kĩ năng, Tủ đồ, huy hiệu, Mẫu dùng chung, Tài khoản, Duyệt tài khoản, Quản lí lớp, Phân quyền, Cài đặt trường, Lưu trữ, Ứng dụng kết nối, Nhật ký, thùng rác, Thảo luận, Soạn bài giảng, Ngân hàng câu hỏi, Đọc hiểu, Đề ôn thi, Kết quả đề, Tiêu chí chấm, Nhận xét TT27, Giao bài & kết quả, Bài viết, Trang học, Phòng thảo luận, Phụ huynh, Một hộp nộp bài, Một giải đấu |
| **Nội dung toàn trường** | `/quan-tri/noi-dung` | Sửa, xoá bài của mọi giáo viên | [NoiDung.tsx](../apps/teacher/src/pages/admin/quantri/NoiDung.tsx) | Soạn bài giảng, Ngân hàng câu hỏi, Đọc hiểu, Đề ôn thi, Kết quả đề, Tiêu chí chấm, Nhận xét TT27, Giao bài & kết quả, Bài viết, Trang học, Phòng thảo luận, Phụ huynh, Một hộp nộp bài, Một giải đấu |
| **Giao diện** | `/quan-tri/giao-dien` | Tên trường, logo, màu, thực đơn | [GiaoDien.tsx](../apps/teacher/src/pages/admin/quantri/GiaoDien.tsx) | – |
| **Tủ đồ, huy hiệu** | `/quan-tri/danh-muc` | Số hoa đổi mỗi món, mốc đạt huy hiệu | [DanhMuc.tsx](../apps/teacher/src/pages/admin/quantri/DanhMuc.tsx) | – |
| **Mẫu dùng chung** | `/quan-tri/mau` | Hành vi thi đua, mẫu tin, câu nhận xét | [MauChung.tsx](../apps/teacher/src/pages/admin/quantri/MauChung.tsx) | Nhận xét TT27 |
| **Nhật ký, thùng rác** | `/quan-tri/nhat-ky` | Xem lại, hoàn tác, khôi phục | [NhatKy.tsx](../apps/teacher/src/pages/admin/quantri/NhatKy.tsx) | Soạn bài giảng, Ngân hàng câu hỏi, Đọc hiểu, Đề ôn thi, Kết quả đề, Tiêu chí chấm, Nhận xét TT27, Giao bài & kết quả, Bài viết, Trang học, Phòng thảo luận, Phụ huynh, Một hộp nộp bài, Một giải đấu |
| **Quản lí lớp** | `/quan-tri/lop` | Tạo lớp, đổi chủ nhiệm | [Lop.tsx](../apps/teacher/src/pages/admin/Lop.tsx) | – |
| **Tài khoản** | `/quan-tri/tai-khoan` | Mật khẩu, khoá, phiếu đăng nhập | [TaiKhoan.tsx](../apps/teacher/src/pages/admin/TaiKhoan.tsx) | – |
| **Duyệt tài khoản** | `/quan-tri/duyet-tai-khoan` | Người mới đăng kí đang chờ | [Signups.tsx](../apps/teacher/src/pages/admin/Signups.tsx) | – |
| **Lưu trữ** | `/quan-tri/luu-tru` | Dung lượng, bản sao lưu | [Storage.tsx](../apps/teacher/src/pages/admin/Storage.tsx) | – |
| **Cài đặt trường** | `/quan-tri/cai-dat` | Học kì, hạn mức AI, môn học | [CaiDatTruong.tsx](../apps/teacher/src/pages/admin/CaiDatTruong.tsx) | – |
| **Ứng dụng kết nối** | `/quan-tri/ung-dung` | Ứng dụng ngoài của cả trường | [ConnectApps.tsx](../apps/teacher/src/pages/admin/ConnectApps.tsx) | Trang học, Phân quyền |

### Góc học tập

Học sinh, phụ huynh. Mã ở [apps/learner](../apps/learner).

#### Học sinh: Đăng nhập, tài khoản

```mermaid
flowchart LR
  t77["Đăng nhập"]
  t78["Vào bằng thẻ QR"]
  t79["Đăng kí"]
  t81["Quên mật khẩu"]
  t82["Đặt lại mật khẩu"]
  t83["Đổi mật khẩu"]
  t84["Cho phép ứng dụng ngoài"]
  t85["Cửa vào ứng dụng ngoài"]
  t120["Xem việc học của con"]:::ngoai
  t80["Liên kết với con"]:::ngoai
  t95["Tôi"]:::ngoai
  t77 -.-> t120
  t77 -.-> t80
  t77 --> t78
  t77 --> t79
  t79 -.-> t80
  t77 --> t81
  t81 -.-> t120
  t81 -.-> t95
  t81 --> t82
  t82 -.-> t120
  t82 -.-> t77
  t82 -.-> t95
  t83 -.-> t120
  t83 -.-> t77
  t83 -.-> t81
  t84 -.-> t77
  t85 -.-> t77
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Đăng nhập** | `/dang-nhap` | Cửa chung của cả trường; thầy/cô tự chuyển sang app giáo viên | [Login.tsx](../apps/learner/src/pages/Login.tsx) | Xem việc học của con, Quên mật khẩu, Vào bằng thẻ QR, Đăng kí, Liên kết với con |
| **Vào bằng thẻ QR** | `/vao-the` | Lớp 1, lớp 2 quét thẻ là vào | [VaoThe.tsx](../apps/learner/src/pages/account/VaoThe.tsx) | Nhà (Hôm nay), Đăng nhập |
| **Đăng kí** | `/dang-ky` | Tạo tài khoản, chờ quản trị duyệt | [SignUp.tsx](../apps/learner/src/pages/account/SignUp.tsx) | Nhà (Hôm nay), Đăng nhập, Liên kết với con |
| **Quên mật khẩu** | `/quen-mat-khau` | Gửi thư đặt lại, hoặc nhờ thầy/cô | [Password.tsx](../apps/learner/src/pages/account/Password.tsx) | Xem việc học của con, Đăng nhập, Tôi |
| **Đặt lại mật khẩu** | `/dat-lai-mat-khau` | Mở từ thư đặt lại | [Password.tsx](../apps/learner/src/pages/account/Password.tsx) | Xem việc học của con, Đăng nhập, Tôi, Quên mật khẩu |
| **Đổi mật khẩu** | `/doi-mat-khau` | Em hoặc phụ huynh tự đổi | [Password.tsx](../apps/learner/src/pages/account/Password.tsx) | Xem việc học của con, Đăng nhập, Tôi, Quên mật khẩu |
| **Cho phép ứng dụng ngoài** | `/ket-noi` | Hỏi em trước khi ứng dụng ngoài nhận tên | [KetNoi.tsx](../apps/learner/src/pages/connect/KetNoi.tsx) | Nhà (Hôm nay), Đăng nhập |
| **Cửa vào ứng dụng ngoài** | `/lti/auth` | Xác nhận em khi mở ứng dụng ngoài | [LtiAuth.tsx](../apps/learner/src/pages/connect/LtiAuth.tsx) | Nhà (Hôm nay), Đăng nhập, Ứng dụng học |

#### Học sinh: Nhà và bài được giao

```mermaid
flowchart LR
  t86["Nhà (Hôm nay)"]
  t99["Ôn lại chỗ hổng"]
  t100["Bài viết"]
  t101["Làm bài kiểm tra"]
  t104["Gói câu hỏi được giao"]
  t105["Làm gói câu hỏi"]
  t106["Kết quả gói câu hỏi"]
  t86 --> t99
  t86 --> t100
  t100 -.-> t99
  t86 --> t101
  t86 --> t104
  t104 --> t105
  t105 -.-> t106
  t104 --> t106
  t106 -.-> t105
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Nhà (Hôm nay)** | `/` | Nhiệm vụ hôm nay, bài được giao, góc lớp | [Home.tsx](../apps/learner/src/pages/Home.tsx) | Học một bài, Gói bài học HTML5, Gói câu hỏi được giao, Leo tháp, Ôn thi, Vườn lớp, Thảo luận, Nộp bài, Ứng dụng học, Học, Vào lớp trực tiếp, Ôn thi được giao, Làm bài kiểm tra, Bài viết, Ôn lại chỗ hổng |
| **Ôn lại chỗ hổng** | `/on-tap/:setId` | Bài ôn thầy/cô gửi riêng | [Remediation.tsx](../apps/learner/src/pages/Remediation.tsx) | Nhà (Hôm nay) |
| **Bài viết** | `/bai-viet/:taskId` | Chụp ảnh hoặc gõ bài, xem lời chấm | [WorkPage.tsx](../apps/learner/src/pages/WorkPage.tsx) | Nhà (Hôm nay), Ôn lại chỗ hổng |
| **Làm bài kiểm tra** | `/kiem-tra/:examId` | Có giờ, tự nộp khi hết giờ | [ExamPage.tsx](../apps/learner/src/pages/exam/ExamPage.tsx) | Nhà (Hôm nay) |
| **Gói câu hỏi được giao** | `/goi-cau-hoi/:id` | Xem trước, bắt đầu, các lượt đã làm | [QPackPage.tsx](../apps/learner/src/pages/qpack/QPackPage.tsx) | Làm gói câu hỏi, Nhà (Hôm nay), Kết quả gói câu hỏi |
| **Làm gói câu hỏi** | `/goi-cau-hoi/:id/lam` | Phòng làm bài, có bài đọc nếu là đọc hiểu | [QPackRoom.tsx](../apps/learner/src/pages/qpack/QPackRoom.tsx) | Gói câu hỏi được giao, Kết quả gói câu hỏi, Nhà (Hôm nay) |
| **Kết quả gói câu hỏi** | `/goi-cau-hoi/:id/ket-qua/:attemptId` | Đúng sai từng câu, lời thầy/cô | [QPackResult.tsx](../apps/learner/src/pages/qpack/QPackResult.tsx) | Gói câu hỏi được giao, Làm gói câu hỏi, Nhà (Hôm nay) |

#### Học sinh: Học

```mermaid
flowchart LR
  t87["Học"]
  t88["Học một bài"]
  t89["Gói bài học HTML5"]
  t102["Ôn thi"]
  t103["Ôn thi được giao"]
  t107["Ôn thi theo kiểu"]
  t108["Phòng ôn thi"]
  t109["Kết quả ôn thi"]
  t110["Luyện một dạng câu"]
  t87 --> t88
  t87 --> t89
  t102 --> t103
  t103 -.-> t107
  t103 -.-> t108
  t103 -.-> t109
  t102 --> t107
  t107 -.-> t103
  t107 --> t108
  t108 -.-> t102
  t108 -.-> t103
  t108 -.-> t109
  t107 --> t109
  t109 -.-> t102
  t109 -.-> t103
  t109 -.-> t108
  t107 --> t110
  t110 -.-> t102
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Học** | `/hoc` | Bản đồ bài học theo môn | [Learn.tsx](../apps/learner/src/pages/Learn.tsx) | Học một bài |
| **Học một bài** | `/bai/:lessonId` | Tự học bài giảng | [LessonPage.tsx](../apps/learner/src/pages/LessonPage.tsx) | Nhà (Hôm nay), Học |
| **Gói bài học HTML5** | `/goi/:packageId` | Gói H5P, SCORM thầy/cô tải lên | [PackagePage.tsx](../apps/learner/src/pages/PackagePage.tsx) | Nhà (Hôm nay) |
| **Ôn thi** | `/on-thi` | Chọn kiểu Trạng Nguyên hay VioEdu | [OnThiHub.tsx](../apps/learner/src/pages/onthi/OnThiHub.tsx) | Ôn thi theo kiểu, Ôn thi được giao, Nhà (Hôm nay) |
| **Ôn thi được giao** | `/on-thi/giao/:id` | Các vòng thầy/cô giao | [OnThiAssigned.tsx](../apps/learner/src/pages/onthi/OnThiAssigned.tsx) | Ôn thi theo kiểu, Phòng ôn thi, Kết quả ôn thi, Ôn thi, Nhà (Hôm nay) |
| **Ôn thi theo kiểu** | `/on-thi/:style` | Danh sách đề và dạng câu | [OnThiStyle.tsx](../apps/learner/src/pages/onthi/OnThiStyle.tsx) | Ôn thi, Phòng ôn thi, Kết quả ôn thi, Luyện một dạng câu, Ôn thi được giao |
| **Phòng ôn thi** | `/on-thi/:style/bai/:setId` | Làm một đề có giờ | [OnThiRoom.tsx](../apps/learner/src/pages/onthi/OnThiRoom.tsx) | Ôn thi, Ôn thi theo kiểu, Ôn thi được giao, Kết quả ôn thi, Nhà (Hôm nay) |
| **Kết quả ôn thi** | `/on-thi/:style/ket-qua/:attemptId` | Điểm, câu cần xem lại | [OnThiResult.tsx](../apps/learner/src/pages/onthi/OnThiResult.tsx) | Ôn thi, Ôn thi theo kiểu, Ôn thi được giao, Phòng ôn thi |
| **Luyện một dạng câu** | `/on-thi/:style/dang/:type` | Làm từng câu, biết ngay đúng sai | [OnThiPractice.tsx](../apps/learner/src/pages/onthi/OnThiPractice.tsx) | Ôn thi, Ôn thi theo kiểu |

#### Học sinh: Chơi

```mermaid
flowchart LR
  t90["Chơi"]
  t91["Leo tháp"]
  t92["Đấu 1–1"]
  t93["Giải đấu"]
  t90 --> t91
  t91 -.-> t93
  t90 --> t92
  t92 -.-> t93
  t90 --> t93
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Chơi** | `/choi` | Đấu trường và ôn thi | [Play.tsx](../apps/learner/src/pages/Play.tsx) | Leo tháp, Vào lớp trực tiếp, Đấu 1–1, Ôn thi, Giải đấu |
| **Leo tháp** | `/choi/thap` | Trả lời để lên tầng | [Tower.tsx](../apps/learner/src/pages/Tower.tsx) | Chơi, Giải đấu |
| **Đấu 1–1** | `/choi/doi-dau` | Hai em cùng trả lời, hoặc đấu với Robo | [DuelPage.tsx](../apps/learner/src/pages/duel/DuelPage.tsx) | Chơi, Giải đấu |
| **Giải đấu** | `/choi/giai/:id` | Trận của em trong giải | [CupPage.tsx](../apps/learner/src/pages/arena/CupPage.tsx) | Chơi |

#### Học sinh: Quà

```mermaid
flowchart LR
  t94["Quà (hộ chiếu)"]
  t97["Linh vật và tủ đồ"]
  t98["Vườn lớp"]
  t95["Tôi"]:::ngoai
  t94 -.-> t95
  t94 --> t97
  t94 --> t98
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Quà (hộ chiếu)** | `/qua` | Linh vật, huy hiệu, nước đã tới | [Passport.tsx](../apps/learner/src/pages/Passport.tsx) | Linh vật và tủ đồ, Tôi, Vườn lớp |
| **Linh vật và tủ đồ** | `/cua-hang` | Đổi linh vật, dùng bông hoa đổi đồ | [Shop.tsx](../apps/learner/src/pages/rewards/Shop.tsx) | Quà (hộ chiếu) |
| **Vườn lớp** | `/vuon-lop` | Cây chung lớn theo sao của cả lớp | [ClassGardenPage.tsx](../apps/learner/src/pages/garden/ClassGardenPage.tsx) | – |

#### Học sinh: Tôi

```mermaid
flowchart LR
  t95["Tôi"]
  t96["Học khi mất mạng"]
  t97["Linh vật và tủ đồ"]:::ngoai
  t120["Xem việc học của con"]:::ngoai
  t77["Đăng nhập"]:::ngoai
  t99["Ôn lại chỗ hổng"]:::ngoai
  t100["Bài viết"]:::ngoai
  t87["Học"]:::ngoai
  t88["Học một bài"]:::ngoai
  t95 -.-> t97
  t95 -.-> t120
  t95 -.-> t77
  t95 -.-> t99
  t95 -.-> t100
  t95 --> t96
  t96 -.-> t87
  t96 -.-> t88
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Tôi** | `/toi` | Cài đặt, linh vật, mật khẩu | [Me.tsx](../apps/learner/src/pages/Me.tsx) | Linh vật và tủ đồ, Học khi mất mạng, Xem việc học của con, Đăng nhập, Ôn lại chỗ hổng, Bài viết |
| **Học khi mất mạng** | `/toi/tai-ve` | Tải bài về máy | [Downloads.tsx](../apps/learner/src/pages/Downloads.tsx) | Tôi, Học, Học một bài |

#### Học sinh: Cùng lớp

```mermaid
flowchart LR
  t111["Vào lớp trực tiếp"]
  t112["Phòng học trực tiếp"]
  t113["Ứng dụng học"]
  t114["Nộp bài"]
  t115["Nộp vào một hộp"]
  t116["Thảo luận"]
  t117["Phòng thảo luận"]
  t118["Mở một ứng dụng"]
  t119["Mở một trang học"]
  t111 --> t112
  t114 --> t115
  t116 --> t117
  t113 --> t118
  t118 -.-> t117
  t118 -.-> t119
  t113 --> t119
  t119 -.-> t117
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Vào lớp trực tiếp** | `/lop` | Nhập mã 6 số trên TV | [LiveJoin.tsx](../apps/learner/src/pages/LiveJoin.tsx) | Phòng học trực tiếp |
| **Phòng học trực tiếp** | `/lop/:sessionId` | Trả lời cùng cả lớp | [LiveRoom.tsx](../apps/learner/src/pages/LiveRoom.tsx) | Vào lớp trực tiếp, Nhà (Hôm nay) |
| **Ứng dụng học** | `/ung-dung` | Trang học của lớp và ứng dụng ngoài | [LtiApps.tsx](../apps/learner/src/pages/connect/LtiApps.tsx) | Nhà (Hôm nay), Mở một trang học, Mở một ứng dụng |
| **Nộp bài** | `/nop-bai` | Các hộp đang mở | [NopBai.tsx](../apps/learner/src/pages/nopbai/NopBai.tsx) | Nộp vào một hộp, Nhà (Hôm nay) |
| **Nộp vào một hộp** | `/nop-bai/:id` | Gửi ảnh, PDF, ghi âm | [NopBai.tsx](../apps/learner/src/pages/nopbai/NopBai.tsx) | Nộp bài, Nhà (Hôm nay) |
| **Thảo luận** | `/thao-luan` | Các phòng của lớp | [Discuss.tsx](../apps/learner/src/pages/discuss/Discuss.tsx) | Phòng thảo luận |
| **Phòng thảo luận** | `/thao-luan/:id` | Đọc và viết ý kiến | [Discuss.tsx](../apps/learner/src/pages/discuss/Discuss.tsx) | Thảo luận |
| **Mở một ứng dụng** | `/ung-dung/:appId` | Chạy ứng dụng ngoài trong khung | [PageView.tsx](../apps/learner/src/pages/connect/PageView.tsx) | Phòng thảo luận, Mở một trang học, Ứng dụng học |
| **Mở một trang học** | `/trang/:pageId` | Trang nội dung thầy/cô soạn | [PageView.tsx](../apps/learner/src/pages/connect/PageView.tsx) | Phòng thảo luận, Ứng dụng học |

#### Học sinh: Phụ huynh

```mermaid
flowchart LR
  t80["Liên kết với con"]
  t120["Xem việc học của con"]
  t121["Thông báo"]
  t122["Nhắn tin thầy/cô"]
  t77["Đăng nhập"]:::ngoai
  t95["Tôi"]:::ngoai
  t83["Đổi mật khẩu"]:::ngoai
  t120 --> t80
  t80 -.-> t77
  t120 -.-> t95
  t120 -.-> t83
  t120 -.-> t77
  t120 --> t121
  t120 --> t122
  classDef ngoai stroke-dasharray:4 3
```

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Liên kết với con** | `/phu-huynh/lien-ket` | Nhập mã hoặc quét phiếu | [ParentLink.tsx](../apps/learner/src/pages/parent/ParentLink.tsx) | Xem việc học của con, Đăng nhập |
| **Xem việc học của con** | `/phu-huynh` | Tuần này, bài giao, lời thầy/cô | [Parent.tsx](../apps/learner/src/pages/Parent.tsx) | Tôi, Liên kết với con, Đổi mật khẩu, Đăng nhập, Nhắn tin thầy/cô |
| **Thông báo** | `/thong-bao` | Tin gửi cho em và phụ huynh | [NotifyPage.tsx](../apps/learner/src/pages/notify/NotifyPage.tsx) | Xem việc học của con |
| **Nhắn tin thầy/cô** | `/phu-huynh/nhan-tin` | Trò chuyện hai chiều | [ParentChat.tsx](../apps/learner/src/pages/parent/ParentChat.tsx) | Xem việc học của con |

### Màn hình lớp

Chiếu cho cả lớp, không cần đăng nhập. Mã ở [apps/present](../apps/present).

#### TV: Màn hình lớp

| Trang | Địa chỉ | Để làm gì | Tệp mã | Mở sang |
|---|---|---|---|---|
| **Màn hình lớp trực tiếp** | `/` | Nhập mã, chờ, câu hỏi, kết quả, trò chơi | [Start.tsx](../apps/present/src/Start.tsx) | – |
| **Vườn lớp trên TV** | `/vuon-lop` | Chiếu cây chung của lớp | [GardenTv.tsx](../apps/present/src/garden/GardenTv.tsx) | – |

## 5. Từng tính năng nằm ở đâu trong mã

Sửa một tính năng thì xem đủ các cột: trang, mã dùng chung, SQL, hàm máy chủ. Sửa xong chạy bài kiểm tra ở cột cuối.

| Tính năng | Trang | Mã dùng chung | SQL | Hàm máy chủ | Tài liệu | Bài kiểm tra |
|---|---|---|---|---|---|---|
| **Tổng quan của giáo viên**<br/>Việc hôm nay, số liệu lớp, việc từ Google Tasks. | *Giáo viên:* [Tổng quan](../apps/teacher/src/pages/Dashboard.tsx) | [teacher/lib/todayWork.tsx](../apps/teacher/src/lib/todayWork.tsx), [teacher/components/GoogleTasksCard.tsx](../apps/teacher/src/components/GoogleTasksCard.tsx), [data/googletasks](../packages/data/src/googletasks), [data/classActivity.ts](../packages/data/src/classActivity.ts) | [tong_quan_nhanh](../supabase/migrations/20261223000001_v2_tong_quan_nhanh.sql), [google_tasks](../supabase/migrations/20261221000001_v2_google_tasks.sql) | [google-tasks](../supabase/functions/google-tasks) | [TOC_DO](TOC_DO.md), [GOOGLE_TASKS](GOOGLE_TASKS.md) | [google-tasks](../e2e/google-tasks.spec.ts), [gv-tien-ich](../e2e/gv-tien-ich.spec.ts) |
| **Tài khoản, đăng nhập, mật khẩu**<br/>Đăng nhập chung, duyệt người mới, cấp lại mật khẩu, thẻ QR, nhập danh sách. | *Giáo viên:* [Tài khoản](../apps/teacher/src/pages/admin/TaiKhoan.tsx), [Duyệt tài khoản](../apps/teacher/src/pages/admin/Signups.tsx), [Đổi mật khẩu](../apps/teacher/src/pages/Password.tsx)<br/>*Học sinh:* [Đăng nhập](../apps/learner/src/pages/Login.tsx), [Vào bằng thẻ QR](../apps/learner/src/pages/account/VaoThe.tsx), [Đăng kí](../apps/learner/src/pages/account/SignUp.tsx), [Quên mật khẩu](../apps/learner/src/pages/account/Password.tsx), [Đặt lại mật khẩu](../apps/learner/src/pages/account/Password.tsx), [Đổi mật khẩu](../apps/learner/src/pages/account/Password.tsx) | [data/school](../packages/data/src/school), [data/password.ts](../packages/data/src/password.ts), [data/handoff.ts](../packages/data/src/handoff.ts), [contracts/users.ts](../packages/contracts/src/users.ts) | [school](../supabase/migrations/20261113000002_v2_school.sql), [duyet_tai_khoan](../supabase/migrations/20261222000001_v2_duyet_tai_khoan.sql), [quan_li_tai_khoan](../supabase/migrations/20261224000001_v2_quan_li_tai_khoan.sql), [sua_ten_hoc_sinh](../supabase/migrations/20261225000001_v2_sua_ten_hoc_sinh.sql) | [school-admin](../supabase/functions/school-admin) | [QUAN_LI_TAI_KHOAN](QUAN_LI_TAI_KHOAN.md), [DUYET_TAI_KHOAN](DUYET_TAI_KHOAN.md), [MAT_KHAU](MAT_KHAU.md), [DANG_NHAP_CHUNG](DANG_NHAP_CHUNG.md) | [quan-li-tai-khoan](../e2e/quan-li-tai-khoan.spec.ts), [duyet-tai-khoan](../e2e/duyet-tai-khoan.spec.ts), [mat-khau](../e2e/mat-khau.spec.ts), [login-chung](../e2e/login-chung.spec.ts), [dang-xuat](../e2e/dang-xuat.spec.ts) |
| **Lớp học, sơ đồ chỗ ngồi**<br/>Danh sách lớp, tổ, chỗ ngồi, chủ nhiệm và thầy/cô cùng dạy. | *Giáo viên:* [Lớp học](../apps/teacher/src/pages/Classes.tsx), [Sơ đồ chỗ ngồi](../apps/teacher/src/pages/lop/SoDoLop.tsx), [Quản lí lớp](../apps/teacher/src/pages/admin/Lop.tsx) | [contracts/sodo.ts](../packages/contracts/src/sodo.ts), [data/school](../packages/data/src/school), [teacher/lib/groups.ts](../apps/teacher/src/lib/groups.ts), [teacher/lib/teams.ts](../apps/teacher/src/lib/teams.ts) | [so_do_lop](../supabase/migrations/20261229000001_v2_so_do_lop.sql), [xoa_hoc_sinh_khoi_lop](../supabase/migrations/20261228000002_v2_xoa_hoc_sinh_khoi_lop.sql), [quan_li_tai_khoan](../supabase/migrations/20261224000001_v2_quan_li_tai_khoan.sql) | [school-admin](../supabase/functions/school-admin) | [SO_DO_LOP](SO_DO_LOP.md), [QUAN_LI_TAI_KHOAN](QUAN_LI_TAI_KHOAN.md) | [so-do-lop](../e2e/so-do-lop.spec.ts), [nhap-xuat](../e2e/nhap-xuat.spec.ts), [quan-li-tai-khoan](../e2e/quan-li-tai-khoan.spec.ts) |
| **Bài giảng tương tác**<br/>Thầy/cô soạn slide và hoạt động; em tự học hoặc học trực tiếp. | *Giáo viên:* [Bài giảng](../apps/teacher/src/pages/Lessons.tsx), [Soạn bài giảng](../apps/teacher/src/pages/editor/LessonEditor.tsx)<br/>*Học sinh:* [Học](../apps/learner/src/pages/Learn.tsx), [Học một bài](../apps/learner/src/pages/LessonPage.tsx), [Gói bài học HTML5](../apps/learner/src/pages/PackagePage.tsx) | [packages/lesson-player](../packages/lesson-player), [packages/activity-engine](../packages/activity-engine), [contracts/lessons.ts](../packages/contracts/src/lessons.ts), [data/media](../packages/data/src/media) | [schema](../supabase/migrations/20261106000001_v2_schema.sql), [rpc](../supabase/migrations/20261106000003_v2_rpc.sql), [quan_li_tai_khoan](../supabase/migrations/20261224000001_v2_quan_li_tai_khoan.sql) | [pkg-sign](../supabase/functions/pkg-sign), [ai-gateway](../supabase/functions/ai-gateway), [grade](../supabase/functions/grade) | [KHO_ANH_AM_THANH](KHO_ANH_AM_THANH.md), [CONVENTIONS](CONVENTIONS.md) | [teacher](../e2e/teacher.spec.ts), [learner](../e2e/learner.spec.ts) |
| **Ngân hàng câu hỏi, gói câu hỏi**<br/>Soạn, nhập Word/Excel, chia sẻ, giao gói cho em luyện. | *Giáo viên:* [Ngân hàng câu hỏi](../apps/teacher/src/pages/ItemBank.tsx), [Kết quả một gói câu hỏi đã giao](../apps/teacher/src/pages/qpack/AssignTrack.tsx)<br/>*Học sinh:* [Gói câu hỏi được giao](../apps/learner/src/pages/qpack/QPackPage.tsx), [Làm gói câu hỏi](../apps/learner/src/pages/qpack/QPackRoom.tsx), [Kết quả gói câu hỏi](../apps/learner/src/pages/qpack/QPackResult.tsx) | [data/bank](../packages/data/src/bank), [data/qpack](../packages/data/src/qpack), [data/import](../packages/data/src/import), [contracts/items.ts](../packages/contracts/src/items.ts), [contracts/qpack.ts](../packages/contracts/src/qpack.ts) | [qpack](../supabase/migrations/20261202000001_v2_qpack.sql), [chia_se_cau_hoi](../supabase/migrations/20261226000001_v2_chia_se_cau_hoi.sql) | [grade](../supabase/functions/grade), [ai-gateway](../supabase/functions/ai-gateway) | [GOI_CAU_HOI](GOI_CAU_HOI.md), [CHIA_SE_CAU_HOI](CHIA_SE_CAU_HOI.md), [MAU_WORD](MAU_WORD.md), [PHASE7_QUESTION_BANK](PHASE7_QUESTION_BANK.md), [TV_NGAN_HANG](TV_NGAN_HANG.md) | [goi-cau-hoi](../e2e/goi-cau-hoi.spec.ts), [chia-se-cau-hoi](../e2e/chia-se-cau-hoi.spec.ts), [mau-word](../e2e/mau-word.spec.ts), [ngan-hang-chuyen-cho](../e2e/ngan-hang-chuyen-cho.spec.ts), [ngan-hang-dap-an](../e2e/ngan-hang-dap-an.spec.ts), [nhap-xuat](../e2e/nhap-xuat.spec.ts), [tu-luan-anh-giong-noi](../e2e/tu-luan-anh-giong-noi.spec.ts) |
| **Đọc hiểu**<br/>Bài đọc nhiều mức, câu hỏi theo bài, hỗ trợ đọc, đọc to. | *Giáo viên:* [Đọc hiểu](../apps/teacher/src/pages/dochieu/DocHieu.tsx), [In bài đọc](../apps/teacher/src/pages/dochieu/PassagePrint.tsx)<br/>*Học sinh:* [Làm gói câu hỏi](../apps/learner/src/pages/qpack/QPackRoom.tsx) | [data/dochieu](../packages/data/src/dochieu), [data/reading](../packages/data/src/reading), [activity-engine/reading](../packages/activity-engine/src/reading), [contracts/dochieu.ts](../packages/contracts/src/dochieu.ts) | [doc_hieu](../supabase/migrations/20261204000001_v2_doc_hieu.sql), [doc_hieu_cham_tay](../supabase/migrations/20261208000001_v2_doc_hieu_cham_tay.sql), [doc_hieu_ho_tro](../supabase/migrations/20261209000001_v2_doc_hieu_ho_tro.sql), [doc_hieu_dot2](../supabase/migrations/20261210000001_v2_doc_hieu_dot2.sql), [cach_doc](../supabase/migrations/20261211000001_v2_cach_doc.sql), [doc_hieu_dot3](../supabase/migrations/20261216000001_v2_doc_hieu_dot3.sql) | [grade](../supabase/functions/grade), [ai-gateway](../supabase/functions/ai-gateway) | [DOC_HIEU](DOC_HIEU.md) | [doc-hieu](../e2e/doc-hieu.spec.ts), [doc-hieu-dot2](../e2e/doc-hieu-dot2.spec.ts), [doc-hieu-dot3](../e2e/doc-hieu-dot3.spec.ts), [ho-tro-doc](../e2e/ho-tro-doc.spec.ts), [cach-doc](../e2e/cach-doc.spec.ts) |
| **Lớp trực tiếp, đố vui trên TV**<br/>Thầy/cô điều khiển, TV chiếu, em trả lời bằng máy hoặc thẻ giấy. | *Giáo viên:* [Trực tiếp](../apps/teacher/src/pages/LiveStart.tsx), [Thẻ giấy](../apps/teacher/src/pages/live/PaperCards.tsx), [Điều khiển lớp trực tiếp](../apps/teacher/src/pages/LiveControl.tsx), [Buổi đã dạy](../apps/teacher/src/pages/live/PastLives.tsx), [Kết quả một buổi đã dạy](../apps/teacher/src/pages/live/PastLives.tsx)<br/>*Học sinh:* [Vào lớp trực tiếp](../apps/learner/src/pages/LiveJoin.tsx), [Phòng học trực tiếp](../apps/learner/src/pages/LiveRoom.tsx)<br/>*TV:* [Màn hình lớp trực tiếp](../apps/present/src/Start.tsx) | [data/live](../packages/data/src/live), [contracts/live.ts](../packages/contracts/src/live.ts), [lesson-player/games.tsx](../packages/lesson-player/src/games.tsx), [teacher/lib/paperScan.ts](../apps/teacher/src/lib/paperScan.ts), [tools/live-relay](../tools/live-relay) | [realtime](../supabase/migrations/20261106000004_v2_realtime.sql), [live_screen](../supabase/migrations/20261126000001_v2_live_screen.sql) | – | [DO_VUI_TRUC_TIEP](DO_VUI_TRUC_TIEP.md), [TV_NGAN_HANG](TV_NGAN_HANG.md) | [do-vui](../e2e/do-vui.spec.ts), [tv-ngan-hang](../e2e/tv-ngan-hang.spec.ts) |
| **Ôn thi**<br/>Luyện kiểu Trạng Nguyên, VioEdu; giao theo vòng. | *Giáo viên:* [Ôn thi](../apps/teacher/src/pages/onthi/OnThiHome.tsx), [Đề ôn thi](../apps/teacher/src/pages/onthi/OnThiDetail.tsx), [Theo dõi bài ôn thi đã giao](../apps/teacher/src/pages/onthi/AssignDetail.tsx)<br/>*Học sinh:* [Ôn thi](../apps/learner/src/pages/onthi/OnThiHub.tsx), [Ôn thi được giao](../apps/learner/src/pages/onthi/OnThiAssigned.tsx), [Ôn thi theo kiểu](../apps/learner/src/pages/onthi/OnThiStyle.tsx), [Phòng ôn thi](../apps/learner/src/pages/onthi/OnThiRoom.tsx), [Kết quả ôn thi](../apps/learner/src/pages/onthi/OnThiResult.tsx), [Luyện một dạng câu](../apps/learner/src/pages/onthi/OnThiPractice.tsx) | [data/onthi](../packages/data/src/onthi), [contracts/onthi.ts](../packages/contracts/src/onthi.ts) | [on_thi](../supabase/migrations/20261129000001_v2_on_thi.sql), [on_thi_giao](../supabase/migrations/20261130000001_v2_on_thi_giao.sql), [on_thi_nhac](../supabase/migrations/20261207000001_v2_on_thi_nhac.sql) | [grade](../supabase/functions/grade) | [ON_THI](ON_THI.md), [CHINH_TA](CHINH_TA.md) | [on-thi](../e2e/on-thi.spec.ts) |
| **Trang học, ứng dụng ngoài**<br/>Nhúng trang web, nối app khác theo LTI 1.3 hoặc "Đăng nhập bằng OPEN-EDU". | *Giáo viên:* [Trang học](../apps/teacher/src/pages/pages/ClassPages.tsx), [Ứng dụng của tôi](../apps/teacher/src/pages/admin/ConnectApps.tsx), [Ứng dụng kết nối](../apps/teacher/src/pages/admin/ConnectApps.tsx), [Cửa vào ứng dụng ngoài](../apps/teacher/src/pages/pages/LtiAuth.tsx)<br/>*Học sinh:* [Ứng dụng học](../apps/learner/src/pages/connect/LtiApps.tsx), [Mở một ứng dụng](../apps/learner/src/pages/connect/PageView.tsx), [Mở một trang học](../apps/learner/src/pages/connect/PageView.tsx), [Cửa vào ứng dụng ngoài](../apps/learner/src/pages/connect/LtiAuth.tsx), [Cho phép ứng dụng ngoài](../apps/learner/src/pages/connect/KetNoi.tsx) | [data/pages](../packages/data/src/pages), [data/lti](../packages/data/src/lti), [data/connect](../packages/data/src/connect) | [connect](../supabase/migrations/20261117000002_v2_connect.sql), [lti](../supabase/migrations/20261120000001_v2_lti.sql), [embed_pages_xapi](../supabase/migrations/20261121000001_v2_embed_pages_xapi.sql), [page_tree](../supabase/migrations/20261123000002_v2_page_tree.sql), [ung_dung_rieng](../supabase/migrations/20261222000002_v2_ung_dung_rieng.sql) | [lti](../supabase/functions/lti) | [TRANG_HOC](TRANG_HOC.md), [UNG_DUNG_RIENG](UNG_DUNG_RIENG.md), [KET_NOI_LTI](KET_NOI_LTI.md), [LTI13_HUONG_DAN_KET_NOI](LTI13_HUONG_DAN_KET_NOI.md), [KET_NOI_APP_NGOAI](KET_NOI_APP_NGOAI.md) | [bridge-lti](../e2e/bridge-lti.spec.ts), [trang-con](../e2e/trang-con.spec.ts) |
| **Thảo luận**<br/>Bảng ý kiến và trò chuyện nhóm của lớp, chiếu được lên TV. | *Giáo viên:* [Thảo luận](../apps/teacher/src/pages/discuss/DiscussList.tsx), [Phòng thảo luận](../apps/teacher/src/pages/discuss/DiscussBoard.tsx), [Thảo luận trên TV](../apps/teacher/src/pages/discuss/DiscussTv.tsx)<br/>*Học sinh:* [Thảo luận](../apps/learner/src/pages/discuss/Discuss.tsx), [Phòng thảo luận](../apps/learner/src/pages/discuss/Discuss.tsx) | [data/discuss](../packages/data/src/discuss) | [discussions](../supabase/migrations/20261124000001_v2_discussions.sql), [discussion_chat](../supabase/migrations/20261124000002_v2_discussion_chat.sql) | – | [THAO_LUAN](THAO_LUAN.md) | [thao-luan](../e2e/thao-luan.spec.ts) |
| **Kĩ năng, bản đồ kiến thức**<br/>Yêu cầu cần đạt từng môn; em vững phần nào, hổng phần nào; bài ôn lại. | *Giáo viên:* [Danh mục kĩ năng](../apps/teacher/src/pages/SkillCatalog.tsx), [Kiến thức](../apps/teacher/src/pages/Heatmap.tsx), [Bản đồ kiến thức của lớp](../apps/teacher/src/pages/Heatmap.tsx)<br/>*Học sinh:* [Ôn lại chỗ hổng](../apps/learner/src/pages/Remediation.tsx) | [data/mastery](../packages/data/src/mastery), [data/catalog](../packages/data/src/catalog), [contracts/skills.ts](../packages/contracts/src/skills.ts), [contracts/skills-ct2018.ts](../packages/contracts/src/skills-ct2018.ts), [contracts/skills-toan.ts](../packages/contracts/src/skills-toan.ts) | [skills](../supabase/migrations/20261111000001_v2_skills.sql), [open_catalog](../supabase/migrations/20261124000005_v2_open_catalog.sql), [subjects_gdpt2018](../supabase/migrations/20261124000003_v2_subjects_gdpt2018.sql) | [grade](../supabase/functions/grade) | [STUDENT_PROFILE_API](STUDENT_PROFILE_API.md), [MO_NOI_DUNG](MO_NOI_DUNG.md) | [ban-do-mon](../e2e/ban-do-mon.spec.ts), [mo-noi-dung](../e2e/mo-noi-dung.spec.ts) |
| **Giao bài và kết quả**<br/>Mọi bài đã giao ở một nơi: tìm, xem kết quả, bảng điểm; giao mới, giao lại, rút lại, gửi link. | *Giáo viên:* [Giao bài & kết quả](../apps/teacher/src/pages/assign/GivenHome.tsx), [Giao bài mới](../apps/teacher/src/pages/assign/NewAssign.tsx), [Kết quả một bài giảng đã giao](../apps/teacher/src/pages/assign/Result.tsx)<br/>*Học sinh:* [Nhà (Hôm nay)](../apps/learner/src/pages/Home.tsx) | [data/tasks.ts](../packages/data/src/tasks.ts), [data/assignReport.ts](../packages/data/src/assignReport.ts), [data/otherReport.ts](../packages/data/src/otherReport.ts), [data/givenList.ts](../packages/data/src/givenList.ts), [data/assignPick.ts](../packages/data/src/assignPick.ts), [teacher/pages/assign](../apps/teacher/src/pages/assign), [data/practiceLog.ts](../packages/data/src/practiceLog.ts), [data/lessonWorks.ts](../packages/data/src/lessonWorks.ts), [data/gone](../packages/data/src/gone), [learner/components/Gone.tsx](../apps/learner/src/components/Gone.tsx), [teacher/components/ShareLink.tsx](../apps/teacher/src/components/ShareLink.tsx) | [assign_rounds](../supabase/migrations/20261123000001_v2_assign_rounds.sql), [rut_bai_da_giao](../supabase/migrations/20261229000002_v2_rut_bai_da_giao.sql), [chinh_ta_thong_ke](../supabase/migrations/20261231000001_v2_chinh_ta_thong_ke.sql), [bao_bai_moi_rut_bai](../supabase/migrations/20270101000001_v2_bao_bai_moi_rut_bai.sql), [bao_thu_hoi_de](../supabase/migrations/20270110000001_v2_bao_thu_hoi_de.sql) | – | [BAO_CAO_BAI_GIAO](BAO_CAO_BAI_GIAO.md), [CHIA_SE_LINK](CHIA_SE_LINK.md) | [bao-cao-bai-giao](../e2e/bao-cao-bai-giao.spec.ts), [chinh-ta-ket-qua](../e2e/chinh-ta-ket-qua.spec.ts), [rut-bai](../e2e/rut-bai.spec.ts), [bao-thu-hoi](../e2e/bao-thu-hoi.spec.ts), [chia-se-link](../e2e/chia-se-link.spec.ts), [bao-bai-moi](../e2e/bao-bai-moi.spec.ts) |
| **Đề kiểm tra**<br/>Ra đề từ tệp, từ ma trận, bản đặc tả hoặc tự chọn câu; in, làm trên máy, chấm tự luận. | *Giáo viên:* [Đề kiểm tra](../apps/teacher/src/pages/exam/ExamHome.tsx), [Tạo đề từ tệp](../apps/teacher/src/pages/exam/ExamFromFile.tsx), [Ma trận đề](../apps/teacher/src/pages/exam/MatrixEditor.tsx), [Ra đề mới](../apps/teacher/src/pages/exam/ExamBuilder.tsx), [Sửa đề](../apps/teacher/src/pages/exam/ExamBuilder.tsx), [In đề](../apps/teacher/src/pages/exam/ExamPrint.tsx), [Kết quả đề](../apps/teacher/src/pages/exam/ExamResults.tsx), [Thống kê bài kiểm tra](../apps/teacher/src/pages/exam/ExamStats.tsx)<br/>*Học sinh:* [Làm bài kiểm tra](../apps/learner/src/pages/exam/ExamPage.tsx) | [data/exam](../packages/data/src/exam), [data/export/examStatsXlsx.ts](../packages/data/src/export/examStatsXlsx.ts), [data/import](../packages/data/src/import), [contracts/exam.ts](../packages/contracts/src/exam.ts), [teacher/components/DocFiles.tsx](../apps/teacher/src/components/DocFiles.tsx) | [exam](../supabase/migrations/20261115000001_v2_exam.sql), [exam_essay](../supabase/migrations/20261206000001_v2_exam_essay.sql), [thong_ke_kiem_tra](../supabase/migrations/20270111000001_v2_thong_ke_kiem_tra.sql) | [grade](../supabase/functions/grade), [ai-gateway](../supabase/functions/ai-gateway) | [PHASE6_EXAM](PHASE6_EXAM.md), [DE_TU_TEP](DE_TU_TEP.md), [THONG_KE_KIEM_TRA](THONG_KE_KIEM_TRA.md) | [de-kiem-tra](../e2e/de-kiem-tra.spec.ts), [de-tu-tep](../e2e/de-tu-tep.spec.ts), [thong-ke-kiem-tra](../e2e/thong-ke-kiem-tra.spec.ts) |
| **Chế độ phòng thi**<br/>Toàn màn hình, nhắc và đếm khi em rời bài, tắt AI, chặn chép và dán. Bật ở đề kiểm tra, bài giao, ôn thi. | *Giáo viên:* [Sửa đề](../apps/teacher/src/pages/exam/ExamBuilder.tsx), [Kết quả đề](../apps/teacher/src/pages/exam/ExamResults.tsx), [Giao bài mới](../apps/teacher/src/pages/assign/NewAssign.tsx), [Kết quả một bài giảng đã giao](../apps/teacher/src/pages/assign/Result.tsx)<br/>*Học sinh:* [Làm bài kiểm tra](../apps/learner/src/pages/exam/ExamPage.tsx) | [data/guard](../packages/data/src/guard), [contracts/guard.ts](../packages/contracts/src/guard.ts), [learner/components/guard](../apps/learner/src/components/guard), [teacher/components/Guard.tsx](../apps/teacher/src/components/Guard.tsx), [ui/awayPass.ts](../packages/ui/src/awayPass.ts) | [phong_thi](../supabase/migrations/20270107000001_v2_phong_thi.sql) | [ai-gateway](../supabase/functions/ai-gateway) | [PHONG_THI](PHONG_THI.md) | [phong-thi](../e2e/phong-thi.spec.ts) |
| **Bài viết và chấm bài**<br/>Giao đề viết, chụp bài, AI gợi ý chấm, thầy/cô duyệt. | *Giáo viên:* [Bài viết](../apps/teacher/src/pages/assess/WorkTasks.tsx), [Chụp bài cả lớp](../apps/teacher/src/pages/assess/BatchUpload.tsx), [Chấm bài](../apps/teacher/src/pages/assess/Review.tsx), [Chấm một bài](../apps/teacher/src/pages/assess/Review.tsx), [Tiêu chí chấm](../apps/teacher/src/pages/assess/Rubrics.tsx), [Bài nộp & lưu trữ](../apps/teacher/src/pages/assess/Submissions.tsx)<br/>*Học sinh:* [Bài viết](../apps/learner/src/pages/WorkPage.tsx) | [data/assess](../packages/data/src/assess), [data/commentbank](../packages/data/src/commentbank), [data/luutru](../packages/data/src/luutru), [data/workImage.ts](../packages/data/src/workImage.ts), [contracts/assess.ts](../packages/contracts/src/assess.ts) | [assess](../supabase/migrations/20261111000002_v2_assess.sql), [luu_tru](../supabase/migrations/20261205000001_v2_luu_tru.sql) | [ai-grade](../supabase/functions/ai-grade) | [CHAM_BAI](CHAM_BAI.md), [LUU_TRU](LUU_TRU.md), [PHASE4_API](PHASE4_API.md) | [tu-cham](../e2e/tu-cham.spec.ts), [luu-tru](../e2e/luu-tru.spec.ts) |
| **Hộp nộp bài**<br/>Thu ảnh, PDF, ghi âm; tệp gốc nằm ở Google Drive của trường. | *Giáo viên:* [Hộp nộp bài](../apps/teacher/src/pages/nopbai/NopBai.tsx), [Một hộp nộp bài](../apps/teacher/src/pages/nopbai/HopNopBai.tsx)<br/>*Học sinh:* [Nộp bài](../apps/learner/src/pages/nopbai/NopBai.tsx), [Nộp vào một hộp](../apps/learner/src/pages/nopbai/NopBai.tsx) | [data/nopbai](../packages/data/src/nopbai), [data/gdrive](../packages/data/src/gdrive), [contracts/nopbai.ts](../packages/contracts/src/nopbai.ts) | [nop_bai](../supabase/migrations/20261226000002_v2_nop_bai.sql), [bao_bai_moi_rut_bai](../supabase/migrations/20270101000001_v2_bao_bai_moi_rut_bai.sql), [anh_len_drive](../supabase/migrations/20270102000001_v2_anh_len_drive.sql) | [nop-bai](../supabase/functions/nop-bai) | [NOP_BAI](NOP_BAI.md) | [nop-bai](../e2e/nop-bai.spec.ts), [bao-bai-moi](../e2e/bao-bai-moi.spec.ts) |
| **Hồ sơ học sinh**<br/>Kết quả, tiến bộ, ghi chép, linh vật của từng em. | *Giáo viên:* [Hồ sơ học sinh](../apps/teacher/src/pages/Students.tsx), [Hồ sơ một học sinh](../apps/teacher/src/pages/StudentProfile.tsx) | [data/profile.ts](../packages/data/src/profile.ts), [data/results](../packages/data/src/results), [contracts/profile.ts](../packages/contracts/src/profile.ts), [teacher/components/StudentResults.tsx](../apps/teacher/src/components/StudentResults.tsx) | [skills](../supabase/migrations/20261111000001_v2_skills.sql), [doc_hieu_cham_tay](../supabase/migrations/20261208000001_v2_doc_hieu_cham_tay.sql) | – | [STUDENT_PROFILE_API](STUDENT_PROFILE_API.md), [TT27_HO_SO](TT27_HO_SO.md) | [tt27-ho-so](../e2e/tt27-ho-so.spec.ts) |
| **Phân quyền**<br/>Mở, tắt chức năng và ứng dụng cho học sinh, giáo viên. | *Giáo viên:* [Phân quyền](../apps/teacher/src/pages/PhanQuyen.tsx) | [contracts/access.ts](../packages/contracts/src/access.ts), [data/access](../packages/data/src/access), [learner/lib/access.ts](../apps/learner/src/lib/access.ts) | [phan_quyen](../supabase/migrations/20261225000002_v2_phan_quyen.sql) | – | [PHAN_QUYEN](PHAN_QUYEN.md) | [phan-quyen](../e2e/phan-quyen.spec.ts) |
| **Phụ huynh**<br/>Gửi thông báo, nhắn tin, duyệt trước khi gửi, mã liên kết. | *Giáo viên:* [Phụ huynh](../apps/teacher/src/pages/parents/ParentHub.tsx)<br/>*Học sinh:* [Xem việc học của con](../apps/learner/src/pages/Parent.tsx), [Liên kết với con](../apps/learner/src/pages/parent/ParentLink.tsx), [Nhắn tin thầy/cô](../apps/learner/src/pages/parent/ParentChat.tsx) | [data/parenthub](../packages/data/src/parenthub), [contracts/parentHub.ts](../packages/contracts/src/parentHub.ts), [teacher/lib/parentTpl.ts](../apps/teacher/src/lib/parentTpl.ts) | [parent_hub_notify](../supabase/migrations/20261127000001_v2_parent_hub_notify.sql), [school](../supabase/migrations/20261113000002_v2_school.sql) | – | [PHU_HUYNH_THONG_BAO](PHU_HUYNH_THONG_BAO.md), [PHASE5_API](PHASE5_API.md) | [phu-huynh](../e2e/phu-huynh.spec.ts), [phu-huynh-thong-bao](../e2e/phu-huynh-thong-bao.spec.ts) |
| **Thông báo**<br/>Chuông trong app và thông báo đẩy trên điện thoại. | *Giáo viên:* [Cài đặt thông báo](../apps/teacher/src/pages/NotifySettings.tsx)<br/>*Học sinh:* [Thông báo](../apps/learner/src/pages/notify/NotifyPage.tsx) | [data/notify](../packages/data/src/notify), [data/webpush](../packages/data/src/webpush), [teacher/components/NotifyBell.tsx](../apps/teacher/src/components/NotifyBell.tsx), [learner/components/NotifyBell.tsx](../apps/learner/src/components/NotifyBell.tsx) | [parent_hub_notify](../supabase/migrations/20261127000001_v2_parent_hub_notify.sql), [bao_bai_moi_rut_bai](../supabase/migrations/20270101000001_v2_bao_bai_moi_rut_bai.sql) | [push](../supabase/functions/push) | [PHU_HUYNH_THONG_BAO](PHU_HUYNH_THONG_BAO.md) | [phu-huynh-thong-bao](../e2e/phu-huynh-thong-bao.spec.ts), [bao-bai-moi](../e2e/bao-bai-moi.spec.ts) |
| **Điểm danh**<br/>Chuyên cần hằng ngày, thống kê tuần và tháng, xuất nhập Excel, báo phụ huynh khi vắng. | *Giáo viên:* [Điểm danh](../apps/teacher/src/pages/assess/Attendance.tsx) | [data/attendance.ts](../packages/data/src/attendance.ts), [data/export/attendanceXlsx.ts](../packages/data/src/export/attendanceXlsx.ts), [contracts/assess.ts](../packages/contracts/src/assess.ts) | [assess](../supabase/migrations/20261111000002_v2_assess.sql) | – | [DIEM_DANH](DIEM_DANH.md), [PHASE4_API](PHASE4_API.md), [PHU_HUYNH_THONG_BAO](PHU_HUYNH_THONG_BAO.md) | [diem-danh](../e2e/diem-danh.spec.ts), [gv-tien-ich](../e2e/gv-tien-ich.spec.ts) |
| **Nhận xét TT27**<br/>Đánh giá phẩm chất, năng lực, môn học; ngân hàng câu nhận xét. | *Giáo viên:* [Nhận xét TT27](../apps/teacher/src/pages/assess/Tt27.tsx) | [data/notes](../packages/data/src/notes), [contracts/assess.ts](../packages/contracts/src/assess.ts) | [tt32_notes_bank](../supabase/migrations/20261125000001_v2_tt32_notes_bank.sql) | – | [TT27_HO_SO](TT27_HO_SO.md) | [tt27-ho-so](../e2e/tt27-ho-so.spec.ts) |
| **Thi đua**<br/>Khen, nhắc nhở, điểm tổ, bảng vinh danh. | *Giáo viên:* [Thi đua](../apps/teacher/src/pages/assess/Behavior.tsx), [Thống kê thi đua](../apps/teacher/src/pages/assess/BehaviorStats.tsx)<br/>*Học sinh:* [Xem việc học của con](../apps/learner/src/pages/Parent.tsx) | [data/behaviors.ts](../packages/data/src/behaviors.ts), [data/behaviorStats.ts](../packages/data/src/behaviorStats.ts), [data/engagement.ts](../packages/data/src/engagement.ts) | [assess](../supabase/migrations/20261111000002_v2_assess.sql), [mo_them_cai_dat](../supabase/migrations/20261230000001_v2_mo_them_cai_dat.sql) | – | [THI_DUA](THI_DUA.md), [QUAN_TRI](QUAN_TRI.md) | [thi-dua-thong-ke](../e2e/thi-dua-thong-ke.spec.ts), [cai-dat-them](../e2e/cai-dat-them.spec.ts) |
| **Đấu trường**<br/>Leo tháp, đấu 1–1, giải đấu, bảng xếp hạng, giấy khen, thống kê. | *Giáo viên:* [Đấu trường](../apps/teacher/src/pages/arena/ArenaHome.tsx), [Một giải đấu](../apps/teacher/src/pages/arena/CupDetail.tsx), [Giải đấu trên TV](../apps/teacher/src/pages/arena/CupTv.tsx), [Giấy khen](../apps/teacher/src/pages/arena/Certificates.tsx)<br/>*Học sinh:* [Chơi](../apps/learner/src/pages/Play.tsx), [Leo tháp](../apps/learner/src/pages/Tower.tsx), [Đấu 1–1](../apps/learner/src/pages/duel/DuelPage.tsx), [Giải đấu](../apps/learner/src/pages/arena/CupPage.tsx) | [data/arena](../packages/data/src/arena), [data/duel](../packages/data/src/duel), [contracts/arena.ts](../packages/contracts/src/arena.ts), [contracts/duel.ts](../packages/contracts/src/duel.ts) | [duels](../supabase/migrations/20261113000001_v2_duels.sql), [arena_cup](../supabase/migrations/20261126000002_v2_arena_cup.sql), [thong_ke_dau_truong](../supabase/migrations/20270113000001_v2_thong_ke_dau_truong.sql) | – | [DAU_TRUONG](DAU_TRUONG.md) | [dau-truong](../e2e/dau-truong.spec.ts), [thong-ke-dau-truong](../e2e/thong-ke-dau-truong.spec.ts) |
| **Sao, huy hiệu, linh vật, vườn lớp**<br/>Em học được sao và bông hoa, đổi linh vật, đổi đồ; cả lớp cùng nuôi cây. | *Giáo viên:* [Vườn lớp & huy hiệu](../apps/teacher/src/pages/rewards/ClassGarden.tsx), [Thống kê bông hoa](../apps/teacher/src/pages/rewards/BongHoa.tsx), [Tủ đồ, huy hiệu](../apps/teacher/src/pages/admin/quantri/DanhMuc.tsx)<br/>*Học sinh:* [Quà (hộ chiếu)](../apps/learner/src/pages/Passport.tsx), [Linh vật và tủ đồ](../apps/learner/src/pages/rewards/Shop.tsx), [Vườn lớp](../apps/learner/src/pages/garden/ClassGardenPage.tsx), [Tôi](../apps/learner/src/pages/Me.tsx)<br/>*TV:* [Vườn lớp trên TV](../apps/present/src/garden/GardenTv.tsx) | [data/rewards.ts](../packages/data/src/rewards.ts), [data/badges](../packages/data/src/badges), [data/flowers](../packages/data/src/flowers), [contracts/mascots.ts](../packages/contracts/src/mascots.ts), [contracts/linhvat.ts](../packages/contracts/src/linhvat.ts), [contracts/badges.ts](../packages/contracts/src/badges.ts), [ui/mascots](../packages/ui/src/mascots), [ui/outfits](../packages/ui/src/outfits), [ui/badges](../packages/ui/src/badges), [ui/garden](../packages/ui/src/garden) | [rewards](../supabase/migrations/20261113000009_v2_rewards.sql), [linh_vat_moi](../supabase/migrations/20261128000002_v2_linh_vat_moi.sql), [linh_vat_cua_em](../supabase/migrations/20261228000001_v2_linh_vat_cua_em.sql), [garden_tv](../supabase/migrations/20261122000002_v2_garden_tv.sql), [thong_ke_bong_hoa](../supabase/migrations/20270109000001_v2_thong_ke_bong_hoa.sql) | – | [PHASE6_REWARDS](PHASE6_REWARDS.md), [LINH_VAT](LINH_VAT.md), [BONG_HOA](BONG_HOA.md) | [linh-vat](../e2e/linh-vat.spec.ts), [vuon-lop-tv](../e2e/vuon-lop-tv.spec.ts), [bong-hoa](../e2e/bong-hoa.spec.ts) |
| **Báo cáo của trường**<br/>Kết quả theo lớp, khối, cả trường; tải Excel. | *Giáo viên:* [Báo cáo](../apps/teacher/src/pages/admin/Reports.tsx), [Bản đồ kiến thức của khối](../apps/teacher/src/pages/admin/GradeMap.tsx) | [data/school/reports.ts](../packages/data/src/school/reports.ts) | [school](../supabase/migrations/20261113000002_v2_school.sql), [tong_quan_nhanh](../supabase/migrations/20261223000001_v2_tong_quan_nhanh.sql) | – | [PHASE5_API](PHASE5_API.md) | [teacher](../e2e/teacher.spec.ts) |
| **Xuất, nhập dữ liệu**<br/>Excel, VnEdu, Google Classroom, tệp mẫu. | *Giáo viên:* [Xuất / nhập dữ liệu](../apps/teacher/src/pages/bridge/BridgePage.tsx) | [data/export](../packages/data/src/export), [data/school/accounts.ts](../packages/data/src/school/accounts.ts) | [external_ids](../supabase/migrations/20261117000003_v2_external_ids.sql) | – | [CAU_NOI_VNEDU_CLASSROOM](CAU_NOI_VNEDU_CLASSROOM.md) | [nhap-xuat](../e2e/nhap-xuat.spec.ts), [bridge-lti](../e2e/bridge-lti.spec.ts) |
| **Trang quản trị**<br/>Đổi giao diện, chữ, thực đơn, nội dung toàn trường, mẫu chung; hoàn tác, thùng rác. | *Giáo viên:* [Bảng quản trị](../apps/teacher/src/pages/admin/quantri/BangQuanTri.tsx), [Nội dung toàn trường](../apps/teacher/src/pages/admin/quantri/NoiDung.tsx), [Giao diện](../apps/teacher/src/pages/admin/quantri/GiaoDien.tsx), [Mẫu dùng chung](../apps/teacher/src/pages/admin/quantri/MauChung.tsx), [Nhật ký, thùng rác](../apps/teacher/src/pages/admin/quantri/NhatKy.tsx), [Cài đặt trường](../apps/teacher/src/pages/admin/CaiDatTruong.tsx) | [contracts/site.ts](../packages/contracts/src/site.ts), [data/site](../packages/data/src/site), [tools/chu-goc.mjs](../tools/chu-goc.mjs) | [trang_quan_tri](../supabase/migrations/20261227000001_v2_trang_quan_tri.sql), [mo_them_cai_dat](../supabase/migrations/20261230000001_v2_mo_them_cai_dat.sql) | – | [QUAN_TRI](QUAN_TRI.md) | [quan-tri](../e2e/quan-tri.spec.ts), [cai-dat-them](../e2e/cai-dat-them.spec.ts) |
| **Lưu trữ, sao lưu**<br/>Dung lượng, dọn bài cũ, tải bản sao lưu, nối Google Drive, chuyển ảnh bài làm sang Drive. | *Giáo viên:* [Lưu trữ](../apps/teacher/src/pages/admin/Storage.tsx) | [data/storage.ts](../packages/data/src/storage.ts), [data/luutru](../packages/data/src/luutru), [contracts/storage.ts](../packages/contracts/src/storage.ts), [data/gdrive](../packages/data/src/gdrive), [data/workFiles.ts](../packages/data/src/workFiles.ts) | [luu_tru](../supabase/migrations/20261205000001_v2_luu_tru.sql), [maintenance](../supabase/migrations/20261106000006_v2_maintenance.sql), [anh_len_drive](../supabase/migrations/20270102000001_v2_anh_len_drive.sql) | [nop-bai](../supabase/functions/nop-bai), [kho-anh](../supabase/functions/kho-anh) | [LUU_TRU](LUU_TRU.md), [VAN_HANH](VAN_HANH.md), [NOP_BAI](NOP_BAI.md) | [luu-tru](../e2e/luu-tru.spec.ts) |
| **Cài đặt riêng của thầy/cô**<br/>Khối ưu tiên và lựa chọn riêng, theo tài khoản sang máy khác. | *Giáo viên:* [Cài đặt cá nhân](../apps/teacher/src/pages/PersonalSettings.tsx) | [data/prefs](../packages/data/src/prefs), [teacher/lib/focusGrade.tsx](../apps/teacher/src/lib/focusGrade.tsx) | [user_prefs_skills](../supabase/migrations/20261124000004_v2_user_prefs_skills.sql) | – | [KHOI_UU_TIEN](KHOI_UU_TIEN.md) | [khoi-uu-tien](../e2e/khoi-uu-tien.spec.ts) |
| **Học khi mất mạng**<br/>Tải bài về máy, làm xong có mạng thì tự gửi. | *Học sinh:* [Học khi mất mạng](../apps/learner/src/pages/Downloads.tsx) | [data/offline](../packages/data/src/offline), [learner/offline](../apps/learner/src/offline) | [offline](../supabase/migrations/20261115000020_v2_offline.sql) | – | [PHASE6_OFFLINE](PHASE6_OFFLINE.md) | [chong-mat-du-lieu](../e2e/chong-mat-du-lieu.spec.ts), [cap-nhat-ban-moi](../e2e/cap-nhat-ban-moi.spec.ts) |

### Hàm máy chủ

| Hàm | Để làm gì |
|---|---|
| [grade](../supabase/functions/grade) | Chấm câu trả lời, đề, ôn thi, gói câu hỏi |
| [ai-gateway](../supabase/functions/ai-gateway) | Soạn câu hỏi, gợi ý, đọc to bằng AI |
| [ai-grade](../supabase/functions/ai-grade) | AI chấm bài viết |
| [school-admin](../supabase/functions/school-admin) | Tạo, khoá tài khoản, cấp mật khẩu |
| [lti](../supabase/functions/lti) | Nối ứng dụng ngoài (LTI 1.3) |
| [nop-bai](../supabase/functions/nop-bai) | Nhận tệp, cất vào Google Drive |
| [kho-anh](../supabase/functions/kho-anh) | Chuyển ảnh bài làm sang Google Drive, mở ảnh đã chuyển |
| [google-tasks](../supabase/functions/google-tasks) | Việc từ Google Tasks |
| [push](../supabase/functions/push) | Thông báo đẩy lên điện thoại |
| [pkg-sign](../supabase/functions/pkg-sign) | Tải gói HTML5 lên kho tệp |

## 6. Sửa mã nguồn cho an toàn

Quy ước viết mã: [CONVENTIONS.md](CONVENTIONS.md). Đưa lên web: [TRIEN_KHAI_VERCEL.md](TRIEN_KHAI_VERCEL.md). Vận hành: [VAN_HANH.md](VAN_HANH.md).

1. **Lấy mã về, chạy thử bản demo.** `pnpm install`, rồi `pnpm dev:teacher` hoặc `pnpm dev:learner`. Bản demo có dữ liệu mẫu, không đụng tới dữ liệu thật.
2. **Tạo nhánh riêng** trước khi sửa. Đẩy lên nhánh `main` là web thật tự cập nhật.
3. **Tìm đúng tệp** bằng mục 2, 4, 5 ở trên. Chữ trên màn hình: tìm nguyên câu trong thư mục `apps`.
4. **Chạy kiểm tra:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, và `pnpm e2e` với bài kiểm tra của tính năng vừa sửa.
5. **Đẩy lên GitHub.** GitHub chạy kiểm tra, Vercel dựng lại ba app trong vài phút.

| Đụng tới | Phải làm thêm |
|---|---|
| Cách chấm, mức thành thạo, lời dặn AI chấm, LTI, thông báo đẩy | `node tools/sync-scoring.mjs` rồi triển khai lại hàm máy chủ liên quan |
| `supabase/functions` | Triển khai lại hàm đó ([VAN_HANH.md](VAN_HANH.md) mục 3). GitHub không tự làm |
| Cơ sở dữ liệu | Viết tệp SQL **mới** trong `supabase/migrations`, thêm bài kiểm tra trong `supabase/tests/database`, rồi quản trị chạy trong Supabase → SQL Editor. Không sửa tệp cũ đã chạy |
| App học sinh | Giữ mã tải đầu dưới 170 KB: `node tools/check-budget.mjs --dist apps/learner/dist --budget 170` |
| Thêm, bớt trang | Ghi vào `tools/so-do/du-lieu.mjs`, chạy `node tools/so-do/tao.mjs` để sơ đồ này đúng |

Không đưa lên GitHub: mật khẩu, khoá bí mật, tệp `.env.local`, danh sách học sinh thật, sách có bản quyền.
