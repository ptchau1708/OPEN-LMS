# Thống kê bông hoa

Trang **Thống kê bông hoa** (`/bong-hoa`, nhóm Thi đua, đấu trường) của app giáo viên: cả lớp và từng em nhận bao nhiêu bông hoa, **từ việc nào**, đã đổi đồ bao nhiêu, đang có bao nhiêu.
Hướng dẫn bấm từng bước: [Hướng dẫn giáo viên, mục 25](huong-dan/giao-vien.md#25-vườn-lớp--huy-hiệu). Cách em kiếm và đổi hoa: [LINH_VAT.md](LINH_VAT.md), [PHASE6_REWARDS.md](PHASE6_REWARDS.md).

## Cần làm một lần
1. Chạy **SQL 62**: `supabase/migrations/20270109000001_v2_thong_ke_bong_hoa.sql`. Chưa chạy thì trang báo cần chạy SQL 62; các phần khác vẫn như cũ.
2. Triển khai lại Edge Function **`grade`** để lượt hoa mới ghi rõ mục em tự luyện. Triển khai trước SQL 62 cũng không sao: hàm tự chấm theo cách cũ.

## Hoa đến từ đâu
| Nguồn | Gồm | Loại trong sổ (`reward_ledger`) |
|---|---|---|
| Bài giảng | Trả lời đúng trong bài giảng, hoàn thành bài | `item` có ngữ cảnh `lesson:` hoặc `assignment:`, `lesson` |
| Trực tiếp | Trả lời đúng, được thưởng trong giờ học trực tiếp | `item` có ngữ cảnh `live:`, `live` |
| Luyện theo dạng | Tự luyện trong mục Ôn thi | `item` + `origin = 'luyen-dang'` |
| Ôn lại cho chắc | Bộ câu ôn lại phần còn yếu | `item` + `origin = 'on-lai'` |
| Leo tháp | Trả lời đúng khi leo tháp | `item` + `origin = 'leo-thap'` |
| Đấu trường | Đấu 1–1, giải đấu | `arena` |
| Bài viết | Bài viết được thầy/cô duyệt | `work` |
| Thầy/cô khen | Lời khen ở Thi đua, khen thưởng | `behavior`, `bonus` |
| Tự luyện (lượt cũ) | Lượt tự luyện trước SQL 62, không suy ra được mục | `item`, `origin` trống |

- **Chưa có hoa:** bài kiểm tra, gói câu hỏi, đọc hiểu, bài ôn thi được giao, hộp nộp bài.
- Một câu chỉ được hoa ở lần đúng đầu tiên trong mỗi bài. Câu tự luyện tính chung cho Leo tháp, Ôn lại cho chắc và Luyện theo dạng: đúng ở mục nào trước thì hoa ghi cho mục đó.
- Thầy/cô xoá một lời khen ghi nhầm thì hoa của lời khen đó cũng mất khỏi thống kê.

## Lượt cũ
Trước SQL 62, sổ chỉ ghi "Trả lời đúng", không ghi mục. SQL 62 suy ra mục từ dấu vết còn lại:
- câu nằm trong bộ **Ôn lại cho chắc** em làm xong trong vòng 3 giờ sau đó;
- trong vòng 10 phút em đúng câu của từ ba môn trở lên, có câu không thuộc bộ ôn thi nào: **Leo tháp**, vì chỉ Leo tháp trộn câu của mọi môn.

Không đủ dấu vết thì để là *Tự luyện (lượt cũ)*. Số hoa của em không đổi.

## Cách tính
- **Nhận được** = tổng các lượt cộng trong đợt. **Đã đổi đồ** = tổng hoa em đổi lấy đồ trong đợt. **Đang có** luôn tính từ trước tới nay, không theo đợt.
- Đợt: tất cả, tuần (thứ Hai tới Chủ nhật), tháng, học kì (theo ngày học kì quản trị đặt). Giờ Việt Nam.
- Chỉ tính học sinh đang ở trong lớp. Em chuyển lớp thì mang theo cả hoa đã có từ lớp cũ.
- Địa chỉ giữ nguyên chỗ đang xem: `?lop=…&dot=thang&ngay=2026-12-16&em=…`.
- Tệp Excel có ba trang: **Từng em**, **Nguồn hoa**, **Từng việc**.

## Quyền xem
Chỉ thầy/cô của lớp và quản trị. Học sinh, phụ huynh không thấy bảng này; máy chủ cũng từ chối (`42501`), nên các em không so hoa với nhau.

## Mã nguồn
| Phần | Tệp |
|---|---|
| Kiểu dữ liệu | `packages/contracts/src/flowers.ts` |
| Tính toán, có kiểm thử | `packages/data/src/flowers/stats.ts` (bản demo) khớp `v2._flower_src`, `v2.flower_stats`, `v2.flower_log` (SQL 62) |
| Nguồn dữ liệu | `packages/data/src/flowers/{demo,supabase}.ts`, hook ở `react.tsx` |
| Ghi mục tự luyện | App học sinh gửi `context.origin` → `supabase/functions/grade` → `v2.record_grade_from` |
| Trang | `apps/teacher/src/pages/rewards/BongHoa.tsx`; tệp Excel `packages/data/src/export/flowerXlsx.ts` |
| Kiểm thử | `packages/data/src/__tests__/bongHoa.test.ts`, `supabase/tests/database/thong_ke_bong_hoa.test.sql`, `e2e/bong-hoa.spec.ts` |

Thêm một nguồn mới: thêm vào `FlowerSource`, `FLOWER_SOURCES` và `v2._flower_src` (tệp SQL mới). Bài thử báo nếu hai bên lệch nhau.
