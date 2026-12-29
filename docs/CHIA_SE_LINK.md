# Chia sẻ link bài đã giao (Zalo, tin nhắn, QR)

Thầy/cô lấy link mở **thẳng** bài trong app học sinh để dán vào nhóm Zalo của lớp, gửi riêng từng em / phụ huynh,
hoặc chiếu mã QR lên bảng.

## Ở đâu có nút "Chia sẻ link"
| Trang (app GV) | Bài | Link |
| --- | --- | --- |
| Giao bài & kết quả › *Tuỳ chọn* của mỗi bài, trang kết quả của bài + thông báo "Đã giao…" | Bài giảng · Gói HTML5 · Gói câu hỏi / Đọc hiểu | `/bai/<id bài giảng>` · `/goi/<id gói>` · `/goi-cau-hoi/<id bài giao>` |
| Giao bài & kết quả › kết quả gói câu hỏi | Gói câu hỏi / Đọc hiểu | `/goi-cau-hoi/<id bài giao>` |
| Đề kiểm tra (đề đã xuất bản) | Đề kiểm tra | `/kiem-tra/<id đề>` |
| Ôn thi › Giao bài ôn (danh sách + trang tiến độ) | Bài ôn thi nhiều vòng | `/on-thi/giao/<id bài giao>` |
| Bài viết (giao bài viết) | Bài viết | `/bai-viet/<id bài>` |

Hộp chia sẻ có: link + **Sao chép link**; **tin nhắn mẫu** sửa được (tên bài, hạn nộp, cài đặt, link, cách đăng nhập) +
**Sao chép tin nhắn**; **Chia sẻ qua ứng dụng…** (điện thoại: mở hộp chia sẻ của máy, chọn Zalo); **mã QR**;
**Gửi riêng từng em** — tin nhắn cho *học sinh* hoặc *phụ huynh*, kèm tên đăng nhập của em (không bao giờ kèm mật khẩu).

## Học sinh bấm link
- Chưa đăng nhập → trang đăng nhập → đăng nhập xong **vào thẳng bài** (đường dẫn nhớ trong `sessionStorage`, khóa `oe.from`,
  nên không mất khi trang tải lại; chỉ nhận đường dẫn trong app — `apps/learner/src/lib/deepLink.ts`).
- Mở trong trình duyệt của Zalo: lần đầu phải đăng nhập (Zalo dùng trình duyệt riêng). Gợi ý trong hộp chia sẻ:
  *⋯ → Mở bằng trình duyệt* để lần sau vào nhanh.
- Bài chưa mở / không giao cho em → trang bài báo như cũ ("chưa mở", "không tìm thấy").
- Xem trước link trong Zalo / Messenger: thẻ `og:*` ở `apps/learner/index.html`; ảnh `og:image` lấy địa chỉ đầy đủ từ
  `VITE_LEARNER_URL` lúc dựng (plugin `oe-og-base` trong `apps/learner/vite.config.ts`).

## Mã
- `apps/teacher/src/components/ShareLink.tsx` — `assignLink`, `groupMessage`, `personalMessage`, `ShareLinkButton`, `ShareLinkDialog`.
- Kiểm thử: `e2e/chia-se-link.spec.ts`.
- Không cần SQL, không cần triển khai lại Edge Function.
