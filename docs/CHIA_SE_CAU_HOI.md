# Chia sẻ câu hỏi, gói câu hỏi, bài đọc giữa thầy cô (SQL 45)

Câu hỏi, gói câu hỏi, bài đọc thầy/cô soạn hoặc nhập lên **mặc định là của riêng thầy/cô**. Bấm **Chia sẻ** thì thầy cô khác trong trường
thấy và dùng được, nhưng **không sửa, không xoá**.

| | Để riêng (mặc định) | Đã chia sẻ |
|---|---|---|
| Người soạn | Thấy, dùng, sửa, xoá | Thấy, dùng, sửa, xoá |
| Thầy cô khác | Không thấy, không dùng được | Thấy, xem đáp án, giao bài, đưa vào gói, đề, bài giảng, trò chơi. Không sửa, xoá, chuyển kĩ năng |
| Quản trị | Thấy và sửa được tất cả | Thấy và sửa được tất cả |
| Học sinh | Bài được giao; tự luyện thì gặp câu của thầy cô dạy lớp em | Bài được giao; tự luyện thì học sinh cùng khối trong trường đều có thể gặp |

## Chia sẻ
Ngân hàng câu hỏi:
- **Một câu**: bấm vào câu → **Chia sẻ**.
- **Nhiều câu**: tích ô đầu mỗi câu → **Chia sẻ**.
- **Một gói**: thẻ **Gói câu hỏi** → **Chia sẻ** trên dòng của gói. Câu hỏi và bài đọc của thầy/cô trong gói được chia sẻ theo.
- **Nhiều gói**: lọc cho hiện đúng những gói cần chia sẻ → **Chia sẻ n gói đang hiện**.

Đọc hiểu: **Chia sẻ** trên thẻ bài đọc. Câu hỏi của bài đọc được chia sẻ theo.

Trong hộp chia sẻ, chọn **Cả trường dùng được** hoặc **Chỉ mình tôi** rồi bấm nút xác nhận.

## Thôi chia sẻ
Chọn lại **Chỉ mình tôi**. Hộp thoại cho biết ai đang dùng và dùng ở mấy chỗ.
- Thầy cô khác không thấy và không dùng mới được nữa.
- Bài đã giao, gói, đề, bài giảng đang dùng câu đó vẫn chạy như cũ.
- Câu nằm trong một gói hoặc bài đọc đã chia sẻ thì vẫn được chia sẻ. Muốn để riêng, thôi chia sẻ gói đó.

## Dùng phần thầy cô khác chia sẻ
- Mỗi dòng ghi tên người soạn. Lọc riêng ở ô **Câu của ai** (thẻ Câu hỏi) hoặc **Người tạo** (thẻ Gói câu hỏi).
- Câu: tích chọn rồi gom gói, giao bài, chơi trực tiếp, đưa vào Đấu trường. Gói: **Giao** hoặc **Xem**.
- Người soạn sửa câu thì nơi đang dùng cũng đổi theo. Người soạn xoá câu thì nơi đang dùng mất câu đó; app báo trước cho người soạn biết ai đang dùng.

## Bật chức năng (quản trị)
1. Supabase → **SQL Editor** → dán `supabase/migrations/20261226000001_v2_chia_se_cau_hoi.sql` (**SQL 45**) → **Run**. Chạy lại được, không mất
   những gì đã chia sẻ. Cần SQL 1–44.
2. Đưa bản app mới lên Vercel.

Ngay sau khi chạy SQL 45, mọi câu, gói, bài đọc đang có chuyển thành **của riêng người đã tạo**. Bộ câu chung không có người tạo vẫn để cả trường dùng,
chỉ quản trị sửa. Chưa chạy SQL 45 thì thầy cô vẫn thấy hết câu của nhau như trước, nút Chia sẻ báo cần chạy SQL 45.

Thầy cô nghỉ, tài khoản bị xoá: câu để riêng của người đó chỉ còn quản trị thấy; quản trị chia sẻ lại được.

## Kĩ thuật
- Cột `items.shared`, `items.shared_by_pack` (máy tự ghi: câu nằm trong gói / bài đọc đã chia sẻ của chính người soạn câu), `qpacks.shared`, `passages.shared`.
- Đọc: luật RLS `items_read`, `item_keys_read`, `item_skills_read`; hàm `get_items`, `qpack_list`, `qpack_get`, `passage_list`, `passage_get`. Câu không còn chia sẻ nhưng
  đang nằm trong gói, đề, bài luyện, bài giảng, bài làm mà thầy/cô xem được thì vẫn mở được theo mã câu.
- Dùng: trigger `dung_cau` trên `qpacks`, `passages`, `onthi_sets`, `arena_settings`, `cups`, `lesson_slides`, `exams` chỉ xét câu **mới thêm vào**
  (bài giảng, đề: câu đang nằm trong bài, đề mà thầy/cô xem được thì dùng tiếp được, nhờ vậy nhân bản bài giảng, giao đề cho lớp khác vẫn chạy); `_trg_assignment_qpack` xét gói khi giao.
- Sửa, xoá: `items` theo người soạn như trước; `chi_nguoi_soan` trên `qpacks`, `passages`.
- App gọi: `bank_share(loại, mã, bật)`, `bank_authors()`, `bank_usage(loại, mã)`. Loại: `cau`, `goi`, `bai-doc`.
- Mã nguồn: `packages/contracts/src/bank.ts`, `packages/data/src/bank/`, `apps/teacher/src/components/share.tsx`.
- Kiểm thử: `supabase/tests/database/chia_se_cau_hoi.test.sql`, `packages/data/src/__tests__/chiaSe.test.ts`, `e2e/chia-se-cau-hoi.spec.ts`.
