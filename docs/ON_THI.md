# Ôn thi — luyện các dạng câu kiểu Trạng Nguyên và Đấu trường VioEdu

Hai trang luyện trong app học sinh. Bài luyện có thể **hiện cho cả khối tự luyện**, hoặc **chỉ dùng để giao** cho lớp / từng em theo chuỗi vòng (mục *Giao bài ôn* bên dưới):

- **Ôn thi Trạng Nguyên** (mặc định Tiếng Việt): mỗi câu 10 điểm, câu nhiều ý phải **đúng hết** mới được điểm, bảng câu để nhảy qua lại, mức đạt mặc định 80% (30 câu → 240/300).
- **Ôn thi Đấu trường VIOEDU** (mặc định Toán): mỗi câu 1 điểm, sai không trừ, **mỗi lần một câu** có nút *Bỏ qua* (hết lượt đầu máy đưa em quay lại câu đã bỏ), thanh nhịp thời gian, nhãn "(Có thể chọn nhiều đáp án)", câu Đúng – Sai nhiều ý tính điểm lũy tiến.

Chỉ mô phỏng **dạng câu và cách chấm**. Không chép đề, cấu trúc vòng thi, tên trò chơi, hình ảnh hay logo của các sân chơi. Các câu mẫu trong chế độ demo do OPEN-EDU tự soạn.

## Học sinh

| Đường dẫn | Nội dung |
|---|---|
| `/on-thi` | Cổng: hai thẻ Trạng Nguyên / VIOEDU (lối vào ở ô "Ôn thi" trang Nhà và dải trên trang Chơi) |
| `/on-thi/trang-nguyen`, `/on-thi/vioedu` | Danh sách bài luyện của khối em (khóa theo thứ tự nếu thầy/cô bật), Luyện theo dạng, bảng xếp hạng |
| `/on-thi/:kieu/bai/:setId` | Màn quy định (kiểu Trạng Nguyên có ô gõ thử chữ có dấu, báo Caps Lock) → phòng làm bài (tự lưu, hết giờ tự nộp) |
| `/on-thi/:kieu/ket-qua/:attemptId` | Điểm, Đạt/Chưa đạt, thời gian, đúng/sai/bỏ qua, theo dạng câu, bảng xếp hạng, xem lại từng câu (đáp án + giải thích nếu thầy/cô cho xem) |
| `/on-thi/:kieu/dang/:type` | Luyện theo dạng: tối đa 10 câu cùng dạng (lấy từ các bài luyện đã mở cho khối), biết đúng sai ngay, không tính hạng |
| `/on-thi/giao/:id` | Bài được giao: đường các vòng (vòng 1 → 2 → …), vòng khóa ghi rõ lí do, số lượt còn lại, điểm cao nhất mỗi vòng. Thẻ bài được giao có ở trang Hôm nay, cổng Ôn thi và đầu trang từng kiểu |
| `/on-thi/:kieu/bai/:setId?giao=:id` | Làm một vòng của bài được giao (kết quả có nút *Về bài được giao*) |

Bảng xếp hạng: lần làm tốt nhất của mỗi em, xếp theo **điểm → thời gian → số câu sai**. Học sinh thấy 10 bạn đầu và vị trí của mình; thầy/cô tắt được.

## Thầy/cô (app giáo viên → Ôn thi)

1. **Tải tệp Word mẫu** (theo kiểu đang chọn): `mau-on-thi-trang-nguyen.docx` hoặc `mau-on-thi-vioedu.docx`. Mỗi tệp là **một bài luyện**.
2. Soạn câu theo đúng cách viết trong mẫu (mỗi câu "Câu N:" + "Dạng: …"), ghi "Môn:", "Lớp:" một lần ở đầu tệp.
3. **Tạo bài từ tệp Word** → chọn tệp (một, nhiều tệp, hoặc cả thư mục trên máy tính; mỗi tệp một bài) → soát từng câu (Sẵn sàng / Thiếu đáp án / Cần sửa) → đặt tên, thời gian, điểm mỗi câu, mức đạt, khóa thứ tự, bảng xếp hạng, cho xem đáp án → *Tạo bài luyện*. Câu được lưu vào Ngân hàng câu hỏi (nhãn `onthi:tn` / `onthi:vio`) theo đúng thứ tự trong tệp.
4. **Kết quả**: học sinh cả khối (người tạo bài / quản trị) hoặc lớp mình dạy; tỉ lệ đúng theo câu (tô cam 3 câu nhiều em sai nhất). *Sửa bài luyện*: đổi cài đặt, chọn cách **chấm chính tả** ([CHINH_TA.md](CHINH_TA.md)), sắp xếp / bỏ câu, thêm câu từ ngân hàng, lưu nháp.

### Cách viết các dạng mới trong tệp Word

```
Câu 7: Cho số thập phân 4,25. Mỗi nhận định sau đúng hay sai?
Dạng: Đúng – Sai nhiều ý
a) Chữ số 2 ở hàng phần mười.
b) 4,25 lớn hơn 4,3.
c) 4,25 = 4 + 0,25.
d) Làm tròn 4,25 đến hàng đơn vị được 5.
Đáp án: Đ, S, Đ, S
```
(hoặc ghi `(Đ)` / `(S)` ở cuối từng nhận định thay cho dòng Đáp án)

```
Câu 8: Xếp các từ vào đúng nhóm từ loại. Có từ không thuộc nhóm nào.
Dạng: Phân loại từ
Nhóm Danh từ: dòng sông, quyển sách
Nhóm Động từ: suy nghĩ, chạy nhảy
Thẻ nhiễu: và, nhưng
```
"Điền vào đoạn văn" có dòng `Kho từ:` thì học sinh **kéo từ vào chỗ trống**; không có thì học sinh **gõ** vào chỗ trống.

## Dạng câu mới / thay đổi

| Dạng | Thay đổi |
|---|---|
| `TRUE_FALSE_MULTI` (Đúng – Sai nhiều ý) | 2–6 nhận định, mỗi nhận định chọn Đúng/Sai. `correct` khi đúng hết; `score` lũy tiến với 4 ý: 0,2 / 0,4 / 0,65 / 1 (số ý khác 4: chia đều). Có trình soạn, in đề, đáp án dạng chữ, đọc từ Word. |
| `WORD_CLASSIFY` + `payload.distractors` | Thẻ nhiễu = thẻ không có trong `key.placement`; đúng khi để lại khay. Không bắt buộc xếp hết thẻ mới được nộp. Trình soạn có ô "Có thẻ nhiễu". |

## Giao bài ôn — vòng ôn liên tục (SQL 27)

Thầy/cô: **Ôn thi → Giao bài ôn** (hoặc nút *Giao* ở một bài luyện):

| Cài đặt | Ý nghĩa |
|---|---|
| Các vòng | Chuỗi bài luyện cùng kiểu, cùng khối (1–20 vòng), sắp xếp được. Bài luyện "chỉ dùng để giao" vẫn dùng được |
| Giao cho | Mỗi lớp mình dạy: *Cả lớp* (kể cả em vào lớp sau) hoặc *Chọn từng em* |
| Mở lúc / Hạn nộp | Trước giờ mở: HS thấy "Mở lúc …" nhưng chưa làm được. Hạn để trống = không hạn |
| Số lần mỗi vòng | 0 = không giới hạn. Thầy/cô bấm *Cho làm thêm* từng em (+1 lượt mỗi vòng) |
| Mở vòng sau khi | *Đạt vòng trước* (điểm cao nhất ≥ mức đạt) hoặc *Nộp vòng trước* |
| Sau hạn nộp | *Vẫn cho làm* (HS thấy "Quá hạn") hoặc *Khóa bài* (lần đang làm dở vẫn làm tiếp tới hết giờ) |
| Báo phụ huynh | Khi giao bài và khi con nộp mỗi vòng (cần lớp để chế độ chia sẻ "Bài được giao" = tự động) |

Chỉ tính các lần làm **thuộc bài giao** (lần làm tự luyện không tính). Trang **Tiến độ**: từng em × từng vòng (điểm cao nhất, đạt/chưa đạt, số lần), trạng thái, *Xem bài* (các lần nộp, mở từng câu kèm đáp án), *Cho làm thêm*, *Xuất Excel*. Người giao / quản trị thấy mọi em; thầy/cô khác chỉ thấy em lớp mình. Xoá bài giao: bài làm của HS vẫn giữ (thành lần tự luyện). Bài luyện đang là một vòng của bài giao thì không xoá được.

**Hộp Giao bài ôn**: *Thêm tất cả* bài luyện còn lại thành các vòng; mỗi vòng ghi mức đạt; *Chọn từng em* có *Chọn hết / Bỏ chọn* và số em đã chọn; hạn nhanh *+3 ngày / +1 tuần / +2 tuần / Không hạn* (20:00). Khi sửa bài đã có em làm mà bỏ / đổi thứ tự vòng → cảnh báo.

**Danh sách Bài đã giao**: trạng thái *Sắp mở / Đang mở / Quá hạn / Đã khóa*; **Nhân bản** = giữ các vòng + cài đặt, chọn lại lớp / em, mở từ bây giờ, hạn giữ khoảng cách như bài gốc (giao cho lớp khác hoặc tuần sau).

**Trang Tiến độ** (SQL 32):

| Chức năng | Ý nghĩa |
|---|---|
| Lọc | Trạng thái (Tất cả / Chưa làm / Đang ôn / Xong / Quá hạn – khóa), lớp (khi giao nhiều lớp) |
| Chọn nhiều em | Ô chọn từng dòng, chọn cả bảng, *Chọn em chưa xong* |
| **Nhắc nhở** | Nút *Nhắc em chưa xong (n)* hoặc nhắc các em đã chọn: HS nhận thông báo "Thầy/cô nhắc: …" (`hs-han-bai`), phụ huynh nhận "… chưa xong bài ôn thi" (`ph-han-bai`) nếu bài bật báo phụ huynh. Chỉ nhắc em đang làm được (đang mở / quá hạn vẫn cho làm); mỗi em cách nhau ít nhất 30 phút; dòng ghi "Đã nhắc …" |
| Cho làm thêm 1 lượt | Cho nhiều em cùng lúc (mỗi vòng +1 lượt) |
| **Gia hạn riêng** | Hạn riêng cho các em đã chọn (em vắng, ốm…): em làm được tới hạn riêng kể cả khi bài đã khóa với cả lớp; HS thấy "Thầy/cô gia hạn cho em tới …". *Bỏ hạn riêng* về hạn chung. Bài không hạn thì không cần gia hạn |
| Tổng hợp từng vòng | Dòng cuối bảng: số em đã làm / đạt, điểm trung bình và cao nhất (điểm cao nhất của mỗi em) |
| Xuất Excel | Thêm cột *Hạn riêng* |

**Nhắc hạn tự động** (19:00 hằng ngày, cùng lần nhắc bài giảng): bài ôn thi hết hạn (theo hạn của từng em) trước hết ngày mai mà em chưa xong mọi vòng → nhắc HS và phụ huynh, mỗi em một lần cho mỗi hạn.

**Rút lại, Xoá** (SQL 54): ở trang tiến độ của bài giao và ở *Bài đã giao*. Rút là ẩn với mọi lớp được giao, giữ kết quả, **Hiện lại cho HS** lúc nào cũng được; em đang làm dở một vòng vẫn nộp được vòng đó. Xoá thì mất bài giao, bài làm của em tính vào luyện tự do. Chỉ người giao và quản trị làm được.

Trang *Giao bài mới* có ô *Ôn thi* mở thẳng hộp này. Bài ôn đã giao nằm chung trong *Giao bài & kết quả*.

Quy tắc mở vòng có hai bản giống nhau: TS `assignProgress` (`packages/data/src/onthi/scoring.ts`, dùng ở demo; nhận `dueExt` = hạn riêng) và SQL `v2._onthi_asg_state` (SQL 32: `v2._onthi_due_of`).

SQL 32 — `supabase/migrations/20261207000001_v2_on_thi_nhac.sql`:

- Cột `v2.onthi_assignments.due_ext` (hạn riêng `{id HS: thời điểm}`), `remind_log` (lần nhắc gần nhất).
- `v2._onthi_due_of(g, em)`; `_onthi_asg_state` dùng hạn riêng, trả thêm `dueExt`; `onthi_my_assignments` trả hạn của em; `onthi_assign_report` thêm `remindedAt`.
- RPC thầy/cô: `onthi_assign_extend(id, ids[], hạn | null)`, `onthi_assign_remind(id, ids[] | null)` → `{sent, skipped}`.
- `_due_notify` (19:00) thêm bài ôn thi sắp hết hạn.

## Chấm điểm (`packages/data/src/onthi/scoring.ts`, Edge Function `grade/onthi.ts`)

- Câu chưa làm xong (`isComplete` = false) tính là **bỏ qua**, không tính là sai.
- Mỗi câu: cả-hoặc-không (`correct ? points : 0`). Riêng kiểu VioEdu + Đúng – Sai nhiều ý: `score × points`.
- Bài luyện Tiếng Việt chọn cách chấm chính tả thì câu gõ chữ chỉ sai chính tả được nửa điểm hoặc trọn điểm theo cách đã chọn.
- Nộp xong, kết quả từng câu ghi vào `learning_events` (SQL 53) để tính vào Kiến thức, Tổng quan, báo cáo trường.
- Thời gian làm bài = lúc nộp (tối đa hạn giờ) − lúc bắt đầu, theo giờ máy chủ.

## Dữ liệu (SQL 26 — `supabase/migrations/20261129000001_v2_on_thi.sql`)

- Thêm `TRUE_FALSE_MULTI` vào ràng buộc `v2.items.type` và hàm `v2._upsert_item`.
- Bảng `v2.onthi_sets`, `v2.onthi_attempts`, `v2.onthi_answers` (RLS bật, không cấp quyền bảng cho `authenticated` — chỉ qua RPC).
- RPC thầy/cô: `onthi_sets_list`, `onthi_set_save`, `onthi_set_delete`, `onthi_report`.
- RPC học sinh: `onthi_my_cards`, `onthi_start` (lần đang làm đã quá giờ → trả `overdueAttemptId` để nộp hộ rồi mở lại), `onthi_save_answer`, `onthi_result`, `onthi_board`, `onthi_practice_types`, `onthi_practice_items`.
- Chỉ service role: `onthi_record_results` (Edge Function `grade`, action `onthi-finalize`).
- Khối của học sinh: `profiles.grade`, không có thì lấy khối của lớp.

SQL 27 — `supabase/migrations/20261130000001_v2_on_thi_giao.sql`:

- Bảng `v2.onthi_assignments` (vòng `set_ids`, đối tượng `targets` = `[{classId, studentIds}]`, `open_at`, `due_at`, `max_attempts`, `unlock`, `late_policy`, `notify_parents`, lượt thêm `extra`); cột `v2.onthi_attempts.assignment_id`.
- RPC thầy/cô: `onthi_assign_save`, `onthi_assign_delete`, `onthi_assign_list`, `onthi_assign_report`, `onthi_assign_grant`, `onthi_assign_attempts`.
- RPC học sinh: `onthi_my_assignments`; `onthi_start(p_set, p_assignment)` thay `onthi_start(uuid)` (kiểm em được giao, vòng đã mở, còn lượt, còn hạn).
- Trigger thông báo: HS `hs-bai-moi` khi được giao; phụ huynh `ph-on-thi` khi giao và khi con nộp mỗi vòng.
- `onthi_set_delete` từ chối khi bài luyện đang là một vòng; `_onthi_result_json` có `assignmentId`.

## Triển khai

1. Chạy `supabase-sql/26_on-thi.sql`, `supabase-sql/27_giao-bai-on-thi.sql` rồi `supabase-sql/32_on-thi-nhac-gia-han.sql` trong SQL Editor của Supabase. Chấm chính tả: SQL 53 `supabase/migrations/20261231000001_v2_chinh_ta_thong_ke.sql`. Giao ở chế độ phòng thi: SQL 60, [PHONG_THI.md](PHONG_THI.md).
2. Chạy `trien-khai-ham.bat` (hàm `grade` có action mới và mã chấm dạng mới; các hàm khác dùng chung `_shared/scoring`). Tệp đã có `--yes` vì Supabase CLI mới hỏi xác nhận trước khi triển khai.
3. Chạy `day-len-github.bat`, rồi Ctrl+Shift+R trên app.

**Nộp bài báo "Chưa kết nối được máy chấm bài"** (trình duyệt chặn, máy chủ không nhận được yêu cầu): kiểm bí mật `CORS_ORIGINS` của Supabase có đúng địa chỉ app học sinh và app giáo viên (đổi tên miền Vercel là phải sửa). Chạy `dat-cors.bat` (sửa danh sách địa chỉ trong tệp trước khi chạy). Khi hết giờ mà nộp lỗi, phòng làm bài tự nộp lại sau 5 s, 15 s, 30 s, 60 s rồi dừng (không gửi liên tục).

## Kiểm thử

- `packages/activity-engine`: `TRUE_FALSE_MULTI/score.test.ts`, thẻ nhiễu trong `WORD_CLASSIFY/score.test.ts`.
- `packages/data`: `onthi.test.ts` (chấm, xếp hạng, khóa thứ tự, dịch vụ demo; giao bài: mở vòng, lượt, hạn, báo HS/phụ huynh), `wordTemplate.test.ts` (mẫu Word Ôn thi đọc lại đủ câu).
- pgTAP: `supabase/tests/database/on_thi.test.sql`, `on_thi_giao.test.sql` (37 kiểm), `on_thi_nhac.test.sql` (23 kiểm: gia hạn riêng, nhắc nhở, nhắc hạn 19:00).
- e2e: `e2e/on-thi.spec.ts` (học sinh hai kiểu, luyện theo dạng, điện thoại, bài được giao — vòng 2 khóa/mở, giao riêng; giáo viên tạo bài từ tệp Word mẫu, kết quả, sửa mức đạt, giao bài từng em, tiến độ, cho làm thêm, xem bài, xuất Excel; lọc, nhắc nhở, cho nhiều em làm thêm, gia hạn riêng, tổng hợp từng vòng, nhân bản bài giao).
