# Google Tasks trên Tổng quan giáo viên (SQL 38, 61)

Việc GV ghi trên điện thoại (Google Tasks, Gmail “Thêm vào Việc cần làm”, Lịch Google) hiện ở **Tổng quan** của app giáo
viên. **Chỉ đọc** (`tasks.readonly`). GV chỉ kết nối được bằng **đúng email Google** bắt buộc.
Hướng dẫn người dùng: `docs/huong-dan/google-tasks.md`. ⚠ **Chưa thử với Google thật**. Phần gọi Google mới được kiểm
thử bằng phản hồi giả, theo tài liệu của Google tháng 12/2026.

## Luồng
```
App GV (Tổng quan)                       Edge Function google-tasks                   Google
  bấm "Kết nối" ── GIS initCodeClient (popup, login_hint = email bắt buộc,
                   scope: openid email tasks.readonly, include_granted_scopes=false) ──▶ chọn tài khoản, đồng ý
  ◀── code ──────────────────────────────────────────────────────────────────────────────
  POST {action:'connect', code} ──▶ đổi code (client secret; redirect_uri = Origin trang, dự phòng 'postmessage')
                                    kiểm id_token: iss, aud, exp, email_verified, email == email bắt buộc
                                    sai email → thu hồi token, 403 'wrong_email'
                                    lưu refresh token (AES-GCM) vào v2.google_task_links
  POST {action:'list'} mỗi 2 phút ─▶ refresh → access token (nhớ trong bộ nhớ hàm) → tasklists + tasks
                                    (showCompleted=false, showAssigned=true; ≤20 danh sách, ≤300 việc/danh sách, ≤600 việc)
  POST {action:'disconnect'} ──────▶ thu hồi ở Google + xoá dòng
```
Google Tasks **không có webhook**, nên “đồng bộ” là app hỏi lại:
- Hỏi mỗi `GTASKS_REFRESH_MS` = 2 phút khi tab đang mở.
- Hỏi khi quay lại tab.
- Hỏi khi GV bấm *Làm mới*.

## Email bắt buộc (`gtasks/email.ts`)
1. `v2.google_emails.email`: chỉ **quản trị** đăng kí, qua RPC `google_email_set`.
2. Nếu không có: email đăng nhập (`auth.users.email`), trừ khi là email tự đặt `…@<STUDENT_EMAIL_DOMAIN>` /
   `…@parent.<miền>`.
3. Nếu vẫn không có: không kết nối được, mã lỗi `no_email`.

So sánh email: không phân biệt hoa/thường; với Gmail, bỏ dấu chấm và coi `googlemail.com` là `gmail.com`.

Khi email bắt buộc đổi:
- Quản trị đổi qua `google_email_set`: kết nối bằng tài khoản khác bị xoá ngay.
- Trường hợp khác: `status` / `list` của hàm tự xoá kết nối không còn khớp.

## Dữ liệu (SQL 38 — `20261221000001_v2_google_tasks.sql`, SQL 61 — `20270108000001_v2_google_tasks_quyen.sql`)
| Bảng / hàm | Ghi chú |
|---|---|
| `v2.google_emails(user_id, email, set_by, set_at)` | RLS bật, **không policy**: app đọc qua RPC |
| `v2.google_task_links(user_id, google_email, refresh_token, scope, connected_at, last_sync_at, last_error)` | RLS bật, **không policy**, `revoke all` với anon/authenticated: chỉ service role (Edge Function) |
| `v2.google_email_list()` | Quản trị: email đăng kí, email đăng nhập, trạng thái kết nối của GV/quản trị |
| `v2.google_email_set(p_user, p_email)` | Quản trị: đăng kí / đổi / xoá (`''`). Chỉ cho GV/quản trị; kiểm dạng email |

**SQL 61** cấp quyền cho service role: chỉ đọc `google_emails`; đọc, ghi, xoá `google_task_links`. Thiếu SQL 61 thì hàm bị CSDL từ chối
(`permission denied for table google_emails`, HTTP 403) ngay ở `status`, và thẻ báo cần chạy SQL 61.

Refresh token được mã hoá trước khi lưu (`gtasks/seal.ts`):
- Định dạng `v1.<iv>.<bản mã>`, AES-GCM.
- Khoá = SHA-256(`openedu-google-tasks:` + `GOOGLE_CLIENT_SECRET`). Ai lộ bản sao CSDL nhưng không có secret của
  hàm thì token cũng vô dụng.
- Đổi secret thì mọi GV phải kết nối lại: `openToken` trả null → hàm xoá kết nối và báo mã `revoked`.

## Cài đặt
Các bước cho quản trị: `docs/huong-dan/google-tasks.md` › Phần B.

| Ở đâu | Biến | Ghi chú |
|---|---|---|
| Vercel — app giáo viên | `VITE_GOOGLE_CLIENT_ID` | Dùng chung với Google Classroom; `tools/make-headers.mjs` mở CSP cho `accounts.google.com` |
| Supabase Secrets | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Thiếu thì `status.configured = false` (thẻ ẩn) |
| Supabase Secrets | `STUDENT_EMAIL_DOMAIN` | Mặc định `openlms.edu`, phải trùng `VITE_STUDENT_EMAIL_DOMAIN` |
| Supabase Secrets | `CORS_ORIGINS` | Phải có địa chỉ app giáo viên (như các hàm khác) |

Triển khai hàm: `npx supabase@latest functions deploy google-tasks --project-ref <ref> --use-api`. Hàm dùng kiểm JWT mặc
định, như `grade`. Không cần mở thêm CSP `connect-src`, vì app chỉ gọi hàm Supabase, không gọi thẳng Google.

## Mã
- Thuần, chép sang Deno bằng `tools/sync-scoring.mjs`: `packages/data/src/gtasks/` → `supabase/functions/_shared/gtasks/`.
  Gồm:
  - `email.ts`: email bắt buộc, kiểm id_token.
  - `google.ts`: OAuth, Tasks API, mã lỗi tiếng Việt.
  - `seal.ts`: mã hoá token.
  - `view.ts`: nhóm theo hạn.
- Edge Function: `supabase/functions/google-tasks/index.ts`.
- App:
  - `packages/data/src/googletasks/`: nguồn Supabase / demo, hook.
  - `packages/data/src/export/gis.ts`: `requestGoogleCode`, `preloadGoogle`.
  - `apps/teacher/src/components/GoogleTasksCard.tsx`.
  - `apps/teacher/src/pages/admin/GoogleEmail.tsx`.
- Bản demo:
  - Hộp chọn tài khoản giả (một email đúng `<tên đăng nhập>@truong-demo.edu.vn`, một Gmail cá nhân sai) và việc mẫu
    theo ngày hôm nay.
  - Lưu ở khoá localStorage `oe.gtasks.demo.v1`. e2e thêm việc “từ điện thoại” bằng cách sửa khoá này.

## Kiểm thử
- `packages/data/src/__tests__/gtasks.test.ts` gồm:
  - email bắt buộc, Gmail dấu chấm;
  - id_token: sai ứng dụng, hết hạn, chưa xác minh, sai email;
  - đổi mã với redirect dự phòng, lỗi `invalid_grant`, `invalid_client`, mất mạng;
  - đọc việc nhiều trang, lọc việc xong / ẩn / xoá, chỉ nhận https;
  - API chưa bật, 401;
  - mã hoá token, nhóm theo hạn;
  - bản demo: chọn nhầm email, quản trị đổi email.
- `supabase/tests/database/google_tasks.test.sql`:
  - GV / HS không đọc được token, không tự đăng kí email;
  - quản trị đăng kí / đổi / xoá; đổi email thì gỡ kết nối cũ;
  - service role đọc email, ghi và xoá được kết nối (SQL 61).
- `supabase/tests/database/quyen_ham.test.sql`: mọi bảng Edge Function đọc thẳng đều đã cấp quyền cho service role.
- `e2e/google-tasks.spec.ts`:
  - GV chọn nhầm rồi chọn đúng tài khoản, việc hiện theo hạn, thêm việc rồi Làm mới, ngắt kết nối;
  - quản trị đăng kí email.

## Giới hạn
- Chỉ xem. Đánh dấu xong từ OPEN-EDU cần phạm vi `tasks` (sửa), hiện chưa làm.
- Hạn chỉ có ngày: Tasks API bỏ phần giờ.
- App **External** ở trạng thái **Testing**: Google thu hồi refresh token sau 7 ngày, GV phải kết nối lại. Dùng
  Internal (Workspace) hoặc xác minh ứng dụng.
- Google chỉ cấp refresh token ở lần đồng ý đầu tiên. Vì vậy:
  - Ngắt kết nối luôn thu hồi ở Google, để lần sau được cấp lại.
  - Kết nối lại khi chưa thu hồi mà vẫn còn token cũ cùng email: dùng tiếp token cũ.
  - Không còn token cũ: báo lỗi `no_refresh`, GV bấm kết nối lần nữa.
