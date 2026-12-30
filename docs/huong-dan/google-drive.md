# Nối Google Drive để chứa bài nộp: từng bước cho quản trị

> Nối xong thì ảnh, PDF, ghi âm học sinh gửi vào **Hộp nộp bài** nằm ở Google Drive của trường, không chiếm chỗ trên Supabase.
> Ảnh câu tự luận, Bài viết, đề kiểm tra, bài vẽ, ghi âm cũng tự chuyển sang đó ([cần thêm SQL 55](../NOP_BAI.md#ảnh-bài-làm-ngoài-hộp-nộp-bài-sql-55)).
> Làm **một lần**, theo đúng thứ tự **A → B → C → D → E → F**. Không cần thẻ ngân hàng, không phải trả tiền cho Google Cloud.

Cách dùng Hộp nộp bài hằng ngày: [Hộp nộp bài](../NOP_BAI.md).

## Chuẩn bị

| Cần có | Ghi chú |
|---|---|
| **Tài khoản Google làm kho** | Bài của cả trường nằm ở đây. Nên là tài khoản còn nhiều dung lượng và do trường giữ |
| Tài khoản **Vercel** | Nơi chạy app giáo viên |
| Tài khoản **Supabase** | Quyền *Owner* hoặc *Administrator* của dự án |
| Tài khoản **quản trị** OPEN-EDU | Để bấm nút nối ở phần E |

**Địa chỉ app giáo viên.** Mở app giáo viên, chép phần đầu của thanh địa chỉ, tính từ `https://` tới hết tên miền, **không có dấu `/` ở cuối**.
Tài liệu này viết là `https://gv.truong.edu.vn`; thầy/cô thay bằng địa chỉ thật của trường.

| Đúng | Sai |
|---|---|
| `https://gv.truong.edu.vn` | `https://gv.truong.edu.vn/` (thừa dấu `/`) |
| | `https://gv.truong.edu.vn/quan-tri/luu-tru` (thừa phần sau) |
| | `gv.truong.edu.vn` (thiếu `https://`) |

**Mẹo để không lẫn tài khoản.** Mở một **cửa sổ ẩn danh** (Ctrl+Shift+N), chỉ đăng nhập đúng tài khoản làm kho, rồi làm phần A, B và E trong cửa sổ đó.
Phần C, D (Vercel, Supabase) làm ở cửa sổ thường.

**Máy chủ đã sẵn sàng chưa?** Vào app giáo viên → **Quản trị → Lưu trữ**, xem thẻ **Google Drive chứa bài của học sinh**:

| Thẻ ghi | Nghĩa là |
|---|---|
| *Máy chủ chưa có mã ứng dụng Google* | Đúng chỗ rồi, làm từ phần A |
| *Cần chạy tệp SQL 46* | Vào Supabase → **SQL Editor**, dán tệp `supabase/migrations/20261226000002_v2_nop_bai.sql` → **Run**, rồi mới làm phần A |
| *Máy chủ nhận bài chưa được bật* | Chạy `trien-khai-ham.bat`, hoặc triển khai hàm `nop-bai` ([Hộp nộp bài](../NOP_BAI.md#cài-một-lần-quản-trị)) |
| Có nút **Nối Google Drive** | Phần A và D đã xong. Kiểm lại B, C rồi sang phần E |

## Chọn cách nối

Google cho chọn **một lần**, sau này không đổi được. Đổi cách nghĩa là tạo ứng dụng mới, và ứng dụng mới **không mở được** tệp do ứng dụng cũ tạo.

| | Cách 1: Personal | Cách 2: External | Cách 3: Internal |
|---|---|---|---|
| Dành cho | Kho là Gmail, chỉ cần Google Drive | Kho là Gmail, và **nhiều giáo viên** sẽ nối Google Tasks, Google Classroom | Kho là email trường dùng **Google Workspace** |
| Ai nối được | Chỉ tài khoản đã tạo ứng dụng | Mọi tài khoản Google | Mọi tài khoản trong tên miền trường |
| Bị ngắt sau 7 ngày | Không | Có, cho tới khi bấm được *Publish app* | Không |
| Cần trang giới thiệu, trang chính sách riêng tư | Không | Có | Không |

**Đa số trường nên dùng Cách 1.** Các phần A–F dưới đây viết cho Cách 1. Cách 2 và Cách 3 chỉ khác phần A, xem [cuối tài liệu](#cách-2-external).

---

## Phần A. Tạo ứng dụng ở Google

### A1. Bật xác minh hai bước cho tài khoản làm kho
Google bắt buộc điều này với ai dùng Google Cloud.
1. Mở https://myaccount.google.com/signinoptions/twosv
2. Đăng nhập **tài khoản làm kho**, làm theo hướng dẫn trên màn hình. Đã bật rồi thì bỏ qua.

### A2. Mở trang tạo ứng dụng
1. Mở https://console.cloud.google.com/auth/overview/personal
2. Nhìn ảnh đại diện ở góc trên bên phải: phải **đúng tài khoản làm kho**. Sai thì bấm vào ảnh để đổi.
   Chỉ tài khoản đang tạo ứng dụng mới nối được Drive sau này.
3. Lần đầu vào Google Cloud: chọn nước **Vietnam**, đánh dấu ô đồng ý điều khoản, bấm **Agree and continue**.
   Lời mời dùng thử (*Free trial*) hay nhập thẻ thì bỏ qua.

### A3. Điền và tạo
1. Mục dự án: để nguyên. Google tự tạo dự án mới tên `personal-mode-app`.
2. **Application type**: chọn **Web application**.
3. Điền địa chỉ app giáo viên vào **cả hai** ô, mỗi ô bấm **Add URI** rồi dán:
   - **Authorized JavaScript origins**: `https://gv.truong.edu.vn`
   - **Authorized redirect URIs**: `https://gv.truong.edu.vn`

   Trang này chỉ có ô *Authorized redirect URIs*? Điền ô đó, tạo xong rồi làm thêm bước A5.
4. Ô **Use this client for an AI-powered agent**: **không** đánh dấu.
5. Đánh dấu ô đồng ý điều khoản, bấm **Continue**.

### A4. Chép hai mã, đừng đóng vội
Google hiện hộp **OAuth client created**:

| Mã | Trông như | Dán ở đâu |
|---|---|---|
| **Client ID** | `1234567890-abc….apps.googleusercontent.com` | Vercel (phần C) **và** Supabase (phần D) |
| **Client secret** | `GOCSPX-…` | **Chỉ** Supabase (phần D) |

- Client secret **chỉ hiện một lần này**. Bấm **Download JSON** để có bản lưu, rồi mới đóng hộp.
- Client secret là mật khẩu của ứng dụng. Không gửi qua Zalo hay email, không dán vào Vercel, không chụp màn hình gửi ai.

### A5. Kiểm lại địa chỉ
1. Mở https://console.cloud.google.com/auth/clients và bấm vào tên ứng dụng vừa tạo.
2. Xem mục **Authorized JavaScript origins** đã có địa chỉ app giáo viên chưa. Chưa có thì bấm **Add URI**, dán vào, bấm **Save**.
3. Google ghi rằng thay đổi có hiệu lực sau 5 phút tới vài giờ.

## Phần B. Bật Google Drive API
1. Mở https://console.cloud.google.com/apis/library/drive.googleapis.com
2. Nhìn tên dự án ở thanh trên cùng: phải là `personal-mode-app` (dự án ở A3). Khác thì bấm vào tên và chọn lại.
3. Bấm **Enable**. Nút đổi thành **Manage** là xong.

Thầy/cô muốn xem cả **Google Tasks** của chính tài khoản này trên Tổng quan thì bật thêm:
https://console.cloud.google.com/apis/library/tasks.googleapis.com

## Phần C. Điền Client ID ở Vercel
1. Mở https://vercel.com/dashboard và chọn dự án của **app giáo viên** (không phải app học sinh).
2. **Settings → Environment Variables**, thêm một biến:

   | Ô | Điền |
   |---|---|
   | Name (Key) | `VITE_GOOGLE_CLIENT_ID` |
   | Value | Client ID ở bước A4 |
   | Environments | Có **Production** |

3. Bấm **Save**. Vercel nhắc biến `VITE_` lộ ra trình duyệt thì cứ lưu: Client ID không phải bí mật.
4. **Bắt buộc dựng lại app**, vì biến mới chưa có tác dụng với bản đang chạy: mở **Deployments** → dòng trên cùng có chữ *Production* →
   dấu **⋯** → **Redeploy** → bấm **Redeploy** lần nữa.
5. Đợi dòng mới hiện **Ready**.

## Phần D. Điền hai mã ở Supabase
1. Mở https://supabase.com/dashboard/project/_/functions/secrets và chọn dự án của trường.
   Đường đi trong trang: **Edge Functions → Secrets**.
2. Thêm **hai** dòng, gõ đúng tên, chữ in hoa:

   | Key (Name) | Value |
   |---|---|
   | `GOOGLE_CLIENT_ID` | Client ID, **giống hệt** ở Vercel |
   | `GOOGLE_CLIENT_SECRET` | Client secret |

3. Bấm **Save**. Có tác dụng ngay, không phải triển khai lại hàm. Các dòng có sẵn (như `CORS_ORIGINS`) thì để nguyên.

Khi dán, đừng để thừa dấu cách hay dấu ngoặc kép ở hai đầu.

## Phần E. Nối trong OPEN-EDU
1. Mở app giáo viên, bấm **Ctrl+F5** để lấy bản mới, đăng nhập tài khoản **quản trị**.
2. Vào **Quản trị → Lưu trữ**, tìm thẻ **Google Drive chứa bài của học sinh**.

   ![Thẻ Google Drive khi chưa nối](img/qt-10-drive-chua-noi.png)

3. Bấm **Nối Google Drive**. Một cửa sổ nhỏ của Google mở ra. Không thấy thì trình duyệt đang chặn: bấm biểu tượng chặn ở cuối thanh địa chỉ,
   chọn **Luôn cho phép**, rồi bấm lại.
4. Chọn **đúng tài khoản làm kho**.
5. Google hỏi quyền *xem, chỉnh sửa, tạo và xoá những tệp Google Drive cụ thể mà bạn dùng với ứng dụng này*. Có ô vuông thì **đánh dấu**, rồi bấm **Tiếp tục**.
   Quyền này chỉ cho OPEN-EDU đụng tới tệp do chính nó tạo. Ảnh, tài liệu khác trong Drive app không thấy được.
6. Thẻ đổi sang **Đã nối**, hiện tài khoản và dung lượng.
7. Bấm **Gửi thử một tệp**:

   ![Đã nối và gửi thử](img/qt-11-drive-gui-thu.png)

   | App báo | Nghĩa là |
   |---|---|
   | *Gửi được. Máy học sinh gửi tệp thẳng lên Google Drive.* | Tốt nhất |
   | *Kho dùng được… tệp sẽ đi qua máy chủ OPEN-EDU* | Vẫn dùng bình thường, chậm hơn một chút |

8. Mở https://drive.google.com bằng tài khoản làm kho: có thư mục **OPEN-EDU - Bài nộp**. Tệp thử đã được app dọn vào thùng rác.

## Phần F. Thử như một học sinh
1. Giáo viên: **Hộp nộp bài** → tạo hộp cho lớp → **Mở**.
2. Học sinh: đăng nhập ở điện thoại → trang Nhà → **Nộp bài** → chụp hoặc chọn một ảnh → gửi.
3. Giáo viên mở lại hộp: thấy bài, bấm vào xem được ảnh gốc.
4. Trong Drive: tệp nằm ở `OPEN-EDU - Bài nộp / Năm học … / tên lớp / tên hộp`.
5. Xoá bài thử trong app.

**Xong!** Từ nay không phải đăng nhập Google lại, trừ khi quyền bị gỡ hoặc kho bỏ không suốt 6 tháng.

---

## Gặp sự cố

### Cửa sổ Google báo lỗi
| Thấy | Lí do | Cách sửa |
|---|---|---|
| `Error 400: origin_mismatch` | Địa chỉ app giáo viên chưa có hoặc sai ở *Authorized JavaScript origins* | Làm lại A5, xem kĩ dấu `/` ở cuối. Đợi ít nhất 5 phút |
| `Error 401: invalid_client` | Client ID ở Vercel sai hoặc chép thiếu | Sửa biến ở phần C, rồi **Redeploy** |
| `client_user_mismatch` | Chọn tài khoản khác với tài khoản đã tạo ứng dụng | Bấm nối lại, chọn đúng tài khoản ở A2 |
| *Google chưa xác minh ứng dụng này* | Chỉ gặp ở Cách 2 | Đây là ứng dụng do trường tạo: bấm **Nâng cao → Tiếp tục** |
| `admin_policy_enforced`, hoặc báo quản trị viên chặn | Google Workspace của trường chặn ứng dụng ngoài | Nhờ người quản trị Workspace, xem [Cách 3](#cách-3-internal) |

### App báo lỗi
| Thấy | Cách sửa |
|---|---|
| *Máy chủ chưa có mã ứng dụng Google* | Thiếu hoặc gõ sai tên một trong hai dòng ở phần D |
| *Chưa cấu hình VITE_GOOGLE_CLIENT_ID* | Chưa điền biến ở phần C, chưa **Redeploy**, hoặc trình duyệt còn giữ bản cũ: bấm Ctrl+F5 |
| *Không tải được thư viện đăng nhập Google* | Chưa **Redeploy** sau khi thêm biến, hoặc mạng trường chặn `accounts.google.com` |
| *Trình duyệt chặn cửa sổ bật lên* | Cho phép cửa sổ bật lên cho trang này |
| *Cấu hình Google của trường chưa đúng* | Client secret sai, hoặc Client ID ở Vercel và Supabase không giống nhau. Dán lại |
| *Địa chỉ app giáo viên chưa được khai báo trong Google Cloud* | Thiếu địa chỉ ở một trong hai ô của A3 |
| *Dự án Google Cloud của trường chưa bật "Google Drive API"* | Làm phần B, đúng dự án. Đợi vài phút rồi gửi thử lại |
| *Lúc nối chưa đánh dấu ô cho phép…* | Bấm nối lại và đánh dấu ô quyền |
| *Google chưa cấp quyền dài hạn* | Bấm **Nối Google Drive** thêm lần nữa |
| *Google không còn cho OPEN-EDU dùng kho Drive này* | Quyền đã bị gỡ, hoặc kho bỏ không 6 tháng, hoặc Cách 2 còn ở *Testing* quá 7 ngày. Bấm **Nối lại Google Drive**, chọn đúng tài khoản cũ |
| *Kho Google Drive đã đầy* | Mua thêm dung lượng, hoặc xoá bài cũ trong app rồi dọn thùng rác của Drive |

**Mất Client secret.** Vào https://console.cloud.google.com/auth/clients → bấm tên ứng dụng → **Add secret** → chép mã mới → thay `GOOGLE_CLIENT_SECRET` ở Supabase
→ vào app bấm **Ngắt kết nối** rồi **Nối lại Google Drive**. Bài đã nộp vẫn còn. Sau đó xoá mã cũ ở trang Google.

---

## Giữ kho an toàn
- **Đừng xoá, chuyển, đổi chủ tệp bằng tay trong Drive**: app sẽ không mở được bài. Muốn xoá thì xoá trong app.
- **Đừng xoá dự án** `personal-mode-app` ở Google Cloud, và đừng gỡ OPEN-EDU ở https://myaccount.google.com/permissions
- Ai đăng nhập được tài khoản làm kho thì xem được bài của cả trường. Giữ mật khẩu cẩn thận, giữ xác minh hai bước luôn bật.
- Cất tệp JSON ở A4 vào nơi riêng tư, đừng để trong thư mục chia sẻ.
- Đổi kho sang tài khoản khác thì app không mở được bài cũ nữa. App hỏi lại trước khi đổi.
- Bài có thể có hình và giọng nói của trẻ: báo và xin phép phụ huynh trước. Mẫu ở [Hộp nộp bài](../NOP_BAI.md#xin-phép-phụ-huynh).

## Nối xong thì phần nào khác cũng đổi
Google Drive, Google Tasks và Google Classroom dùng chung một mã ứng dụng, nên:
- Thẻ **Google Tasks** hiện ra ở Tổng quan của **mọi giáo viên**. Với Cách 1, chỉ tài khoản đã tạo ứng dụng nối được; người khác bấm nối sẽ bị Google từ chối
  (`client_user_mismatch`), hoặc thấy lời nhắc quản trị chưa đăng kí email. Nên báo trước để thầy/cô bỏ qua thẻ này.
- Nút Google Classroom ở **Xuất / nhập dữ liệu** cũng bật, cùng giới hạn trên.

---

## Cách 2: External
Dùng khi nhiều giáo viên cùng nối Google Tasks bằng Gmail riêng.

⚠ Google đòi **trang giới thiệu** và **trang chính sách riêng tư** công khai thì mới cho phát hành. OPEN-EDU **chưa có sẵn** hai trang này; phải làm trước.
Chưa phát hành (*Testing*) thì Google **ngắt sau 7 ngày** và học sinh không nộp được bài.

1. Mở https://console.cloud.google.com/projectcreate , tạo dự án tên `OPEN-EDU`.
2. Mở https://console.cloud.google.com/auth/branding → **Get started**:
   - *App information*: tên `OPEN-EDU`, email hỗ trợ → **Next**.
   - *Audience*: **External** → **Next**.
   - *Contact information*: email của thầy/cô → **Next**.
   - *Finish*: đánh dấu đồng ý → **Continue** → **Create**.
3. Vẫn ở **Branding**: thêm tên miền ở *Authorized domains* trước, rồi điền *Application home page* và *Application privacy policy link* → **Save**. Không cần logo.
4. **Data Access → Add or remove scopes**: chọn `openid`, `.../auth/userinfo.email`, `https://www.googleapis.com/auth/drive.file`
   (thêm `.../auth/tasks.readonly` nếu dùng Google Tasks) → **Update** → **Save**.
5. **Audience → Publish app** → xác nhận. Trạng thái phải là **In production**. Nút mờ là Branding còn thiếu.
6. **Clients → Create client → Web application** → điền hai ô như A3 → **Create** → làm tiếp A4, B, C, D, E.
   Nối trước khi phát hành thì sau khi phát hành phải **ngắt và nối lại**, vì quyền cấp lúc *Testing* vẫn chỉ sống 7 ngày.

Quyền `drive.file` thuộc loại thường, Google không bắt duyệt. Quyền xem Google Tasks thì thuộc loại nhạy cảm: chưa được Google duyệt thì giáo viên thấy
*“Google chưa xác minh ứng dụng này”*, và cả ứng dụng chỉ nhận tối đa 100 người.

## Cách 3: Internal
Dùng khi trường có Google Workspace và kho là email trường.
1. Đăng nhập bằng email trường, tạo dự án **trong tổ chức của trường**, rồi làm như Cách 2 bước 2 nhưng ở *Audience* chọn **Internal**.
2. Không cần trang chính sách riêng tư, không cần phát hành. Bỏ qua Cách 2 bước 3 và 5.
3. **Clients → Create client → Web application** → điền hai ô như A3 → **Create** → làm tiếp A4, B, C, D, E.
4. Google báo quản trị viên chặn: người quản trị Workspace vào https://admin.google.com → **Security → Access and data control → API controls →
   Manage App Access → Configure new app** → dán Client ID → chọn đơn vị → **Trusted** → **Finish**.

---

*Tên nút và quy định của Google, Vercel, Supabase được đối chiếu với trang trợ giúp của họ ngày 30/12/2026; giao diện có thể đổi. Phần OPEN-EDU gọi Google mới được kiểm
bằng phản hồi giả, chưa chạy với tài khoản thật: gặp màn hình khác tài liệu thì chụp lại (che Client secret) và báo người phụ trách app.*

Nguồn: [Personal mode và bắt đầu với Google Auth Platform](https://support.google.com/cloud/answer/15544987) ·
[Audience](https://support.google.com/cloud/answer/15549945) · [Clients](https://support.google.com/cloud/answer/15549257) ·
[Branding](https://support.google.com/cloud/answer/15549049) · [Khi nào quyền hết hạn](https://developers.google.com/identity/protocols/oauth2) ·
[Quyền của Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) ·
[Xác minh hai bước](https://docs.cloud.google.com/docs/authentication/mfa-requirement) ·
[Biến ở Vercel](https://vercel.com/docs/environment-variables/managing-environment-variables) ·
[Secrets ở Supabase](https://supabase.com/docs/guides/functions/secrets)
