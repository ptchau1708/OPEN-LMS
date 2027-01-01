# Thống kê bài kiểm tra, hướng hỗ trợ từng em, bộ lọc khi giao bài

- **Thống kê kiểm tra** (`/de-kiem-tra/thong-ke`, nhóm Giao và chấm): kết quả mọi đề đã giao cho lớp theo tuần, tháng, học kì, năm học hoặc từ trước tới nay; tải Excel.
- **Hồ sơ học sinh › Kiểm tra và hướng hỗ trợ**: điểm từng bài so với lớp, phần mạnh, phần yếu, việc nên làm, giao ngay bộ ôn.
- **Giao bài mới › Chọn nội dung**: lọc theo khối, môn, mạch, học kì, đã giao hay chưa; xếp gợi ý theo phần lớp còn yếu.

Hướng dẫn bấm từng bước: [Hướng dẫn giáo viên](huong-dan/giao-vien.md), mục 15, 17, 22. Ra đề, chấm đề: [PHASE6_EXAM.md](PHASE6_EXAM.md).

## Cần làm một lần
Chạy **SQL 64**: `supabase/migrations/20270111000001_v2_thong_ke_kiem_tra.sql` (chạy lại nhiều lần không sao). Chưa chạy thì trang thống kê và phần kiểm tra trong hồ sơ báo cần chạy SQL 64; các phần khác vẫn như cũ.
Không có bảng mới, không thêm dung lượng: thống kê đọc từ đề và bài làm đã lưu. Không cần triển khai lại Edge Function.

## 1. Số liệu lấy từ đâu
| Hàm | Ai gọi được | Trả về |
|---|---|---|
| `v2.exam_stats(p_class)` | thầy/cô của lớp, quản trị | đề đã giao và đã tới giờ mở, lần làm mới nhất của mỗi em, danh sách em (cả em đã chuyển lớp mà có bài) |
| `v2.exam_stats_student(p_student)` | người được xem hồ sơ em, quản trị | mọi đề của em qua các năm, các lớp; trung bình lớp của từng đề |

- Hai hàm **không trả về** đề bài, đáp án, hướng dẫn chấm hay câu trả lời; chỉ có mã câu, mức, mã kĩ năng và điểm.
- Trang tải mọi đề của lớp một lần rồi tính trên máy, nên đổi đợt, đổi môn không phải chờ. Nơi tính duy nhất: `packages/data/src/exam/stats.ts`; trang, hồ sơ và Excel cùng dùng nên số luôn khớp.
- Bài quá giờ mà em quên nộp: lúc mở trang, app nhờ hàm `grade` nộp và chấm hộ rồi đọc lại, như trang kết quả của đề.

## 2. Cách tính
- **Đợt** theo *ngày mở đề*, giờ Việt Nam. Tuần từ thứ Hai. Học kì theo ngày quản trị đặt; năm học là hai học kì liền nhau.
- **Được giao:** em đang trong lớp (hoặc trong nhóm được chọn) và vào lớp trước khi đề đóng, cộng mọi em có bài làm. **Bỏ:** đề đã đóng mà em chưa nộp.
- **Đề đã rút lại** chỉ tính các em đã làm; chưa em nào làm thì bỏ khỏi thống kê. **Đề đã xoá** thì mất cả điểm.
- **Điểm** thang 10 của lần làm mới nhất; lần đó chờ chấm tự luận mà thầy/cô đã chấm lần khác thì lấy lần đã chấm (SQL 65, `docs/PHASE6_EXAM.md` mục 13). Còn câu tự luận chờ chấm thì chưa vào trung bình.
- **Trung bình, trung vị, độ lệch chuẩn** (cả nhóm, chia cho n). Mức TT27: 9–10, 5–8, dưới 5.
- **Nội dung:** mạch của kĩ năng đầu tiên gắn với câu; chưa gắn thì lấy tên hàng ma trận; không có nữa thì để *Câu chưa gắn kĩ năng*. Câu tự luận dài (chấm tay) tính vào điểm và phần tự luận, không tính vào mạch.
- **Em yếu ở một mạch:** có từ 2 câu và đạt dưới 50% điểm phần đó.
- **Độ khó của đề:** trung bình tỉ lệ đạt các câu máy chấm; từ 80% là dễ, 50–79% vừa sức, dưới 50% khó.
- **Phân loại học sinh** (độ phân biệt): tỉ lệ đạt của 27% em điểm cao nhất trừ 27% em điểm thấp nhất, cần từ 10 bài, tính riêng đề A và B. Âm: xem lại đáp án; dưới 0,2: nên xem lại câu; 0,2–0,39: khá; từ 0,4: tốt.
- **Độ tin cậy** (Cronbach alpha, chỉ có trong Excel): cần từ 10 bài và 5 câu máy chấm.

## 3. Nhận định từng em
| Nhận định | Khi nào |
|---|---|
| Cần hỗ trợ | Trung bình dưới 5, hoặc hai bài gần nhất đều dưới 5 |
| Cần theo dõi | Trung bình dưới 6,5; hoặc bài gần nhất dưới 5; hoặc giảm từ 1 điểm mà bài gần nhất dưới 7; hoặc giảm từ 2 điểm; hoặc bỏ từ 2 bài |
| Vững | Trung bình từ 9 |
| Đang ổn | Còn lại |

- **Xu hướng** so từng môn với chính môn đó: từ 4 bài thì nửa sau so với nửa trước, 2–3 bài thì bài cuối so với bài đầu. Lệch từ 1 điểm mới tính là tăng, giảm.
- Nhận định chỉ để thầy/cô tham khảo. Học sinh, phụ huynh không thấy trang này; bảng xếp theo tên, không xếp hạng.

## 4. Hướng hỗ trợ
Chỉ nói điều số liệu đỡ được, tối đa 6 việc, việc gấp đứng trước:
1. Em bỏ bài: cho làm bù.
2. Mạch đạt dưới 65% (có từ 3 câu): ôn lại. Cách ôn tuỳ em sai từ Mức 1, Mức 2 hay chỉ Mức 3.
3. Điểm đang giảm. Nếu cả lớp cùng giảm gần bằng vậy thì nhắc xem lại độ khó của đề trước.
4. Câu vận dụng kém hẳn câu Mức 1; tự luận kém hẳn trắc nghiệm (từ 25%); hay bỏ trống; nộp quá sớm mà điểm thấp.
5. Lời khen: điểm tăng hơn mức chung của lớp, phần mạnh, giao bài nâng cao.

**Giao bộ ôn** lấy tới 8 câu từ ngân hàng cùng khối: câu đúng kĩ năng em hay sai trước, câu dễ trước, bỏ câu em đã gặp trong đề và câu đi kèm bài đọc; tạo thành bài giảng ngắn, hạn 3 ngày. **Chọn gói có sẵn** mở trang Giao bài mới, lọc sẵn môn, mạch và chọn sẵn em.

## 5. Bộ lọc ở Giao bài mới
- Nơi tính: `packages/data/src/assignPick.ts`. Số trong ngoặc ở mỗi lựa chọn là số bài còn lại nếu chọn nó, sau khi áp các ô lọc khác.
- Mặc định lọc đúng khối của lớp. Khối đó chưa có bài nào thì hiện mọi khối. Tìm không thấy mà khối khác có thì app chỉ chỗ.
- **Gợi ý cho lớp** xếp: mạch lớp đạt dưới 60% (bản đồ kiến thức từ 3 em; bài kiểm tra từ 10 lượt trả lời thì dùng số của bài kiểm tra), rồi bài đúng học kì này, mới soạn; bài đã giao cho lớp xuống cuối. Mỗi bài có nhãn lí do.
- Học kì lấy từ tên bài (*HK2*, *học kì II*).
- Địa chỉ mở sẵn bộ lọc: `/giao-bai/moi?loai=qpack&lop=…&mon=toan&mach=Phân số&hs=id1,id2`.

## 6. Tệp Excel
- Của lớp: **Tổng hợp** (kèm cách hiểu từng số), **Phổ điểm**, **Từng bài**, **Từng em**, **Điểm từng bài**, **Nội dung**, **Từng câu**, **Qua các đợt**. Xuất đúng đợt, môn, loại bài đang chọn.
- Của một em: **Các bài kiểm tra**, **Nội dung**, **Hướng hỗ trợ**.

## Mã nguồn
| Phần | Tệp |
|---|---|
| Tính toán, có kiểm thử | `packages/data/src/exam/stats.ts`, `packages/data/src/assignPick.ts` |
| Đọc dữ liệu | `exam_stats`, `exam_stats_student` (SQL 64); bản demo trong `packages/data/src/exam/demo.ts` |
| Excel | `packages/data/src/export/examStatsXlsx.ts` |
| Trang | `apps/teacher/src/pages/exam/ExamStats.tsx`, `apps/teacher/src/components/StudentExams.tsx`, `apps/teacher/src/components/ExamCharts.tsx`, `apps/teacher/src/pages/assign/PickContent.tsx` |
| Kiểm thử | `thongKeKiemTra.test.ts`, `chonBaiGiao.test.ts`, `supabase/tests/database/thong_ke_kiem_tra.test.sql`, `e2e/thong-ke-kiem-tra.spec.ts` |
