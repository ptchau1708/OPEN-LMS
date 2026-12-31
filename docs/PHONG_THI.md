# Chế độ phòng thi

Thầy/cô bật cho từng đề kiểm tra, từng bài giao. Em làm bài toàn màn hình; mở tab khác, ứng dụng khác thì máy nhắc em và ghi lại cho thầy/cô;
gợi ý AI tắt; không chép và dán.

## Chặn được gì, không chặn được gì
Trang web **không khoá được máy**. Trình duyệt không cho trang nào cấm mở tab mới, nên chế độ này phát hiện, nhắc và ghi lại.

| Việc | Máy làm gì |
|---|---|
| Thoát toàn màn hình | Che bài, có nút vào lại |
| Mở tab khác, ứng dụng khác, bấm sang cửa sổ hay thanh bên khác | Che bài, nhắc em khi quay lại, ghi lúc nào và bao lâu |
| Đóng bài rồi vào lại | Ghi lại |
| Gợi ý AI của app | Tắt, chặn ở cả máy chủ |
| Chọn chữ ở đề, chép, dán, kéo thả, chuột phải, in, dịch trang | Chặn |
| Dùng điện thoại hay máy tính khác | **Không biết được** |
| Chụp màn hình, tiện ích AI cài trong trình duyệt, người ngồi cạnh nhắc | **Không biết được** |

Bài quan trọng nên làm ở lớp, có thầy/cô trông, và khoá máy bằng tính năng có sẵn:
- **iPad, iPhone**: *Cài đặt → Trợ năng → Truy cập được hướng dẫn* → bật, đặt mật mã. Mở bài, bấm nút sườn (hoặc nút Home) ba lần → *Bắt đầu*.
- **Android**: *Cài đặt → Bảo mật → Ghim ứng dụng* (có máy ghi *Ghim màn hình*) → bật, chọn hỏi mã PIN khi bỏ ghim. Mở bài, vào màn hình ứng dụng gần đây, bấm biểu
  tượng ứng dụng → *Ghim*.
- **Chromebook của trường**: quản trị đặt trang làm bài thành ứng dụng **kiosk** trong Google Admin.
- **Máy tính Windows**: *Cài đặt → Tài khoản → Người dùng khác* → thiết lập **kiosk**.

Tên mục có thể khác một chút tuỳ đời máy.

## Thầy/cô bật ở đâu
| Chỗ | Mặc định |
|---|---|
| Đề kiểm tra → Ra đề / Soạn | Đề mới **bật sẵn** |
| Giao bài (bài giảng, gói câu hỏi, bài đọc, gói HTML5), Ôn thi → Giao | **Tắt sẵn** |
| Bài đã giao → Sửa | Giữ như lúc giao |

Bài, đề đã có từ trước không tự đổi. Nhân bản đề, giao lại bài thì giữ lựa chọn của bản gốc.

- **Khi em rời bài**: *Chỉ nhắc em và ghi lại* (mặc định), hoặc *Rời quá 3 / 5 / 10 lần thì máy thu bài*. Bài giảng, gói HTML5 không có nộp bài nên không có lựa chọn này.
- **Cho em bấm nghe đọc đề**: bật sẵn. Đây là đọc đề thành tiếng, không phải AI làm hộ.

## Đếm thế nào
- Rời dưới 2 giây (bấm nhầm) không tính. Bài vẫn hiện nhưng em bấm ra ngoài: tính sau 3 giây, máy cảm ứng 10 giây (thông báo, bàn phím hay làm trang mất tiêu điểm).
- Khoá máy, đổi ứng dụng làm trang ẩn hiện vài lượt liền nhau: một lần.
- Mở máy ảnh, chọn tệp, hộp xin quyền micro **không tính** là rời bài. Máy vẫn ghi thời gian; quá 3 phút thì báo thầy/cô.
- Tải lại trang, mất mạng, bấm nhầm nút lùi rồi vào lại trong 10 giây: không tính, bài và số lần đều còn. Mất mạng thì số lần giữ trong máy em, có mạng gửi sau.
- Máy tắt màn hình **có tính**, vì trang không phân biệt được với mở ứng dụng khác. App giữ màn hình sáng khi máy cho phép.
- Bài không tính giờ: nghỉ từ 30 phút trở lên là *Nghỉ rồi làm tiếp*, không tính.
- iPhone không cho trang web mở toàn màn hình: em làm bình thường, vẫn đếm lần rời; kết quả ghi *Máy không bật được toàn màn hình*. iPad thoát toàn màn hình khi bàn phím hiện
  cũng như vậy.

Máy không trừ điểm. Thầy/cô hỏi em trước khi kết luận.

## Xem ở đâu
Trang kết quả của đề, bài giao, ôn thi: *Rời bài 2 lần, tổng 1 phút 20 giây* ở dòng của từng em; bấm vào để xem từng lần lúc nào, làm gì, bao lâu. Tệp Excel, CSV có cùng nội dung.

## Khi nào AI tắt
Em đang làm một bài bật chế độ này thì gợi ý tắt ở **mọi nơi** trong app, kể cả mở bài khác ở tab hay máy khác. Tắt tới khi em nộp; bài giảng, gói HTML5 thì tới khi em học xong hoặc 10 phút
không thấy em. Tắt *nghe đọc đề* thì giọng đọc của máy chủ cũng tắt. Gói câu hỏi bật chế độ này thì luôn không có gợi ý, dù cài đặt gói cho gợi ý.

## Cài đặt (quản trị)
1. Supabase → **SQL Editor** → dán `supabase/migrations/20270107000001_v2_phong_thi.sql` (**SQL 60**, cần SQL 1–58) → **Run**. Chạy lại nhiều lần được. (Không có SQL 59.)
2. Chưa chạy thì bài vẫn giao, vẫn làm như trước; bật chế độ này sẽ báo *cần chạy SQL 60*.
3. Hàm `ai-gateway` triển khai lại thì em thấy lời báo rõ hơn khi gợi ý bị tắt. Chưa triển khai thì máy chủ vẫn chặn AI ở bước trừ lượt (`v2.ai_quota_take`).

## Mã nguồn
- `packages/contracts/src/guard.ts`: cấu hình, sự kiện, `countGuard`.
- `packages/data/src/guard/`: `watch.ts` (đếm lần rời, mã thuần), `book.ts` (sổ trong máy em), `text.ts` (câu chữ), `demo.ts`, `supabase.ts`, `hooks.ts`.
- App học sinh `apps/learner/src/components/guard/`: `useWorkGuard.ts`, `WorkGuard.tsx` (tấm che), `antiCopy.ts`, `fullscreen.ts`, `GuardNote.tsx`.
- App giáo viên `apps/teacher/src/components/Guard.tsx`: `GuardField` (công tắc), `GuardCell`, `GuardTimeline`.
- `packages/ui/src/awayPass.ts`: `holdAway()`. Chỗ nào mở hộp của máy (micro, máy ảnh) thì gọi trước để không bị tính là rời bài. Ô chọn tệp tự nhận.
- SQL 60: cột `guard` ở `assignments`, `exams`, `onthi_assignments`; bảng `guard_events`, `guard_seen` (không ai đọc, ghi thẳng); `guard_state`, `guard_log`, `guard_report`, `guard_ai_off`.
  `guard_log` chỉ thêm và kéo dài thời gian; không đổi loại, không xoá, không rút ngắn. Giờ lấy theo máy chủ, sai quá thì kéo về khoảng làm bài.
- Kiểm thử: `packages/data/src/__tests__/phongThi.test.ts`, `phongThiSupabase.test.ts`, `supabase/tests/database/phong_thi.test.sql`, `e2e/phong-thi.spec.ts`.
