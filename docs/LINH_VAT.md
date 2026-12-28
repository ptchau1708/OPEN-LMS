# Linh vật của em: tên, màu lông, hạng và đồ cao cấp (SQL 48)

Mỗi học sinh có một linh vật đồng hành. Từ bản này em đặt được tên riêng, đổi màu lông và mặc đồ cao cấp mở theo số sao.
Thầy/cô xem và đổi hộ ngay ở trang **Lớp học**.

## Cách tính
- Tính theo **tổng sao** em kiếm được từ trước tới nay: sao học bài cộng sao thi đua thầy/cô khen. Đổi xu lấy đồ **không** làm giảm sao, nên em không bao giờ tụt hạng.
- Không tốn xu, không dùng tiền thật, không quay thưởng may rủi.

| Hạng | Tổng sao | Lưng | Tay | Hào quang | Màu lông |
|---|---|---|---|---|---|
| Đồng | 50 | Áo choàng dũng sĩ | Cờ chiến thắng | Vòng sao lấp lánh | Nâu đồng |
| Bạc | 150 | Cánh bướm | Khiên bạc | Cầu vồng | Bạc ánh |
| Vàng | 350 | Cánh thiên thần | Đũa phép ngôi sao | Hào quang mặt trời | Vàng óng |
| Kim cương | 700 | Cánh pha lê | Quyền trượng kim cương | Hào quang băng | Kim cương |
| Huyền thoại | 1200 | Cánh rồng lửa | Cúp huyền thoại | Vầng lửa rồng | Ngân hà |

Bốn màu Hồng đào, Xanh trời, Xanh lá non, Tím mơ thì em nào cũng dùng được ngay. 20 món đổi bằng xu (mũ, kính, khăn, phông nền) vẫn như cũ, mặc chung với đồ cao cấp.

## Ai làm được gì
| Việc | Học sinh | Thầy/cô dạy em | Quản trị |
|---|---|---|---|
| Đặt tên, đổi màu lông, mặc đồ | Linh vật của mình | ✔ | ✔ |
| Không cho em tự đổi tên | | ✔ | ✔ |
| Tặng một món, lấy lại món tặng nhầm | | ✔ | ✔ |
| Đổi mốc sao, tên món, ẩn món | | | *Cửa hàng, huy hiệu → Đồ cao cấp* |

- Tên dài tối đa 20 chữ, gồm chữ, số, dấu cách; không quá 3 chữ số (tránh ghi số điện thoại). Từ chưa phù hợp bị chặn theo danh sách từ của *Thảo luận*.
- Bạn cùng lớp không xem được tên linh vật của nhau.
- Tặng đồ: chưa đủ sao vẫn tặng được, em nhận thông báo và mặc được ngay.
- Quản trị nâng mốc sao hoặc ẩn món: em đã mặc hoặc được tặng thì vẫn giữ.
- Lớp tắt *Tủ đồ* trong **Phân quyền** thì em không đổi được gì; thầy/cô vẫn đổi hộ được.

## Trang Lớp học
- **Xếp theo Tên / Họ**, đúng thứ tự chữ cái tiếng Việt (a, ă, â… d, đ…). Trùng tên thì xét tới họ rồi tên đệm. Máy nhớ cách thầy/cô chọn.
- Em trùng tên có chữ A, B phía sau ("Lê Minh Anh B") vẫn xếp theo tên *Anh*.
- **Ô tìm** gõ không dấu cũng được, tìm cả tên đăng nhập. Đang tìm thì *Chọn tất cả* chỉ tính các em đang hiện.

## Cài đặt (quản trị, một lần)
Supabase → **SQL Editor** → dán `supabase/migrations/20261228000001_v2_linh_vat_cua_em.sql` (**SQL 48**) → **Run**. Cần SQL 1–47. Chạy lại được.
Hộp *Potential issues detected* hiện ra thì chọn **Run and enable RLS**.
Chưa chạy thì hai app vẫn chạy như trước: xếp tên, tìm tên dùng được ngay, phần linh vật báo cần SQL 48. Không cần triển khai lại hàm máy chủ.

## Cho người lập trình
- Danh mục, mốc sao: `packages/contracts/src/badges.ts` (`MASCOT_RANKS`, `GEAR_ITEMS`), `linhvat.ts` (`MASCOT_COATS`, tên, hạng, xếp tên), `danhmuc.ts` (bản quản trị đã sửa). Phải khớp SQL 48; `packages/data/src/__tests__/linhVat.test.ts` kiểm tra điều đó.
- Hình vẽ: `packages/ui/src/outfits/gear.tsx` (đồ), `coats.tsx` (màu lông). Hai app vẽ bằng `DressedMascot`.
- Hàm: `mascot_of`, `mascot_save`, `mascot_gift`, `class_mascots`. Bài kiểm tra: `supabase/tests/database/linh_vat_cua_em.test.sql`, `e2e/linh-vat.spec.ts`.
- App học sinh chỉ tải phần này khi cần (trang nhà: `PetMascot.tsx`), để trang mở đầu nhẹ.
