# Ứng dụng riêng của giáo viên (SQL 40)

Giáo viên tự thêm app để dạy lớp mình, không cần nhờ quản trị. **Ai thêm thì người đó thấy và sửa được.**

| | App chung của trường | App riêng của giáo viên |
|---|---|---|
| Ai thêm, sửa, xoá | Quản trị | Giáo viên đã thêm |
| Giáo viên nào thấy | Mọi giáo viên | Chỉ người đã thêm |
| Học sinh nào thấy | Cả trường | Học sinh các lớp người đó dạy (chủ nhiệm hoặc dạy cùng) |
| Cách kết nối | LTI 1.3 hoặc mã nhúng "Đăng nhập bằng OPEN-EDU" | Chỉ LTI 1.3 |
| Quản trị | Toàn quyền | Xem, sửa, tắt, xoá, hoặc **Cho cả trường dùng** |

## Giáo viên
1. App giáo viên → nhóm **Dạy học** → **Ứng dụng của tôi** → **Thêm ứng dụng**.
2. Nhập tên và các địa chỉ người làm app đưa (Login URL, Launch URL, JWKS URL; Deep link URL nếu app cho chọn bài) → **Lưu**.
3. Bấm **Cấu hình LTI**, gửi phần đó cho người làm app để họ nối phía app.
4. Vào **Trang học** để *Chọn bài trong app* hoặc *Thêm cả ứng dụng* cho lớp. Học sinh cũng thấy app ở **Ứng dụng học**.

Chỉ cho một số em, một số lớp dùng: bấm **Ai được vào** cạnh app (`docs/PHAN_QUYEN.md`).

Sửa, tắt, xoá bất cứ lúc nào. App đã có điểm của học sinh thì không xoá được, chỉ tắt được.
Trang web thường (YouTube, Quizizz, trang HTML) không cần thêm ở đây: dùng **Trang học → Thêm trang web**.

## Quản trị
**Quản trị → Ứng dụng kết nối** có cả app riêng, ghi tên giáo viên đã thêm.
- **Tắt** app riêng: giáo viên thấy *Quản trị đã tắt*, không tự bật lại, không sửa, không xoá được.
- **Cho cả trường dùng**: app thành app chung; giáo viên đã thêm không sửa được nữa.

## Vì sao app riêng chỉ dùng LTI
Mã nhúng "Đăng nhập bằng OPEN-EDU" trao cho app **một phiên đăng nhập của học sinh**, nên app phải được quản trị xét. LTI chỉ
gửi tên, tên đăng nhập, lớp của em. Máy chủ còn kiểm tra theo từng lớp: app riêng không mở được, không đọc hay ghi điểm, không gửi xAPI
ở lớp mà người thêm không dạy. Giáo viên thôi dạy lớp nào thì app tự hết dùng được ở lớp đó.

## Cài đặt (một lần)
1. Triển khai lại Edge Function `lti`: `npx supabase@latest functions deploy lti --project-ref <ref> --no-verify-jwt --use-api`.
   Bản mới chạy được cả khi chưa có SQL 40, nên triển khai **trước**.
2. Supabase → **SQL Editor** → dán `supabase/migrations/20261222000002_v2_ung_dung_rieng.sql` → **Run**. Chạy lại được. Không cần SQL 39.
3. Đưa bản app mới lên Vercel (học sinh và giáo viên). Đưa lên trước cũng được: khi chưa có SQL 40, *Ứng dụng của tôi* báo cần chạy
   SQL 40, các phần khác dùng như cũ.

## Mã
- CSDL: `external_apps.scope` ('school' | 'teacher'), `external_apps.admin_off`, bốn policy `external_apps_own_*`, `list_lti_tools()`, `get_external_app()`.
- Giao thức: `LtiTool.ownerId`, `allowedIn()` trong `packages/data/src/lti/platform.ts`; kho dữ liệu ở `supabase/functions/lti/index.ts`.
- Màn hình: `apps/teacher/src/pages/admin/ConnectApps.tsx` (`mine` = màn của giáo viên).
- Kiểm thử: `supabase/tests/database/ung_dung_rieng.test.sql`, `packages/data/src/__tests__/{lti,connect}.test.ts`, `e2e/bridge-lti.spec.ts`.
