# Linh vật của em: đổi linh vật, tên, màu lông, hạng và đồ cao cấp (SQL 48, SQL 56)

Mỗi học sinh có một linh vật đồng hành. Em đổi được sang bạn khác, đặt tên riêng, đổi màu lông và mặc đồ cao cấp mở theo số sao.
Thầy/cô xem và đổi hộ ngay ở trang **Lớp học**.

## Đổi linh vật (SQL 56)
- Em nào cũng có sẵn **ba bạn**: Nghé Tí, Shiba Mochi, Gấu trúc Mập. Mười một bạn còn lại mở theo tổng sao:

| Capi | Koala Lá | Voi Chang | Kiwi Lăn | Hổ Bum | Gà trống Coco | Công Múa | Sư tử Leo | Gấu Tuyết | Cánh Cụt Pip | Lạc đà Sa Sa |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 | 50 | 90 | 140 | 200 | 270 | 350 | 440 | 540 | 650 | 780 |

- **Học sinh**: *Tôi* → **Đổi linh vật**, hoặc *Quà* → **Đổi linh vật, tủ đồ**. Kệ đầu tiên là **Linh vật**: chạm một bạn, bấm **Chọn bạn này**. Đổi lúc nào cũng được, không mất gì.
- **Thầy/cô**: *Lớp học* → **Linh vật** ở ô của em. Bạn em chưa đủ sao cũng chọn được: bấm **Lưu** là mở tặng em, em nhận thông báo và giữ bạn đó luôn.

## Bông hoa
- Mỗi sao em học được kèm **một bông hoa** (trước đây gọi là xu). Em dùng hoa đổi mũ, kính, khăn, phông nền. App không có tiền.
- Chỉ đổi tên gọi: số em đang có và đồ đã đổi giữ nguyên.

## Cách tính
- Tính theo **tổng sao** em kiếm được từ trước tới nay: sao học bài cộng sao thi đua thầy/cô khen. Đổi hoa lấy đồ **không** làm giảm sao, nên em không bao giờ tụt hạng.
- Không tốn hoa, không quay thưởng may rủi.

| Hạng | Tổng sao | Lưng | Tay | Hào quang | Màu lông |
|---|---|---|---|---|---|
| Đồng | 50 | Áo choàng dũng sĩ | Cờ chiến thắng | Vòng sao lấp lánh | Nâu đồng |
| Bạc | 150 | Cánh bướm | Khiên bạc | Cầu vồng | Bạc ánh |
| Vàng | 350 | Cánh thiên thần | Đũa phép ngôi sao | Hào quang mặt trời | Vàng óng |
| Kim cương | 700 | Cánh pha lê | Quyền trượng kim cương | Hào quang băng | Kim cương |
| Huyền thoại | 1200 | Cánh rồng lửa | Cúp huyền thoại | Vầng lửa rồng | Ngân hà |

Bốn màu Hồng đào, Xanh trời, Xanh lá non, Tím mơ thì em nào cũng dùng được ngay. 20 món đổi bằng hoa (mũ, kính, khăn, phông nền) vẫn như cũ, mặc chung với đồ cao cấp.

## Ai làm được gì
| Việc | Học sinh | Thầy/cô dạy em | Quản trị |
|---|---|---|---|
| Đổi linh vật, đặt tên, đổi màu lông, mặc đồ | Linh vật của mình | ✔ | ✔ |
| Mở tặng linh vật em chưa đủ sao | | ✔ | ✔ |
| Không cho em tự đổi tên | | ✔ | ✔ |
| Tặng một món, lấy lại món tặng nhầm | | ✔ | ✔ |
| Đổi mốc sao, tên món, ẩn món | | | *Tủ đồ, huy hiệu → Đồ cao cấp* |

- Tên dài tối đa 20 chữ, gồm chữ, số, dấu cách; không quá 3 chữ số (tránh ghi số điện thoại). Từ chưa phù hợp bị chặn theo danh sách từ của *Thảo luận*.
- Bạn cùng lớp không xem được tên linh vật của nhau.
- Tặng đồ: chưa đủ sao vẫn tặng được, em nhận thông báo và mặc được ngay.
- Quản trị nâng mốc sao hoặc ẩn món: em đã mặc hoặc được tặng thì vẫn giữ.
- Lớp tắt *Linh vật, tủ đồ* trong **Phân quyền** thì em không đổi được gì; thầy/cô vẫn đổi hộ được.

## Trang Lớp học
- **Xếp theo Tên / Họ**, đúng thứ tự chữ cái tiếng Việt (a, ă, â… d, đ…). Trùng tên thì xét tới họ rồi tên đệm. Máy nhớ cách thầy/cô chọn.
- Em trùng tên có chữ A, B phía sau ("Lê Minh Anh B") vẫn xếp theo tên *Anh*.
- **Ô tìm** gõ không dấu cũng được, tìm cả tên đăng nhập. Đang tìm thì *Chọn tất cả* chỉ tính các em đang hiện.

## Cài đặt (quản trị, một lần)
Supabase → **SQL Editor** → dán `supabase/migrations/20261228000001_v2_linh_vat_cua_em.sql` (**SQL 48**) → **Run**. Cần SQL 1–47. Chạy lại được.
Hộp *Potential issues detected* hiện ra thì chọn **Run and enable RLS**.
Chưa chạy thì hai app vẫn chạy như trước: xếp tên, tìm tên dùng được ngay, phần linh vật báo cần SQL 48. Không cần triển khai lại hàm máy chủ.

Sau đó chạy `supabase/migrations/20270103000001_v2_bong_hoa_linh_vat.sql` (**SQL 56**, cần SQL 1–54; chạy trước hay sau SQL 55 đều được). Chưa chạy thì Shiba, Gấu trúc còn ghi *Sắp mở* với em chưa đủ sao.

## Cho người lập trình
- Linh vật, mốc mở: `packages/contracts/src/mascots.ts` (`MASCOTS`, `STARTER_MASCOTS`), phải khớp bảng `v2.mascots` ở SQL 56 (`rewards.test.ts` kiểm tra).
- Số bông hoa là cột `coins`; hình bông hoa: `FlowerShape`, `FlowerCount` trong `packages/ui/src/components/Stars.tsx`.
- Danh mục, mốc sao: `packages/contracts/src/badges.ts` (`MASCOT_RANKS`, `GEAR_ITEMS`), `linhvat.ts` (`MASCOT_COATS`, tên, hạng, xếp tên), `danhmuc.ts` (bản quản trị đã sửa). Phải khớp SQL 48; `packages/data/src/__tests__/linhVat.test.ts` kiểm tra điều đó.
- Hình vẽ: `packages/ui/src/outfits/gear.tsx` (đồ), `coats.tsx` (màu lông). Hai app vẽ bằng `DressedMascot`.
- Hàm: `mascot_of`, `mascot_save`, `mascot_gift`, `class_mascots`. Bài kiểm tra: `supabase/tests/database/linh_vat_cua_em.test.sql`, `bong_hoa_linh_vat.test.sql`, `e2e/linh-vat.spec.ts`.
- App học sinh chỉ tải phần này khi cần (trang nhà: `PetMascot.tsx`), để trang mở đầu nhẹ.
