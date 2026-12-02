# Chuẩn kết nối LTI 1.3 của OPEN-EDU — tài liệu cho người làm app

Nov 28, 2026 · @Chau Phan

## Tổng quan

OPEN-EDU đóng vai **nền tảng (Platform)** theo chuẩn LTI 1.3 của 1EdTech; mỗi app ngoài là một **công cụ (Tool)**. Học sinh mở app từ OPEN-EDU, app biết em là ai, học lớp nào, rồi gửi điểm và dữ liệu từng câu về hồ sơ học tập của em.

LTI 1.3 bắt buộc app giữ một **khóa bí mật ở máy chủ**. Vì vậy chọn cách nối theo loại app:

| Loại app | Cách nối | App nhận được | App gửi về OPEN-EDU |
| --- | --- | --- | --- |
| Có máy chủ (Python FastAPI, Node, PHP…) | **LTI 1.3** + Deep Linking + AGS + xAPI (tài liệu này) | mã HS (`sub`), họ tên, vai trò, lớp, khối, bài được giao | điểm bài (AGS), dữ liệu từng câu kèm mã kĩ năng (xAPI) |
| Chỉ chạy trên trình duyệt (Google AI Studio, trang HTML tĩnh) | **openedu-connect.js** (mục cuối) | mã HS, họ tên, khối, lớp | kết quả bài (`record`), từng câu (`answer`, `xapi`) |
| Trang của người khác (YouTube, Canva…) | Nhúng ở Trang học | — | — |

Hai cách đầu ghi dữ liệu cùng một định dạng (xAPI), nên đổi cách nối về sau không mất dữ liệu cũ.

Nguyên tắc an toàn: app ngoài **không bao giờ chạm thẳng cơ sở dữ liệu** OPEN-EDU. Mọi thứ đi qua Edge Function `lti` hoặc hàm `record_external_activity`, cả hai đều kiểm tra app đã đăng kí, đang bật, đúng học sinh, đúng lớp.

Tình trạng trên Supabase của trường (đọc lúc soạn, 28/11/2026): hàm `lti` đã triển khai (bản 3, 27/11); **chưa có app nào đăng kí**; khóa kí của OPEN-EDU chưa tạo — tự tạo ở lần gọi đầu.

## Thông số của OPEN-EDU

Issuer (mã nền tảng) là `https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti`; mọi đường dẫn dưới đây nối sau issuer, trừ trang đăng nhập nằm ở app học sinh.

| Thông số | Giá trị | App dùng khi |
| --- | --- | --- |
| Issuer (`iss`) | `https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti` | kiểm `iss` trong id\_token |
| OIDC Auth URL (`auth_login_url`) | `https://openedu-hocopenlms.vercel.app/lti/auth` | chuyển trình duyệt về sau bước login |
| Key set (JWKS) | `{issuer}/jwks` | kiểm chữ kí id\_token (RS256) |
| Token URL + audience | `{issuer}/token` | đổi client\_assertion lấy access token |
| Cột điểm (AGS) | `{issuer}/ags/{mã lớp}/lineitems` | tạo, đọc cột điểm; gửi điểm |
| Trả bài đã chọn (Deep Linking) | `{issuer}/deep-link` | thầy/cô chọn xong bài trong app |
| xAPI | `{issuer}/xapi/statements` | gửi dữ liệu từng câu |
| Client ID | tự tạo khi đăng kí app (8–100 kí tự) | `aud` của id\_token, `iss`/`sub` của client\_assertion |
| Deployment ID | mặc định `1` | kiểm `deployment_id` |
| SDK cho app không máy chủ | `https://openedu-hocopenlms.vercel.app/openedu-connect.js` | mục cuối |

Phiên bản chuẩn: LTI Core 1.3.0, Deep Linking 2.0, Assignment and Grade Services 2.0, xAPI 1.0.3. Giờ hệ thống dùng giây epoch (UTC); mã học sinh, mã lớp là UUID hoặc chuỗi do OPEN-EDU cấp — app chỉ lưu, không tự đặt.

Nếu trường đổi địa chỉ app học sinh hoặc dự án Supabase, các giá trị trên đổi theo. Bản đúng luôn nằm ở **Quản trị → Ứng dụng kết nối → Cấu hình LTI** của app giáo viên.

## Đăng kí app và tệp lti\_config.json

Mỗi app phải được quản trị viên đăng kí một lần; app chưa đăng kí hoặc đang tắt bị từ chối ở mọi bước.

1. Người làm app dựng sẵn 4 địa chỉ (bảng dưới) và cặp khóa RSA 2048 của app.
2. Quản trị viên mở app giáo viên → **Quản trị → Ứng dụng kết nối → Thêm ứng dụng**, đặt tên và mã ứng dụng (chữ thường, số, gạch nối, không đổi được), tích **Kết nối chuẩn LTI 1.3**, điền các ô.
3. Bấm **Cấu hình LTI** ở dòng của app → **Chép lti\_config.json** → gửi cho người làm app.
4. Người làm app dán tệp vào app, thử mở bằng một tài khoản học sinh thật.

| Ô trong trang Quản trị | Ví dụ | Bắt buộc |
| --- | --- | --- |
| Login URL (OIDC login initiation) | `https://doc.truong.edu.vn/lti/login` | có |
| Launch URL (target\_link\_uri, cũng là redirect\_uri) | `https://doc.truong.edu.vn/lti/launch` | có |
| JWKS URL của app, hoặc dán `public.key` (PEM / JWK) | `https://doc.truong.edu.vn/lti/jwks` | một trong hai |
| Deep link URL | `https://doc.truong.edu.vn/lti/chon-bai` | khi cho thầy/cô chọn bài |
| Redirect URI thêm | mỗi dòng một địa chỉ | không |
| Client ID / Deployment ID | tự tạo / `1` | tự có |

Địa chỉ phải là `https` (riêng `http://localhost` được dùng khi chạy thử). `redirect_uri` phải khớp **chính xác từng kí tự** với Launch URL, Deep link URL hoặc một Redirect URI đã khai.

Tệp `lti_config.json` (định dạng của thư viện pylti1p3; thư viện khác dùng các giá trị tương ứng):

```json
{
  "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti": [
    {
      "default": true,
      "client_id": "<CLIENT ID TỪ TRANG QUẢN TRỊ>",
      "auth_login_url": "https://openedu-hocopenlms.vercel.app/lti/auth",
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

`private.key` của app chỉ nằm trên máy chủ của app, không gửi cho OPEN-EDU, không đưa lên GitHub.

## Luồng mở app

App mở theo luồng OIDC “third-party initiated login” của LTI 1.3: mọi bước đi qua trình duyệt của em, và chỉ hàm `lti` của OPEN-EDU kí id\_token.

&#91;embedded content: luồng mở app LTI 1.3 · 5 bước qua trình duyệt của em\]

Em chưa đăng nhập OPEN-EDU thì trang `/lti/auth` hỏi đăng nhập trước rồi mở tiếp; bước 6–7 chạy giữa máy chủ app và OPEN-EDU, không qua trình duyệt.

| Bước | Tham số | Ghi chú |
| --- | --- | --- |
| 1 · OPEN-EDU gọi Login URL của app | `iss`, `login_hint` (mã người dùng), `target_link_uri`, `lti_message_hint`, `client_id`, `lti_deployment_id`, `lti_storage_target=_parent` (khi mở trong khung) | `lti_message_hint`: `<mã lớp>` mở app · `page:<mã trang>` mở một bài · `dl:<mã lớp>` thầy/cô chọn bài |
| 2 · App chuyển về `/lti/auth` | `scope=openid`, `response_type=id_token`, `response_mode=form_post`, `prompt=none`, `client_id`, `redirect_uri`, `login_hint`, `lti_message_hint`, `state`, `nonce` | trả nguyên `login_hint`, `lti_message_hint`; `state`, `nonce` mới mỗi lần |
| 5 · OPEN-EDU gửi biểu mẫu tới `redirect_uri` | `id_token`, `state` | app so `state` với bản đã cất, `nonce` trong id\_token với bản đã gửi |

## Dữ liệu app nhận trong id\_token

id\_token là JWT kí RS256 bằng khóa của OPEN-EDU (lấy ở `{issuer}/jwks`, chọn theo `kid`), sống **5 phút**. App phải kiểm chữ kí, `iss`, `aud` = client\_id, `exp`, `nonce` và `deployment_id` trước khi tin bất kì trường nào.

| Trường | Ý nghĩa | Ghi chú |
| --- | --- | --- |
| `sub` | mã người dùng OPEN-EDU | **khóa người dùng trong CSDL của app**, không dùng tên |
| `name`, `given_name`, `family_name` | họ tên; tên = chữ cuối | ví dụ “Nguyễn Minh An” → tên “An”, họ “Nguyễn Minh” |
| `email` | HS: `<tên đăng nhập>@openlms.edu` | địa chỉ nội bộ, không gửi thư được |
| `…/claim/roles` | `Learner` (HS), `Instructor` (thầy/cô), `Administrator` + `Instructor` (quản trị), `Mentor` (phụ huynh) | URI đầy đủ của LIS v2 |
| `…/claim/context` | `id` mã lớp, `label` “5A”, `title` “Lớp 5A” | dùng `id` trong đường dẫn AGS |
| `…/claim/resource_link` | bài đang mở: `id`, `title` | mở cả app thì `id` = `<mã app>:<mã lớp>` |
| `…/claim/custom` | `username`, `grade`, `class_name`, `role` + tham số riêng của bài | tham số bài do app đặt lúc Deep Linking, ví dụ `bai=3` |
| `…/claim/message_type` | `LtiResourceLinkRequest` hoặc `LtiDeepLinkingRequest` |  |
| `…/claim/launch_presentation` | `document_target` = `iframe` hoặc `window`, `locale` = `vi-VN` |  |
| `…lti-ags/claim/endpoint` | `lineitems`, `lineitem` (cột điểm của bài), `scope` | chỉ có ở `LtiResourceLinkRequest` |
| `https://open-edu.vn/lti/claim/xapi` | `endpoint`, `scope`, `skills_extension` | nơi gửi xAPI |

Ví dụ phần thân id\_token khi học sinh mở một bài:

```json
{
  "iss": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti",
  "sub": "3f1c2a9e-7b4d-4e21-9a55-0c8d2e6f1b07",
  "aud": "<client_id>", "azp": "<client_id>",
  "iat": 1795800000, "nbf": 1795799995, "exp": 1795800300,
  "nonce": "<nonce app đã gửi>",
  "name": "Nguyễn Minh An", "given_name": "An", "family_name": "Nguyễn Minh",
  "email": "an5a1@openlms.edu", "locale": "vi-VN",
  "https://purl.imsglobal.org/spec/lti/claim/version": "1.3.0",
  "https://purl.imsglobal.org/spec/lti/claim/message_type": "LtiResourceLinkRequest",
  "https://purl.imsglobal.org/spec/lti/claim/deployment_id": "1",
  "https://purl.imsglobal.org/spec/lti/claim/target_link_uri": "https://doc.truong.edu.vn/lti/launch",
  "https://purl.imsglobal.org/spec/lti/claim/roles": ["http://purl.imsglobal.org/vocab/lis/v2/membership#Learner"],
  "https://purl.imsglobal.org/spec/lti/claim/context": { "id": "<mã lớp>", "label": "5A", "title": "Lớp 5A" },
  "https://purl.imsglobal.org/spec/lti/claim/resource_link": { "id": "<mã trang học>", "title": "Đọc hiểu: Chú sẻ nhỏ" },
  "https://purl.imsglobal.org/spec/lti/claim/custom": { "bai": "3", "username": "an5a1", "grade": 5, "class_name": "5A", "role": "student" },
  "https://purl.imsglobal.org/spec/lti/claim/tool_platform": { "guid": "<issuer>", "name": "OPEN-EDU", "product_family_code": "open-edu", "version": "2" },
  "https://purl.imsglobal.org/spec/lti/claim/launch_presentation": { "document_target": "iframe", "locale": "vi-VN" },
  "https://purl.imsglobal.org/spec/lti-ags/claim/endpoint": {
    "scope": ["…/scope/lineitem", "…/scope/lineitem.readonly", "…/scope/result.readonly", "…/scope/score"],
    "lineitems": "<issuer>/ags/<mã lớp>/lineitems",
    "lineitem": "<issuer>/ags/<mã lớp>/lineitems/<mã cột điểm>"
  },
  "https://open-edu.vn/lti/claim/xapi": {
    "endpoint": "<issuer>/xapi", "scope": "https://open-edu.vn/lti/scope/xapi",
    "skills_extension": "https://open-edu.vn/xapi/skills"
  }
}
```

## Gửi điểm về OPEN-EDU (AGS)

Điểm gửi qua AGS vào **hồ sơ học tập** của em (loại `lti`, mục “Hoạt động ở ứng dụng khác”); gửi lại cùng cột điểm thì **cập nhật**, không nhân đôi. Điểm này không cộng sao/xu và không đổi mức thành thạo.

**Bước 1 — lấy access token** (OAuth 2.0 client credentials, xác thực bằng JWT kí bởi `private.key` của app):

```http
POST {issuer}/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials
&client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer
&client_assertion=<JWT RS256: iss = sub = client_id, aud = {issuer}/token, exp ≤ 1 giờ, jti mới mỗi lần, header kid khớp JWKS của app>
&scope=https://purl.imsglobal.org/spec/lti-ags/scope/score https://purl.imsglobal.org/spec/lti-ags/scope/lineitem https://open-edu.vn/lti/scope/xapi
```

Trả về `{ "access_token": "…", "token_type": "Bearer", "expires_in": 3600, "scope": "…" }`. Token chỉ chạm được cột điểm **của chính app đó**.

| Scope | Cho phép |
| --- | --- |
| `…/lti-ags/scope/lineitem` | tạo, xem cột điểm |
| `…/lti-ags/scope/lineitem.readonly` | xem cột điểm |
| `…/lti-ags/scope/score` | gửi điểm |
| `…/lti-ags/scope/result.readonly` | đọc lại điểm đã gửi |
| `https://open-edu.vn/lti/scope/xapi` | gửi xAPI (mở rộng của OPEN-EDU) |

**Bước 2 — gửi điểm** vào cột `lineitem` có sẵn trong id\_token:

```http
POST {lineitem}/scores
Authorization: Bearer <access_token>
Content-Type: application/vnd.ims.lis.v1.score+json

{
  "userId": "<sub của học sinh>",
  "scoreGiven": 8,
  "scoreMaximum": 10,
  "comment": "Đúng 8/10 câu",
  "activityProgress": "Completed",
  "gradingProgress": "FullyGraded",
  "timestamp": "2026-11-28T09:15:00+07:00"
}
```

- `userId` phải là học sinh của lớp trong đường dẫn, nếu không bị từ chối 403.
- `scoreGiven` có thì phải kèm `scoreMaximum` > 0. `activityProgress`: Initialized, Started, InProgress, Submitted, Completed (mặc định Completed). `gradingProgress`: FullyGraded, Pending, PendingManual, Failed, NotReady.
- Cột điểm khác: `GET {lineitems}` (lọc `resource_link_id`, `resource_id`, `tag`, `limit`), `POST {lineitems}` với `{ "label", "scoreMaximum", "resourceId"?, "tag"? }`, `GET {lineitem}/results?user_id=` để đọc lại.
- Không có xoá hay sửa cột điểm qua API.

Với pylti1p3: `launch.get_ags().put_grade(Grade().set_score_given(8).set_score_maximum(10).set_user_id(sub).set_activity_progress('Completed').set_grading_progress('FullyGraded').set_timestamp(…))`.

## Deep Linking: thầy/cô chọn bài trong app

App khai Deep link URL thì thầy/cô chọn được từng bài trong app để giao; mỗi bài chọn thành một **Trang học** của lớp, có cột điểm riêng.

1. Thầy/cô vào **Trang học → Chọn bài trong app**. OPEN-EDU mở app với `lti_message_hint=dl:<mã lớp>`; chỉ giáo viên của lớp hoặc quản trị mở được.
2. id\_token có `message_type` = `LtiDeepLinkingRequest` và claim `https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings`: `deep_link_return_url` = `{issuer}/deep-link`, `accept_types` = `["ltiResourceLink"]`, `accept_multiple` = true, `accept_presentation_document_targets` = `["iframe", "window"]`, `data` (chuỗi kí, sống 1 giờ).
3. App hiện danh sách bài; thầy/cô chọn xong, app kí `LtiDeepLinkingResponse` bằng `private.key` và cho trình duyệt tự gửi biểu mẫu `POST {issuer}/deep-link` với một trường `JWT`.
4. OPEN-EDU tạo Trang học cho lớp rồi đưa thầy/cô về trang cũ (kèm `lti_dl=<số bài đã thêm>`).
5. Học sinh mở bài: `lti_message_hint=page:<mã trang>`, id\_token có `resource_link` = bài, `custom` của bài, `lineitem` riêng của bài.

Phần thân JWT app trả về:

```json
{
  "iss": "<client_id>",
  "aud": "https://dhrkppsbamebiklosmzn.supabase.co/functions/v1/lti",
  "iat": 1795800000, "exp": 1795800600,
  "nonce": "<chuỗi ngẫu nhiên>",
  "https://purl.imsglobal.org/spec/lti/claim/message_type": "LtiDeepLinkingResponse",
  "https://purl.imsglobal.org/spec/lti/claim/version": "1.3.0",
  "https://purl.imsglobal.org/spec/lti/claim/deployment_id": "1",
  "https://purl.imsglobal.org/spec/lti-dl/claim/data": "<chép nguyên giá trị data nhận được>",
  "https://purl.imsglobal.org/spec/lti-dl/claim/msg": "Đã chọn 2 bài",
  "https://purl.imsglobal.org/spec/lti-dl/claim/content_items": [
    {
      "type": "ltiResourceLink",
      "title": "Đọc hiểu: Chú sẻ nhỏ",
      "url": "https://doc.truong.edu.vn/lti/launch",
      "custom": { "bai": "3" },
      "lineItem": { "scoreMaximum": 10, "label": "Chú sẻ nhỏ", "resourceId": "bai-3", "tag": "doc-hieu" },
      "iframe": {}
    }
  ]
}
```

Quy tắc kiểm tra: chỉ nhận `ltiResourceLink`; tối đa 50 bài một lần; `url` phải cùng origin với Launch URL (khác origin thì bỏ qua `url`); `custom` tối đa 30 khóa, giá trị ≤ 500 kí tự; có `window` mà không có `iframe` thì bài mở ở thẻ mới, còn lại mở trong khung.

## xAPI: dữ liệu học chi tiết

xAPI cho OPEN-EDU biết em làm từng câu ra sao; câu trả lời có mã kĩ năng được tính vào **mức thành thạo** của em, câu hoàn thành bài có điểm vào “Hoạt động ở ứng dụng khác”.

```http
POST {issuer}/xapi/statements
Authorization: Bearer <access_token có scope https://open-edu.vn/lti/scope/xapi>
Content-Type: application/json
X-Experience-API-Version: 1.0.3

[
  {
    "actor": { "account": { "homePage": "open-edu", "name": "<sub của học sinh>" } },
    "verb": { "id": "http://adlnet.gov/expapi/verbs/answered", "display": { "vi-VN": "đã trả lời" } },
    "object": {
      "id": "https://doc.truong.edu.vn/bai/3/cau/2",
      "definition": {
        "name": { "vi-VN": "Ý chính của đoạn 1?" },
        "extensions": { "https://open-edu.vn/xapi/skills": ["TV5-DH-YCHINH"] }
      }
    },
    "result": { "success": false, "response": "B", "duration": "PT40S" },
    "timestamp": "2026-11-28T09:12:30+07:00"
  },
  {
    "actor": { "account": { "homePage": "open-edu", "name": "<sub của học sinh>" } },
    "verb": { "id": "http://adlnet.gov/expapi/verbs/completed" },
    "object": { "id": "https://doc.truong.edu.vn/bai/3", "definition": { "name": { "vi-VN": "Chú sẻ nhỏ" } } },
    "result": { "score": { "raw": 8, "max": 10 }, "completion": true, "duration": "PT6M" }
  }
]
```

Trả về mảng mã các câu đã lưu. Quy ước:

| Mục | Quy ước |
| --- | --- |
| Người học | `actor.account.name` = `sub` của học sinh; mã không phải học sinh bị từ chối |
| Động từ tính vào hồ sơ | `answered` → sự kiện học (mức thành thạo); `completed`, `passed`, `failed`, `scored`, `mastered` → hoạt động có điểm; động từ khác chỉ lưu lại |
| Mã kĩ năng | mảng tối đa 10 mã (chữ, số, `. _ -`, ≤ 40 kí tự) ở `object.definition.extensions` hoặc `context.extensions`, khóa `https://open-edu.vn/xapi/skills` |
| Điểm | `result.score.scaled` (−1…1) hoặc `raw` + `max`; `success`, `completion`, `duration` (ISO 8601, ví dụ `PT40S`) |
| Mã câu | `id` UUID tuỳ chọn; gửi lại cùng `id` (hoặc `PUT …/statements?statementId=`) để không ghi trùng |
| Giới hạn | 1–50 câu mỗi lần; mỗi câu ≤ 16 KB; cả gói ≤ 512 KB; 3000 câu mỗi em mỗi ngày; `timestamp` bị kẹp trong 30 ngày qua |

Mã kĩ năng phải có trong **Danh mục kĩ năng** của OPEN-EDU mới được tính mức thành thạo. Mã chưa có vẫn được lưu nhưng không tính mức thành thạo — nên thống nhất bộ mã với nhà trường trước khi làm app.

## Mở trong khung OPEN-EDU, Safari và iPad

Học sinh thường mở app **ngay trong OPEN-EDU** (trang `/ung-dung/<mã app>` hoặc Trang học `/trang/<mã>`); nút “Mở thẻ mới ↗” luôn có sẵn. `launch_presentation.document_target` cho app biết đang ở `iframe` hay `window`.

App phải làm 3 việc để chạy được trong khung:

1. Cho phép hiện trong khung của OPEN-EDU: header `Content-Security-Policy: frame-ancestors https://openedu-hocopenlms.vercel.app`; không đặt `X-Frame-Options: DENY` hay `SAMEORIGIN`.
2. Không dựa vào cookie trong lúc đăng nhập. Safari và iPad chặn cookie của trang trong khung, nên OPEN-EDU gửi thêm `lti_storage_target=_parent` ở bước login. Khi thấy tham số này, app cất `state` và `nonce` qua **lưu trữ của nền tảng** (1EdTech LTI Client Side postMessages) thay cho cookie.
3. Sau khi mở xong, giữ phiên bằng một mã ngắn hạn do app tự cấp (ví dụ `window.APP_TOKEN`) gửi trong header `Authorization`, không dùng cookie phiên.

Tin nhắn lưu trữ OPEN-EDU trả lời:

```js
const OE = 'https://openedu-hocopenlms.vercel.app';
window.parent.postMessage({ subject: 'lti.capabilities', message_id: 'm0' }, OE);
window.parent.postMessage({ subject: 'lti.put_data', message_id: 'm1', key: 'state-8f2c', value: 'nonce-41aa' }, OE);
window.parent.postMessage({ subject: 'lti.get_data', message_id: 'm2', key: 'state-8f2c' }, OE);
window.addEventListener('message', (e) => {
  if (e.origin !== OE) return;               // chỉ tin đúng OPEN-EDU
  // e.data.subject: 'lti.put_data.response' | 'lti.get_data.response' | 'lti.capabilities.response'
  // e.data.value: giá trị đã cất; e.data.error: { code, message } khi lỗi
});
```

Kho này tách riêng theo origin của app, tối đa 200 khóa, mỗi giá trị ≤ 4096 kí tự, chỉ nằm trong bộ nhớ của trang OPEN-EDU (tải lại trang là mất) — chỉ dùng cho bước đăng nhập.

Khi mở ở thẻ mới mà app vẫn dùng cookie phiên, cookie phải là `SameSite=None; Secure`: OPEN-EDU gửi biểu mẫu từ tên miền khác sang Launch URL, cookie `SameSite=Lax` sẽ không đi kèm và app báo “State not found”.

## Yêu cầu an toàn và giới hạn

OPEN-EDU chỉ trao dữ liệu khi mọi điều kiện dưới đây đều đúng; tắt app trong trang Quản trị là mọi bước (kể cả access token còn hạn) bị từ chối ngay.

**OPEN-EDU kiểm tra**

- Kí id\_token chỉ khi: người gọi đã đăng nhập, `login_hint` đúng là người đó, app đang bật, `redirect_uri` khớp chính xác, người đó thuộc lớp.
- Cấp access token chỉ khi client\_assertion kí đúng khóa của app, đúng `aud`, còn hạn, `jti` chưa dùng.
- Ghi điểm chỉ cho học sinh của lớp trong đường dẫn, chỉ vào cột điểm của chính app.
- App không bao giờ nhận mật khẩu, khóa Supabase hay phiên đăng nhập OPEN-EDU của học sinh.

**App phải làm**

- Kiểm đủ id\_token (chữ kí, `iss`, `aud`, `exp`, `nonce`, `deployment_id`); dùng `sub` làm khóa người dùng.
- Giữ `private.key` trên máy chủ; lộ khóa thì tạo cặp mới, cập nhật JWKS (hoặc báo quản trị dán khóa công khai mới).
- Chỉ chạy `https`; không ghi id\_token, access token vào nhật kí.
- Chỉ lưu dữ liệu học sinh app thật sự cần: đây là dữ liệu cá nhân của trẻ em, app tự chịu trách nhiệm phần mình giữ.
- Không nhúng script quảng cáo hay bên thứ ba lạ vào trang học sinh mở.

| Giới hạn | Giá trị |
| --- | --- |
| id\_token sống | 5 phút |
| Access token sống | 1 giờ |
| `data` của Deep Linking sống | 1 giờ |
| Thân yêu cầu AGS | ≤ 64 KB |
| xAPI | 1–50 câu mỗi lần, ≤ 16 KB mỗi câu, 3000 câu mỗi em mỗi ngày |
| Deep Linking | 50 bài mỗi lần, 30 tham số `custom` mỗi bài |

Điểm từ app ngoài không kiểm chứng được, nên OPEN-EDU hiển thị riêng, không cộng sao/xu, không dùng để xếp loại.

Vận hành phía trường: bí mật `CORS_ORIGINS` của Supabase phải có đúng địa chỉ app học sinh `https://openedu-hocopenlms.vercel.app`, nếu không trang `/lti/auth` không gọi được `{issuer}/authorize`.

## App không có máy chủ: openedu-connect.js

App làm bằng Google AI Studio hoặc trang HTML tĩnh không giữ được khóa bí mật, nên **không dùng LTI 1.3**; dùng SDK `openedu-connect.js` của OPEN-EDU — một tệp JavaScript, không cần máy chủ, dữ liệu ghi vào cùng hồ sơ.

1. Triển khai app lên một địa chỉ `https` cố định (Cloud Run, Vercel, Netlify…). Bản xem trước bên trong AI Studio chạy ở địa chỉ khác và có thể chặn cửa sổ bật lên, nên thử bằng bản đã triển khai.
2. Quản trị viên thêm app ở **Ứng dụng kết nối**, ô **Địa chỉ được phép** = origin của app (ví dụ `https://van-ta-nguoi.vercel.app`, không có đường dẫn), không tích LTI, bấm **Mã nhúng** để lấy đoạn mã.
3. Nạp SDK, đăng nhập trong sự kiện bấm, ghi kết quả:

```html
<script src="https://openedu-hocopenlms.vercel.app/openedu-connect.js"></script>
<script>
  OpenEdu.init({ learnerUrl: 'https://openedu-hocopenlms.vercel.app', appId: '<mã ứng dụng>' });
  // Gọi ngay trong onClick, nếu không trình duyệt chặn cửa sổ
  nutDangNhap.onclick = () => OpenEdu.signIn().then((u) => { /* u: { id, name, grade, classId, className } */ });
  // Ghi kết quả cả bài (có hàng đợi khi mất mạng)
  OpenEdu.record({ activityId: 'bai-3', title: 'Tả người thân', kind: 'writing', score: 8, maxScore: 10, durationSec: 900 });
  // Ghi từng câu kèm mã kĩ năng (xAPI)
  OpenEdu.answer({ activityId: 'bai-3', questionId: 'cau-2', question: 'Mở bài giới thiệu ai?', correct: true, skills: ['TV5-VIET-MOBAI'] });
</script>
```

App React (AI Studio tạo React): thêm thẻ `<script>` vào `index.html`, gọi `window.OpenEdu.init` một lần khi khởi động, `signIn()` trong `onClick`.

| Hàm | Việc |
| --- | --- |
| `signIn()` | mở cửa sổ OPEN-EDU; em đăng nhập rồi bấm **Cho phép** |
| `getUser()`, `isSignedIn()`, `signOut()` | xem / quên người đang dùng trên trang của app |
| `record(data)` | kết quả bài: `activityId`, `title`, `kind`, `score`/`maxScore`, `correct`/`total`, `durationSec`, `completed`, `detail` ≤ 8 KB, `skills` ≤ 10, `clientId` để cập nhật cùng dòng |
| `answer(…)`, `xapi([…])` | từng câu, cùng định dạng xAPI ở trên |
| `on('change' \| 'expired' \| 'saved' \| 'error', hàm)` | theo dõi phiên và việc ghi |
| `mountButton(phầnTử)` | vẽ sẵn nút “Đăng nhập bằng OPEN-EDU” |

Khác LTI cần biết: chỉ tài khoản **học sinh** kết nối được; app nhận phiên đăng nhập của em sống khoảng 1 giờ, nên chỉ đăng kí app nhà trường tự kiểm soát mã nguồn; mỗi em tối đa 300 kết quả mới mỗi ngày; tệp mở thẳng từ ổ đĩa (`file://`) không kết nối được. Không có Deep Linking: thầy/cô giao bài bằng liên kết kèm mã bài.

Đoạn dặn khi nhờ AI Studio viết app:

```text
App này kết nối với OPEN-EDU qua openedu-connect.js (không dùng LTI, không có máy chủ).
- Thêm <script src="https://openedu-hocopenlms.vercel.app/openedu-connect.js"></script> vào index.html.
- Khi khởi động: window.OpenEdu.init({ learnerUrl: 'https://openedu-hocopenlms.vercel.app', appId: '<mã ứng dụng>' }).
- Nút "Đăng nhập bằng OPEN-EDU" gọi OpenEdu.signIn() ngay trong onClick; hiển thị tên và lớp từ kết quả.
- Không tự làm tài khoản, không hỏi mật khẩu, không lưu dữ liệu học sinh ra ngoài.
- Làm xong mỗi câu: OpenEdu.answer({...}); làm xong bài: OpenEdu.record({...}) với activityId cố định cho từng bài.
- Chưa đăng nhập thì giữ kết quả trong bộ nhớ, mời em đăng nhập rồi gọi record lại.
```

## Mã mẫu, kiểm tra trước khi dùng, lỗi thường gặp

Bộ mẫu chạy được nằm trong dự án, thư mục `examples/lti-fastapi` (Python FastAPI + pylti1p3), đã chạy đầu–cuối với OPEN-EDU trong kiểm thử tự động; trang HTML mẫu cho openedu-connect.js ở `examples/connect/doc-hieu-mau.html`.

| Tệp | Dùng để |
| --- | --- |
| `openedu_lti.py` | bộ nối pylti1p3 với FastAPI — chép nguyên vào app |
| `app.py` | khung đủ: `/lti/login`, `/lti/launch`, `/lti/chon-bai`, `/lti/jwks`, `/api/tra-loi` (xAPI), `/api/ket-qua` (điểm) |
| `make_keys.py` | tạo `private.key`, `public.key` |
| `lti_config.example.json` | mẫu cấu hình; bản thật chép từ trang Quản trị |

```bash
pip install -r requirements.txt
python make_keys.py
APP_SECRET=<chuỗi dài ngẫu nhiên> APP_URL=https://doc.truong.edu.vn uvicorn app:app --port 8001
```

App viết bằng ngôn ngữ khác dùng thư viện LTI 1.3 Tool có sẵn (Node: `ltijs`; PHP: `packbackbooks/lti-1-3-php-library`) với các thông số ở mục đầu. FastAPI gọi pylti1p3 trong `run_in_threadpool`: khi gửi điểm, OPEN-EDU gọi ngược `/lti/jwks` của app, chặn vòng lặp sự kiện là hai bên chờ nhau mãi.

**Kiểm tra trước khi cho học sinh dùng**

- [ ] App đã đăng kí, đang bật; `lti_config.json` chép từ trang Quản trị
- [ ] `CORS_ORIGINS` của Supabase có địa chỉ app học sinh
- [ ] Mở bằng tài khoản học sinh thật: app hiện đúng tên, lớp
- [ ] Mở trong khung trên iPad / Safari và ở thẻ mới đều vào được
- [ ] Gửi một điểm, thấy ở **Hồ sơ học sinh → Hoạt động ở ứng dụng khác**; gửi lại thì cập nhật, không nhân đôi
- [ ] Gửi xAPI có mã kĩ năng có trong Danh mục, thấy mức thành thạo đổi
- [ ] Thầy/cô chọn bài (Deep Linking), học sinh mở đúng bài đó
- [ ] Tắt app trong trang Quản trị: mở app và gửi điểm đều bị từ chối

**Lỗi thường gặp**

| Thông báo / hiện tượng | Nguyên nhân | Cách sửa |
| --- | --- | --- |
| “Ứng dụng này chưa được nhà trường đăng kí hoặc đã tắt.” | sai `client_id` hoặc app đang tắt | chép lại cấu hình, bật app |
| “Địa chỉ trả về (redirect\_uri) không khớp…” | `redirect_uri` khác Launch URL đã khai | sửa cho khớp từng kí tự (kể cả `/` cuối) |
| “Phiên đăng nhập không khớp…” | trình duyệt đang đăng nhập tài khoản khác | đăng nhập đúng em rồi mở lại từ OPEN-EDU |
| “State not found” | cookie `SameSite=Lax` hoặc Safari chặn cookie trong khung | `SameSite=None; Secure`, dùng lưu trữ nền tảng |
| “client\_assertion: aud phải là địa chỉ /token…” | `auth_audience` sai | đặt `{issuer}/token` |
| “client\_assertion đã được dùng.” | dùng lại `jti` | sinh `jti` mới mỗi lần xin token |
| “Học sinh không thuộc lớp này.” | `userId` và mã lớp trong đường dẫn lệch nhau | dùng `lineitem` từ id\_token của chính lần mở đó |
| Khung trắng trong OPEN-EDU | thiếu `frame-ancestors` hoặc có `X-Frame-Options` | sửa header của app |
| Trang `/lti/auth` báo lỗi mạng | `CORS_ORIGINS` thiếu địa chỉ app học sinh | đặt lại bí mật rồi thử lại |

**Chưa hỗ trợ:** Names and Role Provisioning (app tự lấy danh sách lớp), đăng kí tự động (Dynamic Registration), đọc ngược xAPI (GET), sửa/xoá cột điểm qua API, LTI 1.1, và chiều ngược lại — nhúng OPEN-EDU vào Moodle, Canvas hay Google Classroom theo LTI.
