# Kết nối app với OPEN-EDU theo chuẩn LTI 1.3 — hướng dẫn cho nhà phát triển

> Dành cho người viết app (Python, Node, PHP, Java, .NET…) muốn chạy app **bên trong OPEN-EDU**:
> - Học sinh mở app từ OPEN-EDU, không phải đăng nhập lại.
> - App biết em là ai, học lớp nào.
> - Giáo viên chọn bài trong app để giao cho lớp.
> - App gửi điểm và dữ liệu học về hồ sơ học tập của em.
>
> Mọi giá trị, giới hạn và thông báo lỗi trong tài liệu này lấy đúng từ mã nguồn của OPEN-EDU:
> - Mã giao thức: `packages/data/src/lti/platform.ts`.
> - Edge Function: `supabase/functions/lti/index.ts`.
>
> Bài kiểm thử `packages/data/src/__tests__/lti.huong-dan.test.ts` đọc các ví dụ JSON và đoạn mã mẫu trong tài liệu này,
> chạy chúng qua đúng mã máy chủ mà Edge Function `lti` dùng, rồi so kết quả. Sửa máy chủ mà quên sửa tài liệu thì
> kiểm thử báo lỗi.
>
> Cập nhật: 21/12/2026. Tài liệu cho quản trị trường (cài phía OPEN-EDU): `docs/KET_NOI_LTI.md`.

**Mục lục**
1. [Tóm tắt: OPEN-EDU hỗ trợ gì](#1-tóm-tắt-open-edu-hỗ-trợ-gì)
2. [Kết nối trong 10 bước](#2-kết-nối-trong-10-bước)
3. [Trao đổi cấu hình](#3-trao-đổi-cấu-hình)
4. [Luồng mở app (OIDC + id_token)](#4-luồng-mở-app-oidc--id_token)
5. [Nội dung id_token](#5-nội-dung-id_token)
6. [Deep Linking — giáo viên chọn bài](#6-deep-linking--giáo-viên-chọn-bài)
7. [Gửi điểm (AGS)](#7-gửi-điểm-ags)
8. [Dữ liệu học chi tiết (xAPI — mở rộng của OPEN-EDU)](#8-dữ-liệu-học-chi-tiết-xapi--mở-rộng-của-open-edu)
9. [Chạy trong khung (iframe), Safari / iPad](#9-chạy-trong-khung-iframe-safari--ipad)
10. [An toàn: app phải kiểm tra gì](#10-an-toàn-app-phải-kiểm-tra-gì)
11. [Lỗi thường gặp](#11-lỗi-thường-gặp)
12. [Kiểm thử trước khi đưa vào dùng](#12-kiểm-thử-trước-khi-đưa-vào-dùng)
13. [Phụ lục: khóa, mã mẫu không dùng thư viện](#13-phụ-lục)

---

## 1. Tóm tắt: OPEN-EDU hỗ trợ gì

Trong LTI 1.3, OPEN-EDU đóng vai **Platform**, app của bạn là **Tool**.

| Đặc tả (1EdTech) | Hỗ trợ | Ghi chú |
|---|---|---|
| LTI 1.3 Core — `LtiResourceLinkRequest` | ✅ | Đăng nhập OIDC do bên thứ ba khởi tạo, id_token kí RS256, `response_mode=form_post` |
| Deep Linking 2.0 — `LtiDeepLinkingRequest` / `Response` | ✅ | Chỉ nhận content item loại `ltiResourceLink` |
| Assignment and Grade Services 2.0 (AGS) | ✅ | Đọc / tạo cột điểm, gửi điểm, đọc kết quả. **Không** sửa hay xoá cột điểm |
| OAuth2 client_credentials + JWT client assertion | ✅ | Access token sống 1 giờ |
| LTI Client Side postMessages + Platform Storage | ✅ | `lti.capabilities`, `lti.put_data`, `lti.get_data` |
| xAPI (mở rộng riêng của OPEN-EDU) | ✅ | Gửi từng câu trả lời kèm mã kĩ năng (mục 8) |
| Names and Role Provisioning Services (NRPS) | ❌ | App không lấy được danh sách lớp |
| Dynamic Registration | ❌ | Đăng kí bằng tay ở trang quản trị (mục 3) |
| Submission Review, Proctoring, `lti.frameResize`, `lti.close` | ❌ | |

**Ai mở app?**
- **Học sinh** mở bài: vai trò `Learner`.
- **Giáo viên** đi vào app qua luồng *chọn bài* (Deep Linking): vai trò `Instructor`.
- **Quản trị** mang hai vai trò: `Administrator` và `Instructor`.
- Phụ huynh không mở được app (không thuộc lớp nào).

## 2. Kết nối trong 10 bước

| # | Ai làm | Việc |
|---|---|---|
| 1 | App | Tạo cặp khóa RSA 2048 (mục 13.1). Công bố khóa công khai ở một **JWKS URL https** (hoặc gửi tệp `public.key`) |
| 2 | App | Làm 3 địa chỉ: **Login URL** (nhận GET và POST), **Launch URL** (nhận POST), **JWKS URL** (GET). Làm thêm **Deep link URL** nếu muốn giáo viên chọn bài |
| 3 | App → Trường | Gửi 3–4 địa chỉ trên cho quản trị OPEN-EDU |
| 4 | Trường | Quản trị → **Ứng dụng kết nối** → *Thêm ứng dụng* → tích **Kết nối chuẩn LTI 1.3** → điền các địa chỉ → *Lưu* |
| 5 | Trường → App | Bấm **Cấu hình LTI** ở dòng của app → **Chép lti_config.json**, gửi cho bạn. Tệp có Issuer, Client ID, Deployment ID, Auth login URL, Token URL, JWKS URL |
| 6 | App | Điền các giá trị đó vào thư viện LTI của bạn (mục 3.3) |
| 7 | App | Cho phép OPEN-EDU hiện app trong khung: `Content-Security-Policy: frame-ancestors <địa chỉ app học sinh>` và cookie `SameSite=None; Secure` (mục 9) |
| 8 | App | Kiểm `id_token` đúng mục 10. Dùng `sub` làm mã người dùng |
| 9 | App | Gửi điểm bằng AGS (mục 7); gửi dữ liệu từng câu bằng xAPI nếu cần (mục 8) |
| 10 | Cả hai | Chạy hết danh sách kiểm thử ở mục 12 bằng một lớp thử và một học sinh thử |

## 3. Trao đổi cấu hình

### 3.1 App gửi cho trường

Đây là các ô trong trang *Quản trị → Ứng dụng kết nối*:

| Ô | Ví dụ | Yêu cầu |
|---|---|---|
| **Login URL** | `https://doc.truong.edu.vn/lti/login` | https. OPEN-EDU mở bằng **GET** (tham số trên query) |
| **Launch URL** | `https://doc.truong.edu.vn/lti/launch` | https. Nhận **POST** biểu mẫu `id_token` + `state`. Đây cũng là `redirect_uri` mặc định |
| **Deep link URL** *(không bắt buộc)* | `https://doc.truong.edu.vn/lti/chon-bai` | https. Có ô này thì giáo viên mới thấy nút *Chọn bài trong app* |
| **JWKS URL** | `https://doc.truong.edu.vn/lti/jwks` | https, **truy cập được từ Internet** (máy chủ Supabase gọi tới), trả lời trong 5 giây, ≤ 64 KB, có khóa `kty: "RSA"` |
| *hoặc* **Khóa công khai** | `-----BEGIN PUBLIC KEY-----…` | Dùng khi không có JWKS URL. PEM dạng SPKI (`BEGIN PUBLIC KEY`, **không** phải `BEGIN RSA PUBLIC KEY`) hoặc một JWK dạng JSON; ≤ 4000 kí tự. Điền cả hai thì OPEN-EDU dùng khóa dán sẵn và **không** tải JWKS URL; muốn đổi khóa bằng JWKS thì để trống ô này |

- Địa chỉ dạng `http://localhost` / `http://127.0.0.1` chỉ dùng khi chạy thử OPEN-EDU trên máy.
- Máy chủ Supabase **không** gọi được JWKS ở `localhost` của bạn. Khi thử với máy chủ thật, hãy dán khóa PEM hoặc dùng địa chỉ https công khai.
- `redirect_uri` hợp lệ là một trong ba địa chỉ: **Launch URL**, **Deep link URL**, hoặc đúng `url` của một bài đã giao (mục 6.4).
- Trang quản trị chưa có ô khai báo thêm `redirect_uri` khác.
- Ô *Địa chỉ được phép* chỉ dùng cho trang HTML gắn `openedu-connect.js` (`docs/KET_NOI_APP_NGOAI.md`). App LTI không cần điền ô này.

### 3.2 Trường gửi cho app

| Giá trị | Ví dụ | Dùng để |
|---|---|---|
| **Issuer** (`iss`) | `https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti` | Mã nền tảng; gốc của mọi địa chỉ dịch vụ |
| **Client ID** | `openedu-3f9a1c7e5b2d4a6c8e0f1a2b` | OPEN-EDU tự sinh (`openedu-` + 24 kí tự hex). Là `aud` của id_token, là `iss`/`sub` của client assertion |
| **Deployment ID** | `1` | Có trong mọi id_token. Phải gửi lại đúng giá trị này trong phản hồi Deep Linking |
| **Auth login URL** (OIDC authorization endpoint) | `https://<app học sinh>/lti/auth` | App chuyển trình duyệt tới đây ở bước 2 (mục 4) |
| **Token URL** | `<issuer>/token` | Lấy access token (mục 7.1); cũng là `aud` của client assertion |
| **JWKS URL của OPEN-EDU** | `<issuer>/jwks` | Kiểm chữ kí id_token |

Tệp **lti_config.json** (định dạng của pylti1p3) mà trang quản trị cho chép:

<!-- kiem-thu:lti-config -->
```json
{
  "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti": [
    {
      "default": true,
      "client_id": "openedu-3f9a1c7e5b2d4a6c8e0f1a2b",
      "auth_login_url": "https://hoc.truong.edu.vn/lti/auth",
      "auth_token_url": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/token",
      "auth_audience": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/token",
      "key_set_url": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/jwks",
      "key_set": null,
      "private_key_file": "private.key",
      "public_key_file": "public.key",
      "deployment_ids": ["1"]
    }
  ]
}
```

### 3.3 Điền vào thư viện LTI

| Giá trị OPEN-EDU | pylti1p3 (Python) | ltijs (Node) — `registerPlatform` | 1EdTech/Packback `lti-1-3-php-library` | Tên chung trong đặc tả |
|---|---|---|---|---|
| Issuer | khóa ngoài cùng của JSON | `url` | `issuer` | Platform issuer |
| Client ID | `client_id` | `clientId` | `clientId` | client_id |
| Deployment ID | `deployment_ids` | (ltijs nhận deployment theo id_token) | `LtiDeployment` | deployment_id |
| Auth login URL | `auth_login_url` | `authenticationEndpoint` | `authLoginUrl` | OIDC Authorization endpoint |
| Token URL | `auth_token_url` | `accesstokenEndpoint` | `authTokenUrl` | Access token endpoint |
| Audience của client assertion | `auth_audience` = Token URL | (mặc định = Token URL) | `authServer` = Token URL | — |
| JWKS URL của OPEN-EDU | `key_set_url` | `authConfig: { method: 'JWK_SET', key: <JWKS URL> }` | `keySetUrl` | Platform JWKS |

Ví dụ ltijs:
```js
await lti.registerPlatform({
  url: 'https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti',
  name: 'OPEN-EDU',
  clientId: 'openedu-3f9a1c7e5b2d4a6c8e0f1a2b',
  authenticationEndpoint: 'https://hoc.truong.edu.vn/lti/auth',
  accesstokenEndpoint: 'https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/token',
  authConfig: { method: 'JWK_SET', key: 'https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/jwks' },
});
```

Tên hàm của từng thư viện đổi theo phiên bản; hãy đối chiếu với tài liệu của thư viện.

Có sẵn app mẫu chạy được: **`examples/lti-fastapi`** (FastAPI + pylti1p3). Mẫu có đủ đăng nhập, mở bài, chọn bài, gửi
điểm, xAPI, và chạy trong khung không cần cookie.

## 4. Luồng mở app (OIDC + id_token)

```
Trình duyệt (OPEN-EDU)            App của bạn                    OPEN-EDU (/lti/auth + máy chủ)
  │ 1. GET Login URL?iss&login_hint&target_link_uri&client_id&lti_deployment_id&lti_message_hint[&lti_storage_target]
  │ ─────────────────────────────►│
  │                               │ tạo state, nonce; lưu lại
  │ 2. 302 → Auth login URL?scope=openid&response_type=id_token&response_mode=form_post&prompt=none
  │          &client_id&redirect_uri&login_hint&lti_message_hint&state&nonce
  │ ◄─────────────────────────────│ ───────────────────────────────────────────────►│
  │                               │                         kiểm tra người dùng, kí id_token
  │ 3. POST redirect_uri (form): id_token, state                                     │
  │ ─────────────────────────────►│ ◄────────────────────────────────────────────────│
  │                               │ kiểm id_token (mục 10) → mở bài
```

### Bước 1 — OPEN-EDU gọi Login URL (GET)

| Tham số | Giá trị |
|---|---|
| `iss` | Issuer |
| `login_hint` | Mã người dùng OPEN-EDU (UUID). Đây chính là `sub` trong id_token |
| `target_link_uri` | Launch URL. Khi giáo viên chọn bài: Deep link URL. Khi mở một bài đã giao có `url` riêng: `url` của bài |
| `client_id` | Client ID |
| `lti_deployment_id` | Deployment ID |
| `lti_message_hint` | Chuỗi do OPEN-EDU tạo: `<mã lớp>` (mở app), `page:<mã bài>` (mở một bài đã giao), `dl:<mã lớp>` (giáo viên chọn bài). **App không cần hiểu, chỉ gửi lại nguyên vẹn** |
| `lti_storage_target` | Chỉ có khi app mở **trong khung** của OPEN-EDU, giá trị `_parent` (mục 9) |

App kiểm tra `iss` và `client_id` có đúng đã cấu hình không, rồi sang bước 2.

### Bước 2 — App chuyển trình duyệt tới Auth login URL

Phải là **chuyển hướng GET** (HTTP 302/303 hoặc `location`). **Không gửi bằng POST**, vì `/lti/auth` là trang tĩnh, chỉ đọc
tham số trên địa chỉ.

| Tham số | Bắt buộc | Quy định |
|---|---|---|
| `scope` | ✅ | Phải chứa `openid` |
| `response_type` | nên có | Nếu có, phải là `id_token` |
| `response_mode` | nên có | Nếu có, phải là `form_post` |
| `client_id` | ✅ | Client ID |
| `redirect_uri` | ✅ | **Khớp chính xác từng kí tự** với Launch URL, Deep link URL, hoặc `target_link_uri` của bài (mục 3.1) |
| `login_hint` | ✅ | Gửi lại đúng giá trị nhận ở bước 1 |
| `lti_message_hint` | ✅ thực tế | Gửi lại đúng giá trị nhận ở bước 1. Thiếu thì OPEN-EDU mở lớp đầu tiên của em, và **không** mở đúng bài hay chọn bài được |
| `nonce` | ✅ | Chuỗi ngẫu nhiên, dùng một lần (≤ 400 kí tự) |
| `state` | nên có | Chuỗi ngẫu nhiên (≤ 2000 kí tự); OPEN-EDU gửi trả nguyên vẹn |
| `prompt` | không | Bỏ qua (thường là `none`) |
| `lti_storage_target` | nên có khi mở trong khung | Gửi lại giá trị nhận ở bước 1; id_token sẽ ghi `document_target: "iframe"` |

Trên trang `/lti/auth`:
- Em chưa đăng nhập OPEN-EDU trên trình duyệt đó: trang hỏi đăng nhập, xong thì đi tiếp.
- Em đăng nhập bằng tài khoản khác với `login_hint`: trang báo *Tài khoản khác* và không kí.
- Yêu cầu chọn bài (`dl:`): trang tự chuyển sang `/lti/auth` của **app giáo viên** để dùng phiên giáo viên. Bạn không cần làm gì.
  Đăng nhập khác tài khoản đã bấm mở: trang báo *Đang đăng nhập tài khoản khác* và có nút **Đổi tài khoản**.

### Bước 3 — OPEN-EDU gửi id_token về app

Trình duyệt **POST** (`application/x-www-form-urlencoded`) tới `redirect_uri` với hai trường: `id_token` và `state`.
Đây là POST **từ một tên miền khác**: cookie của app phải là `SameSite=None; Secure`, nếu không app sẽ báo *State not found*.

**id_token sống 5 phút** (`exp = iat + 300`, `nbf = iat − 5`).

## 5. Nội dung id_token

Header: `{"alg":"RS256","typ":"JWT","kid":"<kid của OPEN-EDU>"}`. Lấy khóa ở `<issuer>/jwks` theo `kid`.

JWKS của OPEN-EDU:
- `GET <issuer>/jwks` → `{"keys":[{"kty":"RSA","n":"…","e":"AQAB","kid":"…","alg":"RS256","use":"sig"}]}`.
- Header `Cache-Control: public, max-age=300` và CORS `*`.
- Lưu đệm tối đa 5 phút; gặp `kid` lạ thì tải lại.

### 5.1 Học sinh mở app (`LtiResourceLinkRequest`)

<!-- kiem-thu:id_token-mo-app -->
```json
{
  "iss": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti",
  "sub": "2b5c7d1e-8f3a-4c6b-9d2e-1a7f3c5e9b04",
  "aud": "openedu-3f9a1c7e5b2d4a6c8e0f1a2b",
  "azp": "openedu-3f9a1c7e5b2d4a6c8e0f1a2b",
  "iat": 1797843600,
  "nbf": 1797843595,
  "exp": 1797843900,
  "nonce": "n-7f3c9a",
  "name": "Nguyễn Minh An",
  "given_name": "An",
  "family_name": "Nguyễn Minh",
  "email": "an5a21@openlms.edu",
  "locale": "vi-VN",
  "https://purl.imsglobal.org/spec/lti/claim/version": "1.3.0",
  "https://purl.imsglobal.org/spec/lti/claim/deployment_id": "1",
  "https://purl.imsglobal.org/spec/lti/claim/target_link_uri": "https://doc.truong.edu.vn/lti/launch",
  "https://purl.imsglobal.org/spec/lti/claim/roles": ["http://purl.imsglobal.org/vocab/lis/v2/membership#Learner"],
  "https://purl.imsglobal.org/spec/lti/claim/context": {
    "id": "c0a8f1e2-5b3d-4e7a-9c1f-6d2b8e4a7c35",
    "label": "5A2",
    "title": "Lớp 5A2",
    "type": ["http://purl.imsglobal.org/vocab/lis/v2/course#CourseSection"]
  },
  "https://purl.imsglobal.org/spec/lti/claim/tool_platform": {
    "guid": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti",
    "name": "OPEN-EDU",
    "product_family_code": "open-edu",
    "version": "2"
  },
  "https://purl.imsglobal.org/spec/lti/claim/launch_presentation": {
    "document_target": "iframe",
    "locale": "vi-VN",
    "return_url": "https://hoc.truong.edu.vn"
  },
  "https://open-edu.vn/lti/claim/xapi": {
    "endpoint": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/xapi",
    "scope": "https://open-edu.vn/lti/scope/xapi",
    "skills_extension": "https://open-edu.vn/xapi/skills"
  },
  "https://purl.imsglobal.org/spec/lti/claim/message_type": "LtiResourceLinkRequest",
  "https://purl.imsglobal.org/spec/lti/claim/resource_link": {
    "id": "luyen-doc:c0a8f1e2-5b3d-4e7a-9c1f-6d2b8e4a7c35",
    "title": "Luyện đọc hiểu"
  },
  "https://purl.imsglobal.org/spec/lti/claim/custom": {
    "username": "an5a21",
    "grade": 5,
    "class_name": "5A2",
    "role": "student"
  },
  "https://purl.imsglobal.org/spec/lti-ags/claim/endpoint": {
    "scope": [
      "https://purl.imsglobal.org/spec/lti-ags/scope/lineitem",
      "https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly",
      "https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly",
      "https://purl.imsglobal.org/spec/lti-ags/scope/score"
    ],
    "lineitems": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/ags/c0a8f1e2-5b3d-4e7a-9c1f-6d2b8e4a7c35/lineitems",
    "lineitem": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/ags/c0a8f1e2-5b3d-4e7a-9c1f-6d2b8e4a7c35/lineitems/9d4e2f7a-1b3c-4d5e-8f6a-7b8c9d0e1f2a"
  }
}
```

| Claim | Ý nghĩa — cách dùng |
|---|---|
| `sub` | **Mã người dùng OPEN-EDU (UUID), không đổi.** Dùng làm khóa người dùng trong CSDL của app. Gửi điểm, gửi xAPI đều dùng mã này |
| `name`, `given_name`, `family_name` | Họ tên tiếng Việt. `given_name` là **chữ cuối** (tên gọi), `family_name` là phần còn lại (họ + đệm) |
| `email` | Học sinh: `<tên đăng nhập>@openlms.edu`. **Địa chỉ hệ thống tự ghép, không nhận thư được — đừng gửi thư.** Giáo viên / quản trị: email đăng nhập. Có thể không có |
| `roles` | Học sinh `…membership#Learner`; giáo viên `…membership#Instructor`; quản trị `…institution/person#Administrator` + `…membership#Instructor` |
| `context.id` / `label` / `title` | Mã lớp (UUID) / tên ngắn (`5A2`) / `Lớp 5A2` |
| `resource_link.id` | Mở app chung: `<mã app>:<mã lớp>` (mỗi lớp một chỗ). Mở một bài đã giao: mã bài (UUID, mục 6.4) |
| `custom` | Mở app: `username`, `grade` (khối của em, số; có thể là chuỗi rỗng), `class_name`, `role` (`student` / `teacher` / `admin`). Mở bài đã giao: thêm các cặp `custom` app đã gửi khi giáo viên chọn bài |
| `lti-ags/claim/endpoint` | `lineitems`: cột điểm của **lớp này**. `lineitem`: cột điểm của **chỗ mở này** (tự tạo lần đầu: tên app, `scoreMaximum` 100; với bài đã giao: theo `lineItem` app gửi) |
| `launch_presentation.document_target` | `iframe` (mở trong khung, app có gửi lại `lti_storage_target`) hoặc `window` |
| `launch_presentation.return_url` | Học sinh mở: địa chỉ app học sinh. Giáo viên chọn bài: trang *Trang học* của lớp ở app giáo viên. Muốn có nút "Về OPEN-EDU": trong khung thì mở bằng `target="_blank"` (khung không được đổi trang ngoài cùng), ở thẻ riêng thì chuyển trang bình thường |
| `https://open-edu.vn/lti/claim/xapi` | Nơi gửi xAPI và scope cần xin (mục 8) |

Không có trong id_token: claim NRPS, `lis`, `https://purl.imsglobal.org/spec/lti/claim/lti1p1`.

## 6. Deep Linking — giáo viên chọn bài

### 6.1 Luồng

1. Giáo viên vào **Trang học** → *Chọn bài trong app*. App mở ở **thẻ mới** (không có `lti_storage_target`), các bước 1–3
   như mục 4, với `target_link_uri` = Deep link URL và `lti_message_hint` = `dl:<mã lớp>`.
2. App nhận `LtiDeepLinkingRequest` ở `redirect_uri` (thường là Deep link URL) → cho giáo viên chọn bài.
3. App tạo **JWT `LtiDeepLinkingResponse`** kí bằng khóa riêng của app. Trình duyệt **POST** biểu mẫu một trường **`JWT`** tới
   `deep_link_return_url`.
4. OPEN-EDU kiểm tra, tạo mỗi bài thành một **Trang học** của lớp. Sau đó chuyển giáo viên (HTTP 303) về
   `<app giáo viên>/trang-hoc?lop=<mã lớp>&lti_dl=<số bài đã thêm>`. Có lỗi thì hiện trang HTML báo lỗi bằng tiếng Việt.

### 6.2 id_token của yêu cầu chọn bài

Giống mục 5.1, nhưng khác bốn điểm:
- `roles` là `Instructor`.
- Không có `resource_link` và AGS.
- `custom` có `class_grade` thay cho `grade`.
- Có thêm `deep_linking_settings`.

<!-- kiem-thu:id_token-chon-bai -->
```json
{
  "https://purl.imsglobal.org/spec/lti/claim/message_type": "LtiDeepLinkingRequest",
  "https://purl.imsglobal.org/spec/lti/claim/target_link_uri": "https://doc.truong.edu.vn/lti/chon-bai",
  "https://purl.imsglobal.org/spec/lti/claim/roles": ["http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor"],
  "https://purl.imsglobal.org/spec/lti/claim/custom": {
    "username": "cothu",
    "class_name": "5A2",
    "class_grade": 5,
    "role": "teacher"
  },
  "https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings": {
    "deep_link_return_url": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/deep-link",
    "accept_types": ["ltiResourceLink"],
    "accept_presentation_document_targets": ["iframe", "window"],
    "accept_multiple": true,
    "auto_create": true,
    "title": "Giao bài cho lớp 5A2",
    "data": "<JWT do OPEN-EDU kí — gửi trả NGUYÊN VẸN, hết hạn sau 1 giờ>"
  }
}
```

### 6.3 JWT phản hồi (`LtiDeepLinkingResponse`)

Header: `{"alg":"RS256","typ":"JWT","kid":"<kid khóa của app>"}`. OPEN-EDU thử mọi khóa RSA trong JWKS của app.

| Claim | Bắt buộc | Quy định |
|---|---|---|
| `iss` | ✅ | **Client ID** |
| `aud` | ✅ | **Issuer** (`https://…/functions/v1/lti`), không phải Token URL. Chuỗi hoặc mảng có chứa Issuer |
| `exp` | ✅ | Thời điểm hết hạn (giây). Bị từ chối nếu đã qua quá 30 giây. Nên đặt `iat + 300` |
| `iat`, `nonce` | nên có | Theo đặc tả; OPEN-EDU không bắt buộc |
| `https://purl.imsglobal.org/spec/lti/claim/message_type` | ✅ | `LtiDeepLinkingResponse` |
| `https://purl.imsglobal.org/spec/lti/claim/version` | nên có | `1.3.0` |
| `https://purl.imsglobal.org/spec/lti/claim/deployment_id` | ✅ | Đúng Deployment ID |
| `https://purl.imsglobal.org/spec/lti-dl/claim/data` | ✅ | **Đúng chuỗi `data`** nhận trong yêu cầu (trong 1 giờ) |
| `https://purl.imsglobal.org/spec/lti-dl/claim/content_items` | ✅ | Mảng, tối đa 50 mục (mục thứ 51 trở đi bị bỏ) |
| `https://purl.imsglobal.org/spec/lti-dl/claim/msg` / `errormsg` | không | OPEN-EDU nhận nhưng hiện chưa hiển thị |

Mỗi content item:

| Trường | Quy định |
|---|---|
| `type` | `ltiResourceLink`. Loại khác (`link`, `file`, `html`, `image`) bị bỏ qua |
| `title` | ≤ 200 kí tự. Không có thì lấy `lineItem.label`, rồi đến tên app |
| `url` | Không bắt buộc, ≤ 1000 kí tự. Địa chỉ mở riêng của bài, **cùng origin với Launch URL**. Khác origin thì bị bỏ, bài mở bằng Launch URL |
| `custom` | Đối tượng phẳng: mọi giá trị là chuỗi, số hoặc đúng-sai (đều đổi thành chuỗi). Chỉ cần **một** giá trị là đối tượng / mảng / `null` thì **cả `custom` bị bỏ**. Tối đa 30 cặp, khóa ≤ 60, giá trị ≤ 500 kí tự. **Không dùng các khóa** `username`, `grade`, `class_name`, `role` (OPEN-EDU ghi đè) |
| `lineItem.scoreMaximum` | > 0, tối đa 100000. Không có thì cột điểm của bài là 100 |
| `lineItem.resourceId`, `lineItem.tag` | ≤ 200 kí tự; giúp app tìm lại cột điểm (lọc `?resource_id=`, `?tag=`) |
| `lineItem.label` | Chỉ dùng làm tiêu đề khi thiếu `title`. Tên cột điểm luôn là tiêu đề của bài |
| `iframe` / `window` | Có `window` mà không có `iframe` → bài **mở ở thẻ mới**. Còn lại → mở trong khung |
| `text`, `icon`, `thumbnail`, `available`, `submission` | Bỏ qua |

Ví dụ phần thân (payload):

<!-- kiem-thu:phan-hoi-chon-bai -->
```json
{
  "iss": "openedu-3f9a1c7e5b2d4a6c8e0f1a2b",
  "aud": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti",
  "iat": 1797843700,
  "exp": 1797844000,
  "nonce": "dl-4b1e",
  "https://purl.imsglobal.org/spec/lti/claim/message_type": "LtiDeepLinkingResponse",
  "https://purl.imsglobal.org/spec/lti/claim/version": "1.3.0",
  "https://purl.imsglobal.org/spec/lti/claim/deployment_id": "1",
  "https://purl.imsglobal.org/spec/lti-dl/claim/data": "<chuỗi data nhận được>",
  "https://purl.imsglobal.org/spec/lti-dl/claim/content_items": [
    {
      "type": "ltiResourceLink",
      "title": "Bài 3 - Cây bàng",
      "url": "https://doc.truong.edu.vn/lti/launch?bai=3",
      "custom": { "bai": "3" },
      "lineItem": { "scoreMaximum": 10, "label": "Bài 3 - Cây bàng", "resourceId": "bai-3", "tag": "doc-hieu" },
      "iframe": {}
    }
  ]
}
```

Gửi đi: trang của app **tự gửi biểu mẫu** `<form method="POST" action="<deep_link_return_url>"><input type="hidden" name="JWT" value="…"></form>`.

### 6.4 Học sinh mở một bài đã giao

- Học sinh bấm bài trong *Trang học* → bước 1 với `lti_message_hint=page:<mã bài>`, `target_link_uri` = `url` của bài (hoặc Launch URL).
- `redirect_uri` có thể là `url` đó.
- id_token có:
  - `resource_link.id` = mã bài (UUID), `resource_link.title` = tiêu đề bài.
  - `custom` = `custom` của bài + `username`, `grade`, `class_name`, `role`.
  - AGS `lineitem` = cột điểm riêng của bài. Cột tự tạo ở lần mở đầu, theo `lineItem` app đã gửi.
- Đọc `custom` (vd `bai=3`) để mở đúng nội dung.

## 7. Gửi điểm (AGS)

### 7.1 Lấy access token

`POST <issuer>/token`, `Content-Type: application/x-www-form-urlencoded`:

| Trường | Giá trị |
|---|---|
| `grant_type` | `client_credentials` |
| `client_assertion_type` | `urn:ietf:params:oauth:client-assertion-type:jwt-bearer` |
| `client_assertion` | JWT kí RS256 bằng khóa riêng của app (bên dưới) |
| `scope` | Các scope cách nhau bằng dấu cách. Scope OPEN-EDU không hỗ trợ bị bỏ qua; phải còn ít nhất một scope |

Client assertion — header `{"alg":"RS256","typ":"JWT","kid":"<kid khóa của app>"}`, payload:

| Claim | Quy định |
|---|---|
| `iss`, `sub` | Đều là **Client ID** |
| `aud` | **Token URL** (`<issuer>/token`). Issuer cũng được nhận |
| `exp` | ≤ hiện tại + 3600 giây; không được đã qua quá 30 giây. Nên đặt `iat + 300` |
| `iat` | Nên có |
| `jti` | **Bắt buộc, duy nhất**. Gửi lại `jti` cũ → `client_assertion đã được dùng.` |

Kiểm `kid`: header có `kid` thì OPEN-EDU thử khóa có cùng `kid` và các khóa không có `kid`. Không có khóa nào hợp thì thử
mọi khóa RSA của app.

Scope hỗ trợ:

| Scope | Cho phép |
|---|---|
| `https://purl.imsglobal.org/spec/lti-ags/scope/lineitem` | Đọc + tạo cột điểm |
| `https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly` | Đọc cột điểm |
| `https://purl.imsglobal.org/spec/lti-ags/scope/score` | Gửi điểm |
| `https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly` | Đọc kết quả |
| `https://open-edu.vn/lti/scope/xapi` | Gửi xAPI (mục 8) |

Trả về:

<!-- kiem-thu:token -->
```json
{
  "access_token": "<JWT>",
  "token_type": "Bearer",
  "expires_in": 3600,
  "scope": "https://purl.imsglobal.org/spec/lti-ags/scope/score https://purl.imsglobal.org/spec/lti-ags/scope/lineitem"
}
```

- Token dùng được **1 giờ** cho **mọi lớp**, nhưng chỉ với cột điểm **của chính app**.
- Lưu đệm token và dùng lại, đừng xin mới cho mỗi lần gửi điểm.
- Gửi kèm header `Authorization: Bearer <access_token>`.

### 7.2 Các địa chỉ

`{lớp}` là `context.id`; `{cột}` là mã cột điểm (UUID). Nên dùng nguyên URL lấy từ claim AGS, đừng tự ghép.

| Phương thức + đường dẫn | Scope cần | Trả về |
|---|---|---|
| `GET {issuer}/ags/{lớp}/lineitems` | `lineitem` hoặc `lineitem.readonly` | 200, `application/vnd.ims.lis.v2.lineitemcontainer+json`. Lọc: `?resource_link_id=` `?resource_id=` `?tag=` `?limit=` |
| `POST {issuer}/ags/{lớp}/lineitems` | `lineitem` | 201, `application/vnd.ims.lis.v2.lineitem+json` |
| `GET {issuer}/ags/{lớp}/lineitems/{cột}` | `lineitem` hoặc `lineitem.readonly` | 200, `…lineitem+json` |
| `POST {issuer}/ags/{lớp}/lineitems/{cột}/scores` | `score` | 200, `{}` |
| `GET {issuer}/ags/{lớp}/lineitems/{cột}/results` | `result.readonly` | 200, `application/vnd.ims.lis.v2.resultcontainer+json`. Lọc: `?user_id=` |

Lưu ý về các địa chỉ trên:
- `PUT` / `DELETE` cột điểm: **chưa hỗ trợ** (405).
- Danh sách cột điểm không phân trang (không có header `Link`); tối đa 500 cột mỗi lớp mỗi app.
- OPEN-EDU không kiểm `Content-Type` của yêu cầu, nhưng hãy gửi đúng đặc tả, vd `application/vnd.ims.lis.v1.score+json`.
- Thân yêu cầu ≤ 64 KB.

Cột điểm (lineitem):

<!-- kiem-thu:lineitem -->
```json
{
  "id": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti/ags/c0a8f1e2-5b3d-4e7a-9c1f-6d2b8e4a7c35/lineitems/9d4e2f7a-1b3c-4d5e-8f6a-7b8c9d0e1f2a",
  "label": "Luyện đọc hiểu",
  "scoreMaximum": 100,
  "resourceLinkId": "luyen-doc:c0a8f1e2-5b3d-4e7a-9c1f-6d2b8e4a7c35"
}
```

Tạo cột điểm: thân bắt buộc có `label` (≤ 200 kí tự) và `scoreMaximum` (> 0). Có thể thêm `resourceLinkId`, `resourceId`, `tag`.

### 7.3 Gửi điểm

`POST <lineitem>/scores`, header `Authorization: Bearer <token>`:

<!-- kiem-thu:score -->
```json
{
  "userId": "2b5c7d1e-8f3a-4c6b-9d2e-1a7f3c5e9b04",
  "scoreGiven": 8,
  "scoreMaximum": 10,
  "comment": "Bài 3 - Cây bàng — đọc hiểu tốt",
  "activityProgress": "Completed",
  "gradingProgress": "FullyGraded",
  "timestamp": "2026-12-21T09:05:00.000Z"
}
```

| Trường | Quy định |
|---|---|
| `userId` | `sub` của **học sinh thuộc lớp** `{lớp}`. Học sinh khác lớp → 403 `Học sinh không thuộc lớp này.` |
| `scoreGiven` + `scoreMaximum` | Có `scoreGiven` thì **phải có** `scoreMaximum` > 0. Điểm bị kẹp trong [0, `scoreMaximum`]; `scoreMaximum` ≤ 100000. Có thể gửi không có điểm (chỉ báo tiến độ) |
| `activityProgress` | `Initialized`, `Started`, `InProgress`, `Submitted`, `Completed`. Giá trị lạ hay thiếu → `Completed`. `Submitted` / `Completed` được tính là **đã hoàn thành** |
| `gradingProgress` | `FullyGraded`, `Pending`, `PendingManual`, `Failed`, `NotReady`. Lạ hay thiếu → `FullyGraded` |
| `comment` | ≤ 1000 kí tự; giáo viên thấy trong hồ sơ |
| `timestamp` | ISO 8601. Bị kẹp vào khoảng [30 ngày trước, 5 phút sau] |

Cách OPEN-EDU lưu điểm:
- Mỗi (app, học sinh, cột điểm) giữ **một** kết quả: gửi lại sẽ **ghi đè** bằng lần sau, không cộng dồn, không lấy điểm cao nhất.
- Muốn giữ "điểm cao nhất", app tự tính rồi mới gửi.
- Điểm hiện ở thẻ **Hoạt động ở ứng dụng khác** trong *Hồ sơ học sinh* của app giáo viên.
- Điểm **không** đổi sao, hoa và **không** đổi mức thành thạo kĩ năng. Muốn tính mức thành thạo, dùng xAPI.

### 7.4 Đọc kết quả

`GET <lineitem>/results[?user_id=<sub>]`:

```json
[{ "id": "<lineitem>/results/<sub>", "scoreOf": "<lineitem>", "userId": "<sub>", "resultScore": 80, "resultMaximum": 100, "comment": "…" }]
```

`resultScore` được **quy về thang của cột điểm**. Ví dụ: gửi 8/10 vào cột 100 điểm thì đọc lại được 80.

## 8. Dữ liệu học chi tiết (xAPI — mở rộng của OPEN-EDU)

Muốn OPEN-EDU tính **mức thành thạo kĩ năng** từ bài làm trong app, gửi từng câu trả lời dạng xAPI kèm mã kĩ năng.

1. Xin access token (mục 7.1) với scope `https://open-edu.vn/lti/scope/xapi`. Có thể xin chung với scope AGS.
2. `POST <endpoint>/statements` với `<endpoint>` lấy ở claim `https://open-edu.vn/lti/claim/xapi`.
   - Header: `Authorization: Bearer <token>`, `Content-Type: application/json`, `X-Experience-API-Version: 1.0.3`.
   - `PUT <endpoint>/statements?statementId=<uuid>` cũng được nhận.
3. Thân: **một** statement hoặc **mảng 1–50** statement. Cả thân ≤ 512 KB; mỗi statement ≤ 16 KB.
4. Trả về 200: mảng `id` đã lưu.

<!-- kiem-thu:xapi -->
```json
{
  "id": "6f1d2c3b-4a5e-4f60-8b7c-9d0e1f2a3b4c",
  "actor": { "account": { "homePage": "open-edu", "name": "2b5c7d1e-8f3a-4c6b-9d2e-1a7f3c5e9b04" } },
  "verb": { "id": "http://adlnet.gov/expapi/verbs/answered" },
  "object": {
    "id": "https://doc.truong.edu.vn/bai/3/cau/2",
    "definition": {
      "name": { "vi-VN": "Ý chính của đoạn 1 là gì?" },
      "extensions": { "https://open-edu.vn/xapi/skills": ["TV5.DOC.DOC-HIEU-SAU"] }
    }
  },
  "result": { "success": true, "duration": "PT45S" },
  "timestamp": "2026-12-21T09:04:10.000Z"
}
```

| Phần | Quy định |
|---|---|
| `actor.account.name` | `sub` của một **học sinh**. Người khác → 403. OPEN-EDU luôn lưu actor là học sinh đó (bỏ các trường actor khác) |
| `verb.id` | Một IRI. Đuôi `answered` → **câu trả lời**: có `result.success` thì được tính vào mức thành thạo các kĩ năng gắn kèm. Đuôi `completed` / `passed` / `failed` / `scored` / `mastered` → **hoàn thành**: vào thẻ *Hoạt động ở ứng dụng khác* (mỗi `object.id` một dòng, gửi lại thì ghi đè). Đuôi khác → chỉ lưu |
| `object.id` | Bắt buộc, ≤ 500 kí tự. Tên lấy từ `definition.name["vi-VN"]` (hoặc `vi`, `en-US`) |
| Mã kĩ năng | `object.definition.extensions["https://open-edu.vn/xapi/skills"]` (hoặc `context.extensions`). Là mảng, hoặc chuỗi cách nhau bởi dấu phẩy / dấu cách; tối đa 10 mã, mỗi mã khớp `[A-Za-z0-9._-]{1,40}`. Chỉ mã có trong danh mục kĩ năng của trường mới được tính mức thành thạo; mã lạ vẫn được lưu. Mã có dạng `TV5.DOC.DOC-HIEU-SAU`; xin danh sách ở trường (app giáo viên → *Danh mục kĩ năng* → xuất Excel) |
| `result.score` | `scaled` (−1…1) hoặc `raw` + `max`. Bài hoàn thành có `raw`/`max` được hiển thị dạng điểm |
| `result.duration` | ISO 8601 (`PT45S`, `PT2M10S`), tối đa 1 ngày |
| `id` | UUID. Gửi lại cùng `id` thì **không** lưu lần hai. Thiếu hoặc sai dạng thì OPEN-EDU tự tạo |
| `timestamp` | Bị kẹp vào khoảng [30 ngày trước, 5 phút sau] |

Giới hạn: **3000 statement mỗi học sinh trong 24 giờ**. Gửi quá giới hạn sẽ bị từ chối (hiện báo `500 server_error`).
Câu đã trả lời nên gom thành lô (≤ 50) thay vì gửi từng câu một khi mạng chậm.

## 9. Chạy trong khung (iframe), Safari / iPad

Học sinh mở app **ngay trong OPEN-EDU**: khung `<iframe>` ở `/ung-dung/<app>` hoặc `/trang/<bài>`. Nút *Mở thẻ mới ↗* luôn có
sẵn, nhưng hãy làm cho app chạy tốt trong khung.

**Bắt buộc:**
1. App chạy trên **https** (OPEN-EDU chỉ cho khung tới địa chỉ https).
2. Cho phép OPEN-EDU hiện app trong khung bằng header `Content-Security-Policy: frame-ancestors https://<địa chỉ app học sinh>`.
   **Không** đặt `X-Frame-Options: DENY` hay `SAMEORIGIN`.
3. Cookie (nếu dùng) là `SameSite=None; Secure`.
4. Giao diện co giãn được, từ 360 px chiều ngang (điện thoại). OPEN-EDU không đổi chiều cao khung theo app: hãy cuộn bên trong.

**Khung của OPEN-EDU:**
- `sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals"`.
  **Không** có `allow-top-navigation`: app không được đổi trang của cửa sổ ngoài cùng. Mở trang khác bằng `target="_blank"`.
- `allow="fullscreen; autoplay; microphone; camera; clipboard-write"`: được dùng micro (luyện đọc to) và camera, trình
  duyệt vẫn hỏi quyền em.

**Safari / iPad chặn cookie của trang trong khung.** Khi đó bước 3 (POST id_token) đến app mà không có cookie `state`. Cách
giải: **lưu `state` qua nền tảng** (1EdTech *LTI Client Side postMessages* + *Platform Storage*).

1. Ở bước 1, nếu có `lti_storage_target=_parent`, trang Login của app chạy JS:
   `window.parent.postMessage({subject:'lti.put_data', message_id, key:'lti_state_<state>', value:'<state>'}, '<origin app học sinh>')`.
   Chờ trả lời rồi mới chuyển sang Auth login URL.
2. Ở bước 3, nếu không có cookie: trang Launch trả về một trang JS gửi `lti.get_data` với cùng `key`. Nhận đúng `value`
   thì coi `state` hợp lệ. Nên kèm thêm một mã dùng-một-lần do máy chủ cấp, để chống gửi lại.

| Tin nhắn | Gửi | OPEN-EDU trả |
|---|---|---|
| `lti.capabilities` | `{subject, message_id}` | `{subject:'lti.capabilities.response', message_id, supported_messages:[{subject:'lti.capabilities'},{subject:'lti.put_data'},{subject:'lti.get_data'}]}` |
| `lti.put_data` | `{subject, message_id, key, value}` | `{subject:'lti.put_data.response', message_id, key, value}` |
| `lti.get_data` | `{subject, message_id, key}` | `{subject:'lti.get_data.response', message_id, key, value}` (`value: null` nếu chưa có) |
| lỗi | | `{…response, message_id, error:{code, message}}` (`bad_request`, `unsupported_subject`) |

Các quy định của kho lưu:
- Gửi tới `window.parent` với `targetOrigin` = origin của Auth login URL (địa chỉ app học sinh). Kiểm `event.origin` của thư trả lời.
- Chỉ trả lời thư đến từ **chính khung app** (`event.source`), và từ origin của Login URL, Launch URL hoặc `url` của bài.
- `key` ≤ 200 kí tự, `value` ≤ 4096 kí tự (không phải chuỗi thì được đổi thành JSON), tối đa 200 khóa cho mỗi origin.
- Dữ liệu chỉ nằm trong bộ nhớ của trang OPEN-EDU đang mở và **mất khi tải lại trang**. Đủ cho một lượt đăng nhập; đừng lưu dữ liệu lâu dài ở đây.
- Đặt thời gian chờ (vd 3 giây); không có trả lời thì báo em mở lại.

Mã JS mẫu đầy đủ (hàm `ltiStore`, `/lti/login`, `/lti/launch`): `examples/lti-fastapi/app.py`. Đã chạy thử trong
Chromium thật, khung không có cookie.

Sau khi mở được bài, **đừng dựa vào cookie phiên** khi gọi API của app. Cấp cho trang một token riêng (vd `window.APP_TOKEN`
kí bằng khóa bí mật của app) rồi gửi kèm header `Authorization`. App mẫu làm đúng như vậy.

## 10. An toàn: app phải kiểm tra gì

Khi nhận `id_token`:
1. Chữ kí **RS256** đúng với khóa có `kid` tương ứng trong `<issuer>/jwks`. Từ chối `alg` khác.
2. `iss` đúng Issuer; `aud` đúng Client ID (OPEN-EDU gửi dạng chuỗi; `azp` cũng là Client ID).
3. `exp` chưa qua, `iat` / `nbf` hợp lí. Cho lệch đồng hồ ≤ 60 giây.
4. `nonce` đúng là nonce app đã tạo ở bước 1 và **chưa dùng**; dùng xong thì xoá.
5. `state` khớp (cookie hoặc lưu trạng thái qua nền tảng).
6. `deployment_id` đúng; `version` = `1.3.0`; `message_type` là loại app chờ ở địa chỉ đó.
7. Với yêu cầu chọn bài: chỉ cho người có vai trò `Instructor` / `Administrator` chọn.

Các việc khác:
- Không tin vai trò hay danh tính lấy từ tham số trên địa chỉ hoặc từ `custom`. Chỉ tin claim đã kiểm chữ kí.
- Khóa riêng (`private.key`) chỉ nằm trên máy chủ của app.
- **Đổi khóa:** thêm khóa mới (với `kid` mới) vào JWKS, rồi mới kí bằng khóa mới. Bỏ khóa cũ sau một ngày.
  OPEN-EDU tải JWKS của app mỗi lần cần kiểm chữ kí (không lưu đệm).
- Khóa của OPEN-EDU: một khóa, `kid` cố định. Nếu trường đổi khóa, `kid` sẽ khác; tải lại JWKS khi gặp `kid` lạ.
- Không gửi thư tới địa chỉ `@openlms.edu`. Không hiện mã `sub` cho học sinh.

## 11. Lỗi thường gặp

Máy chủ OPEN-EDU trả lỗi dạng JSON `{"error":"<mã>","error_description":"<tiếng Việt>"}`. Trang `/lti/auth` hiện đúng
`error_description` cho em xem.

| Thông báo (nguyên văn) | Ở đâu | Nguyên nhân → cách sửa |
|---|---|---|
| *Chưa mở được ứng dụng* — `Em hãy mở lại ứng dụng từ mục “Ứng dụng học” trong OPEN-EDU nhé.` | bước 2 | Thiếu một trong `client_id`, `redirect_uri`, `nonce`, `login_hint` trên địa chỉ, hoặc app gửi bằng POST thay vì GET |
| `Thiếu scope=openid.` | bước 2 | Thêm `scope=openid` |
| `response_type phải là id_token.` / `response_mode phải là form_post.` | bước 2 | Sửa tham số |
| `Thiếu nonce.` | bước 2 | Thêm `nonce` |
| `Ứng dụng này chưa được nhà trường đăng kí hoặc đã tắt.` | bước 2 | `client_id` sai, hoặc quản trị đã tắt app |
| `Phiên đăng nhập không khớp. Em mở lại ứng dụng từ OPEN-EDU nhé.` (trên trang hiện *Tài khoản khác* / *Đang đăng nhập tài khoản khác*) | bước 2 | `login_hint` không phải giá trị nhận ở bước 1, hoặc trình duyệt đang đăng nhập tài khoản khác |
| `Địa chỉ trả về (redirect_uri) không khớp địa chỉ đã đăng kí của ứng dụng.` | bước 2 | `redirect_uri` phải trùng **từng kí tự** với Launch URL / Deep link URL / `url` của bài (cả dấu `/` cuối, `http`/`https`, cổng) |
| `Em không thuộc lớp này.` / `Em chưa có lớp nên chưa mở được ứng dụng.` | bước 2 | Mất `lti_message_hint`, hoặc em chưa được xếp lớp |
| `Không thấy bài này.` / `Em không thuộc lớp của bài này.` | bước 2 | Bài đã bị ẩn / xoá, hoặc mở bằng tài khoản khác lớp |
| `Ứng dụng này chưa khai báo địa chỉ chọn bài (Deep Linking).` | bước 2 | Nhờ quản trị điền Deep link URL |
| `Chỉ giáo viên của lớp mới chọn bài cho lớp.` / `Chỉ giáo viên của lớp mới giao bài cho lớp.` | bước 2 / chọn bài | Tài khoản không dạy lớp đó |
| *State not found* (báo ở app) | bước 3 | Cookie `SameSite=Lax`, hoặc đang trong khung trên Safari → mục 9 |
| `grant_type phải là client_credentials.` / `client_assertion_type không đúng.` | token | Sửa trường biểu mẫu |
| `Ứng dụng chưa được đăng kí hoặc đã tắt.` | token / chọn bài | `iss` của JWT không phải Client ID, hoặc quản trị đã tắt app |
| `client_assertion: iss và sub phải là client_id.` | token | Đặt `iss` = `sub` = Client ID |
| `client_assertion: aud phải là địa chỉ /token của OPEN-EDU.` | token | `aud` = Token URL |
| `client_assertion đã hết hạn.` | token | `exp` quá hạn hoặc xa hơn 1 giờ; kiểm đồng hồ máy chủ (NTP) |
| `Ứng dụng chưa khai báo khóa công khai (JWKS URL hoặc khóa PEM).` | token / chọn bài | JWKS không tải được (sai địa chỉ, quá 5 giây, không phải https, trả sai JSON) |
| `Chữ kí client_assertion không đúng.` | token | Kí bằng khóa không khớp JWKS / PEM đã đăng kí |
| `client_assertion thiếu jti.` / `client_assertion đã được dùng.` | token | Mỗi assertion một `jti` mới |
| `Không có scope nào được hỗ trợ.` | token | Xem bảng scope ở mục 7.1 |
| `Thiếu access token.` / `Access token không hợp lệ.` / `Access token đã hết hạn.` | AGS / xAPI | Xin token mới (sống 1 giờ) |
| `Access token không có quyền này.` / `Access token không có quyền gửi xAPI.` | AGS / xAPI | Xin thêm scope phù hợp |
| `Ứng dụng đã tắt.` | AGS / xAPI | Quản trị đã tắt app sau khi app lấy token |
| `Không thấy cột điểm.` | AGS | Cột điểm của app khác, hoặc sai mã lớp trong đường dẫn |
| `Học sinh không thuộc lớp này.` | gửi điểm | `userId` không phải học sinh của lớp trong đường dẫn |
| `scoreGiven cần đi cùng scoreMaximum > 0.` | gửi điểm | Thêm `scoreMaximum` |
| `Cột điểm cần label và scoreMaximum > 0.` | tạo cột | Sửa thân yêu cầu |
| `Phản hồi chọn bài gửi nhầm nền tảng (aud).` | chọn bài | `aud` phải là Issuer (không phải Token URL) |
| `deployment_id không khớp.` | chọn bài | Gửi lại Deployment ID |
| `Phiên chọn bài không hợp lệ…` / `…đã hết hạn…` | chọn bài | `data` bị sửa, hoặc quá 1 giờ |
| `actor.account.name phải là mã học sinh OPEN-EDU (sub trong id_token).` / `Không thấy học sinh này.` | xAPI | Đặt `actor.account.name` = `sub` của một học sinh |
| `verb.id phải là địa chỉ (IRI).` / `Thiếu object.id.` | xAPI | Sửa statement |
| `Gửi 1–50 câu xAPI mỗi lần.` / `Câu xAPI quá lớn (tối đa 16 KB).` | xAPI | Chia nhỏ lô |
| App đứng im khi gửi điểm (Python async) | AGS | pylti1p3 gọi mạng đồng bộ, mà OPEN-EDU lại gọi ngược `/lti/jwks` của app → chạy pylti1p3 trong luồng phụ (`run_in_threadpool`) |

## 12. Kiểm thử trước khi đưa vào dùng

Xin quản trị tạo **một lớp thử** và **một học sinh thử** (Quản trị → Tài khoản), rồi đi hết danh sách:

- [ ] `curl <issuer>/jwks` trả về khóa RSA có `kid`.
- [ ] `curl <JWKS URL của app>` từ một máy ngoài mạng nội bộ trả về khóa RSA (OPEN-EDU phải tải được).
- [ ] Học sinh thử: trang chủ → ô **Ứng dụng học** → *Mở*. App hiện đúng tên, lớp (`context.label`) **trong khung**.
- [ ] Như trên trên **Safari / iPad** (hoặc Chrome đã chặn cookie bên thứ ba): mở được, không báo *State not found*.
- [ ] Nút *Mở thẻ mới ↗*: app mở ở thẻ riêng, đã đăng nhập.
- [ ] Gửi điểm 8/10: giáo viên thấy ở thẻ *Hoạt động ở ứng dụng khác* trong *Hồ sơ học sinh* của em thử; đọc lại `results` được 80 (cột 100 điểm).
- [ ] Gửi lại 9/10: điểm cũ được ghi đè.
- [ ] (Nếu có Deep Linking) Giáo viên: *Trang học* → *Chọn bài trong app* → chọn 2 bài → quay về OPEN-EDU thấy
      "đã thêm 2 bài". Học sinh mở từng bài: app nhận đúng `custom`, điểm vào đúng cột của bài.
- [ ] (Nếu dùng xAPI) Gửi câu `answered` có mã kĩ năng có thật: *Hồ sơ học sinh* → **Mức thành thạo** của em đổi ở kĩ năng đó.
- [ ] Quản trị **tắt** app: mở app báo `Ứng dụng này chưa được nhà trường đăng kí hoặc đã tắt.`, gửi điểm bị từ chối.
- [ ] Gửi lại cùng một `client_assertion`: bị từ chối (`đã được dùng`).

Gỡ lỗi id_token: trong DevTools của app, xem trường `id_token` của yêu cầu POST tới Launch URL. Giải mã phần giữa (base64url)
để đối chiếu với mục 5.

## 13. Phụ lục

### 13.1 Tạo khóa của app

```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out private.key
openssl pkey -in private.key -pubout -out public.key        # -----BEGIN PUBLIC KEY----- (SPKI)
```
Hoặc chạy `python examples/lti-fastapi/make_keys.py`.

JWKS của app chứa phần công khai, ví dụ:
`{"keys":[{"kty":"RSA","n":"…","e":"AQAB","kid":"app-2026-12","alg":"RS256","use":"sig"}]}`.

### 13.2 Mã mẫu không dùng thư viện (Node.js ≥ 20, WebCrypto)

Mã dưới đây lấy access token và gửi điểm. Bài kiểm thử `lti.huong-dan.test.ts` chạy **đúng đoạn mã này** với mã máy chủ của OPEN-EDU.

<!-- kiem-thu:ma-mau-node -->
```js
// privateJwk: khóa riêng của app dạng JWK (vd crypto.subtle.exportKey('jwk', privateKey))
const b64u = (b) => Buffer.from(b).toString('base64url');
const RS256 = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

async function signJwt(payload, privateJwk, kid) {
  const key = await crypto.subtle.importKey('jwk', privateJwk, RS256, false, ['sign']);
  const data = `${b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }))}.${b64u(JSON.stringify(payload))}`;
  const sig = await crypto.subtle.sign(RS256, key, new TextEncoder().encode(data));
  return `${data}.${b64u(new Uint8Array(sig))}`;
}

async function layAccessToken({ issuer, clientId, privateJwk, kid, scopes }) {
  const now = Math.floor(Date.now() / 1000);
  const assertion = await signJwt(
    { iss: clientId, sub: clientId, aud: `${issuer}/token`, iat: now, exp: now + 300, jti: crypto.randomUUID() },
    privateJwk, kid);
  const r = await fetch(`${issuer}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      client_assertion: assertion,
      scope: scopes.join(' '),
    }),
  });
  if (!r.ok) throw new Error((await r.json()).error_description);
  return (await r.json()).access_token; // dùng lại trong 1 giờ
}

async function guiDiem({ lineitem, token, sub, diem, toiDa, nhanXet }) {
  const r = await fetch(`${lineitem}/scores`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.ims.lis.v1.score+json' },
    body: JSON.stringify({
      userId: sub, scoreGiven: diem, scoreMaximum: toiDa, comment: nhanXet,
      activityProgress: 'Completed', gradingProgress: 'FullyGraded', timestamp: new Date().toISOString(),
    }),
  });
  if (!r.ok) throw new Error((await r.json()).error_description);
}
```

`lineitem` lấy từ claim `https://purl.imsglobal.org/spec/lti-ags/claim/endpoint` của id_token; `sub` là mã học sinh.
