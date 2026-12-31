# Bài nộp & lưu trữ

## Thầy/cô — Chấm bài → *Bài nộp & lưu trữ* (`/bai-nop`)

Mở từ trang Chấm bài (nút *Bài nộp & lưu trữ*), trang Bài viết (*Tải bài làm / bảng chấm*) hoặc thanh bên.

- **Xem theo bài** (một bài, cả lớp) hoặc **theo học sinh** (một em, mọi bài). Mỗi dòng: trạng thái, mức / điểm, số ảnh,
  dung lượng ảnh, ngày nộp. Dòng dưới bảng liệt kê em chưa nộp.
- **Tải bài làm cả lớp (.zip + bảng chấm)**: tệp nén gồm `00_de-bai.txt`, `00_bang-cham_<bài>.xlsx`, mỗi em một thư mục
  `01_Ten Hoc Sinh/` (ảnh `trang-1.jpg`…, `bai-danh-may.txt`, `nhan-xet.txt` nếu đã chấm). Tên tệp không dấu (mở tốt trên Windows).
  Tích chọn vài bài rồi *Tải về (.zip)* để tải riêng các bài đó (xem theo học sinh: mỗi bài một thư mục).
- **Bảng chấm Excel** (*Chỉ tải bảng chấm*): STT, Họ và tên, Trạng thái, **Mức (T/H/C)** (có danh sách chọn), **Điểm**
  (không có khi tiêu chí không tính điểm), **Nhận xét cho học sinh**, **Lời nhắn cho phụ huynh**, Ghi chú riêng,
  Mã bài nộp, Mã học sinh (đừng sửa). Chỉ điền sẵn kết quả **đã duyệt**; bản AI chưa duyệt để trống.
- **Tải lên bảng chấm**: máy đối chiếu từng dòng (mã bài nộp → mã HS → họ tên), cho xem trước:
  - dòng có mức / điểm → *Lưu & duyệt* (như GV tự chấm; nhận xét trống thì dùng câu mẫu theo mức);
  - chỉ sửa nhận xét → giữ mức, điểm cũ;
  - em chưa nộp bài trên máy → *Tạo bài trên giấy & chấm* (bài nộp hộ, tuỳ chọn);
  - dòng trống → giữ nguyên; bài đã duyệt không đổi gì → bỏ qua (tuỳ chọn);
  - dòng lỗi (mức lạ, điểm quá thang, trùng tên, không có trong lớp) → báo, không lưu.
- **Xoá nhiều bài** (tích chọn — cùng một bài nhiều em, hoặc một em nhiều bài):
  - **Xoá ảnh, giữ kết quả**: xoá ảnh bài làm khỏi kho; giữ mức, điểm, nhận xét, chữ đánh máy; bài ghi “Đã xoá ảnh”.
    HS / phụ huynh vẫn thấy kết quả (ghi chú “ảnh đã được cất đi”). Nên tải về máy trước.
  - **Xoá hẳn**: xoá bài nộp (cả ảnh, mức, điểm, nhận xét). Không hoàn tác.
- Xoá một bài viết (trang Bài viết) giờ xoá luôn ảnh bài làm của bài đó (trước đây ảnh còn lại thành tệp mồ côi).

## Quản trị — *Lưu trữ* (`/quan-tri/luu-tru`)

- Dung lượng **trên máy chủ Supabase**: tổng, ảnh bài nộp, ảnh thảo luận, ảnh tự luận và tệp đề kiểm tra, tệp mồ côi. Tệp đã chuyển sang Google Drive (SQL 55) tính riêng ở thẻ **Google Drive**, bản ở Supabase giữ tới cuối tháng (SQL 58): [NOP_BAI.md](NOP_BAI.md#ảnh-bài-làm-ngoài-hộp-nộp-bài-sql-55).
- Bảng theo **tài khoản giáo viên**: số lớp phụ trách (chủ nhiệm hoặc GV của lớp), số HS các lớp đó, số bài nộp,
  ảnh bài nộp (số ảnh, dung lượng), ảnh thảo luận, tổng, lần tải lên gần nhất. Sắp xếp theo cột, tìm GV, **Xuất Excel**.
  Lớp nhiều GV thì ảnh của lớp tính cho mỗi GV.
- **Tệp mồ côi** (ảnh của bài viết, câu tự luận, đề kiểm tra, thảo luận đã xoá): xem danh sách và xoá.
- **Sao lưu dữ liệu** (cần SQL 39): *Tải bản sao lưu* → `sao-luu-openedu_<ngày>.zip`, mỗi bảng một tệp JSON. Không gồm mật khẩu, khoá bí mật và ảnh.
  Máy nhớ ngày tải gần nhất và nhắc khi quá một tuần. Tệp có thông tin học sinh: cất ở nơi chỉ nhà trường mở được.
- Bản dùng thử (demo): dung lượng ảnh mẫu là ước tính.

## Dữ liệu (SQL 30 — `supabase/migrations/20261205000001_v2_luu_tru.sql`)

- `v2.rubrics.scoring` ('diem' | 'muc'), `v2.submissions.files_cleared_at`.
- `submission_files_info(ids)` — số ảnh + byte từng bài (GV của lớp; đọc `storage.objects.metadata.size`).
- `submissions_clear_files(ids)` — bỏ ảnh khỏi bài (GV của lớp), trả đường dẫn; app xoá tệp bằng Storage API
  (Supabase không cho xoá thẳng bảng storage.objects). Thiếu SQL 30 thì không xoá gì.
- `admin_storage_usage()`, `admin_orphan_files(limit)` — chỉ quản trị. Chính sách `storage_admin_delete`: quản trị xoá được
  ảnh bài nộp / thảo luận / đề kiểm tra (dọn tệp mồ côi).
- SQL 55 thay `submission_files_info`, `admin_orphan_files`, `admin_pupil_files`: dung lượng từng bài tính cả ảnh đã sang Drive, danh sách dọn có thêm kho `exam-files`.
- Mã: `packages/data/src/luutru/` (demo, supabase, sheet — bảng chấm + tệp nén), `apps/teacher/src/pages/assess/Submissions.tsx`,
  `GradeSheetUpload.tsx`, `apps/teacher/src/pages/admin/Storage.tsx`.
- Kiểm thử: `packages/data/src/__tests__/luutru.test.ts`, `supabase/tests/database/luu_tru.test.sql`, `e2e/luu-tru.spec.ts`.
