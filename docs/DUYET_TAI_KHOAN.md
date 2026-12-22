# Duyệt tài khoản mới (SQL 39)

Ai cũng đăng kí được, nhưng tài khoản chỉ dùng được sau khi **quản trị duyệt**. Trong lúc chờ, mở trang nào cũng chỉ
thấy màn **Đang chờ quản trị duyệt**.

## Ai phải chờ, ai không
| Cách có tài khoản | Phải chờ duyệt? |
|---|---|
| Tự đăng kí ở `/dang-ky` (giáo viên, phụ huynh, học sinh) | **Có** |
| Phụ huynh tạo tài khoản bằng **mã của con** trên phiếu thầy/cô gửi | Không — mã là bằng chứng của nhà trường |
| Quản trị / GVCN tạo sẵn (Tài khoản, Lớp học, nhập từ Excel) | Không |
| Tài khoản đã có trước SQL 39 | Không — giữ nguyên |

## Người đăng kí
1. Trang đăng nhập → **Đăng kí tài khoản** (app giáo viên cũng dẫn tới đây).
2. Chọn *Giáo viên / Phụ huynh / Học sinh*, nhập họ tên, email hoặc số điện thoại, mật khẩu, lời nhắn (dạy lớp nào, con là ai…).
3. **Gửi đăng kí** → màn *Đang chờ quản trị duyệt*. Trang tự kiểm tra mỗi 30 giây; duyệt xong là tự mở. Có nút **Kiểm tra lại** và **Đăng xuất**.
4. Bị từ chối thì màn này ghi lí do quản trị nhập.

## Quản trị
Thanh bên → nhóm **Quản trị** → **Duyệt tài khoản** (`/quan-tri/duyet-tai-khoan`). Số cạnh mục là số người đang chờ;
quản trị cũng nhận thông báo ở chuông và ở *Việc hôm nay*.

- **Duyệt**: chọn lại vai trò nếu người đăng kí chọn nhầm. Học sinh **phải chọn lớp**. Phụ huynh nên chọn luôn **con**
  (không chọn thì phụ huynh nhập mã liên kết sau).
- **Từ chối**: ghi lí do (không bắt buộc). Từ chối nhầm thì mở thẻ *Đã từ chối* và bấm Duyệt.
- Không duyệt thẳng ai thành quản trị. Cấp quyền quản trị bằng SQL (xem dưới).
- Chỉ duyệt người mình biết. Không chắc thì gọi số điện thoại nhà trường đang lưu, đừng gọi số ghi trong lời nhắn.

## Cài đặt (làm một lần, đúng thứ tự)
1. Supabase → **SQL Editor** → dán toàn bộ `supabase/migrations/20261222000001_v2_duyet_tai_khoan.sql` → **Run**. Chạy lại được.
2. Triển khai lại Edge Functions `school-admin`, `grade`, `ai-gateway`:
   `npx supabase@latest functions deploy grade ai-gateway --project-ref <ref> --use-api` và
   `npx supabase@latest functions deploy school-admin --project-ref <ref> --no-verify-jwt --use-api`.
3. Đưa bản app mới lên Vercel (học sinh và giáo viên).
4. *(Nên làm)* Supabase → **Authentication → Sign In / Providers** → tắt **Allow new users to sign up**. Trang `/dang-ky` tạo tài khoản
   qua hàm máy chủ nên vẫn chạy. Dự án Supabase dùng chung với app khác thì xem app đó có cần tự đăng kí không trước khi tắt.

Chưa chạy SQL 39 mà đã có app mới: trang đăng kí và trang duyệt báo cần chạy SQL 39; các phần khác vẫn dùng bình thường.

## Quản trị đầu tiên của một trường mới
Authentication → Users → **Add user** (bật *Auto Confirm*), rồi chạy trong SQL Editor (thay email):

```sql
insert into v2.profiles (id, role, name, username)
  select id, 'admin', 'Quản trị', 'admin' from auth.users where email = '<email>'
  on conflict (id) do update set role = 'admin', username = 'admin';
delete from v2.signup_requests where user_id in (select id from v2.profiles);
```

## Mã
- CSDL: `v2.signup_requests`, `my_signup()`, `signup_list()`, `signup_pending_count()`, `signup_decide()`; hàm chỉ cho máy chủ
  `signup_gate()`, `signup_submit()`.
- Edge Function `school-admin`, hành động `sign-up`: kiểm tra, giới hạn số lần gửi theo địa chỉ mạng (lưu dạng băm), tạo tài khoản, ghi yêu cầu.
- Hợp đồng: `Profile.approval` (có → app chỉ hiện màn chờ), `SignupInput`, `SignupRequest`, `SignupDecision`.
- App học sinh: `pages/account/SignUp.tsx`, `pages/account/Waiting.tsx`. App giáo viên: `pages/Waiting.tsx`, `pages/admin/Signups.tsx`.
- Kiểm thử: `supabase/tests/database/duyet_tai_khoan.test.sql`, `packages/data/src/__tests__/school.test.ts`, `e2e/duyet-tai-khoan.spec.ts`.
