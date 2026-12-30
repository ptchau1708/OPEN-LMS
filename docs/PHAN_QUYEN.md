# Phân quyền dùng chức năng và ứng dụng (SQL 44)

Chọn học sinh được vào phần nào, giáo viên được dùng mục nào. **Mặc định mọi thứ đều mở**, chỉ phần nào thầy/cô tắt mới đóng.

App giáo viên → nhóm **Lớp và học sinh** → **Phân quyền**.

| Ai đặt | Đặt được gì |
|---|---|
| Quản trị | Học sinh từng lớp, học sinh cả trường, từng giáo viên |
| Giáo viên chủ nhiệm | Học sinh lớp mình: mọi chức năng, ứng dụng, trang học |
| Giáo viên cùng dạy | Học sinh lớp đó, nhưng chỉ với ứng dụng và trang học **mình thêm** |

## Cho học sinh
Mỗi dòng có ba nút:
- **Cả lớp**: em nào cũng vào được.
- **Một số em…**: đánh dấu những em được vào, bấm **Lưu**. Dùng khi chỉ cho nhóm này dùng app, hoặc riêng một em tạm nghỉ chơi.
- **Tắt**: cả lớp không vào được. Ô, nút của phần đó biến mất trên máy em; mở bằng đường dẫn cũ thì thấy *Phần này thầy/cô chưa mở cho em*.

| Phần | Tắt thì |
|---|---|
| Đấu trường | Hết Leo tháp, Đấu 1–1, giải đấu; thẻ **Chơi** ẩn đi |
| Ôn thi tự luyện | Em không tự chọn bài. **Bài ôn thi thầy/cô giao vẫn làm được** |
| Thảo luận | Em không đọc, không viết trong phòng, không nhận thông báo của phòng |
| Nộp bài | Em không thấy hộp nộp bài, không gửi được bài vào hộp. Bài đã nộp vẫn còn ở phía thầy/cô |
| Ứng dụng học | Ẩn cả góc: trang học và mọi ứng dụng ngoài |
| Bản đồ tự học | Thẻ **Học** ẩn đi. **Bài được giao vẫn làm được** |
| Vườn lớp; Linh vật, tủ đồ | Ẩn trang; em vẫn nhận sao và hoa |
| Gợi ý bằng AI | Em vẫn có gợi ý soạn sẵn khi làm sai |
| Nói thay gõ | Hết nút *Nói để viết* ở câu tự luận, bài viết. Em vẫn gõ, gửi ảnh được. Nên tắt khi cần chấm chính tả |
| Từng ứng dụng ngoài | Em không thấy và không mở được ứng dụng đó |
| Từng trang học | Em không thấy trang đó và các trang con của nó |

Mở nhanh đúng dòng cần chọn: bấm **Ai được vào** ở *Ứng dụng của tôi*, *Ứng dụng kết nối* hoặc *Trang học*.

Em mới vào lớp theo mức chung của lớp: đang *Cả lớp* hoặc *Cả lớp trừ vài em* thì em mới vào được; đang *Tắt* rồi mở cho vài em thì em mới chưa vào được. Hộp chọn có ghi rõ.
Chuyển lớp thì em theo mức của lớp mới; lựa chọn riêng của em được giữ.

## Quản trị: cả trường và giáo viên
- **Học sinh cả trường** → **Tắt**: mọi lớp đều tắt, chủ nhiệm không tự mở lại được (dòng đó ghi *Quản trị đang tắt*).
- **Giáo viên**: *Mọi giáo viên*, *Một số…* hoặc *Tắt* cho từng mục (tự thêm ứng dụng, trợ giúp AI, trực tiếp, đề kiểm tra…).
  Mục đã tắt biến khỏi thanh bên và ô tìm nhanh; mở bằng đường dẫn thì thấy *Quản trị chưa mở mục này*.
- Luôn mở với giáo viên: Tổng quan, Lớp học, Hồ sơ học sinh, Giao bài & kết quả, Chấm bài, Phân quyền, Cài đặt. Quản trị luôn dùng được mọi mục.
- Tắt **Tự thêm ứng dụng** chỉ chặn việc thêm mới. Muốn dừng app đã thêm: *Ứng dụng kết nối* → **Tắt**.
- Tắt **Phụ huynh** thì giáo viên đó không đọc được tin phụ huynh nhắn. Cân nhắc trước khi tắt.

## Khi nào có tác dụng
Máy học sinh, giáo viên cập nhật khi mở lại app, quay lại tab, hoặc chậm nhất 5 phút. Ứng dụng ngoài **đang mở sẵn** có thể còn dùng được tới khi em đóng
nó, vì phiên bên trong app đó do app giữ.

## Cài đặt (một lần)
1. Supabase → **SQL Editor** → dán `supabase/migrations/20261225000002_v2_phan_quyen.sql` (**SQL 44**) → **Run**. Chạy lại được. Cần SQL 1–42.
2. Triển khai lại Edge Function `lti` để máy chủ kiểm tra quyền trước khi mở ứng dụng LTI:
   `npx supabase@latest functions deploy lti --project-ref <ref> --no-verify-jwt --use-api`. Bản mới chạy được cả khi chưa có SQL 44.
3. Đưa bản app mới lên Vercel (học sinh và giáo viên). Chưa chạy SQL 44 thì mọi thứ mở như cũ, trang Phân quyền báo cần chạy SQL 44.

## Mã
- Cách tính, danh sách chức năng: `packages/contracts/src/access.ts` (khớp hàm `v2._access_off`).
- CSDL: bảng `access_rules`; `my_access`, `access_board`, `access_switch`, `access_pick`, `can_use`, `can_open_page`, `lti_may_open`; trigger `phan_quyen` trên các bảng.
- Dữ liệu: `packages/data/src/access/`. App giáo viên: `apps/teacher/src/pages/PhanQuyen.tsx`, thuộc tính `feature` trong `lib/nav.ts`. App học sinh: `apps/learner/src/lib/access.ts`.
- Thêm một chức năng mới: thêm vào `STUDENT_FEATURES` / `TEACHER_FEATURES`, gắn `feature` cho mục trên thanh bên (hoặc thêm dòng trong `lib/access.ts`), và nếu cần máy chủ chặn thì thêm bảng vào danh sách trigger bằng một SQL mới.
- Kiểm thử: `supabase/tests/database/phan_quyen.test.sql`, `packages/data/src/__tests__/{phanQuyen,lti}.test.ts`, `e2e/phan-quyen.spec.ts`.
