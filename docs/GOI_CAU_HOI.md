# Gói câu hỏi — tải lên, giao cho học sinh ôn luyện

Gói câu hỏi = **một tên** (chủ đề / bài / nhóm bài) + **1–3 mạch kiến thức** (lấy từ danh mục mạch kiến thức của môn, lớp)
+ **một nhóm câu** của Ngân hàng câu hỏi. Câu trong gói vẫn là câu của ngân hàng: dùng riêng cho bài giảng, trò chơi trực tiếp,
Đấu trường, Ôn thi… như trước (gói chỉ giữ danh sách id câu, không chép câu).

## Thầy/cô

### Tạo gói
1. **Tải câu lên thành gói** — Ngân hàng câu hỏi → *Thêm nhanh nhiều câu* (dán đề, Word, Excel, quét ảnh, AI, gõ nhanh) →
   màn hình soát. Ô **“Lưu thành một gói câu hỏi”** bật sẵn khi các câu cùng môn, cùng lớp (nhập lẫn nhiều môn / lớp thì tự bật).
   Đặt tên gói, chọn 1–3 mạch (★ = gợi ý theo kĩ năng của câu) → *Lưu n câu + gói câu hỏi* → *Giao gói … cho học sinh*.
   Lưu thêm câu trong cùng màn hình soát thì gói tự cập nhật.
2. **Gom câu có sẵn** — thẻ *Câu hỏi*: tích chọn câu → *Tạo gói / giao cho học sinh* → đặt tên, mạch, sắp thứ tự câu,
   bỏ câu, thêm câu từ ngân hàng → *Lưu gói* hoặc *Lưu và giao cho học sinh*.
3. Thẻ **Gói câu hỏi** (`/ngan-hang?xem=goi`): danh sách gói theo bộ lọc môn / lớp — *Giao*, *Sửa*, *Xoá*
   (gói đang được giao không xoá được; xoá gói không xoá câu).

### Tải lên bằng tệp mẫu (nhanh nhất)
- **Mẫu Excel** (Thêm nhanh → Từ tệp Excel / Word → *Tải mẫu Excel*): cột *Đáp án đúng* (máy chấm), **Hướng dẫn / gợi ý cách làm**,
  **Lời giải chi tiết** (Alt + Enter để xuống dòng trong ô), **Tên gói**, **Mạch kiến thức** (1–3 mạch, ngăn bằng `;`).
  Tên gói ghi ở dòng đầu của gói, các dòng dưới để trống là cùng gói; một tệp nhiều gói được. Mẫu có sẵn một gói Toán 5 (6 câu, đủ 6 loại).
  Cột cũ *Gợi ý*, *Giải thích* vẫn đọc được.
- **Mẫu Word gói câu hỏi** (*Tải mẫu Word gói câu hỏi*): dòng `Tên gói: …`, `Mạch kiến thức: …`, `Môn:`, `Lớp:` rồi các câu
  `Câu N:` + lựa chọn + `Đáp án:` + `Hướng dẫn:` + `Lời giải:` (các bước ở dòng dưới). Mẫu có hai gói ví dụ. Mẫu Word đủ các dạng:
  mọi câu ví dụ cũng có `Hướng dẫn:` và `Lời giải:`.
- Dán văn bản cũng nhận các dòng trên (nút *Dùng đề mẫu* có ví dụ).
- Màn hình soát: mục **Gói ghi trong tệp** liệt kê từng gói (tên, số câu, mạch đã đối chiếu với danh mục — mạch không có trong
  danh mục được báo để chọn lại), bỏ tích để không tạo gói đó, *Sửa tên, mạch*. Câu không ghi tên gói dùng ô
  “Lưu … thành một gói” như trước. Bấm *Lưu n câu + k gói câu hỏi*.

### Chia sẻ
Gói để riêng cho người tạo; bấm **Chia sẻ** thì thầy cô khác giao và xem được, không sửa, không xoá (`docs/CHIA_SE_CAU_HOI.md`, SQL 45).

### Lọc khi ngân hàng nhiều
- Thẻ **Gói câu hỏi**: môn, lớp (bộ lọc chung) + tìm theo tên / mạch / ghi chú / người tạo, mạch kiến thức (bấm chip mạch ở
  một gói cũng lọc), người tạo (gói của tôi / từng thầy cô), đang được giao / chưa giao, số câu (dưới 10 · 10–20 · 21–40 · trên 40),
  sắp xếp (mới sửa · tên A→Z · nhiều câu · giao nhiều). Hiện “n/m gói”, nút *Bỏ lọc*.
- Thẻ **Câu hỏi** (lọc thêm): mạch kiến thức (theo kĩ năng của câu), có đủ gợi ý + lời giải / chưa có gợi ý / chưa có lời giải,
  thuộc gói nào / chưa thuộc gói nào.
- Trang Giao bài mới: khi có hơn 5 gói thì có ô tìm (tên, mạch, môn; gõ không dấu cũng được) trên danh sách chọn gói.

### Hướng dẫn / gợi ý và lời giải của từng câu
- **Hướng dẫn / gợi ý cách làm** (`item.hint`): chỉ nhắc cách làm, **không ghi đáp án**. Máy dò gợi ý lộ đáp án
  (`hintLeak`: chữ đáp án đúng của câu chọn / điền, hoặc “đáp án là …”) và nhắc ở ô soạn, màn hình soát, danh sách câu.
- **Đáp án / lời giải chi tiết** (`item.explanation`): viết từng bước, xuống dòng được.
- Nhập nhanh: dòng `Gợi ý:` / `Hướng dẫn:` / `Cách làm:` và `Lời giải:` / `Lời giải chi tiết:` / `Hướng dẫn giải:` / `Giải thích:` /
  `Bài giải:` — nội dung cùng dòng hoặc **nhiều dòng ngay sau** (giữ xuống dòng; dòng lời giải đừng bắt đầu bằng `A.`, `a)`, `Đáp số:`).
  Excel: cột *Hướng dẫn / gợi ý cách làm*, *Lời giải chi tiết*.
- Sửa ngay ở màn hình soát (mục *Hướng dẫn & lời giải* dưới mỗi câu) hoặc khi soạn câu.

### Giao gói (Giao bài mới → *Gói câu hỏi*)
| Cài đặt | Giá trị | Mặc định |
|---|---|---|
| Thời gian làm bài (cho cả bài, mỗi lần làm) | 1–180 phút hoặc không giới hạn; hết giờ máy tự nộp | 20 (gợi ý theo số câu) |
| Số lần làm | 1 lần · 5 lần · nhiều lần (không giới hạn) · tùy chọn 2–50 | 5 |
| Cho xem gợi ý cách làm | có / không | có |
| Chấm chính tả câu gõ chữ (gói Tiếng Việt) | theo từng câu · chấm chặt · sai thì nửa điểm · bỏ qua lỗi ([CHINH_TA.md](CHINH_TA.md)) | theo từng câu |
| Cho xem đáp án + lời giải | không cho xem · sau mỗi lần nộp · **trước lần làm cuối** · khi đã hết lượt hoặc hết hạn | trước lần làm cuối |

Cùng các mục chung: lớp, cả lớp / từng em, mở lúc, hạn nộp, quá hạn (vẫn làm / khóa). Sửa cài đặt sau khi giao: nút *Sửa* trong *Tuỳ chọn* của bài hoặc ở trang kết quả. **Giao lại** mở trang Giao bài mới, điền sẵn gói và cách làm cũ.

**Trước lần làm cuối**: khi em chỉ còn 1 lượt (tính cả lượt thầy/cô cho thêm) thì xem được đáp án + lời giải, rồi làm lần cuối.
Bài chỉ 1 lượt: không chọn được (dùng “khi đã hết lượt”). Không giới hạn lượt: như “sau mỗi lần nộp”. Quá hạn: luôn xem được
(trừ “không cho xem”).

### Kết quả gói (`/giao-bai/goi/:id`, mở từ Bài đã giao hoặc Bảng điểm)
Từng em: số lần (đã làm / được làm, +lượt thêm), điểm cao nhất, lần gần nhất, trạng thái; *Xem bài* (từng lần, từng câu kèm đáp án,
gợi ý, lời giải); *Cho làm thêm* (+1 lượt). Từng câu: tỉ lệ đúng (lần làm tốt nhất của mỗi em), bấm để xem câu + lời giải.
*Xuất Excel*: trang “Từng em” và “Từng câu”. *Tuỳ chọn* của bài trong danh sách hiện điểm cao nhất từng em.
Gói có câu gắn **kĩ năng đọc** (`kn:`): thêm phần *Kĩ năng đọc* — tỉ lệ đúng từng kĩ năng của cả lớp, bảng từng em,
**gợi ý nhóm cần hỗ trợ** (dưới 50%) kèm cách giúp; Excel thêm trang “Kĩ năng đọc” (SQL 34, docs/DOC_HIEU.md › Hỗ trợ đọc).
Gói có bài đọc bật luyện đọc to / hướng dẫn đọc / sơ đồ ý (SQL 35, docs/DOC_HIEU.md › Đợt 2): thêm phần **Đọc to** (nghe bản
ghi, chấm tiếng đọc sai → tiếng đúng/phút, ngắt nghỉ, diễn cảm, nhận xét) và **Ghi chép đọc** (dự đoán, ý chính, sơ đồ ý, câu hỏi
em tự đặt); nhóm cần hỗ trợ có nút *Bật bản dễ + hỗ trợ nghe cho nhóm này*. Khi giao, thời gian ít hơn mức em đọc chậm cần
(theo độ dài bài đọc) thì nhắc và gợi ý số phút.
**Cách cho em đọc** (SQL 36, docs/DOC_HIEU.md › Cách cho em đọc): gói có bài đọc thì khi giao chọn *Theo bài đọc · Đọc có hướng
dẫn · Đọc có hỗ trợ · Đọc độc lập (như kiểm tra) · Tùy chỉnh* cho cả lớp, thêm nhóm riêng, giữ / bỏ cách đọc riêng trong hồ sơ em;
trang kết quả có thẻ *Cách cho em đọc* (mỗi cách bao nhiêu em) và nút *Đổi cách đọc*.

## Học sinh
- Trang Hôm nay có nhiệm vụ “n câu · m phút · điểm cao nhất · còn k lượt”; thông báo *Bài mới* mở thẳng bài.
- `/goi-cau-hoi/:id`: tên, mạch, cách làm bài (số câu, thời gian, số lượt, gợi ý, hạn), câu nói về lúc được xem đáp án,
  nút *Bắt đầu / Làm tiếp / Làm lại*, *Xem đáp án và lời giải* (khi được xem), các lần đã làm.
- Phòng làm bài (`/lam`): **làm hết rồi nộp** — đồng hồ cho cả bài (hoặc đếm thời gian đã làm), bảng câu để nhảy qua lại,
  nút **Gợi ý** (khi bài cho xem), tự lưu từng câu, hết giờ tự nộp (thử lại giãn dần khi mất mạng).
- Kết quả (`/ket-qua/:attemptId`): điểm **thang 10**, đúng / chưa đúng / bỏ trống, điểm cao nhất; xem lại từng câu —
  đáp án + **lời giải chi tiết** chỉ khi được xem.
- **Sửa các câu chưa đúng** (còn lượt, có câu đúng và câu chưa đúng): lượt mới `/lam?sua=<lần trước>` điền sẵn các câu đã đúng,
  mở ngay câu chưa đúng đầu tiên; nút *Làm lại từ đầu* vẫn còn. Câu đọc hiểu có bằng chứng: bấm *Gợi ý* thấy “Câu trả lời ở đoạn N”.

## Chấm điểm
Thang 10: mỗi câu có chấm được `10 / số câu chấm được` điểm, **có điểm từng phần** (ghép cặp, nhiều ý…: theo tỉ lệ đúng).
Câu không chấm (vẽ, ghi âm, bình chọn) không tính điểm; làm rồi coi như đúng. Câu chưa làm xong là bỏ trống. Làm tròn 1 chữ số.
Câu **"Trả lời viết"** (`OPEN_RESPONSE`, thầy/cô chấm) có tính điểm: nộp xong là *chờ chấm* (`pending` trong kết quả từng câu,
không tính đúng / sai), thầy/cô chấm 0 · ¼ · ½ · ¾ · trọn điểm.
- **Gửi ảnh**: tối đa 3 ảnh mỗi câu, máy em thu nhỏ còn cạnh dài 1400 px (một trang vở kín chữ khoảng 300–350 KB), nằm ở kho `doc-to` thư mục `hs/<em>/`. Câu chỉ có ảnh vẫn là đã làm, chờ chấm.
  `response` = `{ text, photos?: string[], voice?: true }`. Ảnh em chọn rồi bỏ, hoặc bài đã xoá hẳn: dọn ở *Quản trị → Lưu trữ* (SQL 54).
- **Nói để viết**: bộ nghe của trình duyệt (Chrome, Edge, Safari), app không giữ tiếng nói. `packages/ui/src/dictation.tsx` + `joinSpoken` (đọc “dấu chấm” thành dấu, viết hoa đầu câu).
  Có dùng thì `voice: true`, thầy/cô thấy *Có đoạn nói thay gõ*. Tắt cho em, cho lớp: *Phân quyền → Nói thay gõ*.
- Cùng hai cách này ở câu viết trong bài giảng; phần tự luận của đề kiểm tra và bài viết gõ chữ có thêm nút nói. Hàm máy chủ `grade` phải triển khai lại để nhận câu chỉ có ảnh.
Câu gõ chữ Tiếng Việt có thể chấm chính tả riêng: [CHINH_TA.md](CHINH_TA.md).
Nộp xong, kết quả từng câu ghi vào `learning_events` để tính vào Tổng quan, Kiến thức, báo cáo trường (SQL 53, [BAO_CAO_BAI_GIAO.md](BAO_CAO_BAI_GIAO.md)).
Mã: `packages/data/src/qpack/scoring.ts › qpackGrade` (demo) = `supabase/functions/grade/qpack.ts` (server) — sửa thì sửa cả hai.

### Chấm tay — SQL 33
- Trang theo dõi bài giao: cột *Trạng thái* có *Chờ chấm N câu*; nút **Chấm bài** mở sẵn câu chờ chấm. Mỗi câu có ô chấm:
  câu viết → 0 · ¼ · ½ · ¾ · trọn điểm (kèm *Ý cần có*); câu máy chấm → *Tính đúng / Tính sai / ¼ ½ ¾*; nhận xét cho em
  (≤ 1000 kí tự); *Bỏ điểm đã chấm / Về kết quả máy chấm*. Lưu xong chuyển sang câu chờ chấm tiếp theo.
- RPC `v2.qpack_grade_items(p_attempt, p_grades)` (thầy/cô của lớp / người giao / quản trị; chỉ bài đã nộp; câu phải thuộc bài;
  điểm 0–1, làm tròn bội ¼) → tính lại điểm, đúng / sai / bỏ trống / chờ chấm bằng `v2._qpack_rescore`
  (= `applyItemGrades` ở TS). Lần làm, kết quả, báo cáo có thêm `pending`. Excel *Từng em* có cột *Câu chờ chấm*.
- HS: trang kết quả có *Chờ thầy/cô chấm N*, câu chờ chấm ghi "Thầy/cô sẽ đọc và chấm câu này", câu có nhận xét hiện ô
  *Thầy/cô nhận xét*.

### Em làm nhiều lần: chấm một lần là xong — SQL 65
Chạy `supabase/migrations/20270112000001_v2_cham_mot_luot.sql` (chạy lại nhiều lần không sao). Chưa chạy thì app vẫn dùng được, nhưng số câu chờ chấm còn cộng dồn mọi lần.
- **Lần đã chấm** = có ít nhất một câu viết thầy/cô chấm và không còn câu nào chờ. Có một lần như vậy thì cả bài hết chờ, ghi `gradedNo` (lần mới nhất đã chấm).
- Chưa lần nào chấm đủ: `pending` = số câu của lần **ít câu chờ nhất** (chấm xong lần đó là xong).
- Câu máy chấm mà thầy/cô sửa lại không tính là đã chấm câu viết. Lần em bỏ trống câu viết cũng không tính là đã chấm.
- Điểm của bài vẫn là lần cao nhất như cũ, không đổi điểm đã lưu.
- Luật: `writtenCount`, `writtenMark` (`packages/data/src/qpack/scoring.ts`) = `v2._qpack_written_graded`, `v2._qpack_mark`. Sửa thì sửa cả hai.
  Kiểm thử: `__tests__/nhieuLuot.test.ts`, `supabase/tests/database/cham_mot_luot.test.sql`, `e2e/xem-bai-lam.spec.ts`.

## Kĩ thuật
- Kiểu dữ liệu: `packages/contracts/src/qpack.ts` (`QPack`, `QPackSettings`, `qpackCanReveal`, `qpackAllowed`, `hintLeak`…).
- Dịch vụ: `packages/data/src/qpack/` — `DemoQPackService` (localStorage, khóa `qpack.*`) và `SupabaseQPackService` (RPC `qpack_*`).
  Bài giao nằm trong `assignments` chung: `targetType: 'qpack'`, `targetId` = id gói, cài đặt ở `qpack` (cột `settings`).
- SQL 28 (`supabase/migrations/20261202000001_v2_qpack.sql`): bảng `qpacks`, `qpack_attempts`, `qpack_answers`, `qpack_grants`
  (RLS bật, HS/GV không đọc thẳng — chỉ qua RPC security definer); trigger kiểm gói có thật + chuẩn hoá cài đặt;
  thông báo giao bài mở `/goi-cau-hoi/<id bài giao>`. Kiểm thử: `supabase/tests/database/qpack.test.sql` (56).
- Nộp bài: Edge Function `grade` `{ action: 'qpack-finalize', attemptId }` chấm bằng service role rồi ghi `qpack_record_results`
  (chỉ service role). Câu gửi cho HS không có đáp án, không có lời giải; gợi ý chỉ khi bài cho xem.
- Giao diện: GV `apps/teacher/src/pages/qpack/` (`packs.tsx`, `AssignTrack.tsx`), màn hình soát `itembank/Review.tsx`;
  HS `apps/learner/src/pages/qpack/` (`QPackPage`, `QPackRoom`, `QPackResult`).
- Nhập tệp: `DraftItem.pack` (`{ title, topics }`) do `textParser.ts` (dòng Tên gói / Mạch kiến thức, chia gói), `template.ts`
  (cột Tên gói / Mạch kiến thức) gắn; `qpackResolveTopics` đối chiếu mạch với danh mục; màn hình soát nhóm theo tên gói.
  Mẫu: `buildTemplateXlsx`, `buildPackTemplateDocx`, `buildWordTemplateDocx`.
- Kiểm thử: `packages/data/src/__tests__/qpack.test.ts`, `importText.test.ts` (17b), `importFiles.test.ts`, `wordTemplate.test.ts`,
  `e2e/goi-cau-hoi.spec.ts`.

## Triển khai
1. Supabase → SQL Editor: chạy `28_goi-cau-hoi.sql` (và `33_doc-hieu-cham-tay.sql` cho câu viết + chấm tay).
   Chấm chính tả, tính vào Kiến thức và Tổng quan: SQL 53 `supabase/migrations/20261231000001_v2_chinh_ta_thong_ke.sql`.
   Làm bài ở chế độ phòng thi (toàn màn hình, đếm lần rời, luôn tắt gợi ý): SQL 60, [PHONG_THI.md](PHONG_THI.md).
2. `trien-khai-ham.bat` (Edge Function `grade` có thêm `qpack-finalize`).
3. Đẩy mã lên GitHub (`day-len-github.bat`) → Vercel tự dựng lại hai app; mở app bấm Ctrl+Shift+R.
