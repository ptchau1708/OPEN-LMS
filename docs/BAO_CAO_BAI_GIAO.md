# Giao bài & kết quả: mọi bài đã giao ở một nơi

Mục **Giao bài & kết quả** trên thanh bên gồm các trang:

| Trang | Địa chỉ | Để làm gì |
|---|---|---|
| Bài đã giao | `/giao-bai` | Mọi loại bài của lớp, xếp theo tuần, tháng. Tìm, lọc, xem ai xong, sửa, rút, giao lại |
| Bảng điểm | `/giao-bai?xem=bang` | Từng em × từng bài theo ngày, tuần, tháng, học kì; xuất Excel |
| Giao bài mới | `/giao-bai/moi` | Chọn loại bài, nội dung, lớp, hạn nộp |
| Kết quả một bài | `/giao-bai/xem/:id` (bài giảng, gói HTML5), `/giao-bai/goi/:id` (gói câu hỏi, bài đọc) | Từng em, từng câu, bài làm của một em (`?hs=<mã em>`) |

Ôn thi, đề kiểm tra, bài viết, hộp nộp bài vẫn tạo và xem kết quả ở trang riêng; danh sách và bảng điểm mở thẳng tới đó, trang đó có nút quay lại **Bài đã giao**.
Địa chỉ cũ `/bao-cao-bai-giao` tự chuyển sang Bảng điểm, `/giao-bai?goi=` và `?bai=` tự chuyển sang Giao bài mới.

## Chấm và ghi kết quả
- HS mở bài từ trang **Hôm nay**, từ thông báo hoặc link chia sẻ → địa chỉ `/bai/<bài>?giao=<lần giao>`. Link cũ thiếu `giao` thì app tự tìm
  lần giao đang mở của em (`apps/learner/src/lib/giao.ts`). Mỗi câu trả lời được máy chủ chấm (Edge
  Function `grade`, máy HS không có đáp án) và ghi vào `learning_events` **kèm mã lần giao**.
- Báo cáo đọc từ đó: mỗi câu lấy kết quả **lần trả lời cuối** (điểm bài, câu nhiều ý tính từng phần) và **lần đầu**
  ("đúng ngay lần đầu"). **Hoàn thành** = đã trả lời đủ mọi câu của bài; **muộn** = hoàn thành sau hạn nộp;
  **quá hạn** = qua hạn mà chưa xong. Thời gian làm = từ câu đầu tới câu cuối.
- Câu **vẽ, ghi âm, viết, bình chọn** trong bài giảng: đã nộp là tính làm xong, **không tính vào điểm** (`result.graded = false`).
- **Gói câu hỏi, bài đọc**: báo cáo lấy từ `v2.qpack_report` (như trang kết quả của gói). Điểm = lần nộp **cao nhất**,
  đổi sang %; **hoàn thành** = đã nộp ít nhất một lần; **muộn** = lần nộp **đầu tiên** sau hạn (làm lại sau hạn không tính muộn).
  Còn câu viết chưa chấm thì có nhãn *Chờ chấm N em*, điểm còn có thể tăng.
- **Gói HTML5** (giao riêng, hoặc một trang trong bài giảng): em xong khi gói báo xong, hoặc em bấm *Em làm xong rồi*. Gói có báo điểm thì lấy điểm cao nhất;
  gói không báo điểm thì cột điểm để trống.
- **Ôn thi, đề kiểm tra, bài viết, hộp nộp bài**: đọc từ báo cáo riêng của từng loại (`otherReport.ts`). Ôn thi giao nhiều vòng: hoàn thành là xong mọi vòng.
  Đề kiểm tra, bài viết: chưa chấm thì có nhãn *Chờ chấm*. Hộp nộp bài chỉ có đã nộp / chưa nộp.
  Điểm bài ôn thi là trung bình điểm cao nhất của các vòng em đã làm; đề kiểm tra lấy lần làm mới nhất.
- Kết quả làm bài trước khi có bản này (không kèm mã lần giao) không hiện trong báo cáo bài giao — vẫn có trong hồ sơ HS.

## Xem ở đâu
- **Bài đã giao**: mỗi bài một dòng, ghi loại, môn, đối tượng, hạn, số em xong, muộn, quá hạn, điểm trung bình, *Chờ chấm n em*.
  - Tìm theo tên bài, môn, mạch, gõ không dấu cũng được; gõ tên học sinh thì hiện lối tắt sang hồ sơ em đó.
  - Mục *Tất cả, Mới làm xong, Đang giao, Chờ chấm, Hẹn giờ mở, Đã hết hạn, Đã rút*; lọc theo loại, môn, thời gian giao; xếp mới giao, hạn gần, tên bài.
  - **Tuỳ chọn** mở ra trạng thái từng em và các nút Chia sẻ link, Classroom, Giao lại, Sửa, Rút lại, Xoá.
  - Lớp, mục, bộ lọc nằm trên địa chỉ trang: mở một bài rồi quay lại vẫn đúng chỗ, gửi link cho nhau được.
- **Bảng điểm**: các bài **mở** trong đợt, mọi loại. Bấm tên bài để xem kết quả bài đó, bấm một ô để mở bài làm của em, bấm tên em để sang hồ sơ.
  Bài đã rút khi chưa em nào làm thì không tính. Xếp học sinh theo tên, điểm thấp, thiếu bài nhiều.
  Xuất Excel 4 trang: Tổng hợp, Điểm theo học sinh (bảng HS × bài), Chi tiết, Câu hỏi.
  Tuần: thứ Hai → Chủ nhật. Học kì: HK I 01/09 → 15/01, HK II 16/01 → 31/08 (giờ Việt Nam), đổi được ở Cài đặt trường.
- **Kết quả bài giảng**: điểm từng em, câu sai nhiều lên trước, so sánh các lượt; **Xem bài** mở từng câu em đã trả lời kèm đáp án;
  cuối trang có mục **Bài vẽ, ghi âm, viết, bình chọn của các em**: bấm một câu để xem, nghe, đọc từng bài.
- **Trực tiếp → Buổi đã dạy**: kết quả từng buổi trực tiếp, đố vui đã mở, bảng học sinh theo từng câu, xuất Excel. Giữ 6 tháng.

## Kết quả đi đâu nữa
Từ SQL 53, mỗi lần nộp gói câu hỏi, bài đọc, bài ôn thi cũng ghi vào `learning_events` (`result.source` = `qpack` / `onthi`; mỗi câu một dòng `answered`, cả bài một
dòng `completed`). Nhờ vậy các nơi sau tính đủ: thẻ *Bài đã giao*, *Hoạt động học tập* ở Tổng quan, **Kiến thức**, gợi ý TT27, Báo cáo trường, trang phụ huynh.
- Kiến thức chỉ tính câu **đã gắn kĩ năng**. Trang Giao bài mới và các trang kết quả báo *N/M câu chưa gắn kĩ năng*; bấm **Gắn kĩ năng** để gắn tại chỗ.
  Gắn xong thì tính cho các lần làm sau đó; lần làm cũ giữ nguyên.
- Bài luyện em tự làm (không giao) và *Luyện theo dạng* ở Ôn thi cũng được tính vào Kiến thức.

## Giao lại
- **Giao lại** tạo lần giao mới cùng bài (lượt 2, 3…), chọn: cả lớp / **em chưa đạt** (chưa xong hoặc dưới 80%) /
  từng em; ngày mở, hạn nộp, chính sách quá hạn riêng.
- HS làm lượt mới **từ đầu** (`v2.start_assignment` xóa tiến độ cũ có trước ngày mở của lượt). Kết quả các lượt cũ
  vẫn giữ để so sánh. Sao: lượt mới có thể nhận lại sao lần đúng đầu tiên của lượt đó.

## Rút lại (SQL 51)
- **Rút lại** ẩn bài với học sinh và phụ huynh, giữ nguyên bài làm, điểm, báo cáo. **Hiện lại cho HS** thì bài về như cũ: đúng các em, đúng hạn, đúng số lượt.
- Ai rút được: người giao bài, giáo viên của lớp, quản trị. SQL 51 dùng cho bài giảng, gói câu hỏi, gói HTML5.
- **SQL 54** thêm ôn thi, đề kiểm tra, bài viết: `v2.given_withdraw(p_kind, p_id, p_on)`, `p_kind` = `onthi` · `exam` · `work`; ghi vào cột `withdrawn` (`{ at, by }`) của từng bảng.
  Ôn thi: chỉ người giao, quản trị (một bài giao có thể cho nhiều lớp, rút là rút hết). Em đang làm dở đề kiểm tra, vòng ôn thi vẫn nộp được. Bài viết đã rút thì em không nộp thêm được,
  thầy/cô vẫn chấm bài đã nộp. Hộp nộp bài dùng cờ `archived` có sẵn.
- Hai nút dùng chung `pages/assign/RutXoa.tsx` (`useRutXoa`, `NoticeBar`, câu hỏi trước khi xoá `removeText`). Loại bài mới chỉ cần thêm một nhánh ở `usePull`, `useRemove`.
- Máy chủ (`v2.assignment_withdraw(p_id, p_on)`): danh sách em được giao cất vào cột `assignments.withdrawn` (`{ at, by, studentIds }`), `student_ids`
  thành `{da-rut}` nên không em nào khớp. Quyền xem, làm bài, nhắc hạn, thông báo, báo cáo tuần của phụ huynh tự bỏ qua bài.
  Trigger `assignments_withdrawn` giữ hai cột khớp nhau: sửa bài đang rút thì danh sách mới được cất, bài vẫn ẩn.
- Viết hàm mới cho **thầy/cô** cần danh sách em: dùng `v2._asg_students(a)`, đừng đọc thẳng `a.student_ids`. Hàm cho học sinh cứ đọc `student_ids` như cũ.
- Lớp còn lượt khác của cùng nội dung thì học sinh thấy lượt đó; dòng báo sau khi rút nhắc thầy/cô.
- Bài giảng nằm trong một khóa học thì học sinh vẫn mở được ở trang **Học**, dù bài giao đã rút.

## Học sinh thấy gì khi bài bị rút, bị xóa (SQL 63)
Em chỉ thấy **Giáo viên đã thu hồi đề** hoặc **Giáo viên đã xóa đề**, kèm loại bài, **không có tên bài**, không còn màn hình “trục trặc”.

| Nơi | Em thấy |
|---|---|
| Trang Hôm nay | Một dòng nhạt cho mỗi loại bài, trong 7 ngày. Bấm **Đã hiểu** thì ẩn (nhớ trên máy đó) |
| Trang Ôn thi, Nộp bài | Dòng báo của riêng loại đó |
| Mở link cũ, mở bài từ trang chưa tải lại | Cả trang là câu báo, có nút **Về trang Hôm nay** |
| Trang Thông báo | “Bài mới: …” của bài đó đổi thành câu báo, bấm vào không mở bài |

- Bảng `v2.given_gone` ghi loại bài, mã, rút hay xóa, lúc nào, giao cho ai. Không ghi tên bài. Trigger `bao_rut`, `bao_xoa`, `bao_co_lai` trên 5 bảng bài giao nên rút, xóa từ đâu cũng được ghi.
  App học sinh đọc qua `v2.given_gone_mine()`: mỗi em chỉ thấy bài từng giao cho mình; phụ huynh, thầy/cô nhận danh sách rỗng.
- **Hiện lại cho HS** thì dòng báo mất. Rút rồi mới xóa thì đổi thành “đã xóa đề”. Bài hẹn giờ chưa mở, đề còn nháp, hộp chưa mở đợt nào: em chưa từng thấy nên không báo.
- Dòng quá 120 ngày tự dọn. Xóa cả lớp thì không ghi.
- Đề kiểm tra, gói câu hỏi, ôn thi: em đang làm dở lúc bị **rút** vẫn nộp được lần đó như trước. Đề kiểm tra, gói câu hỏi bị **xóa** thì bài làm mất theo, nên lần lưu hoặc nộp kế tiếp em thấy ngay *Giáo viên đã xóa đề*.
- Mã: `packages/data/src/gone` (câu chữ ở `rules.ts`), `apps/learner/src/components/Gone.tsx`. Trang mới có bài giao thì bọc chỗ báo lỗi bằng `MissingWork`.
- Chưa chạy SQL 63: bài đã rút vẫn báo “đã thu hồi đề” khi em mở lại nếu máy chủ nói rõ; bài đã xóa chỉ hiện “Không thấy bài này”; trang Hôm nay không có dòng báo.

## Báo bài mới (SQL 54)
- Em làm xong bài giảng có câu hỏi, gói câu hỏi, bài đọc, gói HTML5, mọi vòng ôn thi, đề kiểm tra: báo `gv-lam-xong`. Em gửi vào hộp: báo `gv-hop-nop`. Bài viết vẫn báo *bài mới cần chấm* như trước.
- Báo cho **người giao**; người giao không còn dạy lớp thì báo giáo viên của lớp và người giao. Mỗi em một lần cho mỗi bài (đề kiểm tra: mỗi lần nộp). Cùng bài, cùng lớp trong 12 giờ thì gộp.
- Mục nào báo mục đó: số ở *Giao bài & kết quả* là `gv-lam-xong`, ở *Hộp nộp bài* là `gv-hop-nop`. Mở trang của bài thì hết báo, tên em mới xong giữ dấu *mới* đến khi rời trang (`apps/teacher/src/lib/news.ts`).
- Máy chủ: trigger trên `learning_events`, `exam_attempts`, `drop_items`; tóm tắt cho app: `v2.notify_list()` trường `news`. Rút, xoá bài hoặc hộp thì thông báo chưa đọc của bài đó tự gỡ.
- SQL 54 cũng sửa `v2.complete_lesson`: bài **giao lại** mà em làm xong nay được ghi nhận, nên em và phụ huynh thôi bị nhắc.

## Khi quá hạn
- **Cho nộp muộn** (mặc định): HS vẫn làm, báo cáo ghi "muộn", thẻ việc ghi "vẫn nộp được".
- **Khóa bài**: qua hạn thì HS không mở được bài và máy chủ từ chối câu trả lời mới (403 `past_due`).

## Nhắc sắp hết hạn
19:00 mỗi ngày, em chưa xong bài hết hạn trong tối đó hoặc ngày hôm sau nhận thông báo: bài giảng, gói câu hỏi, bài đọc, gói HTML5 (SQL 53), ôn thi (SQL 32).

## Cài đặt
1. Supabase → SQL Editor: chạy `13_giao-lai-bao-cao.sql` (migration `20261123000001_v2_assign_rounds.sql`).
   Chưa chạy thì giao bài vẫn như cũ (không có giao lại / khóa bài).
   Nút Rút lại cần thêm **SQL 51**: `supabase/migrations/20261229000002_v2_rut_bai_da_giao.sql` (chạy lại nhiều lần được).
   Gói câu hỏi, ôn thi vào Tổng quan / Kiến thức, xem lại bài vẽ và ghi âm, nhắc hạn đủ loại bài: **SQL 53** `supabase/migrations/20261231000001_v2_chinh_ta_thong_ke.sql`
   (ghi bù cả các lần làm từ trước; chạy lại nhiều lần được). Bài vẽ, ghi âm chỉ giữ từ lúc chạy SQL 53 trở đi.
   Báo bài mới, rút lại ôn thi, đề kiểm tra, bài viết: **SQL 54** `supabase/migrations/20270101000001_v2_bao_bai_moi_rut_bai.sql` (chạy lại nhiều lần được).
   Học sinh thấy “Giáo viên đã thu hồi đề”, “đã xóa đề”: **SQL 63** `supabase/migrations/20270110000001_v2_bao_thu_hoi_de.sql` (chạy lại nhiều lần được).
   Cột *Rời bài* ở trang kết quả (bài bật chế độ phòng thi): **SQL 60**, [PHONG_THI.md](PHONG_THI.md).
2. Triển khai lại `grade`: `npx supabase@latest functions deploy grade --project-ref <ref> --use-api`.

Mã: `packages/data/src/assignReport.ts`, `otherReport.ts`, `practiceLog.ts`, `lessonWorks.ts`, `live/past.ts`, `export/assignReportXlsx.ts`, `givenList.ts` (lọc, xếp nhóm, bảng điểm), `apps/teacher/src/pages/assign/`
(`GivenHome` trang chung, `GivenList` danh sách, `ScoreTable` bảng điểm, `NewAssign` giao mới, `Result` kết quả, `GivenActions` các nút, `given.ts` tải dữ liệu), `pages/qpack/AssignTrack.tsx`,
`apps/teacher/src/pages/live/PastLives.tsx`.
Danh sách chỉ tải tên, hạn của mọi bài; kết quả tải dần cho 20 bài đang hiện (mỗi lần tối đa 12 bài), mục *Chờ chấm* và Bảng điểm mới tải hết.
Kiểm thử: `__tests__/givenList.test.ts`, `__tests__/assignReport.test.ts`, `__tests__/baoCaoGop.test.ts`, `chinh_ta_thong_ke.test.sql`, `e2e/chinh-ta-ket-qua.spec.ts`, `__tests__/rutBai.test.ts`, `supabase/tests/database/rut_bai.test.sql`, `e2e/rut-bai.spec.ts`, `__tests__/rutBaiMoiLoai.test.ts`, `__tests__/baiMoi.test.ts`, `rut_bai_moi_loai.test.sql`, `bao_bai_moi.test.sql`, `e2e/bao-bai-moi.spec.ts`, `supabase/tests/database/assign_rounds.test.sql`, `e2e/bao-cao-bai-giao.spec.ts`.
