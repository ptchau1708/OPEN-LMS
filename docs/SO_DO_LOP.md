# Sơ đồ chỗ ngồi của lớp (SQL 50)

Trang **Lớp học → Sơ đồ lớp** (`/lop/:classId/so-do`): xếp chỗ, đổi chỗ, in, chiếu toàn màn hình.

## Cài đặt
Chạy `supabase/migrations/20261229000001_v2_so_do_lop.sql` (**SQL 50**) trong SQL Editor. Chạy lại nhiều lần được.
Chưa chạy thì trang báo *cần chạy tệp SQL 50*; các trang khác vẫn dùng bình thường.

## Ai làm được gì
| Việc | GV chủ nhiệm | Quản trị | GV cùng dạy | HS, phụ huynh |
|---|---|---|---|---|
| Xem, in, chiếu | ✔ | ✔ | ✔ | |
| Xếp chỗ, thêm, đổi tên, xoá sơ đồ | ✔ | ✔ | | |

## Quy tắc
- Mỗi lớp tối đa 5 sơ đồ; mỗi sơ đồ tối đa 8 dãy, mỗi dãy 10 bàn, mỗi bàn 1, 2, 4 hoặc 6 chỗ; tên tối đa 40 kí tự.
- Mỗi em một chỗ. Chạm em rồi chạm chỗ có bạn: hai em đổi chỗ. Em ở mục *Chưa có chỗ* được xếp vào chỗ đang có bạn thì bạn đó ra mục *Chưa có chỗ*.
- Em mới vào lớp nằm ở *Chưa có chỗ*. Em ra khỏi lớp tự biến khỏi sơ đồ, chỗ đó để trống.
- Giảm số dãy, số bàn hoặc bớt bàn: em ngồi ở đó ra *Chưa có chỗ*, không mất.
- Em được ghim ở yên khi xếp nhanh, đổi dãy, lùi bàn. Dời em ghim bằng tay thì chỗ ghim đi theo em; ra khỏi chỗ thì bỏ ghim.
- **Theo tổ**: mỗi tổ một dãy. Tổ đông hơn dãy hoặc lớp nhiều tổ hơn dãy thì ngồi nối tiếp. Em chưa có tổ ngồi vào chỗ còn lại.
- **Đổi dãy**: dãy 1 sang dãy 2, dãy cuối về dãy 1. **Lùi bàn**: mỗi em xuống một bàn, bàn cuối lên bàn đầu. Bấm đủ vòng thì về như cũ (khi không ghim, không bớt bàn).
- Sửa mà chưa bấm **Lưu sơ đồ** thì bản dở nằm trên máy đó, mở lại vẫn còn. Đăng xuất thì xoá. Nếu người khác đã lưu bản mới hơn thì bản dở bị bỏ.

## Dữ liệu
`v2.seat_plans(class_id, data, updated_by, updated_at)`, một dòng một lớp; bật RLS, không ai đọc ghi thẳng. Xoá lớp thì sơ đồ đi theo.
Đọc bằng `v2.seat_plan_get(p_class)`, ghi bằng `v2.seat_plan_save(p_class, p_doc)`. `data`:

```json
{ "active": "sd-1", "plans": [{ "id": "sd-1", "name": "Ngày thường", "rows": 5, "cols": 4, "per": 2, "teacher": "trai",
  "off": ["4.3"], "seats": { "0.0.0": "<mã học sinh>" }, "pins": ["<mã học sinh>"] }] }
```

Khoá chỗ là `bàn.dãy.ghế`, đếm từ 0, bàn 0 gần bảng nhất. Giới hạn nằm ở hai nơi, đổi thì đổi cả hai:
`SEAT_MAX`, `SEAT_PER` trong `packages/contracts/src/sodo.ts` và `v2_private.seat_plan_clean` trong tệp SQL.

Kiểm thử: `packages/data/src/__tests__/soDoLop.test.ts`, `supabase/tests/database/so_do_lop.test.sql`, `e2e/so-do-lop.spec.ts`.
