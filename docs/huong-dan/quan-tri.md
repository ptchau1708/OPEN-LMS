# OPEN-EDU — Hướng dẫn cho quản trị trường

Dành cho GV tin học / cán bộ CNTT được giao quản trị. Phần kĩ thuật sâu: `supabase/README.md`,
`tools/migrate-v1/README.md`, kế hoạch chuyển: `docs/CUTOVER.md`, triển khai: `docs/TRIEN_KHAI_VERCEL.md`.
Tài khoản quản trị dùng **cùng app với giáo viên** ([giao-vien.md](giao-vien.md)) và có thêm nhóm **Quản trị** ở cuối thanh bên.

**Mục lục:** [1. Tài khoản & quyền](#1-tài-khoản--quyền) · [2. Các trang Quản trị](#2-các-trang-quản-trị-trong-app) ·
[3. Mật khẩu](#3-mật-khẩu) · [4. Việc định kì](#4-việc-định-kì) · [5. Sao lưu](#5-sao-lưu--khôi-phục) ·
[6. Chuyển dữ liệu app cũ](#6-chuyển-dữ-liệu-từ-app-cũ) · [7. Bảo mật](#7-bảo-mật--quyền-riêng-tư) ·
[8. App di động](#8-app-di-động) · [9. Google](#9-google-tasks-classroom) · [10. Sự cố](#10-sự-cố-thường-gặp)

## 1. Tài khoản & quyền
| Vai trò | Làm được |
|---|---|
| Học sinh | Học, làm bài, nộp bài viết, xem sao/linh vật của mình |
| Giáo viên | Quản lý **lớp mình**: bài giảng, giao bài, chấm, TT27, thi đua, điểm danh |
| Phụ huynh | Chỉ đọc dữ liệu **con được liên kết**; chỉ bài đã duyệt, TT27 đã chốt, mục lớp cho xem |
| Quản trị (`admin`) | Mọi lớp, mọi tài khoản, báo cáo toàn trường, các trang Quản trị |

- Mọi người đăng nhập ở **một địa chỉ chung** (địa chỉ app học sinh). Giáo viên, quản trị được tự chuyển sang Bàn làm việc
  giáo viên. Cần biến `VITE_TEACHER_URL` (Vercel, dự án học sinh) — xem `docs/DANG_NHAP_CHUNG.md`.
- Tài khoản dùng chung với app cũ (Supabase Auth). Học sinh: tên đăng nhập = phần trước `@` của email.
- Tài khoản phụ huynh tạo **mới** bằng mã liên kết do GVCN in (mật khẩu phụ huynh của app cũ không dùng lại).

## 2. Các trang Quản trị trong app
Đăng nhập bằng tài khoản quản trị → nhóm **Quản trị** cuối thanh bên. Mục nào hay vào thì bấm ngôi sao để đưa lên **Hay dùng**.
Năm mục đầu (Bảng quản trị, Nội dung toàn trường, Giao diện, Tủ đồ – huy hiệu, Nhật ký) cần chạy **SQL 47**: `docs/QUAN_TRI.md`.

### Bảng quản trị
![Bảng quản trị](img/qt-08-bang-quan-tri.png)

Trang mở đầu của quản trị: việc đang chờ xử lí, con số toàn trường, danh sách **sửa gì ở đâu** và các thay đổi gần đây.

### Giao diện
![Giao diện](img/qt-09-giao-dien.png)

- **Tên, logo, màu**: đổi rồi nhìn khung *Xem trước*, vừa ý thì bấm **Lưu**. *Lời nhắn ở trang đăng nhập* hợp để ghi cách lấy lại mật khẩu.
- **Bảng tin**: *Thêm bảng tin* → viết nội dung → chọn ai thấy → đặt giờ hiện, giờ tắt nếu cần → **Lưu**. Giáo viên bấm × thì bảng tin thôi hiện trên máy đó.
- **Thực đơn giáo viên**: bấm vào số mục để mở một nhóm. Sửa tên ngay trong ô, mũi tên để đưa lên xuống, **Ẩn**, đổi nhóm, **Thêm mục** mở trang web khác.
- **Trang nhà học sinh**: làm tương tự với thanh dưới và các ô ở góc lớp.
- **Sửa chữ**: chọn app → gõ vài chữ đang thấy trên màn hình (không cần dấu) → viết câu mới → **Lưu**.

Ẩn chỉ cho gọn, vẫn tìm được bằng Ctrl+K. Muốn khoá hẳn một chức năng thì dùng [Phân quyền](#26-phân-quyền). **Về bản gốc** trả lại như lúc đầu.

### Nội dung toàn trường
![Nội dung toàn trường](img/qt-10-noi-dung.png)

- Chọn loại (bài giảng, câu hỏi, gói, đề, bài giao, thảo luận…), tìm theo tên hoặc người soạn, lọc theo thầy cô, khối, lớp.
- **Sửa** để đổi nhanh tên, khối, môn, hạn nộp…; **Mở trang soạn** để sửa đầy đủ.
- Tích nhiều mục để **Chia sẻ**, **Để riêng**, **Giao cho thầy cô…** (thầy cô nghỉ dạy, chuyển trường) hoặc **Xoá** một lượt.
- Trước khi xoá, app nói rõ xoá theo bao nhiêu lượt học, bài làm. Mục đã xoá nằm trong thùng rác 60 ngày.

### Tủ đồ, huy hiệu
Đổi tên món đồ, số bông hoa cần để đổi (mỗi sao em học được kèm một bông hoa); bỏ tích **Dùng** để ẩn món. Huy hiệu: đổi tên, dòng cách nhận, **Mốc**, bỏ tích **Trao** để thôi trao. Em đã có thì vẫn giữ.

**Đồ cao cấp** (cần SQL 48): đổi mốc sao của 5 hạng, tên món, bỏ tích **Dùng** để ẩn món. Nâng mốc thì em đã mặc món nào vẫn giữ món đó. Chi tiết: `docs/LINH_VAT.md`.

![Đồ cao cấp](img/qt-12-do-cao-cap.png)

### Nhật ký, thùng rác
![Nhật ký](img/qt-11-nhat-ky.png)

- **Nhật ký**: ai đã đổi gì, lúc nào, trước và sau ra sao. Bấm **Hoàn tác** để trả về như trước.
- **Thùng rác**: **Khôi phục** (đủ cả bài làm của học sinh) hoặc **Xoá hẳn**.
- **Lỗi app**: lỗi hai app tự gửi về. Cần nhờ sửa phần mềm thì chụp danh sách này gửi kèm.

### 2.0 Duyệt tài khoản
![Duyệt tài khoản](img/qt-06-duyet-tai-khoan.png)

Người tự đăng kí chỉ dùng được app **sau khi thầy/cô duyệt**; trước đó họ chỉ thấy màn *Đang chờ quản trị duyệt*.
Số cạnh mục là số người đang chờ.

- **Duyệt**: xem lại vai trò, chọn **lớp** (học sinh) hoặc **con** (phụ huynh) → *Duyệt*. Người đó vào được ngay.
- **Từ chối**: ghi lí do để họ đọc. Từ chối nhầm thì mở thẻ *Đã từ chối* và bấm *Duyệt*.
- Chỉ duyệt người mình biết. Phụ huynh có **mã của con** trên phiếu thì không cần duyệt.

Cài đặt và chi tiết: `docs/DUYET_TAI_KHOAN.md` (cần chạy **SQL 39**).

### 2.1 Quản lí lớp
![Quản lí lớp](img/qt-01-quan-li-lop.png)

**Thêm lớp** (tên lớp, khối, giáo viên chủ nhiệm) · **Sửa** để đổi tên, khối, GVCN. Sĩ số tự đếm.
**Giáo viên cùng dạy** (GV bộ môn): mở **Sửa** → thêm tên. Họ thấy và dạy lớp như chủ nhiệm, trừ việc cấp tài khoản.
Đổi chủ nhiệm: người cũ không vào được lớp nữa, trừ khi tích *Giữ làm giáo viên cùng dạy*. Chi tiết: `docs/QUAN_LI_TAI_KHOAN.md`.
Đầu năm học: tạo lớp năm mới, chuyển HS lên lớp, gán GVCN. Thầy/cô xếp tổ, thêm HS ở mục *Lớp học* của mình.

### 2.2 Tài khoản
![Tài khoản](img/qt-02-tai-khoan.png)

- Chọn *Học sinh* / *Giáo viên* / *Phụ huynh*. Ô **Tìm** tìm trong toàn trường.
- **Sửa**: sửa tên gõ sai, chuyển lớp, **Khoá tài khoản** (học sinh chuyển trường, giáo viên nghỉ dạy). Dữ liệu cũ vẫn còn, mở khoá được.
- **Cho một giáo viên làm quản trị**: thẻ *Giáo viên* → **Sửa** → **Cho làm quản trị** (cần SQL 47). Nên có ít nhất hai quản trị. Không ai tự đổi vai trò của chính mình.
- GVCN tự sửa được tên học sinh lớp mình ở *Lớp học* → nút **bút chì** (cần SQL 43).
- GVCN tự xoá được học sinh khỏi lớp mình ở *Lớp học* → nút **thùng rác** (cần SQL 49). Em chuyển sang *Chưa xếp lớp*, dữ liệu còn nguyên.
  Em chuyển trường thì thầy/cô quản trị vào **Sửa** → **Khoá tài khoản**.
- **Chuyển nhiều em**: tích các em → chọn lớp ở thanh hiện ra → **Chuyển**.
- **Thẻ QR**: làm thẻ đăng nhập cho học sinh lớp 1, lớp 2 rồi in. Em quét thẻ là vào học.
- **Thêm học sinh** một lớp: chọn lớp → dán cột **Họ tên** (mỗi dòng một em; dán thẳng từ Excel/Word được, STT và dòng
  tiêu đề tự bỏ, *Họ đệm* và *Tên* ở hai cột riêng cũng được) → **Tạo tài khoản & in phiếu**. **Mật khẩu chỉ hiện một lần** — in hoặc tải về ngay.
- **Nhập từ Excel** (học sinh nhiều lớp, hoặc giáo viên): xem [bên dưới](#nhập-cả-trường-từ-một-tệp-excel).
- **Tải danh sách**: tệp Excel học sinh hoặc giáo viên toàn trường, không có mật khẩu. Sửa rồi nhập lại được.
- **Thêm giáo viên**: họ tên, tên đăng nhập (tuỳ chọn) → *Tạo & in phiếu*. Phân công lớp ở mục *Quản lí lớp*.
- Giáo viên mới nhận **mật khẩu tạm**, lần đầu đăng nhập phải đặt mật khẩu mới.
- **Cấp lại mật khẩu**: app hỏi xác nhận trước khi đổi. Học sinh nhận mật khẩu mới trên phiếu; giáo viên nhận **mật khẩu tạm** (phải đổi khi đăng nhập).
- Cột **Email Google (Google Tasks)** ở bảng giáo viên: đăng kí email Google cho từng GV (mục [9](#9-google-tasks-classroom)).
- Lớp nhiều em: GVCN cũng tạo được tài khoản cho lớp mình từ tệp VnEdu (*Xuất / nhập dữ liệu → Nhập danh sách*).

#### Nhập cả trường từ một tệp Excel
![Nhập học sinh từ Excel](img/qt-14-nhap-danh-sach.png)

1. *Tài khoản* → thẻ **Học sinh** hoặc **Giáo viên** → **Nhập từ Excel** → **Tải tệp mẫu**.
2. Điền họ tên, lớp (học sinh) hoặc họ tên, lớp chủ nhiệm (giáo viên). Nhiều lớp ghi chung một trang, hoặc mỗi lớp một trang tính.
   Tệp danh sách tải từ VnEdu cũng đọc được.
3. **Chọn tệp** → xem lại từng lớp: em mới, em đã có, em có thể trùng tên. Em *có thể trùng* thì app chưa tạo, thầy/cô chọn giúp.
4. Bấm **Tạo … tài khoản** → **in phiếu mật khẩu ngay**, phiếu chỉ hiện một lần.

Lớp chưa có thì được mở mới. Nhập lại cùng một tệp không tạo trùng ai.

### 2.3 Lưu trữ
![Lưu trữ](img/qt-03-luu-tru.png)

Dung lượng trên máy chủ: ảnh bài nộp, ảnh thảo luận, ảnh tự luận, tệp đề kiểm tra, **tệp mồ côi** (ảnh của bài đã xoá — xem và xoá được). Bảng theo **từng
giáo viên**: số lớp, HS, bài nộp, dung lượng, lần tải lên gần nhất; **Tính lại**, **Xuất Excel**.
**Sao lưu dữ liệu**: bấm **Tải bản sao lưu** mỗi tuần (mục [5](#5-sao-lưu--khôi-phục)).
Muốn giảm dung lượng: nhắc GV vào *Chấm bài → Bài nộp & lưu trữ* tải bài về máy rồi **Xoá ảnh, giữ kết quả**.

**Google Drive chứa bài của học sinh**: tệp gửi vào *Hộp nộp bài* nằm ở một tài khoản Google của trường, không chiếm chỗ trên Supabase.
Ảnh câu tự luận, Bài viết, đề kiểm tra, bài vẽ, ghi âm cũng tự chuyển sang đó sau khi học sinh nộp; bản trên Supabase được giữ tới 22 giờ ngày cuối tháng rồi tự xoá, kho Supabase đầy 90% thì xoá sớm hơn (cần SQL 55, 57, 58 và hàm `kho-anh`). **Quản trị không phải bấm gì.**

![Google Drive chứa bài của học sinh](img/qt-07-google-drive.png)

- Cài một lần, từng bước có hình: [Nối Google Drive](google-drive.md). Xong thì bấm **Nối Google Drive** và chọn tài khoản làm kho.
- Bấm **Gửi thử một tệp** sau khi nối, và mỗi khi giáo viên báo học sinh không gửi được bài.
- Dòng **Ảnh, ghi âm bài làm** cho biết đã chuyển bao nhiêu tệp, bao nhiêu tệp đang chuyển. Dòng **Còn giữ ở Supabase** cho biết ngày xoá, dòng **Kho Supabase đã dùng** cho biết còn bao nhiêu chỗ. Chỉ để xem. Chi tiết: [Ảnh bài làm trên Google Drive](../NOP_BAI.md#ảnh-bài-làm-ngoài-hộp-nộp-bài-sql-55).
- **Đừng xoá hay chuyển tệp bằng tay trong Drive**, app sẽ không mở được bài. Thẻ báo Google không còn cho dùng kho thì bấm **Nối lại Google Drive**, chọn đúng tài khoản cũ.

### 2.4 Cài đặt trường
![Cài đặt trường](img/qt-04-nam-hoc.png)

- **Tên trường** (in trên phiếu, giấy khen), **Năm học**, **Kì đánh giá hiện tại** (GK1, CK1, GK2, Cuối năm — dùng cho báo
  cáo "TT27 đã chốt" và mặc định khi xuất TT27).
- **Ngày bắt đầu học kì I, học kì II**: báo cáo bài giao và thống kê thi đua theo học kì tính từ các ngày này. Để trống thì từ 1/9 và 16/1.
- **Hạn mức AI mỗi ngày**: số lượt mỗi người được dùng, xem [Hạn mức AI](#hạn-mức-ai).
- **Môn học của trường**: đổi tên hiển thị, tên ngắn, hoặc **ẩn** môn trường không dạy — áp dụng cho mọi tài khoản.
  Câu hỏi, bài giảng cũ của môn bị ẩn vẫn dùng được.
- **Thêm môn của trường** (vd Giáo dục địa phương, Kĩ năng sống): đặt tên, tên ngắn, lớp học môn đó, màu → **Thêm vào danh sách** →
  **Lưu môn học**. Môn mới có ngay ở ngân hàng câu hỏi, bài giảng, giao bài, danh mục kĩ năng. Môn đã có câu hỏi, bài học thì không xoá được, bỏ tích *Dùng* để ẩn.
- **Kho nội dung mẫu**: nạp khoảng 120 câu hỏi mẫu, 6 bài giảng mẫu và tiêu chí chấm vào ngân hàng của trường (làm một lần
  khi trường mới bắt đầu).

![Môn học của trường](img/qt-15-mon-hoc.png)

### Mẫu dùng chung
![Mẫu dùng chung](img/qt-13-mau-dung-chung.png)

Nhóm *Quản trị* → **Mẫu dùng chung**. Sửa một lần, cả trường dùng:
- **Hành vi thi đua**: tên, biểu tượng, số điểm. Lớp nào thầy/cô đã tự sửa thì giữ danh sách riêng; muốn theo trường thì vào *Thi đua* của lớp →
  **Sửa danh sách hành vi** → **Dùng danh sách của trường**.
- **Mẫu tin phụ huynh**: các nút mẫu ở trang *Phụ huynh → Soạn tin*. Bấm tên mẫu để sửa chữ, mũi tên để đổi thứ tự.
- **Câu nhận xét**: câu gợi ý khi chấm bài viết theo ba mức. Ai đã tự sửa mẫu của mình thì vẫn dùng mẫu riêng.

**Về bản gốc** để bỏ hết phần đã sửa. Cần **SQL 52**.

### 2.5 Ứng dụng kết nối
![Ứng dụng kết nối](img/qt-05-ung-dung.png)

Cho app hoặc trang HTML bên ngoài dùng **"Đăng nhập bằng OPEN-EDU"** và ghi kết quả học vào hồ sơ HS.
**Thêm ứng dụng** (tên, địa chỉ được phép) → **Mã nhúng** gửi cho người làm app; **Sửa**, **Tắt** bất cứ lúc nào.
Chỉ đăng kí app nhà trường tin cậy. Điểm từ app ngoài hiện riêng trong hồ sơ, không cộng sao. App theo chuẩn **LTI 1.3**:
thêm ở đây rồi GV chọn bài ở *Trang học*. Chi tiết: `docs/KET_NOI_APP_NGOAI.md`, `docs/KET_NOI_LTI.md`.
Gửi cho người viết app LTI: tệp *lti_config.json* (nút **Cấu hình LTI**) kèm `docs/LTI13_HUONG_DAN_KET_NOI.md`.

**App riêng của giáo viên**: giáo viên tự thêm app ở *Ứng dụng của tôi*, chỉ người đó và học sinh lớp người đó dạy thấy. Danh sách ở đây
có cả các app này, ghi tên giáo viên. **Tắt** thì giáo viên không tự bật lại được; **Cho cả trường dùng** để chuyển thành app chung.
Chi tiết: `docs/UNG_DUNG_RIENG.md`.

**Trang được phép nhúng** (trong *Trang học*): danh sách trang web được hiện trong bài giảng và Trang học (có sẵn YouTube,
Google Drive, Wordwall, Canva, Padlet, GeoGebra, Scratch…). GV và quản trị đều thêm / bớt được.

### 2.6 Phân quyền
Nhóm *Lớp và học sinh* → **Phân quyền** (cần SQL 44). Mặc định mọi thứ đều mở. Có ba phần:
- **Theo lớp**: chọn cho học sinh một lớp, như GVCN làm.
- **Học sinh cả trường**: **Tắt** ở đây thì mọi lớp đều tắt, GVCN không tự mở lại được.
- **Giáo viên**: mỗi mục chọn *Mọi giáo viên*, *Một số…* hoặc *Tắt* (tự thêm ứng dụng, trợ giúp AI, đề kiểm tra, phụ huynh…).

Tổng quan, Lớp học, Giao bài & kết quả, Chấm bài, Cài đặt luôn mở với giáo viên; quản trị luôn dùng được mọi mục. Chi tiết: `docs/PHAN_QUYEN.md`.

### Hạn mức AI
Đặt ở **Cài đặt trường → Hạn mức AI mỗi ngày** (cần SQL 52): soạn câu hỏi, chấm bài, học sinh tự nhờ AI chấm, gợi ý, lời động viên, giọng đọc.
Lưu là có tác dụng ngay. Ghi 0 để tắt; để trống thì theo mức của máy chủ dưới đây.

Mức của máy chủ nằm ở **Supabase → Edge Functions → Secrets**. Không đặt thì dùng số mặc định.

| Secret | Mặc định | Tính cho |
|---|---|---|
| `AI_DAILY_LIMIT_GRADE` | 200 | lượt chấm bài, mỗi giáo viên mỗi ngày |
| `AI_DAILY_LIMIT_GENERATE` | 60 | lượt soạn câu hỏi, đọc đề, ma trận từ ảnh (mỗi trang một lượt), mỗi giáo viên mỗi ngày |
| `AI_DAILY_LIMIT_HINT` | 40 | lượt gợi ý, mỗi học sinh mỗi ngày |
| `AI_DAILY_LIMIT_SPEAK` / `AI_DAILY_LIMIT_SPEAK_SCHOOL` | 80 / 600 | câu mới cần đọc thành tiếng, mỗi người / cả trường mỗi ngày |

Tắt giọng đọc của máy chủ: đặt `AI_SPEAK` = `off`. Chi tiết: `docs/KHO_ANH_AM_THANH.md`.

## 3. Mật khẩu
| Ai quên | Ai cấp lại | Ở đâu |
|---|---|---|
| Học sinh | GVCN hoặc quản trị | *Lớp học → Mật khẩu* hoặc *Tài khoản → Học sinh → Cấp lại mật khẩu* → in phiếu |
| Phụ huynh | GVCN hoặc quản trị | *Phụ huynh → Liên kết tài khoản → Cấp lại mật khẩu* (mật khẩu tạm) |
| Giáo viên | Quản trị | *Tài khoản → Giáo viên → Cấp lại mật khẩu* (mật khẩu tạm) |
| Quản trị | Tự lấy lại qua thư | *Quên mật khẩu?* hoặc Supabase Dashboard → Authentication → Users |

Ai đăng kí bằng **email thật** tự lấy lại được qua *Quên mật khẩu?* (cần cài gửi thư trên Supabase, xem `docs/MAT_KHAU.md`).
Tài khoản tên ngắn / số điện thoại (`…@openlms.edu`) không nhận được thư nên phải nhờ người cấp lại.

## 4. Việc định kì
| Khi nào | Việc |
|---|---|
| Hằng ngày (thí điểm, khi đã bật lịch đồng bộ) | Xem kết quả *Đồng bộ dữ liệu app cũ* (GitHub Actions); đỏ → báo Kĩ thuật. Lịch đang tắt: chạy tay bằng *Run workflow* |
| Hằng ngày | **Duyệt tài khoản**: xem ai đang chờ |
| Hằng tuần | **Lưu trữ → Tải bản sao lưu** |
| Hằng tuần | Dashboard → Reports: dung lượng CSDL (< 500 MB), lượt gọi Edge Functions (< 500 000/tháng), Realtime; trang **Lưu trữ** |
| Hằng tuần (nghỉ hè/Tết) | Mở app ít nhất 1 lần — project gói Free bị tạm dừng sau 7 ngày không dùng |
| Hằng tháng | `select v2.monthly_cleanup();` (nếu chưa bật `pg_cron`) |
| Hằng tuần | **Bảng quản trị**: xem *Cần xử lí* |
| Đầu học kì / năm học | **Cài đặt trường**: đổi kì đánh giá, đặt ngày bắt đầu hai học kì, xem lại hạn mức AI; **Quản lí lớp**: lớp mới, GVCN |
| Trước kì TT27 | Nhắc GV **Chốt chính thức** đúng hạn; *Báo cáo* xem tỉ lệ TT27 đã chốt; in bản in TT27 |

## 5. Sao lưu & khôi phục
- Gói Supabase Free **không có sao lưu tự động**. Mỗi tuần: *Quản trị → Lưu trữ → **Tải bản sao lưu*** → cất 2 nơi (ổ trường + đám mây trường).
  Tệp có thông tin học sinh, đừng gửi qua nhóm chat. Trong tệp không có mật khẩu và ảnh.
- Bản đầy đủ bằng `pg_dump` trước những lần thay đổi lớn: `docs/VAN_HANH.md` mục 1.
- Ảnh bài làm trong tháng có ở cả Supabase Storage và Google Drive của trường, tháng trước thì chỉ còn ở Google Drive (chưa nối Drive hoặc chưa chạy SQL 55 thì ở Supabase hết); gói HTML5/ảnh bài giảng ở Cloudflare R2.

## 6. Chuyển dữ liệu từ app cũ
```bash
export DATABASE_URL='postgresql://postgres.<ref>:<mật-khẩu>@...pooler.supabase.com:5432/postgres'
node tools/migrate-v1/run.mjs --dry-run   # chạy thử, đọc báo cáo
node tools/migrate-v1/run.mjs             # chạy thật
```
Báo cáo đối soát (`tools/migrate-v1/reports/reconcile-*.md`) so số lượng cũ ↔ mới: người dùng, lớp, thành viên, câu hỏi,
đề thi, kết quả, sao thi đua, AI chấm, TT27. Mọi dòng phải **OK**. Báo cáo có tên HS trong nhật ký → không gửi ra ngoài.

## 7. Bảo mật & quyền riêng tư
- Không chia sẻ `service_role key`, mật khẩu CSDL, client secret của Google; chỉ đặt trong GitHub Secrets / Supabase Secrets.
- Bộ kiểm thử bảo mật (`supabase/tests/database/*.test.sql`) chứng minh: HS không sửa được điểm, sao, đáp án,
  AI chấm, duyệt bài, TT27, không xem dữ liệu bạn khác; phụ huynh chỉ thấy con mình và bài đã duyệt. Chạy lại sau
  mỗi lần đổi migration: `tools/run-db-tests.sh` (CI chạy tự động).
- AI không nhận tên HS. Khóa AI chỉ ở Supabase Secrets.
- Khi tắt app cũ: xóa cột `public.parents.password`, gỡ `public` khỏi *Exposed schemas* (`docs/CUTOVER.md`).
- HS chuyển trường, GV nghỉ dạy: **Tài khoản → Sửa → Khoá tài khoản** (giữ dữ liệu, mở lại được).
- Phụ huynh yêu cầu xóa hẳn dữ liệu của HS: Dashboard → Authentication → xóa user → dữ liệu `v2` xóa theo; ảnh bài làm trên Google Drive vào thùng rác Drive sau hai ngày.

## 8. App di động
- App HS/phụ huynh và app GV đều **cài từ trình duyệt** (Thêm vào màn hình chính) và nhận thông báo đẩy.
- App HS Android/iOS đóng gói cho cửa hàng: `apps/learner/resources/README.md` (quyền camera, chính sách cửa hàng cho trẻ em).

## 9. Google (Tasks, Classroom)
Một **OAuth client** Google dùng chung cho Google Classroom (Xuất / nhập dữ liệu), Google Tasks (Tổng quan GV) và Google Drive chứa bài nộp
(mục [2.3](#23-lưu-trữ)).
Cài một lần cho cả trường:
1. Google Cloud: bật **Google Tasks API** (và Classroom API nếu dùng), tạo OAuth client *Web application*.
2. Vercel: biến `VITE_GOOGLE_CLIENT_ID` cho app giáo viên, rồi Redeploy.
3. Supabase Secrets: `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` (cho Google Tasks).
4. Chạy **SQL 38** rồi **SQL 61**, triển khai hàm `google-tasks`.

Sau đó đăng kí **Email Google** cho từng GV ở **Tài khoản → Giáo viên**. GV chỉ kết nối Google Tasks được bằng đúng
email này; GV đăng nhập bằng tên ngắn thì bắt buộc phải đăng kí.

![Đăng kí Email Google](img/qt-google-email.png)

Các bước chi tiết: [Nối Google Drive](google-drive.md); [Kết nối Google Tasks](google-tasks.md), phần B. Classroom: `docs/CAU_NOI_VNEDU_CLASSROOM.md`.

## 10. Sự cố thường gặp
| Hiện tượng | Kiểm tra |
|---|---|
| Không ai đăng nhập được | Project bị tạm dừng? Dashboard → *Restore*. Hết băng thông/quota? |
| GV đăng nhập ở địa chỉ chung không được chuyển sang app GV | Thiếu `VITE_TEACHER_URL` ở dự án Vercel học sinh |
| Tải đề, ma trận bằng ảnh báo không đọc được | Ảnh và PDF quét cần khoá AI trong Secrets và bản `ai-gateway` mới; chưa có thì GV dùng Word, Excel, PDF có chữ (`docs/DE_TU_TEP.md`) |
| AI không chấm (bài kẹt "Đang chấm") | Secrets `OPENROUTER_API_KEY`/`GEMINI_API_KEY`; nhật ký Edge Function `ai-grade`; hạn mức AI trong ngày |
| Lớp trực tiếp chập chờn | > 200 kết nối Realtime đồng thời? Dùng máy chủ LAN `pnpm relay` |
| TV báo "Quản trị trường chạy SQL 21" | Chạy SQL 21 (màn hình lớp không cần đăng nhập) |
| Người mới đăng kí báo "Đang chờ quản trị duyệt" | Đúng như thiết kế: vào **Duyệt tài khoản** |
| Trang đăng kí / duyệt / sao lưu báo cần SQL 39 | Chạy `supabase/migrations/20261222000001_v2_duyet_tai_khoan.sql` trong SQL Editor |
| Ứng dụng của tôi (app giáo viên) báo cần SQL 40 | Triển khai lại hàm `lti`, rồi chạy `supabase/migrations/20261222000002_v2_ung_dung_rieng.sql` (`docs/UNG_DUNG_RIENG.md`) |
| Trang Tổng quan của GV tải chậm khi trường học nhiều | Chạy SQL 41: `supabase/migrations/20261223000001_v2_tong_quan_nhanh.sql` (`docs/TOC_DO.md`) |
| Nút sửa tên ở trang Lớp học báo cần SQL 43 | Chạy `supabase/migrations/20261225000001_v2_sua_ten_hoc_sinh.sql` trong SQL Editor |
| Nút xoá học sinh ở trang Lớp học báo cần SQL 49 | Chạy `supabase/migrations/20261228000002_v2_xoa_hoc_sinh_khoi_lop.sql` trong SQL Editor (`docs/QUAN_LI_TAI_KHOAN.md`) |
| Trang Sơ đồ lớp báo cần SQL 50 | Chạy `supabase/migrations/20261229000001_v2_so_do_lop.sql` trong SQL Editor (`docs/SO_DO_LOP.md`) |
| Nút Rút lại ở trang Giao bài báo cần SQL 51 | Chạy `supabase/migrations/20261229000002_v2_rut_bai_da_giao.sql` trong SQL Editor (`docs/BAO_CAO_BAI_GIAO.md`) |
| Nút Rút lại ở ôn thi, đề kiểm tra, bài viết báo cần SQL 54; không có số báo khi em làm xong, nộp vào hộp | Chạy **SQL 54** `supabase/migrations/20270101000001_v2_bao_bai_moi_rut_bai.sql` rồi triển khai lại hàm `grade` (`docs/BAO_CAO_BAI_GIAO.md`) |
| Thầy/cô xoá bài mà học sinh chỉ thấy *Không thấy bài này*, trang Hôm nay không có dòng *Giáo viên đã thu hồi đề* | Chạy **SQL 63** `supabase/migrations/20270110000001_v2_bao_thu_hoi_de.sql` trong SQL Editor (`docs/BAO_CAO_BAI_GIAO.md`) |
| Thống kê kiểm tra, mục *Kiểm tra và hướng hỗ trợ* trong hồ sơ học sinh báo cần SQL 64 | Chạy **SQL 64** `supabase/migrations/20270111000001_v2_thong_ke_kiem_tra.sql` trong SQL Editor (`docs/THONG_KE_KIEM_TRA.md`) |
| Học sinh làm nhiều lần, thầy/cô đã chấm câu tự luận một lần mà vẫn báo *Chờ chấm* | Chạy **SQL 65** `supabase/migrations/20270112000001_v2_cham_mot_luot.sql` trong SQL Editor (`docs/GOI_CAU_HOI.md`, `docs/PHASE6_EXAM.md` mục 13) |
| **Đấu trường → Thống kê**, mục *Đấu trường và leo tháp* trong hồ sơ học sinh báo cần SQL 66 | Chạy **SQL 66** `supabase/migrations/20270113000001_v2_thong_ke_dau_truong.sql` trong SQL Editor (`docs/DAU_TRUONG.md` mục 6). Lượt leo tháp được lưu từ lúc chạy, nên chạy càng sớm càng có nhiều số liệu |
| Thống kê bông hoa báo cần SQL 62 | Chạy **SQL 62** `supabase/migrations/20270109000001_v2_thong_ke_bong_hoa.sql` trong SQL Editor, rồi triển khai lại hàm `grade` (`docs/BONG_HOA.md`) |
| Chế độ phòng thi báo cần SQL 60 | Chạy **SQL 60** `supabase/migrations/20270107000001_v2_phong_thi.sql` trong SQL Editor (`docs/PHONG_THI.md`) |
| Thẻ Google Tasks ở Tổng quan không hiện, hoặc báo cần SQL 61 | Chạy **SQL 61** `supabase/migrations/20270108000001_v2_google_tasks_quyen.sql` trong SQL Editor (`docs/GOOGLE_TASKS.md`) |
| Cài đặt trường, Mẫu dùng chung báo cần SQL 52 | Chạy `supabase/migrations/20261230000001_v2_mo_them_cai_dat.sql` trong SQL Editor (`docs/QUAN_TRI.md`) |
| Chọn *Chấm chính tả* mà kết quả vẫn chấm như cũ; Tổng quan không đếm gói câu hỏi, bài đọc; không xem được bài vẽ, ghi âm của em | Chạy **SQL 53** `supabase/migrations/20261231000001_v2_chinh_ta_thong_ke.sql` rồi `trien-khai-ham.bat` (`docs/CHINH_TA.md`, `docs/BAO_CAO_BAI_GIAO.md`) |
| Trang Phân quyền báo cần SQL 44 | Chạy `supabase/migrations/20261225000002_v2_phan_quyen.sql` trong SQL Editor, rồi triển khai lại hàm `lti` (`docs/PHAN_QUYEN.md`) |
| Nút Chia sẻ câu hỏi, gói báo cần SQL 45 | Chạy `supabase/migrations/20261226000001_v2_chia_se_cau_hoi.sql` trong SQL Editor (`docs/CHIA_SE_CAU_HOI.md`) |
| Hộp nộp bài báo cần SQL 46 | Chạy `supabase/migrations/20261226000002_v2_nop_bai.sql` trong SQL Editor (`docs/NOP_BAI.md`) |
| Bảng quản trị, Giao diện, Nội dung toàn trường báo cần SQL 47 | Chạy `supabase/migrations/20261227000001_v2_trang_quan_tri.sql` trong SQL Editor (`docs/QUAN_TRI.md`) |
| Linh vật, đồ cao cấp báo cần SQL 48 | Chạy `supabase/migrations/20261228000001_v2_linh_vat_cua_em.sql` trong SQL Editor (`docs/LINH_VAT.md`) |
| Đổi giao diện xong mà máy khác chưa thấy | Tải lại trang; để yên thì vài phút sau tự đổi |
| Lỡ xoá, lỡ sửa ở trang quản trị | **Nhật ký, thùng rác** → *Khôi phục* / *Hoàn tác* |
| HS không gửi được bài vào hộp | **Lưu trữ → Google Drive chứa bài nộp**: xem còn *Đã nối* không, còn chỗ không, rồi **Gửi thử một tệp** |
| GV báo không còn thấy câu, gói của đồng nghiệp | Đúng như thiết kế từ SQL 45: câu để riêng cho đến khi người soạn bấm **Chia sẻ**. Quản trị thấy hết và chia sẻ hộ được |
| GV báo mất một mục trên thanh bên, HS báo mất một ô | Xem **Phân quyền** (đang tắt?) và **Giao diện → Thực đơn giáo viên / Trang nhà học sinh** (đang ẩn?) |
| Phụ huynh không thấy con | Thiếu liên kết phụ huynh – con (GVCN tạo mã ở *Phụ huynh → Liên kết tài khoản*) |
| Link bài gửi qua Zalo trỏ sai địa chỉ | Thiếu `VITE_LEARNER_URL` ở dự án Vercel giáo viên |
| HS thấy sao "nhảy" khi thí điểm | GV còn ghi thi đua ở app cũ (xem `docs/CUTOVER.md` mục 3) |
| GV không thấy thẻ Google Tasks | Thiếu `VITE_GOOGLE_CLIENT_ID` / Secrets Google / hàm `google-tasks` (xem mục 9) |
| Báo "Phiên đăng nhập đã hết hạn" khi bấm nút (cấp lại mật khẩu, AI chấm…) | Phiên trên máy đó đã bị thu hồi (bản cũ: đăng xuất ở máy khác thoát luôn mọi máy). Đăng xuất rồi đăng nhập lại. Bản mới: đăng xuất chỉ thoát máy đang dùng; phiên bị thu hồi thì app tự về màn đăng nhập |
| Trang báo lỗi ngay sau khi cập nhật bản mới | Bấm **Tải lại**; app tự tải lại khi gặp tệp cũ đã bị thay |
