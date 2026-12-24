# Ảnh, âm thanh, giọng đọc và gói HTML5 (SQL 42)

SQL 42 tạo hai kho trên Supabase Storage. Cả hai **công khai**: ai có địa chỉ tệp thì xem được, nhưng không liệt kê được.
**Không tải ảnh học sinh hay giấy tờ lên đây.** Ảnh bài làm của các em vẫn ở kho riêng `submissions`.

| Kho | Chứa gì | Giới hạn mỗi tệp |
|---|---|---|
| `noi-dung` | Ảnh, âm thanh của bài giảng và câu hỏi; `giong-doc/` do máy chủ tạo | 10 MB |
| `goi-html5` | Gói HTML5, SCORM, H5P đã giải nén | 50 MB (cả gói ≤ 150 MB, 1.500 tệp) |

Gói Supabase Free có 1 GB lưu trữ cho cả dự án: gói HTML5 nhiều video sẽ nhanh đầy. Xem ở Dashboard → Usage.

## Ảnh và âm thanh
- Ở mọi ô ảnh (slide, câu hỏi, thẻ kéo thả, điểm chạm, tranh tô…) có nút **Tải ảnh** (dán ảnh bằng Ctrl+V cũng được). Ảnh tự thu nhỏ trước khi gửi.
- Ô âm thanh có **Ghi âm giọng tôi** và **Tải tệp âm thanh**: thầy/cô đọc mẫu, nghe lại rồi dùng. Có bản ghi thì app luôn phát bản ghi.
- Bản chạy thử lưu ảnh ngay trong trình duyệt, tối đa khoảng 400 KB mỗi ảnh.

## Giọng đọc khi máy không có tiếng Việt
Nhiều máy Windows và Android cũ không có giọng đọc tiếng Việt. Khi đó app nhờ Edge Function `ai-gateway` (việc `speak`) đọc thay:
mỗi câu tạo **một lần**, cất vào kho, các lần sau và các em khác nghe lại từ kho. Máy có sẵn giọng thì không dùng tới.

Cài đặt: chạy SQL 42, triển khai lại `ai-gateway`. Dùng luôn khoá AI đang có (`OPENROUTER_API_KEY` hoặc `GEMINI_API_KEY`).

| Secret (Supabase → Edge Functions → Secrets) | Mặc định | Ý nghĩa |
|---|---|---|
| `AI_SPEAK` | bật | đặt `off` để tắt hẳn |
| `AI_DAILY_LIMIT_SPEAK` | 80 | số câu **mới** mỗi người mỗi ngày |
| `AI_DAILY_LIMIT_SPEAK_SCHOOL` | 600 | số câu **mới** cả trường mỗi ngày |
| `AI_SPEAK_MODEL`, `AI_SPEAK_VOICE` | `gemini-3.8-flash-lite-tts`, `Kore` | mô hình và giọng |

- Mỗi câu mới tính tiền theo bảng giá của nhà cung cấp AI. Đặt mức chi tối đa trong tài khoản đó.
- Hết lượt, tắt hoặc mất mạng: nút loa báo máy chưa đọc được, bài nghe nhắc em nhờ thầy/cô đọc giúp.
- Chữ cần đọc được gửi tới nhà cung cấp AI: chỉ là nội dung bài, không kèm tên hay tài khoản của em.
- Đổi giọng rồi mà muốn đọc lại từ đầu: xoá thư mục `giong-doc` trong kho `noi-dung`.

## Gói HTML5
Thầy/cô bấm **Nhập gói HTML5…** trong Bài giảng, chọn tệp `.zip` / `.h5p` là xong. Muốn vậy quản trị cài **một lần**:

1. Vercel → **Add New → Project** → chọn cùng kho GitHub → **Root Directory** = `content-host` → **Framework Preset: Other**.
2. Thêm biến `SUPABASE_URL` = `https://<ref>.supabase.co` → **Deploy**. Mở `https://<dự án mới>.vercel.app/launcher.js` thấy mã là được.
3. Ở dự án **học sinh** và **giáo viên**: thêm biến `VITE_CONTENT_ORIGIN` = `https://<dự án mới>.vercel.app` → **Redeploy** cả hai.

Vì sao cần dự án riêng: gói là mã của bên ngoài nên phải chạy ở địa chỉ khác địa chỉ của app (`content-host/README.md`).
Chưa cài thì nút tải lên ghi rõ lí do; cách cũ (nhập địa chỉ gói đã đặt nơi khác) vẫn dùng được.
Bỏ gói khỏi danh sách thì các tệp trong kho cũng được xoá.

## Mã
`packages/data/src/media/` (tải lên, giọng đọc, gói) · `packages/activity-engine/src/shared/media.tsx` (nút tải ảnh, ghi âm) ·
`packages/ui/src/speech.ts` · `supabase/functions/ai-gateway/speak.ts` · `content-host/api/goi.mjs`.
Kiểm thử: `packages/data/src/__tests__/{taiKhoan,giongDoc}.test.ts`, `packages/activity-engine/src/shared/speech.test.ts`.
⚠ Giọng đọc và gói HTML5 chưa chạy thử với dịch vụ thật.
