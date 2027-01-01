# Phase 6 — Đề kiểm tra theo ma trận + chống gian lận nhẹ

Kiểu: `packages/contracts/src/exam.ts`. Mã: `packages/data/src/exam/*` — thuần: `matrix` (mức, TN/TL, sinh đề A/B, câu thay thế),
`shuffle` (xáo theo seed), `scoring` (điểm, thang 10), `integrity` (tóm tắt trung tính), `report` (báo cáo, CSV, thẻ HS);
nguồn: `demo.ts`, `supabase.ts`; `service.ts` (`getExamService(ds)`, tải động — app HS chỉ tải khi gọi); `hooks.ts`; `seed.ts`.
Tách khỏi `DataSource` (không đổi interface). Supabase: migration `20261115000001_v2_exam.sql`, Edge Function `grade` action `exam-finalize`
(`supabase/functions/grade/exam.ts`). Kiểm thử: `src/__tests__/exam.test.ts`, `supabase/tests/database/rls_exam.test.sql` (34 test).

Thống kê nhiều đề theo tuần, tháng, học kì và hướng hỗ trợ từng em: [THONG_KE_KIEM_TRA.md](THONG_KE_KIEM_TRA.md) (SQL 64).

## 1. Ma trận (kiểu TT27)
- Hàng = mạch kiến thức (`MatrixRow { id, label, skills[] }`; mặc định `defaultRows(subject, grade)` gom kĩ năng theo nội dung; môn có kĩ năng tạm → mỗi kĩ năng 1 hàng).
- Cột = Mức 1 (nhận biết) · Mức 2 (kết nối) · Mức 3 (vận dụng). Ô `cells["<rowId>:<mức>"] = { tn, tl, points }` (points = điểm mỗi câu, bội 0,25).
- **Mức của câu** (`itemLevel`): thẻ `muc:1|2|3` (GV gắn trong Ngân hàng, ưu tiên) → `difficulty` (`nhan-biet`→1, `ket-noi`→2, `van-dung`→3) → không có thì Mức 1 (`inferred`).
- **Dạng** (`itemQType`): TL = `SHORT_ANSWER`, `FILL_IN_PASSAGE` không có kho từ; TN = các dạng chấm được còn lại; `DRAW`/`RECORD_READ`/`POLL` không vào đề.
- Câu khớp ô: cùng môn + lớp, cùng mức, cùng dạng, có ≥ 1 kĩ năng thuộc hàng.
- `generatePaper(matrix, bank, { seed, recent })`: đề A lấy câu chưa dùng trong đề (xếp: ít dùng trong 60 ngày trước → khớp kĩ năng chính → ngẫu nhiên theo seed);
  đề B ưu tiên câu không có trong đề A, thiếu thì dùng lại câu A. Thiếu → slot `itemId: null` + `ExamShortfall.message` "Thiếu 2 câu Mức 3 – Phân số (tự luận)";
  "Đề B dùng lại 1 câu của đề A ở …". Thứ tự đề: TN trước, TL sau. GV đổi tay từng câu (`candidates`, `swapSlot`); không giao được khi còn ô trống.
- Mẫu: `MATRIX_TOAN4_CK1` (14 câu, 10 điểm) và `MATRIX_TOAN5_GK1` (13 câu, 10 điểm); thêm 26 câu (`EXAM_EXTRA_ITEMS`, chủ yếu Mức 3) — demo tự lưu vào ngân hàng; Supabase: GV nhập qua Ngân hàng hoặc script nạp mẫu.

## 2. Đề & làm bài trực tuyến
`Exam`: lớp (+ `studentIds` tuỳ chọn), `openAt`/`closeAt`, `durationMin`, `resultsPolicy` (`immediate` | `after-release` + `releasedAt`),
`maxAttempts` (1), `onlineVariants` (`A` | `AB` — máy chia ngẫu nhiên), `fullscreenPrompt`, `status` (`draft` | `published`), `paper {A,B}`.
- Hạn nộp mỗi lần làm = min(bắt đầu + thời gian, giờ đóng). Nhận câu trả lời tới hạn + 30 giây. Bài quá hạn được nộp hộ khi HS/GV mở lại (demo) hoặc khi GV mở Kết quả (Supabase, qua `grade`).
- Câu gửi xuống máy HS **không có đáp án** (`item_to_json(…, false)`); thứ tự câu (xáo trong phần TN và TL) + thứ tự lựa chọn MCQ xáo theo `seed` của lần làm (`arrangeForStudent`; giữ nguyên nếu thẻ `giu-thu-tu` hoặc có lựa chọn kiểu "Tất cả…").
- Tự lưu từng câu (0,7 giây sau khi đổi, khi chuyển câu, trước khi nộp): `{ response, ms (thời gian ở câu), flagged }`.
- Chấm: điểm từng phần × điểm ô (+ điểm GV chấm phần tự luận dài, §7); `score10` = làm tròn (0,5 lên) điểm/tổng × 10, số nguyên **0–10** (thấp nhất 0 theo yêu cầu của trường; không điểm thập phân).
  Mỗi câu ghi `learning_events` (`verb 'answered'`, `object_type 'exam'`, `object_id` = id câu, `assignment_id 'exam:<id>'`, kĩ năng + quan niệm sai) → tính vào thành thạo. Không cộng sao.
- Kết quả cho HS chỉ khi `immediate` hoặc GV đã công bố; trước đó chỉ biết "đã nộp".
- Gợi ý TT27: `suggestTt27` nhận `examScores` (lớp 4–5, bài mới nhất cùng `termId`, đã công bố) → `subjects[môn].score` (Điểm KTĐK) + dòng căn cứ.

## 3. Chống gian lận nhẹ (không trừ điểm)
Đề mới bật sẵn **chế độ phòng thi** ([PHONG_THI.md](PHONG_THI.md)): che bài khi em rời ra, đếm lần rời, chặn chép và dán, tắt AI. Phần dưới dùng cho đề không bật; `duplicate-session`,
`resume`, trả lời nhanh, nộp nhanh thì đề nào cũng ghi.

Máy HS ghi (`logIntegrity`, gửi theo lô mỗi 20 giây + khi nộp): `hidden` (visibilitychange), `blur` (rời cửa sổ > 300 ms, không trùng `hidden`) kèm `awayMs`,
`fullscreen-exit`, `paste-blocked` (dán / kéo thả chữ vào ô gõ bị chặn; sao chép/cắt cũng bị chặn trong bài). Server ghi `duplicate-session`
(phiên khác có nhịp < 45 giây — HS thấy lời nhắc "Bài này đang mở ở máy hoặc tab khác") và `resume` (mở lại sau khi phiên cũ đã im).
Tóm tắt `summarizeIntegrity`: "Rời màn hình 3 lần (tổng 1 phút 20 giây)", "Thoát toàn màn hình 1 lần", "Thử dán chữ 2 lần (máy đã chặn)",
"Bài được mở cùng lúc ở máy hoặc tab khác (1 lần)", "Mở lại bài 1 lần", "Trả lời rất nhanh N câu (dưới 3 giây)" (khi N ≥ 3),
"Nộp bài sau … — nhanh hơn nhiều" (< 25% thời gian và đúng ≥ 90%). Tối đa 300 sự kiện/lần làm.

## 4. Giao diện
GV (`/de-kiem-tra`, menu Đánh giá → Đề kiểm tra): danh sách ma trận + đề; `/de-kiem-tra/ma-tran/:id|moi` (bảng ô TN/TL/điểm, "có N" câu trong ngân hàng, ô thiếu tô cam,
tổng theo mức/hàng); `/de-kiem-tra/ra-de?maTran=` và `/:id/sua` (thiếu câu, đề A/B, thứ tự câu, đổi câu từ ngân hàng, phần tự luận, cài đặt, Giao cho lớp,
Giao thêm lớp); `/:id/in?xem=A|B|m:<mã>|mall&in=de+da|de|da` (bản in & Word, §9); `/:id/ket-qua` (phổ điểm 0–10, % theo ô ma trận, độ khó p từng câu,
danh sách HS + gợi ý mức T ≥ 9 / H ≥ 5 / C + ghi chú, Chấm tự luận, Chi tiết mốc thời gian, Cho làm lại, Công bố kết quả, Xuất CSV).
HS: thẻ "Bài kiểm tra" trên Hôm nay (tải lười), `/kiem-tra/:examId`: nội quy (+ nghe đọc) → Bắt đầu (toàn màn hình nếu máy hỗ trợ) → đồng hồ cả bài, bảng câu,
"Xem lại sau", tự lưu, nhắc còn 5/1 phút, hết giờ tự nộp → xác nhận nộp (số câu chưa làm / đánh dấu) → điểm + từng câu (cam = cần ôn) hoặc "Thầy/cô sẽ báo điểm sau".

## 5. Supabase
| Bảng | Quyền |
|---|---|
| `exam_matrices` | GV/admin đọc; chủ/admin ghi |
| `exams` | GV của lớp đọc/ghi (HS **không** đọc — dùng RPC) |
| `exam_attempts`, `exam_answers`, `integrity_events` | GV của lớp chỉ đọc; không ai ghi trực tiếp (HS qua RPC, điểm chỉ service role) |

RPC HS: `exam_my_list()`, `exam_start(exam, session)`, `exam_save_answer(attempt, item, response, ms, flagged)`, `exam_log_integrity(attempt, events)`,
`exam_heartbeat(attempt, session)`, `exam_my_result(exam)`, `exam_scores(student)` (chính em, GV, phụ huynh, admin). RPC GV: `exam_allow_retake(exam, student)`;
công bố = `update exams set released_at`. Service role: `exam_record_results(...)` (một giao dịch: điểm + `learning_events`; chỉ khi bài đang làm).
Edge Function `grade` `{ action: 'exam-finalize', attemptId }`: HS nộp bài của mình; GV/admin của lớp nộp hộ bài đã quá giờ. `learning_events.object_type` thêm `'exam'`;
`_shared/mastery-store.ts` đọc cả `'exam'`.
Chạy kiểm thử CSDL: `tools/run-db-tests.sh --plain`.

## 6. Demo
GV `cothu`/123456: ma trận mẫu, đề "Kiểm tra cuối học kì I – Toán 4" (4A, mở 7 ngày, A/B, điểm hiện ngay) với 6 bài làm mẫu (có ghi chú rời màn hình / trả lời nhanh / mở trùng).
HS `lan4a2` (Ngọc Lan) hoặc `vy4a6` chưa làm → thấy thẻ trên Hôm nay. Kho localStorage riêng theo origin: đề GV tạo ở app GV không sang app HS (Supabase thì có).

> **Ma trận, bản đặc tả, đề từ tệp và đề không theo ma trận**: `docs/DE_TU_TEP.md`. `MatrixCell.pointsTl` (tuỳ chọn): điểm mỗi câu tự luận khi khác câu trắc nghiệm trong cùng ô, đọc bằng `cellPoints(cell, qtype)`.

## 7. Tự luận dài (GV chấm) — SQL 31
`Exam.essays[]` (≤ 5): `{ id, prompt, image?, points (0,25–10, bội 0,25), guide? (chỉ GV), allowText, allowFiles, lines? (dòng kẻ bản in) }` — soạn ở
"Phần tự luận (thầy/cô chấm)" cuối trang Soạn đề, kiểm tra bằng `essayErrors`.
- HS: câu tự luận nằm sau các câu máy chấm (ô số "tự luận" trong bảng câu). Gõ bài (≤ 20 000 kí tự) và / hoặc chụp ảnh / chọn ảnh, PDF (≤ 6 tệp, mỗi tệp ≤ 10 MB;
  ảnh nén JPEG trước khi tải). Tự lưu 1,5 giây sau khi đổi + khi nộp. Máy HS không nhận `guide`.
  Supabase: tệp ở bucket riêng tư `exam-files/<attempt>/<essay>/…` (chính em ghi/xoá khi bài đang làm; GV của lớp đọc qua URL kí 1 giờ); `exam_save_essay(attempt, essay, text, files)`.
- Nộp bài: phần máy chấm như cũ; còn câu tự luận chưa chấm → `essay_pending = true`, **chưa có `score10`** → HS thấy "Thầy/cô đang chấm phần tự luận", GV thấy "Chờ chấm TL".
- GV: trang Kết quả → "Chấm tự luận" (lần lượt các bài chờ chấm) hoặc "Chấm TL / Sửa điểm TL" từng em: đề + hướng dẫn chấm, bài gõ, ảnh / PDF, điểm (0..điểm câu, bội 0,25) + nhận xét,
  "Lưu & em tiếp theo". `exam_grade_essays(attempt, grades)` → `_exam_rescore` = máy chấm + tự luận → `score10` (bản Deno ở `grade/exam.ts`, bản TS `combineEssays`).
- Kết quả HS hiện điểm + nhận xét từng câu tự luận. Điểm KTĐK cho TT27 chỉ lấy bài đã có `score10`.

## 8. Thứ tự câu, đổi câu từ ngân hàng
`setup.sort`: `matrix` (mạch → mức, như lúc ra đề) · `level` (Mức 1 → 3) · `type` (cùng dạng câu đứng cạnh nhau) · `manual` (GV bấm ▲ ▼; chỉ đổi chỗ trong cùng phần).
Luôn Phần I trắc nghiệm → Phần II tự luận ngắn → tự luận dài. `orderPaper` / `moveSlot` (thuần, arrange.ts). Làm trực tuyến vẫn xáo riêng từng em.
"Đổi câu": `swapCandidates` — luôn cùng môn, lớp, dạng TN/TL; lọc thêm **cùng mức**, **cùng mạch nội dung** (kĩ năng thuộc hàng ma trận), **cùng kĩ năng với câu đang dùng**, ô tìm (không dấu);
câu khác mức ô gắn nhãn "khác mức ô". Ngân hàng chỉ tải khi mở hộp thoại.

## 9. Mã đề, bản in & Word
- `setup.codes = { count 1–10, first (vd 101), base A|B, shuffle none|part|group, shuffleOptions, seed }`. `buildCodes` (codes.ts) → mỗi mã: thứ tự câu
  (xáo trong từng phần, hoặc trong từng nhóm cùng mức / dạng / mạch theo cách xếp đề) + thứ tự đáp án câu chọn (A–D), xác định theo seed; hai mã trùng hệt → thử seed khác.
  "Trộn lại" đổi seed. Tự luận dài luôn cuối, không xáo. Mã đề chỉ dùng cho giấy / Word.
- `setup.print`: cơ quan chủ quản, tên trường, tên bài kiểm tra (mặc định theo kì: GIỮA/CUỐI HỌC KÌ I…, CUỐI NĂM HỌC; không gắn kì thì lấy tên bài), năm học (theo giờ mở đề), phông Times New Roman / Arial,
  cỡ 12/13/14, lề hẹp / vừa / rộng, dòng Họ tên–Lớp, khung Điểm–Nhận xét, chữ kí GV coi / GV chấm, điểm từng câu, số trang (Word), đáp án kèm hướng dẫn.
- Một mô hình trang (`buildPaperDoc` / `buildKeyDoc` / `codesAnswerTable`, printdoc.ts) cho cả xem trước A4 và tệp Word (`@openedu/data/exam-word`, thư viện `docx`, tải lười ~200 KB):
  đầu trang 2 cột, ô "Mã đề 101", phần/câu/điểm, lựa chọn xếp lưới, dòng chấm cho tự luận, "— HẾT —", chân trang "Mã đề 101 – Trang n";
  phiếu đáp án từng mã (Câu, Câu gốc, Mức, Đáp án, Điểm, Hướng dẫn) + bảng đáp án tổng hợp các mã. Ảnh trong đề được tải về, đổi sang PNG để nhúng.
- Trang Bản in: "Xem / xuất" (đề gốc A, B, từng mã, tất cả mã) × (Đề + đáp án / Chỉ đề / Chỉ đáp án); In (trình duyệt, lề theo cài đặt);
  "Tải Word (.docx)" phần đang xem; "Tải bộ N mã đề (.zip)" = mỗi mã một tệp + tệp đáp án; "Lưu cài đặt" ghi vào `exams.setup`.

## 10. Quản lí ngân hàng đề
Trang Đề kiểm tra: tìm tên (không dấu), lọc môn / lớp / kì / năm học (theo giờ mở đề) / trạng thái (`filterExams`, `examFacets`).
"Nhân bản / giao lớp khác" (và "Giao thêm lớp" ở trang Soạn): chọn nhiều lớp → mỗi lớp một bản sao (`copyExamFor`: id mới, bỏ danh sách HS riêng,
chưa công bố, `setup.copyOf` = đề gốc), giữ hoặc đặt giờ mới, lưu nháp hoặc giao ngay. Kết quả từng lớp tách riêng.

## 11. Đề có bài đọc (đọc hiểu) + câu tự luận từ ngân hàng — SQL 33
- Câu thuộc một bài đọc (mục Đọc hiểu) đứng liền nhau trong từng phần (TN / TL), ở chỗ câu đầu tiên của bài, theo thứ tự trong
  bài đọc: `groupSlotsByPassage` dùng chung cho đề in, mã đề (`buildCodes(…, passages)`), số câu gốc (`baseNumbers(…, passages)`).
- Bản in / Word: `PrintQuestion.passage` gắn vào câu đầu tiên của mỗi bài trong mỗi phần — dòng dẫn (`passageLead`), tên bài,
  đoạn văn (thụt đầu dòng) hoặc khổ thơ, tác giả, chú giải; phần sau chỉ nhắc "Dựa vào bài đọc … ở trên".
- Làm trực tuyến: `ExamPage` sắp lại câu theo bài đọc (`orderByPassage` sau `arrangeForStudent`), bắt đọc hết bài trước
  (`ReadingGate`), màn rộng bài đọc bên trái, điện thoại có thanh *Xem lại bài đọc*; bảng câu nhóm theo bài đọc.
  Kết quả đánh số cùng thứ tự (`fromResultJson(j, passages)`, `resultFor` ở demo).
- Câu "Trả lời viết" (`OPEN_RESPONSE`) không vào ô ma trận (`EXAM_EXCLUDED_TYPES`); nút **Lấy từ ngân hàng** ở Phần tự luận
  chép câu đó thành câu tự luận dài (`essayFromItem`: đề bài + "(Dựa vào bài đọc …)", hướng dẫn chấm = đáp án mẫu + ý cần có).


## 12. Bài làm của từng em
Trang Kết quả → bấm tên em hoặc **Xem bài** (`/de-kiem-tra/<id>/ket-qua?hs=<mã em>`, mở thẳng từ Hồ sơ học sinh và Thống kê kiểm tra).
- `examWork(exam, attempt)` (`packages/data/src/exam/review.ts`, thuần) ghép đề, câu trả lời, kết quả đã lưu lúc nộp, điểm tự luận thành từng dòng. **Không chấm lại**.
  Đề đổi câu sau khi em nộp thì hiện câu em đã làm (theo `results[].itemId`).
- Trạng thái câu: Đúng, Đúng một phần, Sai, Bỏ trống, Đã trả lời (em chưa nộp). `workAnswerText`, `workKeyText` viết câu trả lời và đáp án cùng một cách để so.
- Mở một câu: hiện bằng `ActivityView` với thứ tự lựa chọn như trên máy em (`shuffleOptions` theo seed), lời giải, số câu em thấy (`seenNumbers`).
- Câu riêng của thầy/cô khác thì không đọc được nội dung, chỉ còn điểm và câu trả lời thô (quyền xem câu hỏi giữ nguyên).
- `ExamReport.others`: em có bài làm nhưng không còn trong danh sách lớp. `ExamReportStudent.tries`: mọi lần làm khi em làm từ 2 lần.
- `getReport` đọc câu trả lời theo trang 1000 dòng (`readRows`): lớp đông, đề dài không bị thiếu câu.
- Giao diện: `apps/teacher/src/pages/exam/PupilWork.tsx`.

## 13. Em làm nhiều lần: chấm tự luận một lần là xong — SQL 65
Lần được tính điểm là lần **mới nhất**, trừ khi lần đó chờ chấm tự luận mà thầy/cô đã chấm xong một lần khác: khi đó lấy lần đã chấm (mới nhất trong các lần đã chấm).
- Thầy/cô bấm **Cho làm lại** sau khi đã chấm: lần làm lại (số thứ tự lớn hơn `max_attempts`) vẫn là lần tính điểm và chờ chấm.
  Nếu sau đó thầy/cô quay lại chấm lần cũ (giờ chấm sau giờ em nộp lần mới) thì lấy lần cũ.
- Luật: `settledElsewhere`, `countedAttempts` (`packages/data/src/exam/report.ts`) = `v2._exam_skip`, `v2._exam_counted`. Dùng ở báo cáo đề, kết quả của em, sổ điểm TT27, thống kê, hồ sơ.
  Việc mở bài, cho làm lại vẫn theo lần mới nhất (`latestAttempts`, `v2._exam_latest`).
- Chưa chạy SQL 65: trang Kết quả của đề đã đúng; hồ sơ, thống kê, sổ điểm và kết quả em xem còn theo lần mới nhất.
