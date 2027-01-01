# Đấu trường: giải đấu loại trực tiếp, cài đặt lớp, bảng xếp hạng theo mùa (SQL 22), thống kê (SQL 66)

Migration `20261126000002_v2_arena_cup.sql`. Tệp dán vào Supabase SQL Editor: `22_dau-truong-giai-dau.sql`.
- Chạy sau SQL 21.
- Không cần triển khai lại hàm Edge: câu trả lời trong trận giải được chấm bằng hàm `grade` có sẵn, giống Đấu 1–1.

## 1. Giải đấu loại trực tiếp (GV mở)

**Mở giải:** GV vào **Đấu trường → Mở giải đấu**, hoặc **Ngân hàng câu hỏi → tích câu → Đưa vào Đấu trường → Mở giải đấu với các câu này**.

**Tuỳ chọn khi mở giải:**

| Tuỳ chọn | Giá trị |
|---|---|
| Phạm vi | Trong lớp · Cả khối (mọi lớp cùng khối, tối đa 256 HS) |
| Câu hỏi | Tự động theo môn / khối · Các câu vừa chọn · Bộ câu Đấu trường của lớp |
| Số câu mỗi trận | 3 · 5 · 7 · 10 (20 giây / câu) |
| Người tham gia | Tất cả HS · HS tự đăng kí (trên app, trước giờ bắt đầu) |
| Bắt đầu | Ngay · Hẹn giờ |
| Nhịp | Vòng sau mở ngay khi vòng trước xong (đấu trên lớp) · Mỗi ngày một vòng (đấu ở nhà) |
| Thời gian mỗi vòng | 5 phút … cả ngày |
| Hạt giống | Bốc thăm · Theo mức thành thạo môn |

**Nhánh đấu:**
- Số chỗ trong nhánh làm tròn lên luỹ thừa của 2.
- Thiếu người thì các hạt giống cao được **miễn đấu** vòng 1.
- Hạt giống 1 và 2 ở hai nửa nhánh nên chỉ có thể gặp nhau ở chung kết.

**Một trận:**
- Hai bạn làm **cùng bộ câu**, không cần vào cùng lúc. Lỡ thoát ra thì vào lại làm tiếp từ câu chưa làm.
- Ai đúng nhiều hơn thì thắng. Bằng nhau thì xét điểm tốc độ, rồi tổng thời gian ít hơn, rồi hạt giống cao hơn.
- Các vòng sau ưu tiên câu mà hai bạn chưa gặp.

**Hết giờ vòng:**
- Bạn đã đấu thắng bạn chưa đấu.
- Cả hai chưa đấu thì hạt giống cao hơn đi tiếp.
- GV có thể **Kết thúc vòng ngay** hoặc **Chọn người thắng** cho từng trận.

**Thưởng:**
- Mỗi trận: thắng 2 sao, thua nhưng đã đấu 1 sao.
- Cuối giải: Vô địch 10 sao, Á quân 6 sao, mỗi bạn đồng Hạng ba 4 sao (hai bạn thua bán kết).
- Ba hạng đầu nhận **cúp** (huy hiệu hình cúp, có tên giải) và có giấy khen in được.

**Màn hình:**
- GV: nhánh đấu từng vòng, ai đã đấu xong, kết quả số câu đúng, danh sách HS, nút "Chiếu lên TV" (toàn màn hình, tự cập nhật 5 giây).
- HS: tab **Đấu trường** có mục "Giải đấu" với trạng thái của em (Đấu ngay / Chờ bạn / Em vào bán kết…) và nhánh đấu từng vòng.

**Bản demo:** mô phỏng kết quả của các bạn khác, để thầy/cô và học sinh xem được trọn một giải.

## 2. Cài đặt Đấu trường của lớp (chơi tự do)

Vào **Đấu trường → Cài đặt**:
- **Bật / tắt** Đấu trường của lớp.
- **Kiểu chơi:** Đấu 1–1, Leo tháp.
- **Đấu 1–1 ghép với ai:** trong lớp, hoặc cả khối (lớp bạn kia cũng phải chọn cả khối).
- **Câu hỏi:** tự động theo môn / khối, hoặc chỉ câu GV đã "Đưa vào Đấu trường". Bộ câu xem và bớt được ngay ở trang Cài đặt.
- **Giờ mở cửa** (giờ Việt Nam):
  - nhiều khung giờ theo thứ trong tuần;
  - có mẫu sẵn "Trong giờ học", "Buổi tối", "Cuối tuần";
  - không có khung nào nghĩa là luôn mở.
  - Ngoài giờ, HS thấy "Đấu trường đang nghỉ, mở lại lúc …" nhưng vẫn xem được giải đấu và bảng xếp hạng.

**Máy chủ kiểm tra lại khi tạo, ghép hoặc vào trận Đấu 1–1.** Leo tháp chỉ kiểm tra trên app, vì đây là phần tự luyện.

## 3. Bảng xếp hạng theo mùa

**Điểm:**
- Đấu 1–1 với bạn: thắng 3, hoà 1. Mỗi ngày chỉ tính 5 trận đầu.
- Thắng Robo: 1.
- Giải đấu: mỗi trận thắng 3; Vô địch +10, Á quân +6, Hạng ba +4.

**Ai thấy gì:**
- HS chỉ thấy **top 10** (những bạn có điểm) và **vị trí của mình**.
- GV thấy cả lớp.

**Kết thúc mùa** (thẻ Bảng xếp hạng):
- Đặt tên mùa.
- 3 hạng đầu nhận sao (10 / 6 / 4) và cúp.
- Top 10 được lưu để in giấy khen.
- Mùa mới tính lại từ 0.

## 4. Giấy khen

Trang `/dau-truong/giay-khen`, in A4 ngang, mỗi em một trang.

| Nguồn | Đường dẫn | Người được khen |
|---|---|---|
| Một giải | `?giai=<id>` | Vô địch, Á quân, Hạng ba |
| Mùa đang diễn ra | `?lop=<lớp>&mua=hien-tai` | Top 10 |
| Mùa đã kết thúc | `?lop=<lớp>&mua=<id mùa>` | Top 10 |

- Sửa được: tên trường, địa danh và ngày, chức danh và họ tên người kí.
- Bỏ tích những em không in.

## 5. Kĩ thuật

**Bảng mới:**
- `v2.arena_settings`
- `v2.arena_seasons`
- `v2.cups`, `v2.cup_players`, `v2.cup_matches`

Các bảng giải đấu bật RLS nhưng không có policy; đọc và ghi đều qua hàm.

**Mỗi trận giải là một dòng `v2.duels`** với `mode = 'cup'`:
- câu trả lời ghi qua Edge Function `grade` (có `duelId`, `duelQ`);
- `duel_finish` từ chối trận giải (hàm gốc đổi tên thành `_duel_finish_core`, hàm mới bọc thêm bước kiểm tra);
- kết quả tính trong `_cup_decide`.

**Tiến trình giải** (`_cup_tick`) không cần lịch chạy nền: hàm chạy mỗi khi có người xem giải, đấu xong, hoặc GV thao tác. Mỗi lần chạy, hàm:
- bắt đầu giải đúng giờ;
- quyết định các trận đã xong hoặc đã hết giờ;
- mở vòng sau;
- kết thúc giải và trao thưởng.

**Đấu 1–1 tự do theo cài đặt lớp:** `_duel_new`, `duel_seek`, `duel_join`, `_duel_pick_items`.

**Logic nhánh đấu bên app:** `packages/data/src/arena/bracket.ts`, giống SQL; bản demo dùng trực tiếp.

**Kiểm thử:**
- pgTAP `arena_cup.test.sql` (44 phép thử).
- Vitest `arena.test.ts`.
- e2e `dau-truong.spec.ts`.

## 6. Thống kê leo tháp, đấu 1–1, giải đấu (SQL 66)

Chạy `supabase/migrations/20270113000001_v2_thong_ke_dau_truong.sql` trong SQL Editor.
- Cần SQL 1–64. Chạy trước hay sau SQL 65 đều được, chạy lại nhiều lần không sao.
- Không phải triển khai lại hàm Edge.
- Chưa chạy: trang Thống kê và hồ sơ học sinh báo cần SQL 66, mọi phần khác của Đấu trường vẫn dùng bình thường.

### Xem ở đâu
| Chỗ | Có gì |
|---|---|
| **Đấu trường → Thống kê** (`/dau-truong?the=thong-ke`) | Cả lớp theo tuần, tháng, học kì hoặc từ trước tới nay: số em đã chơi, số lượt, câu đúng, biểu đồ, việc nên làm, bảng từng em, phần kiến thức hay sai. Xuất Excel 5 trang |
| **Hồ sơ học sinh → Đấu trường và leo tháp** (`#dau-truong`) | Một em: tầng cao nhất, thắng thua, giải đã vào, từng lượt leo, từng trận, phần kiến thức, nhận xét và hướng hỗ trợ. Xuất Excel 5 trang |

Đợt đang xem nằm trong địa chỉ (`dot`, `ngay`) nên tải lại trang hoặc gửi đường dẫn vẫn đúng đợt.

Chỉ thầy/cô dạy lớp, dạy em đó và quản trị xem được. Học sinh vẫn chỉ thấy 10 bạn dẫn đầu và hạng của mình (mục 3).

### Cách tính
- **Một lượt** là một em chơi một lần. Trận giữa hai bạn cùng lớp là hai lượt.
- **Leo tháp:** mỗi tầng 3 câu, sai câu thứ ba thì hết lượt. Tầng đang leo dở không tính.
  - Máy chủ tự ghi từng câu khi chấm, số tầng không do máy của em gửi lên.
  - Em bấm *Dừng*, mở lại trang, hoặc nghỉ quá 30 phút thì câu tiếp theo mở lượt mới.
  - **Lượt leo trước khi chạy SQL 66 không có số liệu**: khi đó kỉ lục chỉ nằm trong máy của em.
- **Đấu 1–1:** trận với bạn Robo được đếm riêng. Trận bị huỷ không tính.
- **Giải đấu:** không tính lượt miễn đấu và trận cả hai bạn đều vắng. Thành tích chỉ có khi giải đã kết thúc trong đợt đang xem.
- **Câu đúng** gộp cả ba phần, chia theo môn và mạch nội dung của kĩ năng gắn với câu.

### Gợi ý
| Gợi ý | Khi nào |
|---|---|
| Ôn lại một mạch (cả lớp) | Lớp trả lời từ 15 câu, đúng dưới 60% |
| Ôn lại một mạch (từng em) | Em trả lời từ 6 câu, đúng dưới 50%. Bấm **Giao bộ ôn** là em có bài ôn |
| Em trả lời vội | Từ 14 câu khi đấu, trung bình dưới 5 giây một câu và đúng chưa tới một nửa |
| Em chưa thắng bạn trận nào | Từ 5 trận với bạn (không kể Robo), chưa thắng và chưa hoà |
| Em leo tháp cao dần | Ba lượt gần đây hơn các lượt trước từ 1 tầng |
| Em làm tốt một phần | Từ 8 câu, đúng 85% trở lên |

### Kĩ thuật
- Bảng `v2.tower_runs`, `v2.tower_answers`: bật RLS, không có policy, đọc và ghi đều qua hàm.
- Ghi lượt leo: `_tower_log`, gọi từ `record_grade_from` khi câu có `origin = 'leo-thap'`. Ghi lỗi thì bỏ qua, không làm hỏng việc chấm câu.
- `v2.tower_open()`: em mở trang Leo tháp hoặc bấm *Dừng*; đóng lượt dở, trả về tầng cao nhất để máy nào cũng thấy cùng kỉ lục.
- `v2.arena_stats(p_class, p_from, p_to)`, `v2.arena_stats_student(p_student, p_from, p_to)`: số liệu của lớp, của một em.
- App: `packages/contracts/src/arenaStats.ts`, `packages/data/src/arena/{stats,statsDemo,statsSupabase,statsReact}.ts`, `packages/data/src/export/arenaXlsx.ts`, `apps/teacher/src/pages/arena/ArenaStats.tsx`, `apps/teacher/src/components/StudentArena.tsx`.
- Kiểm thử: pgTAP `thong_ke_dau_truong.test.sql`, Vitest `thongKeDauTruong.test.ts`, e2e `thong-ke-dau-truong.spec.ts`.
