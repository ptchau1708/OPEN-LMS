# Chấm chính tả câu trả lời gõ chữ

Dùng cho câu Tiếng Việt mà em gõ câu trả lời: **Điền ngắn** và **Điền vào đoạn văn** (không có sẵn từ để kéo). Có ở Ôn thi, gói câu hỏi,
bài đọc, bài giảng. Câu **Trả lời viết** thì máy soát lỗi giúp thầy/cô, không tự trừ điểm.

## Bốn cách chấm
| Cách chấm | Đáp án *nguồn*, em gõ *nguồng* | Đáp án *Hà Nội*, em gõ *hà nội* | Dùng khi |
|---|---|---|---|
| **Bình thường** (như trước nay) | Sai | Đúng | Không cần xét viết hoa |
| **Chấm chặt** | Sai | Sai | Câu luyện chính tả, tên riêng |
| **Sai thì nửa điểm** | Nửa điểm | Nửa điểm | Em hiểu bài nhưng viết chưa đúng |
| **Bỏ qua lỗi** | Trọn điểm | Trọn điểm | Chỉ kiểm tra hiểu bài |

- Ba cách sau đều cho em thấy *Sai chính tả* kèm chữ viết sai gạch chân. Đáp án chỉ hiện khi bài cho xem đáp án.
- Máy coi là *đúng ý, sai chính tả* khi em nhầm dấu thanh, dấu mũ, các cặp dễ lẫn (s/x, ch/tr, d/gi/r, l/n, c/k, g/gh, ng/ngh, n/ng cuối,
  c/t cuối, i/y, hỏi/ngã), gõ thừa hoặc thiếu một chữ cái (tiếng từ 4 chữ cái), viết liền hai tiếng, hoặc viết hoa sai. Khác hơn thế là sai.
- Ô chỉ điền một phụ âm (*s* hay *x*) thì không có *đúng ý, sai chính tả*: khác đáp án là sai.
- Câu nhiều chỗ trống: tính từng chỗ rồi cộng lại.
- Viết hoa hay không ở chữ đầu câu trả lời đều được, trừ khi đáp án là tên riêng. Dấu đặt kiểu cũ và kiểu mới (*hòa*, *hoà*) đều đúng.

## Chọn ở đâu
- **Cả bài luyện Ôn thi**: lúc *Tạo bài từ tệp Word*, hoặc *Kết quả → Sửa bài luyện* → **Chấm chính tả câu gõ chữ**.
- **Cả gói câu hỏi, bài đọc**: ở phần cài đặt khi giao (trang Giao bài mới), hoặc *Sửa* bài đã giao.
- **Từng câu**: lúc soạn câu trong Ngân hàng câu hỏi hoặc bài giảng (môn Tiếng Việt) → **Chấm chính tả**.

Cách chọn cho cả bài thay cho cách chọn ở từng câu. Để *Theo từng câu* thì mỗi câu theo cách riêng. Đổi cách chấm chỉ có tác dụng với các lần nộp sau đó;
điểm đã có giữ nguyên.

Ôn thi kiểu Trạng Nguyên vốn cho điểm trọn hoặc không. Khi chọn *Sai thì nửa điểm*, câu chỉ sai chính tả được nửa số điểm của câu.

## Câu Trả lời viết: máy soát, thầy/cô quyết định
Ở trang kết quả của bài, bấm **Chấm bài**, dưới bài viết của em có danh sách chữ nghi sai kèm lí do và chữ gợi ý. Bấm **Đưa vào nhận xét** để chép sang lời nhận xét cho em.
Máy soát được: tiếng không có trong tiếng Việt, sai luật *c/k, g/gh, ng/ngh*, thiếu dấu thanh, chữ gần giống chữ trong đáp án mẫu, quên viết hoa đầu câu, quên dấu cuối câu.
Máy **không** biết từ viết đúng mà dùng sai nghĩa (*chuyện* với *truyện*), và có thể báo nhầm tên nước ngoài.

## Kĩ thuật
- Luật so chữ: `packages/activity-engine/src/shared/spelling.ts` (`judgeText`, `spellingScore`, `withSpelling`, `spellIssues`). Tệp thuần, được chép sang
  `supabase/functions/_shared` bằng `node tools/sync-scoring.mjs`, nên máy chủ và bản demo chấm như nhau.
- Lưu ở đâu: từng câu trong đáp án (`item_keys.key.spelling`); bài luyện `onthi_sets.spelling`; bài giao gói câu hỏi `assignments.settings.spelling`. Giá trị `strict`, `half`, `ignore`; bỏ trống là bình thường.
- Học sinh không đọc được `key`; kết quả trả về có `spelling = { mode, words, only }`.
- Ô chọn: `components/SpellingPick.tsx` (cả bài), `shared/SpellingField.tsx` (từng câu).
- Kiểm thử: `spelling.test.ts`, `onthi.test.ts`, `qpack.test.ts`, `chinh_ta_thong_ke.test.sql`, `e2e/chinh-ta-ket-qua.spec.ts`.

## Cài đặt
1. Supabase → SQL Editor: chạy **SQL 53** `supabase/migrations/20261231000001_v2_chinh_ta_thong_ke.sql` (chạy lại nhiều lần được).
2. Chạy `trien-khai-ham.bat` để máy chủ chấm theo cách mới (hàm `grade`).

Chưa làm hai bước này thì app vẫn chấm như cũ.
